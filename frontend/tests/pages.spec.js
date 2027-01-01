import {
  accountButton, API, chooseInMenu, createCampaign, donate, expect, itemRow, moderate,
  openCreator, openNewcomer, quantityOf, test, typeButton,
} from './helpers.js';

const scrollY = (page) => page.evaluate(() => Math.round(window.scrollY));

// ── Long words ─────────────────────────────────────────────────

const LONG = 'Wohltaetigkeitsverein'.repeat(12);
const LONG_NAME = LONG.slice(0, 100);
const LINK = `https://example.com/${'a-very-long-path/'.repeat(10)}`;
const WIDTHS = [375, 768, 1280];

/** Nothing sticks out: not of the page, and not of the dialog that is open. */
async function expectFits(page) {
  const dialog = page.getByRole('dialog');
  if (await dialog.count()) {
    // Also nothing in it can be scrolled sideways
    await expect
      .poll(() => dialog.evaluate((box) => {
        const boxes = [...box.querySelectorAll('*')].filter((element) =>
          ['auto', 'scroll'].includes(getComputedStyle(element).overflowX));
        return [box, ...boxes].map((each) => each.scrollWidth - each.clientWidth)
          .filter((tooWide) => tooWide > 0);
      }))
      .toEqual([]);
  }
  await expect
    .poll(() => page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth - clientWidth;
    }))
    .toBe(0);
}

const openWithLongWords = (openAs, letter) =>
  openCreator(openAs, LONG_NAME, `${letter}${LONG}`.slice(0, 100), 'goods-donation', {
    description: `${LONG} ${LINK}`,
    items: [{ name: LONG_NAME, needed: 10 }, { name: 'Rice', needed: 10 }],
    location: {
      type: 'Point', coordinates: [77.2, 28.6], address: LINK, description: LONG,
    },
  });

test('a long word or link stays inside the campaign page', async ({ openAs }) => {
  const { page: creator, campaign } = await openWithLongWords(openAs, 'P');
  await moderate(await openAs('moderator'), campaign, 'approve');
  const donor = await openNewcomer(openAs, 'Short name');
  const pledged = await donor.request.post(
    `${API}/goods-donations/campaigns/${campaign.slug}`,
    {
      data: {
        items: [{ item: LONG_NAME, quantity: 2 }],
        address: LINK,
        preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
      },
    },
  );
  expect(pledged.status()).toBe(201);

  for (const page of [creator, donor]) {
    await page.goto(`/campaigns/${campaign.slug}`);
    await expect(page.getByText(`2 × ${LONG_NAME}`)).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await expectFits(page);
    }
  }

  // A long name keeps room for the buttons next to it, and short words stay in
  // one piece
  await donor.setViewportSize({ width: 375, height: 800 });
  const { width } = await itemRow(donor, LONG_NAME).getByRole('heading').boundingBox();
  expect(width).toBeLessThan(200);
  const more = donor.getByRole('button', { name: `Increase ${LONG_NAME}` });
  await more.scrollIntoViewIfNeeded();
  await expect(more).toBeInViewport({ ratio: 1 });
  const lines = await itemRow(donor, 'Rice').getByRole('heading').evaluate((cell) => {
    const text = document.createRange();
    text.selectNodeContents(cell);
    return text.getClientRects().length;
  });
  expect(lines).toBe(1);
});

test('your own long name fits on every page', async ({ openAs }) => {
  const page = await openNewcomer(openAs, LONG_NAME);
  // Moderators have one more link next to their name
  const me = await (await page.request.get(`${API}/users/me`)).json();
  const promoted = await (await openAs('admin')).request.patch(
    `${API}/admin/users/${me.data.user._id}/role`, { data: { role: 'moderator' } },
  );
  expect(promoted.status()).toBe(200);

  for (const url of ['/', '/dashboard', '/profile']) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(accountButton(page)).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await expectFits(page);
    }
  }
  await accountButton(page).click();
  await expect(page.getByRole('link', { name: 'Admin' })).toBeVisible();
  await expectFits(page);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Admin' })).toBeHidden();
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('dialog').getByText(LONG_NAME)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin' })).toBeVisible();
  await expectFits(page);
});

