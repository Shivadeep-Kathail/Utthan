import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, formatDistanceToNow } from 'date-fns';
import { Calendar, MapPin, User } from 'lucide-react';
import { CAMPAIGN_STATUS } from '@/utils/campaigns';
import { formatLabel } from '@/utils/format';
import { cn } from '@/lib/utils';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTag } from '@/components/ui/status-tag';

// Worded for visitors, unlike the labels on the dashboard
const STATUS_LABELS = {
  active: 'Active',
  closed: 'Closed',
  pending: 'Pending review',
  flagged: 'Under review',
  rejected: 'Rejected',
};

// A card in a list has the same two names while it is opened
const PHOTO =
  'aspect-4/3 w-full rounded-[14px] border border-border [view-transition-name:campaign-photo]';

function Fact({ icon: Icon, children }) {
  return (
    <li className="flex min-w-0 items-start gap-1.5">
      <Icon className="mt-0.75 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </li>
  );
}

/** The first six lines, and a button for the rest of a longer text. */
function Description({ children }) {
  const text = useRef(null);
  const [isLong, setIsLong] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useLayoutEffect(() => {
    if (isOpen) return undefined;
    // The width of the page decides how many lines it has
    const measure = () => {
      const { scrollHeight, clientHeight } = text.current;
      setIsLong(scrollHeight > clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text.current);
    return () => observer.disconnect();
  }, [children, isOpen]);

  return (
    <div className="mt-5">
      <h2 className="sr-only">About this campaign</h2>
      <p
        ref={text}
        className={cn(
          'max-w-[68ch] whitespace-pre-line [overflow-wrap:anywhere]',
          !isOpen && 'line-clamp-6',
        )}
      >
        {children}
      </p>
      {isLong && (
        <Button
          variant="link"
          className="mt-1 px-0"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? 'Show less' : 'Read all'}
        </Button>
      )}
    </div>
  );
}

/** What a campaign is about: its title, where and by whom, its text and photo. */
function CampaignHeader({ campaign }) {
  const { title, type, category, status, creator, location, createdAt, tags } = campaign;
  const TypeIcon = TYPE_ICONS[type];
  const posted = createdAt && new Date(createdAt);

  return (
    <header className="grid items-start gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            {TypeIcon && <TypeIcon className="size-4 shrink-0" aria-hidden="true" />}
            {formatLabel(type)}, {formatLabel(category)}
          </span>
          <StatusTag tone={CAMPAIGN_STATUS[status]?.tone}>
            {STATUS_LABELS[status] ?? status}
          </StatusTag>
        </p>
        <h1 className="mt-2 w-fit [view-transition-name:campaign-title] text-3xl font-semibold [overflow-wrap:anywhere] md:text-4xl">
          {title}
        </h1>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
          {location?.address && <Fact icon={MapPin}>{location.address}</Fact>}
          {creator && (
            <Fact icon={User}>
              Organised by{' '}
              {/* Lists of campaigns near a place don't have the name */}
              {creator.name ?? <Skeleton className="inline-block h-3 w-24" />}
            </Fact>
          )}
          {posted && (
            <Fact icon={Calendar}>
              Posted {formatDistanceToNow(posted, { addSuffix: true })},{' '}
              <time dateTime={createdAt}>{format(posted, 'd MMMM yyyy')}</time>
            </Fact>
          )}
        </ul>
        <Description>{campaign.description}</Description>
        {tags?.length > 0 && (
          <ul className="tag-list mt-4" aria-label="Tags">
            {tags.map((tag) => (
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
      </div>
      <CampaignImage
        address={campaign.coverImage}
        alt={title}
        className={cn(PHOTO, 'object-cover')}
        fallback={
          <div className={cn(PHOTO, 'flex items-center justify-center bg-muted')}>
            {TypeIcon && (
              <TypeIcon className="size-10 text-muted-foreground" aria-hidden="true" />
            )}
          </div>
        }
      />
    </header>
  );
}

export { CampaignHeader };
