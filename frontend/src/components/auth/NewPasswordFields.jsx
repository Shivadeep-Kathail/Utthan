import { Check } from 'lucide-react';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';

/**
 * A new password and the same once more, in a form with the fields `password`
 * and `passwordConfirm`. `check` is what useNewPassword returns: it is long
 * enough, and both are the same.
 */
function NewPasswordFields({ id, label = 'New password', register, errors, check }) {
  const { isLongEnough, compare, getError } = check;

  return (
    <>
      <Field
        id={id}
        label={label}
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
        id={`${id}-confirm`}
        label={`Confirm ${label.toLowerCase()}`}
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
    </>
  );
}

export { NewPasswordFields };
