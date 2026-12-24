import { getAmountRemaining } from '@/utils/donations';
import { getProgress, roundPercentage, toPercentage } from '@/utils/campaigns';
import { formatCurrency } from '@/utils/format';
import { getCommonUnit, withUnit } from '@/utils/units';

const PROGRESS_CLASS = {
  fundraising: 'detail-progress-fill--fundraising',
  participation: 'detail-progress-fill--participation',
  'goods-donation': 'detail-progress-fill--goods-donation',
};

function ProgressBar({ campaign, large = false }) {
  const { percentage } = getProgress(campaign);
  return (
    <div
      className={`detail-progress-track ${large ? 'detail-progress-track--large' : ''}`}
      role="progressbar"
      aria-label="Progress of this campaign"
      aria-valuenow={roundPercentage(percentage)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`detail-progress-fill ${PROGRESS_CLASS[campaign.type]}`}
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

const SECTIONS = {
  fundraising: FundraisingSection,
  participation: ParticipationSection,
  'goods-donation': GoodsDonationSection,
};

/** How far the campaign is, in the main column. */
function CampaignProgress({ campaign }) {
  const Section = SECTIONS[campaign.type];
  return Section ? <Section campaign={campaign} /> : null;
}

function FundraisingSection({ campaign }) {
  const remaining = getAmountRemaining(campaign);
  return (
    <div className="detail-type-section">
      <h2 className="detail-section-heading">Fundraising Progress</h2>
      <ProgressBar campaign={campaign} large />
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
      <ProgressBar campaign={campaign} large />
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
      <ProgressBar campaign={campaign} large />
      <div className="detail-type-stats">
        <span>
          <strong>{roundPercentage(getProgress(campaign).percentage)}%</strong> of needed items collected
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
                          className={`detail-progress-fill ${PROGRESS_CLASS[campaign.type]}`}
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
  fundraising: ['raised', 'goal', formatCurrency],
  participation: ['joined', 'goal', String],
  'goods-donation': ['items received', 'items needed', String],
};

/** The items of a campaign can all be counted in the same unit, such as kg. */
function getStats({ type, items }) {
  const unit = type === 'goods-donation' && getCommonUnit(items ?? []);
  if (unit && unit !== 'pieces') {
    return ['received', 'needed', (total) => withUnit(total, unit)];
  }
  return STATS[type] ?? STATS.fundraising;
}

/** The same progress in short, in the sidebar. */
function CampaignStats({ campaign }) {
  const { done, goal, percentage } = getProgress(campaign);
  const [doneLabel, goalLabel, format] = getStats(campaign);

  return (
    <>
      <div className="detail-cta-progress">
        <ProgressBar campaign={campaign} />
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
