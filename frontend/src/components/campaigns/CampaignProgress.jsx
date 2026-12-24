import { getAmountRemaining } from '@/utils/donations';
import { getProgress, roundPercentage, toPercentage } from '@/utils/campaigns';
import { formatCurrency } from '@/utils/format';
import { listNeeds } from '@/utils/needs';
import { getCommonUnit, withUnit } from '@/utils/units';

/** The colour of each need, and what its bar measures. */
const BARS = {
  money: { className: 'detail-progress-fill--fundraising', label: 'Money raised' },
  goods: { className: 'detail-progress-fill--goods-donation', label: 'Goods collected' },
  people: { className: 'detail-progress-fill--participation', label: 'Places taken' },
};

function ProgressBar({ campaign, need, large = false }) {
  const { percentage } = getProgress(campaign, need);
  const { className, label } = BARS[need];
  return (
    <div
      className={`detail-progress-track ${large ? 'detail-progress-track--large' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={roundPercentage(percentage)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`detail-progress-fill ${className}`}
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

const SECTIONS = {
  money: FundraisingSection,
  goods: GoodsDonationSection,
  people: ParticipationSection,
};

/** How far the campaign is with everything it asks for, in the main column. */
function CampaignProgress({ campaign }) {
  return listNeeds(campaign).map((need) => {
    const Section = SECTIONS[need];
    return <Section key={need} campaign={campaign} />;
  });
}

function FundraisingSection({ campaign }) {
  const remaining = getAmountRemaining(campaign);
  return (
    <div className="detail-type-section">
      <h2 className="detail-section-heading">Fundraising Progress</h2>
      <ProgressBar campaign={campaign} need="money" large />
      <div className="detail-type-stats">
        <span>
          <strong>{formatCurrency(campaign.amountRaised ?? 0)}</strong> raised
          of {formatCurrency(campaign.amountNeeded ?? 0)}
          {campaign.status === 'active' && remaining > 0 && (
            <> · {formatCurrency(remaining)} still needed</>
          )}
        </span>
      </div>
    </div>
  );
}

function ParticipationSection({ campaign }) {
  return (
    <div className="detail-type-section">
      <h2 className="detail-section-heading">Participation Progress</h2>
      <ProgressBar campaign={campaign} need="people" large />
      <div className="detail-type-stats">
        <span>
          <strong>{campaign.participantCount ?? 0}</strong> of{' '}
          {campaign.participantGoal ?? 0} participants
        </span>
      </div>
    </div>
  );
}

function GoodsDonationSection({ campaign }) {
  const items = campaign.items ?? [];
  return (
    <div className="detail-type-section">
      <h2 className="detail-section-heading">Goods Collection Progress</h2>
      <ProgressBar campaign={campaign} need="goods" large />
      <div className="detail-type-stats">
        <span>
          <strong>{roundPercentage(getProgress(campaign, 'goods').percentage)}%</strong> of needed items collected
        </span>
      </div>

      {/* Items table */}
      {items.length > 0 && (
        <div className="detail-items-table-wrapper">
          <table className="detail-items-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Received</th>
                <th>Needed</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => {
                const itemProgress = toPercentage(item.received, item.needed);
                return (
                  <tr key={i}>
                    <td className="detail-item-name">{item.name}</td>
                    <td>{withUnit(item.received ?? 0, item.unit)}</td>
                    <td>{withUnit(item.needed, item.unit)}</td>
                    <td>
                      <div className="detail-item-progress-track">
                        <div
                          className={`detail-progress-fill ${BARS.goods.className}`}
                          style={{ width: `${itemProgress}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// The two numbers in the sidebar: what they count, and how to write them
const STATS = {
  money: ['raised', 'goal', formatCurrency],
  goods: ['items received', 'items needed', String],
  people: ['joined', 'goal', String],
};

/** The items of a campaign can all be counted in the same unit, such as kg. */
function getStats({ items }, need) {
  const unit = need === 'goods' && getCommonUnit(items ?? []);
  if (unit && unit !== 'pieces') {
    return ['received', 'needed', (total) => withUnit(total, unit)];
  }
  return STATS[need];
}

/** The same progress in short, for one need, in the sidebar. */
function CampaignStats({ campaign, need }) {
  const { done, goal, percentage } = getProgress(campaign, need);
  const [doneLabel, goalLabel, format] = getStats(campaign, need);

  return (
    <>
      <div className="detail-cta-progress">
        <ProgressBar campaign={campaign} need={need} />
        <span className="detail-cta-progress-pct">
          {roundPercentage(percentage)}% complete
        </span>
      </div>
      <div className="detail-cta-stats">
        {[[done, doneLabel], [goal, goalLabel]].map(([value, label]) => (
          <div key={label} className="detail-cta-stat">
            <span className="detail-cta-stat-value">{format(value)}</span>
            <span className="detail-cta-stat-label">{label}</span>
          </div>
        ))}
      </div>
    </>
  );
}

export { CampaignProgress, CampaignStats };
