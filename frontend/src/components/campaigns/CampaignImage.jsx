import { useState } from 'react';
import { getImageUrl } from '@/utils/images';

/** An image of a campaign, or `fallback` when it can't be loaded. */
function CampaignImage({ address, alt, fallback = null, ...props }) {
  const [failed, setFailed] = useState(null);
  if (!address || failed === address) return fallback;

  return (
    <img
      src={getImageUrl(address)}
      alt={alt}
      onError={() => setFailed(address)}
      {...props}
    />
  );
}

export { CampaignImage };
