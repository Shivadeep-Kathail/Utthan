import { cn } from '@/lib/utils';

/**
 * What the points of a pledge and of the visitor's donations have in common:
 * a circle, and the text under or beside it. Where they stand, and the line
 * between them, is up to the track.
 */

/**
 * `icon` is only shown when the point is reached, and fades in when that
 * changes. The circle is 30px wide, or 22px with `isCompact`.
 */
function PointCircle({ icon: Icon, isReached, isCompact = false }) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200',
        isCompact ? 'size-5.5' : 'size-7.5',
        isReached
          ? 'border-foreground bg-foreground text-background'
          : 'border-input bg-card',
      )}
    >
      {isReached && <Icon className={isCompact ? 'size-3' : 'size-4'} strokeWidth={3} aria-hidden="true" />}
    </span>
  );
}

function PointText({ isReached, note, children }) {
  return (
    <>
      <span className={cn('block text-sm', isReached && 'font-semibold')}>{children}</span>
      {note && <span className="block text-xs text-muted-foreground">{note}</span>}
    </>
  );
}

export { PointCircle, PointText };
