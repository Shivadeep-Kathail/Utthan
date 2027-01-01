import { Controller, useWatch } from 'react-hook-form';
import { Toggle } from '@base-ui/react/toggle';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { JOINED, JOINED_OPTION, JoinedLabel } from '@/components/ui/joined';
import { ToggleGroup } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { BANK_NOTE, isDemo } from '@/utils/demo';

const METHODS = [
  { value: 'upi', label: 'UPI' },
  { value: 'bank', label: 'Bank account' },
];

/** What has to be filled in for each of them. */
const FIELDS = {
  upi: [
    { name: 'upiId', label: 'UPI ID', hint: 'For example name@bank', autoCapitalize: 'none' },
  ],
  bank: [
    { name: 'accountHolderName', label: "Account holder's name", hint: 'As your bank has it' },
    { name: 'accountNumber', label: 'Account number', hint: '9 to 18 digits', inputMode: 'numeric' },
    { name: 'ifsc', label: 'IFSC code', hint: 'For example HDFC0001234', autoCapitalize: 'characters' },
  ],
};

/**
 * Where the donations go. These answers are only in this form: they are never
 * stored in the browser, and it is asked not to remember them either.
 *
 * `note` says who sees them. A demo also asks for made-up ones.
 */
function PayoutFields({
  form, note = "Only you and Utthan's admins can see this. You can change it later.",
}) {
  const { control, register, clearErrors, formState: { errors } } = form;
  const method = useWatch({ control, name: 'payoutDetails.method' });

  return (
    <div
      role="group"
      aria-labelledby="payout-title"
      aria-describedby={`payout-note${isDemo ? ' payout-demo' : ''}`}
    >
      <p id="payout-title" className="font-semibold">Where should we send the money?</p>
      <p id="payout-note" className="text-sm text-muted-foreground">{note}</p>
      {isDemo && <p id="payout-demo" className="text-sm">{BANK_NOTE}</p>}
      <Controller
        name="payoutDetails.method"
        control={control}
        render={({ field }) => (
          <ToggleGroup
            aria-label="UPI or bank account"
            value={field.value}
            onValueChange={(next) => {
              if (!next) return; // one of them is always chosen
              field.onChange(next);
              clearErrors('payoutDetails');
            }}
            // With very large text on a phone they are below each other
            className={cn(JOINED, 'mt-3 w-fit max-w-full flex-wrap')}
          >
            {METHODS.map(({ value, label }) => (
              <Toggle key={value} value={value} className={cn(JOINED_OPTION, 'h-auto min-h-11 whitespace-normal')}>
                <JoinedLabel text={label} />
              </Toggle>
            ))}
          </ToggleGroup>
        )}
      />
      <div className="mt-4 space-y-4">
        {FIELDS[method].map(({ name, label, hint, ...input }) => (
          <Field
            key={name}
            id={`payout-${name}`}
            label={label}
            hint={hint}
            error={errors.payoutDetails?.[name]?.message}
          >
            {(props) => (
              <Input
                autoComplete="off"
                spellCheck={false}
                {...input}
                {...props}
                {...register(`payoutDetails.${name}`)}
              />
            )}
          </Field>
        ))}
      </div>
    </div>
  );
}

export { PayoutFields };
