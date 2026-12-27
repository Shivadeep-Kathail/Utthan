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
import { EMPTY_ITEM } from '@/utils/campaignRules';
import { UNITS } from '@/utils/units';

const UNIT_OPTIONS = UNITS.map((unit) => ({ value: unit, label: unit }));

/** The goods that are needed: what, how many, and what that number counts. */
function ItemFields({ form }) {
  const { control, register, formState: { errors } } = form;
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const addButton = useRef(null);
  const hasMore = fields.length > 1;

  return (
    <div className="space-y-5">
      {fields.map(({ id }, index) => (
        <div key={id} role="group" aria-label={`Item ${index + 1}`}>
          {hasMore && (
            <div className="flex items-center justify-between border-t border-border pt-2 pb-1">
              <p className="text-sm text-muted-foreground" aria-hidden="true">Item {index + 1}</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  remove(index);
                  addButton.current.focus();
                }}
              >
                <X aria-hidden="true" />
                Remove<span className="sr-only"> item {index + 1}</span>
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-x-3 gap-y-4">
            <div className="min-w-0 flex-[1_1_14rem]">
              <Field
                id={`item-${index}-name`}
                label="Item"
                error={errors.items?.[index]?.name?.message}
              >
                {(props) => (
                  <Input placeholder="Blankets" {...props} {...register(`items.${index}.name`)} />
                )}
              </Field>
            </div>
            <div className="space-y-1.5">
              {/* The field says its name by itself */}
              <p className="text-sm font-semibold" aria-hidden="true">Quantity</p>
              <Controller
                name={`items.${index}.needed`}
                control={control}
                render={({ field }) => (
                  <QuantityField
                    name="Quantity"
                    className="[&_input]:w-16"
                    value={field.value}
                    onChange={field.onChange}
                    error={errors.items?.[index]?.needed?.message}
                  />
                )}
              />
            </div>
            <div className="min-w-26 flex-1 sm:max-w-30">
              <Field id={`item-${index}-unit`} label="Unit">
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
          </div>
        </div>
      ))}
      <Button ref={addButton} variant="outline" onClick={() => append(EMPTY_ITEM)}>
        <Plus aria-hidden="true" />
        Add another item
      </Button>
    </div>
  );
}

export { ItemFields };
