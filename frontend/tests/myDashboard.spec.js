import {
  API, chooseInMenu, createCampaign, donate, DRIVE, expect, moderate, openApproved, openNewcomer,
  pledgeRice, test,
} from './helpers.js';

// The dashboard: what needs somebody, their own lists, and the panel to manage
// a campaign. It leaves campaigns that await review, so like myCampaigns.spec.js
// it has to come after journeys.spec.js.

const SECTIONS = ['overview', 'campaigns', 'donations', 'participation', 'notifications'];
const WIDTHS = [320, 360, 768, 1024, 1280];

const overview = (page) => page.getByRole('tabpanel', { name: 'Overview' });
const attention = (page) => page.getByRole('region', { name: 'Needs your attention' });
const titles = (page) => attention(page).getByRole('heading', { level: 4 });
const row = (page, text) => page.getByRole('tabpanel').getByRole('listitem').filter({ hasText: text });
const panel = (page, title) => page.getByRole('dialog', { name: `Manage: ${title}` });
const loading = (page) => page.getByRole('main').locator('[aria-busy="true"]');

/** What a button does, and for what. The second half is only read out. */
const named = (action, title) => ({ name: new RegExp(`^${action} ?: ${title}$`) });

/** Go to a section, and wait for its lists. */
async function open(page, section) {
  const lists = { overview: '**/goods-donations/my', campaigns: '**/campaign/my-campaigns',
    donations: '**/donations/me', participation: '**/campaign/my-participations',
    notifications: '**/api/notifications?*' };
  const answer = page.waitForResponse(lists[section]);
  await page.goto(`/dashboard?tab=${section}`);
  await answer;
  await expect(loading(page)).toHaveCount(0);
}

/** Make requests to an address wait. Returns a function that lets them go. */
const hold = async (page, url) => {
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  await page.route(url, async (route) => {
    await released;
    await route.fallback();
  });
  return release;
};

/** Campaigns from before payout details were asked for don't have them. */
const loseThePayoutDetails = (page, title) =>
  page.route('**/campaign/my-campaigns', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.campaigns
      .filter((campaign) => campaign.title === title)
      .forEach((campaign) => { campaign.hasPayoutDetails = false; });
    await route.fulfill({ response, json });
  });

/** Somebody with one of everything. */
async function openBusy(openAs) {
  const page = await openNewcomer(openAs, 'Asha Rao');
  const moderator = await openAs('moderator');
  const make = async (title, type, fields) => {
    const campaign = await createCampaign(page, title, type, fields);
    await moderate(moderator, campaign, 'approve');
    return campaign;
  };
  const rejected = await createCampaign(page, 'Winter coats for the shelter', 'goods-donation');
  await moderate(moderator, rejected, 'reject', { reason: 'Please add a photo of the shelter.' });
  const flagged = await make('Old books for the library', 'goods-donation');
  await moderate(moderator, flagged, 'flag', { reason: 'Somebody says the library is closed.' });
  const fundraiser = await make('A roof for the workshop', 'fundraising');
  const drive = await make('Rebuild the primary school', 'community-drive', DRIVE);
  await pledgeRice(moderator, drive, 3);
  await donate(moderator, drive, 500);
  await moderator.request.post(`${API}/campaign/${drive.slug}/join`);

  const { creator: other, campaign: theirs } = await openApproved(
    openAs, 'Cook', 'Rice for the night kitchen', 'goods-donation',
  );
  for (let i = 0; i < 4; i++) await pledgeRice(page, theirs, 1);
  return { page, moderator, other, rejected, flagged, fundraiser, drive, theirs };
}

