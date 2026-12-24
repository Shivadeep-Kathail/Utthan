/**
 * Find uploaded images that no campaign and no person uses: from forms that
 * were never sent, and from photos that were replaced.
 *
 *   node scripts/cleanImages.js          only report (changes nothing)
 *   node scripts/cleanImages.js --fix    also delete them, for good
 *
 * Images of deleted campaigns are kept, because those can be restored. So are
 * images of the last 24 hours: somebody may still be filling in the form.
 */
const path = require('path');
const mongoose = require('mongoose');
const Campaign = require('../models/campaignModel');
const User = require('../models/userModel');

const MIN_AGE = 24 * 60 * 60 * 1000;

/**
 * The file name in an address, which can also be a full one: from before
 * repairData.js, or on another website. Comparing only names may keep an image
 * for no reason, but never deletes one that is needed.
 */
const fileName = (address) =>
  String(address)
    .replace(/[?#].*/, '')
    .split('/')
    .at(-1)
    .toLowerCase();

/** The file names of all images in use. */
const findUsed = async () => {
  const used = new Set();
  const add = (address) => used.add(fileName(address));

  // Read directly, so that no rule of today gets in the way
  const campaigns = Campaign.collection.find(
    {},
    { projection: { coverImage: 1, images: 1 } },
  );
  for await (const { coverImage, images } of campaigns) {
    [coverImage, ...(images ?? [])].forEach(add);
  }
  const people = User.collection.find({}, { projection: { image: 1 } });
  for await (const { image } of people) add(image);
  return used;
};

/** Returns the addresses of the images that are not used. */
const cleanImages = async ({ fix = false } = {}) => {
  // Not at the top: it reads UPLOAD_DIR, which config.env may set, when loaded
  const imageStorage = require('../services/imageStorage');

  // Before looking for those in use. A campaign that is saved in between is
  // then found below.
  const stored = await imageStorage.list();
  const used = await findUsed();
  const unused = stored
    .filter(({ savedAt }) => Date.now() - savedAt > MIN_AGE)
    .map(({ address }) => address)
    .filter((address) => !used.has(fileName(address)));

  if (fix) await Promise.all(unused.map(imageStorage.remove));
  return unused;
};

const main = async () => {
  const [option, ...rest] = process.argv.slice(2);
  if (rest.length > 0 || (option !== undefined && option !== '--fix')) {
    throw new Error('Usage: node scripts/cleanImages.js [--fix]');
  }
  const fix = option === '--fix';

  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  await mongoose.connect(
    process.env.DATABASE.replace('<PASSWORD>', process.env.DATABASE_PWD),
  );

  const unused = await cleanImages({ fix });
  if (unused.length === 0) {
    console.log('Every image is in use, or less than a day old.');
    return;
  }
  unused.forEach((address) => console.log(address));
  console.log(
    fix
      ? `Deleted ${unused.length} image(s).`
      : `${unused.length} image(s) are not used. Nothing was deleted. ` +
          'Run again with --fix to delete them for good.',
  );
};

if (require.main === module) {
  main()
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = cleanImages;
