import { Menu as MenuPrimitive } from "@base-ui/react/menu"

import { cn } from "@/lib/utils"

/**
 * What else can be done with something, behind one button. For links and
 * actions only: to choose a value there is Select.
 */
const Menu = MenuPrimitive.Root

function MenuTrigger(props) {
  return <MenuPrimitive.Trigger data-slot="menu-trigger" {...props} />;
}

function MenuContent({
  className,
  align = "end",
  side = "bottom",
  sideOffset = 6,
  finalFocus,
  ...props
}) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        align={align}
        side={side}
        sideOffset={sideOffset}
        collisionPadding={8}
        className="isolate z-50 outline-none">
        <MenuPrimitive.Popup
          data-slot="menu-content"
          finalFocus={finalFocus}
          className={cn(
            "max-w-(--available-width) min-w-[min(12rem,var(--available-width))] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg outline-none duration-200 data-[side=bottom]:slide-in-from-top-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
            className
          )}
          {...props} />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

const ITEM =
  "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-sm outline-none select-none data-highlighted:bg-accent data-disabled:cursor-default data-disabled:text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0"

/**
 * An action. The menu closes before it happens. When it is `disabled`, say why
 * in the item. The arrow keys still reach it.
 */
function MenuItem({ className, ...props }) {
  return (
    <MenuPrimitive.Item
      data-slot="menu-item"
      className={cn(ITEM, className)}
      {...props} />
  );
}

/** A link. Give it `render` with the <Link>. */
function MenuLinkItem({ className, ...props }) {
  return (
    <MenuPrimitive.LinkItem
      data-slot="menu-item"
      closeOnClick
      className={cn(ITEM, className)}
      {...props} />
  );
}

export { Menu, MenuTrigger, MenuContent, MenuItem, MenuLinkItem }
