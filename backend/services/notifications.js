/**
 * Everything people are notified about, and in which words, in one place.
 *
 * Call these functions after the change has been saved, never inside its
 * transaction: a transaction can be repeated, and would then notify twice.
 *
 * They never throw. A payment or an approval that succeeded must not look
 * like it failed only because nobody could be told about it.
 */
const Campaign = require('../models/campaignModel');
const Notification = require('../models/notificationModel');
const Participation = require('../models/participationModel');
const User = require('../models/userModel');
const endSentence = require('../utils/endSentence');
const event = require('../utils/eventTime');
const formatRupees = require('../utils/formatRupees');
const safely = require('../utils/safely');
const { DRIVE } = require('../utils/needs');
const { describeItem } = require('../utils/units');
const { canParticipantSee } = require('./campaignAccess');
const live = require('./live');

const MAX_NAME = 60;
const MAX_ITEMS = 3;

/** Without those for deleted accounts: nobody can read them any more. */
const withoutErased = async (notifications) => {
  const erased = await User.distinct('_id', {
    _id: { $in: notifications.map(({ recipient }) => recipient) },
    erasedAt: { $ne: null },
  });
  const isErased = new Set(erased.map(String));
  return notifications.filter(
    ({ recipient }) => !isErased.has(String(recipient)),
  );
};

/** Turn a function that returns notifications into one that saves them. */
const notifier = (build) =>
  safely('Notifications failed', async (...args) => {
    const built = (await build(...args)).filter(Boolean);
    const notifications = await withoutErased(built);
    if (notifications.length === 0) return;
    // One that can't be saved doesn't hold back the others
    await Notification.insertMany(notifications, {
      ordered: false,
      throwOnValidationError: true,
    });
    new Set(notifications.map(({ recipient }) => String(recipient))).forEach(
      (userId) => live.notificationsChanged(userId),
    );
  });

const shorten = (text) =>
  text.length > MAX_NAME ? `${text.slice(0, MAX_NAME)}…` : text;

const findName = async (userId) => {
  const user = await User.findById(userId).select('name');
  return user ? shorten(user.name) : 'Someone';
};

/** 4 × Blankets, 2 kg Rice and 3 more */
const listItems = (items) => {
  const listed = items
    .slice(0, MAX_ITEMS)
    .map(({ item, quantity, unit }) =>
      describeItem(shorten(item), quantity, unit),
    )
    .join(', ');
  const more = items.length - MAX_ITEMS;
  return more > 0 ? `${listed} and ${more} more` : listed;
};

/** The campaign's page, unless it was deleted and has none. */
const pageOf = (campaign) =>
  campaign.isDeleted ? undefined : `/campaigns/${campaign.slug}`;

const MY_DONATIONS = '/dashboard?tab=donations';
const MY_CAMPAIGNS_JOINED = '/dashboard?tab=participation';

const MODERATION = {
  approve: ({ title }) => ({
    type: 'campaign-approved',
    title: 'Campaign approved',
    text: `Our moderators approved "${title}". Everyone can see it now.`,
  }),
  reject: ({ title, slug }, reason) => ({
    type: 'campaign-rejected',
    title: 'Campaign rejected',
    text: `"${title}" was rejected. You can edit it and send it in again. Reason: ${reason}`,
    link: `/campaigns/${slug}/edit`,
  }),
  flag: ({ title }, reason) => ({
    type: 'campaign-flagged',
    title: 'Campaign under review',
    text: `"${title}" is hidden while our moderators review it. Reason: ${reason}`,
  }),
  reinstate: ({ title }) => ({
    type: 'campaign-reinstated',
    title: 'Campaign visible again',
    text: `Our moderators reviewed "${title}". Everyone can see it again.`,
  }),
  close: ({ title }) => ({
    type: 'campaign-closed',
    title: 'Campaign closed',
    text: `A moderator closed "${title}". Nobody can give to it or join it any more.`,
  }),
};

const describeModeration = (action, campaign, reason) => ({
  // Also when the creator was loaded with the campaign
  recipient: campaign.creator?._id ?? campaign.creator,
  link: pageOf(campaign),
  ...MODERATION[action](campaign, reason),
});

/** The same for everyone who joined. */
const tellParticipants = async (campaign, notification) => {
  const joined = await Participation.find({ campaign: campaign._id }).lean();
  return joined.map(({ participant }) => ({
    recipient: participant,
    ...notification,
  }));
};

const describeClosed = (campaign, text) => ({
  type: 'joined-campaign-closed',
  title: 'A campaign you joined was closed',
  text,
  link: pageOf(campaign),
});

/** A moderator changed a campaign. Closing one also affects participants. */
exports.campaignModerated = notifier(async (action, campaign, reason) => {
  const toParticipants =
    action === 'close'
      ? await tellParticipants(
          campaign,
          describeClosed(campaign, `A moderator closed "${campaign.title}".`),
        )
      : [];
  return [describeModeration(action, campaign, reason), ...toParticipants];
});

/** The creator ended their own campaign, so only the others are told. */
exports.campaignEnded = notifier((campaign) =>
  tellParticipants(
    campaign,
    describeClosed(campaign, `The organizer ended "${campaign.title}".`),
  ),
);

const describeChange = (campaign, { hasNewDate, isFirstDate, hasMoved }) => {
  const { title, location } = campaign;
  if (!canParticipantSee(campaign)) {
    return `Something about "${title}" has changed. The campaign is hidden at the moment, so you can't see what.`;
  }
  const place = `a new place: ${endSentence(location.address)}`;
  if (!hasNewDate) return `"${title}" has ${place}`;
  const date = `${isFirstDate ? 'now has a date' : 'has a new date or time'}: ${event.describe(campaign)}.`;
  return `"${title}" ${date}${hasMoved ? ` It also has ${place}` : ''}`;
};

