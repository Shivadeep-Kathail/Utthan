import { useId, useState } from 'react';
import { Toggle } from '@base-ui/react/toggle';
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

const ALL = 'all';

/** The same as one control, in which "All" stands for no type. From 960px on. */
function TypeControl({ value, onChange }) {
  const choose = (next) => {
    const type = next === ALL ? '' : next;
    if (type !== value) onChange(type);
  };

  return (
    <ToggleGroup
      aria-label="Type"
      value={value || ALL}
      onValueChange={choose}
      // The outline is above the options, so the fill of one reaches its middle
      className="relative flex-nowrap gap-0 after:pointer-events-none after:absolute after:inset-0 after:rounded-lg after:border-[1.5px] after:border-input"
    >
      {[{ value: ALL, label: 'All' }, ...TYPE_OPTIONS].map((option) => {
        const Icon = TYPE_ICONS[option.value];
        return (
          <Toggle
            key={option.value}
            value={option.value}
            className="relative inline-flex h-11 cursor-pointer items-center gap-2 px-3.5 text-sm whitespace-nowrap text-muted-foreground transition-colors select-none first:rounded-l-lg last:rounded-r-lg hover:text-foreground focus-visible:z-10 focus-visible:rounded-lg data-pressed:bg-accent data-pressed:font-semibold data-pressed:text-foreground"
          >
            {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
            {/* As wide as in semibold, so the others stay where they are */}
            <span
              data-text={option.label}
              className="grid after:invisible after:h-0 after:font-semibold after:content-[attr(data-text)]"
            >
              {option.label}
            </span>
          </Toggle>
        );
      })}
    </ToggleGroup>
  );
}

/** One filter with a list. Its options can be wider than the field. */
function FilterSelect({ label, options, variant, className, ...props }) {
  return (
    <Select items={options} {...props}>
      <SelectTrigger variant={variant} className={className} aria-label={label}>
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

/** As long as no campaign has a tag, there is no filter for it. */
const getSelects = ({ filters, categoryOptions, tagOptions, onChange }) => [
  {
    title: 'Category',
    label: 'Filter by category',
    options: categoryOptions,
    value: filters.category,
    onValueChange: (category) => onChange({ category }),
  },
  tagOptions.length > 1 && {
    title: 'Tag',
    label: 'Filter by tag',
    options: tagOptions,
    value: filters.tag,
    onValueChange: (tag) => onChange({ tag }),
  },
].filter(Boolean);

function SortSelect({ value, onChange, ...props }) {
  return (
    <FilterSelect
      label="Sort campaigns"
      options={SORT_OPTIONS}
      value={value}
      onValueChange={(sort) => onChange({ sort })}
      {...props}
    />
  );
}

/**
 * Category, tag and order as quiet menus next to the number of results, from
 * 960px on. Without `sort`, the order can't be chosen.
 */
function FilterMenus(props) {
  const { sort, onChange } = props;
  return (
    <>
      {getSelects(props).map(({ title, ...select }) => (
        <FilterSelect
          key={title}
          variant="quiet"
          className={cn(select.value && 'font-semibold')}
          {...select}
        />
      ))}
      {sort && <SortSelect value={sort} onChange={onChange} variant="quiet" />}
    </>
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

export { FilterDrawer, FilterMenus, TypeControl };
