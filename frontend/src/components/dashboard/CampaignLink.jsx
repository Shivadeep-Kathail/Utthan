import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

/**
 * The campaign that a donation, pledge or place belongs to. It outlives the
 * campaign, whose page may be hidden or gone. Then there is only its title, or
 * not even that.
 */
function CampaignLink({ campaign, className }) {
  const look = cn('font-semibold [overflow-wrap:anywhere]', className);
  if (!campaign?.title) {
    return <span className={cn(look, 'text-muted-foreground')}>Campaign unavailable</span>;
  }
  if (!campaign.isPublic) return <span className={look}>{campaign.title}</span>;
  return (
    <Link
      to={`/campaigns/${campaign.slug}`}
      className={cn(look, 'underline underline-offset-3 hover:decoration-2')}
    >
      {campaign.title}
    </Link>
  );
}

export { CampaignLink };
