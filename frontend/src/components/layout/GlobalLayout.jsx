import { useRef } from 'react';
import { Outlet, ScrollRestoration, useNavigation } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { LiveProvider } from '@/context/LiveProvider';
import { NotificationsProvider } from '@/context/NotificationsProvider';
import { DemoNote } from '@/components/layout/DemoNote';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { useHeadingFocus, useRouteTitle } from '@/hooks/usePageChange';

/**
 * Root layout: AuthProvider → LiveProvider → NotificationsProvider → DemoNote →
 * Navbar → main content (via Outlet) → Footer.
 *
 * AuthProvider lives here (inside the router tree) because it needs
 * useNavigate() for logout redirect. All child routes have access
 * to auth context via useAuth().
 */
function GlobalLayout() {
  const isLoadingPage = useNavigation().state === 'loading';
  const main = useRef(null);
  useRouteTitle();
  useHeadingFocus(main);

  // As a link it would add #content to the address, and an extra step for Back
  const skipToContent = (event) => {
    event.preventDefault();
    main.current.focus();
  };

  return (
    <AuthProvider>
      <LiveProvider>
        <NotificationsProvider>
          <div className="flex min-h-screen flex-col print:block print:min-h-0">
            <a
              href="#content"
              onClick={skipToContent}
              className="fixed top-2 left-2 z-[70] rounded-lg bg-foreground px-4 py-2.5 font-semibold text-background not-focus:sr-only print:hidden"
            >
              Skip to content
            </a>
            {/* The next page is being downloaded. The old one stays until then. */}
            {isLoadingPage && (
              <div className="page-loading-bar print:hidden" role="status">
                <span className="sr-only">Loading page…</span>
              </div>
            )}
            <DemoNote />
            <Navbar />
            <main ref={main} id="content" tabIndex={-1} className="flex-1 scroll-mt-16 outline-none">
              <div className="page-width py-6 print:py-0">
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
