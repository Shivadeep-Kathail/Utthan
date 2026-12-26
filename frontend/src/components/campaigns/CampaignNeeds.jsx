import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useMyGifts } from '@/hooks/useMyGifts';
import { asksFor, listNeeds } from '@/utils/needs';
import { GoodsNeed } from '@/components/campaigns/GoodsNeed';
import { MoneyNeed } from '@/components/campaigns/MoneyNeed';
import { PeopleNeed } from '@/components/campaigns/PeopleNeed';
import { StitchLegend } from '@/components/campaigns/StitchTrack';

const SECTIONS = { money: MoneyNeed, goods: GoodsNeed, people: PeopleNeed };

/**
 * What a campaign needs, and where visitors give it: one row of stitches for
 * money, for each item of goods and for volunteers.
 *
 * `ref` goes to the section and `headingRef` to its heading, for the button
 * that leads here on phones. The other properties are explained in MoneyNeed.
 */
function CampaignNeeds({
  ref, headingRef, campaign, isCreator, refresh, holdStatus, liveStart,
}) {
  const { isAuthenticated } = useAuth();
  const isVisitor = isAuthenticated && !isCreator;
  const canTakePart = campaign.status === 'active' && !isCreator;
  const myGifts = useMyGifts({ campaign, isAsked: isVisitor });
  const [isAmountChosen, setIsAmountChosen] = useState(false);
  const [isQuantityChosen, setIsQuantityChosen] = useState(false);
  const reportChoice = { money: setIsAmountChosen, goods: setIsQuantityChosen };

  const needs = listNeeds(campaign);
  const hasGoods = asksFor(campaign, 'goods');
  // Only what can appear on this page. Without a login goods can be chosen, and
  // an amount when a link opened the panel
  const kinds = [
    'given',
    hasGoods && 'promised',
    isVisitor && 'mine',
    'needed',
    // The last one, because it comes and goes
    canTakePart && (isAuthenticated || hasGoods || isAmountChosen) && 'selected',
  ].filter(Boolean);

  return (
    <section ref={ref} aria-labelledby="needs" className="border-t border-border pt-8">
      <h2
        ref={headingRef}
        id="needs"
        tabIndex={-1}
        className="scroll-mt-20 rounded-sm text-2xl font-semibold"
      >
        What this campaign needs
      </h2>
      <StitchLegend
        kinds={kinds}
        hidden={isAmountChosen || isQuantityChosen ? [] : ['selected']}
        className="mt-2"
      />
      <div className="mt-2 divide-y divide-border">
        {needs.map((need) => {
          const Need = SECTIONS[need];
          return (
            <Need
              key={need}
              campaign={campaign}
              canTakePart={canTakePart}
              isOnly={needs.length === 1}
              myGifts={myGifts}
              refresh={refresh}
              holdStatus={holdStatus}
              liveStart={liveStart}
              onChoice={reportChoice[need]}
            />
          );
        })}
      </div>
    </section>
  );
}

export { CampaignNeeds };
