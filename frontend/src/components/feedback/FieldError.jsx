import { useEffect, useRef } from 'react';
import { CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * What is wrong with a field, right below it. Always an icon and words, so it
 * isn't told by colour alone. Give it an `id`, and the field
 * `aria-describedby` with the same one.
 */
function FieldError({ children, className, ...props }) {
  if (!children) return null;

  return (
    <p
      role="alert"
      className={cn(
        'flex items-start gap-1.5 text-sm font-semibold text-destructive',
        className,
      )}
      {...props}
    >
      <CircleAlert className="mt-0.75 size-4.5 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/**
 * Everything that is wrong with a form, above its button. It takes the focus
 * when it appears, and each line goes to its field.
 *
 * `errors`: a list of { id, message }, where `id` is that of the field. Leave
 * it out when there is no field to go to. Give the summary a new `key` for
 * every attempt, so it takes the focus again.
 */
function ErrorSummary({ title = 'Please check these fields', errors }) {
  const box = useRef(null);

  useEffect(() => {
    box.current?.focus();
  }, []);

  const goTo = (event, id) => {
    const field = document.getElementById(id);
    if (!field) return;
    event.preventDefault();
    field.scrollIntoView({ block: 'center' });
    field.focus({ preventScroll: true });
  };

  return (
    <div
      ref={box}
      tabIndex={-1}
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-destructive/50 bg-destructive-tint px-4 py-3"
    >
      <CircleAlert className="mt-0.75 size-5 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0 text-sm">
        <p className="text-base font-semibold">{title}</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {errors.map(({ id, message }) => (
            <li key={`${id}-${message}`}>
              {id ? (
                <a
                  href={`#${id}`}
                  onClick={(event) => goTo(event, id)}
                  className="underline underline-offset-3 hover:decoration-2"
                >
                  {message}
                </a>
              ) : (
                message
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export { FieldError, ErrorSummary };
