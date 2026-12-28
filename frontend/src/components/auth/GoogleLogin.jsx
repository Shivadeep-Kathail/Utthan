import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { getGoogle } from '@/api/auth.api';
import { ConnectGoogleDialog } from '@/components/auth/ConnectGoogleDialog';
import { GoogleButton } from '@/components/auth/GoogleButton';
import { FieldError } from '@/components/feedback/FieldError';
import { useAuth } from '@/context/AuthContext';
import { ERROR_CODES } from '@/utils/apiError';

/**
 * "Continue with Google", above the login and signup forms. For somebody new,
 * it creates the account. GuestRoute then leads to the page the visitor came
 * from.
 *
 * Nothing is shown when the server isn't set up for it.
 */
function GoogleLogin() {
  const { loginWithGoogle } = useAuth();
  // Undefined until the server has answered, so the form doesn't jump
  const [clientId, setClientId] = useState(undefined);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  // A login that needs the password first: { credential, question }
  const [waiting, setWaiting] = useState(null);

  useEffect(() => {
    let ignore = false;
    getGoogle()
      .then(({ data }) => {
        if (!ignore) setClientId(data.clientId);
      })
      .catch(() => {
        // The forms still work, and say it when the server is down
        if (!ignore) setClientId(null);
      });
    return () => {
      ignore = true;
    };
  }, []);

  const logIn = useCallback(
    async (login) => {
      const user = await loginWithGoogle(login);
      toast.success(`Welcome, ${user.name}!`);
    },
    [loginWithGoogle],
  );

  const handleLogin = useCallback(
    async (credential) => {
      setIsBusy(true);
      setProblem(null);
      try {
        await logIn({ credential });
      } catch (err) {
        if (err.code === ERROR_CODES.CONFLICT) {
          setWaiting({ credential, question: err.message });
        } else {
          setProblem(err.message);
        }
      } finally {
        setIsBusy(false);
      }
    },
    [logIn],
  );

  const handleConnect = async (password) => {
    try {
      await logIn({ credential: waiting.credential, password });
      return null;
    } catch (err) {
      // Google's login is too old by now, so start again with the button
      if (err.isUnauthorized) {
        setWaiting(null);
        setProblem(err.message);
      }
      return err.message;
    }
  };

  if (clientId === null) return null;

  return (
    <div>
      <div className="google-login-space">
        {isBusy && <p role="status">Logging you in…</p>}
        {clientId && !isBusy && (
          <GoogleButton clientId={clientId} onLogin={handleLogin} />
        )}
      </div>
      <FieldError className="mt-2">{problem}</FieldError>
      <p className="google-login-divider">or use your email</p>

      {waiting && (
        <ConnectGoogleDialog
          question={waiting.question}
          onConnect={handleConnect}
          onClose={() => setWaiting(null)}
        />
      )}
    </div>
  );
}

export { GoogleLogin };
