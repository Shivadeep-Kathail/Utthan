import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * "Page 1 of 3 · 60 users" with previous and next buttons, below a list. The
 * next page starts at the top.
 */
function Pager({ page, totalPages, total, noun, onChange }) {
  const turnTo = (next) => {
    window.scrollTo(0, 0);
    onChange(next);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-2">
      <p className="text-sm text-muted-foreground">
        Page {page} of {totalPages} · {total} {noun}
        {total !== 1 ? 's' : ''}
      </p>
      <div className="flex gap-2">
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
