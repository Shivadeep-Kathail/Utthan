import { getSupport } from '@/utils/support';

/**
 * "Need help?" and our email address. It can be read and copied too, because
 * not everybody has an email app that opens. Nothing without an address.
 * The link is high enough for fingers, and next to other text it takes no more
 * room than a line.
 */
function SupportLink() {
  const support = getSupport();
  if (!support) return null;

  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground sm:-my-3">
      Need help?
      <a
        href={support.href}
        className="flex min-h-11 min-w-0 items-center rounded-sm text-foreground underline underline-offset-4 [overflow-wrap:anywhere] hover:decoration-2"
      >
        {support.address}
      </a>
    </p>
  );
}

export { SupportLink };
