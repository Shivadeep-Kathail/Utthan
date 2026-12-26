import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** The shape of a campaign card. It stands still, and has no text to read out. */
function CardSkeleton({ isShort = false }) {
  return (
    <div
      className="overflow-hidden rounded-[14px] border border-border bg-card"
      aria-hidden="true"
    >
      <Skeleton className={cn('w-full rounded-none', isShort ? 'aspect-video' : 'aspect-4/3')} />
      <div className="space-y-3 p-4">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-6 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

export { CardSkeleton };
