import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, MapPin, Tag, User } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { getCampaignBySlug } from '@/api/campaigns.api';
import { formatLabel } from '@/utils/format';
import { CampaignAction } from '@/components/campaigns/CampaignAction';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import {
  CampaignProgress,
  CampaignStats,
} from '@/components/campaigns/CampaignProgress';
import { PageSpinner } from '@/components/feedback/PageSpinner';
import { PageError } from '@/components/feedback/PageError';

const TYPE_BADGE = {
  fundraising: 'detail-badge--fundraising',
  participation: 'detail-badge--participation',
  'goods-donation': 'detail-badge--goods',
};

// Worded for visitors, unlike the labels on the dashboard
const STATUS_LABELS = {
  active: 'Active',
  closed: 'Closed',
  pending: 'Pending review',
  flagged: 'Under review',
  rejected: 'Rejected',
};

/**
 * One campaign: what it is about, how far it is, and the button to take part
 * (see CampaignAction).
 */
function CampaignDetailPage() {
  const { slug } = useParams();
  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchCampaign = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getCampaignBySlug(slug);
      setCampaign(res.data?.campaign ?? null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  /** Load the campaign again without a spinner or losing the scroll position. */
  const refetchQuietly = useCallback(async () => {
    try {
      const res = await getCampaignBySlug(slug);
      if (res.data?.campaign) setCampaign(res.data.campaign);
    } catch {
      // What is on the screen is good enough
    }
  }, [slug]);

  useEffect(() => {
    fetchCampaign();
  }, [fetchCampaign]);

  if (loading) return <PageSpinner message="Loading campaign…" />;
  if (error) return <PageError error={error} onRetry={fetchCampaign} />;
  if (!campaign) return <PageError error="Campaign not found." />;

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

          <CampaignProgress campaign={campaign} />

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
            <CampaignStats campaign={campaign} />
            <CampaignAction
              campaign={campaign}
              setCampaign={setCampaign}
              onChange={refetchQuietly}
            />

            {/* Creator info */}
            {campaign.creator?.name && (
              <div className="detail-cta-creator">
                <div className="detail-cta-creator-avatar">
                  {campaign.creator.name.charAt(0).toUpperCase()}
                </div>
                <div>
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
