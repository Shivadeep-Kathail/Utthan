import { useState } from 'react';
import { Images, Plus, X, AlertCircle } from 'lucide-react';
import { Spinner } from '@/components/ui/spinner';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { FieldError } from '@/components/feedback/FieldError';
import { uploadImage } from '@/api/campaigns.api';
import {
  getFileError,
  IMAGE_TYPES,
  MAX_GALLERY_IMAGES,
} from '@/utils/images';

/**
 * GalleryUpload — add and remove the extra photos of a campaign.
 *
 * Props:
 *   value             — list of image addresses
 *   onChange          — called with the new list
 *   onUploadingChange — called with true while an upload is running
 */
export function GalleryUpload({ value, onChange, onUploadingChange }) {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState('');

  const isFull = value.length >= MAX_GALLERY_IMAGES;

  const setUploading = (uploading) => {
    setIsUploading(uploading);
    onUploadingChange(uploading);
  };

  const handleFileChange = async (e) => {
    const chosen = [...e.target.files];
    if (chosen.length === 0) return;
    // So that choosing the same file again is noticed
    e.target.value = '';

    const errors = [];
    const files = chosen.filter((file) => {
      const fileError = getFileError(file);
      if (fileError) errors.push(fileError);
      return !fileError;
    });
    const room = MAX_GALLERY_IMAGES - value.length;
    if (files.length > room) {
      errors.push(`A gallery can have at most ${MAX_GALLERY_IMAGES} photos.`);
    }

    setError('');
    setUploading(true);
    // Photos can't be removed while this runs, so `value` stays correct
    const results = await Promise.allSettled(
      files.slice(0, room).map((file) => uploadImage(file)),
    );
    setUploading(false);

    // Keep the photos that worked, also when another one failed
    const added = results.filter((r) => r.status === 'fulfilled');
    if (added.length > 0) {
      onChange([...value, ...added.map((r) => r.value.data.url)]);
    }
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) {
      errors.push(failed.reason?.message || 'A photo could not be uploaded.');
    }
    setError(errors.join(' '));
  };

  return (
    <div className="image-upload">
      <span className="form-label" id="gallery-label">
        <Images className="inline size-4 mr-1" aria-hidden="true" />
        Gallery (optional)
      </span>

      <ul className="gallery-upload-grid" aria-labelledby="gallery-label">
        {value.map((address, index) => (
          <li key={address} className="gallery-upload-item">
            <CampaignImage address={address} alt={`Gallery photo ${index + 1}`} />
            <button
              type="button"
              className="image-upload-remove"
              onClick={() => {
                onChange(value.filter((other) => other !== address));
                setError('');
              }}
              disabled={isUploading}
              aria-label={`Remove gallery photo ${index + 1}`}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </li>
        ))}
        {!isFull && (
          <li>
            <label
              className={`image-upload-zone gallery-upload-add ${isUploading ? 'is-uploading' : ''}`}
            >
              <input
                id="campaign-gallery"
                type="file"
                multiple
                accept={IMAGE_TYPES}
                className="sr-only"
                onChange={handleFileChange}
                disabled={isUploading}
                aria-label="Add gallery photos"
                aria-describedby={error ? 'gallery-error' : undefined}
              />
              {isUploading ? (
                <Spinner size="md" />
              ) : (
                <Plus className="size-6 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="image-upload-placeholder-hint">
                {isUploading ? 'Uploading…' : 'Add photos'}
              </span>
            </label>
          </li>
        )}
      </ul>

      <p className="text-xs text-muted-foreground">
        {value.length} of {MAX_GALLERY_IMAGES} photos · JPEG, PNG, WebP or GIF ·
        Max 5 MB each
      </p>

      {error && (
        <FieldError id="gallery-error">
          <AlertCircle className="inline size-3.5 mr-1" aria-hidden="true" />
          {error}
        </FieldError>
      )}
    </div>
  );
}
