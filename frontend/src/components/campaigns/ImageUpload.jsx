import { useState } from 'react';
import { ImagePlus, X, AlertCircle } from 'lucide-react';
import { Spinner } from '@/components/ui/spinner';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { FieldError } from '@/components/feedback/FieldError';
import { uploadImage } from '@/api/campaigns.api';
import { getFileError, IMAGE_TYPES } from '@/utils/images';

/**
 * ImageUpload — choose, preview and remove the cover image.
 *
 * Props:
 *   value             — address of the uploaded image, or ''
 *   onChange          — called with the new address, or '' to clear
 *   onUploadingChange — called with true while an upload is running
 *   error             — validation error message from the parent form
 */
export function ImageUpload({ value, onChange, onUploadingChange, error }) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const setUploading = (uploading) => {
    setIsUploading(uploading);
    onUploadingChange(uploading);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // So that choosing the same file again is noticed
    e.target.value = '';

    const fileError = getFileError(file);
    setUploadError(fileError);
    if (fileError) return;

    setUploading(true);
    try {
      const res = await uploadImage(file);
      onChange(res.data.url);
    } catch (err) {
      setUploadError(err.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const displayError = uploadError || error;

  return (
    <div className="image-upload">
      <span className="form-label" id="cover-image-label">
        <ImagePlus className="inline size-4 mr-1" aria-hidden="true" />
        Cover Image
      </span>

      {value ? (
        <div className="image-upload-preview-wrap">
          <CampaignImage
            address={value}
            alt="Campaign cover preview"
            className="image-upload-preview"
            fallback={
              <p className="image-upload-missing">
                This image can&apos;t be shown. Remove it to choose another one.
              </p>
            }
          />
          <button
            type="button"
            className="image-upload-remove"
            onClick={() => {
              onChange('');
              setUploadError('');
            }}
            aria-label="Remove cover image"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <label className={`image-upload-zone ${isUploading ? 'is-uploading' : ''}`}>
          <input
            id="campaign-cover-image"
            type="file"
            accept={IMAGE_TYPES}
            className="sr-only"
            onChange={handleFileChange}
            disabled={isUploading}
            aria-labelledby="cover-image-label"
            aria-invalid={!!displayError}
            aria-describedby={displayError ? 'cover-image-error' : undefined}
          />
          {isUploading ? (
            <span className="image-upload-loading">
              <Spinner size="md" />
              <span>Uploading…</span>
            </span>
          ) : (
            <span className="image-upload-placeholder">
              <ImagePlus className="size-8 text-muted-foreground" aria-hidden="true" />
              <span className="image-upload-placeholder-text">
                Click to upload a cover image
              </span>
              <span className="image-upload-placeholder-hint">
                JPEG, PNG, WebP or GIF · Max 5 MB
              </span>
            </span>
          )}
        </label>
      )}

      {displayError && (
        <FieldError id="cover-image-error">
          <AlertCircle className="inline size-3.5 mr-1" aria-hidden="true" />
          {displayError}
        </FieldError>
      )}
    </div>
  );
}
