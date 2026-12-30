/**
 * Stands in for Cloudinary, with the parts of it that services/cloudinary.js
 * uses. The photos are only in memory.
 *
 * https://cloudinary.com/documentation/image_upload_api_reference
 * https://cloudinary.com/documentation/admin_api
 */
const { findExtension } = require('../utils/images');

const HOST = 'api.cloudinary.com';
const SETTINGS = {
  CLOUDINARY_CLOUD_NAME: 'test-cloud',
  CLOUDINARY_API_KEY: '123456789012345',
  CLOUDINARY_API_SECRET: 'test-cloudinary-secret',
  CLOUDINARY_FOLDER: 'utthan-test',
};
const CLOUD = SETTINGS.CLOUDINARY_CLOUD_NAME;
const LOGIN = Buffer.from(
  `${SETTINGS.CLOUDINARY_API_KEY}:${SETTINGS.CLOUDINARY_API_SECRET}`,
).toString('base64');

const fail = (status, message) =>
  Response.json({ error: { message } }, { status });

const photos = new Map(); // public ID → { address, createdAt, … }

/** Put a photo there, as if it was uploaded some time ago. */
const add = (id, { extension = 'png', age = 0, ...rest } = {}) => {
  const photo = {
    address: `https://res.cloudinary.com/${CLOUD}/image/upload/v1767100000/${id}.${extension}`,
    createdAt: new Date(Date.now() - age),
    ...rest,
  };
  photos.set(id, photo);
  return photo.address;
};

const upload = async ({ fields }) => {
  const { file, public_id: id, ...options } = fields;
  const content = Buffer.from(await file.arrayBuffer());
  const extension = findExtension(content);
  if (!extension) return fail(400, 'Invalid image file');
  return Response.json({
    public_id: id,
    secure_url: add(id, { extension, content, options }),
  });
};

const list = ({ query }) => {
  const { prefix = '', max_results: max = 10, next_cursor: from = 0 } = query;
  const found = [...photos].filter(([id]) => id.startsWith(prefix)).sort();
  const end = Number(from) + Math.min(max, 500, cloudinary.pageSize);
  return Response.json({
    resources: found.slice(from, end).map(([id, { address, createdAt }]) => ({
      public_id: id,
      secure_url: address,
      created_at: createdAt.toISOString().replace(/\.\d+/, ''),
    })),
    ...(end < found.length && { next_cursor: String(end) }),
  });
};

const destroy = ({ fields }) =>
  Response.json({
    result: photos.delete(fields.public_id) ? 'ok' : 'not found',
  });

const ANSWERS = {
  'POST image/upload': upload,
  'GET resources/image/upload': list,
  'POST image/destroy': destroy,
};

const cloudinary = {
  HOST,
  SETTINGS,
  photos,
  add,
  /** Everything that was asked, as { action, fields, query }. */
  requests: [],
  /** Like the real one, but a test doesn't need 500 photos for two pages. */
  pageSize: 500,
  fail,
  /** A test can replace this to act like Cloudinary refuses or is down. */
  respond: (request) => ANSWERS[request.action](request),
  /** What fetch gives for an address of Cloudinary. */
  fetch: async (address, { method = 'GET', headers = {}, body } = {}) => {
    const { pathname, searchParams } = new URL(address);
    const [, , cloud, ...path] = pathname.split('/');
    const request = {
      action: `${method} ${path.join('/')}`,
      fields: Object.fromEntries(body ?? []),
      query: Object.fromEntries(searchParams),
    };
    cloudinary.requests.push(request);
    if (cloud !== CLOUD) return fail(401, `Invalid cloud_name ${cloud}`);
    if (headers.Authorization !== `Basic ${LOGIN}`) {
      // The real one repeats the key, too
      return fail(401, `Unknown API key ${process.env.CLOUDINARY_API_KEY}`);
    }
    return cloudinary.respond(request);
  },
};

module.exports = cloudinary;
