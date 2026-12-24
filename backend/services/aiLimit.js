/**
 * How often one person can use the AI on one day. Every question costs money
 * or a part of the free quota that everyone shares.
 *
 * It is counted in the database, so a restart doesn't start it again. Visitors
 * who aren't logged in are counted together, so they can never use up more than
 * their part, and nobody's own questions.
 */
const AiUse = require('../models/aiUseModel');
const AppError = require('../utils/appError');
const { startOfDay } = require('../utils/indiaTime');

const DEFAULT_LIMIT = 20;
const DEFAULT_VISITOR_LIMIT = 100;

/** The limit, and what to say when it is reached. */
const readLimit = (userId) => {
  if (!userId) {
    return {
      limit: Number(process.env.AI_VISITOR_LIMIT) || DEFAULT_VISITOR_LIMIT,
      message:
        'Many visitors have used this today. Log in to use it yourself, or choose from the list.',
    };
  }
  const limit = Number(process.env.AI_DAILY_LIMIT) || DEFAULT_LIMIT;
  return {
    limit,
    message: `You can use this ${limit} times a day. Please try again tomorrow.`,
  };
};

/**
 * Run `work` if this person has a question left today. One that fails is not
 * counted, because they got nothing for it. `userId` is missing for visitors who
 * aren't logged in.
 *
 * It is counted before the work starts. Otherwise many requests at the same
 * moment would all see that there is one left.
 */
exports.withinLimit = async (userId, work) => {
  const today = { user: userId ?? null, day: startOfDay(new Date()) };
  const count = (change) =>
    AiUse.findOneAndUpdate(
      today,
      { $inc: { count: change } },
      { upsert: true, returnDocument: 'after' },
    );

  const { limit, message } = readLimit(userId);
  const used = await count(1);
  if (used.count > limit) {
    await count(-1);
    throw new AppError(message, 429);
  }

  try {
    return await work();
  } catch (err) {
    await count(-1);
    throw err;
  }
};
