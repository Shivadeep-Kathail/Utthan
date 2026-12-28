import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"

import { JOINED, JOINED_OPTION } from "@/components/ui/joined"
import { cn } from "@/lib/utils"

/**
 * separate: buttons beside each other. The chosen tab has the neutral fill and
 *           a border in the text colour
 * joined:   one control with a single outline, see joined.jsx. For JoinedLabel
 *           as its text
 * menu:     rows below each other, for vertical tabs beside their content. Only
 *           the chosen one has a fill, and there is no box around them
 *
 * The list and its tabs are given the same one.
 */
const LIST_LOOKS = {
  separate: "gap-1",
  joined: JOINED,
  menu: "w-64 shrink-0 items-stretch gap-1",
}

const TRIGGER_LOOKS = {
  separate: "relative inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border-2 border-transparent px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:bg-accent hover:text-foreground aria-disabled:pointer-events-none aria-disabled:opacity-50 data-active:border-foreground data-active:bg-accent data-active:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  joined: JOINED_OPTION,
  menu: "flex h-13 cursor-pointer items-center gap-3 rounded-lg px-3.5 text-[1.125rem] whitespace-nowrap text-muted-foreground transition-colors select-none hover:text-foreground data-active:bg-accent data-active:font-semibold data-active:text-foreground [&_svg]:size-5 [&_svg]:shrink-0",
}

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      orientation={orientation}
      data-orientation={orientation}
      className={cn("group/tabs flex gap-4 data-horizontal:flex-col", className)}
      {...props} />
  );
}

function TabsList({
  className,
  variant = "separate",
  ...props
}) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "inline-flex w-fit items-center max-[20rem]:flex-wrap group-data-vertical/tabs:flex-col",
        LIST_LOOKS[variant],
        className
      )}
      {...props} />
  );
}

function TabsTrigger({
  className,
  variant = "separate",
  ...props
}) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(TRIGGER_LOOKS[variant], className)}
      {...props} />
  );
}

function TabsContent({
  className,
  ...props
}) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("flex-1 rounded-lg text-sm", className)}
      {...props} />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