test('the overview has what needs you, and a button for each', async ({ openAs }) => {
  const { page, rejected, fundraiser, drive, theirs } = await openBusy(openAs);
  await loseThePayoutDetails(page, fundraiser.title);
  await open(page, 'overview');
  await expect(titles(page)).toHaveText([
    'Your campaign was rejected',
    'Your campaign is under review',
    '1 pledge to collect',
    'Payout details missing',
    ...Array(3).fill('You promised 1 × Rice'),
    '1 more pledge not collected yet',
    /^\d+ unread notifications$/,
  ]);
  await expect(row(page, 'rejected')).toContainText('Please add a photo of the shelter.');
  await expect(row(page, 'under review')).toContainText('Somebody says the library is closed.');
  await expect(row(page, 'under review')).toContainText('Hidden from the public');
  await expect(row(page, 'You promised').first()).toContainText(theirs.title);
  await expect(page.getByRole('link', named('Edit and resubmit', rejected.title)))
    .toHaveAttribute('href', `/campaigns/${rejected.slug}/edit`);
  await expect(page.getByRole('link', named('Add payout details', fundraiser.title)))
    .toHaveAttribute('href', `/campaigns/${fundraiser.slug}/edit`);

  // One tap to the pledges. What was collected stays until the panel is closed
  await page.getByRole('button', { name: `See pledges for ${drive.title}` }).click();
  const manage = panel(page, drive.title);
  await expect(manage.getByRole('tab', { name: 'Pledges' })).toHaveAttribute('aria-selected', 'true');
  await manage.getByRole('button', { name: 'Mark collected' }).click();
  await page.getByRole('button', { name: 'Yes, mark collected' }).click();
  await expect(manage.getByText('You marked it as collected.')).toBeVisible();
  await expect(manage.getByRole('article')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(manage).toBeHidden();
  await expect(row(page, 'to collect')).toHaveCount(0);
  await expect(overview(page)).toBeFocused(); // the button is gone

  // Links to another section take the keyboard with them
  await page.getByRole('link', { name: 'See all pledges' }).press('Enter');
  await expect(page).toHaveURL('/dashboard?tab=donations');
  await expect(page.getByRole('tabpanel', { name: 'My donations' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Cancel pledge' })).toHaveCount(4);
});

test('nothing to do is only said when it is known', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Idle');
  // The live connection knows how many are unread too, and could be faster
  await page.routeWebSocket(/\/socket\.io\//, (socket) => socket.close());
  for (const url of ['**/goods-donations/my', '**/campaign/my-campaigns', '**/notifications/unread-count']) {
    const release = await hold(page, url);
    await page.goto('/dashboard');
    await expect(loading(page)).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByText("You're all caught up.")).toHaveCount(0);
    release();
    await expect(attention(page).getByText("You're all caught up.")).toBeVisible();
    await page.unrouteAll();
  }
  // Two lines with one check mark, and no box
  await expect(attention(page)).toContainText('Find a campaign to help, or start your own.');
  await expect(attention(page).getByRole('link', { name: 'Find a campaign to help' }))
    .toHaveAttribute('href', '/campaigns');
  await expect(attention(page).getByRole('link', { name: 'start your own' }))
    .toHaveAttribute('href', '/create-campaign');
  await expect(attention(page).locator('svg')).toHaveCount(1);
  await expect(attention(page).getByRole('list')).toHaveCount(0);

  // The number of the bell may fail. Nobody waits for it
  await page.route('**/notifications/unread-count', (route) => route.abort());
  await page.reload();
  await expect(page.getByText("You're all caught up.")).toBeVisible();

  // Every other section says what to do next
  for (const [section, title, next] of [
    ['campaigns', "You haven't created any campaigns yet", 'Start a campaign'],
    ['donations', "You haven't donated money yet", 'Find a fundraiser'],
    ['participation', "You haven't joined any campaigns yet", 'Find a campaign to join'],
  ]) {
    await page.goto(`/dashboard?tab=${section}`);
    await expect(page.getByText(title)).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: next })).toBeVisible();
  }
});

