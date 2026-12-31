import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod/v4';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';

import * as authApi from '@/api/auth.api';
import { useAuth } from '@/context/AuthContext';
import { useNewPassword } from '@/hooks/useNewPassword';
import { useSending } from '@/hooks/useSending';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { AuthLink } from '@/components/auth/AuthLink';
import { NewPasswordFields } from '@/components/auth/NewPasswordFields';
import { FieldError } from '@/components/feedback/FieldError';
import { Notice } from '@/components/feedback/Notice';
import { Button, buttonVariants } from '@/components/ui/button';
import { ERROR_CODES } from '@/utils/apiError';
import { newPasswordSchema, PASSWORDS_DIFFER } from '@/utils/passwords';

const resetSchema = z
  .object({
    password: newPasswordSchema,
    passwordConfirm: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    path: ['passwordConfirm'],
    message: PASSWORDS_DIFFER,
  });

/**
 * The code in the link from the email, /reset-password#<code>. Browsers never
 * send that part to a server.
 *
 * It is taken out of the address at once. Otherwise the next person at this
 * computer could go back to it. Only this page still has it, until it is left
 * or loaded again. The browser's list of visited pages keeps the link, and no
 * website can change that. But it only works once, for 10 minutes.
 */
function useResetCode() {
  const inAddress = useLocation().hash.slice(1);
  const navigate = useNavigate();
  const [code, setCode] = useState(inAddress);
  // Also when the link is opened while this page is there already
  if (inAddress && inAddress !== code) setCode(inAddress);

  useEffect(() => {
    if (inAddress) navigate('.', { replace: true });
  }, [inAddress, navigate]);

  // Browsers can keep a page that was left, and show it again with "Back"
  useEffect(() => {
    const forget = () => setCode('');
    window.addEventListener('pagehide', forget);
    return () => window.removeEventListener('pagehide', forget);
  }, []);

  return code;
}

function RememberPassword() {
  return (
    <p className="text-sm text-muted-foreground">
      Remember your password? <AuthLink to="/login">Log in</AuthLink>
    </p>
  );
}

function ResetPasswordPage() {
  const code = useResetCode();
  if (code) return <NewPasswordForm key={code} code={code} />;

  return (
    <AuthLayout title="Set a new password">
      <p>This page no longer has your reset link. Ask for a new one.</p>
      <Link to="/forgot-password" className={buttonVariants({ className: 'w-full' })}>
        Ask for a new link
      </Link>
      <RememberPassword />
    </AuthLayout>
  );
}

/**
 * It leads to the dashboard, because the backend also logs them in. People who
 * only used Google so far set their first password here.
 */
function NewPasswordForm({ code }) {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const sending = useSending();
  const [linkError, setLinkError] = useState(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: '', passwordConfirm: '' },
  });
  const check = useNewPassword(control);

  const onSubmit = async (data) => {
    setLinkError(null);
    try {
      const res = await sending.send(() => authApi.resetPassword(code, data));
      setUser(res.data.user);
      toast.success('Password reset successfully!');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      // The link is wrong, too old, or was used already
      if (err.code === ERROR_CODES.VALIDATION) setLinkError(err.message);
      else setError('root', { message: err.message });
    }
  };

  return (
    <AuthLayout
      title="Set a new password"
      intro="You will be logged in here, and logged out on every other device."
    >
      <form onSubmit={handleSubmit(onSubmit, check.compare)} noValidate className="space-y-5">
        <NewPasswordFields
          id="reset-password"
          register={register}
          errors={errors}
          check={check}
        />

        {linkError && (
          <Notice look="error" title={linkError}>
            <AuthLink to="/forgot-password">Request a new reset link</AuthLink>
          </Notice>
        )}
        <FieldError>{errors.root?.message}</FieldError>
        <Button
          type="submit"
          className="w-full"
          onMouseDown={check.holdFocus}
          state={sending.state}
          sendingLabel="Saving…"
          doneLabel="Saved"
        >
          Reset password
        </Button>
      </form>
      <RememberPassword />
    </AuthLayout>
  );
}

export default ResetPasswordPage;
