/** The part of a page around a list that has the focus when nothing is left. */
const SECTION = '[data-slot="tabs-content"]';

/** For when a button goes, and nothing near it can have the focus instead. */
export const focusSection = (button) => button.closest(SECTION).focus();

/**
 * Call it before a row of a list goes. The keyboard keeps its place: on the
 * next row, or else the one before, or the section around the list. Rows need a
 * tabIndex of -1.
 */
export function focusNextTo(row) {
  const next = row.nextElementSibling ?? row.previousElementSibling;
  if (next) next.focus();
  else focusSection(row);
}

/** Whether the focus is nowhere, because what had it has gone. */
export const isFocusLost = () =>
  !document.activeElement || document.activeElement === document.body;

/**
 * Whether an element that appeared can take the focus: it is nowhere, or only on
 * a part of the page around it, such as a section that was just opened.
 */
export const canTakeFocus = (element) =>
  isFocusLost() || document.activeElement.contains(element);