test('a long word stays inside the dialogs', async ({ openAs }) => {
  const { page: creator, campaign } = await openWithLongWords(openAs, 'D');
  const moderator = await openAs('moderator');
  const donor = await openNewcomer(openAs, LONG_NAME);

  /** Open a dialog with this button or function, at every width, and close it again. */
  const check = async (page, url, button, act = async () => {}) => {
    await page.goto(url);
    if (typeof button === 'function') await button();
    else await page.getByRole('button', { name: button }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await act(page.getByRole('dialog'));
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await expectFits(page);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  };

  // Beside the list on a computer, and in a panel below 960px
  await moderator.goto('/admin/campaigns');
  await moderator.getByRole('button', { name: `Review ${campaign.title}` }).click();
  await expect(moderator.getByText(`0 of 10 ${LONG_NAME} received`)).toBeVisible();
  for (const width of WIDTHS) {
    await moderator.setViewportSize({ width, height: 800 });
    await expect(moderator.getByRole('dialog')).toHaveCount(width < 960 ? 1 : 0);
    await expect(moderator.getByText(`0 of 10 ${LONG_NAME} received`)).toBeVisible();
    await expectFits(moderator);
  }
  await moderate(moderator, campaign, 'approve');

  const campaignPage = `/campaigns/${campaign.slug}`;
  // Pledging is on the page itself
  await donor.goto(campaignPage);
  await quantityOf(donor, LONG_NAME).fill('500'); // too many
  await expect(donor.getByRole('alert')).toContainText(LONG_NAME);
  for (const width of WIDTHS) {
    await donor.setViewportSize({ width, height: 800 });
    await expectFits(donor);
  }
  await quantityOf(donor, LONG_NAME).fill('2');
  await donor.getByRole('button', { name: 'Pledge goods' }).click();
  await donor.getByLabel(/address/i).fill(LINK);
  for (const width of WIDTHS) {
    await donor.setViewportSize({ width, height: 800 });
    await expectFits(donor);
  }
  await donor.request.post(`${API}/goods-donations/campaigns/${campaign.slug}`, {
    data: {
      items: [{ item: LONG_NAME, quantity: 2 }],
      address: LINK,
      preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
    },
  });
  await check(donor, '/dashboard?tab=donations', 'Cancel pledge');
  await check(creator, campaignPage, 'Mark collected');
  await check(creator, campaignPage, 'Release');
  await check(creator, '/dashboard?tab=campaigns', `Manage ${campaign.title}`);
  await check(creator, '/dashboard?tab=campaigns', () =>
    chooseInMenu(creator, campaign.title, 'Delete campaign'));
});

// ── The list of campaigns ──────────────────────────────────────

const CATEGORY = '/campaigns?category=women-empowerment';

/** Ask the server for two rows on a page, instead of 12 or 25. */
const showTwoPerPage = (page, path) =>
  page.route(({ pathname }) => pathname === path, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('limit', '2');
    return route.continue({ url: url.href });
  });

/** Four campaigns in a category no other test uses, two on each page. */
async function openShortPages(openAs) {
  const creator = await openNewcomer(openAs, 'Page turner');
  const moderator = await openAs('moderator');
  for (const number of ['one', 'two', 'three', 'four']) {
    const campaign = await createCampaign(creator, `Workshop ${number}`, 'participation', {
      category: 'women-empowerment',
    });
    await moderate(moderator, campaign, 'approve');
  }

  const page = await openAs();
  await page.setViewportSize({ width: 375, height: 600 });
  await showTwoPerPage(page, '/api/campaign');
  return page;
}

test('turning the pages of the campaign list', async ({ openAs }) => {
  const page = await openShortPages(openAs);
  const cards = page.getByRole('article');

  // A page number that doesn't exist
  await page.goto(`${CATEGORY}&page=99`);
  await expect(page.getByText(/^Page 2 of 2/)).toBeVisible();
  await expect(page).toHaveURL(/page=2$/);
  for (const number of ['1.5', '0', '-3', 'two']) {
    await page.goto(`${CATEGORY}&page=${number}`);
    await expect(cards).toHaveCount(2);
    await expect(page.getByText(/^Page 1 of 2/)).toBeVisible();
  }

  // The buttons are below the list. The next page starts at the top
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText(/^Page 2 of 2/)).toBeAttached();
  await expect(cards).toHaveCount(2);
  expect(await scrollY(page)).toBe(0);
});

test('an unknown filter in the address is left out', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns?type=nonsense&category=nonsense&sort=nonsense');
  await expect(typeButton(page)).toHaveCount(5);
  await expect(page.getByRole('button', { pressed: true })).toHaveText('All');
  await expect(page.getByLabel('Filter by category')).toContainText('All categories');
  await expect(page.getByLabel('Sort campaigns')).toContainText('Newest first');
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeHidden();
});

