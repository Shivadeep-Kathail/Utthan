import { StitchTrack } from '@/components/campaigns/StitchTrack';
import { pickNeed } from '@/utils/campaigns';
import { formatCurrency, formatList } from '@/utils/format';
import { getTrackName } from '@/utils/ownGifts';
import { withItem } from '@/utils/units';

/** ₹500 of ₹1,000 raised, 20 of 50 kg of Rice received, 3 of 5 joined */
const DESCRIPTIONS = {
  money: ({ given, goal }) => [formatCurrency(given), `of ${formatCurrency(goal)} raised`],
  goods: ({ given, goal, item }) => [given, `of ${withItem(goal, item.unit, item.name)} received`],
  people: ({ given, goal }) => [given, `of ${goal} joined`],
};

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

export { CardNeed };