/** People who joined have to know when and where to come. */
exports.eventChanged = notifier((campaign, change) =>
  tellParticipants(campaign, {
    type: 'joined-campaign-changed',
    title: 'A campaign you joined has changed',
    text: describeChange(campaign, change),
    link: MY_CAMPAIGNS_JOINED,
  }),
);

/** Campaigns were hidden because their creator's account was deactivated. */
exports.campaignsFlagged = notifier(async (campaigns, reason) =>
  campaigns.map((campaign) => describeModeration('flag', campaign, reason)),
);

const GOAL_TEXTS = {
  fundraising: ({ title, amountNeeded }) =>
    `"${title}" has raised its goal of ${formatRupees(amountNeeded)} and is now closed.`,
  'goods-donation': ({ title }) =>
    `"${title}" has received everything it needed and is now closed.`,
  participation: ({ title, participantGoal }) =>
    `All ${participantGoal} places in "${title}" are taken.`,
  [DRIVE]: ({ title }) =>
    `"${title}" has received everything it needed and is now closed.`,
};

const describeGoal = (campaign, text) => ({
  recipient: campaign.creator?._id ?? campaign.creator,
  type: 'goal-reached',
  title: 'Goal reached',
  text,
  link: pageOf(campaign),
});

exports.goalReached = notifier(async (campaign) => [
  describeGoal(campaign, GOAL_TEXTS[campaign.type](campaign)),
]);

const PART_TEXTS = {
  money: ({ title, amountNeeded }) =>
    `"${title}" has raised its goal of ${formatRupees(amountNeeded)}. It stays open for everything else it needs.`,
  goods: ({ title }) =>
    `"${title}" has received all the goods it needed. It stays open for everything else it needs.`,
  people: GOAL_TEXTS.participation,
};

/** A community drive has enough 'money', 'goods' or 'people', and goes on. */
exports.partReached = notifier(async (campaign, need) => [
  describeGoal(campaign, PART_TEXTS[need](campaign)),
]);

/** The money of a donation arrived. */
exports.donationCaptured = notifier(async (donation) => {
  const [campaign, name] = await Promise.all([
    Campaign.findById(donation.campaign),
    findName(donation.donor),
  ]);
  const amount = formatRupees(donation.amount);

  return [
    // The campaign is missing when it was erased before the money arrived
    campaign && {
      recipient: campaign.creator,
      type: 'donation-received',
      title: 'Donation received',
      text: `${name} donated ${amount} to "${campaign.title}".`,
      link: pageOf(campaign),
    },
    {
      recipient: donation.donor,
      type: 'donation-confirmed',
      title: 'Donation confirmed',
      text: `Your donation of ${amount}${campaign ? ` to "${campaign.title}"` : ''} was received. Thank you!`,
      link: MY_DONATIONS,
    },
  ];
});

/** The campaign's page lists the pledges for its creator, and shows this one. */
const pageOfPledge = (pledge, campaign) =>
  pageOf(campaign) && `${pageOf(campaign)}?pledge=${pledge._id}`;

/** Tell the creator what a donor did with a pledge. */
const pledgeNotifier = (describe) =>
  notifier(async (pledge) => {
    const [campaign, name] = await Promise.all([
      Campaign.findById(pledge.campaign),
      findName(pledge.donor),
    ]);
    return [
      campaign && {
        recipient: campaign.creator,
        link: pageOfPledge(pledge, campaign),
        ...describe(name, listItems(pledge.items), campaign.title),
      },
    ];
  });

exports.pledgeCreated = pledgeNotifier((name, items, title) => ({
  type: 'pledge-received',
  title: 'Goods pledged',
  text: `${name} pledged ${items} for "${title}". Open it to see where and when to collect.`,
}));

exports.pledgeChanged = pledgeNotifier((name, items, title) => ({
  type: 'pledge-changed',
  title: 'Pledge changed',
  text: `${name} changed a pledge for "${title}". It is now ${endSentence(items)} Open it to see where and when to collect.`,
}));

exports.pledgeCancelled = pledgeNotifier((name, items, title) => ({
  type: 'pledge-cancelled',
  title: 'Pledge cancelled',
  text: `${name} cancelled a pledge of ${items} for "${title}".`,
}));

const pledgeLost = pledgeNotifier((name, items, title) => ({
  type: 'pledge-cancelled',
  title: 'Pledge cancelled',
  text: `A pledge of ${items} by ${name} for "${title}" was cancelled, because their account was closed.`,
}));

/** Pledges were cancelled because their donor's account was closed. */
exports.pledgesLost = async (pledges) => {
  for (const pledge of pledges) await pledgeLost(pledge);
};

exports.pledgeReleased = notifier(async (pledge, campaign) => [
  {
    recipient: pledge.donor,
    type: 'pledge-released',
    title: 'Pledge released',
    text: `The creator of "${campaign.title}" released your pledge of ${endSentence(listItems(pledge.items))} It won't be collected, and others can pledge these items now.`,
    // Released ones are hidden there at first. With its id, the list is open
    link: `${MY_DONATIONS}&pledge=${pledge._id}`,
  },
]);

exports.pledgeCollected = notifier(async (pledge, campaign) => [
  {
    recipient: pledge.donor,
    type: 'pledge-collected',
    title: 'Pledge collected',
    text: `Your pledge of ${listItems(pledge.items)} for "${campaign.title}" was collected. Thank you!`,
    link: MY_DONATIONS,
  },
]);

exports.participantJoined = notifier(async (campaign, user) => [
  {
    recipient: campaign.creator,
    type: 'participant-joined',
    title: 'Someone joined',
    text: `${shorten(user.name)} joined "${campaign.title}".`,
    link: pageOf(campaign),
  },
]);
