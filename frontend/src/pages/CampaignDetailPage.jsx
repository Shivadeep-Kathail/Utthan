import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Calendar, MapPin, Tag, User } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useAuth } from '@/context/AuthContext';
import { useCampaign } from '@/hooks/useCampaign';
import { formatLabel } from '@/utils/format';
import { asksFor } from '@/utils/needs';
import { CampaignActions } from '@/components/campaigns/CampaignAction';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { CampaignPledges } from '@/components/campaigns/CampaignPledges';
import { CampaignProgress } from '@/components/campaigns/CampaignProgress';
import { EndCampaign } from '@/components/campaigns/EndCampaign';
import { PageSpinner } from '@/components/feedback/PageSpinner';
import { PageError } from '@/components/feedback/PageError';

const TYPE_BADGE = {
  fundraising: 'detail-badge--fundraising',
  participation: 'detail-badge--participation',
  'goods-donation': 'detail-badge--goods',
  'community-drive': 'detail-badge--drive',
};

// Worded for visitors, unlike the labels on the dashboard
const STATUS_LABELS = {
  active: 'Active',
  closed: 'Closed',
  pending: 'Pending review',
  flagged: 'Under review',
  rejected: 'Rejected',
};

/** Starts afresh for every campaign, so nothing of the last one stays. */
function CampaignDetailPage() {
  // As the server writes it, also when someone typed capitals
  const slug = useParams().slug.toLowerCase();
  return <CampaignDetail key={slug} slug={slug} />;
}

/**
 * One campaign: what it is about, how far it is, and the button to take part
 * (see CampaignActions). The progress changes by itself, see useCampaign.
 *
 * The creator can end the campaign here, and also sees the pledges of goods. A notification about
 * one links to it with ?pledge= and its id.
 */
function CampaignDetail({ slug }) {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const { campaign, setCampaign, isLoading, error, reload, refresh } = useCampaign(slug);

  if (isLoading) return <PageSpinner message="Loading campaign…" />;
  if (error) return <PageError error={error} onRetry={reload} />;
  if (!campaign) return <PageError error="Campaign not found." />;

  const isCreator = Boolean(user) && user._id === campaign.creator?._id;

  return (
    <article className="detail-page">
      {/* Back navigation */}
      <Link to="/campaigns" className="detail-back-link">
        <ArrowLeft className="size-4" aria-hidden="true" />
        All campaigns
      </Link>

      {/* Cover image */}
      <div className="detail-cover-wrapper">
        <CampaignImage
          address={campaign.coverImage}
          alt={campaign.title}
          className="detail-cover-img"
        />
        <div className="detail-cover-scrim" aria-hidden="true" />
      </div>

      {/* Main content grid */}
      <div className="detail-content">
        {/* ── Left column: info ── */}
        <div className="detail-main">
          {/* Badges */}
          <div className="detail-badges">
            <span className={`detail-badge ${TYPE_BADGE[campaign.type]}`}>
              {formatLabel(campaign.type)}
            </span>
            <span className="detail-badge detail-badge--category">
              <Tag className="size-3" aria-hidden="true" />
              {formatLabel(campaign.category)}
            </span>
            <span className={`detail-badge detail-badge--status detail-badge--status-${campaign.status}`}>
              {STATUS_LABELS[campaign.status] ?? campaign.status}
            </span>
          </div>

          {/* Title */}
          <h1 className="detail-title">{campaign.title}</h1>

          {/* Meta row */}
          <div className="detail-meta">
            {campaign.creator?.name && (
              <span className="detail-meta-item">
                <User className="size-4" aria-hidden="true" />
                {campaign.creator.name}
              </span>
            )}
            {campaign.createdAt && (
              <span className="detail-meta-item">
                <Calendar className="size-4" aria-hidden="true" />
                {formatDistanceToNow(new Date(campaign.createdAt), {
                  addSuffix: true,
                })}
              </span>
            )}
            {campaign.location?.address && (
              <span className="detail-meta-item">
                <MapPin className="size-4" aria-hidden="true" />
                {campaign.location.address}
              </span>
            )}
          </div>

          {/* Description */}
          <div className="detail-description">
            <h2 className="detail-section-heading">About this campaign</h2>
            <p>{campaign.description}</p>
          </div>

          {campaign.tags?.length > 0 && (
            <ul className="tag-list detail-tags" aria-label="Tags">
              {campaign.tags.map((tag) => (
                <li key={tag}>
                  <Link
                    to={`/campaigns?${new URLSearchParams({ tag })}`}
                    className="tag tag--link"
                  >
                    #{tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <CampaignProgress campaign={campaign} />

          {asksFor(campaign, 'goods') && isCreator && (
            <section className="detail-pledges">
              <h2 className="detail-section-heading">Pledges</h2>
              <p className="detail-pledges-note">Visitors don't see this list.</p>
              <CampaignPledges
                campaign={campaign}
                chosenId={searchParams.get('pledge')}
                onChange={refresh}
              />
            </section>
          )}

          {/* Gallery */}
          {campaign.images?.length > 0 && (
            <div className="detail-gallery">
              <h2 className="detail-section-heading">Gallery</h2>
              <div className="detail-gallery-grid">
                {campaign.images.map((address, i) => (
                  <CampaignImage
                    key={i}
                    address={address}
                    alt={`${campaign.title} — photo ${i + 1}`}
                    className="detail-gallery-img"
                    loading="lazy"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Right column: progress and the main button ── */}
        <aside className="detail-sidebar">
          <div className="detail-cta-card">
            <CampaignActions
              campaign={campaign}
              setCampaign={setCampaign}
              onChange={refresh}
            />
            {isCreator && <EndCampaign campaign={campaign} onEnded={refresh} />}

            {/* Creator info */}
            {campaign.creator?.name && (
              <div className="detail-cta-creator">
                <div className="detail-cta-creator-avatar">
                  {campaign.creator.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <span className="detail-cta-creator-label">Organized by</span>
                  <span className="detail-cta-creator-name">
                    {campaign.creator.name}
                  </span>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </article>
  );
}

export default CampaignDetailPage;
