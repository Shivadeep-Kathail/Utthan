import { cn } from '@/lib/utils';

/**
 * Instead of a page that can't be shown: what happened, and one main way on.
 * `isError` is for when something broke. `action` is the button or link.
 */
function PageMessage({ icon: Icon, isError = false, title, children, action }) {
  return (
    <section
      role="alert"
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center"
    >
      <div
        className={cn(
          'flex size-16 items-center justify-center rounded-full',
          isError ? 'bg-destructive-tint text-destructive' : 'bg-accent text-foreground',
        )}
      >
        <Icon className="size-8" aria-hidden="true" />
      </div>
      <div className="max-w-md space-y-1">
        <h1 className="text-3xl font-semibold text-balance outline-none md:text-4xl">{title}</h1>
        <p className="text-pretty text-muted-foreground">{children}</p>
      </div>
      {/* A long text wraps on a small screen with large text, instead of sticking out */}
      <div className="mt-2 flex flex-col items-center gap-2 *:h-auto *:min-h-11 *:max-w-full *:py-1.5 *:whitespace-normal">
        {action}
      </div>
    </section>
  );
}

export { PageMessage };
