import { useCallback } from 'react';
import { getPayoutDetails } from '@/api/campaigns.api';
import { PhotoGrid } from '@/components/campaigns/CampaignPhotos';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { Loaded } from '@/components/dashboard/Rows';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusTag } from '@/components/ui/status-tag';
import { useList } from '@/hooks/useList';
import { describePart, listParts } from '@/utils/campaigns';
import { describeEventHere } from '@/utils/eventTime';
import { formatDateTime } from '@/utils/format';
import { asksFor } from '@/utils/needs';

/** One thing to check, under its name. */
function Part({ name, children }) {
  return (
    <section>
      <h3 className="font-semibold">{name}</h3>
      <div className="mt-1.5 [overflow-wrap:anywhere]">{children}</div>
    </section>
  );
}

const NEED_ICONS = {
  money: TYPE_ICONS.fundraising,
  goods: TYPE_ICONS['goods-donation'],
  people: TYPE_ICONS.participation,
};

/** Everything it asks for, each item by itself, and what has arrived. */
function Needs({ campaign }) {
  return (
    <ul className="space-y-1">
      {listParts(campaign).map((part) => {
        const Icon = NEED_ICONS[part.need];
        return (
          <li key={part.key} className="flex items-start gap-2">
            <Icon className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0">{describePart(part).join(' ')}</span>
          </li>
        );
      })}
    </ul>
  );
}

const HISTORY_LABELS = {
  approve: 'Approved',
  reject: 'Rejected',
  flag: 'Flagged',
  reinstate: 'Reinstated',
  close: 'Closed',
  delete: 'Deleted',
  restore: 'Restored',
  edit: 'Edited',
  resubmit: 'Edited and resubmitted',
};

/** What the fields of a campaign are called there */
const FIELD_LABELS = {
  title: 'title',
  description: 'description',
  category: 'category',
  tags: 'tags',
  coverImage: 'cover image',
  images: 'gallery',
  location: 'location',
  payoutDetails: 'payout details',
  contactPhone: 'contact phone',
  contactEmail: 'contact email',
  eventStart: 'start of the event',
  eventEnd: 'end of the event',
};

/** Who changed the campaign's status, when and why. Newest first. */
function History({ entries }) {
  return (
    <ol className="space-y-3">
      {[...entries].reverse().map((entry, i) => (
        <li key={i}>
          <p>
            <span className="font-semibold">{HISTORY_LABELS[entry.action] ?? entry.action}</span>{' '}
            <span className="text-sm text-muted-foreground">
              by {entry.by?.name ?? 'a deleted user'} · {formatDateTime(entry.at)}
            </span>
          </p>
          {entry.changed?.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Changed: {entry.changed.map((field) => FIELD_LABELS[field] ?? field).join(', ')}
            </p>
          )}
          {entry.reason && <p className="text-sm whitespace-pre-line">{entry.reason}</p>}
        </li>
      ))}
    </ol>
  );
}

const PAYOUT_FIELDS = {
  upi: [['UPI ID', 'upiId']],
  bank: [
    ['Account holder', 'accountHolderName'],
    ['Account number', 'accountNumber'],
    ['IFSC', 'ifsc'],
  ],
};

/**
 * Where the money goes. Only admins can see it, and it is never logged or kept
 * anywhere. It is loaded, and can fail, by itself.
 */
function Payout({ slug }) {
  // In an object, because a campaign may have none
  const load = useCallback(
    async () => ({ details: (await getPayoutDetails(slug)).data.payoutDetails }),
    [slug],
  );
  const payout = useList(load);

  return (
    <Loaded
      source={payout}
      failed="The payout details couldn't be loaded"
      skeleton={<Skeleton className="appears-late h-6 w-48" />}
    >
      {({ details }) => (details ? (
        <dl className="space-y-1">
          {[
            ['Method', details.method === 'bank' ? 'Bank account' : 'UPI'],
            ...(PAYOUT_FIELDS[details.method] ?? []).map(([label, key]) => [label, details[key]]),
          ].filter(([, value]) => value).map(([label, value]) => (
            <div key={label} className="flex flex-wrap gap-x-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-muted-foreground">There are none.</p>
      ))}
    </Loaded>
  );
}

/** All that a moderator has to check, in the order in which it matters. */
function CampaignDetails({ campaign, isAdmin }) {
  const { title, description, tags, creator, location, moderationHistory } = campaign;
  const photos = [campaign.coverImage, ...(campaign.images ?? [])].filter(Boolean);

  return (
    <div className="space-y-9">
      <Part name="Story">
        <p className="max-w-[68ch] whitespace-pre-line">{description}</p>
        {tags?.length > 0 && (
          <ul className="tag-list mt-3" aria-label="Tags">
            {tags.map((tag) => <li key={tag} className="tag">#{tag}</li>)}
          </ul>
        )}
      </Part>
      <Part name="Photos">
        {photos.length > 0
          ? <PhotoGrid images={photos} title={title} />
          : <p className="text-muted-foreground">There are none.</p>}
        {photos.length > 1 && (
          <p className="mt-2 text-sm text-muted-foreground">The first one is the cover photo.</p>
        )}
      </Part>
      <Part name="Needs"><Needs campaign={campaign} /></Part>
      {asksFor(campaign, 'people') && (
        <Part name="When"><p>{describeEventHere(campaign)}</p></Part>
      )}
      {location?.address && (
        <Part name="Place">
          <p>{location.address}</p>
          {location.description && (
            <p className="text-sm text-muted-foreground">{location.description}</p>
          )}
        </Part>
      )}
      <Part name="Creator">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0">{creator?.name || '—'}</span>
          {creator?.isDeleted && (
            <StatusTag tone="error">
              {creator.erasedAt ? 'Account deleted' : 'Account deactivated'}
            </StatusTag>
          )}
        </p>
        {/* The address of an erased account is made up */}
        {!creator?.erasedAt && <p className="text-sm text-muted-foreground">{creator?.email}</p>}
      </Part>
      {isAdmin && asksFor(campaign, 'money') && (
        <Part name="Payout details">
          <Payout slug={campaign.slug} />
          <p className="mt-1 text-sm text-muted-foreground">Only admins can see this.</p>
        </Part>
      )}
      <Part name="Dates">
        <p>Created {formatDateTime(campaign.createdAt)}</p>
        <p>Last changed {formatDateTime(campaign.updatedAt)}</p>
      </Part>
      {moderationHistory?.length > 0 && (
        <Part name="History"><History entries={moderationHistory} /></Part>
      )}
    </div>
  );
}

function DetailsSkeleton() {
  return (
    <div className="appears-late space-y-4" aria-busy="true">
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-40 w-3/5" />
      <Skeleton className="h-5 w-2/5" />
    </div>
  );
}

export { CampaignDetails, DetailsSkeleton };
