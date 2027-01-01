import { randomUUID } from 'node:crypto';
import {
  accountButton, chooseInAccount, expect, OLDEST_FIRST, openApproved, PASSWORD, test,
} from './helpers.js';

// The parts that every page has: the header, the title and where the focus is.

const PHONE = { width: 360, height: 740 };
const heading = (page) => page.getByRole('heading', { level: 1 });
const inHeader = (page, name) => page.getByRole('banner').getByRole('link', { name, exact: true });

/** How clear the line below the header is, from 0 to 1. */
const readLine = (page) => () =>
  page.getByRole('banner').evaluate((header) => Number(getComputedStyle(header, '::after').opacity));

/** Let the answer about a campaign wait. Returns the function that lets it go. */
async function holdCampaign(page, { slug }) {
  let letGo;
  const isAllowed = new Promise((resolve) => { letGo = resolve; });
  await page.route(`**/api/campaign/${slug}`, async (route) => {
    await isAllowed;
    await route.continue();
  });
  return letGo;
}

for (const viewport of [{ width: 1280, height: 600 }, PHONE]) {
  test(`the header gets a line once the page is scrolled, ${viewport.width}px`, async ({ openAs }) => {
    const page = await openAs();
    await page.setViewportSize(viewport);
    await page.goto(OLDEST_FIRST);
    await expect(page.getByRole('article').first()).toBeVisible();
    // Only the note of a demo is above it, until the page is scrolled
    const before = await page.getByRole('banner').boundingBox();
    const note = await page.getByRole('region', { name: 'About this website' }).boundingBox();
    expect([note.y, before.y]).toEqual([0, note.height]);
    await expect.poll(readLine(page)).toBe(0);

    await page.evaluate(() => window.scrollTo(0, 200));
    await expect.poll(readLine(page)).toBe(1);
    expect(await page.getByRole('banner').boundingBox()).toEqual({ ...before, y: 0 });

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(readLine(page)).toBe(0);
    expect(await page.getByRole('banner').boundingBox()).toEqual(before);
  });
}

test('with larger text in the browser settings, the menu moves into the drawer', async ({ openAs }) => {
  const page = await openAs();
  const isInOneLine = () =>
    page.getByRole('banner').evaluate((header) => header.scrollWidth <= window.innerWidth
      && [...header.querySelectorAll('a')].every((link) => link.scrollHeight <= header.clientHeight));

  await page.goto('/campaigns');
  await expect(inHeader(page, 'What can you give?')).toBeVisible();
  expect(await isInOneLine()).toBe(true);

  // Twice as large. This isn't the zoom, which makes the whole page larger
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.enable');
  await browser.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
  await expect(inHeader(page, 'What can you give?')).toBeHidden();
  await expect(page.getByRole('button', { name: /^Filters/ })).toBeVisible();
  await expect(page.getByRole('article').first()).toBeVisible();
  expect(await isInOneLine()).toBe(true);
  const isTooWide = await page.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(isTooWide).toBe(false);
});

test('every page has its own title', async ({ openAs }) => {
  const [guest, admin] = [await openAs(), await openAs('admin')];
  const pages = [
    [guest, '/', 'Utthan: someone nearby needs what you have'],
    [guest, '/campaigns', 'Campaigns - Utthan'],
    [guest, '/give', 'What can you give? - Utthan'],
    [guest, '/privacy', 'Privacy - Utthan'],
    [guest, '/login', 'Log in - Utthan'],
    [guest, '/signup', 'Sign up - Utthan'],
    [guest, '/forgot-password', 'Reset your password - Utthan'],
    [guest, '/nowhere', 'Page not found - Utthan'],
    [admin, '/dashboard', 'Dashboard - Utthan'],
    [admin, '/profile', 'Profile - Utthan'],
    [admin, '/create-campaign', 'Start a campaign - Utthan'],
    [admin, '/admin/campaigns', 'Review campaigns - Utthan'],
    [admin, '/admin/users', 'Manage users - Utthan'],
  ];
  for (const [page, address, title] of pages) {
    await page.goto(address);
    await expect(page).toHaveTitle(title);
  }

  // A campaign's is its own, and it goes when somebody goes on
  await guest.goto(OLDEST_FIRST);
  await guest.getByRole('link', { name: 'Books for the village' }).click();
  await expect(guest).toHaveTitle('Books for the village - Utthan');
  await inHeader(guest, 'What can you give?').click();
  await expect(guest).toHaveTitle('What can you give? - Utthan');
});

