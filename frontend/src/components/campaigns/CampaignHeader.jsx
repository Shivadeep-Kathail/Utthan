import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, formatDistanceToNow } from 'date-fns';
import { CalendarClock, ExternalLink, MapPin } from 'lucide-react';
import { CAMPAIGN_STATUS } from '@/utils/campaigns';
import { describeEventHere, hasEnded } from '@/utils/eventTime';
import { formatLabel } from '@/utils/format';
import { asksFor } from '@/utils/needs';
import { cn } from '@/lib/utils';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { OrganiserContact } from '@/components/campaigns/OrganiserContact';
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

/** Who organises it, and how long it has been here. */
function Origin({ creator, createdAt }) {
  const posted = createdAt && new Date(createdAt);
  if (!creator && !posted) return null;
  return (
    // The dot is in the margin of the second part. When that part starts a line,
    // its margin is outside and cut off, so no line starts with the dot
    <p className="mt-2 overflow-x-clip text-sm text-muted-foreground">
      <span className="-ml-3 flex flex-wrap">
        {creator && (
          <span className="ml-3 min-w-0 [overflow-wrap:anywhere]">
            Organised by{' '}
            {/* Lists of campaigns near a place don't have the name */}
            {creator.name ?? <Skeleton className="inline-block h-3 w-24" />}
          </span>
        )}{' '}
        {posted && (
          <span className="relative ml-3">
            {creator && (
              <span className="absolute right-full w-3 text-center" aria-hidden="true">·</span>
            )}{' '}
            Posted{' '}
            <time dateTime={createdAt} title={format(posted, 'd MMMM yyyy')}>
              {formatDistanceToNow(posted, { addSuffix: true })}
            </time>
          </span>
        )}
      </span>
    </p>
  );
}

function EventFact({ icon: Icon, label, children }) {
  return (
    <div className="grid gap-x-3 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
      <dt className="flex items-start gap-1.5 text-sm text-muted-foreground">
        <Icon className="mt-0.75 size-4 shrink-0" aria-hidden="true" />
        {label}
      </dt>
      <dd className="min-w-0 font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** The place on Google Maps, which also knows the way from where somebody is. */
function DirectionsLink({ coordinates: [longitude, latitude] }) {
  return (
    <a
      href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
      target="_blank"
      rel="noopener noreferrer"
      className="py-3 text-sm font-normal whitespace-nowrap underline underline-offset-4 hover:decoration-2"
    >
      Get directions
      <ExternalLink className="ml-1 inline size-3.5 align-[-0.125em]" aria-hidden="true" />
      <span className="sr-only">(opens Google Maps in a new tab)</span>
    </a>
  );
}

/** When and where people help. */
function EventFacts({ campaign }) {
  const { location } = campaign;
  return (
    <dl className="mt-6 space-y-2">
      <EventFact icon={CalendarClock} label="When">
        {describeEventHere(campaign)}
      </EventFact>
      {location?.address && (
        <EventFact icon={MapPin} label="Where to come">
          <span className="mr-3">{location.address}</span>
          {/* Nobody has to find the way once it is over */}
          {location.coordinates?.length === 2 && !hasEnded(campaign) && (
            <DirectionsLink coordinates={location.coordinates} />
          )}
        </EventFact>
      )}
    </dl>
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
      const lineHeight = parseFloat(getComputedStyle(text.current).lineHeight);
      // The letters are a little taller than a line, so with large text a few
      // pixels are always hidden. More than that is a line
      setIsLong(scrollHeight - clientHeight > lineHeight / 2);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text.current);
    return () => observer.disconnect();
  }, [children, isOpen]);

  return (
    <div className="mt-6">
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

/**
 * What a campaign is about: its title, where and by whom, its text and photo,
 * and how to reach its organiser.
 */
function CampaignHeader({ campaign }) {
  const { title, type, category, status, creator, location, createdAt, tags } = campaign;
  const TypeIcon = TYPE_ICONS[type];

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
        <Origin creator={creator} createdAt={createdAt} />
        {asksFor(campaign, 'people') ? (
          <EventFacts campaign={campaign} />
        ) : location?.address && (
          <p className="mt-6 flex items-start gap-1.5 text-sm text-muted-foreground">
            <MapPin className="mt-0.75 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{location.address}</span>
          </p>
        )}
        <Description>{campaign.description}</Description>
        <OrganiserContact campaign={campaign} />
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
        sizes="(min-width: 80rem) 34rem, (min-width: 48rem) 43vw, 100vw"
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
