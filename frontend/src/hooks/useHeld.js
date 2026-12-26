import { useState } from 'react';

/**
 * `value`, or what it was before `isHeld` became true. So nothing changes
 * under a gift that is just being sent.
 */
export function useHeld(value, isHeld) {
  const [held, setHeld] = useState(value);
  if (!isHeld && held !== value) setHeld(value);
  return isHeld ? held : value;
}
