import { useRef } from 'react';
import { Controller, useFieldArray } from 'react-hook-form';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { QuantityField } from '@/components/ui/quantity-field';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { EMPTY_ITEM } from '@/utils/campaignRules';
import { UNITS } from '@/utils/units';

const UNIT_OPTIONS = UNITS.map((unit) => ({ value: unit, label: unit }));

/**
 * The goods that are needed: what, how many, and what that number counts. From
 * 768px every item is one line of a table, with the labels only above the first
 * one. On a smaller screen each item has its own labels, and its number above.
 */
function ItemFields({ form }) {
  const { control, register, formState: { errors } } = form;
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const addButton = useRef(null);
  const hasMore = fields.length > 1;

  const removeItem = (index) => {
    remove(index);
    addButton.current.focus();
  };

  return (
    <div className="space-y-5 md:space-y-3">
      {fields.map(({ id }, index) => {
        const isFirst = index === 0;
        return (
          <div key={id} role="group" aria-label={`Item ${index + 1}`}>
            {hasMore && (
              <div className="flex items-center justify-between border-t border-border pt-2 pb-1 md:hidden">
                <p className="text-sm text-muted-foreground" aria-hidden="true">Item {index + 1}</p>
                <Button variant="ghost" size="sm" onClick={() => removeItem(index)}>
                  <X aria-hidden="true" />
                  Remove<span className="sr-only"> item {index + 1}</span>
                </Button>
              </div>
            )}
            <div className="flex flex-wrap gap-x-3 gap-y-4">
              {/* The others keep their width, so they stand below each other */}
              <div className="min-w-0 flex-[1_1_14rem] md:basis-40">
                <Field
                  id={`item-${index}-name`}
                  label="Item"
                  labelClassName={!isFirst && 'md:sr-only'}
                  error={errors.items?.[index]?.name?.message}
                >
                  {(props) => (
                    <Input placeholder="Blankets" {...props} {...register(`items.${index}.name`)} />
                  )}
                </Field>
              </div>
              <div className="max-w-full space-y-1.5 md:w-44">
                {/* The field says its name by itself */}
                <p className={cn('text-sm font-semibold', !isFirst && 'md:hidden')} aria-hidden="true">
                  Quantity
                </p>
                <Controller
                  name={`items.${index}.needed`}
                  control={control}
                  render={({ field }) => (
                    <QuantityField
                      name="Quantity"
                      // On one line as high as the fields next to it, with its border
                      className="[&_input]:w-16 md:[&_input]:w-20 md:[&_[role=group]]:h-11.5 md:[&_[role=group]>*]:h-full"
                      value={field.value}
                      onChange={field.onChange}
                      error={errors.items?.[index]?.needed?.message}
                    />
                  )}
                />
              </div>
              <div className="min-w-26 flex-1 sm:max-w-30 md:flex-[0_0_7.5rem]">
                <Field
                  id={`item-${index}-unit`}
                  label="Unit"
                  labelClassName={!isFirst && 'md:sr-only'}
                >
                  {(props) => (
                    <Controller
                      name={`items.${index}.unit`}
                      control={control}
                      render={({ field }) => (
                        <Select
                          items={UNIT_OPTIONS}
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <SelectTrigger className="w-full" {...props}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {UNIT_OPTIONS.map(({ value, label }) => (
                              <SelectItem key={value} value={value}>{label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  )}
                </Field>
              </div>
              {hasMore && (
                <Button
                  variant="ghost"
                  size="icon"
                  // Next to the fields: lower by a label and its gap where there is one
                  className={cn('h-11.5 max-md:hidden', isFirst && 'mt-7.25')}
                  aria-label={`Remove item ${index + 1}`}
                  onClick={() => removeItem(index)}
                >
                  <X aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        );
      })}
      <Button
        ref={addButton}
        variant="outline"
        // With very large text on a phone it needs two lines
        className="h-auto min-h-11 max-w-full py-1.5 whitespace-normal md:mt-2"
        onClick={() => append(EMPTY_ITEM)}
      >
        <Plus aria-hidden="true" />
        Add another item
      </Button>
    </div>
  );
}

export { ItemFields };
