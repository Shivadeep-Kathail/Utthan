import { Link } from 'react-router-dom';
import { CardSkeleton } from '@/components/feedback/CardSkeleton';
import { HomeOffer } from '@/components/home/HomeOffer';
import { LiveCampaign } from '@/components/home/LiveCampaign';
import { cn } from '@/lib/utils';

// In normal text colour within a muted sentence
const LINK = 'text-foreground underline underline-offset-4 hover:decoration-2';

/**
 * What Utthan is for, the field to begin with, and one campaign as it is right
 * now. `campaign` is null when there is none to show.
 */
function Hero({ campaign, isLoading }) {
  const hasCard = isLoading || campaign;

  return (
    <section
      aria-labelledby="home-heading"
      className={cn(
        'grid gap-10 md:pt-6',
        hasCard
          ? 'md:grid-cols-[minmax(0,1fr)_16.5rem] min-[60rem]:grid-cols-[minmax(0,1fr)_18rem] min-[60rem]:gap-16'
          : 'max-w-2xl',
      )}
    >
      <div>
        <h1
          id="home-heading"
          // On a computer it would fit on one line, but reads better on two
          className="text-3xl font-semibold text-balance outline-none min-[60rem]:max-w-xl min-[60rem]:text-5xl"
        >
          {/* The last two words stay together, also where lines aren't balanced */}
          {'Someone nearby needs what you\u00a0have'}
        </h1>
        <p className="mt-3 mb-6 text-pretty text-muted-foreground min-[60rem]:mb-8">
          Give money, goods or time, and see exactly what each campaign still needs.
        </p>
        <HomeOffer />
        {/* On phones both links can be tapped 44px high. They are often on two
            lines, one above the other: so the first reaches further up and the
            second further down, and the lines are far enough apart */}
        <p className="mt-4 text-muted-foreground max-md:leading-[1.8125rem]">
          You can also{' '}
          <Link to="/campaigns" className={cn(LINK, 'max-md:pt-4')}>look through all campaigns</Link>
          {' '}or{' '}
          <Link to="/create-campaign" className={cn(LINK, 'whitespace-nowrap max-md:pb-4')}>
            start your own<span className="sr-only"> campaign</span>
          </Link>
          .
        </p>
      </div>

      {hasCard && (
        // On a computer the card starts where the letters of the heading start,
        // so its title is on the photo
        <div
          className="relative max-w-md md:max-w-none min-[60rem]:mt-2.5"
          aria-busy={isLoading}
        >
          <h2 className="pointer-events-none mb-2 text-sm font-semibold min-[60rem]:absolute min-[60rem]:top-3 min-[60rem]:left-3 min-[60rem]:z-10 min-[60rem]:mb-0 min-[60rem]:rounded-md min-[60rem]:bg-card min-[60rem]:px-2 min-[60rem]:py-0.5">
            Open right now
          </h2>
          {isLoading ? <CardSkeleton isShort /> : <LiveCampaign key={campaign._id} campaign={campaign} />}
        </div>
      )}
    </section>
  );
}

export { Hero };
