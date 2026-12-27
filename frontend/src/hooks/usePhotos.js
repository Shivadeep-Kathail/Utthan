import { useEffect, useRef } from 'react';
import { uploadImage } from '@/api/campaigns.api';
import { getFileError } from '@/utils/images';

let lastId = 0;

/** It has neither an address nor an error yet. */
export const isUploading = ({ url, error }) => !url && !error;

/**
 * The photos of a campaign, and their uploads. The photos are in the form
 * itself, as lists with the names 'coverImage' and 'images', so they are
 * checked with its other answers:
 *
 *   { id, file, preview, progress, url, error }
 *
 * `preview` is an address that only this page can open. `progress` goes from 0
 * to 1. `url` is there once the server has the photo, or `error` when it
 * doesn't. Those that were saved before only have an `id`, and the same `url`
 * and `preview`, see toAnswers.
 *
 *   add(name, files, max)   returns what is wrong with those it left out
 *   retry(name, photo)
 *   remove(name, photo)
 *   waitForAll()            until no photo is on its way any more
 */
export function usePhotos({ getValues, setValue, getFieldState }) {
  const uploads = useRef(new Map()); // id → { request, stop }

  // Leaving the page ends them, and frees the pictures
  useEffect(() => {
    const running = uploads.current;
    return () => {
      running.forEach(({ stop }) => stop());
      ['coverImage', 'images'].flatMap((name) => getValues(name)).forEach(({ preview }) => {
        URL.revokeObjectURL(preview);
      });
    };
  }, [getValues]);

  const set = (name, photos) =>
    setValue(name, photos, { shouldDirty: true, shouldValidate: getFieldState(name).invalid });

  const upload = (name, { id, file }) => {
    // It looks for the photo every time, because others come and go meanwhile
    const change = (changes) =>
      set(name, getValues(name).map((one) => (one.id === id ? { ...one, ...changes } : one)));

    const controller = new AbortController();
    change({ progress: 0, error: undefined });
    const request = uploadImage(file, {
      signal: controller.signal,
      onUploadProgress: ({ progress }) => change({ progress }),
    })
      .then(
        ({ data }) => change({ url: data.url }),
        (err) => change({ error: err.message }),
      )
      .finally(() => uploads.current.delete(id));
    uploads.current.set(id, { request, stop: () => controller.abort() });
  };

  return {
    add: (name, files, max) => {
      const problems = files.map(getFileError).filter(Boolean);
      const room = max - getValues(name).length;
      const good = files.filter((file) => !getFileError(file));
      if (good.length > room) {
        problems.push(max === 1 ? 'Choose one cover photo.' : `You can add at most ${max} photos.`);
      }

      const added = good.slice(0, room).map((file) => {
        lastId += 1;
        return { id: lastId, file, preview: URL.createObjectURL(file) };
      });
      if (added.length > 0) set(name, [...getValues(name), ...added]);
      added.forEach((photo) => upload(name, photo));
      return problems.join(' ');
    },
    retry: upload,
    remove: (name, photo) => {
      uploads.current.get(photo.id)?.stop();
      URL.revokeObjectURL(photo.preview);
      set(name, getValues(name).filter(({ id }) => id !== photo.id));
    },
    waitForAll: () => Promise.all([...uploads.current.values()].map(({ request }) => request)),
  };
}
