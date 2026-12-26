import { useRouteError } from 'react-router-dom';
import { CloudOff, TriangleAlert } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageChange';

/**
 * How browsers report that a part of the site couldn't be downloaded: Chrome,
 * Firefox and Safari. It happens offline, and right after a new version of the
 * site replaced the files of the old one.
 */
const DOWNLOAD_FAILED =
  /dynamically imported module|importing a module script failed|unable to preload/i;

/**
 * Shown when a page crashes or can't be downloaded, instead of a blank screen.
 * Both buttons load the site again, so nothing of the broken page is kept.
 */
function ErrorPage() {
  const error = useRouteError();
  const isDownload = DOWNLOAD_FAILED.test(error?.message);
  const Icon = isDownload ? CloudOff : TriangleAlert;
  const title = isDownload ? 'This page could not be loaded' : 'Something went wrong';
  usePageTitle(title);

  return (
    <section
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 py-8 text-center"
      role="alert"
    >
      <div className="flex size-16 items-center justify-center rounded-full bg-destructive-tint">
        <Icon className="size-8 text-destructive" aria-hidden="true" />
      </div>
      <div className="max-w-md space-y-2">
        <h1 className="text-lg font-semibold text-foreground">
          {title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isDownload
            ? 'Please check your internet connection and try again.'
            : 'This page ran into a problem. Reloading it usually helps.'}
        </p>
      </div>
      <div className="flex gap-2">
        <Button onClick={() => window.location.reload()}>Reload page</Button>
        <a href="/" className={buttonVariants({ variant: 'outline' })}>
          Go home
        </a>
      </div>
    </section>
  );
}

export default ErrorPage;