test('each list fails on its own, and can be tried again', async ({ openAs }) => {
  const { creator: page } = await openApproved(
    openAs, 'Unlucky', 'Seeds for the school garden', 'participation',
  );
  const { campaign: theirs } = await openApproved(openAs, 'Gardener', 'Rice after the flood', 'goods-donation');
  await pledgeRice(page, theirs, 2);
  await page.route('**/campaign/my-campaigns', (route) => route.abort());

  await page.goto('/dashboard');
  const failed = page.getByRole('alert').filter({ hasText: "Your campaigns couldn't be loaded" });
  await expect(failed).toBeVisible();
  await expect(row(page, 'You promised 2 × Rice')).toBeVisible();

  // Still broken, and then not any more
  const again = failed.getByRole('button', { name: /^Try again/ });
  await again.press('Enter');
  await expect(again).toHaveAttribute('data-state', 'idle');
  await page.unrouteAll();
  await again.press('Enter');
  await expect(failed).toHaveCount(0);
  await expect(row(page, 'You promised 2 × Rice')).toBeVisible();
  await expect(attention(page)).toBeFocused(); // the button is gone

  // Money and goods too
  await page.route('**/donations/me', (route) => route.abort());
  await page.goto('/dashboard?tab=donations');
  await expect(page.getByText("Your donations couldn't be loaded")).toBeVisible();
  await expect(page.getByRole('list', { name: 'Where this pledge is' })).toBeVisible();
  await page.unrouteAll();
  await page.getByRole('button', { name: /^Try again/ }).press('Enter');
  await expect(page.getByText("You haven't donated money yet")).toBeVisible();
  expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('BODY');
});

test('on phones the sections are in a menu, and the address stays the same', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Pocket');
  await page.goto('/dashboard?tab=nonsense');
  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');

  await page.setViewportSize({ width: 360, height: 700 });
  await expect(page.getByRole('tablist')).toHaveCount(0);
  const section = page.getByRole('combobox', { name: 'Section' });
  await expect(section).toContainText('Overview');
  await section.press('Enter');
  await expect(page.getByRole('option')).toHaveText(
    ['Overview', 'My campaigns', 'My donations', 'Participation', 'Notifications'],
  );
  await page.getByRole('option', { name: 'Participation' }).click();
  await expect(page).toHaveURL('/dashboard?tab=participation');
  await expect(page.getByRole('region', { name: 'Participation' })).toBeVisible();
  await expect(section).toBeFocused();

  // The bell leads to its section
  await page.getByRole('link', { name: 'Notifications' }).click();
  await expect(section).toContainText('Notifications');
  await expect(page.getByRole('region', { name: 'Notifications', exact: true })).toContainText('No notifications');
});

/** What can be seen of a control with a few options, and of its options. */
const readLook = (control) => control.evaluate((box) => {
  const line = getComputedStyle(box, '::after');
  const look = (option) => {
    const style = getComputedStyle(option);
    return ['height', 'color', 'backgroundColor', 'fontSize', 'fontWeight', 'paddingLeft',
      'paddingRight', 'columnGap', 'borderTopWidth', 'boxShadow'].map((name) => style[name]);
  };
  const isChosen = (option) => option.matches('[aria-pressed="true"], [aria-selected="true"]');
  const options = [...box.children];
  return {
    line: [line.borderTopWidth, line.borderTopColor, line.borderTopLeftRadius, line.inset],
    chosen: look(options.find(isChosen)),
    // Without the first and the last, which are rounded
    other: look(options.slice(1, -1).find((option) => !isChosen(option))),
    corners: [options[0], options.at(-1)].map((option) => getComputedStyle(option).borderRadius),
  };
});

