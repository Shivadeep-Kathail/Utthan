import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { PasswordInput } from '@/components/ui/password-input';
import { FieldError } from '@/components/feedback/FieldError';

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
    if (message) setError('password', { message });
  };

  return (
    <Dialog open onOpenChange={onClose} isBusy={isSubmitting}>
      {/* Otherwise it starts at the link, which comes first */}
      <DialogContent initialFocus={() => document.getElementById(FIELD)}>
        <DialogHeader>
          <DialogTitle>Connect Google</DialogTitle>
          <DialogDescription>
            {question} After that, you can log in either way.
          </DialogDescription>
        </DialogHeader>

        <form className="contents" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="form-field">
            <div className="flex items-center justify-between">
              <label htmlFor={FIELD} className="form-label">
                Utthan password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-primary hover:opacity-80 transition-opacity"
              >
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id={FIELD}
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              {...register('password')}
            />
            {errors.password && (
              <FieldError>{errors.password.message}</FieldError>
            )}
          </div>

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
            <Button type="submit" size="sm" loading={isSubmitting}>
              Connect and log in
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { ConnectGoogleDialog };
