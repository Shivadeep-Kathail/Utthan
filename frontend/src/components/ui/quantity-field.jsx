import { useId } from "react"
import { NumberField } from "@base-ui/react/number-field"
import { Minus, Plus } from "lucide-react"

import { FieldError } from "@/components/feedback/FieldError"
import { cn } from "@/lib/utils"
import { withUnit } from "@/utils/units"

const STEP =
  "relative flex size-11.5 min-w-[44px] cursor-pointer items-center justify-center rounded-lg text-foreground transition-colors select-none hover:bg-accent focus-visible:z-10 active:bg-accent data-disabled:cursor-default data-disabled:text-input data-disabled:hover:bg-transparent [&_svg]:size-5"

/**
 * How many of something, with − and + and a number that can be typed. With very
 * large text on a phone it gets narrower, so it stays inside its place.
 *
 * - name:          what is counted, such as "Blankets". Names all three parts
 * - value:         a whole number
 * - onChange:      gets the new number. An empty field counts as 0
 * - max:           the most that is possible. More can be typed, and then the
 *                  field says why it is wrong
 * - unit:          kg, litres, … as in utils/units.js
 * - error:         what else is wrong
 */
function QuantityField({
  name, value, onChange, min = 0, max, unit, error, disabled = false, className,
}) {
  const id = useId()
  const isOver = max !== undefined && value > max
  const problem = error || (isOver && `Only ${withUnit(max, unit)} still needed.`)
  const hint = value > 0 && value === max && "That is all that is still needed."

  return (
    <div data-slot="quantity-field" className={cn("flex w-min max-w-full flex-col gap-1.5 [overflow-wrap:anywhere]", className)}>
      <NumberField.Root
        value={value}
        onValueChange={(next) => onChange(next ?? 0)}
        min={min}
        max={max}
        allowOutOfRange
        disabled={disabled}
        format={{ maximumFractionDigits: 0 }}
        locale="en-IN"
      >
        <NumberField.Group
          className={cn(
            "flex w-fit max-w-full items-center rounded-lg border-[1.5px] border-input bg-card data-disabled:bg-muted data-disabled:opacity-60",
            problem && "border-destructive"
          )}
        >
          <NumberField.Decrement className={STEP} aria-label={`Decrease ${name}`}>
            <Minus aria-hidden="true" />
          </NumberField.Decrement>
          <NumberField.Input
            className="h-11.5 w-14 min-w-0 rounded-none border-x border-border bg-transparent text-center text-lg font-semibold focus-visible:z-10 disabled:cursor-not-allowed"
            aria-label={unit && unit !== "pieces" ? `${name}, in ${unit}` : name}
            // A number that is typed replaces the one that is there. By itself
            // the field moves the cursor behind it, and 5 becomes 05
            onFocus={(event) => {
              event.preventBaseUIHandler()
              event.currentTarget.select()
            }}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem || hint ? id : undefined}
          />
          <NumberField.Increment className={STEP} aria-label={`Increase ${name}`}>
            <Plus aria-hidden="true" />
          </NumberField.Increment>
        </NumberField.Group>
      </NumberField.Root>
      {problem && <FieldError id={id}>{problem}</FieldError>}
      {!problem && hint && (
        <p id={id} className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

export { QuantityField }
