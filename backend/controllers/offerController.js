const { withinLimit } = require('../services/aiLimit');
const gemini = require('../services/gemini');
const nearby = require('../services/nearbyCampaigns');
const offers = require('../services/offers');
const AppError = require('../utils/appError');
const event = require('../utils/eventTime');
const log = require('../utils/log');
const { NAME } = require('../utils/maxLength');
const { asksFor, whereAsksFor } = require('../utils/needs');
const { UNITS } = require('../utils/units');

const MIN_TEXT = 3;
const MAX_TEXT = 300;
const MAX_CAMPAIGNS = 30;
// Of the fundraisers and events, which have a page of their own
const MAX_OTHERS = 6;

// What a card shows. An aggregation only returns the fields it is asked for
const CARD_FIELDS = [
  'title',
  'slug',
  'type',
  'category',
  'coverImage',
  'location',
  'amountNeeded',
  'amountRaised',
  'participantGoal',
  'participantCount',
  ...event.FIELDS,
  'items',
];

// Worked out from the fields above
const PROGRESS = ['fundingProgress', 'participationProgress', 'goodsProgress'];

/** Only what is listed here, whatever else the model may add to a campaign. */
const toCard = ({ campaign, distance }) => {
  const all = campaign.toObject();
  const card = { _id: all._id, distance };
  for (const field of [...CARD_FIELDS, ...PROGRESS]) {
    if (all[field] != null) card[field] = all[field];
  }
  return card;
};

const unavailable = () =>
  new AppError(
    "We can't read your text right now. You can choose from the list instead.",
    503,
  );

const readText = (value) => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < MIN_TEXT || text.length > MAX_TEXT) {
    throw new AppError(
      `Please say what you can give in ${MIN_TEXT} to ${MAX_TEXT} characters.`,
      400,
    );
  }
  return text;
};

/**
 * The place in a request. It comes in the body and not in the address, so
 * that no server on the way writes it down.
 */
const readPlace = ({ lng, lat, radius }) =>
  nearby.readPlace({ lng, lat, radius });
/** As far as anyone can search, so that a wider search needs no new answer. */
const everywhere = (place) => ({ ...place, radius: nearby.MAX_RADIUS });

/** Understand a sentence such as "10 blankets and some rice". Asks the AI. */
exports.readOffer = async (req, res) => {
  const body = req.body ?? {};
  const text = readText(body.text);
  const place = everywhere(readPlace(body));
  if (!gemini.isConfigured()) throw unavailable();

  const wanted = await offers.findWanted(place, req.user);
  const names = offers.listNames(wanted).map(({ name }) => name);
  const offer = await withinLimit(req.user?.id, async () => {
    try {
      return await offers.read(text, names);
    } catch (err) {
      log.error(`Offers: ${err.message}`);
      throw unavailable();
    }
  });

  res.status(200).json({
    status: 'success',
    data: {
      offer,
    },
  });
};

const isName = (value) =>
  typeof value === 'string' && value.trim() !== '' && value.length <= NAME;

const readItems = (value = []) => {
  const isValid =
    Array.isArray(value) &&
    value.length <= offers.MAX_ITEMS &&
    value.every(
      (item) =>
        Array.isArray(item?.wanted) &&
        item.wanted.length <= offers.MAX_WANTED &&
        item.wanted.every(isName) &&
        (item.quantity == null || offers.isQuantity(item.quantity)) &&
        (item.unit == null || UNITS.includes(item.unit)),
    );
  if (!isValid) {
    throw new AppError(
      `Please send up to ${offers.MAX_ITEMS} items, each with the names it can be given for, and a whole quantity and a unit if they are known.`,
      400,
    );
  }
  return value.map(({ wanted, quantity, unit }) => ({
    wanted,
    quantity: quantity ?? null,
    unit: unit ?? null,
  }));
};

const isOpen = {
  money: ({ amountRaised, amountNeeded }) => amountRaised < amountNeeded,
  people: (campaign) =>
    event.canJoinAt(campaign) &&
    (!campaign.participantGoal ||
      campaign.participantCount < campaign.participantGoal),
};

/** Can this campaign use the 'money' or 'people' that is offered? */
const canUse = (campaign, need) =>
  asksFor(campaign, need) && isOpen[need](campaign);

/** The nearest campaigns that can use the 'money' or 'people' offered. */
const findOthers = async (need, place, user) => {
  const { results } = await nearby.find(place, CARD_FIELDS, {
    ...whereAsksFor(need),
    ...(user && { creator: { $ne: user._id } }),
  });
  return results.filter(({ campaign }) => canUse(campaign, need));
};

/**
 * A community drive can use several things that somebody offers. It is listed
 * once, where it comes first, and `alsoTakes` says what else it can use.
 */
const listOnce = (offered) => {
  const listed = new Set();
  const isNew = ({ campaign }) => !listed.has(campaign._id.toString());
  return (matches, max, needs) => {
    const chosen = matches.filter(isNew).slice(0, max);
    chosen.forEach(({ campaign }) => listed.add(campaign._id.toString()));
    return chosen.map((match) => {
      const alsoTakes = offered.filter(
        (need) => needs.includes(need) && canUse(match.campaign, need),
      );
      return {
        ...match,
        card: {
          ...toCard(match),
          ...(alsoTakes.length > 0 && { alsoTakes }),
        },
      };
    });
  };
};

/** Who needs these things? Without the AI, so it can be asked again freely. */
exports.findMatches = async (req, res) => {
  const body = req.body ?? {};
  const place = readPlace(body);
  const offeredItems = readItems(body.items);

  const [wanted, fundraisers, events] = await Promise.all([
    offers.findWanted(everywhere(place), req.user, CARD_FIELDS),
    body.money === true ? findOthers('money', place, req.user) : [],
    body.time === true ? findOthers('people', place, req.user) : [],
  ]);
  const matches = offers.match(offeredItems, wanted);
  const near = matches.filter(({ distance }) => distance <= place.radius);

  const take = listOnce([
    ...(body.money === true ? ['money'] : []),
    ...(body.time === true ? ['people'] : []),
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      total: near.length,
      // With the ones that are further away
      totalEverywhere: matches.length,
      goods: take(near, MAX_CAMPAIGNS, ['money', 'people']).map(
        ({ card, items }) => ({ campaign: card, items }),
      ),
      fundraisers: take(fundraisers, MAX_OTHERS, ['people']).map(
        ({ card }) => card,
      ),
      events: take(events, MAX_OTHERS, []).map(({ card }) => card),
      wanted: offers.listNames(wanted),
    },
  });
};
