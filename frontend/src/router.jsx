import { createBrowserRouter, Navigate } from 'react-router-dom';
import { GlobalLayout } from '@/components/layout/GlobalLayout';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { GuestRoute } from '@/components/auth/GuestRoute';

import HomePage from '@/pages/HomePage';
import CampaignsPage from '@/pages/CampaignsPage';
import CampaignDetailPage from '@/pages/CampaignDetailPage';
import LoginPage from '@/pages/LoginPage';
import SignupPage from '@/pages/SignupPage';
import ForgotPasswordPage from '@/pages/ForgotPasswordPage';
import ResetPasswordPage from '@/pages/ResetPasswordPage';
import DashboardPage from '@/pages/DashboardPage';
import ProfilePage from '@/pages/ProfilePage';
import CreateCampaignPage from '@/pages/CreateCampaignPage';
import EditCampaignPage from '@/pages/EditCampaignPage';
import AdminLayout from '@/pages/AdminPage';
import AdminCampaignsPage from '@/pages/AdminCampaignsPage';
import AdminUsersPage from '@/pages/AdminUsersPage';
import NotFoundPage from '@/pages/NotFoundPage';

/**
 * Application router.
 *
 * Route groups:
 * - Public:    /, /campaigns, /campaigns/:slug
 * - Guest:     /login, /signup, /forgot-password (redirect if logged in)
 * - Public:    /reset-password/:token (user may not have a session)
 * - Protected: /dashboard, /profile, /create-campaign (must be logged in)
 * - Admin:     /admin/* (must be admin or moderator; /admin/users is admin only)
 * - Catch-all: * → 404
 */
const router = createBrowserRouter([
  {
    element: <GlobalLayout />,
    children: [
      // Public routes
      { index: true, element: <HomePage /> },
      { path: 'campaigns', element: <CampaignsPage /> },
      { path: 'campaigns/:slug', element: <CampaignDetailPage /> },

      // Guest-only routes (redirect to dashboard if already logged in)
      {
        element: <GuestRoute />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'signup', element: <SignupPage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
        ],
      },

      // Reset password — public (user might not have a session yet)
      { path: 'reset-password/:token', element: <ResetPasswordPage /> },

      // Protected routes (must be logged in)
      {
        element: <ProtectedRoute />,
        children: [
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'create-campaign', element: <CreateCampaignPage /> },
          { path: 'campaigns/:slug/edit', element: <EditCampaignPage /> },
        ],
      },

      // Admin routes (must be admin or moderator)
      {
        element: <ProtectedRoute allowedRoles={['admin', 'moderator']} />,
        children: [
          {
            path: 'admin',
            element: <AdminLayout />,
            children: [
              { index: true, element: <Navigate to="campaigns" replace /> },
              { path: 'campaigns', element: <AdminCampaignsPage /> },
              {
                element: <ProtectedRoute allowedRoles={['admin']} />,
                children: [{ path: 'users', element: <AdminUsersPage /> }],
              },
            ],
          },
        ],
      },

      // Catch-all
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export default router;
