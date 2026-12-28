import { useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';

import { useAuth } from '@/context/AuthContext';
import { useSending } from '@/hooks/useSending';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { AuthLink } from '@/components/auth/AuthLink';
import { GoogleLogin } from '@/components/auth/GoogleLogin';
import { FieldError } from '@/components/feedback/FieldError';
import { Notice } from '@/components/feedback/Notice';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { ERROR_CODES } from '@/utils/apiError';
import { getReason } from '@/utils/login';

const loginSchema = z.object({
  email: z.email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

/**
 * Says why somebody is here ("Log in to donate ₹500"), and leads back to that
 * page afterwards.
 */
function LoginPage() {
  const { login, sessionEnded } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const sending = useSending();
  // After the end of a session, the notice says where they go back to
  const reason = !sessionEnded && getReason(state);

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (data) => {
    try {
      await sending.send(() => login(data));
      toast.success('Welcome back!');
      navigate(state?.from ?? '/dashboard', { replace: true });
    } catch (err) {
      const isWrong = err.code === ERROR_CODES.UNAUTHORIZED;
      setError('root', { message: isWrong ? 'Incorrect email or password' : err.message });
      if (isWrong) setFocus('password');
    }
  };

  return (
    <AuthLayout
      title={reason ? `Log in to ${reason}` : 'Log in'}
      intro={state?.campaign && `For “${state.campaign.title}”`}
    >
      {sessionEnded && (
        <Notice title="Your session has ended">Log in again to go back to where you were.</Notice>
      )}

      <GoogleLogin />

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
        <Field id="login-email" label="Email address" error={errors.email?.message}>
          {(props) => (
            <Input type="email" autoComplete="email" {...props} {...register('email')} />
          )}
        </Field>
        <Field id="login-password" label="Password" error={errors.password?.message}>
          {(props) => (
            <PasswordInput autoComplete="current-password" {...props} {...register('password')} />
          )}
        </Field>
        <p className="text-sm">
          <AuthLink to="/forgot-password">Forgot password?</AuthLink>
        </p>

        <FieldError>{errors.root?.message}</FieldError>
        <Button type="submit" className="w-full" state={sending.state} sendingLabel="Logging in…">
          Log in
        </Button>
      </form>

      <p className="text-sm text-muted-foreground">
        Don&apos;t have an account? <AuthLink to="/signup" state={state}>Sign up</AuthLink>
      </p>
    </AuthLayout>
  );
}

export default LoginPage;
