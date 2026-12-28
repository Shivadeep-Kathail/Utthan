import { AlertCircle, WifiOff, ServerCrash } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ERROR_CODES } from '@/utils/apiError';

const ICON_MAP = {
  [ERROR_CODES.NETWORK_ERROR]: WifiOff,
  [ERROR_CODES.SERVER_ERROR]: ServerCrash,
};

/**
 * Page-level error display with optional retry.
 * Accepts an ApiError instance or a plain string. `isPage` is for when there is
 * nothing else on the page: its heading is the one of the page then, which gets
 * the focus and is read out (see usePageChange).
 */
function PageError({ error, onRetry, isPage = false }) {
  const Heading = isPage ? 'h1' : 'h2';
  const message =
    typeof error === 'string'
      ? error
      : error?.message ?? 'Something went wrong.';

  const code = typeof error === 'object' ? error?.code : null;
  const isRetryable = typeof error === 'object' ? error?.isRetryable : false;
  const Icon = ICON_MAP[code] ?? AlertCircle;

  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center"
      role="alert"
    >
      <div className="flex size-16 items-center justify-center rounded-full bg-destructive-tint">
        <Icon className="size-8 text-destructive" aria-hidden="true" />
      </div>
      <div className="max-w-md space-y-2">
        <Heading className="text-2xl font-semibold text-foreground outline-none">
          Something went wrong
        </Heading>
        <p className="text-base text-muted-foreground">{message}</p>
      </div>
      {(onRetry && isRetryable) && (
        <Button variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export { PageError };
