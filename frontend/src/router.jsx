import { createBrowserRouter, Navigate } from 'react-router-dom';
import { GlobalLayout } from '@/components/layout/GlobalLayout';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { GuestRoute } from '@/components/auth/GuestRoute';
import { PageSpinner } from '@/components/feedback/PageSpinner';
import ErrorPage from '@/pages/ErrorPage';
import HomePage from '@/pages/HomePage';
import NotFoundPage from '@/pages/NotFoundPage';

/**
 * Download a page only when somebody opens it. Visitors of the home page don't
 * have to wait for the map or the admin pages.
 *
 * The home page itself is always there: most visits start with it, and logging
 * out has to reach it at once (see AuthContext).
 */
const page = (load) => async () => ({ Component: (await load()).default });

/**
 * Application router.
 *
 * Route groups:
 * - Public:    /, /campaigns, /campaigns/:slug, /give
 * - Guest:     /login, /signup, /forgot-password (redirect if logged in)
 * - Public:    /reset-password/:token (user may not have a session)
 * - Protected: /dashboard, /profile, /create-campaign (must be logged in)
 * - Admin:     /admin/* (must be admin or moderator; /admin/users is admin only)
 * - Catch-all: * → 404
 *
 * A page that crashes or can't be downloaded shows ErrorPage. The inner one
 * keeps the navigation, the outer one is for a crash in the layout itself.
 */
const router = createBrowserRouter([
  {
    element: <GlobalLayout />,
    errorElement: <ErrorPage />,
    HydrateFallback: PageSpinner,
    children: [
      {
        errorElement: <ErrorPage />,
        children: [
          // Public routes
          { index: true, element: <HomePage /> },
          { path: 'campaigns', lazy: page(() => import('@/pages/CampaignsPage')) },
          { path: 'campaigns/:slug', lazy: page(() => import('@/pages/CampaignDetailPage')) },
          { path: 'give', lazy: page(() => import('@/pages/GivePage')) },

          // Guest-only routes (redirect to dashboard if already logged in)
          {
            element: <GuestRoute />,
            children: [
              { path: 'login', lazy: page(() => import('@/pages/LoginPage')) },
              { path: 'signup', lazy: page(() => import('@/pages/SignupPage')) },
              { path: 'forgot-password', lazy: page(() => import('@/pages/ForgotPasswordPage')) },
            ],
          },

          // Reset password — public (user might not have a session yet)
          { path: 'reset-password/:token', lazy: page(() => import('@/pages/ResetPasswordPage')) },

          // Protected routes (must be logged in)
          {
            element: <ProtectedRoute />,
            children: [
              { path: 'dashboard', lazy: page(() => import('@/pages/DashboardPage')) },
              { path: 'profile', lazy: page(() => import('@/pages/ProfilePage')) },
              { path: 'create-campaign', lazy: page(() => import('@/pages/CreateCampaignPage')) },
              { path: 'campaigns/:slug/edit', lazy: page(() => import('@/pages/EditCampaignPage')) },
            ],
          },

          // Admin routes (must be admin or moderator)
          {
            element: <ProtectedRoute allowedRoles={['admin', 'moderator']} />,
            children: [
              {
                path: 'admin',
                lazy: page(() => import('@/pages/AdminPage')),
                children: [
                  { index: true, element: <Navigate to="campaigns" replace /> },
                  { path: 'campaigns', lazy: page(() => import('@/pages/AdminCampaignsPage')) },
                  {
                    element: <ProtectedRoute allowedRoles={['admin']} />,
                    children: [{ path: 'users', lazy: page(() => import('@/pages/AdminUsersPage')) }],
                  },
                ],
              },
            ],
          },

          // Catch-all
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);

export default router;
