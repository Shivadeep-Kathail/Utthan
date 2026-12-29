/** A letter with the marks that belong to it, as in शि */
const LETTER = /\p{L}\p{M}*/u;

/** It says that a consonant is joined to the next one, which isn't shown here. */
const VIRAMA_AT_END = /\u094D$/;

/**
 * The initials of a name: of its first and last word, or only one letter when
 * it has one word. Symbols and digits don't count. Empty when there is no
 * letter at all.
 *
 *   asha devi rao → AR, शिवदीप काठाइल → शिका, श्री → श
 */
export function getInitials(name) {
  const letters = (name ?? '').split(/\s+/).flatMap((word) => word.match(LETTER) ?? []);
  const shown = letters.length > 1 ? [letters[0], letters.at(-1)] : letters;
  return shown.map((letter) => letter.replace(VIRAMA_AT_END, '')).join('').toUpperCase();
}
