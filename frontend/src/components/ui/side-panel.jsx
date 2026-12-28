import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog"

/**
 * A <Dialog> with room for lists: at the right side of the screen, and all of
 * it on phones. Everything scrolls together, and its title and the button that
 * closes it stay in view.
 *
 * - title:  its heading
 * - above:  a line above the heading
 * - beside: controls at the right of the heading. On phones they are above it,
 *           beside the button that closes the panel
 */
function SidePanelContent({ title, above, beside, className, children, ...props }) {
  return (
    <DialogPortal>
      <DialogOverlay className="duration-250" />
      <DialogPrimitive.Popup
        data-slot="side-panel"
        className="fixed inset-y-0 right-0 z-50 w-full overflow-y-auto overscroll-contain bg-background text-foreground shadow-lg outline-none duration-250 md:w-2xl md:border-l md:border-border data-open:animate-in data-open:slide-in-from-right data-closed:animate-out data-closed:slide-out-to-right"
        {...props}>
        <div
          className={cn(
            "sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-background py-3 pr-2 pl-4 md:pr-4 md:pl-6",
            beside && "max-sm:flex-wrap max-sm:gap-y-0"
          )}>
          <div className={cn("min-w-0 py-1", beside && "max-sm:order-1 max-sm:basis-full sm:flex-1")}>
            {above}
            <DialogPrimitive.Title className="text-xl font-semibold [overflow-wrap:anywhere]">
              {title}
            </DialogPrimitive.Title>
          </div>
          {beside}
          <DialogPrimitive.Close render={<Button variant="ghost" size="icon" />}>
            <XIcon aria-hidden="true" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        </div>
        <div className={cn("px-4 py-5 md:px-6", className)}>{children}</div>
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

export { SidePanelContent }
