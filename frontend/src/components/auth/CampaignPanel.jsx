import { useEffect, useState } from 'react';
import { getCampaignBySlug } from '@/api/campaigns.api';
import { CampaignImage } from '@/components/campaigns/CampaignImage';
import { CardDate } from '@/components/campaigns/CardDate';
import { CardNeed } from '@/components/campaigns/CardNeed';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { Logo } from '@/components/layout/Logo';
import { useNewestCampaigns } from '@/hooks/useNewestCampaigns';
import { pickUnderway } from '@/utils/campaigns';

const PANEL =
  'flex h-144 flex-col overflow-hidden rounded-[14px] border border-border bg-card duration-200 animate-in fade-in-0';

/**
 * `campaign` is undefined while there is no answer, and null when there is
 * none. The space is kept, and the form never waits for it.
 */
function Panel({ campaign }) {
  if (campaign === undefined) return null;

  if (campaign === null) {
    return (
      <aside aria-label="About Utthan" className={`${PANEL} items-center justify-center p-10 text-center`}>
        <p><Logo className="text-5xl" /></p>
        <p className="mt-4 max-w-sm text-lg text-pretty text-muted-foreground">
          Utthan helps people give money, goods or time to campaigns near them.
        </p>
      </aside>
    );
  }

  const { title, type, coverImage, location } = campaign;
  const TypeIcon = TYPE_ICONS[type];
  return (
    <aside aria-label="One of the campaigns" className={PANEL}>
      <div className="relative min-h-0 flex-1 bg-muted">
        <CampaignImage
          address={coverImage}
          alt=""
          className="absolute inset-0 size-full object-cover"
          sizes="40rem"
          fallback={
            <div className="flex size-full items-center justify-center">
              {TypeIcon && <TypeIcon className="size-12 text-muted-foreground" aria-hidden="true" />}
            </div>
          }
        />
      </div>
      <div className="p-6">
        <p className="line-clamp-1 text-sm [overflow-wrap:anywhere] text-muted-foreground">
          {location?.address}
        </p>
        <p className="mt-0.5 line-clamp-2 text-2xl font-semibold [overflow-wrap:anywhere]">
          {title}
        </p>
        <CardDate campaign={campaign} className="mt-1 text-sm" />
        <div className="mt-3"><CardNeed campaign={campaign} /></div>
      </div>
    </aside>
  );
}

/** One of the newest campaigns. The home page shares the answer. */
function NewestCampaign() {
  const { choices, error } = useNewestCampaigns();
  if (!choices) return <Panel campaign={error ? null : undefined} />;
  return <Panel campaign={pickUnderway(choices)} />;
}

function OneCampaign({ slug }) {
  const [campaign, setCampaign] = useState(undefined);

  useEffect(() => {
    let ignore = false;
    getCampaignBySlug(slug)
      .then(({ data }) => data.campaign, () => null)
      .then((found) => { if (!ignore) setCampaign(found); });
    return () => { ignore = true; };
  }, [slug]);

  return <Panel campaign={campaign} />;
}

/**
 * One real campaign beside the forms for logging in, with how far it is: the
 * one that somebody wants to give to, or else the newest with some progress. It
 * is there to be seen and isn't a link, so nobody leaves the form by accident.
 */
function CampaignPanel({ slug }) {
  return slug ? <OneCampaign slug={slug} /> : <NewestCampaign />;
}

export { CampaignPanel };
