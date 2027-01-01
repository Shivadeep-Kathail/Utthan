import { Logo } from '@/components/layout/Logo';
import { SupportLink } from '@/components/layout/SupportLink';

/**
 * The end of every page. Links come back when their pages exist.
 *
 * The symbol of the logo is only there where everything fits in one row with it,
 * from 35rem on. On a phone it would need another row.
 */
function Footer() {
  return (
    <footer className="mt-10 border-t border-border print:hidden">
      <div className="page-width flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-6">
        <p><Logo className="text-lg max-[35rem]:[&_svg]:hidden" /></p>
        <SupportLink />
        <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} Utthan</p>
      </div>
    </footer>
  );
}

export { Footer };
