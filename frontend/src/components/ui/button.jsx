import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils"
import { Spinner } from "@/components/ui/spinner"

/**
 * The looks:
 * - default:     berry, the main action. At most one next to another
 * - outline:     every other action
 * - secondary:   quiet filled button, for example inside a tinted area
 * - ghost:       icons and actions that repeat in a list
 * - strong:      the last step of something serious that isn't a deletion,
 *                such as cancelling a pledge
 * - destructive: only the last step before something is deleted for good. The
 *                button that opens the question is neutral
 *
 * Buttons are 44px high. The small ones too on phones, and 36px from 768px on.
 */
const buttonVariants = cva(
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
        default: "h-11 gap-2 px-4 text-base",
        xs: "h-9 gap-1.5 px-2.5 text-xs",
        sm: "h-11 gap-1.5 px-3 text-sm md:h-9",
        lg: "h-12 gap-2 px-5 text-base",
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

/**
 * Button with loading state support.
 * When `loading` is true, a spinner is shown and the button is disabled.
 * Children are kept in the DOM (opacity-0) to preserve layout width.
 */
function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  disabled,
  children,
  ...props
}) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn("relative", buttonVariants({ variant, size, className }))}
      disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size="sm" />
        </span>
      )}
      <span className={cn("inline-flex items-center gap-1.5", loading && "opacity-0")}>
        {children}
      </span>
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants }
