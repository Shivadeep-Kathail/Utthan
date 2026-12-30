/** Addresses and rules for uploaded images. */

export const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/gif';
export const MAX_GALLERY_IMAGES = 8;
const MAX_MEGABYTES = 5;

/**
 * The full address of an image. Those in the folder of the server are stored as
 * "/uploads/a.png", without the server's name, so it is added here. Any other
 * address is used as it is.
 */
export function getImageUrl(address) {
  if (!address?.startsWith('/uploads/')) return address;
  const api = new URL(
    import.meta.env.VITE_API_BASE_URL ?? '/',
    window.location.origin,
  );
  return new URL(address, api).href;
}

const IN_CLOUDINARY = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/.+)$/;
// Each one is a new picture that counts towards what we may use there
const WIDTHS = [400, 800, 1600];

/**
 * The same image in several widths, for `srcSet`, so that a phone doesn't load
 * more than it can show. Cloudinary makes them when somebody asks for one, in
 * the format that suits the browser. Other images only have one size.
 */
export function getSrcSet(address) {
  const [, start, end] = IN_CLOUDINARY.exec(address) ?? [];
  if (!start) return undefined;
  return WIDTHS
    .map((width) => `${start}c_limit,f_auto,q_auto,w_${width}/${end} ${width}w`)
    .join(', ');
}

/**
 * What is wrong with a chosen file, or '' when it can be uploaded. The server
 * checks the same and more, but this answers at once.
 */
export function getFileError(file) {
  if (!IMAGE_TYPES.split(',').includes(file.type)) {
    return `${file.name} is not a JPEG, PNG, WebP or GIF image.`;
  }
  if (file.size > MAX_MEGABYTES * 1024 * 1024) {
    return `${file.name} is too large. The limit is ${MAX_MEGABYTES} MB.`;
  }
  return '';
}
