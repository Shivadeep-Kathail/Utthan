import { SettingsSection } from '@/components/dashboard/SettingsSection';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';

/** Name and phone number. The email address is only shown. `form` is from useProfileForm. */
function UpdateProfileForm({ form }) {
  const { user } = useAuth();
  const { register, errors, isUnsaved, save, state } = form;

  return (
    <SettingsSection
      title="Your details"
      description="Your name is shown on the campaigns you start, and to the organisers you give to."
    >
      <form onSubmit={save} noValidate className="space-y-5">
        <Field id="profile-name" label="Full name" error={errors.name?.message}>
          {(props) => <Input autoComplete="name" {...props} {...register('name')} />}
        </Field>
        <Field id="profile-email" label="Email address" hint="It can't be changed.">
          {(props) => <Input type="email" value={user?.email ?? ''} disabled {...props} />}
        </Field>
        <Field
          id="profile-phone"
          label="Phone number"
          hint="Optional. 10 digits. Only Utthan's admins can see it."
          error={errors.phone?.message}
        >
          {(props) => <Input type="tel" autoComplete="tel" {...props} {...register('phone')} />}
        </Field>

        <FieldError>{errors.root?.message}</FieldError>
        <Button
          type="submit"
          className="max-sm:w-full"
          state={state}
          sendingLabel="Saving…"
          doneLabel="Saved"
          disabled={!isUnsaved}
          // It is disabled again right after saving
          focusableWhenDisabled
        >
          Save changes
        </Button>
      </form>
    </SettingsSection>
  );
}

export { UpdateProfileForm };
