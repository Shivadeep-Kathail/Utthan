import { useEffect, useState } from 'react';
import { getAiStatus } from '@/api/ai.api';

/** Whether the server can read sentences. True until it says otherwise. */
export function useIsAiOffered() {
  const [isOffered, setIsOffered] = useState(true);
  useEffect(() => {
    let ignore = false;
    getAiStatus()
      .then(({ data }) => { if (!ignore) setIsOffered(data.readOffers); })
      .catch(() => { if (!ignore) setIsOffered(false); });
    return () => { ignore = true; };
  }, []);
  return isOffered;
}
