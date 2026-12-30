import { useState } from 'react';
import { getImageUrl, getSrcSet } from '@/utils/images';

/**
 * An image of a campaign, or `fallback` when it can't be loaded. `sizes` says
 * how wide it is on the page, so that the browser can choose one that fits.
 */
function CampaignImage({ address, alt, sizes, fallback = null, ...props }) {
  const [failed, setFailed] = useState(null);
  if (!address || failed === address) return fallback;

  const srcSet = getSrcSet(address);
  return (
    <img
      srcSet={srcSet}
      sizes={srcSet && sizes}
      src={getImageUrl(address)}
      alt={alt}
      onError={() => setFailed(address)}
      {...props}
    />
  );
}

export { CampaignImage };
