import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { cn } from '@/lib/utils';
import driveLarge from '@/assets/ways-to-help/community-drive-1280.webp';
import driveSmall from '@/assets/ways-to-help/community-drive-640.webp';
import fundraisingLarge from '@/assets/ways-to-help/fundraising-1280.webp';
import fundraisingSmall from '@/assets/ways-to-help/fundraising-640.webp';
import goodsLarge from '@/assets/ways-to-help/goods-donation-1280.webp';
import goodsSmall from '@/assets/ways-to-help/goods-donation-640.webp';
import participationLarge from '@/assets/ways-to-help/participation-1280.webp';
import participationSmall from '@/assets/ways-to-help/participation-640.webp';

// How wide a photo is drawn at most: in the accordion, beside the text, above it
const SIZES =
  '(min-width: 60rem) and (hover: hover) and (pointer: fine) 41rem, (min-width: 40rem) 75vw, 100vw';

/**
 * `crop` says which part of a photo is always in the picture, in % from the left
 * and the top. Each layout cuts off another part:
 *
 *   phone   wide and low: only the height matters
 *   side    beside the text, wide and low too
 *   open    in the accordion, open
 *   closed  in the accordion, narrow and high: only the left matters
 */
const WAYS = [
  {
    type: 'fundraising',
    title: 'Give money',
    text: 'Help pay for things like school fees or medical care.',
    link: 'Explore fundraisers',
    photo: [fundraisingSmall, fundraisingLarge],
    alt: 'A lesson in a village classroom',
    crop: { phone: '50% 82%', side: '50% 24%', open: '50% 30%', closed: '55% 50%' },
  },
  {
    type: 'participation',
    title: 'Give time',
    text: 'Join a clean-up, teach, or serve food near you.',
    link: 'Find an event',
    photo: [participationSmall, participationLarge],
    alt: 'Picking up litter in a park',
    crop: { phone: '50% 30%', side: '50% 30%', open: '90% 50%', closed: '80% 50%' },
  },
  {
    type: 'goods-donation',
    title: 'Give goods',
    text: 'Pledge blankets, food or books, and have them collected.',
    link: 'See what is needed',
    photo: [goodsSmall, goodsLarge],
    alt: 'Two hands holding out a tin full of rice',
    crop: { phone: '50% 46%', side: '50% 42%', open: '50% 50%', closed: '50% 50%' },
  },
  {
    type: 'community-drive',
    // On two lines in the accordion, and never "drive" alone
    title: 'Join a community\u00a0drive',
    text: 'Give money, goods and time to one cause.',
    link: 'Find a drive',
    photo: [driveSmall, driveLarge],
    alt: 'Women cooking together outdoors',
    crop: { phone: '50% 62%', side: '50% 62%', open: '65% 62%', closed: '45% 50%' },
  },
];

/**
 * The four types of campaigns, by what somebody can do. With a mouse on a wide
 * screen they are an accordion with one panel open: the last one that was
 * pointed at or had the focus. Everywhere else they are stacked and all open, so
 * that nothing needs a first tap.
 *
 * A panel is one link, stretched over it from the text at the bottom.
 */
function WaysToHelp() {
  const [open, setOpen] = useState(WAYS[0].type);

  return (
    <section aria-labelledby="ways-heading">
      <h2 id="ways-heading" className="mb-5 text-2xl font-semibold">Ways to help</h2>
      <ul className="ways grid gap-4">
        {WAYS.map(({ type, title, text, link, photo: [small, large], alt, crop }) => {
          const Icon = TYPE_ICONS[type];
          return (
            <li
              key={type}
              data-open={type === open}
              onMouseEnter={() => setOpen(type)}
              onFocus={() => setOpen(type)}
              style={{
                '--crop-phone': crop.phone,
                '--crop-side': crop.side,
                '--crop-open': crop.open,
                '--crop-closed': crop.closed,
              }}
              className={cn(
                'way relative isolate flex min-h-64 flex-col min-[60rem]:min-h-80 justify-end overflow-hidden rounded-[14px] border border-border bg-(--photo-shade)',
                'has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring',
              )}
            >
              <img
                src={small}
                srcSet={`${small} 640w, ${large} 1280w`}
                sizes={SIZES}
                alt={alt}
                loading="lazy"
                className="way-photo absolute top-0 right-0 -z-10 object-cover"
              />
              {/* Not `relative`: the link reaches over the whole panel */}
              <div className="way-text px-4 pt-14 pb-4 text-white">
                <h3 className="way-title flex items-center gap-2 text-lg font-semibold">
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  {title}
                </h3>
                <div className="way-more grid">
                  <div className="way-more-text flex min-h-0 flex-col items-start gap-2.5 overflow-hidden pt-1.5">
                    <p className="text-sm text-pretty">{text}</p>
                    <Link
                      to={`/campaigns?type=${type}`}
                      className="font-semibold underline underline-offset-4 outline-none after:absolute after:inset-0 hover:decoration-2"
                    >
                      {link}
                    </Link>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export { WaysToHelp };
