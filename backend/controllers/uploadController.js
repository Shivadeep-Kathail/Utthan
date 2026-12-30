const imageStorage = require('../services/imageStorage');

/**
 * Store the image that uploadMiddleware read and checked.
 *
 * Response: { status: 'success', data: { url } }, with '/uploads/...' or an
 * address of Cloudinary. A campaign accepts both, see utils/images.js.
 */
exports.uploadImage = async (req, res) => {
  const { buffer, extension } = req.image;
  const url = await imageStorage.save(buffer, extension);

  res.status(200).json({
    status: 'success',
    data: {
      url,
    },
  });
};
