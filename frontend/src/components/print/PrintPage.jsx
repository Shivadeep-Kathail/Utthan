import { Link } from 'react-router-dom';
import { ArrowLeft, FileX, Printer } from 'lucide-react';
import { PageError } from '@/components/feedback/PageError';
import { PageMessage } from '@/components/feedback/PageMessage';
import { PageSpinner } from '@/components/feedback/PageSpinner';
import { Logo } from '@/components/layout/Logo';
import { Button, buttonVariants } from '@/components/ui/button';
import { useDocument } from '@/hooks/useDocument';
import { usePageTitle } from '@/hooks/usePageChange';
import NotFoundPage from '@/pages/NotFoundPage';
import { getSupport } from '@/utils/support';
import { cn } from '@/lib/utils';

const NOT_FOUND = 404;
const HAS_NONE = 409; // it is theirs, but there is nothing to print. The answer says why

/**
 * A page with something to print: a white sheet, also in dark mode, so that it
 * looks like the paper. The link and the button above it aren't printed (see
 * "ON PAPER" in index.css). The browser can also save it as a PDF.
 *
 * - title:       what it is, "Event pass"
 * - load, id:    see useDocument. Give the page the `id` as its `key` too
 * - back:        where its link was: { to, label }
 * - getCampaign: gets the content, and returns the title of the campaign. It
 *                gets into the title of the page, which is also the name of the PDF
 * - children:    gets the content
 * - renderNotes: the same for what somebody has to know about it, at the bottom
 */
function PrintPage({ title, load, id, back, getCampaign, children, renderNotes }) {
  const { content, error, reload } = useDocument(load, id);
  const campaign = content && getCampaign(content);
  usePageTitle(
    (error?.status === NOT_FOUND && 'Page not found') || (campaign && `${title} for ${campaign}`),
  );

  if (error?.status === NOT_FOUND) return <NotFoundPage />;
  if (error?.status === HAS_NONE) {
    return (
      <PageMessage
        icon={FileX}
        title={`No ${title.toLowerCase()}`}
        action={<Link to={back.to} className={buttonVariants()}>Go to {back.label}</Link>}
      >
        {error.message}
      </PageMessage>
    );
  }
  if (error) return <PageError isPage error={error} onRetry={reload} />;
  if (!content) return <PageSpinner message="Loading…" />;

  const support = getSupport();

  return (
    <div className="mx-auto max-w-2xl print:max-w-none">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          to={back.to}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          {back.label}
        </Link>
        <Button onClick={() => window.print()}>
          <Printer aria-hidden="true" />
          Print or save as PDF
        </Button>
      </div>
      {/* On paper the notes are at the bottom. 240mm is less than a page, also
          of the paper in the United States, so there is never an empty second one */}
      <article className="paper flex flex-col bg-card p-5 text-foreground shadow-md max-[20rem]:p-3 sm:p-10 print:min-h-[240mm] print:p-0 print:shadow-none">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p><Logo className="text-2xl" /></p>
          <h1 className="ml-auto min-w-0 text-right text-lg font-semibold text-balance max-[20rem]:hyphens-auto">
            {title}
          </h1>
        </div>
        {children(content)}
        <div className="mt-auto pt-10">
          <div className="break-inside-avoid space-y-1 border-t border-border pt-4 text-xs text-muted-foreground">
            {renderNotes(content)}
            {support && (
              <p>
                Questions?{' '}
                <a
                  href={support.href}
                  className="rounded-sm underline underline-offset-3 [overflow-wrap:anywhere] hover:decoration-2 print:no-underline"
                >
                  {support.address}
                </a>
              </p>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}

/**
 * A few names with their values, beside each other where there is room, or with
 * `isStacked` always below each other: the first one matters most.
 */
function Facts({ isStacked = false, children }) {
  return (
    <dl className={cn('mt-8 flex flex-wrap gap-x-12 gap-y-4', isStacked && 'flex-col')}>{children}</dl>
  );
}

/**
 * One of them, in normal weight when it `isQuiet`. Without `children` it is left
 * out: an older donation may not have it.
 */
function Fact({ name, isQuiet = false, children }) {
  if (!children) return null;
  return (
    <div className="min-w-0 break-inside-avoid">
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd className={cn('[overflow-wrap:anywhere]', !isQuiet && 'font-semibold')}>{children}</dd>
    </div>
  );
}

export { Fact, Facts, PrintPage };
