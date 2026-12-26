import { Link } from 'react-router-dom';
import { ShieldX } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageChange';
import { cn } from '@/lib/utils';

/**
 * Displayed when a logged-in user tries to access a page
 * they don't have the required role for.
 * Not a redirect — a clear, static page with navigation options.
 */
function NotAuthorizedPage() {
  usePageTitle('Not authorized');
  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center"
      role="alert"
    >
      <div className="flex size-16 items-center justify-center rounded-full bg-destructive-tint">
        <ShieldX className="size-8 text-destructive" aria-hidden="true" />
      </div>
      <div className="max-w-md space-y-2">
        <h1 className="text-lg font-semibold text-foreground">
          Not authorized
        </h1>
        <p className="text-sm text-muted-foreground">
          You don&apos;t have permission to access this page. If you believe
          this is an error, please contact an administrator.
        </p>
      </div>
      <div className="flex gap-3">
        <Link
          to="/"
          className={cn(buttonVariants({ variant: 'outline' }))}
        >
          Go home
        </Link>
        <Link
          to="/dashboard"
          className={cn(buttonVariants({ variant: 'default' }))}
        >
          Dashboard
        </Link>
      </div>
    </div>
  );
}

export { NotAuthorizedPage };
