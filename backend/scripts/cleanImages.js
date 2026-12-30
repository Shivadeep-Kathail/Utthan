/**
 * Find uploaded images that no campaign and no person uses: from forms that
 * were never sent, and from photos that were replaced.
 *
 *   node scripts/cleanImages.js          only report (changes nothing)
 *   node scripts/cleanImages.js --fix    also delete them, for good
 *
 * Images of deleted campaigns are kept, because those can be restored. So are
 * images of the last 24 hours: somebody may still be filling in the form.
 *
 * It looks where new images go, so in Cloudinary when that is set up. Every
 * computer with the keys can reach the photos of the live site there, but may
 * have another database, in which nobody uses them. So there it only deletes
 *
 *   node scripts/cleanImages.js --fix --folder=<name>
 *
 * with the folder of the settings typed out, a database that isn't on this
 * computer, and a campaign in it that uses a photo from that folder. It can't
 * notice an old copy of the live database, so never use it with one.
 */
const path = require('path');
const { parseArgs } = require('util');
const mongoose = require('mongoose');
const { getCloudinary, getDatabase } = require('../config/settings');
const Campaign = require('../models/campaignModel');
const User = require('../models/userModel');

const MIN_AGE = 24 * 60 * 60 * 1000;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1'];

const refuse = (reason) => {
  throw new Error(`Refused: ${reason} Nothing was deleted.`);
};

const decode = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/**
 * The names an address can stand for, with and without its last ending. Every
 * upload gets a random name, so the rest doesn't matter: the size, version or
 * format, or another server. This may keep an image for no reason, but never
 * deletes one that is needed.
 */
const readNames = (address) => {
  const name = decode(String(address).replace(/[?#].*/, ''))
    .split('/')
    .at(-1)
    .toLowerCase();
  return [name, name.replace(/\.[^.]*$/, '')];
};

/** The names of all images in use, and of those that campaigns use. */
const findUsed = async () => {
  const ofCampaigns = new Set();
  // Read directly, so that no rule of today gets in the way
  const campaigns = Campaign.collection.find(
    {},
    { projection: { coverImage: 1, images: 1 } },
  );
  for await (const { coverImage, images } of campaigns) {
    [coverImage, ...(images ?? [])]
      .flatMap(readNames)
      .forEach((name) => ofCampaigns.add(name));
  }

  const used = new Set(ofCampaigns);
  const people = User.collection.find({}, { projection: { image: 1 } });
  for await (const { image } of people) {
    readNames(image).forEach((name) => used.add(name));
  }
  return { used, ofCampaigns };
};

/** Is this the folder that somebody means, and may this computer clean it? */
const checkFolder = ({ fix, folder, host }) => {
  const cloudinary = getCloudinary();
  if (!cloudinary) {
    if (folder !== undefined) {
      refuse('a folder was typed out, but photos are not in Cloudinary here.');
    }
    return;
  }
  if (folder !== undefined && folder !== cloudinary.folder) {
    refuse(
      `"${folder}" is not the one in the settings, which is "${cloudinary.folder}".`,
    );
  }
  if (!fix) return;
  if (folder === undefined) {
    refuse('in Cloudinary, --fix also needs --folder=<name>.');
  }
  if (!host || LOCAL_HOSTS.includes(host)) {
    refuse(
      'the database is on this computer, but the photos are in Cloudinary.',
    );
  }
};

/**
 * Returns the addresses of the images that are not used. `say` gets what people
 * should know, one line at a time, and always before anything is deleted.
 */
const cleanImages = async (options = {}) => {
  const { fix = false, say = () => {} } = options;
  const { host, name: database } = mongoose.connection;
  checkFolder({ host, ...options, fix });
  // Not at the top: it reads UPLOAD_DIR, which config.env may set, when loaded
  const imageStorage = require('../services/imageStorage');

  // Before looking for those in use. A campaign that is saved in between is
  // then found below.
  const stored = await imageStorage.list();
  const { used, ofCampaigns } = await findUsed();
  const isIn = (names, address) =>
    readNames(address).some((name) => names.has(name));
  const unused = stored
    .filter(({ savedAt }) => Date.now() - savedAt > MIN_AGE)
    .map(({ address }) => address)
    .filter((address) => !isIn(used, address));

  say(`Folder: ${imageStorage.describe()}`);
  say(`Database: ${database}`);
  say(`Photos: ${stored.length}`);
  say(`Not used: ${unused.length}`);
  unused.forEach((address) => say(address));

  const cloudinary = getCloudinary();
  const isKnownHere = stored.some(({ address }) => isIn(ofCampaigns, address));
  if (cloudinary && !isKnownHere) {
    const reason = `no campaign in the database "${database}" uses a photo from this folder.`;
    if (fix) refuse(reason);
    say(`--fix would refuse: ${reason}`);
    return unused;
  }
  if (!fix) {
    const typed = cloudinary ? ` --folder=${cloudinary.folder}` : '';
    if (unused.length > 0) {
      say(
        `Nothing was deleted. To delete the unused ones for good, run this again with --fix${typed}`,
      );
    }
    return unused;
  }

  // One after the other, so that an error stops it
  for (const [count, address] of unused.entries()) {
    try {
      await imageStorage.remove(address);
    } catch (err) {
      throw new Error(
        `Deleted ${count} of ${unused.length} photo(s), then: ${err.message}`,
        { cause: err },
      );
    }
  }
  say(`Deleted ${unused.length} photo(s).`);
  return unused;
};

const readArguments = () => {
  try {
    const options = { fix: { type: 'boolean' }, folder: { type: 'string' } };
    return parseArgs({ options }).values;
  } catch {
    throw new Error(
      'Usage: node scripts/cleanImages.js [--fix] [--folder=<name in Cloudinary>]',
    );
  }
};

const main = async () => {
  const { fix, folder } = readArguments();
  require('dotenv').config({
    path: path.join(__dirname, '../config.env'),
    quiet: true,
  });
  await mongoose.connect(getDatabase(process.env));
  await cleanImages({ fix, folder, say: console.log });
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