test('a new page starts at the top, and Back returns to the same place', async ({ openAs }) => {
  const page = await openAs();
  await page.setViewportSize({ width: 375, height: 600 });
  await page.goto('/');
  const link = page.getByRole('link', { name: 'Explore fundraisers' });
  // The campaign and the totals above are there now, or hidden
  await expect(page.locator('main [aria-busy=true]')).toHaveCount(0);
  await link.scrollIntoViewIfNeeded();
  const before = await scrollY(page);
  expect(before).toBeGreaterThan(300);
  await link.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Campaigns');
  expect(await scrollY(page)).toBe(0);

  await page.goBack();
  await expect(link).toBeVisible();
  await expect.poll(() => scrollY(page)).toBe(before);

  // Choosing something on the same page doesn't move it
  await page.goto('/campaigns');
  await expect(page.getByRole('article').first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 80));
  await page.getByRole('button', { name: 'Filters' }).click();
  await typeButton(page, 'Fundraising').click();
  await expect(page).toHaveURL(/type=fundraising/);
  await page.getByRole('button', { name: /^Show \d+ campaigns?$/ }).click();
  // The number of campaigns moves the button when it arrives. Playwright scrolls
  // the page by itself when it presses a button that is still moving
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('main [aria-busy=true]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL('/campaigns');
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeHidden();
  await expect(page.getByRole('article').first()).toBeVisible();
  expect(await scrollY(page)).toBe(80);

  const reader = await openNewcomer(openAs, 'Reader');
  await reader.setViewportSize({ width: 375, height: 400 });
  await reader.goto('/dashboard');
  // While it is loading, the page is longer and can be scrolled further
  await expect(reader.getByText("You're all caught up.")).toBeVisible();
  const section = reader.getByRole('combobox', { name: 'Section' });
  await section.evaluate((element) => window.scrollBy({
    top: element.getBoundingClientRect().top - 100,
  }));
  const place = await scrollY(reader);
  expect(place).toBeGreaterThan(0);
  // With the keyboard. A click by Playwright may scroll the page by itself, when
  // the menu is still opening
  await section.press('Enter');
  await expect(reader.getByRole('option', { name: 'Overview' })).toBeFocused();
  await reader.keyboard.press('ArrowDown');
  await reader.keyboard.press('ArrowDown');
  await expect(reader.getByRole('option', { name: 'My donations' })).toBeFocused();
  await reader.keyboard.press('Enter');
  await expect(reader).toHaveURL(/tab=donations/);
  await expect(reader.getByRole('region', { name: 'My donations' })).toBeVisible();
  expect(await scrollY(reader)).toBe(place);
});

test('the home page only shows open campaigns', async ({ openAs }) => {
  const { campaign } = await openCreator(openAs, 'Finisher', 'Already finished drive');
  const moderator = await openAs('moderator');
  await moderate(moderator, campaign, 'approve');
  await moderate(moderator, campaign, 'close');

  const page = await openAs();
  await page.goto('/');
  const newest = page.getByRole('region', { name: 'Newest campaigns' });
  await expect(newest.getByRole('article').first()).toBeVisible();
  await expect(page.getByText('Already finished drive')).toHaveCount(0);
});

test('a campaign is only complete when it has everything', async ({ openAs }) => {
  const { page, campaign } = await openCreator(
    openAs, 'Almost there', 'Nearly the whole roof', 'fundraising', { category: 'child-welfare' },
  );
  const goods = await createCampaign(page, 'Nearly all the tiles', 'goods-donation', {
    category: 'child-welfare', items: [{ name: 'Tiles', needed: 1000 }],
  });
  const moderator = await openAs('moderator');
  for (const each of [campaign, goods]) await moderate(moderator, each, 'approve');

  const donor = await openNewcomer(openAs, 'Generous');
  await donate(donor, campaign, 996);
  const pledged = await donor.request.post(`${API}/goods-donations/campaigns/${goods.slug}`, {
    data: {
      items: [{ item: 'Tiles', quantity: 996 }],
      address: 'Delhi',
      preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
    },
  });
  const { donation } = (await pledged.json()).data;
  await page.request.patch(`${API}/goods-donations/${donation._id}/collect`);

  await donor.goto('/campaigns?category=child-welfare');
  await expect(donor.getByText('996 of 1000 Tiles received')).toBeVisible();
  await expect(donor.getByRole('progressbar')).toHaveCount(2);
  for (const bar of await donor.getByRole('progressbar').all()) {
    await expect(bar).toHaveAttribute('aria-valuenow', '99');
  }
  await donor.goto(`/campaigns/${goods.slug}`);
  await expect(donor.getByText('996 of 1000 items received, 99%')).toBeVisible();
  await donor.goto(`/campaigns/${campaign.slug}`);
  await expect(donor.getByText('₹996 raised of ₹1,000, 99%')).toBeVisible();
  await expect(donor.getByText('Complete')).toHaveCount(0);
  await expect(donor.getByRole('progressbar').first()).toHaveAttribute('aria-valuenow', '99');

  await donate(donor, campaign, 4);
  await donor.reload();
  await expect(donor.getByText('Complete')).toBeVisible();
  await expect(donor.getByRole('progressbar').first()).toHaveAttribute('aria-valuenow', '100');
});

