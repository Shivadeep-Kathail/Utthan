/**
 * Keeps photos in Cloudinary, for hosts that lose their files at every restart.
 * imageStorage.js uses this once the settings for it are there.
 *
 * Messages from here never contain the key or the secret, so they can be
 * logged.
 *
 * https://cloudinary.com/documentation/image_upload_api_reference
 * https://cloudinary.com/documentation/admin_api
 */
const { getCloudinary } = require('../config/settings');
const AppError = require('../utils/appError');
const { findPublicId } = require('../utils/images');
const log = require('../utils/log');

const ADDRESS = 'https://api.cloudinary.com/v1_1';
const TIMEOUT = 30 * 1000;
const PAGE = 500; // the most it lists at once
// Before it keeps a photo: at most 2000 pixels wide and high, and without what
// phones write into it, such as the place where it was taken
const PREPARE = 'c_limit,fl_force_strip,h_2000,w_2000';

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Something is wrong with Cloudinary. `status` is its answer, if there is one. */
const fail = (reason, status) => {
  const { key, secret } = getCloudinary();
  const text = reason.replaceAll(secret, '[secret]').replaceAll(key, '[key]');
  throw Object.assign(new Error(`Cloudinary: ${text}`), { status });
};

/** Send `form` when there is one, or else only ask. */
const send = async (path, { query, form } = {}) => {
  const { cloud, key, secret } = getCloudinary();
  const login = Buffer.from(`${key}:${secret}`).toString('base64');
  let res, answer;
  try {
    res = await fetch(
      `${ADDRESS}/${cloud}/${path}${query ? `?${new URLSearchParams(query)}` : ''}`,
      {
        method: form ? 'POST' : 'GET',
        headers: { Authorization: `Basic ${login}` },
        body: form,
        signal: AbortSignal.timeout(TIMEOUT),
      },
    );
    answer = parse(await res.text());
  } catch (err) {
    return fail(
      err.name === 'TimeoutError'
        ? `no answer within ${TIMEOUT / 1000} seconds`
        : `the request failed (${err.cause?.code ?? err.name})`,
    );
  }
  if (!res.ok || !answer) {
    const reason = answer?.error?.message ?? 'without a reason';
    return fail(`${res.status} ${reason}`, res.status);
  }
  return answer;
};

const upload = async (buffer, name) => {
  const { folder } = getCloudinary();
  const form = new FormData();
  form.append('file', new Blob([buffer]), name);
  form.append('public_id', `${folder}/${name}`);
  form.append('asset_folder', folder); // where people find it on their website
  form.append('overwrite', 'false');
  form.append('transformation', PREPARE);

  const { secure_url: address } = await send('image/upload', { form });
  // No campaign could use any other
  if (!findPublicId(address)) fail('the address of the new photo is not ours');
  return address;
};

/** Store an image under this name, and return its address. */
exports.save = async (buffer, name) => {
  try {
    return await upload(buffer, name);
  } catch (err) {
    log.error(err.message);
    if (err.status === 400) {
      throw new AppError(
        "This photo can't be used. It may be damaged, or have more than 25 megapixels. Please choose another one.",
        400,
      );
    }
    throw new AppError(
      "Photos can't be stored right now. Please try again in a few minutes.",
      503,
    );
  }
};

/**
 * Every image that was uploaded into our folder, as { address, savedAt }. Or an
 * error, but never only some of them. What people put there by hand can have
 * other names. It is left out, because nobody here knows what it is for.
 */
exports.list = async () => {
  const query = { prefix: `${getCloudinary().folder}/`, max_results: PAGE };
  const images = [];
  do {
    const answer = await send('resources/image/upload', { query });
    if (!Array.isArray(answer.resources)) fail('the list has no photos in it');
    images.push(...answer.resources);
    query.next_cursor = answer.next_cursor;
  } while (query.next_cursor);

  return images
    .filter(({ secure_url: address }) => findPublicId(address))
    .map(({ secure_url: address, created_at: createdAt }) => ({
      address,
      savedAt: Date.parse(createdAt),
    }));
};

/** Delete an image for good. Only from our own folder. */
exports.remove = async (address) => {
  const id = findPublicId(address);
  if (!id) throw new Error('This photo is not in our folder.');
  const form = new URLSearchParams({
    public_id: id,
    invalidate: 'true', // also the copies on their servers around the world
  });
  const { result } = await send('image/destroy', { form });
  if (result !== 'ok' && result !== 'not found') {
    fail(`a photo was not deleted (${result})`);
  }
};
