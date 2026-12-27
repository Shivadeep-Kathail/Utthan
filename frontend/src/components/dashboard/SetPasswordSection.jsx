import { useRef, useState } from 'react';
import { toast } from 'sonner';
import * as authApi from '@/api/auth.api';
import { SettingsSection } from '@/components/dashboard/SettingsSection';
import { FieldError } from '@/components/feedback/FieldError';
import { Notice } from '@/components/feedback/Notice';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useSending } from '@/hooks/useSending';

/**
 * Shown instead of ChangePasswordForm to people who have only logged in with
 * Google. The link in the email is the same as for a forgotten password. The
 * page knows whether it was sent, also after another section was open.
 */
function SetPasswordSection({ isSent, onSent }) {
  const { user } = useAuth();
  const sending = useSending();
  const [error, setError] = useState(null);
  const box = useRef(null);

  const handleSend = async () => {
    setError(null);
    try {
      await sending.send(() => authApi.forgotPassword({ email: user.email }));
      onSent();
    } catch (err) {
      setError(err);
      // Another section was opened meanwhile, so it can't be said here
      if (!box.current) toast.error(`The link wasn't sent. ${err.message}`);
    }
  };

  return (
    <SettingsSection
      title="Set a password"
      description="You log in with Google. With a password, you can also log in with your email address."
    >
      <div ref={box} className="space-y-5">
        {isSent && (
          <Notice
            look="success"
            title={<span className="[overflow-wrap:anywhere]">We&apos;ve sent a link to {user.email}</span>}
          >
            It works once, for 10 minutes. If it doesn&apos;t arrive, check your spam folder.
          </Notice>
        )}
        <FieldError>{error?.message}</FieldError>
        <Button
          variant="outline"
          className="max-sm:w-full"
          state={sending.state}
          doneLabel="Sent"
          onClick={handleSend}
        >
          {isSent ? 'Send it again' : 'Email me a link'}
        </Button>
      </div>
    </SettingsSection>
  );
}

export { SetPasswordSection };
