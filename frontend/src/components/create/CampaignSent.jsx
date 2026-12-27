import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/usePageChange';

/** Instead of the form, once the campaign was sent. */
function CampaignSent({ campaign }) {
  const heading = useRef(null);
  usePageTitle('Waiting for review');

  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current.focus({ preventScroll: true });
  }, []);

  return (
    <div className="max-w-xl pt-2">
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none md:text-4xl">
        Waiting for review
      </h1>
      <p className="mt-3 [overflow-wrap:anywhere]">
        A moderator reviews <strong>{campaign.title}</strong> before it goes public. You get a
        notification as soon as that is done.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Link to={`/campaigns/${campaign.slug}`} className={buttonVariants()}>See your campaign</Link>
        <Link to="/dashboard?tab=campaigns" className={buttonVariants({ variant: 'outline' })}>
          My campaigns
        </Link>
      </div>
    </div>
  );
}

export { CampaignSent };
