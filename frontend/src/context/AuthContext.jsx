import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import * as authApi from '@/api/auth.api';
import { onAuthError } from '@/api/axiosClient';
import { mayLogOut } from '@/utils/logoutQuestion';

const AuthContext = createContext(null);

/**
 * Provides auth state + actions to the entire app.
 *
 * Hydration: on mount, calls GET /users/me.
 *  - 401 → not logged in (expected, no redirect, no toast).
 *  - Other error → we can't tell. Protected pages show it, with a button to
 *    try again, instead of asking a logged-in person to log in.
 *  - Success → set user from response.
 *
 * Session expiry is handled here once, for every page: when a request is
 * refused, we ask the backend who is logged in. If nobody is, the user goes to
 * /login and comes back to the same page afterwards.
 *
 * The httpOnly cookie is the sole auth mechanism. No token is ever seen here.
 */
function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [sessionError, setSessionError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();

  // Hydrate from cookie on mount, and when asked to try again
  useEffect(() => {
    let cancelled = false;

    authApi
      .getMe()
      .then((res) => {
        if (!cancelled) setUser(res.data.user);
      })
      .catch((err) => {
        // 401 = not logged in — expected, don't toast
        if (cancelled || err.isUnauthorized) return;
        toast.error(err.message);
        setSessionError(err);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retrySession = useCallback(() => {
    setSessionError(null);
    setIsLoading(true);
    setAttempt((number) => number + 1);
  }, []);

  // Watch for refused requests while logged in
  useEffect(() => {
    if (!user) return undefined;
    let ignore = false;
    let checking = false;

    const stop = onAuthError(async () => {
      if (checking) return;
      checking = true;
      try {
        // Still logged in? The request may have been refused for another
        // reason, or sent just before the password was changed.
        const { data } = await authApi.getMe();
        const changed =
          data.user._id !== user._id || data.user.role !== user.role;
        if (!ignore && changed) setUser(data.user);
      } catch (err) {
        if (ignore || !err.isUnauthorized) return;
        const { pathname, search, hash } = window.location;
        setUser(null);
        setSessionError(null);
        setSessionEnded(true);
        navigate('/login', {
          replace: true,
          state: { from: { pathname, search, hash } },
        });
      } finally {
        checking = false;
      }
    });

    return () => {
      ignore = true;
      stop();
    };
  }, [user, navigate]);

  const loginAction = useCallback(async (credentials) => {
    const res = await authApi.login(credentials);
    setSessionEnded(false);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const googleAction = useCallback(async (credentials) => {
    const res = await authApi.loginWithGoogle(credentials);
    setSessionEnded(false);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const signupAction = useCallback(async (data) => {
    const res = await authApi.signup(data);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  /** Show the website as logged out, after the server has ended the session. */
  const clearSession = useCallback(async () => {
    // Leave the page first. Otherwise a protected page redirects to /login and
    // remembers itself as the place to return to for whoever logs in next.
    await navigate('/', { replace: true, flushSync: true, state: { isLoggedOut: true } });
    setUser(null);
    setSessionError(null);
    setSessionEnded(false);
  }, [navigate]);

  const logoutAction = useCallback(async () => {
    if (!(await mayLogOut())) return;
    await authApi.logout();
    await clearSession();
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: user !== null,
      isLoading,
      sessionEnded,
      sessionError,
      retrySession,
      clearSession,
      login: loginAction,
      loginWithGoogle: googleAction,
      signup: signupAction,
      logout: logoutAction,
      setUser,
    }),
    [
      user, isLoading, sessionEnded, sessionError, retrySession, clearSession,
      loginAction, googleAction, signupAction, logoutAction,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Hook to access auth context. Must be used within <AuthProvider>.
 */
function useAuth() {
  const ctx = useContext(AuthContext);
  if (ctx === null) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export { AuthProvider, useAuth };
