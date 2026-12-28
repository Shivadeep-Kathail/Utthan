import { format } from "date-fns"
import { DayPicker } from "react-day-picker"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { cn } from "@/lib/utils"
import { buttonVariants } from "@/components/ui/button"

const ARROW = cn(
  buttonVariants({ variant: "ghost", size: "icon" }),
  "size-[44px] aria-disabled:pointer-events-none aria-disabled:opacity-40"
)

const CLASSES = {
  root: "w-fit",
  months: "relative",
  month_caption: "flex h-[44px] items-center justify-center",
  caption_label: "text-base font-semibold",
  nav: "absolute inset-x-0 top-0 flex justify-between",
  button_previous: ARROW,
  button_next: ARROW,
  month_grid: "mt-1 border-collapse",
  weekday: "size-[44px] text-xs font-semibold text-muted-foreground",
  day: "size-[44px] p-0 text-center",
  day_button:
    "size-[44px] cursor-pointer rounded-lg border-2 border-transparent text-base transition-colors hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent",
  today: "underline underline-offset-4",
  selected:
    "[&>button]:border-foreground [&>button]:bg-accent [&>button]:font-semibold",
  disabled: "text-muted-foreground opacity-50",
  hidden: "invisible",
}

// What is read out for a day. By itself it would be "29th", but somebody who
// controls the page by voice says the "29" that they see
const LABELS = {
  labelDayButton: (day, { today, selected }) =>
    `${today ? "Today, " : ""}${format(day, "EEEE, d MMMM yyyy")}${selected ? ", selected" : ""}`,
}

function Arrow({ orientation }) {
  const Icon = orientation === "left" ? ChevronLeft : ChevronRight
  return <Icon className="size-5" aria-hidden="true" />;
}

/**
 * A month to choose a day from. The days are 44px, also with larger text, or a
 * week would be wider than a phone. There are always six weeks, so the arrows
 * don't move from month to month. Takes the props of DayPicker.
 */
function Calendar({ classNames, ...props }) {
  return (
    <DayPicker
      fixedWeeks
      classNames={{ ...CLASSES, ...classNames }}
      components={{ Chevron: Arrow }}
      labels={LABELS}
      {...props} />
  );
}

export { Calendar }
