import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useMatches, useNavigation } from 'react-router-dom';

const SITE = 'Utthan';
const HOME = 'Utthan: someone nearby needs what you have';

const toTitle = (name) => (name ? `${name} - ${SITE}` : HOME);

/**
 * The title that the page itself gives, such as the name of a campaign. It
 * replaces the one of its route.
 */
export function usePageTitle(name) {
  useEffect(() => {
    if (name) document.title = toTitle(name);
  }, [name]);
}

/** What the open page is called, see `handle` in router.jsx. */
export const useRouteName = () =>
  useMatches().findLast(({ handle }) => handle?.title)?.handle.title;

/** The title of each route. */
export function useRouteTitle() {
  const { pathname } = useLocation();
  const name = useRouteName();
  // Before the effects of the page, so that usePageTitle has the last word
  useLayoutEffect(() => { document.title = toTitle(name); }, [name, pathname]);
}

/**
 * After going to another page, the focus is on its heading, so that people who
 * don't see the page know where they are. A page that is still loading gets it
 * as soon as it has a heading, unless they already moved on by themselves, also
 * while the page was loading: into a menu for example, see useMenu.
 *
 * `main` is a ref to the element with the page. The first page of a visit
 * keeps the focus where the browser puts it.
 */
export function useHeadingFocus(main) {
  const { pathname } = useLocation();
  const lastPage = useRef(pathname);

  const { location: next } = useNavigation(); // the page that is loading
  const atStart = useRef(null); // what had the focus when that began

  useEffect(() => {
    if (lastPage.current === pathname) return undefined;
    lastPage.current = pathname;
    const before = atStart.current ?? document.activeElement;

    const focusHeading = () => {
      const heading = main.current.querySelector('h1');
      if (!heading) return false;
      const now = document.activeElement;
      if (now === before || now === document.body) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      return true;
    };
    if (focusHeading()) return undefined;

    const observer = new MutationObserver(() => {
      if (focusHeading()) observer.disconnect();
    });
    observer.observe(main.current, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [main, pathname]);

  // After the effect above, which still needs it when the page is there
  useEffect(() => {
    atStart.current = next ? document.activeElement : null;
  }, [next]);
}
