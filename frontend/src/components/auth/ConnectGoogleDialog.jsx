import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';

import { AuthLink } from '@/components/auth/AuthLink';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';

const FIELD = 'connect-password';

const connectSchema = z.object({
  password: z.string().min(1, 'Password is required'),
});

/**
 * Asks for the password of an account that was made without Google. That is
 * needed only once, and shows that both belong to the same person.
 *
 * `onConnect(password)` returns what went wrong, or nothing.
 */
function ConnectGoogleDialog({ question, onConnect, onClose }) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(connectSchema),
    defaultValues: { password: '' },
  });

  const onSubmit = async ({ password }) => {
    const message = await onConnect(password);
    if (message) setError('password', { message }, { shouldFocus: true });
  };

  return (
    <Dialog open onOpenChange={onClose} isBusy={isSubmitting}>
      {/* Also after a tap, because the password is all it asks for */}
      <DialogContent initialFocus={() => document.getElementById(FIELD)}>
        <DialogHeader>
          <DialogTitle>Connect Google</DialogTitle>
          <DialogDescription>
            {question} After that, you can log in either way.
          </DialogDescription>
        </DialogHeader>

        <form className="contents" onSubmit={handleSubmit(onSubmit)} noValidate>
          <Field id={FIELD} label="Utthan password" error={errors.password?.message}>
            {(props) => (
              <PasswordInput
                autoComplete="current-password"
                {...props}
                {...register('password')}
              />
            )}
          </Field>
          <p><AuthLink to="/forgot-password">Forgot password?</AuthLink></p>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              state={isSubmitting ? 'sending' : 'idle'}
              sendingLabel="Connecting…"
            >
              Connect and log in
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { ConnectGoogleDialog };
