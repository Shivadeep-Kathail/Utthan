import { Link } from 'react-router-dom';
import { Logo } from '@/components/layout/Logo';
import { SupportLink } from '@/components/layout/SupportLink';

/**
 * The end of every page.
 *
 * The symbol of the logo is only there where everything fits in one row with it,
 * from 37rem on. On a phone it would need another row.
 *
 * The link to the privacy page is high enough for fingers, but takes no more room
 * than its line. Only with very large text on a phone it does, because the link
 * above it would be too close.
 */
function Footer() {
  return (
    <footer className="mt-10 border-t border-border print:hidden">
      <div className="page-width flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-6 sm:gap-x-6">
        <p><Logo className="text-lg max-[37rem]:[&_svg]:hidden" /></p>
        <SupportLink />
        <div className="flex flex-wrap items-baseline gap-x-3 text-sm sm:gap-x-4 text-muted-foreground">
          <Link
            to="/privacy"
            className="-my-3 flex min-h-11 max-[19rem]:mt-0 items-center rounded-sm text-foreground underline underline-offset-4 hover:decoration-2"
          >
            Privacy
          </Link>
          <p>© {new Date().getFullYear()} Utthan</p>
        </div>
      </div>
    </footer>
  );
}

export { Footer };
