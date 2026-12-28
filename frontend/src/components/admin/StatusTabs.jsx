import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerClose, DrawerContent, DrawerTrigger } from '@/components/ui/drawer';
import { JoinedLabel } from '@/components/ui/joined';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';

/** How many campaigns have a status. A 0 is only there for screen readers. */
function Count({ value }) {
  if (value === undefined) return null;
  if (value === 0) return <span className="sr-only"> 0</span>;
  return (
    <span className="font-normal text-muted-foreground tabular-nums">
      {' '}{value > 999 ? '999+' : value}
    </span>
  );
}

/**
 * The statuses as one control, like the types on the campaign list. From 960px
 * on, where all of them fit on one line, also with "999+" at each. For <Tabs>.
 *
 * `options` are { value, label }, and `counts` has a number for each value.
 */
function StatusTabs({ options, counts }) {
  return (
    <TabsList variant="joined" aria-label="Status" className="mt-7 mb-6">
      {options.map(({ value, label }) => (
        <TabsTrigger key={value} variant="joined" value={value}>
          <JoinedLabel text={label} />
          <Count value={counts[value]} />
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

// With very large text on a phone, the text of a button takes two lines
const CAN_WRAP = 'h-auto min-h-11 py-1.5 whitespace-normal';

/**
 * The same in a drawer, below 960px. A status is used at once, so the button in
 * it only closes it. `total` is how many campaigns there are now, or null while
 * they are loading.
 */
function StatusDrawer({ options, counts, value, total, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const chosen = options.find((option) => option.value === value);
  // Pressing the chosen one again changes nothing, there is always one
  const choose = (next) => { if (next && next !== value) onChange(next); };

  return (
    <Drawer open={isOpen} onOpenChange={setIsOpen}>
      <DrawerTrigger
        render={(
          <Button
            variant="outline"
            className={cn(CAN_WRAP, 'mt-5 mb-1 max-w-full self-start text-left [&>span]:gap-2')}
          />
        )}
      >
        <SlidersHorizontal aria-hidden="true" />
        Status: {chosen.label}
        <Count value={counts[value]} />
      </DrawerTrigger>
      <DrawerContent title="Status" className="space-y-5">
        <ToggleGroup
          aria-label="Status"
          value={value}
          onValueChange={choose}
          // With very large text on a phone, one below the other
          className="grid grid-cols-2 *:justify-start max-[25rem]:*:px-2.5 max-[25rem]:*:text-xs max-[18rem]:grid-cols-1"
        >
          {options.map((option) => (
            <ToggleItem key={option.value} value={option.value}>
              {option.label}
              <Count value={counts[option.value]} />
            </ToggleItem>
          ))}
        </ToggleGroup>
        <DrawerClose render={<Button className={cn(CAN_WRAP, 'w-full')} />}>
          {total === null && 'Show campaigns'}
          {total !== null && `Show ${total} ${total === 1 ? 'campaign' : 'campaigns'}`}
        </DrawerClose>
      </DrawerContent>
    </Drawer>
  );
}

export { StatusDrawer, StatusTabs };
