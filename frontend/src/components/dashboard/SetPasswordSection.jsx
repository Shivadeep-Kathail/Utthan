import { useState } from 'react';
import { toast } from 'sonner';
import { Lock } from 'lucide-react';

import * as authApi from '@/api/auth.api';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';

/**
 * Shown instead of ChangePasswordForm to people who have only logged in with
 * Google. The link in the email is the same as for a forgotten password.
 */
function SetPasswordSection() {
  const { user } = useAuth();
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const handleSend = async () => {
    setIsSending(true);
    try {
      await authApi.forgotPassword({ email: user.email });
      setIsSent(true);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="settings-card">
      <div className="settings-card-header">
        <div className="flex items-center gap-2">
          <Lock className="size-4 text-primary" aria-hidden="true" />
          <h3 className="settings-card-title">Set a password</h3>
        </div>
        <p className="settings-card-desc">
          You log in with Google. With a password, you can also log in with your
          email address.
        </p>
      </div>

      {isSent && (
        <p className="mb-4 text-sm text-foreground" role="status">
          We&apos;ve sent a link to {user.email}. It works once, for 10 minutes.
          If it doesn&apos;t arrive, check your spam folder.
        </p>
      )}
      <Button
        size="sm"
        variant={isSent ? 'outline' : 'default'}
        onClick={handleSend}
        loading={isSending}
      >
        {isSent ? 'Send it again' : 'Email me a link'}
      </Button>
    </div>
  );
}

export { SetPasswordSection };
