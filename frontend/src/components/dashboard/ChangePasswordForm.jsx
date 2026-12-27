import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Check } from 'lucide-react';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';
import * as authApi from '@/api/auth.api';
import { SettingsSection } from '@/components/dashboard/SettingsSection';
import { FieldError } from '@/components/feedback/FieldError';
import { Notice } from '@/components/feedback/Notice';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';
import { useAuth } from '@/context/AuthContext';
import { useNewPassword } from '@/hooks/useNewPassword';
import { useSending } from '@/hooks/useSending';
import { newPasswordSchema, PASSWORDS_DIFFER } from '@/utils/passwords';

const changePasswordSchema = z
  .object({
    passwordCurrent: z.string().min(1, 'Current password is required'),
    password: newPasswordSchema,
    passwordConfirm: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    path: ['passwordConfirm'],
    message: PASSWORDS_DIFFER,
  });

/**
 * The server answers with a new login for this device, and ends all others.
 * Leaving this section takes the form away, so no password stays in it.
 */
function ChangePasswordForm() {
  const { setUser } = useAuth();
  const saving = useSending();
  const [isChanged, setIsChanged] = useState(false);
  const form = useRef(null);

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { passwordCurrent: '', password: '', passwordConfirm: '' },
  });
  const { isLongEnough, compare, getError } = useNewPassword(control);

  const onSubmit = async (data) => {
    setIsChanged(false);
    try {
      const res = await saving.send(() => authApi.updatePassword(data));
      setUser(res.data.user);
      if (!form.current) toast.success('Password changed successfully');
      setIsChanged(true);
      reset();
    } catch (err) {
      // Another section was opened meanwhile, so it can't be said in the form
      if (!form.current) toast.error(`Your password wasn't changed. ${err.message}`);
      // The only 403 here is a wrong current password
      if (err.code === 'FORBIDDEN') {
        setError(
          'passwordCurrent',
          { message: 'Current password is incorrect' },
          { shouldFocus: true },
        );
      } else {
        setError('root', { message: err.message });
      }
    }
  };

  return (
    <SettingsSection
      title="Password"
      description="Changing it logs you out on every other device."
    >
      <form
        ref={form}
        onSubmit={handleSubmit(onSubmit, compare)}
        noValidate
        className="space-y-5"
      >
        <Field
          id="pwd-current"
          label="Current password"
          error={errors.passwordCurrent?.message}
        >
          {(props) => (
            <PasswordInput
              autoComplete="current-password"
              {...props}
              {...register('passwordCurrent')}
            />
          )}
        </Field>
        <Field
          id="pwd-new"
          label="New password"
          hint={
            <span className="flex items-center gap-1">
              At least 8 characters
              {isLongEnough && (
                <>
                  <Check className="size-4 text-success" aria-hidden="true" />
                  <span className="sr-only">, done</span>
                </>
              )}
            </span>
          }
          error={errors.password?.message}
        >
          {(props) => (
            <PasswordInput autoComplete="new-password" {...props} {...register('password')} />
          )}
        </Field>
        <Field
          id="pwd-new-confirm"
          label="Confirm new password"
          error={getError(errors.passwordConfirm?.message)}
        >
          {(props) => (
            <PasswordInput
              autoComplete="new-password"
              {...props}
              {...register('passwordConfirm', { onBlur: compare })}
            />
          )}
        </Field>

        <FieldError>{errors.root?.message}</FieldError>
        {isChanged && (
          <Notice look="success" title="Password changed successfully">
            You are logged out on every other device.
          </Notice>
        )}
        <Button
          type="submit"
          className="max-sm:w-full"
          // Pressing it doesn't leave the field above. "Passwords do not match"
          // would come at that moment and move the button away from the click
          onMouseDown={(event) => event.preventDefault()}
          state={saving.state}
          sendingLabel="Saving…"
          doneLabel="Saved"
        >
          Update password
        </Button>
      </form>
    </SettingsSection>
  );
}

export { ChangePasswordForm };
