import { describeEvent } from '@/utils/eventTime';
import { formatCurrency, formatLabel, formatNumber } from '@/utils/format';
import { asksFor } from '@/utils/needs';
import { describeItem } from '@/utils/units';

/** A question and its answer, inside a <dl>. */
function Answer({ label, children }) {
  return (
    <div className="grid gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** What a campaign asks for. It can't be changed after it was sent. */
function NeedAnswers({ campaign }) {
  const { type, amountNeeded, items, participantGoal } = campaign;
  return (
    <>
      <Answer label="Type">{formatLabel(type)}</Answer>
      {asksFor(campaign, 'money') && (
        <Answer label="Money">{formatCurrency(amountNeeded)}</Answer>
      )}
      {asksFor(campaign, 'goods') && (
        <Answer label="Goods">
          <ul>
            {items.map(({ name, needed, unit }) => (
              <li key={name}>{describeItem({ item: name, quantity: needed, unit })}</li>
            ))}
          </ul>
        </Answer>
      )}
      {asksFor(campaign, 'people') && (
        <Answer label="Volunteers">
          {formatNumber(participantGoal)} {participantGoal === 1 ? 'person' : 'people'}
        </Answer>
      )}
    </>
  );
}

/** When it takes place, when it asks for people. The children say more about it. */
function EventAnswer({ campaign, children }) {
  if (!asksFor(campaign, 'people')) return null;
  return <Answer label="When">{describeEvent(campaign)}{children}</Answer>;
}

export { Answer, EventAnswer, NeedAnswers };
