const mongoose = require('mongoose');
const Participation = require('../models/participationModel');
const Campaign = require('../models/campaignModel');
const AppError = require('../utils/appError');
const {
  canParticipantSee,
  canSee,
  notFound,
} = require('../services/campaignAccess');
const live = require('../services/live');
const notifications = require('../services/notifications');
const { requireActive } = require('../services/promises');
const event = require('../utils/eventTime');
const { DRIVE, asksFor } = require('../utils/needs');
const withCampaign = require('../utils/withCampaign');

const hasJoined = async (campaign, user, session = null) =>
  Boolean(
    await Participation.exists({
      campaign: campaign._id,
      participant: user._id,
    }).session(session),
  );

/**
 * The campaign at this address. Someone who joined it still knows about it
 * after it was hidden, and may want to leave.
 */
const findCampaign = async (slug, user, session = null) => {
  const campaign = await Campaign.findOne({ slug, isDeleted: false }).session(
    session,
  );
  const isKnown =
    campaign &&
    (canSee(campaign, user) || (await hasJoined(campaign, user, session)));
  if (!isKnown) throw notFound();
  return campaign;
};

/** The same, but someone who joined it finds it even after it was deleted. */
const findToLeave = async (slug, user, session) => {
  const deleted = await Campaign.findOne({ slug, isDeleted: true }).session(
    session,
  );
  return deleted && (await hasJoined(deleted, user, session))
    ? deleted
    : findCampaign(slug, user, session);
};

const requireParticipation = (campaign) => {
  if (!asksFor(campaign, 'people')) {
    throw new AppError(
      'You can only join or leave campaigns that look for participants.',
      400,
    );
  }
};

/** Returns the campaign with its new count. */
const changeCount = (campaign, by, session) =>
  Campaign.findOneAndUpdate(
    { _id: campaign._id },
    { $inc: { participantCount: by } },
    { session, timestamps: false, returnDocument: 'after' },
  );

/**
 * Is the campaign full for the first time? When someone leaves and the place
 * is taken again, that is no news. A goal that was raised later is.
 */
const reachesGoal = async (campaign, session) => {
  const { _id, participantCount, participantGoal } = campaign;
  if (participantCount !== participantGoal) return false;
  const { modifiedCount } = await Campaign.updateOne(
    { _id, announcedGoal: { $ne: participantGoal } },
    { announcedGoal: participantGoal },
    { session, timestamps: false },
  );
  return modifiedCount === 1;
};

/*
 * Joining and leaving change the list of participants and the campaign's
 * count in one transaction. If two people take the last place at the same
 * moment, both write to the campaign, so MongoDB retries the second one from
 * the start. It then sees that the campaign is full. The same happens when the
 * date of the event changes at that moment.
 */
exports.joinCampaign = async (req, res, next) => {
  const result = await mongoose.connection.transaction(async (session) => {
    await requireActive(req.user._id, session);
    const campaign = await findCampaign(req.params.slug, req.user, session);
    requireParticipation(campaign);
    if (campaign.status !== 'active') {
      throw new AppError('This campaign is not accepting participants.', 400);
    }
    if (campaign.creator.equals(req.user.id)) {
      throw new AppError('You cannot join your own campaign.', 400);
    }

    if (await hasJoined(campaign, req.user, session)) {
      throw new AppError('You have already joined this campaign.', 409);
    }
    if (!event.canJoinAt(campaign)) {
      throw new AppError(event.describeClosed(campaign), 400);
    }
    if (
      campaign.participantGoal &&
      campaign.participantCount >= campaign.participantGoal
    ) {
      throw new AppError('Participant limit reached.', 400);
    }

    const joined = await changeCount(campaign, 1, session);
    const [participant] = await Participation.create(
      [{ campaign: campaign._id, participant: req.user.id }],
      { session },
    );
    return {
      campaign: joined,
      participant,
      isGoalReached: await reachesGoal(joined, session),
    };
  });

  const { campaign, participant, isGoalReached } = result;
  live.campaignChanged(campaign._id);
  await notifications.participantJoined(campaign, req.user);
  if (isGoalReached) {
    if (campaign.type === DRIVE) {
      await notifications.partReached(campaign, 'people');
    } else {
      await notifications.goalReached(campaign);
    }
  }

  res.status(201).json({
    status: 'success',
    data: {
      participant,
    },
  });
};

exports.leaveCampaign = async (req, res, next) => {
  const left = await mongoose.connection.transaction(async (session) => {
    const campaign = await findToLeave(req.params.slug, req.user, session);
    requireParticipation(campaign);
    const { deletedCount } = await Participation.deleteOne(
      { campaign: campaign._id, participant: req.user.id },
      { session },
    );
    if (deletedCount === 0) {
      throw new AppError(
        'You cannot leave the campaign without joining it.',
        409,
      );
    }
    return changeCount(campaign, -1, session);
  });
  live.campaignChanged(left._id);

  res.status(200).json({
    status: 'success',
    message: 'Campaign left successfully',
  });
};

exports.viewParticipants = async (req, res, next) => {
  const campaign = await findCampaign(req.params.slug, req.user);
  if (!campaign.creator.equals(req.user.id) && req.user.role !== 'admin') {
    return next(
      new AppError(
        'Only the campaign creator or admin can view participants.',
        403,
      ),
    );
  }

  const participants = await Participation.find({
    campaign: campaign._id,
  })
    .populate('participant', 'name')
    .sort('-createdAt -_id');

  res.status(200).json({
    status: 'success',
    results: participants.length,
    data: {
      participants,
    },
  });
};

exports.checkParticipation = async (req, res) => {
  const campaign = await findCampaign(req.params.slug, req.user);

  const joined = await hasJoined(campaign, req.user);

  res.status(200).json({
    status: 'success',
    data: {
      joined,
    },
  });
};

/** When and where to come, unless the campaign is hidden from them. */
const withEvent = (participation) => {
  const result = withCampaign(participation);
  const { campaign } = participation;
  if (campaign && canParticipantSee(campaign)) {
    Object.assign(result.campaign, {
      eventStart: campaign.eventStart,
      eventEnd: campaign.eventEnd,
      address: campaign.location?.address,
    });
  }
  return result;
};

exports.getMyParticipations = async (req, res, next) => {
  const participations = await Participation.find({
    participant: req.user.id,
  })
    .populate(
      'campaign',
      `${withCampaign.FIELDS} ${event.FIELDS.join(' ')} location.address +moderationHistory`,
    )
    .sort('-createdAt');

  res.status(200).json({
    status: 'success',
    results: participations.length,
    data: {
      participations: participations.map(withEvent),
    },
  });
};
