import { lazy, Suspense, useState } from "react"
import { format, parseISO } from "date-fns"
import { CalendarDays } from "lucide-react"

import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Spinner } from "@/components/ui/spinner"

// Only downloaded when somebody opens it
const Calendar = lazy(() =>
  import("@/components/ui/calendar").then((module) => ({ default: module.Calendar }))
)

/**
 * A day, written in words so 02/01 can't be misread.
 *
 * - value:    2027-01-02, or ''. In the time zone of the visitor, like the
 *             value of a date field
 * - onChange: gets the new one
 * - min, max: the first and last day that can be chosen
 * - labelId:  the id of the element that names the field
 * - errorId:  the id of its <FieldError>, while something is wrong
 */
function DatePicker({
  id, labelId, errorId, value, onChange, min, max, disabled, className,
  placeholder = "Choose a day",
}) {
  const [isOpen, setIsOpen] = useState(false)
  const selected = value ? parseISO(value) : undefined
  const first = parseISO(min)
  const last = parseISO(max)

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        aria-labelledby={`${labelId} ${id}`}
        aria-describedby={errorId}
        // A button can't have aria-invalid
        data-invalid={errorId ? "" : undefined}
        className={cn(
          "flex min-h-11.5 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border-[1.5px] border-input bg-card px-3 py-1.5 text-left text-base transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 max-[12rem]:px-2",
          !selected && "text-muted-foreground",
          errorId && "border-destructive",
          className
        )}
      >
        <CalendarDays className="size-5 shrink-0 text-muted-foreground max-[12rem]:hidden" aria-hidden="true" />
        <span>
          {selected ? format(selected, "EEEE, d MMMM yyyy") : placeholder}
        </span>
      </PopoverTrigger>
      {/* 7 days of 44px also have to fit into 320px */}
      <PopoverContent aria-label="Choose a day" className="max-[22.4375rem]:px-0">
        <Suspense
          fallback={
            <div className="flex h-[356px] w-[308px] items-center justify-center" role="status" aria-label="Loading">
              <Spinner />
            </div>
          }
        >
          <Calendar
            mode="single"
            required
            autoFocus
            selected={selected}
            onSelect={(day) => {
              onChange(format(day, "yyyy-MM-dd"))
              setIsOpen(false)
            }}
            defaultMonth={selected ?? first}
            startMonth={first}
            endMonth={last}
            disabled={[{ before: first }, { after: last }]}
          />
        </Suspense>
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker }
