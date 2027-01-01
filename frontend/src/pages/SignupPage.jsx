import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/context/AuthContext';
import { useNewPassword } from '@/hooks/useNewPassword';
import { useSending } from '@/hooks/useSending';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { AuthLink } from '@/components/auth/AuthLink';
import { GoogleLogin } from '@/components/auth/GoogleLogin';
import { NewPasswordFields } from '@/components/auth/NewPasswordFields';
import { FieldError } from '@/components/feedback/FieldError';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { getReason } from '@/utils/login';
import { newPasswordSchema, PASSWORDS_DIFFER } from '@/utils/passwords';

const signupSchema = z
  .object({
    name: z.string().min(1, 'Name is required').max(100, 'Name is too long'),
    email: z.email('Please enter a valid email address'),
    password: newPasswordSchema,
    passwordConfirm: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    path: ['passwordConfirm'],
    message: PASSWORDS_DIFFER,
  });

/**
 * Above Google's button, because that creates an account too. In a new tab, so
 * that nothing typed is lost.
 */
function PrivacyLine() {
  return (
    <p className="text-sm text-muted-foreground">
      Before you sign up, see{' '}
      <Link
        to="/privacy"
        target="_blank"
        className="rounded-sm py-3 text-foreground underline underline-offset-4 hover:decoration-2"
      >
        what we save and who can see it
        <ExternalLink className="ml-1 inline size-3.5 align-[-0.125em]" aria-hidden="true" />
        <span className="sr-only"> (opens in a new tab)</span>
      </Link>
      .
    </p>
  );
}

/**
 * No role field, because the backend gives everybody 'user'. Like LoginPage, it
 * says why somebody is here and leads back to that page.
 */
function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const sending = useSending();
  const reason = getReason(state);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: '', email: '', password: '', passwordConfirm: '' },
  });
  const check = useNewPassword(control);

  const onSubmit = async (data) => {
    try {
      await sending.send(() => signup(data));
      toast.success('Account created successfully!');
      navigate(state?.from ?? '/dashboard', { replace: true });
    } catch (err) {
      // How the backend says that there already is an account
      if (/duplicate/i.test(err.message) && /value/i.test(err.message)) {
        setError('email', { message: 'This email is already in use' }, { shouldFocus: true });
      } else {
        setError('root', { message: err.message });
      }
    }
  };

  return (
    <AuthLayout
      title={reason ? `Sign up to ${reason}` : 'Create an account'}
      intro={
        state?.campaign
          ? `For “${state.campaign.title}”`
          : 'With an account you can give, join and start campaigns.'
      }
    >
      <PrivacyLine />
      <GoogleLogin />

      <form onSubmit={handleSubmit(onSubmit, check.compare)} noValidate className="space-y-5">
        <Field id="signup-name" label="Full name" error={errors.name?.message}>
          {(props) => <Input autoComplete="name" {...props} {...register('name')} />}
        </Field>
        <Field id="signup-email" label="Email address" error={errors.email?.message}>
          {(props) => (
            <Input type="email" autoComplete="email" {...props} {...register('email')} />
          )}
        </Field>
        <NewPasswordFields
          id="signup-password"
          label="Password"
          register={register}
          errors={errors}
          check={check}
        />

        <FieldError>{errors.root?.message}</FieldError>
        <Button
          type="submit"
          className="w-full"
          onMouseDown={check.holdFocus}
          state={sending.state}
          sendingLabel="Creating account…"
        >
          Create account
        </Button>
      </form>

      <p className="text-sm text-muted-foreground">
        Already have an account? <AuthLink to="/login" state={state}>Log in</AuthLink>
      </p>
    </AuthLayout>
  );
}

export default SignupPage;
