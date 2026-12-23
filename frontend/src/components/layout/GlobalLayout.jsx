import { Outlet, ScrollRestoration, useNavigation } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { LiveProvider } from '@/context/LiveProvider';
import { NotificationsProvider } from '@/context/NotificationsProvider';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';

/**
 * Root layout: AuthProvider → LiveProvider → NotificationsProvider → Navbar →
 * main content (via Outlet) → Footer.
 *
 * AuthProvider lives here (inside the router tree) because it needs
 * useNavigate() for logout redirect. All child routes have access
 * to auth context via useAuth().
 */
function GlobalLayout() {
  const isLoadingPage = useNavigation().state === 'loading';

  return (
    <AuthProvider>
      <LiveProvider>
        <NotificationsProvider>
          <div className="flex min-h-screen flex-col">
            {/* The next page is being downloaded. The old one stays until then. */}
            {isLoadingPage && (
              <div className="page-loading-bar" role="status">
                <span className="sr-only">Loading page…</span>
              </div>
            )}
            <Navbar />
            <main className="flex-1">
              <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
                <Outlet />
              </div>
            </main>
            <Footer />
          </div>
          {/* A new page starts at the top. Back returns to where you were */}
          <ScrollRestoration />
        </NotificationsProvider>
      </LiveProvider>
    </AuthProvider>
  );
}

export { GlobalLayout };
