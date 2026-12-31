import { useEffect, useRef } from "react"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva } from "class-variance-authority";
import { Check } from "lucide-react"

import { cn } from "@/lib/utils"
import { announce } from "@/utils/announce"
import { Spinner } from "@/components/ui/spinner"

// With very large text on a phone, the text of a button takes two lines
const WRAPS =
  "max-[20rem]:h-auto max-[20rem]:min-h-11 max-[20rem]:max-w-full max-[20rem]:shrink max-[20rem]:py-1.5 max-[20rem]:whitespace-normal max-[12rem]:px-2"

/**
 * The looks:
 * - default:     berry, the main action. At most one next to another
 * - outline:     every other action
 * - secondary:   quiet filled button, for example inside a tinted area
 * - ghost:       icons, actions that repeat in a list, and the way back next to
 *                a main action
 * - strong:      the last step of something serious that isn't a deletion,
 *                such as cancelling a pledge
 * - destructive: only the last step before something is deleted for good. The
 *                button that opens the question is neutral
 *
 * Buttons are 44px high. The small ones too on phones, and 36px from 768px on.
 */
const looks = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border-[1.5px] border-transparent font-semibold whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-hover",
        outline:
          "border-input bg-transparent text-foreground hover:bg-accent active:bg-accent aria-expanded:bg-accent",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_8%)]",
        ghost:
          "hover:bg-accent hover:text-foreground active:bg-accent aria-expanded:bg-accent aria-expanded:text-foreground",
        strong: "bg-foreground text-background hover:bg-foreground/85 active:bg-foreground/85",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive-hover active:bg-destructive-hover",
        link: "text-foreground underline underline-offset-4 hover:decoration-2",
      },
      size: {
        default: `h-11 gap-2 px-4 text-base ${WRAPS}`,
        xs: `h-9 gap-1.5 px-2.5 text-xs ${WRAPS}`,
        sm: `h-11 gap-1.5 px-3 text-sm md:h-9 ${WRAPS}`,
        lg: `h-12 gap-2 px-5 text-base ${WRAPS}`,
        icon: "size-11",
        "icon-xs": "size-9",
        "icon-sm": "size-11 md:size-9",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

/** For links that look like a button. The later of two classes wins. */
const buttonVariants = (options) => cn(looks(options))

/**
 * The three labels of a button that sends something, on top of each other. So
 * it is as wide as the longest from the start, and nothing next to it moves.
 *
 * Screen readers always get what it does, with the state behind it: "Join
 * campaign, sending".
 */
function Labels({ state, sendingLabel, doneLabel, children }) {
  const label = "inline-flex items-center justify-center gap-1.5 [grid-area:1/1]"
  const isIdle = state === "idle"
  const now = state === "sending" ? sendingLabel : doneLabel

  // Not when the button starts like this
  const last = useRef(state)
  useEffect(() => {
    if (last.current === state) return
    last.current = state
    if (state !== "idle") announce(now)
  }, [state, now])

  return (
    <span className="inline-grid">
      <span className={cn(label, !isIdle && "opacity-0")}>{children}</span>
      {!isIdle && (
        <span className="sr-only">, {now.replace("…", "").toLowerCase()}</span>
      )}
      <span className={cn(label, state !== "sending" && "invisible")} aria-hidden="true">
        {/* With very large text on a phone, only the text has room */}
        <Spinner size="sm" className="max-[12rem]:hidden" />
        {sendingLabel}
      </span>
      <span className={cn(label, state !== "done" && "invisible")} aria-hidden="true">
        <Check strokeWidth={3} />
        {doneLabel}
      </span>
    </span>
  );
}

/**
 * A button that sends something to the server gets a `state`:
 *
 * - idle
 * - sending: at once after pressing. More presses do nothing
 * - done:    only after the server has confirmed it, and for a moment. See
 *            useGift
 *
 * It keeps the focus in all three, and screen readers hear when it changes.
 */
function Button({
  className,
  variant = "default",
  size = "default",
  state,
  sendingLabel = "Sending…",
  doneLabel = "Done",
  disabled,
  children,
  ...props
}) {
  const isAtWork = state === "sending" || state === "done"

  return (
    <ButtonPrimitive
      data-slot="button"
      data-state={state}
      className={cn(
        "relative",
        buttonVariants({ variant, size, className }),
        // Also with focusableWhenDisabled, but not while it says what it does
        isAtWork ? "cursor-default" : "data-disabled:cursor-default data-disabled:opacity-50"
      )}
      disabled={disabled || isAtWork}
      focusableWhenDisabled={isAtWork}
      {...props}
    >
      {state ? (
        <Labels state={state} sendingLabel={sendingLabel} doneLabel={doneLabel}>
          {children}
        </Labels>
      ) : (
        <span className="inline-flex items-center gap-1.5">{children}</span>
      )}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants }
