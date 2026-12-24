import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { getProgress, roundPercentage } from '@/utils/campaigns';
import { formatCurrency, formatDistance, formatLabel } from '@/utils/format';
import { DRIVE, listNeeds } from '@/utils/needs';
import { CampaignImage } from '@/components/campaigns/CampaignImage';

/** The badge of each type. The keys are the ones the server uses. */
const TYPE_BADGES = {
  fundraising: { label: 'Fundraising', className: 'campaign-card-badge--fundraising' },
  participation: { label: 'Participation', className: 'campaign-card-badge--participation' },
  'goods-donation': { label: 'Goods Donation', className: 'campaign-card-badge--goods' },
  [DRIVE]: { label: 'Community Drive', className: 'campaign-card-badge--drive' },
};

/** The bar of each need: its colour, what it measures, and the text below. */
const BARS = {
  money: {
    className: 'campaign-card-progress-fill--fundraising',
    label: 'Money raised',
    describe: ({ done, goal }) => `${formatCurrency(done)} of ${formatCurrency(goal)}`,
  },
  goods: {
    className: 'campaign-card-progress-fill--goods-donation',
    label: 'Goods collected',
    describe: ({ percentage }) => `${roundPercentage(percentage)}% collected`,
  },
  people: {
    className: 'campaign-card-progress-fill--participation',
    label: 'Places taken',
    describe: ({ done, goal }) => `${done} of ${goal} participants`,
  },
};

function CardProgress({ campaign, need }) {
  const { className, label, describe } = BARS[need];
  const progress = getProgress(campaign, need);
  return (
    <div className="campaign-card-progress">
      <div
        className="campaign-card-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuenow={roundPercentage(progress.percentage)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`campaign-card-progress-fill ${className}`}
          style={{ width: `${progress.percentage}%` }}
        />
      </div>
      <span className="campaign-card-progress-text">{describe(progress)}</span>
    </div>
  );
}

/**
 * Reusable campaign card — used on both the /campaigns grid and
 * the homepage's Featured Campaigns section.
 *
 * Shows: cover image, type badge, category, title, progress bars and location
 * address, with the distance when campaigns were searched by place. The title
 * is the link; it is stretched over the card, so a click anywhere on it opens
 * the campaign. The children come below, and can have links of their own.
 */
function CampaignCard({ campaign, children }) {
  const badge = TYPE_BADGES[campaign.type] ?? TYPE_BADGES.fundraising;

  return (
    <article className="campaign-card">
      {/* ── Image ── */}
      <div className="campaign-card-img-wrapper">
        <CampaignImage
          address={campaign.coverImage}
          alt=""
          className="campaign-card-img"
          loading="lazy"
        />
        <span className={`campaign-card-type-badge ${badge.className}`}>
          {badge.label}
        </span>
      </div>

      {/* ── Body ── */}
      <div className="campaign-card-body">
        <span className="campaign-card-category">
          {formatLabel(campaign.category)}
        </span>

        <h3 className="campaign-card-title">
          <Link to={`/campaigns/${campaign.slug}`} className="campaign-card-link">
            {campaign.title}
          </Link>
        </h3>

        {/* Progress, for everything it asks for */}
        <div className="campaign-card-needs">
          {listNeeds(campaign).map((need) => (
            <CardProgress key={need} campaign={campaign} need={need} />
          ))}
        </div>

        {/* Location */}
        {campaign.location?.address && (
          <div className="campaign-card-location">
            <MapPin className="campaign-card-location-icon" aria-hidden="true" />
            {campaign.distance !== undefined && (
              <span className="campaign-card-distance">
                {formatDistance(campaign.distance)}
              </span>
            )}
            <span>{campaign.location.address}</span>
          </div>
        )}

        {children}
      </div>
    </article>
  );
}

export { CampaignCard };
