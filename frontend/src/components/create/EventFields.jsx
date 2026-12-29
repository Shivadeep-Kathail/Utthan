import { Controller } from 'react-hook-form';
import { FieldError } from '@/components/feedback/FieldError';
import { Checkbox } from '@/components/ui/checkbox';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { getEventDays, isElsewhere } from '@/utils/eventTime';

/** One day, with its label above and what is wrong below. */
function DayField({ id, label, error, ...props }) {
  return (
    <div className="min-w-0">
      <span id={`${id}-label`} className="mb-1.5 block text-sm font-semibold">{label}</span>
      <DatePicker
        id={id}
        labelId={`${id}-label`}
        errorId={error ? `${id}-error` : undefined}
        {...props}
      />
      <FieldError id={`${id}-error`} className="mt-1.5">{error}</FieldError>
    </div>
  );
}

function TimeField({ id, label, value, onChange, error }) {
  return (
    <Field id={id} label={label} error={error}>
      {(props) => (
        <Input
          type="time"
          // The clock in the field is drawn by the browser
          className="dark:scheme-dark"
          {...props}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}

/**
 * When the event takes place: the day, or the first and the last one, and its
 * times. All four are one answer of the form, `event`, because what is wrong
 * with one of them can depend on another, see utils/eventTime.js.
 */
function EventFields({ form, note = 'You can change this until the event starts.' }) {
  return (
    <Controller
      name="event"
      control={form.control}
      render={({ field: { value, onChange } }) => {
        const errors = form.formState.errors.event ?? {};
        const change = (name) => (answer) => onChange({ ...value, [name]: answer });
        const { first, last } = getEventDays(value.day);
        const { isLonger } = value;

        return (
          <div role="group" aria-labelledby="event-title" aria-describedby="event-note" className="space-y-4">
            <div>
              <p id="event-title" className="font-semibold">When does it take place?</p>
              <p id="event-note" className="text-sm text-muted-foreground">
                {note}{isElsewhere() && ' Times are in Indian time.'}
              </p>
            </div>
            <div>
              <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5">
                <Checkbox
                  checked={isLonger}
                  onChange={(event) => change('isLonger')(event.target.checked)}
                  aria-describedby={isLonger ? 'event-repeats' : undefined}
                />
                It lasts several days or repeats
              </label>
              {isLonger && (
                <p id="event-repeats" className="text-sm text-muted-foreground">
                  If it repeats, write the days and times in the description.
                </p>
              )}
            </div>
            {/* All in one grid, so each field stays the same one when the box is
                ticked. Then every day is beside its time, and where there is no
                room they are below each other in the same order */}
            <div className="@container">
              <div
                className={cn(
                  'grid items-start gap-4',
                  isLonger
                    ? '@min-[33rem]:grid-cols-2'
                    : '@min-[17rem]:grid-cols-2 @min-[17rem]:*:first:col-span-2',
                )}
              >
                <DayField
                  id="event-day"
                  label={isLonger ? 'First day' : 'Date'}
                  value={value.day}
                  onChange={change('day')}
                  error={errors.day?.message}
                  {...first}
                />
                <TimeField
                  id="event-from"
                  label="Starts at"
                  value={value.from}
                  onChange={change('from')}
                  error={errors.from?.message}
                />
                {isLonger && (
                  <DayField
                    id="event-last-day"
                    label="Last day"
                    value={value.lastDay}
                    onChange={change('lastDay')}
                    error={errors.lastDay?.message}
                    {...last}
                  />
                )}
                <TimeField
                  id="event-to"
                  label="Ends at"
                  value={value.to}
                  onChange={change('to')}
                  error={errors.to?.message}
                />
              </div>
            </div>
          </div>
        );
      }}
    />
  );
}

export { EventFields };
