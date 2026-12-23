import { useState } from 'react';
import { getImageUrl } from '@/utils/images';

/** An image of a campaign. Shows nothing when it can't be loaded. */
function CampaignImage({ address, alt, ...props }) {
  const [failed, setFailed] = useState(null);
  if (!address || failed === address) return null;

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
