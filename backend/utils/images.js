/** What counts as an image: by its content, and by its address. */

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

/** Is this one of our uploaded images, or an image on another website? */
exports.isImageAddress = (value) =>
  UPLOADED.test(value) || /^https?:\/\/[^\s/]+\/\S+$/i.test(value);
