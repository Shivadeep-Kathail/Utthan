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

/** A page with the title that its browser tab gets, see useRouteTitle. */
const titled = (title, path, load) => ({ path, handle: { title }, lazy: page(load) });

/**
 * Admin pages for some roles. The check is around what these pages have in
 * common, so that nothing but "Not authorized" is shown to somebody else.
 */
const adminPages = (allowedRoles, children) => ({
  element: <ProtectedRoute allowedRoles={allowedRoles} />,
  children: [{ path: 'admin', lazy: page(() => import('@/pages/AdminPage')), children }],
});

/**
 * Application router.
 *
 * Route groups:
 * - Public:    /, /campaigns, /campaigns/:slug, /give, /privacy
 * - Guest:     /login, /signup, /forgot-password (redirect if logged in)
 * - Public:    /reset-password#<code> (user may not have a session)
 * - Protected: /dashboard, /profile, /create-campaign (must be logged in), and
 *              what somebody can print, which is only for whom it belongs to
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
          titled('Campaigns', 'campaigns', () => import('@/pages/CampaignsPage')),
          titled('Campaign', 'campaigns/:slug', () => import('@/pages/CampaignDetailPage')),
          titled('What can you give?', 'give', () => import('@/pages/GivePage')),
          titled('Privacy', 'privacy', () => import('@/pages/PrivacyPage')),

          // Guest-only routes (redirect to dashboard if already logged in)
          {
            element: <GuestRoute />,
            children: [
              titled('Log in', 'login', () => import('@/pages/LoginPage')),
              titled('Sign up', 'signup', () => import('@/pages/SignupPage')),
              titled('Reset your password', 'forgot-password', () => import('@/pages/ForgotPasswordPage')),
            ],
          },

          // Reset password — public (user might not have a session yet)
          titled('Set a new password', 'reset-password', () => import('@/pages/ResetPasswordPage')),

          // Protected routes (must be logged in)
          {
            element: <ProtectedRoute />,
            children: [
              titled('Dashboard', 'dashboard', () => import('@/pages/DashboardPage')),
              titled('Profile', 'profile', () => import('@/pages/ProfilePage')),
              titled('Start a campaign', 'create-campaign', () => import('@/pages/CreateCampaignPage')),
              titled('Edit campaign', 'campaigns/:slug/edit', () => import('@/pages/EditCampaignPage')),
              titled('Event pass', 'campaigns/:slug/pass', () => import('@/pages/EventPassPage')),
              titled('Donation acknowledgement', 'donations/:id/receipt', () => import('@/pages/DonationReceiptPage')),
              titled('Goods acknowledgement', 'goods-donations/:id/receipt', () => import('@/pages/GoodsReceiptPage')),
            ],
          },

          // Admin routes (must be admin or moderator)
          adminPages(['admin', 'moderator'], [
            { index: true, element: <Navigate to="campaigns" replace /> },
            titled('Review campaigns', 'campaigns', () => import('@/pages/AdminCampaignsPage')),
          ]),
          adminPages(['admin'], [
            titled('Manage users', 'users', () => import('@/pages/AdminUsersPage')),
          ]),

          // Catch-all
          { path: '*', handle: { title: 'Page not found' }, element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);

export default router;
