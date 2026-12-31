import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';

import * as authApi from '@/api/auth.api';
import { useLostFocus } from '@/hooks/useLostFocus';
import { useSending } from '@/hooks/useSending';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { AuthLink } from '@/components/auth/AuthLink';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

const forgotSchema = z.object({
  email: z.email('Please enter a valid email address'),
});

/**
 * The answer never shows whether there is an account with that email, and the
 * backend doesn't tell when the email itself couldn't be sent, or when the
 * account had enough of them, because that would show it too. But a request that failed is an error, and never looks
 * like a success.
 */
function ForgotPasswordPage() {
  const sending = useSending();
  const [isSent, setIsSent] = useState(false);
  const heading = useRef(null);
  useLostFocus(heading, isSent); // the button goes with the form

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(forgotSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (data) => {
    try {
      await sending.send(() => authApi.forgotPassword(data));
      setIsSent(true);
    } catch (err) {
      setError('root', { message: err.message });
    }
  };

  // The form still has the email address
  const startAgain = () => {
    flushSync(() => setIsSent(false));
    setFocus('email');
  };

  if (isSent) {
    return (
      <AuthLayout title="Check your inbox" headingRef={heading}>
        <p>
          If an account exists with that email, we&apos;ve sent a password reset link. It works
          once, for 10 minutes.
        </p>
        <p>Please look in your spam folder, too. The email can end up there.</p>
        <p className="text-muted-foreground">
          If it doesn&apos;t arrive within a few minutes, ask for a new one.
        </p>
        <Button variant="outline" className="w-full" onClick={startAgain}>
          Ask for a new link
        </Button>
        <p className="text-sm"><AuthLink to="/login">Back to log in</AuthLink></p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Reset your password"
      intro="Enter your email and we'll send you a reset link."
      headingRef={heading}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <Field id="forgot-email" label="Email address" error={errors.email?.message}>
          {(props) => (
            <Input type="email" autoComplete="email" {...props} {...register('email')} />
          )}
        </Field>
        <FieldError>{errors.root?.message}</FieldError>
        <Button type="submit" className="w-full" state={sending.state} doneLabel="Sent">
          Send reset link
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        Remember your password? <AuthLink to="/login">Log in</AuthLink>
      </p>
    </AuthLayout>
  );
}

export default ForgotPasswordPage;
