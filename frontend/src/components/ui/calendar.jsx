import { DayPicker } from "react-day-picker"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

const ARROW = cn(
  buttonVariants({ variant: "ghost", size: "icon" }),
  "aria-disabled:pointer-events-none aria-disabled:opacity-40"
)

const CLASSES = {
  root: "w-fit",
  months: "relative",
  month_caption: "flex h-11 items-center justify-center",
  caption_label: "text-base font-semibold",
  nav: "absolute inset-x-0 top-0 flex justify-between",
  button_previous: ARROW,
  button_next: ARROW,
  month_grid: "mt-1 border-collapse",
  weekday: "size-11 text-xs font-semibold text-muted-foreground",
  day: "size-11 p-0 text-center",
  day_button:
    "size-11 cursor-pointer rounded-lg border-2 border-transparent text-base transition-colors hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent",
  today: "underline underline-offset-4",
  selected:
    "[&>button]:border-foreground [&>button]:bg-accent [&>button]:font-semibold",
  disabled: "text-muted-foreground opacity-50",
  hidden: "invisible",
}

function Arrow({ orientation }) {
  const Icon = orientation === "left" ? ChevronLeft : ChevronRight
  return <Icon className="size-5" aria-hidden="true" />;
}

/**
 * A month to choose a day from. The days are 44px, and always six weeks, so
 * the arrows don't move from month to month. Takes the props of DayPicker.
 */
function Calendar({ classNames, ...props }) {
  return (
    <DayPicker
      fixedWeeks
      classNames={{ ...CLASSES, ...classNames }}
      components={{ Chevron: Arrow }}
      {...props} />
  );
}

export { Calendar }
