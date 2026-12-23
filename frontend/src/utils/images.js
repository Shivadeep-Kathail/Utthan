/** Addresses and rules for uploaded images. */

export const IMAGE_TYPES = 'image/jpeg,image/png,image/webp,image/gif';
export const MAX_GALLERY_IMAGES = 8;
const MAX_MEGABYTES = 5;

/**
 * The full address of an image. Uploaded images are stored as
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