test('from 960px the sections are one control, like the campaign type', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Joined');
  const type = page.getByRole('main').getByRole('group', { name: 'Type' });
  const sections = page.getByRole('tablist', { name: 'Sections' });
  const tab = (name) => sections.getByRole('tab', { name });
  const boxesOf = async () => Promise.all((await sections.getByRole('tab').all()).map((one) => one.boundingBox()));

  await page.setViewportSize({ width: 959, height: 800 });
  await open(page, 'overview');
  await expect(page.getByRole('combobox', { name: 'Section' })).toBeVisible();
  await expect(sections).toHaveCount(0);

  // Light is last, as the page takes its theme when it opens
  for (const colorScheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const width of [960, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/campaigns');
      await expect(type.getByRole('button', { pressed: true })).toHaveText('All');
      const expected = await readLook(type);
      await open(page, 'overview');
      await expect(sections.getByRole('tab')).toHaveText(
        ['Overview', 'My campaigns', 'My donations', 'Participation', 'Notifications']);
      await expect(sections.locator('svg[aria-hidden=true]')).toHaveCount(5);
      await expect.poll(() => readLook(sections), `${width}px, ${colorScheme}`).toEqual(expected);
      expect(expected.line.slice(0, 3)).toEqual([expect.stringMatching(/^1(\.5)?px$/), expect.any(String), '10px']);
    }
  }

  // The mouse only changes the colour of the text, and choosing moves nothing
  const places = await boxesOf();
  await tab('My donations').hover();
  await expect(tab('My donations')).toHaveCSS('color', 'rgb(35, 26, 32)');
  await expect(tab('My donations')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await tab('My donations').click();
  await expect(page).toHaveURL('/dashboard?tab=donations');
  await expect(tab('My donations')).toHaveCSS('font-weight', '600');
  expect(await boxesOf()).toEqual(places);

  // With the arrow keys, around the end too. The outline is above the others,
  // also at the rounded ends
  await page.keyboard.press('End');
  for (const [key, name] of [[null, 'Notifications'], ['ArrowRight', 'Overview'], ['ArrowRight', 'My campaigns']]) {
    if (key) await page.keyboard.press(key);
    await expect(tab(name)).toBeFocused();
    await expect(tab(name)).toHaveCSS('outline', 'rgb(147, 32, 79) solid 2px');
    await expect(tab(name)).toHaveCSS('outline-offset', '2px');
    await expect(tab(name)).toHaveCSS('z-index', '10');
  }
  await expect(sections).toHaveCSS('overflow', 'visible');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/dashboard?tab=campaigns');
  await expect(page.getByRole('tabpanel', { name: 'My campaigns' })).toBeVisible();
});

test('the sections say how many notifications are unread', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Counting');
  // Otherwise the live connection sends the real number
  await page.routeWebSocket(/\/socket\.io\//, (socket) => socket.close());
  let unread;
  let requests;
  page.on('request', (request) => { if (request.isNavigationRequest()) requests = 0; });
  await page.route('**/notifications/unread-count', (route) => {
    // The home page may still ask while it is being left
    if (route.request().frame().url().includes('/dashboard')) requests += 1;
    return route.fulfill({ json: { status: 'success', data: { unread } } });
  });

  for (const width of [960, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [number, name] of [
      [3, 'Notifications 3 unread'],
      [128, 'Notifications 128 unread'],
      [0, 'Notifications'],
    ]) {
      unread = number;
      await open(page, 'campaigns');
      // The bell has the same number, from the same request
      await expect(page.getByRole('link', {
        name: number ? `Notifications, ${number} unread` : 'Notifications', exact: true,
      })).toBeVisible();
      const tab = page.getByRole('tab', { name, exact: true });
      await expect(tab).toBeVisible();
      expect(requests, `${number} at ${width}px`).toBe(1);
      if (number) {
        const count = tab.getByText(number);
        await expect(count).toHaveCSS('color', 'rgb(100, 87, 96)');
        await expect(count).toHaveCSS('font-weight', '400');
      }
      expect(await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
  }
});

test('a campaign has one main action, and the rest in a menu', async ({ openAs }) => {
  const { page, rejected, flagged, drive, fundraiser } = await openBusy(openAs);
  await open(page, 'campaigns');
  const inRow = (title) => row(page, title);
  await expect(inRow(rejected.title).getByRole('link', { name: 'Edit and resubmit' })).toBeVisible();
  await expect(inRow(rejected.title)).toContainText('Please add a photo of the shelter.');
  await expect(inRow(flagged.title)).toContainText('Flagged');
  await expect(inRow(drive.title).getByRole('progressbar')).toHaveCount(1);

  const more = (title) => page.getByRole('button', { name: `More for ${title}` });
  const items = page.getByRole('menuitem');
  // With the keyboard
  await more(drive.title).press('Enter');
  await expect(items).toHaveText(['View campaign page', 'Edit campaign', 'Delete campaign']);
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(more(drive.title)).toBeFocused();
  await more(rejected.title).click();
  await expect(items).toHaveText(['View campaign page', 'Manage', 'Delete campaign']);
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  // The panel gives the focus back to the button of the menu
  await more(rejected.title).press('Enter');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel(page, rejected.title)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page, rejected.title)).toBeHidden();
  await expect(more(rejected.title)).toBeFocused();
  await more(flagged.title).click();
  await expect(items).toHaveText(['View campaign page', 'Delete campaign']);
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);

  // Deleting asks first. The keyboard goes on with the next one
  const question = page.getByRole('dialog', { name: 'Delete this campaign?' });
  await chooseInMenu(page, fundraiser.title, 'Delete campaign');
  await expect(question).toContainText(fundraiser.title);
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(more(fundraiser.title)).toBeFocused();
  await chooseInMenu(page, fundraiser.title, 'Delete campaign');
  await question.getByRole('button', { name: 'Yes, delete campaign' }).click();
  await expect(inRow(fundraiser.title)).toHaveCount(0);
  await expect(page.getByText('3 campaigns', { exact: true })).toBeVisible();
  await expect(page.getByRole('tabpanel').locator('li:focus')).toHaveCount(1);
});

