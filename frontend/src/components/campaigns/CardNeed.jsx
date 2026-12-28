import { StitchTrack } from '@/components/campaigns/StitchTrack';
import { describePart, pickNeed } from '@/utils/campaigns';
import { formatList } from '@/utils/format';
import { getTrackName } from '@/utils/ownGifts';

const describeOther = ({ need, item }) =>
  ({ money: 'money', people: 'volunteers' })[need] ?? item.name;

/**
 * How far a campaign is, in a list: the need furthest from its goal, with its
 * stitches. The others that are still open are only named, so every campaign
 * has one track. Its page has all. A closed campaign doesn't name them, because
 * nobody can give any more.
 *
 * It never says how much is still needed, because lists don't know what others
 * have promised. `kept` is the key of the need to show, see pickNeed.
 */
function CardNeed({ campaign, kept }) {
  const { shown, others } = pickNeed(campaign, kept);
  if (!shown) return null;
  const { need, item, given, goal } = shown;
  const [amount, rest] = describePart(shown);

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

export { CardNeed };
