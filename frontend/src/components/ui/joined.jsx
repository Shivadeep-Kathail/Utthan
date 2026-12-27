/**
 * The look of a few options as one control: a single outline around all of
 * them, and the neutral fill for the chosen one. Only the look is here, so it
 * is the same for the campaign type (a ToggleGroup) and for the sections of the
 * dashboard (Tabs), which work in different ways.
 *
 * JOINED is for the box around the options. Its outline is above them, so the
 * fill of an option reaches the middle of the line.
 */
export const JOINED =
  "relative flex-nowrap gap-0 after:pointer-events-none after:absolute after:inset-0 after:rounded-lg after:border-[1.5px] after:border-input";

/**
 * One option. The chosen one is `pressed` in a ToggleGroup and `active` in
 * Tabs. One with the focus is above the others and above the outline of the
 * box, so its own outline is never cut off.
 */
export const JOINED_OPTION =
  "relative inline-flex h-11 cursor-pointer items-center gap-2 px-3.5 text-sm whitespace-nowrap text-muted-foreground transition-colors select-none first:rounded-l-lg last:rounded-r-lg hover:text-foreground focus-visible:z-10 focus-visible:rounded-lg data-active:bg-accent data-active:font-semibold data-active:text-foreground data-pressed:bg-accent data-pressed:font-semibold data-pressed:text-foreground [&_svg]:size-4 [&_svg]:shrink-0";

/**
 * The text of an option. It is always as wide as in semibold, so the others
 * stay where they are when it is chosen. `text` is a string.
 */
export function JoinedLabel({ text }) {
  return (
    <span
      data-text={text}
      className="grid after:invisible after:h-0 after:font-semibold after:content-[attr(data-text)]"
    >
      {text}
    </span>
  );
}
