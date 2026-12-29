import { useId } from 'react';
import { Controller, useWatch } from 'react-hook-form';
import { IndianRupee } from 'lucide-react';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { EventFields } from '@/components/create/EventFields';
import { ItemFields } from '@/components/create/ItemFields';
import { PayoutFields } from '@/components/create/PayoutFields';
import { FieldError } from '@/components/feedback/FieldError';
import { Notice } from '@/components/feedback/Notice';
import { Checkbox } from '@/components/ui/checkbox';
import { DigitsInput } from '@/components/ui/digits-input';
import { Field } from '@/components/ui/field';
import { QuantityField } from '@/components/ui/quantity-field';
import { DRIVE, getTypeOfNeeds, NEEDS } from '@/utils/needs';
import { formatCurrency, formatLabel } from '@/utils/format';

const OPTIONS = {
  money: { label: 'Money', hint: 'People donate online' },
  goods: { label: 'Goods', hint: 'People pledge items' },
  people: { label: 'Volunteers', hint: 'People join and help' },
};
const getIcon = (need) => TYPE_ICONS[getTypeOfNeeds([need])];

/** The answers that belong to each of them. */
const FIELDS = {
  money: ['amountNeeded', 'payoutDetails'],
  goods: ['items'],
  people: ['participantGoal', 'event'],
};

function describeType(needs) {
  const type = getTypeOfNeeds(needs);
  return `This will be a ${formatLabel(type)}${type === DRIVE ? '' : ' campaign'}.`;
}

/** Money, goods and volunteers: one, two or all of them. */
function NeedOptions({ value, onChange, error }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">Choose one or more</legend>
      {/* Next to each other, or below each other when very large text needs the room */}
      <div className="grid gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
        {NEEDS.map((need) => {
          const { label, hint } = OPTIONS[need];
          const Icon = getIcon(need);
          return (
            <label
              key={need}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg border-[1.5px] border-input bg-card p-3 transition-colors hover:bg-accent max-[12rem]:p-2 has-checked:border-foreground has-checked:bg-accent has-checked:shadow-[inset_0_0_0_0.5px_var(--foreground)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
            >
              <Checkbox
                // The box around it shows the focus
                className="[&>input]:outline-none"
                checked={value.includes(need)}
                onChange={() => onChange(need)}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'needs-error' : undefined}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Icon className="size-4 shrink-0 max-[12rem]:hidden" aria-hidden="true" />
                  {label}
                </span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
            </label>
          );
        })}
      </div>
      <FieldError id="needs-error" className="mt-1.5">{error}</FieldError>
    </fieldset>
  );
}

/** Everything about one of them. It opens when that is chosen. */
function Part({ need, children }) {
  const id = useId();
  const Icon = getIcon(need);
  return (
    <div
      role="group"
      aria-labelledby={id}
      className="animate-in space-y-5 rounded-xl border border-border bg-card p-4 duration-200 fade-in-0 slide-in-from-top-2 sm:p-5"
    >
      <p id={id} className="flex items-center gap-2 text-lg font-semibold">
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        {OPTIONS[need].label}
      </p>
      {children}
    </div>
  );
}

/**
 * What the campaign asks for. The type of the campaign follows from it. What
 * was typed for something that isn't chosen any more stays in the form, but is
 * neither checked nor sent, see needsSchema.
 */
function NeedFields({ form }) {
  const {
    control, register, clearErrors, getFieldState, getValues, setValue, formState: { errors },
  } = form;
  const [needs, amount] = useWatch({ control, name: ['needs', 'amountNeeded'] });

  const toggle = (need) => {
    const chosen = getValues('needs');
    setValue('needs', NEEDS.filter((one) => (one === need) !== chosen.includes(one)), {
      shouldDirty: true,
      shouldValidate: getFieldState('needs').invalid,
    });
    clearErrors(FIELDS[need]);
  };

  return (
    <div className="space-y-6">
      <NeedOptions value={needs} onChange={toggle} error={errors.needs?.message} />

      {needs.length > 0 && (
        <Notice title={describeType(needs)}>
          You can&apos;t change what you need after you send the campaign, so check it carefully.
        </Notice>
      )}

      {needs.includes('money') && (
        <Part need="money">
          <Field
            id="campaign-amount"
            label="How much do you need?"
            // An empty line keeps the place, so nothing moves with the first digit
            hint={amount ? formatCurrency(Number(amount)) : '\u00a0'}
            error={errors.amountNeeded?.message}
          >
            {(props) => (
              <div className="relative max-w-60">
                <IndianRupee
                  className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <DigitsInput
                  className="pl-9 text-lg font-semibold"
                  {...props}
                  {...register('amountNeeded')}
                />
              </div>
            )}
          </Field>
          <div className="border-t border-border pt-5">
            <PayoutFields form={form} />
          </div>
        </Part>
      )}

      {needs.includes('goods') && (
        <Part need="goods"><ItemFields form={form} /></Part>
      )}

      {needs.includes('people') && (
        <Part need="people">
          <div className="space-y-1.5">
            {/* The field says its name by itself */}
            <p className="text-sm font-semibold" aria-hidden="true">Number of people</p>
            <Controller
              name="participantGoal"
              control={control}
              render={({ field }) => (
                <QuantityField
                  name="Number of people"
                  className="w-full [&_input]:w-16"
                  value={field.value}
                  onChange={field.onChange}
                  error={errors.participantGoal?.message}
                />
              )}
            />
          </div>
          <div className="border-t border-border pt-5"><EventFields form={form} /></div>
        </Part>
      )}
    </div>
  );
}

export { NeedFields };
