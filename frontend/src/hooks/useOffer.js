import { useCallback, useState } from 'react';
import { DEFAULT_RADIUS } from '@/utils/radius';

/**
 * What the visitor wants to give only exists in this variable, until the page
 * is reloaded. It is never saved. It lets "Back" return to the results.
 */
let remembered = { text: '', offer: null, radius: DEFAULT_RADIUS };

/**
 * What is on the page "What can you give?":
 *
 *   text    the sentence
 *   offer   what it says, as { items, money, time }, or null when there is no
 *           answer yet. The items are those of readOffer, each with an `id`
 *   radius  how far to search, in km
 *
 * Returns [state, update]. `update({ text })` changes only what it is given.
 */
export function useOffer() {
  const [state, setState] = useState(remembered);

  const update = useCallback((changes) => {
    remembered = { ...remembered, ...changes };
    setState(remembered);
  }, []);

  return [state, update];
}
