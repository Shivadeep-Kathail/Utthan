import { lazy, Suspense } from 'react';
import { Controller } from 'react-hook-form';
import { PhotoField } from '@/components/create/PhotoField';
import { Spinner } from '@/components/ui/spinner';
import { MAX_GALLERY_IMAGES } from '@/utils/images';

// The map is large, so the rest of the form doesn't wait for it
const LocationPicker = lazy(async () => {
  const module = await import('@/components/campaigns/LocationPicker');
  return { default: module.LocationPicker };
});

const FILES = 'JPEG, PNG, WebP or GIF, up to 5 MB';

/**
 * Where it is, and what it looks like. `photos` is from usePhotos, `placeHint`
 * says what the place is for, and `moveLimit` is how far an approved campaign
 * can be moved, see LocationPicker.
 */
function PlaceFields({ form, photos, placeHint, moveLimit }) {
  const { control, formState: { errors } } = form;

  return (
    <div className="space-y-8">
      <Controller
        name="location"
        control={control}
        render={({ field }) => (
          <Suspense
            fallback={<div className="flex min-h-96 items-center justify-center"><Spinner size="lg" /></div>}
          >
            <LocationPicker
              value={field.value}
              onChange={field.onChange}
              hint={placeHint}
              limit={moveLimit}
              error={
                errors.location?.address?.message ||
                errors.location?.coordinates?.message ||
                errors.location?.message
              }
            />
          </Suspense>
        )}
      />

      <Controller
        name="coverImage"
        control={control}
        render={({ field: { name, value } }) => (
          <PhotoField
            id="campaign-cover"
            label="Cover photo"
            hint={`${FILES}. People see it first.`}
            error={errors.coverImage?.message}
            photos={value}
            max={1}
            nameOf={() => 'Cover photo'}
            shape="aspect-video"
            className="max-w-md"
            onAdd={(files) => photos.add(name, files, 1)}
            onRemove={(photo) => photos.remove(name, photo)}
            onRetry={(photo) => photos.retry(name, photo)}
          />
        )}
      />

      <Controller
        name="images"
        control={control}
        render={({ field: { name, value } }) => (
          <PhotoField
            id="campaign-photos"
            label="More photos (optional)"
            hint={`${value.length} of ${MAX_GALLERY_IMAGES} photos. ${FILES} each.`}
            error={errors.images?.message}
            photos={value}
            max={MAX_GALLERY_IMAGES}
            nameOf={(index) => `Photo ${index + 1}`}
            shape="aspect-4/3"
            className="grid grid-cols-[repeat(auto-fill,minmax(min(9rem,100%),1fr))] gap-3"
            onAdd={(files) => photos.add(name, files, MAX_GALLERY_IMAGES)}
            onRemove={(photo) => photos.remove(name, photo)}
            onRetry={(photo) => photos.retry(name, photo)}
          />
        )}
      />
    </div>
  );
}

export { PlaceFields };