test('the pledges in the panel keep the place of the keyboard', async ({ openAs }) => {
  const title = 'Blankets for the night bus';
  const { creator: page } = await openApproved(openAs, 'Bela', title, 'goods-donation');
  const donations = Array.from({ length: 12 }, (_, i) => ({
    _id: `pledge-${i}`,
    donor: { name: `Donor ${i + 1}` },
    items: [{ name: 'Blankets', quantity: 1 }],
    address: '1 Main Street',
    status: 'pledged',
    createdAt: new Date(2026, 1, 20 - i),
    preferredCollectionDate: new Date(2027, 1, 1),
  }));
  let isBroken = true;
  await page.route('**/goods-donations/campaigns/**', (route) =>
    (isBroken ? route.abort() : route.fulfill({ json: { status: 'success', data: { donations } } })));

  await open(page, 'campaigns');
  await page.getByRole('button', { name: `Manage ${title}` }).click();
  const manage = panel(page, title);
  const again = manage.getByRole('button', { name: /^Try again/ });
  await again.press('Enter');
  await expect(again).toHaveAttribute('data-state', 'idle'); // it has failed again
  await expect(again).toBeFocused();
  isBroken = false;
  await again.press('Enter');
  const pledges = manage.getByRole('article');
  await expect(pledges).toHaveCount(10);
  await expect(manage.locator(':focus')).toContainText('12 to collect');
  // So the next Tab goes to the first pledge
  await page.keyboard.press('Tab');
  await expect(pledges.first().getByRole('button', { name: 'Release' })).toBeFocused();

  await manage.getByRole('button', { name: 'Show all 12 pledges' }).press('Enter');
  await expect(pledges).toHaveCount(12);
  await expect(pledges.nth(10)).toBeFocused();
});

test('leaving a campaign keeps the place of the keyboard', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Joiner');
  for (const title of ['Paint the bus stop', 'Paint the bridge']) {
    const { campaign } = await openApproved(openAs, 'Painter', title, 'participation');
    await page.request.post(`${API}/campaign/${campaign.slug}/join`);
  }
  await open(page, 'participation');
  const rows = page.getByRole('tabpanel').getByRole('listitem');
  const leave = async (title) => {
    await rows.filter({ hasText: title }).getByRole('button', named('Leave campaign', title)).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Leave campaign' }).click();
    await expect(rows.filter({ hasText: title })).toHaveCount(0);
  };
  await leave('Paint the bus stop');
  await expect(rows).toHaveCount(1);
  await expect(rows).toBeFocused();
  await leave('Paint the bridge');
  await expect(page.getByText("You haven't joined any campaigns yet")).toBeVisible();
  await expect(page.getByRole('tabpanel')).toBeFocused();
});

