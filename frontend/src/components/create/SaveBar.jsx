import { useEffect, useRef } from 'react';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';
import { useClearOfBar } from '@/hooks/useClearOfBar';
import { cn } from '@/lib/utils';
import { announce } from '@/utils/announce';

/**
 * The row with "Save changes" at the end of a form. While something is changed
 * it stays at the bottom of the screen, until its own place is reached. It has
 * the same height in both cases, so nothing on the page moves.
 *
 * - isChanged:    there is something to save
 * - canSave:      the button can be pressed, otherwise it is dimmed
 * - state, sendingLabel: of the button, see Button
 * - error:        what the server said. It is here, so it is always seen
 * - hasLine:      its line is there even when nothing is changed
 * - columns:      classes for the columns of the form, if it has any
 */
function SaveBar({ isChanged, canSave, state, sendingLabel, error, hasLine, columns }) {
  const bar = useRef(null);
  useClearOfBar(bar, isChanged);

  const isUnsaved = isChanged && state !== 'done';
  useEffect(() => { if (isUnsaved) announce('Unsaved changes'); }, [isUnsaved]);

  return (
    <div
      ref={bar}
      className={cn(
        'border-t border-transparent py-3',
        hasLine && 'border-border',
        // On a phone it is as wide as the screen
        isChanged && 'sticky bottom-0 z-20 border-border bg-background max-md:-mx-4 max-md:px-4',
      )}
    >
      <div className={columns}>
        <div className={cn('min-w-0 space-y-3', columns && 'min-[60rem]:col-start-2')}>
          <FieldError>{error}</FieldError>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button
              type="submit"
              className="max-sm:grow"
              state={state}
              sendingLabel={sendingLabel}
              doneLabel="Saved"
              disabled={!canSave}
              // It is dimmed again when a change is undone
              focusableWhenDisabled
            >
              Save changes
            </Button>
            {isUnsaved && (
              // Next to a wide button on a phone it takes two lines
              <p className="max-w-max grow-999 basis-[min-content] text-sm font-semibold">
                Unsaved changes
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export { SaveBar };
