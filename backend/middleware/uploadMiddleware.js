const multer = require('multer');
const AppError = require('../utils/appError');
const { findExtension } = require('../utils/images');

const MAX_MEGABYTES = 5;

// The file stays in memory until it has been checked, so a refused file never
// reaches the disk.
const readFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MEGABYTES * 1024 * 1024, files: 1, fields: 5 },
}).single('image');

/**
 * Read one image from the form field "image". Afterwards req.image holds its
 * content and the extension that fits it: { buffer, extension }.
 */
exports.readImage = (req, res, next) => {
  readFile(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return next(
        new AppError(
          `The image is too large. The limit is ${MAX_MEGABYTES} MB.`,
          400,
        ),
      );
    }
    if (err || !req.file) {
      return next(
        new AppError('Please send one image, in the field "image".', 400),
      );
    }

    const { buffer } = req.file;
    const extension = findExtension(buffer);
    if (!extension) {
      return next(
        new AppError(
          'This file is not a valid image. Please choose a JPEG, PNG, WebP or GIF.',
          400,
        ),
      );
    }

    req.image = { buffer, extension };
    next();
  });
};
