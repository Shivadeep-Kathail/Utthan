/**
 * How often one person can use the AI on one day. Every question costs money
 * or a part of the free quota that everyone shares.
 *
 * It is counted in the database, so a restart doesn't start it again.
 */
const AiUse = require('../models/aiUseModel');
const AppError = require('../utils/appError');
const { startOfDay } = require('../utils/indiaTime');

const DEFAULT_LIMIT = 20;

const readLimit = () => Number(process.env.AI_DAILY_LIMIT) || DEFAULT_LIMIT;

/**
 * Run `work` if this person has a question left today. One that fails is not
 * counted, because they got nothing for it.
 *
 * It is counted before the work starts. Otherwise many requests at the same
 * moment would all see that there is one left.
 */
exports.withinLimit = async (userId, work) => {
  const today = { user: userId, day: startOfDay(new Date()) };
  const count = (change) =>
    AiUse.findOneAndUpdate(
      today,
      { $inc: { count: change } },
      { upsert: true, returnDocument: 'after' },
    );

  const limit = readLimit();
  const used = await count(1);
  if (used.count > limit) {
    await count(-1);
    throw new AppError(
      `You can use this ${limit} times a day. Please try again tomorrow.`,
      429,
    );
  }

  try {
    return await work();
  } catch (err) {
    await count(-1);
    throw err;
  }
};
