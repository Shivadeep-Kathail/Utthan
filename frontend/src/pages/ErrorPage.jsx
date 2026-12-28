import { useRouteError } from 'react-router-dom';
import { CloudOff, TriangleAlert } from 'lucide-react';
import { PageMessage } from '@/components/feedback/PageMessage';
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
 * Both ways on load the site again, so nothing of the broken page is kept. The
 * second one is for when reloading doesn't help, and there may be no header.
 */
function ErrorPage() {
  const error = useRouteError();
  const isDownload = DOWNLOAD_FAILED.test(error?.message);
  const title = isDownload ? 'This page could not be loaded' : 'Something went wrong';
  usePageTitle(title);

  return (
    <PageMessage
      icon={isDownload ? CloudOff : TriangleAlert}
      isError
      title={title}
      action={
        <>
          <Button onClick={() => window.location.reload()}>Reload page</Button>
          <a href="/" className={buttonVariants({ variant: 'link' })}>Go to the home page</a>
        </>
      }
    >
      {isDownload
        ? 'Please check your internet connection and try again.'
        : 'This page ran into a problem. Reloading it usually helps.'}
    </PageMessage>
  );
}

export default ErrorPage;