test('campaigns are managed in a panel at the side, on phones on the whole screen', async ({ openAs }) => {
  const { page, drive } = await openBusy(openAs);
  await open(page, 'campaigns');
  const manage = panel(page, drive.title);
  const opener = page.getByRole('button', { name: `Manage ${drive.title}` });

  for (const [width, expected] of [[360, 360], [768, 672], [1280, 672]]) {
    await page.setViewportSize({ width, height: 600 });
    await opener.click();
    await expect(manage).toBeVisible();
    await page.waitForTimeout(400); // until it has arrived
    const box = await manage.boundingBox();
    expect(box).toEqual({ x: width - expected, y: 0, width: expected, height: 600 });
    await expect(manage.getByText('₹500 received of ₹1,000')).toBeVisible();

    await manage.getByRole('tab', { name: 'Pledges' }).click();
    await expect(manage.getByRole('button', { name: 'Mark collected' })).toBeVisible();
    // Only the panel itself can be scrolled, and its title stays
    const look = await manage.evaluate((element) => ({
      inner: [...element.querySelectorAll('*')].filter((one) =>
        /auto|scroll/.test(getComputedStyle(one).overflowY)
        && one.scrollHeight > one.clientHeight + 1).length,
      tooWide: element.scrollWidth - element.clientWidth,
    }));
    expect(look).toEqual({ inner: 0, tooWide: 0 });
    await manage.evaluate((element) => element.scrollTo(0, 9999));
    await expect(manage.getByRole('heading', { name: drive.title })).toBeInViewport({ ratio: 1 });
    await manage.getByRole('button', { name: 'Close' }).click();
    await expect(manage).toBeHidden();
    await expect(opener).toBeFocused();
  }

  // Ending it keeps the panel open, and the list behind it knows
  await opener.click();
  await manage.getByRole('button', { name: 'End campaign' }).click();
  await page.getByRole('dialog', { name: 'End this campaign?' })
    .getByRole('button', { name: 'End campaign' }).click();
  await expect(manage.getByText('Closed', { exact: true })).toBeVisible();
  await expect(manage.getByRole('button', { name: 'End campaign' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(row(page, drive.title)).toContainText('Closed');
});

test('a collected pledge moves to its last point, and at once with less motion', async ({ openAs }) => {
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Storekeeper', 'Rice for the winter store', 'goods-donation',
  );
  for (let i = 0; i < 2; i++) await pledgeRice(moderator, campaign, 1);
  await creator.addInitScript(() => {
    window.moved = [];
    document.addEventListener('transitionend', ({ pseudoElement, propertyName, elapsedTime }) => {
      if (pseudoElement === '::after') window.moved.push([propertyName, elapsedTime]);
    });
  });
  const manage = panel(creator, campaign.title);
  const collect = async (count) => {
    await open(creator, 'overview');
    await creator.getByRole('button', { name: /^See pledges/ }).click();
    await manage.getByRole('button', { name: 'Mark collected' }).first().click();
    await creator.getByRole('button', { name: 'Yes, mark collected' }).click();
    await expect(manage.getByText('You marked it as collected.')).toHaveCount(count);
  };
  await collect(1);
  await expect.poll(() => creator.evaluate(() => window.moved)).toEqual([['scale', 0.2]]);

  await creator.emulateMedia({ reducedMotion: 'reduce' });
  await collect(2);
  await creator.waitForTimeout(300);
  const moved = await creator.evaluate(() => window.moved);
  expect(moved.every(([, seconds]) => seconds < 0.05)).toBe(true);
});

test('money is a table, and long lists start short', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Saver', 'A bus for the choir', 'fundraising', { amountNeeded: 50000 },
  );
  const page = await openNewcomer(openAs, 'Steady giver');
  for (let i = 1; i <= 12; i++) await donate(page, campaign, i * 100);
  await open(page, 'donations');
  await expect(page.getByText('Total donated: ₹7,800')).toBeVisible();

  const table = page.getByRole('table', { name: 'Your donations' });
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    // On phones it looks different, but it is read out the same
    await expect(table.getByRole('columnheader')).toHaveText(['Campaign', 'Amount', 'Date', 'Status']);
    await expect(table.getByRole('row').nth(1).getByRole('cell'))
      .toHaveText([campaign.title, '₹1,200', /\d{4}$/, 'Paid']);
  }
  await expect(table.getByRole('row')).toHaveCount(1 + 10);
  await page.getByRole('button', { name: 'Show all 12 donations' }).click();
  await expect(table.getByRole('row')).toHaveCount(1 + 12);
  await expect(table.getByRole('row').nth(11)).toBeFocused();
});

