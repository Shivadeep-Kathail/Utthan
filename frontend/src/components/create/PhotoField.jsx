import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';
import { isUploading } from '@/hooks/usePhotos';
import { cn } from '@/lib/utils';
import { IMAGE_TYPES } from '@/utils/images';

/** One photo, with how far it is or what went wrong. */
function PhotoTile({ photo, name, className, onRemove, onRetry }) {
  const { preview, progress = 0, error } = photo;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className={cn('relative bg-muted', className)}>
        <CampaignImage
          address={preview}
          alt={name}
          className={cn('size-full object-cover transition-opacity', !photo.url && 'opacity-50')}
          sizes="(min-width: 48rem) 45rem, 100vw"
          fallback={(
            // Below the button
            <p className="flex size-full items-end p-2 text-xs">
              This photo can&apos;t be shown.
            </p>
          )}
        />
        <Button
          variant="strong"
          size="icon-sm"
          className="absolute top-2 right-2"
          aria-label={`Remove ${name.toLowerCase()}`}
          onClick={onRemove}
        >
          <X aria-hidden="true" />
        </Button>
        {isUploading(photo) && (
          <div className="absolute inset-x-0 bottom-0 bg-background/90 p-2">
            <p className="text-xs font-semibold" aria-hidden="true">Uploading…</p>
            <div
              role="progressbar"
              aria-label={`Uploading ${name.toLowerCase()}`}
              aria-valuenow={Math.round(progress * 100)}
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-border"
            >
              <div
                className="h-full bg-foreground transition-[width] duration-150"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          </div>
        )}
      </div>
      {error && (
        <div className="space-y-2 p-2">
          <FieldError className="text-xs">{error}</FieldError>
          <Button variant="outline" className="w-full" onClick={onRetry}>
            Try again<span className="sr-only"> with {name.toLowerCase()}</span>
          </Button>
        </div>
      )}
    </div>
  );
}

/** Where photos are chosen or dropped. `input` are the props of its field. */
function DropBox({ className, onFiles, ...input }) {
  const [isOver, setIsOver] = useState(false);
  return (
    <label
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-input bg-card p-3 text-center transition-colors hover:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring has-aria-invalid:border-destructive',
        isOver && 'border-foreground bg-accent',
        className,
      )}
      // Without this the browser opens the file instead of dropping it here
      onDragOver={(event) => {
        event.preventDefault();
        setIsOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOver(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsOver(false);
        onFiles([...event.dataTransfer.files]);
      }}
    >
      <input
        type="file"
        accept={IMAGE_TYPES}
        className="sr-only"
        onChange={(event) => {
          const files = [...event.target.files];
          // So that choosing the same file again is noticed
          event.target.value = '';
          onFiles(files);
        }}
        {...input}
      />
      <ImagePlus className="size-6 text-muted-foreground" aria-hidden="true" />
      <span className="text-sm font-semibold">
        Choose {input.multiple ? 'photos' : 'a photo'}
        <span className="hidden [@media(hover:hover)]:inline"> or drop {input.multiple ? 'them' : 'it'} here</span>
      </span>
    </label>
  );
}

/**
 * A field for one photo, or for several with `max`. Each photo is uploaded at
 * once and has its own tile.
 *
 *   photos      the list, see usePhotos
 *   nameOf      (index) => what a photo is called: 'Photo 2'
 *   shape       classes for the size of a tile and of the box
 *   onAdd       (files) => what is wrong with those that were left out, or ''
 *   onRemove, onRetry   (photo)
 */
function PhotoField({
  id, label, hint, error, photos, max, nameOf, shape, className, onAdd, onRemove, onRetry,
}) {
  const box = useRef(null);
  const [problem, setProblem] = useState(''); // with the files that were chosen
  const isWrong = Boolean(problem || error);

  // The box goes when it is full, and a tile with its button. Without this the
  // next Tab would start at the top of the page
  const lastCount = useRef(photos.length);
  useEffect(() => {
    if (lastCount.current === photos.length) return;
    lastCount.current = photos.length;
    if (document.activeElement === document.body) box.current.focus({ preventScroll: true });
  }, [photos.length]);

  return (
    <div
      ref={box}
      id={`${id}-box`}
      role="group"
      aria-labelledby={`${id}-label`}
      tabIndex={-1}
      className="space-y-1.5 rounded-sm"
    >
      <label id={`${id}-label`} htmlFor={id} className="block text-sm font-semibold">{label}</label>
      <ul className={className}>
        {photos.map((photo, index) => (
          <li key={photo.id}>
            <PhotoTile
              photo={photo}
              name={nameOf(index)}
              className={shape}
              onRemove={() => {
                setProblem('');
                onRemove(photo);
              }}
              onRetry={() => onRetry(photo)}
            />
          </li>
        ))}
        {photos.length < max && (
          <li>
            <DropBox
              id={id}
              multiple={max > 1}
              className={shape}
              aria-labelledby={`${id}-label`}
              aria-describedby={isWrong ? `${id}-hint ${id}-error` : `${id}-hint`}
              aria-invalid={isWrong}
              onFiles={(files) => setProblem(onAdd(files))}
            />
          </li>
        )}
      </ul>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>
      {isWrong && (
        <div id={`${id}-error`} className="space-y-1">
          <FieldError>{problem}</FieldError>
          <FieldError>{error}</FieldError>
        </div>
      )}
    </div>
  );
}

export { PhotoField };
