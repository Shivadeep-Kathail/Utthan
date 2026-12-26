import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"

import { cn } from "@/lib/utils"

/**
 * One or none out of a few options, as buttons next to each other. Pressing
 * the chosen one again takes it back. `value` is '' when none is chosen.
 */
function ToggleGroup({
  value,
  onValueChange,
  className,
  ...props
}) {
  return (
    <ToggleGroupPrimitive
      data-slot="toggle-group"
      value={value ? [value] : []}
      onValueChange={([next = ""]) => onValueChange(next)}
      className={cn("flex flex-wrap gap-2", className)}
      {...props} />
  );
}

/**
 * The chosen one has the neutral fill and a 2px border in the text colour. The
 * width stays the same. Without a group it is on or off by itself, with
 * `pressed` and `onPressedChange`.
 */
function ToggleItem({
  className,
  ...props
}) {
  return (
    <Toggle
      data-slot="toggle-item"
      className={cn(
        "inline-flex h-11.5 cursor-pointer items-center justify-center gap-2 rounded-lg border-[1.5px] border-input px-3 text-sm font-semibold whitespace-nowrap transition-colors select-none hover:bg-accent active:bg-accent data-pressed:border-foreground data-pressed:bg-accent data-pressed:shadow-[inset_0_0_0_0.5px_var(--foreground)] [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
        className
      )}
      {...props} />
  );
}

export { ToggleGroup, ToggleItem }