test('notifications say the exact time', async ({ openAs }) => {
  const { creator: page } = await openApproved(openAs, 'Punctual', 'Clocks for the station', 'participation');
  await open(page, 'notifications');
  const item = page.getByRole('list', { name: 'Notifications' }).getByRole('listitem');
  await expect(item).toContainText(/ago, \d{1,2} \w+ \d{4}, \d{1,2}:\d{2} [ap]m/i);

  const all = page.getByRole('button', { name: /^Mark all as read/ });
  const release = await hold(page, '**/notifications/read-all');
  await all.click();
  await expect(all).toHaveAttribute('data-state', 'sending');
  release();
  await expect(all).toHaveAttribute('data-state', 'done');
  await expect(page.getByText('You have read everything')).toBeVisible();
  await expect(all).toHaveAttribute('data-state', 'idle');
  await expect(all).toBeDisabled();
  await expect(all).toBeFocused();
});

test('every section fits, in both themes, without broken lines', async ({ openAs }) => {
  test.setTimeout(60_000);
  const { page, drive } = await openBusy(openAs);

  const check = async (name) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      const findProblems = () => page.evaluate(() => {
        const box = document.querySelector('[role="dialog"]') ?? document.querySelector('main');
        const all = [...box.querySelectorAll('*')];
        const isShown = (one) => one.getClientRects().length > 0 && !one.closest('.sr-only');
        const sample = document.body.appendChild(document.createElement('i'));
        sample.style.color = 'var(--primary)';
        const berry = getComputedStyle(sample).color;
        sample.remove();
        return {
          tooWide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          outside: all.filter((one) => isShown(one)
            && (one.getBoundingClientRect().right > innerWidth + 1
              || one.getBoundingClientRect().left < -1)).length,
          dashed: all.filter((one) => /dashed|dotted/.test(getComputedStyle(one).borderStyle)).length,
          // Only on main actions
          berry: all.filter((one) => {
            const { color, backgroundColor } = getComputedStyle(one);
            return backgroundColor === berry
              ? one.dataset.slot !== 'button' && !one.matches('a')
              : color === berry;
          }).length,
          // Large enough for a finger
          small: innerWidth < 768 ? all.filter((one) =>
            one.matches('[data-slot="button"], [data-slot="menu-trigger"], [role="tab"], [role="combobox"]')
            && isShown(one) && one.getBoundingClientRect().height < 44).length : 0,
          moving: document.getAnimations()
            .filter(({ effect }) => effect.getComputedTiming().iterations === Infinity).length,
        };
      });
      // The page needs a moment to follow the new width
      await expect.poll(findProblems, `${name} at ${width}px`).toEqual({
        tooWide: 0, outside: 0, dashed: 0, berry: 0, small: 0, moving: 0,
      });
    }
  };

  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const section of SECTIONS) {
      await open(page, section);
      await check(`${section}, ${colorScheme}`);
    }
    await open(page, 'campaigns');
    await page.getByRole('button', { name: `Manage ${drive.title}` }).click();
    for (const tab of ['Donations', 'Pledges', 'Volunteers']) {
      await panel(page, drive.title).getByRole('tab', { name: tab }).click();
      await expect(panel(page, drive.title).locator('[aria-busy="true"]')).toHaveCount(0);
      await check(`${tab}, ${colorScheme}`);
    }
  }
});

test('text of twice the size leaves everything in reach', async ({ openAs }) => {
  const { page, drive } = await openBusy(openAs);
  // In the settings of the browser. This isn't the zoom, see header.spec.js
  await page.setViewportSize({ width: 1280, height: 800 });
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
  const tooWide = () => page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const section of SECTIONS) {
    await open(page, section);
    await expect(page.getByRole('combobox', { name: 'Section' })).toBeVisible();
    expect(await tooWide(), section).toBe(0);
  }
  await open(page, 'campaigns');
  await page.getByRole('button', { name: `Manage ${drive.title}` }).click();
  const manage = panel(page, drive.title);
  await manage.getByRole('tab', { name: 'Pledges' }).click();
  await expect(manage.getByRole('button', { name: 'Mark collected' })).toBeVisible();
  expect(await manage.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
});
