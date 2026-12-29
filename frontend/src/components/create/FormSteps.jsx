import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The number of a step, a tick when it is done, or that something is wrong. */
function StepMark({ number, isCurrent, isDone, hasErrors }) {
  const inside = () => {
    if (hasErrors) return '!';
    return isDone ? <Check className="size-4" strokeWidth={3} /> : number;
  };

  return (
    <span
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-input text-sm',
        isCurrent && 'border-foreground bg-foreground font-semibold text-background',
        isDone && 'text-foreground',
        hasErrors && 'border-destructive bg-transparent font-bold text-destructive',
      )}
      aria-hidden="true"
    >
      {inside()}
    </span>
  );
}

/**
 * The steps of a long form, next to it on a computer. Those that were reached
 * can be opened. `errors` says for each step whether something in it is wrong.
 *
 * It is moved to the left by the padding of its rows, so that the circles stand
 * below the first letter of the page's title, and up by as much as a row is
 * higher than the heading of a step, so that the first one is on its line.
 *
 * The divider to the form is a part of it, so it stays next to the steps while
 * the form scrolls. It goes from the first circle to the last one.
 */
function StepList({ steps, current, reached, errors, isBusy, onOpen, className }) {
  return (
    <nav aria-label="Steps" className={cn('-mt-1.5 -ml-2 flex', className)}>
      {/* 200 or 256px, and the 8px to the left of the circles */}
      <ol className="w-52 shrink-0 space-y-1 min-[75rem]:w-66">
        {steps.map(({ key, name }, index) => {
          const isCurrent = index === current;
          const isDone = !isCurrent && index < reached;
          const row = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-sm';
          const label = (
            <>
              <StepMark
                number={index + 1}
                isCurrent={isCurrent}
                isDone={isDone}
                hasErrors={errors[index]}
              />
              {name}
              {errors[index] && <span className="sr-only">, has errors</span>}
              {isDone && !errors[index] && <span className="sr-only">, done</span>}
            </>
          );
          return (
            <li key={key}>
              {isCurrent || index > reached ? (
                <p
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cn(row, isCurrent ? 'font-semibold' : 'text-muted-foreground')}
                >
                  {label}
                </p>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onOpen(index)}
                  className={cn(row, 'cursor-pointer transition-colors hover:bg-accent disabled:cursor-default')}
                >
                  {label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <div
        // The space isn't in rem: with larger text the form needs it more. Above
        // and below is what a row is higher than its circle
        className="mx-[32px] my-2 w-px shrink-0 bg-border min-[75rem]:mx-[56px]"
        aria-hidden="true"
        data-slot="divider"
      />
    </nav>
  );
}

/**
 * One step, with its name as a heading. All steps that were reached stay in the
 * page, so that an upload goes on and the map stays where it is. Those that
 * aren't open can't be seen or reached with the keyboard.
 *
 * `view` says which step is open and what gets the focus, see useCampaignSteps.
 */
function FormStep({ index, count, name, view, children }) {
  const start = useRef(null);
  const heading = useRef(null);
  const box = useRef(null);
  const isOpen = view.step === index;

  useEffect(() => {
    if (!isOpen || !view.focus) return;
    const wrong =
      view.focus === 'error' && box.current.querySelector('[aria-invalid="true"], [data-invalid]');
    if (wrong) {
      wrong.scrollIntoView({ block: 'center' });
      wrong.focus({ preventScroll: true });
    } else {
      start.current.scrollIntoView({ block: 'nearest' });
      heading.current.focus({ preventScroll: true });
    }
  }, [isOpen, view]);

  return (
    <div
      ref={box}
      hidden={!isOpen}
      className={cn(view.focus === 'heading' && 'animate-in duration-200 fade-in-0 slide-in-from-top-2')}
    >
      <div ref={start} className="scroll-mt-20">
        <p className="text-sm text-muted-foreground min-[60rem]:sr-only">
          Step {index + 1} of {count}
        </p>
        <h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">
          {name}
        </h2>
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}

export { FormStep, StepList };
