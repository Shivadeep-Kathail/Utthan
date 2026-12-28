import { expect, settle, test } from './helpers.js';

const TABS = ['Pending', 'Active', 'Flagged', 'Rejected', 'Closed', 'Deleted', 'All'];
const NUMBERS = {
  pending: 0, active: 7, flagged: 45, rejected: 128, closed: 1234, deleted: 0, all: 1414,
};
const tabOf = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) });

const tabs = (page) => page.getByRole('tablist', { name: 'Status' });
/** Where each tab is on the page, and how wide. */
const readPlaces = (page) =>
  Promise.all(TABS.map((name) => tabOf(page, name).boundingBox()));

/** Answers for the numbers on the tabs, which `read` returns. */
async function serveNumbers(page, read, isAllowed) {
  await page.route('**/api/admin/campaigns/counts', async (route) => {
    await isAllowed;
    await route.fulfill({ json: { status: 'success', data: { counts: read() } } });
  });
}

test('a tab has a number when there is something in it', async ({ openAs }) => {
  const page = await openAs('moderator');
  await page.setViewportSize({ width: 1280, height: 900 });
  let letGo;
  const isAllowed = new Promise((resolve) => { letGo = resolve; });
  await serveNumbers(page, () => NUMBERS, isAllowed);

  await page.goto('/admin/campaigns');
  await expect(tabs(page).getByRole('tab')).toHaveText(TABS);
  await page.evaluate(() => document.fonts.ready);
  const before = await readPlaces(page);
  letGo();
  await expect(tabOf(page, 'Closed')).toHaveText('Closed 999+');
  const after = await readPlaces(page);
  for (const [i, name] of TABS.entries()) {
    const isEmpty = ['Pending', 'Deleted'].includes(name);
    // Without one, it is as wide as its name, and screen readers hear "0"
    await expect(tabOf(page, name).locator('.sr-only')).toHaveCount(isEmpty ? 1 : 0);
    if (isEmpty) {
      await expect(tabOf(page, name)).toHaveAccessibleName(`${name} 0`);
      expect(after[i].width, name).toBe(before[i].width);
    } else {
      expect(after[i].width, name).toBeGreaterThan(before[i].width + 8);
    }
  }
  expect(after[0].x).toBe(before[0].x);
});

test('choosing another tab moves nothing, and long numbers fit', async ({ openAs }) => {
  const page = await openAs('moderator');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let counts = NUMBERS;
  await serveNumbers(page, () => counts);
  for (const width of [1440, 960]) {
    counts = NUMBERS;
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin/campaigns');
    await expect(tabs(page).getByRole('tab')).toHaveText(
      ['Pending 0', 'Active 7', 'Flagged 45', 'Rejected 128', 'Closed 999+', 'Deleted 0', 'All 999+']);
    await page.evaluate(() => document.fonts.ready);
    const before = await readPlaces(page);
    for (const name of [...TABS].reverse()) {
      await tabOf(page, name).click();
      await expect(tabOf(page, name)).toHaveCSS('font-weight', '600');
      await settle(page);
      expect(await readPlaces(page), `${name}, ${width}px`).toEqual(before);
    }

    // It begins where the title does, on one line, and is only as wide as its tabs
    const [box, title] = [await tabs(page).boundingBox(), await page.getByRole('heading', { level: 1 }).boundingBox()];
    expect(box.x).toBe(title.x);
    expect(new Set(before.map(({ y }) => y)).size).toBe(1);
    expect(box.width).toBeCloseTo(before.reduce((sum, one) => sum + one.width, 0), 0);

    // The largest numbers there can be
    counts = Object.fromEntries(Object.keys(NUMBERS).map((name) => [name, 1000]));
    await page.reload();
    await expect(tabs(page).getByRole('tab')).toHaveText(TABS.map((name) => `${name} 999+`));
    const { x, width: wide } = await tabs(page).boundingBox();
    expect(x + wide, `${width}px`).toBeLessThanOrEqual(width - x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('long numbers fit in the drawer on a phone', async ({ openAs }) => {
  const page = await openAs('moderator');
  await serveNumbers(page, () => Object.fromEntries(Object.keys(NUMBERS).map((name) => [name, 1000])));
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/admin/campaigns');
    const opener = page.getByRole('button', { name: /^Status: / });
    await expect(opener).toHaveText('Status: Pending 999+');
    await opener.click();
    const options = page.getByRole('dialog', { name: 'Status' }).getByRole('group').getByRole('button');
    await expect(options).toHaveText(TABS.map((name) => `${name} 999+`));
    for (const one of await options.all()) {
      expect(await one.evaluate((button) => button.scrollWidth - button.clientWidth), `${width}px`).toBe(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('the tabs work without their numbers', async ({ openAs }) => {
  const page = await openAs('moderator');
  await page.route('**/api/admin/campaigns/counts', (route) => route.abort());
  await page.goto('/admin/campaigns');
  await tabOf(page, 'Active').click();
  await expect(page.getByRole('button', { name: 'Review Books for the village' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText(TABS);
});

test('the links between the admin pages are at the same place on both', async ({ openAs }) => {
  const page = await openAs('admin');
  const asked = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  const links = page.getByRole('navigation', { name: 'Admin pages' });

  // At 480px only the shorter of the two titles leaves room for them
  for (const width of [1440, 960, 768, 640, 480, 360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const places = [];
    for (const [address, title] of [['campaigns', 'Review campaigns'], ['users', 'Manage users']]) {
      asked.length = 0;
      await page.goto(`/admin/${address}`);
      const heading = page.getByRole('heading', { level: 1, name: title });
      await expect(heading).toBeVisible();
      // Below 960px the tabs are in a drawer
      const statuses = width >= 960 ? tabs(page) : page.getByRole('button', { name: /^Status: / });
      await expect(address === 'users' ? page.getByRole('main').getByRole('table') : statuses).toBeVisible();
      await settle(page);
      const [place, { y, height }] = [await links.boundingBox(), await heading.boundingBox()];
      places.push(place);
      const isLevel = Math.abs(place.y + place.height / 2 - (y + height / 2)) <= 1;
      expect(isLevel, `${title}, ${width}px`).toBe(width >= 640);
      // Neither has numbers about the whole site any more
      expect(asked).not.toContain('/api/admin/stats');
      await expect(page.getByText(/this week|this month/)).toHaveCount(0);
    }
    expect(places[0], `${width}px`).toEqual(places[1]);
  }
});
