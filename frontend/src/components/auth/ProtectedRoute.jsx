import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { PageError } from '@/components/feedback/PageError';
import { PageSpinner } from '@/components/feedback/PageSpinner';
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage';

/**
 * Route guard that requires authentication and optionally role.
 *
 * - While AuthContext is hydrating → show full-page spinner.
 * - If we couldn't find out who is logged in → show the error, with a retry.
 * - If unauthenticated → redirect to /login with the current path
 *   stored in location.state.from (for redirect-after-login).
 * - If authenticated but wrong role → show "Not authorized" page.
 * - If authenticated (and role matches) → render child routes via <Outlet />.
 *
 * This is UX only — not a security boundary. Backend enforces
 * role restrictions on every API call.
 */
function ProtectedRoute({ allowedRoles }) {
  const { user, isAuthenticated, isLoading, sessionError, retrySession } = useAuth();
  const location = useLocation();
  // Handed on, because every <Outlet> starts a new context
  const context = useOutletContext();

  if (isLoading) {
    return <PageSpinner message="Checking authentication…" />;
  }

  if (!isAuthenticated && sessionError) {
    return <PageError isPage error={sessionError} onRetry={retrySession} />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // If allowedRoles is specified, check the user's role
  if (allowedRoles && allowedRoles.length > 0) {
    if (!allowedRoles.includes(user?.role)) {
      return <NotAuthorizedPage />;
    }
  }

  return <Outlet context={context} />;
}

export { ProtectedRoute };
