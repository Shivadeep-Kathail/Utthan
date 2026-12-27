import { Check } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * A checkbox of the browser with our own look, because the browser fills an
 * empty one with white in the dark theme too. Put it in a <label>.
 */
function Checkbox({ className, ...props }) {
  return (
    <span className={cn("relative size-4.5 shrink-0", className)}>
      <input
        type="checkbox"
        data-slot="checkbox"
        className="peer block size-full cursor-[inherit] appearance-none rounded-[0.25rem] border-[1.5px] border-input bg-transparent transition-colors checked:border-foreground checked:bg-foreground disabled:opacity-60 aria-invalid:border-destructive"
        {...props}
      />
      <Check
        className="pointer-events-none absolute inset-0 m-auto size-3.5 text-background opacity-0 peer-checked:opacity-100"
        strokeWidth={3.5}
        aria-hidden="true"
      />
    </span>
  );
}

export { Checkbox }
