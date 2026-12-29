import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { announce } from '@/utils/announce';

const FILLED_IN = 'Filled in from your profile';
const NO_PHONE = 'Your profile has no phone number.';

/**
 * How visitors can reach the organiser. Both can stay empty. Screen readers say
 * the name of the group with its fields, so "Phone" is enough as a label.
 *
 * Nothing is filled in by itself, and the browser is asked not to do it either:
 * the phone number of an account is only for Utthan's admins. Organisers can
 * copy their own details with a click. An admin who edits the campaign of
 * somebody else can't, because it would be the admin's own number.
 */
function ContactFields({ form, isOrganiser }) {
  const { register, setValue, formState: { errors } } = form;
  const { user } = useAuth();
  const [isWithoutPhone, setIsWithoutPhone] = useState(false);

  /** A phone number that isn't in the profile leaves its field as it is. */
  const copyProfile = () => {
    // The check takes old errors away, and says at once when the number of the
    // profile isn't a mobile number
    const options = { shouldDirty: true, shouldValidate: true };
    if (user.phone) setValue('contactPhone', String(user.phone), options);
    setValue('contactEmail', user.email, options);
    setIsWithoutPhone(!user.phone);
    announce(user.phone ? FILLED_IN : `${FILLED_IN}. ${NO_PHONE}`);
  };

  return (
    <div role="group" aria-labelledby="contact-title" aria-describedby="contact-note" className="@container">
      <div className="@min-[33rem]:flex @min-[33rem]:items-baseline @min-[33rem]:justify-between @min-[33rem]:gap-4">
        <div>
          <p id="contact-title" className="font-semibold">Contact details (optional)</p>
          <p id="contact-note" className="text-sm text-muted-foreground">
            Anyone who is logged in can see these.
          </p>
        </div>
        {isOrganiser && (
          <Button
            variant="link"
            size="sm"
            // Much higher than its text, to be easy to tap. The margins take
            // that space away again, so nothing around it moves
            className="-mb-2 h-auto min-h-11 justify-start border-0 px-0 text-left text-xs whitespace-normal max-[12rem]:px-0 md:h-auto @min-[33rem]:-mt-2.5 @min-[33rem]:mb-0"
            onClick={copyProfile}
          >
            Use my profile details
          </Button>
        )}
      </div>
      {/* Each as high as it needs, so an error doesn't move the one beside it */}
      <div className="mt-4 grid items-start gap-4 @min-[33rem]:grid-cols-2">
        <Field id="contact-phone" label="Phone" error={errors.contactPhone?.message}>
          {({ 'aria-describedby': below, ...props }) => (
            <>
              <Input
                type="tel"
                autoComplete="off"
                {...props}
                aria-describedby={isWithoutPhone ? `contact-no-phone ${below ?? ''}` : below}
                {...register('contactPhone', { onChange: () => setIsWithoutPhone(false) })}
              />
              {isWithoutPhone && (
                <p id="contact-no-phone" className="text-xs text-muted-foreground">{NO_PHONE}</p>
              )}
            </>
          )}
        </Field>
        <Field id="contact-email" label="Email" error={errors.contactEmail?.message}>
          {(props) => (
            <Input type="email" autoComplete="off" {...props} {...register('contactEmail')} />
          )}
        </Field>
      </div>
    </div>
  );
}

export { ContactFields };
