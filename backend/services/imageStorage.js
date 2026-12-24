/**
 * Where uploaded images are kept. Today that is a folder on this computer.
 *
 * The rest of the app only uses these functions, so moving the images to a cloud
 * service later means changing this file and nothing else.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const express = require('express');

const DIRECTORY =
  process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
const IMAGE_NAME = /\.(jpe?g|png|gif|webp)$/i;

/**
 * Store an image and return its address. The address has no server name in it,
 * so it stays correct when the site moves to another server.
 */
exports.save = async (buffer, extension) => {
  const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${extension}`;
  const file = path.join(DIRECTORY, name);
  await fs.mkdir(DIRECTORY, { recursive: true });
  try {
    await fs.writeFile(file, buffer);
  } catch (err) {
    // For example when the disk is full: don't leave half an image behind
    await fs.rm(file, { force: true });
    throw err;
  }
  return `/uploads/${name}`;
};

/** Every stored image, as { address, savedAt }. */
exports.list = async () => {
  const names = (await fs.readdir(DIRECTORY)).filter((name) =>
    IMAGE_NAME.test(name),
  );
  return Promise.all(
    names.map(async (name) => ({
      address: `/uploads/${name}`,
      savedAt: (await fs.stat(path.join(DIRECTORY, name))).mtimeMs,
    })),
  );
};

/** Delete an image for good. */
exports.remove = (address) =>
  fs.rm(path.join(DIRECTORY, path.basename(address)), { force: true });

const openFile = express.static(DIRECTORY, { index: false, redirect: false });

/**
 * Express middleware that answers requests for stored images. Anything else
 * in the folder stays closed: before uploads were checked, a web page could be
 * stored there too.
 */
exports.serve = (req, res, next) => {
  if (!IMAGE_NAME.test(req.path)) return next();
  // The website runs on another address than the API
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  openFile(req, res, next);
};
