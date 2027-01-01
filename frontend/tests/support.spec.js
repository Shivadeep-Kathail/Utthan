import { expect, findStray, test } from './helpers.js';

// "Need help?" with our email address, in the footer of every page.

// The one from playwright.config.js, which is part of the built website
const ADDRESS = 'support@utthan.example';
const HREF = `mailto:${ADDRESS}?subject=Help%20with%20Utthan`;

const footerOf = (page) => page.getByRole('contentinfo');
const linkOf = (page) => footerOf(page).getByRole('link', { name: ADDRESS, exact: true });

/** The built website as it would be with another address. Returns how often it was in it. */
async function buildWith(page, address) {
  let count = 0;
  await page.route('**/assets/*.js', async (route) => {
    const response = await route.fetch();
    const parts = (await response.text()).split(ADDRESS);
    count += parts.length - 1;
    await route.fulfill({ response, body: parts.join(address) });
  });
  return () => count;
}

test('every page has the address for help once, in the footer', async ({ openAs }) => {
  const [guest, user] = [await openAs(), await openAs('user')];
  for (const [page, url] of [
    [guest, '/'], [guest, '/campaigns'], [guest, '/login'], [guest, '/nowhere'],
    [user, '/dashboard'], [user, '/profile'],
  ]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(footerOf(page).getByText('Need help?'), url).toBeVisible();
    await expect(linkOf(page), url).toHaveAttribute('href', HREF);
    await expect(page.getByText('Need help?'), url).toHaveCount(1);
  }
});

test('the email app gets the address and the subject', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.enable');
  // What the browser opens after a real click, not only what the page says. No
  // email app starts in these tests.
  const opened = new Promise((resolve) => {
    browser.once('Page.frameRequestedNavigation', ({ url }) => resolve(url));
  });
  await linkOf(page).click();
  // Written out: some email apps show a + instead of a space
  expect(await opened).toBe('mailto:support@utthan.example?subject=Help%20with%20Utthan');
});

test('the footer is as high as without the link, on a computer', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  const { height } = await footerOf(page).boundingBox();
  await linkOf(page).evaluate((link) => link.parentElement.remove());
  expect((await footerOf(page).boundingBox()).height).toBe(height);
});

for (const [what, address] of [['no address', ''], ['only spaces', '  '], ['something else', 'soon']]) {
  test(`with ${what} there is no link for help`, async ({ openAs }) => {
    const page = await openAs();
    const countReplaced = await buildWith(page, address);
    for (const url of ['/', '/campaigns', '/privacy']) {
      await page.goto(url);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(footerOf(page).getByText(/^©/)).toBeVisible();
      await expect(page.getByText('Need help?'), url).toHaveCount(0);
      await expect(page.locator('a[href^="mailto:"]'), url).toHaveCount(0);
    }
    // The privacy page then doesn't ask anybody to write to us either
    await expect(page.getByRole('heading', { name: 'Deleting your account' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Questions' })).toHaveCount(0);
    await expect(page.getByText(/write to us/i)).toHaveCount(0);
    expect(countReplaced()).toBeGreaterThan(0); // otherwise this test proves nothing
    // The other pages are still being loaded in the background
    await page.unrouteAll({ behavior: 'wait' });
  });
}

for (const colorScheme of ['light', 'dark']) {
  test(`the address fits everywhere and works with the keyboard, ${colorScheme}`, async ({ openAs }) => {
    const page = await openAs('user');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const browser = await page.context().newCDPSession(page);
    await browser.send('Page.enable');
    for (const textSize of [16, 32]) {
      await browser.send('Page.setFontSizes', { fontSizes: { standard: textSize, fixed: 13 } });
      for (const width of [320, 360, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/profile');
        const at = `${width}px, text ${textSize}px`;
        const link = linkOf(page);
        await link.scrollIntoViewIfNeeded();
        const box = await link.boundingBox();
        expect(box.height, at).toBeGreaterThanOrEqual(44);
        expect(box.x, at).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, at).toBeLessThanOrEqual(width);
        expect(await link.evaluate((one) => one.scrollWidth <= one.clientWidth), at).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), at).toBe(width);
        // The lines of the footer don't run into each other
        const boxes = await Promise.all(
          (await footerOf(page).getByRole('paragraph').all()).map((line) => line.boundingBox()),
        );
        expect(boxes).toHaveLength(3);
        const touching = boxes.flatMap((one, i) => boxes.slice(i + 1).filter((other) =>
          one.x < other.x + other.width && other.x < one.x + one.width
          && one.y < other.y + other.height && other.y < one.y + one.height));
        expect(touching, at).toEqual([]);
        expect((await findStray(page)).berry, at).toEqual([]);
      }
    }

    // Back into the page and to the link again, with the keyboard
    await linkOf(page).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(linkOf(page)).not.toBeFocused();
    await page.keyboard.press('Tab');
    await expect(linkOf(page)).toBeFocused();
    await expect(linkOf(page)).toHaveCSS('outline-style', 'solid');
  });
}