// ── The list of users ──────────────────────────────────────────

test('the next page of the user list starts at the top', async ({ openAs }) => {
  const page = await openAs('admin');
  await showTwoPerPage(page, '/api/admin/users');
  await page.setViewportSize({ width: 375, height: 400 });
  await page.goto('/admin/users');
  await expect(page.getByText(/^Page 1 of/)).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText(/^Page 2 of/)).toBeAttached();
  expect(await scrollY(page)).toBe(0);
});

test('choosing a filter while the user search is still waiting', async ({ openAs }) => {
  const page = await openAs('admin');
  // The search waits 0.3 seconds. Longer here, to be in time with the filter
  await page.addInitScript(() => {
    const { setTimeout } = window;
    window.setTimeout = (run, delay, ...rest) =>
      setTimeout(run, delay === 300 ? 2500 : delay, ...rest);
  });
  await page.goto('/admin/users');
  await page.getByLabel('Search users by name or email').fill('moderator');
  await page.getByLabel('Filter by role').click();
  await page.getByRole('option', { name: 'Moderator', exact: true }).click();
  await expect(page).toHaveURL('/admin/users?role=moderator');
  await expect(page).toHaveURL('/admin/users?role=moderator&search=moderator');
  await expect(page.getByRole('row')).toHaveCount(2); // with the headings
});

// ── Every page ─────────────────────────────────────────────────

test('the menu on phones closes when you go to another page', async ({ openAs }) => {
  const page = await openAs('user');
  await page.setViewportSize({ width: 375, height: 700 });
  const openMenu = async () => {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  };
  const expectClosed = async () => {
    await expect(page.getByRole('button', { name: 'Log out' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();
  };

  await page.goto('/campaigns');
  await openMenu();
  await page.getByRole('link', { name: 'What can you give?' }).click();
  await expect(page).toHaveURL('/give');
  await expectClosed();

  await openMenu();
  await page.goBack();
  await expect(page).toHaveURL('/campaigns');
  await expectClosed();
  await page.goForward();
  await expect(page).toHaveURL('/give');
  await expectClosed();

  await openMenu();
  await page.getByRole('button', { name: 'Close' }).click();
  await expectClosed();
  await page.getByRole('banner').getByRole('link', { name: 'Utthan' }).click();
  await expect(page).toHaveURL('/');
});

// The server's answer is in backend/tests/generalLimit.test.js
test('after too many requests, pages and forms say how long to wait', async ({ openAs }) => {
  const message = 'Too many requests. Please wait 15 minutes and try again.';
  const refuse = (page) => page.route('**/api/**', (route) =>
    route.fulfill({ status: 429, json: { status: 'fail', message } }));

  // Somebody who is logged in isn't asked to log in again
  const user = await openAs('user');
  const main = user.getByRole('main');
  await refuse(user);
  await user.goto('/dashboard');
  await expect(main.getByRole('alert')).toContainText(message);
  await expect(user).toHaveURL('/dashboard');
  await user.unrouteAll();
  await main.getByRole('button', { name: 'Try again' }).click();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('Welcome, user');

  const visitor = await openAs();
  const open = visitor.getByRole('main');
  await refuse(visitor);
  await visitor.goto('/campaigns');
  await expect(open.getByRole('alert')).toContainText(message);

  await visitor.goto('/login');
  await visitor.getByLabel('Email').fill('user@example.com');
  await visitor.getByLabel('Password', { exact: true }).fill('Password123');
  await open.getByRole('button', { name: /^Log in/ }).click();
  await expect(open.getByRole('alert')).toHaveText(message);
  await expect(visitor.getByLabel('Email')).toHaveValue('user@example.com');
});

test('the site works when the browser blocks stored data', async ({ openAs }) => {
  const page = await openAs();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, {
        get: () => { throw new DOMException('Access is denied.', 'SecurityError'); },
      });
    }
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('banner').getByRole('link', { name: 'Campaigns' }).click();
  await expect(page.getByRole('article').first()).toBeVisible();
});
