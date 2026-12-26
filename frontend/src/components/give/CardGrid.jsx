import { CardSkeleton } from '@/components/feedback/CardSkeleton';
import { cn } from '@/lib/utils';

/** Campaign cards next to the form, where there is only room for two, or for one. */
function CardGrid({ className, ...props }) {
  return (
    <div
      className={cn(
        'campaigns-grid min-[60rem]:grid-cols-1! min-[66rem]:grid-cols-2!',
        className,
      )}
      {...props}
    />
  );
}

function CardsLoading({ className }) {
  return (
    <CardGrid className={cn('appears-late', className)} aria-busy="true">
      {Array.from({ length: 2 }, (_, i) => <CardSkeleton key={i} />)}
    </CardGrid>
  );
}

export { CardGrid, CardsLoading };
