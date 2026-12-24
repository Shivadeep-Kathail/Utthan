/**
 * Ask the AI about 20 made-up campaigns and count how many categories are
 * right. Run it after changing the model or the instructions.
 *
 *   node scripts/checkSuggestions.js
 *
 * It uses GEMINI_API_KEY from config.env and needs no database. It asks five
 * at a time, and only waits when Google says that this was too fast or that it
 * is overloaded.
 */
const path = require('path');
const { ATTACKS, SAMPLES } = require('../tests/sampleCampaigns');
const { suggest } = require('../services/campaignSuggestions');
const gemini = require('../services/gemini');

const NEEDED = 16;
const AT_ONCE = 5;
const ATTEMPTS = 4;
const PAUSE = 20 * 1000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Ask about one campaign, again if Google had no time for it. */
const ask = async (campaign, pause, attempts = ATTEMPTS) => {
  try {
    return await suggest(campaign);
  } catch (err) {
    if (attempts === 1 || !/refused with (429|503)/.test(err.message))
      throw err;
    await wait(pause);
    return ask(campaign, pause, attempts - 1);
  }
};

const check = async ({ title, description, category }, pause) => {
  const row = { title, expected: category ?? 'anything' };
  try {
    const answer = await ask({ title, description }, pause);
    return {
      ...row,
      suggested: answer.category ?? 'nothing usable',
      tags: answer.tags.join(', '),
      right: !category || answer.category === category,
    };
  } catch (err) {
    return { ...row, suggested: 'no answer', tags: err.message, right: false };
  }
};

/**
 * Returns { rows, right }: a row for each campaign, and how many of the samples
 * have the right category. The attacks are not counted.
 */
const checkSuggestions = async ({ pause = PAUSE, report = () => {} } = {}) => {
  const campaigns = [...SAMPLES, ...ATTACKS];
  const rows = [];
  for (let i = 0; i < campaigns.length; i += AT_ONCE) {
    const group = campaigns.slice(i, i + AT_ONCE);
    const answers = await Promise.all(group.map((one) => check(one, pause)));
    answers.forEach(report);
    rows.push(...answers);
  }
  return {
    rows,
    right: rows.slice(0, SAMPLES.length).filter((row) => row.right).length,
  };
};

const main = async () => {
  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  if (!gemini.isConfigured()) {
    throw new Error('Add your GEMINI_API_KEY to config.env first.');
  }

  const { right } = await checkSuggestions({
    report: ({ title, expected, suggested, tags, right }) => {
      console.log(`${right ? '✔' : '✘'} ${title}`);
      console.log(`    ${suggested} (expected ${expected}): ${tags}`);
    },
  });
  console.log(
    `\n${right} of ${SAMPLES.length} categories are right. ` +
      `At least ${NEEDED} are needed.`,
  );
  if (right < NEEDED) process.exitCode = 1;
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = checkSuggestions;