test('another page starts at its heading', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Slow one', 'Benches for the station');
  const page = await openAs();

  // The first page of a visit leaves the focus alone
  await page.goto('/campaigns');
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(heading(page)).not.toBeFocused();
  await inHeader(page, 'What can you give?').click();
  await expect(heading(page)).toHaveText('What can you give?');
  await expect(heading(page)).toBeFocused();

  // Filters are the same page, so somebody who chooses them stays there
  await inHeader(page, 'Campaigns').click();
  await expect(heading(page)).toBeFocused();
  const type = page.getByRole('button', { name: 'Fundraising', exact: true });
  await type.click();
  await expect(page).toHaveURL(/type=fundraising/);
  await expect(type).toBeFocused();

  // A page that is still loading gets it as soon as it has a heading
  const goBackSlowly = async () => {
    await page.goto(`/campaigns/${campaign.slug}`);
    await expect(heading(page)).toHaveText(campaign.title);
    await inHeader(page, 'Campaigns').click();
    await expect(heading(page)).toHaveText('Campaigns');
    const letGo = await holdCampaign(page, campaign);
    await page.goBack();
    await expect(page).toHaveTitle('Campaign - Utthan');
    await expect(heading(page)).toHaveCount(0);
    return letGo;
  };
  (await goBackSlowly())();
  await expect(heading(page)).toHaveText(campaign.title);
  await expect(heading(page)).toBeFocused();
  await page.unrouteAll();

  // But not when somebody has gone on by themselves
  const letGo = await goBackSlowly();
  await inHeader(page, 'Start a campaign').focus();
  letGo();
  await expect(heading(page)).toHaveText(campaign.title);
  await expect(inHeader(page, 'Start a campaign')).toBeFocused();
});

test('the first thing on a page leads past the header', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  await expect(page.getByRole('article').first()).toBeVisible();

  const skip = page.getByRole('link', { name: 'Skip to content' });
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport({ ratio: 1 });
  const { height } = await skip.boundingBox();
  expect(height).toBeGreaterThanOrEqual(24);

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/campaigns');
  await page.keyboard.press('Tab');
  const isInMain = await page.evaluate(() =>
    document.querySelector('main').contains(document.activeElement));
  expect(isInMain).toBe(true);
});

test('the menu on a phone closes in every way, and gives the focus back', async ({ openAs }) => {
  const page = await openAs();
  await page.setViewportSize(PHONE);
  await page.goto('/campaigns');
  const trigger = page.getByRole('button', { name: 'Open menu' });
  const menu = page.getByRole('dialog', { name: 'Menu' });

  for (const close of [
    () => page.keyboard.press('Escape'),
    () => menu.getByRole('button', { name: 'Close' }).click(),
  ]) {
    await trigger.click();
    await expect(menu).toBeVisible();
    await close();
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  }

  // Going somewhere closes it too, and the focus goes there
  await trigger.click();
  await menu.getByRole('link', { name: 'What can you give?' }).click();
  await expect(menu).toBeHidden();
  await expect(heading(page)).toHaveText('What can you give?');
  await expect(heading(page)).toBeFocused();
  await trigger.click();
  await page.goBack();
  await expect(menu).toBeHidden();
  await expect(heading(page)).toHaveText('Campaigns');
  await expect(heading(page)).toBeFocused();
});

test('the account menu works with the keyboard', async ({ openAs }) => {
  const page = await openAs('user');
  await page.goto('/campaigns');
  const trigger = accountButton(page);
  const menu = page.getByRole('dialog', { name: 'Account' });

  await trigger.press('Enter');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('link')).toHaveText(['Dashboard', 'Profile']);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await chooseInAccount(page, 'Profile');
  await expect(page).toHaveURL('/profile');
  await expect(menu).toBeHidden();
  await expect(heading(page)).toBeFocused();
});

for (const viewport of [{ width: 1280, height: 800 }, PHONE]) {
  test(`a menu opened while the next page loads stays open, ${viewport.width}px`, async ({ openAs }) => {
    const page = await openAs();
    await page.setViewportSize(viewport);
    let letGo;
    const isAllowed = new Promise((resolve) => { letGo = resolve; });
    await page.route(/assets\/DashboardPage/, async (route) => {
      await isAllowed;
      await route.continue();
    });

    await page.goto('/signup');
    await page.getByLabel('Name').fill('Newcomer');
    await page.getByLabel('Email').fill(`${randomUUID()}@example.com`);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
    await page.getByRole('main').getByRole('button', { name: /sign up|create account/i }).click();

    // They are logged in before the dashboard is there
    const isPhone = viewport === PHONE;
    const button = isPhone ? page.getByRole('button', { name: 'Open menu' }) : accountButton(page);
    const menu = page.getByRole('dialog', { name: isPhone ? 'Menu' : 'Account' });
    if (isPhone) await expect(page.getByRole('link', { name: 'Notifications' })).toBeVisible();
    await button.click();
    await expect(menu.getByRole('button', { name: 'Log out' })).toBeVisible();
    await expect(page).toHaveURL('/signup');
    letGo();
    await expect(page).toHaveURL('/dashboard');
    await expect(page.locator('main').getByText("You're all caught up.")).toBeVisible();
    await expect(menu).toBeVisible();
    expect(await menu.evaluate((element) => element.contains(document.activeElement))).toBe(true);

    // Closing it gives the focus back, and choosing a page still closes it
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await menu.getByRole('link', { name: 'Profile' }).click();
    await expect(page).toHaveURL('/profile');
    await expect(menu).toBeHidden();
    await expect(heading(page)).toBeFocused();
  });
}
