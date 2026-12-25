import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

/**
 * A panel from the bottom of a phone, for filters and menus. It closes with
 * its button, a swipe down, Escape or a tap next to it. On larger screens use
 * a dialog.
 */
const Drawer = DrawerPrimitive.Root

function DrawerTrigger(props) {
  return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />;
}

function DrawerClose(props) {
  return <DrawerPrimitive.Close data-slot="drawer-close" {...props} />;
}

function DrawerContent({
  title,
  className,
  children,
  ...props
}) {
  return (
    <DrawerPrimitive.Portal>
      <DrawerPrimitive.Backdrop
        className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-250 data-ending-style:opacity-0 data-starting-style:opacity-0" />
      <DrawerPrimitive.Viewport className="fixed inset-0 z-50 flex items-end">
        <DrawerPrimitive.Popup
          data-slot="drawer-content"
          className="flex max-h-[85dvh] w-full translate-y-(--drawer-swipe-movement-y) flex-col rounded-t-2xl border-t border-border bg-popover text-popover-foreground shadow-lg outline-none transition-transform duration-250 data-ending-style:translate-y-full data-starting-style:translate-y-full data-swiping:duration-0"
          {...props}>
          <div className="flex items-center justify-between gap-4 py-2 pr-2 pl-4">
            <DrawerPrimitive.Title className="text-xl font-semibold">
              {title}
            </DrawerPrimitive.Title>
            <DrawerPrimitive.Close render={<Button variant="ghost" size="icon" />}>
              <XIcon aria-hidden="true" />
              <span className="sr-only">Close</span>
            </DrawerPrimitive.Close>
          </div>
          <DrawerPrimitive.Content
            className={cn(
              "overflow-y-auto px-4 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))]",
              className
            )}>
            {children}
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPrimitive.Portal>
  );
}

export { Drawer, DrawerTrigger, DrawerClose, DrawerContent }
