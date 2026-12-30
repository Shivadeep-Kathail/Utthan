/**
 * Where uploaded images are kept: in Cloudinary when its settings are there,
 * and otherwise in a folder on this computer.
 *
 * The rest of the app only uses these functions. An image keeps the address it
 * got when it was saved, so those in the folder stay there after a change to
 * Cloudinary.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const express = require('express');
const { getCloudinary } = require('../config/settings');
const cloudinary = require('./cloudinary');

const DIRECTORY =
  process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
const IMAGE_NAME = /\.(jpe?g|png|gif|webp)$/i;

const saveHere = async (buffer, name) => {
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

const listHere = async () => {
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

/**
 * Store an image and return its address. In the folder, that has no server name
 * in it, so it stays correct when the site moves to another server.
 */
exports.save = (buffer, extension) => {
  const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
  return getCloudinary()
    ? cloudinary.save(buffer, name)
    : saveHere(buffer, `${name}.${extension}`);
};

/** Every stored image, as { address, savedAt }. */
exports.list = () => (getCloudinary() ? cloudinary.list() : listHere());

/** Delete an image for good. */
exports.remove = (address) =>
  address.startsWith('/uploads/')
    ? fs.rm(path.join(DIRECTORY, path.basename(address)), { force: true })
    : cloudinary.remove(address);

/** The place that `list` looks at, for people. */
exports.describe = () => {
  const settings = getCloudinary();
  return settings
    ? `${settings.folder} in Cloudinary`
    : `${DIRECTORY} on this computer`;
};

const openFile = express.static(DIRECTORY, { index: false, redirect: false });

/**
 * Express middleware that answers requests for images in the folder. Anything
 * else in it stays closed: before uploads were checked, a web page could be
 * stored there too.
 */
exports.serve = (req, res, next) => {
  if (!IMAGE_NAME.test(req.path)) return next();
  // The website runs on another address than the API
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  openFile(req, res, next);
};
