import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"

/**
 * What a button without text does, and its key: "Next campaign  J". It shows
 * while the mouse is on the button or the keyboard is at it, and never on touch
 * screens. So it only repeats what the button's aria-label and aria-keyshortcuts
 * already say. `children` is the button.
 */
function Tooltip({ text, shortcut, children }) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner sideOffset={6} collisionPadding={8} className="isolate z-50">
          <TooltipPrimitive.Popup
            data-slot="tooltip"
            className="flex items-center gap-2 rounded-md bg-foreground px-2.5 py-1.5 text-xs font-semibold text-background duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0">
            {text}
            {shortcut && <kbd className="font-sans opacity-75">{shortcut}</kbd>}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

export { Tooltip }
