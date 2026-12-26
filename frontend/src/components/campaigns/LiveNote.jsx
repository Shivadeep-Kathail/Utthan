import { useLiveNote } from '@/hooks/useLiveNote';

/**
 * Says for a moment what other people just gave: "₹2,500 just arrived". Never
 * who it was, and never the visitor's own gift.
 *
 * - name, total, start:  see useLiveNote
 * - describe:            writes the note for an amount
 *
 * It has its place on the line below the stitches, so nothing moves.
 */
function LiveNote({ name, total, start, describe }) {
  const amount = useLiveNote({ name, total, start });

  return (
    <p role="status" className="text-right font-semibold text-foreground">
      {amount > 0 && (
        <span className="animate-in duration-200 fade-in-0">{describe(amount)}</span>
      )}
    </p>
  );
}

export { LiveNote };
