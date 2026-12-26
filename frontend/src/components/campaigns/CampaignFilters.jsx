import { useId, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { Button } from '@/components/ui/button';
import {
  Drawer, DrawerClose, DrawerContent, DrawerTrigger,
} from '@/components/ui/drawer';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { SORT_OPTIONS, TYPE_OPTIONS } from '@/utils/filters';

function TypeToggles({ value, onChange, className }) {
  return (
    <ToggleGroup aria-label="Type" value={value} onValueChange={onChange} className={className}>
      {TYPE_OPTIONS.map((option) => {
        const Icon = TYPE_ICONS[option.value];
        return (
          <ToggleItem key={option.value} value={option.value}>
            <Icon aria-hidden="true" />
            {option.label}
          </ToggleItem>
        );
      })}
    </ToggleGroup>
  );
}

/** One filter with a list. Its options can be wider than the field. */
function FilterSelect({ label, options, className, ...props }) {
  return (
    <Select items={options} {...props}>
      <SelectTrigger className={cn('w-44', className)} aria-label={label}>
        <SelectValue className="block! truncate" />
      </SelectTrigger>
      <SelectContent className="w-max max-w-(--available-width) min-w-(--anchor-width)">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const getSelects = ({ filters, categoryOptions, tagOptions, onChange }) => [
  {
    title: 'Category',
    label: 'Filter by category',
    options: categoryOptions,
    value: filters.category,
    onValueChange: (category) => onChange({ category }),
  },
  {
    title: 'Tag',
    label: 'Filter by tag',
    options: tagOptions,
    value: filters.tag,
    onValueChange: (tag) => onChange({ tag }),
    // As long as no campaign has a tag
    disabled: tagOptions.length === 1,
  },
];

function SortSelect({ value, onChange, className }) {
  return (
    <FilterSelect
      label="Sort campaigns"
      options={SORT_OPTIONS}
      value={value}
      onValueChange={(sort) => onChange({ sort })}
      className={className}
    />
  );
}

/** Type, category and tag next to each other, from 960px on. */
function FilterRow(props) {
  const { filters, onChange } = props;
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <TypeToggles
        value={filters.type}
        onChange={(type) => onChange({ type })}
        className="mr-auto"
      />
      {getSelects(props).map(({ title, ...select }) => (
        <FilterSelect key={title} {...select} />
      ))}
    </div>
  );
}

/**
 * The same and the order in a drawer, on phones. Everything is used at once, so
 * its button only closes it. `total` is how many there are now, or null while
 * they are loading. Without `sort`, the order can't be chosen.
 */
function FilterDrawer(props) {
  const { filters, sort, total, onChange } = props;
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  const count = Object.values(filters).filter(Boolean).length;
  const field = (title, children) => (
    <div key={title}>
      <p id={`${id}-${title}`} className="mb-1.5 text-sm font-semibold" aria-hidden="true">
        {title}
      </p>
      {children}
    </div>
  );

  return (
    <Drawer open={isOpen} onOpenChange={setIsOpen}>
      <DrawerTrigger render={<Button variant="outline" />}>
        <SlidersHorizontal aria-hidden="true" />
        Filters{count > 0 && ` (${count})`}
      </DrawerTrigger>
      <DrawerContent title="Filters" className="space-y-5">
        {field('Type', (
          <TypeToggles
            value={filters.type}
            onChange={(type) => onChange({ type })}
            className="grid grid-cols-2 *:justify-start max-[400px]:*:px-2.5 max-[400px]:*:text-xs"
          />
        ))}
        {getSelects(props).map(({ title, ...select }) =>
          field(title, <FilterSelect {...select} className="w-full" />))}
        {sort && field('Order', <SortSelect value={sort} onChange={onChange} className="w-full" />)}
        <DrawerClose render={<Button className="w-full" />}>
          {total === null && 'Show campaigns'}
          {total !== null && `Show ${total} ${total === 1 ? 'campaign' : 'campaigns'}`}
        </DrawerClose>
      </DrawerContent>
    </Drawer>
  );
}

export { FilterDrawer, FilterRow, SortSelect };
