const Campaign = require('../models/campaignModel');
const { withinLimit } = require('../services/aiLimit');
const { suggest } = require('../services/campaignSuggestions');
const gemini = require('../services/gemini');
const AppError = require('../utils/appError');
const log = require('../utils/log');

const unavailable = () =>
  new AppError(
    'Suggestions are not available right now. You can choose the category and tags yourself.',
    503,
  );

/** What the website may offer. Without a key, it hides the buttons. */
exports.getStatus = (req, res) => {
  res.status(200).json({
    status: 'success',
    data: {
      suggestTags: gemini.isConfigured(),
      readOffers: gemini.isConfigured(),
    },
  });
};

exports.suggestTags = async (req, res) => {
  if (!gemini.isConfigured()) throw unavailable();

  // The same rules as for the campaign itself
  const { title, description } = req.body ?? {};
  const draft = new Campaign({ title, description });
  await draft.validate(['title', 'description']);

  const suggestions = await withinLimit(req.user.id, async () => {
    try {
      return await suggest(draft);
    } catch (err) {
      log.error(`Suggestions: ${err.message}`);
      throw unavailable();
    }
  });

  res.status(200).json({
    status: 'success',
    data: {
      suggestions,
    },
  });
};
