/** What counts as an image: by its content, and by its address. */
const { getCloudinary } = require('../config/settings');

// The first bytes of each kind of image we accept
const SIGNATURES = {
  jpg: (start) => start.startsWith('\xff\xd8\xff'),
  png: (start) => start.startsWith('\x89PNG\r\n\x1a\n'),
  gif: (start) => /^GIF8[79]a/.test(start),
  webp: (start) => start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP',
};

/**
 * Find the file extension that fits the content, or undefined when it is not
 * an image. The name and type sent by the browser can say anything, so they
 * are never used.
 */
exports.findExtension = (buffer) => {
  const start = buffer.toString('latin1', 0, 12);
  return Object.keys(SIGNATURES).find((name) => SIGNATURES[name](start));
};

const UPLOADED = /^\/uploads\/[\w-]+\.(jpe?g|png|gif|webp)$/i;

/**
 * The name Cloudinary knows an image by, such as "utthan-live/1767-a1b2". Only
 * for addresses exactly like those an upload gets, in our own folder: with a
 * change in it (such as another size), each would be a new picture that counts
 * towards what we may use.
 */
exports.findPublicId = (address) => {
  const settings = getCloudinary();
  if (!settings) return undefined;
  const { cloud, folder } = settings;
  const ours = new RegExp(
    `^https://res\\.cloudinary\\.com/${cloud}/image/upload/v\\d+/(${folder}/[\\w-]+)\\.(jpg|png|gif|webp)$`,
  );
  return ours.exec(address)?.[1];
};

/**
 * Is this an image that was uploaded here? One on another website could be
 * replaced later, and its owner would see who opens the page. Browsers refuse
 * them too, see config/securityHeaders.js.
 */
exports.isOurImage = (value) =>
  UPLOADED.test(value) || exports.findPublicId(value) !== undefined;
