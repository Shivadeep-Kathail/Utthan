import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { MenuButton } from '@/components/layout/MenuItem';
import { Button } from '@/components/ui/button';
import { isDarkTheme, setDarkTheme, watchTheme } from '@/utils/theme';

/** Switches between light and dark: an icon, or a row with text in a menu. */
function ThemeButton({ isInMenu }) {
  const isDark = useSyncExternalStore(watchTheme, isDarkTheme);
  const Icon = isDark ? Sun : Moon;
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const switchTheme = () => setDarkTheme(!isDark);

  if (isInMenu) return <MenuButton icon={Icon} onClick={switchTheme}>{label}</MenuButton>;
  return (
    <Button variant="ghost" size="icon" aria-label={label} onClick={switchTheme}>
      <Icon aria-hidden="true" />
    </Button>
  );
}

export { ThemeButton };
