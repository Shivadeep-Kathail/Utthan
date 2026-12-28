import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * "Page 1 of 3 · 60 users" with previous and next buttons, below a list. The
 * next page starts at the top. With a single page it is only "7 users".
 */
function Pager({ page, totalPages, total, noun, onChange }) {
  const turnTo = (next) => {
    window.scrollTo(0, 0);
    onChange(next);
  };
  const count = `${total} ${noun}${total !== 1 ? 's' : ''}`;

  if (totalPages <= 1) return <p className="pt-2 text-sm text-muted-foreground">{count}</p>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-2">
      <p className="text-sm text-muted-foreground">
        Page {page} of {totalPages} · {count}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => turnTo(page - 1)}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => turnTo(page + 1)}
        >
          Next
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export { Pager };
