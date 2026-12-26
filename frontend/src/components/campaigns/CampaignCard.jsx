import { memo } from 'react';
import { Link, useViewTransitionState } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { StitchTrack } from '@/components/campaigns/StitchTrack';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { StatusTag } from '@/components/ui/status-tag';
import { cn } from '@/lib/utils';
import { CAMPAIGN_STATUS, pickNeed } from '@/utils/campaigns';
import { formatCurrency, formatDistance, formatLabel, formatList } from '@/utils/format';
import { rememberOpened } from '@/utils/openedCampaign';
import { getTrackName } from '@/utils/ownGifts';
import { withItem } from '@/utils/units';

/** ₹500 of ₹1,000 raised, 20 of 50 kg of Rice received, 3 of 5 joined */
const DESCRIPTIONS = {
  money: ({ given, goal }) => [formatCurrency(given), `of ${formatCurrency(goal)} raised`],
  goods: ({ given, goal, item }) => [given, `of ${withItem(goal, item.unit, item.name)} received`],
  people: ({ given, goal }) => [given, `of ${goal} joined`],
};

/** Medical · Lucknow, Uttar Pradesh. "Other" says nothing, so it is left out. */
const describePlace = ({ category, location }) =>
  [category !== 'other' && formatLabel(category), location?.address].filter(Boolean).join(' · ');

const describeOther = ({ need, item }) =>
  ({ money: 'money', people: 'volunteers' })[need] ?? item.name;

/**
 * The need furthest from its goal, with its stitches. The others that are still
 * open are only named, so every card has one track. The campaign page has all.
 * A closed campaign doesn't name them, because nobody can give any more.
 *
 * It never says how much is still needed, because lists don't know what others
 * have promised.
 */
function Need({ campaign, kept }) {
  const { shown, others } = pickNeed(campaign, kept);
  if (!shown) return null;
  const { need, item, given, goal } = shown;
  const [amount, rest] = DESCRIPTIONS[need](shown);

  return (
    <div>
      <p className="mb-1.5 text-sm [overflow-wrap:anywhere] text-muted-foreground">
        <strong className="text-foreground">{amount}</strong> {rest}
      </p>
      <StitchTrack
        name={getTrackName(campaign, need, item?.name)}
        need={need}
        goal={goal}
        given={given}
        isOnCard
      />
      {campaign.status !== 'closed' && others.length > 0 && (
        // Cut off only for the eye: screen readers get all of it
        <p className="mt-1.5 truncate text-xs text-muted-foreground">
          Also needs {formatList(others.map(describeOther))}
        </p>
      )}
    </div>
  );
}

/**
 * A campaign in a list. The title is the link; it is stretched over the card,
 * so a click anywhere on it opens the campaign. The children come below, and
 * can have links of their own.
 *
 * - isRow:       the photo is on the left, in a narrow list next to a map. It is
 *                too small for the type, which is next to the category then, and
 *                the address has a line of its own
 * - isShort:     the photo is less high
 * - keptNeed:    the key of the need to show until it is complete, see pickNeed
 * - isActive:    its marker on the map is pointed at
 * - onActivate:  gets [id] when the card is pointed at or has the focus, and []
 *                afterwards. Give it the same function every time, because
 *                other cards then don't have to be drawn again
 */
const CampaignCard = memo(function CampaignCard({
  campaign, children, isRow = false, isShort = false, keptNeed, isActive = false, onActivate,
}) {
  const { _id: id, slug, type, title, distance, status, location } = campaign;
  const to = `/campaigns/${slug}`;
  // Its photo and title move to their places on the campaign page
  const isOpening = useViewTransitionState(to);
  const TypeIcon = TYPE_ICONS[type];
  const photo = cn(
    'object-cover',
    isRow ? 'absolute inset-0 size-full' : cn('w-full', isShort ? 'aspect-video' : 'aspect-16/10'),
  );

  const activate = onActivate && (() => onActivate([id]));
  const deactivate = onActivate && (() => onActivate([]));

  return (
    <article
      onMouseEnter={activate}
      onMouseLeave={deactivate}
      onFocus={activate}
      onBlur={deactivate}
      className={cn(
        'group relative overflow-hidden rounded-[14px] border border-border bg-card transition-colors hover:border-input',
        'has-[h3_a:focus-visible]:outline-2 has-[h3_a:focus-visible]:outline-offset-2 has-[h3_a:focus-visible]:outline-ring',
        isRow ? 'grid grid-cols-[9.5rem_minmax(0,1fr)]' : 'flex flex-col',
        isActive && 'border-foreground hover:border-foreground',
      )}
    >
      <div
        className="relative bg-muted"
        style={{ viewTransitionName: isOpening ? 'campaign-photo' : undefined }}
      >
        <CampaignImage
          address={campaign.coverImage}
          alt=""
          className={photo}
          loading="lazy"
          fallback={
            <div className={cn(photo, 'flex items-center justify-center')}>
              {TypeIcon && <TypeIcon className="size-8 text-muted-foreground" aria-hidden="true" />}
            </div>
          }
        />
        {!isRow && (
          <p
            // It fades in its own place, and doesn't grow with the photo
            style={{ viewTransitionName: isOpening ? 'campaign-type' : undefined }}
            className="absolute top-3 right-3 flex h-7.5 items-center gap-1.5 rounded-md bg-card px-2.5 text-xs font-semibold"
          >
            {TypeIcon && <TypeIcon className="size-4 shrink-0" aria-hidden="true" />}
            {formatLabel(type)}
          </p>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div>
          <p
            className={cn(
              'flex min-h-6 items-center gap-x-3 text-xs text-muted-foreground',
              isRow && 'flex-wrap justify-between gap-y-1',
            )}
          >
            {isRow ? (
              <span className="inline-flex items-center gap-1.5">
                {TypeIcon && <TypeIcon className="size-4 shrink-0" aria-hidden="true" />}
                {formatLabel(type)}, {formatLabel(campaign.category)}
              </span>
            ) : (
              // Cut off only for the eye, and never what is at the right end
              <span className="min-w-0 flex-1 truncate">{describePlace(campaign)}</span>
            )}
            {distance !== undefined && (
              <span className="shrink-0">{formatDistance(distance)}</span>
            )}
            {status === 'closed' && (
              <StatusTag>{CAMPAIGN_STATUS.closed.label}</StatusTag>
            )}
          </p>
          <h3 className="mt-0.5 text-lg font-semibold [overflow-wrap:anywhere]">
            <Link
              to={to}
              viewTransition
              onClick={() => rememberOpened(campaign)}
              style={{ viewTransitionName: isOpening ? 'campaign-title' : undefined }}
              className="line-clamp-2 underline-offset-4 outline-none group-hover:underline after:absolute after:inset-0"
            >
              {title}
            </Link>
          </h3>
          {isRow && location?.address && (
            <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
              <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">
                {location.address}
              </span>
            </p>
          )}
        </div>

        <Need campaign={campaign} kept={keptNeed} />

        {children}
      </div>
    </article>
  );
});

export { CampaignCard };
