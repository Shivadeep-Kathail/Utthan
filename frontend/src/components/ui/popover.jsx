import { Popover as PopoverPrimitive } from "@base-ui/react/popover"

import { cn } from "@/lib/utils"

const Popover = PopoverPrimitive.Root

function PopoverTrigger(props) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

/**
 * `coversPage`: the page gets darker while it is open, but not the header, and
 * nothing outside can be used, also not in the header. The first click there
 * only closes it. For a <Popover modal> with a <PopoverClose> in it, because
 * `modal` alone still lets the first click through.
 */
function PopoverContent({
  className,
  align = "start",
  side = "bottom",
  sideOffset = 6,
  coversPage = false,
  ...props
}) {
  return (
    <PopoverPrimitive.Portal>
      {coversPage && (
        <>
          {/* What you see: below the header, which is at z-50. It fades exactly
              like the popover, and stays clear until both are removed */}
          <PopoverPrimitive.Backdrop
            data-slot="popover-shade"
            className="pointer-events-none fixed inset-0 z-40 bg-shade duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 data-closed:fill-mode-forwards" />
          {/* What takes the clicks: above the header. A finger could still
              scroll the page otherwise. Two can zoom */}
          <PopoverPrimitive.Backdrop className="fixed inset-0 z-50 touch-pinch-zoom" />
        </>
      )}
      <PopoverPrimitive.Positioner
        align={align}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={8}
        className="isolate z-50">
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(
            "rounded-xl border border-border bg-popover p-3 text-sm text-popover-foreground shadow-lg outline-hidden duration-200 data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
            className
          )}
          {...props} />
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

/**
 * Closes the popover, for screen readers only. With it, the focus stays inside
 * a <Popover modal>. The Tab key skips it, because nobody would see it there:
 * with a keyboard, Escape does the same.
 */
function PopoverClose(props) {
  return <PopoverPrimitive.Close tabIndex={-1} className="sr-only" {...props} />;
}

export { Popover, PopoverTrigger, PopoverContent, PopoverClose }
