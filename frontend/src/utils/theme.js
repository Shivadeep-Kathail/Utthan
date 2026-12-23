const STORAGE_KEY = 'utthan-theme';
const root = document.documentElement;

export const isDarkTheme = () => root.classList.contains('dark');

/** Switch the theme and remember the choice for the next visit. */
export function setDarkTheme(isDark) {
  root.classList.toggle('dark', isDark);
  localStorage.setItem(STORAGE_KEY, isDark ? 'dark' : 'light');
}

/**
 * Use the saved theme, or the one of the device. main.jsx calls this before
 * anything is shown, so a dark page never starts white.
 */
export function applySavedTheme() {
  const saved = localStorage.getItem(STORAGE_KEY);
  const isDark = saved
    ? saved === 'dark'
    : window.matchMedia('(prefers-color-scheme: dark)').matches;
  root.classList.toggle('dark', isDark);
}
