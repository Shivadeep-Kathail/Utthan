import { useCallback, useState } from 'react';
import { keepAdded } from '@/utils/offers';
import { DEFAULT_RADIUS } from '@/utils/radius';

/**
 * What the visitor wants to give only exists in this variable, until the page
 * is reloaded. It is never saved. It lets "Back" return to the results.
 */
let remembered = { text: '', added: [], offer: null, answer: null, radius: DEFAULT_RADIUS };

/**
 * What is on the page "What can you give?":
 *
 *   text    the sentence
 *   added   what was put into it from the list next to it, see addWords
 *   offer   what it says, as { items, money, time }, or null when there is no
 *           answer yet. The items are those of readOffer, each with an `id`
 *   answer  what was read last, as { text, hasFound }, or null. The sentence and
 *           the offer may have been changed since
 *   radius  how far to search, in km
 *
 * Returns [state, update]. `update({ text })` changes only what it is given, and
 * `added` with the text.
 */
export function useOffer() {
  const [state, setState] = useState(remembered);

  const update = useCallback((changes) => {
    const { text, added } = remembered;
    remembered = {
      ...remembered,
      added: keepAdded(added, text, changes.text ?? text),
      ...changes,
    };
    setState(remembered);
  }, []);

  return [state, update];
}
