const STORAGE_KEY = 'utthan-theme';
const root = document.documentElement;

export const isDarkTheme = () => root.classList.contains('dark');

/** Run the callback whenever the theme is switched. Returns how to stop. */
export function watchTheme(callback) {
  const observer = new MutationObserver(callback);
  observer.observe(root, { attributeFilter: ['class'] });
  return () => observer.disconnect();
}

/** Switch the theme and remember the choice for the next visit. */
export function setDarkTheme(isDark) {
  root.classList.toggle('dark', isDark);
  try {
    localStorage.setItem(STORAGE_KEY, isDark ? 'dark' : 'light');
  } catch {
    // The browser blocks stored data, so the choice lasts until a reload
  }
}

const readSavedTheme = () => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

/**
 * Use the saved theme, or the one of the device. main.jsx calls this before
 * anything is shown, so a dark page never starts white.
 */
export function applySavedTheme() {
  const saved = readSavedTheme();
  const isDark = saved
    ? saved === 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches;
  root.classList.toggle('dark', isDark);
}
