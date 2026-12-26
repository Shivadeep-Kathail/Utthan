import { useRef } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { CAN_HOVER, useMediaQuery } from '@/hooks/useMediaQuery';
import { cn } from '@/lib/utils';

/** The text in pieces: { text }, and { text, id } for the words of an item. */
function split(text, words) {
  const pieces = [];
  let end = 0;
  for (const word of words) {
    pieces.push({ text: text.slice(end, word.start) });
    pieces.push({ text: text.slice(word.start, word.end), id: word.id });
    end = word.end;
  }
  return [...pieces, { text: text.slice(end) }];
}

const contains = ({ left, right, top, bottom }, { clientX: x, clientY: y }) =>
  x >= left && x <= right && y >= top && y <= bottom;

/**
 * A field whose words can be underlined, to show which item each is about. It
 * is as high as its text.
 *
 * A field can't underline a part of its text. So the same text is written over
 * it, invisible, on the same lines, and only its underlines can be seen.
 *
 * - words:       from findWords
 * - active:      the id of the item whose words are underlined, or null
 * - onActivate:  gets the id of the words under the mouse or the cursor, or null
 */
function LinkedTextarea({ value, words, active, onActivate, className, ...props }) {
  const copy = useRef(null);
  const pointedAt = useRef(null);
  const canHover = useMediaQuery(CAN_HOVER);

  // Only when it changes. The mouse may rest while somebody moves the cursor
  const point = (id) => {
    if (pointedAt.current === id) return;
    pointedAt.current = id;
    onActivate(id);
  };
  const handleMouseMove = (event) => {
    const mark = [...copy.current.querySelectorAll('[data-item]')].find((one) =>
      [...one.getClientRects()].some((box) => contains(box, event)));
    point(mark ? Number(mark.dataset.item) : null);
  };
  // Also when it was moved there with the keyboard, or by a tap
  const handleSelect = ({ currentTarget: { selectionStart: cursor } }) =>
    onActivate(words.find(({ start, end }) => cursor >= start && cursor <= end)?.id ?? null);

  return (
    <div className="grid min-w-0 flex-1">
      <Textarea
        value={value}
        className={cn('col-start-1 row-start-1 resize-none overflow-hidden', className)}
        onMouseMove={canHover ? handleMouseMove : undefined}
        onMouseLeave={() => point(null)}
        onSelect={handleSelect}
        onBlur={() => onActivate(null)}
        {...props}
      />
      <div
        ref={copy}
        aria-hidden="true"
        className={cn(
          'pointer-events-none col-start-1 row-start-1 min-w-0 border-[1.5px] border-transparent px-3 py-2 wrap-break-word whitespace-pre-wrap text-transparent forced-colors:hidden',
          className,
        )}
      >
        {split(value, words).map(({ text, id }, index) => (
          id === undefined ? text : (
            <span
              // Two items can have the same words, but not at the same place
              key={index}
              data-item={id}
              className={cn(
                'underline decoration-transparent decoration-2 underline-offset-4 transition-colors',
                id === active && 'decoration-foreground',
              )}
            >
              {text}
            </span>
          )
        ))}
        {/* So that an empty last line counts too */}
        {'\u200b'}
      </div>
    </div>
  );
}

export { LinkedTextarea };
