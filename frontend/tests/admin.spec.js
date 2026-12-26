import { expect, test } from './helpers.js';

const TABS = ['Pending', 'Active', 'Flagged', 'Rejected', 'Closed', 'Deleted', 'All'];
const STATS = { awaitingReview: 0, flagged: 45, newThisWeek: 7, raisedThisMonth: 250000 };
const NUMBERS = {
  pending: 0, active: 7, flagged: 45, rejected: 128, closed: 1234, deleted: 0, all: 1414,
};
const tabOf = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) });

/** Where each tab is on the page, and how wide. */
const readPlaces = (page) =>
  Promise.all(TABS.map((name) => tabOf(page, name).boundingBox()));

for (const width of [1280, 360]) {
  test(`numbers that arrive late don't move the tabs, ${width}px`, async ({ openAs }) => {
    const page = await openAs('moderator');
    await page.setViewportSize({ width, height: 900 });
    let letGo;
    const isAllowed = new Promise((resolve) => { letGo = resolve; });
    let counts = NUMBERS;
    await page.route('**/api/admin/campaigns/counts', async (route) => {
      await isAllowed;
      await route.fulfill({ json: { status: 'success', data: { counts } } });
    });
    await page.route('**/api/admin/stats', async (route) => {
      await isAllowed;
      await route.fulfill({ json: { status: 'success', data: { stats: STATS } } });
    });

    await page.goto('/admin/campaigns');
    await expect(tabOf(page, 'Pending')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const before = await readPlaces(page);

    letGo();
    await expect(tabOf(page, 'Rejected')).toContainText('128');
    await expect(page.getByRole('region', { name: 'Overview' })).toContainText('45');
    expect(await readPlaces(page)).toEqual(before);

    // The largest number is still inside its tab
    await expect(tabOf(page, 'All')).toContainText('999+');
    for (const name of TABS) {
      expect(await tabOf(page, name).evaluate((tab) => tab.scrollWidth - tab.clientWidth)).toBe(0);
    }

    // Also not when they change, which happens after every decision
    counts = { ...NUMBERS, pending: 12, active: 104, flagged: 0, all: 9 };
    await tabOf(page, 'Pending').press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(tabOf(page, 'Active')).toHaveAttribute('aria-selected', 'true');
    await expect(tabOf(page, 'Active')).toContainText('104');
    expect(await readPlaces(page)).toEqual(before);
  });
}

test('the tabs work without their numbers', async ({ openAs }) => {
  const page = await openAs('moderator');
  await page.route('**/api/admin/campaigns/counts', (route) => route.abort());
  await page.goto('/admin/campaigns');
  await tabOf(page, 'Active').click();
  await expect(page.getByRole('button', { name: 'Review Books for the village' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText(TABS);
});
