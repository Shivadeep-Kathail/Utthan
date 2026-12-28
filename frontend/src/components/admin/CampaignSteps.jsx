import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/** The arrow to the campaign before or after this one. `go` is null at the end. */
function Step({ label, shortcut, icon: Icon, go }) {
  return (
    <Tooltip text={label} shortcut={shortcut}>
      <Button
        variant="ghost"
        size="icon"
        // 44px also with larger text, so on a phone all of it stays on one line
        className="size-[44px]"
        aria-label={label}
        aria-keyshortcuts={shortcut}
        disabled={!go}
        focusableWhenDisabled
        onClick={go ?? undefined}
      >
        <Icon className="size-5" aria-hidden="true" />
      </Button>
    </Tooltip>
  );
}

/**
 * Where a campaign is in the queue, between the arrows to the ones before and
 * after it: "‹ 1 of 11 ›". The number has the place of the largest one, so the
 * arrows stay under the pointer. `position` is null when it has left the queue.
 */
function CampaignSteps({ position, total, goPrevious, goNext, className }) {
  return (
    <div className={cn('flex shrink-0 items-center', className)}>
      <Step label="Previous campaign" shortcut="K" icon={ChevronLeft} go={goPrevious} />
      <p
        data-widest={`${total} of ${total}`}
        className="grid justify-items-center text-sm whitespace-nowrap text-muted-foreground after:invisible after:h-0 after:content-[attr(data-widest)]"
      >
        {position && `${position} of ${total}`}
      </p>
      <Step label="Next campaign" shortcut="J" icon={ChevronRight} go={goNext} />
    </div>
  );
}

export { CampaignSteps };
