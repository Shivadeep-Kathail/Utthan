import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageOff } from 'lucide-react';
import { useHeld } from '@/hooks/useHeld';
import { cn } from '@/lib/utils';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';

// Shorter ones are taps, or meant to scroll
const SWIPE_PX = 50;

const NoPhoto = () => (
  <span className="flex size-full min-h-24 flex-col items-center justify-center gap-1.5 bg-muted p-2 text-center text-xs text-muted-foreground">
    <ImageOff className="size-5" aria-hidden="true" />
    This photo can’t be shown
  </span>
);

/**
 * Photos of a campaign. One opens larger, and from there the arrow keys, the
 * two buttons or a swipe go to the others.
 */
function PhotoGrid({ images, title, className }) {
  const [open, setOpen] = useState(null); // its place in the list
  const shown = useHeld(open, open === null) ?? 0; // while it closes too
  const swipe = useRef(null);
  const name = (i) => `${title} — photo ${i + 1}`;

  const goTo = (i) => { if (i >= 0 && i < images.length) setOpen(i); };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowLeft') goTo(shown - 1);
    if (event.key === 'ArrowRight') goTo(shown + 1);
  };
  const handleTouchStart = ({ touches }) => {
    // Two fingers zoom in
    swipe.current =
      touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
  };
  const handleTouchEnd = ({ changedTouches }) => {
    if (!swipe.current) return;
    const x = changedTouches[0].clientX - swipe.current.x;
    const y = changedTouches[0].clientY - swipe.current.y;
    swipe.current = null;
    if (Math.abs(x) > SWIPE_PX && Math.abs(x) > Math.abs(y)) goTo(shown - Math.sign(x));
  };

  return (
    <>
      <ul className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3', className)}>
        {images.map((address, i) => (
          <li key={i}>
            <button
              type="button"
              className="block aspect-4/3 w-full cursor-pointer overflow-hidden rounded-[14px] border border-border bg-muted"
              onClick={() => setOpen(i)}
            >
              <CampaignImage
                address={address}
                alt={name(i)}
                className="size-full object-cover"
                sizes="(min-width: 80rem) 26rem, (min-width: 40rem) 33vw, 50vw"
                loading="lazy"
                fallback={<NoPhoto />}
              />
            </button>
          </li>
        ))}
      </ul>

      <Dialog open={open !== null} onOpenChange={(isOpen) => { if (!isOpen) setOpen(null); }}>
        <DialogContent className="sm:max-w-4xl" onKeyDown={handleKeyDown}>
          <DialogHeader>
            <DialogTitle>Photos</DialogTitle>
            <DialogDescription aria-live="polite">
              Photo {shown + 1} of {images.length}
            </DialogDescription>
          </DialogHeader>
          <div
            className="h-[65dvh] touch-pan-y touch-pinch-zoom overflow-hidden rounded-xl bg-muted"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <CampaignImage
              key={shown}
              address={images[shown]}
              alt={name(shown)}
              className="size-full object-contain"
              sizes="(min-width: 60rem) 56rem, 100vw"
              fallback={<NoPhoto />}
            />
          </div>
          {images.length > 1 && (
            <div className="flex flex-wrap justify-between gap-3">
              <Button
                variant="outline"
                disabled={shown === 0}
                focusableWhenDisabled
                onClick={() => goTo(shown - 1)}
              >
                <ChevronLeft aria-hidden="true" />
                Previous
              </Button>
              <Button
                variant="outline"
                disabled={shown === images.length - 1}
                focusableWhenDisabled
                onClick={() => goTo(shown + 1)}
              >
                Next
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The last section of the campaign page. */
function CampaignPhotos({ campaign }) {
  return (
    <section aria-labelledby="photos" className="mt-14 border-t border-border pt-8">
      <h2 id="photos" className="text-2xl font-semibold">Photos</h2>
      <PhotoGrid images={campaign.images} title={campaign.title} className="mt-4 lg:grid-cols-4" />
    </section>
  );
}

export { CampaignPhotos, PhotoGrid };
