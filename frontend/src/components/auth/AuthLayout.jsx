import { useLocation } from 'react-router-dom';
import { CampaignPanel } from '@/components/auth/CampaignPanel';
import { useMediaQuery, WIDE } from '@/hooks/useMediaQuery';

/**
 * The page around the forms for logging in, signing up and a new password. From
 * 960px on, a real campaign is beside it. Phones don't even ask for it.
 *
 * The form is 400px wide, in pixels: Google doesn't draw its button wider, and
 * it should start and end where the fields do.
 *
 * `headingRef` is for a page whose form goes away, so that its heading can have
 * the focus then.
 */
function AuthLayout({ title, intro, headingRef, children }) {
  const { state } = useLocation();
  const isWide = useMediaQuery(WIDE);

  return (
    <div className="mx-auto max-w-[400px] min-[60rem]:grid min-[60rem]:max-w-none min-[60rem]:grid-cols-[400px_minmax(0,1fr)] min-[60rem]:gap-16">
      <div>
        <h1
          ref={headingRef}
          tabIndex={headingRef && -1}
          className="text-3xl font-semibold text-balance [overflow-wrap:anywhere] outline-none"
        >
          {title}
        </h1>
        {intro && (
          <p className="mt-1 text-pretty [overflow-wrap:anywhere] text-muted-foreground">{intro}</p>
        )}
        <div className="mt-6 space-y-5">{children}</div>
      </div>
      {isWide && <CampaignPanel slug={state?.campaign?.slug} />}
    </div>
  );
}

export { AuthLayout };
