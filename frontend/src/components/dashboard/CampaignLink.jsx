import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

/**
 * The campaign that a donation, pledge or place belongs to. It outlives the
 * campaign, whose page may be hidden or gone. Then there is only its title, or
 * not even that. With `isQuiet` it has the normal weight, and the link is only
 * underlined when it is pointed at or has the focus.
 */
function CampaignLink({ campaign, isQuiet = false, className }) {
  const look = cn('[overflow-wrap:anywhere]', !isQuiet && 'font-semibold', className);
  if (!campaign?.title) {
    return <span className={cn(look, 'text-muted-foreground')}>Campaign unavailable</span>;
  }
  if (!campaign.isPublic) return <span className={look}>{campaign.title}</span>;
  return (
    <Link
      to={`/campaigns/${campaign.slug}`}
      className={cn(
        look,
        'underline-offset-3',
        isQuiet ? 'hover:underline focus-visible:underline' : 'underline hover:decoration-2',
      )}
    >
      {campaign.title}
    </Link>
  );
}

export { CampaignLink };
