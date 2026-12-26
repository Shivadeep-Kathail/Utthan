import { expect, test } from 'playwright/test';

// The colours in src/index.css. Text needs 4.5:1 on what is behind it, and lines
// that show where a control or a stitch is need 3:1 (WCAG AA).
const TEXT = [
  ['--foreground', '--background'],
  ['--foreground', '--card'],
  ['--foreground', '--popover'],
  ['--muted-foreground', '--background'],
  ['--muted-foreground', '--card'],
  ['--accent-foreground', '--accent'],
  ['--muted-foreground', '--muted'],
  ['--primary', '--background'],
  ['--primary', '--card'],
  ['--primary-foreground', '--primary'],
  ['--primary-foreground', '--primary-hover'],
  ...['--success', '--warning', '--destructive'].flatMap((status) => [
    [status, '--background'],
    [status, '--card'],
    [status, `${status}-tint`],
    ['--foreground', `${status}-tint`],
  ]),
  ['--destructive-foreground', '--destructive'],
  ['--destructive-foreground', '--destructive-hover'],
];
const LINES = [
  ['--input', '--background'],
  ['--input', '--card'],
  ['--ring', '--background'],
  ['--ring', '--card'],
  ['--stitch', '--background'],
  ['--stitch', '--card'],
  ['--primary', '--stitch-selected'],
];

const THEMES = [
  { theme: 'light', berry: '#93204F', hover: '#ECE7EA', control: '#82757D' },
  { theme: 'dark', berry: '#E07FA3', hover: '#3A3036', control: '#95878F' },
];

const toRgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const toCss = (hex) => `rgb(${toRgb(hex).join(', ')})`;

const getLightness = (rgb) => {
  const [red, green, blue] = rgb.map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const getContrast = (one, other) => {
  const [dark, light] = [getLightness(one), getLightness(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
};

/** The colours of these variables on the page, as [red, green, blue]. */
const readColours = async (page, names) => {
  const colours = await page.evaluate((all) => {
    const sample = document.body.appendChild(document.createElement('span'));
    const found = all.map((name) => {
      sample.style.color = `var(${name})`;
      return [name, getComputedStyle(sample).color];
    });
    sample.remove();
    return found;
  }, names);
  return Object.fromEntries(colours.map(([name, colour]) => {
    expect(colour, name).toMatch(/^rgb\(/); // solid, so the contrast is known
    return [name, colour.match(/\d+/g).map(Number)];
  }));
};

for (const { theme, berry, hover, control } of THEMES) {
  test(`the ${theme} colours can be read, and berry is only the accent`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/login');
    const colours = await readColours(page, [...new Set([
      ...TEXT.flat(), ...LINES.flat(), '--border', '--secondary',
    ])]);

    for (const [pairs, least] of [[TEXT, 4.5], [LINES, 3]]) {
      for (const [front, back] of pairs) {
        expect(
          getContrast(colours[front], colours[back]), `${front} on ${back}`,
        ).toBeGreaterThanOrEqual(least);
      }
    }

    expect(colours['--primary']).toEqual(toRgb(berry));
    expect(colours['--ring']).toEqual(toRgb(berry));
    expect(colours['--accent']).toEqual(toRgb(hover));
    expect(colours['--input']).toEqual(toRgb(control));
    expect(colours['--border']).not.toEqual(colours['--input']);
  });

  test(`controls and the focus outline are clear to see, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/give');
    const secondary = page.getByRole('banner').getByRole('link', { name: 'Sign up' });
    for (const each of [secondary, page.getByRole('textbox').first()]) {
      await expect(each).toHaveCSS('border-top-color', toCss(control));
      await expect(each).toHaveCSS('border-top-width', /^1(\.5)?px$/); // 1px on some screens
    }

    // Around a secondary and around a berry button, with a gap in between
    const main = page.getByRole('button', { name: 'Find who needs it' });
    await expect(main).toHaveCSS('background-color', toCss(berry));
    for (const each of [secondary, main]) {
      await each.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(each).toBeFocused();
      await expect(each).toHaveCSS('outline-style', 'solid');
      await expect(each).toHaveCSS('outline-width', '2px');
      await expect(each).toHaveCSS('outline-offset', '2px');
      await expect(each).toHaveCSS('outline-color', toCss(berry));
    }
  });
}
