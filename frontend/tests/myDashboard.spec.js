import {
  API, chooseInMenu, createCampaign, donate, DRIVE, expect, moderate, openApproved, openNewcomer,
  pledgeRice, readLook, settle, test,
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

/** Collect, release or cancel a pledge, without using the page. */
const finish = async (page, { _id }, how) => {
  const res = await page.request.patch(`${API}/goods-donations/${_id}/${how}`);
  expect(res.status()).toBe(200);
};
/** Two of the pledges of openBusy, so My donations has cards and a list. */
const finishSome = async ({ page, other }) => {
  const { data } = await (await page.request.get(`${API}/goods-donations/my`)).json();
  for (const [i, how] of ['collect', 'release'].entries()) await finish(other, data.donations[i], how);
};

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
  await expect(items).toHaveText(['View campaign page', 'Edit campaign', 'Delete campaign']);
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

test('the track says when goods were collected, also right after the click', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Lighthouse', 'Rice for the island', 'goods-donation',
  );
  const donor = await openNewcomer(openAs, 'Ravi');
  await pledgeRice(donor, campaign, 1);
  const today = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
  const pointsOf = (place) => place.getByRole('list', { name: 'Where this pledge is' }).getByRole('listitem');

  const manage = panel(creator, campaign.title);
  await open(creator, 'overview');
  await creator.getByRole('button', { name: /^See pledges/ }).click();
  await expect(pointsOf(manage).last()).toHaveText('CollectedNot yet');
  // Nothing is loaded again, so this is the answer to the click
  await creator.route(`**/goods-donations/campaigns/${campaign.slug}`, (route) => route.abort());
  await manage.getByRole('button', { name: 'Mark collected' }).click();
  await creator.getByRole('button', { name: 'Yes, mark collected' }).click();
  await expect(pointsOf(manage).last()).toHaveText(`Collected${today}`);

  // The same for the donor, and it looks like the one below "Pledged"
  await donor.goto(`/campaigns/${campaign.slug}`);
  await expect(pointsOf(donor)).toHaveText([`Pledged${today}`, /^Preferred day/, `Collected${today}`]);
  const looks = await pointsOf(donor).evaluateAll((points) => [points[0], points.at(-1)].map((point) => {
    const date = point.querySelector('div').lastElementChild;
    const { fontSize, color, fontWeight } = getComputedStyle(date);
    const { top, height } = date.getBoundingClientRect();
    return { fontSize, color, fontWeight, top, height };
  }));
  expect(looks[1]).toEqual(looks[0]);

  // It isn't known for older ones, and the others were never collected
  let status = 'collected';
  await donor.route('**/goods-donations/my', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.donations = json.data.donations.map((pledge) => ({ ...pledge, status, collectedAt: undefined }));
    await route.fulfill({ response, json });
  });
  for (const [next, label] of [['collected', 'Collected'], ['released', 'Released'], ['cancelled', 'Cancelled']]) {
    status = next;
    await donor.reload();
    await expect(pointsOf(donor).last()).toHaveText(label);
  }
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

const donationsOf = (page) => page.getByRole('list', { name: 'Your donations' }).getByRole('listitem');
/** 26 December 2026 */
const longDate = (moment) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(moment));

test('money is a list that starts with five', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Saver', 'A bus for the choir', 'fundraising', { amountNeeded: 50000 },
  );
  const page = await openNewcomer(openAs, 'Steady giver');
  for (let i = 1; i <= 6; i++) await donate(page, campaign, i * 100);
  await open(page, 'donations');
  await expect(page.getByText('₹2,100 donated in total')).toBeVisible();

  const rows = donationsOf(page);
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    // "Paid" and what the receipt is for are only read out
    await expect(rows.first()).toHaveText(
      `${campaign.title}${longDate(Date.now())}₹600PaidGet receipt for ${campaign.title}, ₹600`);
    await expect(rows.first().getByText('Paid')).toHaveClass(/sr-only/);
  }
  await expect(rows).toHaveCount(5);
  // The last row is a link, without the border of a button, but large enough for a finger
  const all = page.getByRole('button', { name: 'Show all 6 donations' });
  await expect(all).toHaveCSS('text-decoration-line', 'underline');
  await expect(all).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(all).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect((await all.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await all.click();
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(5)).toBeFocused();
  await expect(page.getByRole('button', { name: /^Show/ })).toHaveText(['Show fewer donations']);

  // The campaign is underlined when it is pointed at or has the focus
  const link = rows.first().getByRole('link', { name: campaign.title, exact: true });
  await expect(link).toHaveAttribute('href', `/campaigns/${campaign.slug}`);
  await expect(link).toHaveCSS('text-decoration-line', 'none');
  await link.hover();
  await expect(link).toHaveCSS('text-decoration-line', 'underline');
  await page.mouse.move(0, 0);
  await expect(link).toHaveCSS('text-decoration-line', 'none');
  await rows.first().focus();
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS('text-decoration-line', 'underline');
  await page.keyboard.press('Tab');
  await expect(rows.first().getByRole('link', { name: /^Get receipt/ })).toBeFocused();
});

/** Answer with these donations and pledges, whatever the server has. */
const answerWith = async (page, donations, pledges = []) => {
  for (const [url, list] of [['**/donations/me', donations], ['**/goods-donations/my', pledges]]) {
    await page.route(url, (route) =>
      route.fulfill({ json: { status: 'success', data: { donations: list } } }));
  }
};
const LONG_AGO = '2026-01-05T06:30:00.000Z';
const makeDonation = (id, status, fields) => ({
  _id: id, status, amount: 500, createdAt: LONG_AGO,
  campaign: { title: `Books for ${id}`, slug: `books-for-${id}`, isPublic: true }, ...fields,
});

test('payments that were not completed are only there on request', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Hesitant');
  const never = ['p', 'q', 'r', 's'].map((id) => makeDonation(id, 'created'));
  await answerWith(page, [
    never[0], makeDonation('a', 'created', { createdAt: new Date() }), makeDonation('b', 'captured'),
    never[1], makeDonation('c', 'failed'), makeDonation('d', 'refunded'), never[2], never[3],
  ]);
  await open(page, 'donations');
  await expect(page.getByText('₹500 donated in total')).toBeVisible();
  const rows = donationsOf(page);
  const day = longDate(LONG_AGO);
  await expect(rows).toHaveText([
    `Books for a${longDate(Date.now())}₹500Pending`,
    `Books for b${day}₹500PaidGet receipt for Books for b, ₹500`,
    `Books for c${day}₹500Failed`,
    `Books for d${day}₹500Refunded`,
  ]);
  // Each has the colour of its tone, and only what was paid has a receipt
  const colors = await Promise.all(['Pending', 'Failed', 'Refunded'].map((label) =>
    rows.getByText(label, { exact: true }).evaluate((one) => getComputedStyle(one).color)));
  expect(new Set(colors).size).toBe(3);
  await expect(page.getByRole('link', { name: /^Get receipt/ })).toHaveCount(1);

  const others = page.getByRole('list', { name: "Payments that weren't completed" });
  const show = page.getByRole('button', { name: /^(Show|Hide) them$/ });
  await expect(page.getByText("4 payments weren't completed.")).toBeVisible();
  await expect(others).toHaveCount(0);
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await show.press('Enter');
  await expect(show).toHaveText('Hide them');
  await expect(show).toHaveAttribute('aria-expanded', 'true');
  const controlled = page.locator(`[id="${await show.getAttribute('aria-controls')}"]`);
  await expect(controlled.getByRole('list', { name: "Payments that weren't completed" })).toBeVisible();
  await expect(show).toBeFocused();
  await expect(others.getByRole('listitem')).toHaveCount(4);
  await expect(others.getByRole('listitem').first()).toHaveText(`Books for p${day}₹500Not completed`);
  await expect(rows).toHaveCount(4);
  await show.press('Enter');
  await expect(others).toHaveCount(0);
  await expect(show).toBeFocused();

  // One, and nothing else
  await page.unrouteAll();
  await answerWith(page, [never[0]]);
  await open(page, 'donations');
  await expect(page.getByText("1 payment wasn't completed.")).toBeVisible();
  await expect(page.getByText("You haven't donated money yet")).toBeVisible();
  await expect(page.getByText('donated in total')).toHaveCount(0);
});

const WAITING = 'Waiting to be collected';
const goodsOf = (page) => page.getByRole('region', { name: 'Goods', exact: true });
const waitingOf = (page) => goodsOf(page).getByRole('list', { name: 'Where this pledge is' });
const collectedOf = (page) =>
  page.getByRole('list', { name: 'Your collected pledges' }).getByRole('listitem');
/** Those that were cancelled or released, only there on request. */
const missedOf = (page) =>
  page.getByRole('list', { name: "Pledges that weren't collected" }).getByRole('listitem');
const showMissed = (page) => goodsOf(page).getByRole('button', { name: /^(Show|Hide) (it|them)$/ });
const partsOf = (page) => goodsOf(page).getByRole('heading', { level: 4 });
/** Cancel the pledge of these items, with the keyboard. */
const cancel = async (page, items) => {
  await goodsOf(page).getByRole('listitem').filter({ has: page.getByText(items, { exact: true }) })
    .getByRole('button', { name: 'Cancel pledge' }).press('Enter');
  await page.getByRole('dialog', { name: 'Cancel this pledge?' })
    .getByRole('button', { name: 'Cancel pledge' }).press('Enter');
};

test('goods wait with their track, and then are in a list', async ({ openAs }) => {
  const title = 'Rice for the ferry crew';
  const { creator, campaign } = await openApproved(openAs, 'Ferryman', title, 'goods-donation');
  const page = await openNewcomer(openAs, 'Farida');
  await open(page, 'donations');
  await expect(goodsOf(page).getByText("You haven't pledged goods yet")).toBeVisible();
  await expect(goodsOf(page).getByRole('link', { name: 'See who needs what you have' })).toBeVisible();
  await expect(partsOf(page)).toHaveCount(0);
  const total = goodsOf(page).getByText(/^\d+ pledges? collected$/);
  const line = goodsOf(page).getByText(/^\d+ pledges? (wasn't|weren't) collected\.$/);
  await expect(total).toHaveCount(0);
  await expect(line).toHaveCount(0);

  // Each part is only there when it has something
  const waiting = await pledgeRice(page, campaign, 1);
  await open(page, 'donations');
  await expect(partsOf(page)).toHaveText([WAITING]);
  await expect(goodsOf(page).getByText("You haven't pledged goods yet")).toHaveCount(0);
  await expect(collectedOf(page)).toHaveCount(0);
  await expect(total).toHaveCount(0);
  await expect(line).toHaveCount(0);

  const ends = [[2, 'collect'], [3, 'release'], [4, 'cancel']];
  for (const [quantity, how] of ends) {
    const pledge = await pledgeRice(page, campaign, quantity);
    await finish(how === 'cancel' ? page : creator, pledge, how);
  }
  await open(page, 'donations');
  await expect(partsOf(page)).toHaveText([WAITING, 'Collected']);
  await expect(total).toHaveText('1 pledge collected');
  await expect(line).toHaveText("2 pledges weren't collected.");
  await expect(waitingOf(page)).toHaveCount(1);
  await expect(goodsOf(page).getByRole('button', { name: 'Cancel pledge' })).toHaveCount(1);
  await expect(goodsOf(page).getByText("You can get a receipt once it's collected.")).toHaveCount(1);

  // The others are only there on request, below the collected ones
  const rows = collectedOf(page);
  const show = showMissed(page);
  await expect(missedOf(page)).toHaveCount(0);
  await expect(show).toHaveText('Show them');
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await expect(show).toHaveAccessibleDescription("2 pledges weren't collected.");
  await show.press('Enter');
  await expect(show).toHaveText('Hide them');
  await expect(show).toHaveAttribute('aria-expanded', 'true');
  await expect(show).toBeFocused();

  // The newest first. Only a released one says why, and only a collected one has a receipt
  const today = longDate(Date.now());
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(rows).toHaveText([
      `2 × Rice${title}, Collected ${today}CollectedGet receipt for ${title}, 2 × Rice`,
    ]);
    await expect(missedOf(page)).toHaveText([
      `4 × Rice${title}, Pledged ${today}Cancelled`,
      `3 × Rice${title}, Pledged ${today}The organiser released it, so others can pledge these items.Released`,
    ]);
    const tops = await Promise.all([
      partsOf(page).first(), waitingOf(page), partsOf(page).last(), rows, line, missedOf(page).first(),
    ].map(async (part) => (await part.boundingBox()).y));
    expect(tops, `${width}px`).toEqual(tops.toSorted((one, other) => one - other));
  }
  await show.press('Enter');
  await expect(missedOf(page)).toHaveCount(0);
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await expect(show).toBeFocused();
  // The campaign is as quiet as the date, until it is pointed at or has the focus
  const link = rows.first().getByRole('link', { name: title, exact: true });
  await expect(link).toHaveAttribute('href', `/campaigns/${campaign.slug}`);
  await expect(link).toHaveCSS('text-decoration-line', 'none');
  expect(await link.evaluate((one) =>
    getComputedStyle(one).color === getComputedStyle(one.closest('div')).color)).toBe(true);
  await link.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS('text-decoration-line', 'underline');

  // Without one that waits, there is nothing to tell the others apart from
  await finish(creator, waiting, 'collect');
  await open(page, 'donations');
  await expect(rows).toHaveCount(2);
  await expect(total).toHaveText('2 pledges collected');
  await expect(partsOf(page)).toHaveCount(0);

  // The campaign page still has a card with its track for each
  await page.goto(`/campaigns/${campaign.slug}`);
  await expect(page.getByRole('list', { name: 'Where this pledge is' })).toHaveCount(4);
  await expect(page.getByText('It was cancelled, so others can pledge these items.')).toBeVisible();
});

// With less motion the question closes at once, but the pledge moves even faster
for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`a cancelled pledge moves at once, with the focus, motion: ${reducedMotion}`, async ({ openAs }) => {
    const { creator, campaign } = await openApproved(
      openAs, 'Boatman', `Rice for the island, ${reducedMotion}`, 'goods-donation');
    const page = await openNewcomer(openAs, 'Gauri');
    await page.emulateMedia({ reducedMotion });
    const last = await pledgeRice(page, campaign, 1);
    await pledgeRice(page, campaign, 2);
    const late = await pledgeRice(page, campaign, 3);
    await open(page, 'donations');
    const line = (text) => goodsOf(page).getByText(text, { exact: true });
    const expectMoved = async (row, status) => {
      await expect(row).toContainText(status);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(row).toBeFocused();
      await expect(row).toBeInViewport();
    };
    const missed = (items) => missedOf(page).filter({ hasText: items });

    // The list of those that weren't collected opens for it
    await cancel(page, '2 × Rice');
    await expectMoved(missed('2 × Rice'), 'Cancelled');
    await expect(line("1 pledge wasn't collected.")).toBeVisible();
    await expect(showMissed(page)).toHaveText('Hide it');
    await expect(showMissed(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(waitingOf(page)).toHaveCount(2);
    // It can be closed again
    await showMissed(page).press('Enter');
    await expect(missedOf(page)).toHaveCount(0);

    // The organiser was faster. The list is loaded again, and says so
    await finish(creator, late, 'collect');
    await cancel(page, '3 × Rice');
    await expectMoved(collectedOf(page).filter({ hasText: '3 × Rice' }), 'Collected');
    await expect(waitingOf(page)).toHaveCount(1);
    await expect(missedOf(page)).toHaveCount(0);
    await expect(line("1 pledge wasn't collected.")).toBeVisible();
    // So the next Tab goes to what is in the row
    await page.keyboard.press('Tab');
    await expect(collectedOf(page).getByRole('link').first()).toBeFocused();

    // With the last one, the whole part goes. The newest stay first
    const isLate = reducedMotion === 'reduce';
    if (isLate) await finish(creator, last, 'release');
    await cancel(page, '1 × Rice');
    await expectMoved(missed('1 × Rice'), isLate ? 'Released' : 'Cancelled');
    await expect(line("2 pledges weren't collected.")).toBeVisible();
    await expect(partsOf(page)).toHaveCount(0);
    await expect(collectedOf(page)).toContainText(['3 × Rice']);
    await expect(missedOf(page)).toContainText(['2 × Rice', '1 × Rice']);
  });
}

test('without a pledge that waits or was collected, there is nothing yet', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Undecided');
  const nothing = goodsOf(page).getByText("You haven't pledged goods yet");
  for (const [pledges, text, label] of [
    [makePledges(1, 'released'), "1 pledge wasn't collected.", 'Show it'],
    [[...makePledges(3, 'cancelled'), ...makePledges(3, 'released')], "6 pledges weren't collected.", 'Show them'],
  ]) {
    await page.unrouteAll();
    await answerWith(page, [], pledges);
    await open(page, 'donations');
    await expect(nothing).toBeVisible();
    await expect(goodsOf(page).getByRole('link', { name: 'See who needs what you have' })).toBeVisible();
    await expect(goodsOf(page).getByText(text, { exact: true })).toBeVisible();
    await expect(goodsOf(page).getByText(/pledges? collected$/)).toHaveCount(0);
    await expect(partsOf(page)).toHaveCount(0);
    await expect(showMissed(page)).toHaveText(label);
    await showMissed(page).click();
    // All of them at once, and never a receipt
    await expect(missedOf(page)).toHaveCount(pledges.length);
    await expect(goodsOf(page).getByRole('link', { name: /^Get receipt/ })).toHaveCount(0);
  }

  // One that waits is enough
  await page.unrouteAll();
  await answerWith(page, [], [...makePledges(1, 'pledged'), ...makePledges(1, 'cancelled')]);
  await open(page, 'donations');
  await expect(goodsOf(page).getByText("1 pledge wasn't collected.")).toBeVisible();
  await expect(partsOf(page)).toHaveText([WAITING]);
  await expect(nothing).toHaveCount(0);
});

test('a notification about a released pledge opens its list', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Lighthouse keeper', 'Rice for the lighthouse', 'goods-donation');
  const page = await openNewcomer(openAs, 'Postman');
  const pledges = [];
  for (const quantity of [1, 2, 3]) pledges.push(await pledgeRice(page, campaign, quantity));
  // The list was loaded before, when all of them still waited
  await open(page, 'overview');
  await expect(page.getByText('3 × Rice').first()).toBeVisible();
  for (const pledge of pledges.slice(0, 2)) await finish(creator, pledge, 'release');

  const chosen = missedOf(page).filter({ hasText: '1 × Rice' });
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 700 });
    if (width === 360) await open(page, 'notifications');
    else await page.getByRole('tab', { name: /^Notifications/ }).click();
    await page.getByRole('link', { name: 'Pledge released' }).last().click();
    await expect(page).toHaveURL(`/dashboard?tab=donations&pledge=${pledges[0]._id}`);
    await expect(missedOf(page)).toHaveCount(2);
    await expect(showMissed(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(chosen).toBeFocused();
    await expect(chosen).toBeInViewport({ ratio: 1 });
  }

  // It can be closed and opened like always, and doesn't take the focus again
  await showMissed(page).press('Enter');
  await expect(missedOf(page)).toHaveCount(0);
  await showMissed(page).press('Enter');
  await expect(missedOf(page)).toHaveCount(2);
  await expect(showMissed(page)).toBeFocused();
  await showMissed(page).press('Enter');
  await cancel(page, '3 × Rice');
  await expect(missedOf(page).filter({ hasText: '3 × Rice' })).toBeFocused();

  // Without a pledge, or with one that isn't yours, it stays closed
  for (const address of ['', '&pledge=', `&pledge=${campaign._id}`]) {
    await page.goto(`/dashboard?tab=donations${address}`);
    await expect(showMissed(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(missedOf(page)).toHaveCount(0);
  }
});

test('five collected pledges at first, but all that wait', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Regular');
  const make = (count, status, day) => Array.from({ length: count }, (_, i) => ({
    _id: `${status}-${i}`,
    items: [{ item: 'Rice', quantity: i + 1, unit: 'kg' }],
    status,
    campaign: { title: 'Rice for the winter', slug: 'rice-for-the-winter', isPublic: true },
    createdAt: new Date(2026, day, 28 - i),
  }));
  // Those that wait are older, so one that is collected late is not among the first five
  const donations = [...make(12, 'collected', 5), ...make(12, 'pledged', 3)];
  await answerWith(page, [], donations);
  await page.route('**/goods-donations/*/cancel', (route) =>
    route.fulfill({ json: { status: 'success', data: {} } }));
  const rows = collectedOf(page);
  // Without those that wait, because it is only about this list
  const all = page.getByRole('button', { name: 'Show all 12 pledges' });

  await open(page, 'donations');
  await expect(waitingOf(page)).toHaveCount(12);
  await expect(rows).toHaveCount(5);
  await all.press('Enter');
  await expect(rows).toHaveCount(12);
  await expect(rows.nth(5)).toBeFocused();
  await expect(all).toHaveCount(0);

  // What was just cancelled goes below it, and doesn't open it
  await open(page, 'donations');
  await cancel(page, '4 kg Rice');
  await expect(missedOf(page)).toHaveCount(1);
  await expect(missedOf(page)).toContainText('Cancelled');
  await expect(missedOf(page)).toBeFocused();
  await expect(missedOf(page)).toBeInViewport();
  await expect(rows).toHaveCount(5);
  await expect(goodsOf(page).getByText('12 pledges collected')).toBeVisible();

  // It opens for one that the organiser collected in the meantime, and can be closed again
  await open(page, 'donations');
  await expect(rows).toHaveCount(5);
  await page.route('**/goods-donations/*/cancel', (route) => {
    donations[16].status = 'collected';
    return route.fulfill({ status: 409, json: { status: 'fail', message: 'It was collected.' } });
  });
  await cancel(page, '5 kg Rice');
  await expect(rows).toHaveCount(13);
  await expect(rows.last()).toContainText('5 kg Rice');
  await expect(rows.last()).toBeFocused();
  await expect(rows.last()).toBeInViewport();
  await expect(waitingOf(page)).toHaveCount(11);
  await page.getByRole('button', { name: 'Show fewer pledges' }).press('Enter');
  await expect(rows).toHaveCount(5);
});

/**
 * Words in My donations that are cut off, stick out of their row or section, or
 * are on two lines although they fit on one. And what is at the right of a row
 * and wrapped.
 */
const findSqueezed = (page) => page.getByRole('main').evaluate((main) => {
  const found = [];
  const range = document.createRange();
  const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const { currentNode: node } = texts;
    const parent = node.parentElement;
    if (parent.closest('.sr-only, h1, h2') || parent.getClientRects().length === 0) continue;
    const box = parent.closest('li, section')?.getBoundingClientRect();
    if (!box) continue;
    const lines = new Set();
    for (const { index, 0: word } of node.data.matchAll(/\S+/g)) {
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const rects = [...range.getClientRects()].filter(({ width }) => width > 0);
      const tops = new Set(rects.map(({ top }) => Math.round(top)));
      tops.forEach((top) => lines.add(top));
      const width = rects.reduce((sum, rect) => sum + rect.width, 0);
      const isBroken = tops.size > 1 && width <= parent.closest('p, div').clientWidth;
      const isOut = rects.some(({ left, right }) => left < box.left - 1 || right > box.right + 1);
      if (isBroken || isOut) found.push(word);
    }
    if (lines.size > 1 && getComputedStyle(parent).textAlign === 'right') found.push(node.data);
  }
  return found;
});
const HINDI = 'बाढ़ के बाद गाँव के सरकारी विद्यालय का पुनर्निर्माण और बच्चों के लिए नई किताबें';
const LONG = 'Venkatanarasimharajuvaripeta community library, rebuilt after the floods of last July';

test('nothing in My donations is squeezed or cut off', async ({ openAs }) => {
  test.setTimeout(60_000);
  const page = await openNewcomer(openAs, 'Asha Rao');
  const campaignOf = (title) => ({ title, slug: 'some', isPublic: true });
  const many = Array.from({ length: 20 }, (_, i) => ({
    item: ['Blankets', 'सूती कंबल', 'Winter shoes', 'School bags'][i % 4], quantity: i + 1,
    unit: ['pieces', 'packets', 'pairs', 'sets'][i % 4],
  }));
  const makePledge = (id, status, title, items) =>
    ({ _id: id, status, items, campaign: campaignOf(title), createdAt: LONG_AGO, preferredCollectionDate: LONG_AGO });
  await answerWith(page, [
    makeDonation('a', 'captured', { amount: 1234567, campaign: campaignOf(LONG) }),
    makeDonation('b', 'captured', { campaign: campaignOf(HINDI) }),
    makeDonation('c', 'refunded', { amount: 9999999, campaign: campaignOf(LONG) }),
    makeDonation('d', 'failed', { campaign: null }),
    makeDonation('e', 'created', { amount: 1234567, campaign: campaignOf(HINDI) }),
  ], [
    makePledge('f', 'pledged', LONG, many.slice(0, 3)),
    makePledge('g', 'collected', LONG, many),
    makePledge('h', 'released', HINDI, many.slice(0, 2)),
    makePledge('i', 'cancelled', LONG, [{ item: 'Donaudampfschifffahrtsgesellschaft', quantity: 1 }]),
  ]);

  for (const width of [320, 768, 960, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, 'donations');
    await page.getByRole('button', { name: 'Show it' }).click();
    await expect(page.getByText('Not completed', { exact: true })).toBeVisible();
    await showMissed(page).click();
    await expect(missedOf(page)).toHaveCount(2);
    await settle(page);
    expect.soft(await findSqueezed(page), `${width}px`).toEqual([]);

    // Both groups of every row: beside each other, with room between them
    const rows = page.locator('main ul:not(:has(ol)) > li');
    await expect(rows).toHaveCount(5 + 3);
    const gaps = await rows.evaluateAll((all) => all.map(({ children: [left, right] }) => {
      const [one, other] = [left, right].map((group) => group.getBoundingClientRect());
      return { isBeside: other.top < one.bottom, gap: Math.round(other.left - one.right) };
    }));
    for (const { isBeside, gap } of gaps) {
      expect.soft(isBeside, `${width}px`).toBe(true);
      expect.soft(gap, `${width}px`).toBeGreaterThanOrEqual(24);
    }
  }

  // The same with text of twice the size, see the last test
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, 'donations');
    await page.getByRole('button', { name: 'Show it' }).click();
    await showMissed(page).click();
    await settle(page);
    expect.soft(await findSqueezed(page), `${width}px, text at 200%`).toEqual([]);
  }
});

test('the rows have room, and only a thin line between them', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Asha Rao');
  await answerWith(page, ['a', 'b', 'c'].map((id) => makeDonation(id, 'captured')), [
    { ...makeDonation('d', 'collected'), items: [{ item: 'Rice', quantity: 2 }] },
  ]);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, 'donations');
    const look = await donationsOf(page).evaluateAll((rows) => {
      const sample = document.body.appendChild(document.createElement('i'));
      sample.style.color = 'var(--border)';
      const line = getComputedStyle(sample).color;
      sample.remove();
      return rows.map((row) => {
        const style = getComputedStyle(row);
        const distances = [...row.children].map((group) => {
          const [one, other] = [group.firstElementChild, group.lastElementChild];
          return Math.round(other.getBoundingClientRect().top - one.getBoundingClientRect().bottom);
        });
        return {
          padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].join(' '),
          background: style.backgroundColor,
          below: style.borderBottomWidth === '0px' ? 'nothing'
            : `${style.borderBottomWidth} ${style.borderBottomColor === line ? 'line' : 'other'}`,
          distances,
        };
      });
    });
    const row = { padding: '18px 0px 18px 0px', background: 'rgba(0, 0, 0, 0)', distances: [6, 6] };
    expect(look).toEqual([
      { ...row, below: '1px line' }, { ...row, below: '1px line' }, { ...row, below: 'nothing' },
    ]);
  }
});

const makePledges = (count, status) => Array.from({ length: count }, (_, i) => ({
  ...makeDonation(`${status}-${i}`, status), items: [{ item: 'Rice', quantity: i + 1, unit: 'kg' }],
}));

test('money and goods are two panels, beside each other where there is room', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Asha Rao');
  await answerWith(page,
    Array.from({ length: 7 }, (_, i) => makeDonation(`d${i}`, 'captured')),
    [...makePledges(6, 'collected'), ...makePledges(1, 'pledged')]);
  const panels = ['Money', 'Goods'].map((name) => page.getByRole('region', { name, exact: true }));

  for (const width of [320, 768, 959, 960, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, 'donations');
    const [money, goods] = await Promise.all(panels.map((one) => one.boundingBox()));
    expect(goods.width, `${width}px`).toBeCloseTo(money.width, 0);
    if (width < 960) {
      expect(goods.x, `${width}px`).toBe(money.x);
      expect(goods.y - (money.y + money.height), `${width}px`).toBeCloseTo(28, 0);
    } else {
      expect(goods.y, `${width}px`).toBe(money.y);
      expect(goods.x - (money.x + money.width), `${width}px`).toBeCloseTo(28, 0);
    }
    for (const panelOf of panels) {
      expect(await panelOf.evaluate((box) => {
        const sample = document.body.appendChild(document.createElement('i'));
        sample.style.cssText = 'color: var(--border); background: var(--card)';
        const { color: line, backgroundColor: card } = getComputedStyle(sample);
        const style = getComputedStyle(box);
        const look = {
          padding: style.padding, border: style.borderWidth,
          isLine: style.borderColor === line, isCard: style.backgroundColor === card,
          isRound: parseFloat(style.borderRadius) > 0,
          // No box inside the box
          boxes: [...box.querySelectorAll('ul, li')].filter((one) => {
            const { borderLeftWidth, backgroundColor } = getComputedStyle(one);
            return borderLeftWidth !== '0px' || !/, 0\)$/.test(backgroundColor);
          }).length,
        };
        sample.remove();
        return look;
      }), `${width}px`).toEqual({
        padding: width < 768 ? '16px' : '24px', border: '1px',
        isLine: true, isCard: true, isRound: true, boxes: 0,
      });
    }
  }

  // Those that wait come first. How a list opens is in openedList.spec.js
  await expect(partsOf(page)).toHaveText([WAITING, 'Collected']);
});

/** An amount has the colour of what happened to the payment, and this is the word for it. */
const AMOUNTS = [
  ['Paid', '--success'], ['Pending', '--warning'], ['Refunded', '--muted-foreground'],
  ['Failed', '--destructive'], ['Not completed', '--destructive'],
];

test('the amounts and headings stand out, and every status can be read', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Asha Rao');
  const money = ['captured', 'refunded', 'failed'].map((status, i) => makeDonation(`d${i}`, status));
  money.push(makeDonation('d3', 'created', { createdAt: new Date() })); // may still be under way
  const goods = ['pledged', 'collected', 'released', 'cancelled'].flatMap((status) => makePledges(1, status));
  await answerWith(page, [
    ...money, ...[4, 5].map((i) => makeDonation(`d${i}`, 'captured')), makeDonation('d6', 'created'),
  ], goods);

  /** The size, weight, colour and underline of a text, and its contrast with the panel. */
  const lookOf = (locator) => locator.evaluate((element) => {
    const { fontSize, lineHeight, fontWeight, color, textDecorationLine } = getComputedStyle(element);
    const panel = getComputedStyle(element.closest('section')).backgroundColor;
    const lightness = (rgb) => {
      const [r, g, b] = rgb.match(/[\d.]+/g).map((part) => {
        const value = part / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [dark, light] = [color, panel].map(lightness).sort((a, b) => a - b);
    const sample = element.closest('section').appendChild(document.createElement('i'));
    const token = ['--foreground', '--muted-foreground', '--success', '--warning', '--destructive'].find((name) => {
      sample.style.color = `var(${name})`;
      return getComputedStyle(sample).color === color;
    });
    sample.remove();
    return {
      text: [fontSize, lineHeight, fontWeight === '400' ? 'normal' : 'bold', token].join(' ')
        + (textDecorationLine === 'underline' ? ' underlined' : ''),
      contrast: (light + 0.05) / (dark + 0.05),
    };
  });

  const [moneyPanel, goodsPanel] = ['Money', 'Goods'].map((name) => page.getByRole('region', { name, exact: true }));
  const rowOf = (status) => goodsPanel.getByRole('listitem').filter({ hasText: status }).last();
  const NAME = '17px 25px normal --foreground';
  const LINK = '16px 23px normal --foreground underlined';
  const texts = [
    [moneyPanel.getByRole('heading', { name: 'Money' }), '25px 31px bold --foreground'],
    [goodsPanel.getByRole('heading', { name: 'Goods' }), '25px 31px bold --foreground'],
    [goodsPanel.getByRole('heading', { name: 'Waiting to be collected' }), '17px 25px bold --foreground'],
    [goodsPanel.getByRole('heading', { name: 'Collected', exact: true }), '17px 25px bold --foreground'],
    [donationsOf(page).first().getByRole('link').first(), NAME],
    [rowOf('Collected').getByRole('paragraph').first(), NAME],
    [moneyPanel.getByText('donated in total').locator('strong'), '16px 23px bold --foreground'],
    [donationsOf(page).first().getByRole('link', { name: /^Get receipt/ }), LINK],
    [rowOf('Collected').getByRole('link', { name: /^Get receipt/ }), LINK],
    [moneyPanel.getByRole('button', { name: /^Show all/ }), LINK],
    [moneyPanel.getByRole('button', { name: 'Show it' }), LINK],
    [goodsPanel.getByRole('heading', { level: 5 }).getByRole('link'), LINK],
    [goodsPanel.locator('h5 + p'), '16px 23px bold --foreground'],
    // The details
    [donationsOf(page).first().getByText(longDate(LONG_AGO)), '16px 23px normal --muted-foreground'],
    [rowOf('Collected').getByRole('link').first(), '16px 23px normal --muted-foreground'],
    // The statuses
    [moneyPanel.getByText('Refunded', { exact: true }), '16px 23px normal --muted-foreground'],
    [moneyPanel.getByText('Failed', { exact: true }), '16px 23px normal --destructive'],
    [moneyPanel.getByText('Pending', { exact: true }), '16px 23px normal --warning'],
    [rowOf('Collected').getByText('Collected', { exact: true }), '16px 23px normal --success'],
    [rowOf('Released').getByText('Released', { exact: true }), '16px 23px normal --destructive'],
    [rowOf('Cancelled').getByText('Cancelled', { exact: true }), '16px 23px normal --destructive'],
    [goodsPanel.getByText("2 pledges weren't collected."), '16px 23px normal --muted-foreground'],
    [goodsPanel.getByRole('button', { name: 'Hide them' }), LINK],
  ];
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await open(page, 'donations');
    await showMissed(page).click();
    await settle(page);
    for (const [locator, expected] of texts) {
      const { text, contrast } = await lookOf(locator);
      expect.soft(text, `${colorScheme}, ${locator}`).toBe(expected);
      expect.soft(contrast, `${colorScheme}, ${locator}`).toBeGreaterThanOrEqual(4.5);
    }

    await moneyPanel.getByRole('button', { name: 'Show it' }).click();
    for (const [label, token] of AMOUNTS) {
      const row = moneyPanel.getByRole('listitem').filter({ has: page.getByText(label, { exact: true }) }).first();
      const amount = row.getByText('₹500', { exact: true });
      const { text, contrast } = await lookOf(amount);
      expect.soft(text, `${colorScheme}, ${label}`).toBe(`19px 25px bold ${token}`);
      expect.soft(contrast, `${colorScheme}, ${label}`).toBeGreaterThanOrEqual(4.5);
    }
    // The word stays grey below its red amount
    expect((await lookOf(moneyPanel.getByText('Not completed', { exact: true }))).text)
      .toBe('16px 23px normal --muted-foreground');
  }
  // The total is beside its heading, also on the smallest phone
  await page.setViewportSize({ width: 320, height: 900 });
  const total = await moneyPanel.getByText('donated in total').boundingBox();
  const title = await moneyPanel.getByRole('heading', { name: 'Money' }).boundingBox();
  expect(total.y).toBeLessThan(title.y + title.height / 2);

  await moneyPanel.getByRole('button', { name: /^Show all/ }).click();
  expect((await lookOf(moneyPanel.getByRole('button', { name: /^Show fewer/ }))).text).toBe(LINK);
});

test('in the list of the organiser, a payment that was not completed stays neutral', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Accountant', 'Ledgers for the clinic', 'fundraising', { amountNeeded: 1000 },
  );
  await creator.route(`**/api/campaign/${campaign.slug}/donations`, (route) => route.fulfill({
    json: { status: 'success', data: { donations: ['created', 'captured'].map((status) => makeDonation(status, status)) } },
  }));
  await open(creator, 'campaigns');
  await creator.getByRole('button', { name: `Manage ${campaign.title}` }).click();
  const manage = panel(creator, campaign.title);
  const colorsOf = (locator) => locator.evaluate((element) => {
    const { color, backgroundColor } = getComputedStyle(element);
    const sample = document.body.appendChild(document.createElement('i'));
    const read = (token) => {
      sample.style.color = `var(${token})`;
      return getComputedStyle(sample).color;
    };
    const isNeutral = color === read('--foreground') && backgroundColor === read('--muted');
    const isPlain = color === read('--foreground');
    sample.remove();
    return { isNeutral, isPlain };
  });
  expect((await colorsOf(manage.getByText('Not completed', { exact: true }))).isNeutral).toBe(true);
  const amounts = manage.getByText('₹500', { exact: true });
  await expect(amounts).toHaveCount(3); // the total, and both of them
  for (const amount of await amounts.all()) expect((await colorsOf(amount)).isPlain).toBe(true);
});

test('the pledges that wait are small, but easy to hit and to read', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Asha Rao');
  const [one, other] = makePledges(2, 'pledged');
  one.campaign = { ...one.campaign, title: LONG };
  for (const pledge of [one, other]) pledge.preferredCollectionDate = LONG_AGO;
  await answerWith(page, [], [one, other, ...makePledges(1, 'collected')]);

  const measure = () => goodsOf(page).evaluate((panel) => {
    const round = (number) => Math.round(number * 10) / 10;
    const boxOf = (element) => element.getBoundingClientRect();
    const middle = ({ left, right, top, bottom }) => [(left + right) / 2, (top + bottom) / 2];
    const fontOf = (element) => parseFloat(getComputedStyle(element).fontSize);
    const rem = fontOf(document.documentElement) / 16;
    // In pixels at the usual text size
    const between = (above, below) => round((boxOf(below).top - boxOf(above).bottom) / rem);
    const finished = [...panel.querySelectorAll('h4')].at(-1);

    const links = [...panel.querySelectorAll('a')].map((link) => {
      const { left, right, top, bottom } = boxOf(link);
      const around = getComputedStyle(link, '::after').position === 'absolute' ? 10 * rem : 0;
      return { left, right, top: top - around, bottom: bottom + around };
    });
    const pledges = [...panel.querySelectorAll('li:has(> div ol)')].map((pledge) => {
      const [campaign, items, track, button] = ['h5', 'h5 + p', 'ol', 'button'].map((name) => pledge.querySelector(name));
      const [first, day, last] = track.children;
      const [circle, goal] = [first, last].map((point) => point.firstElementChild);
      const line = getComputedStyle(day, '::before');
      const start = { x: boxOf(day).left + parseFloat(line.left), y: boxOf(day).top + parseFloat(line.top) };
      const end = { x: start.x + parseFloat(line.width), y: start.y + parseFloat(line.height) };
      const isUpright = parseFloat(line.height) > parseFloat(line.width);
      const [from, to] = [boxOf(circle), boxOf(goal)];

      const target = boxOf(button);
      const extra = (parseFloat(getComputedStyle(button, '::after').height) - target.height) / 2;
      const area = { left: target.left, right: target.right, top: target.top - extra, bottom: target.bottom + extra };
      const [x] = middle(target);
      return {
        isUpright,
        circles: [from, to].map(({ width, height }) => [round(width / rem), round(height / rem)]),
        isCheckCentred: middle(boxOf(circle.querySelector('svg')))
          .every((place, i) => Math.abs(place - middle(from)[i]) < 0.6),
        isLineCentred: Math.abs(isUpright
          ? (start.x + end.x) / 2 - middle(from)[0] : (start.y + end.y) / 2 - middle(from)[1]) < 0.6,
        // From one circle to the other, without a hole
        isLineWhole: isUpright ? start.y <= from.bottom + 1 && end.y >= to.top - 1
          : start.x <= from.right + 1.5 * rem && end.x >= to.left - 1.5 * rem,
        isSameText: fontOf(campaign) === fontOf(items),
        // An upright track has its labels beside the circles
        spaces: [between(campaign, items), between(items, track), isUpright ? 2 : between(circle, first.lastElementChild),
          between(track, button), between(button, pledge.lastElementChild)],
        button: [round(target.height / rem), round(fontOf(button) / rem)],
        note: round(fontOf(pledge.lastElementChild) / rem),
        isEasyToHit: area.bottom - area.top >= 44
          && [area.top + 1, area.bottom - 1].every((y) => document.elementFromPoint(x, y)?.closest('button') === button),
        overlaps: links.filter((link) => link.left < area.right && link.right > area.left
          && link.top < area.bottom && link.bottom > area.top).length,
      };
    });
    const texts = [...panel.querySelectorAll('*')].filter((element) =>
      [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.data.trim()));
    return {
      pledges,
      aboveFinished: round((boxOf(finished).top + parseFloat(getComputedStyle(finished).paddingTop)
        - boxOf(finished).top) / rem),
      smallest: round(Math.min(...texts.map(fontOf)) / rem),
    };
  });

  const expected = (isUpright) => ({
    pledges: Array(2).fill({
      isUpright, circles: [[22, 22], [22, 22]], isCheckCentred: true, isLineCentred: true, isLineWhole: true,
      isSameText: true, spaces: [2, 8, 2, 9, 8], button: [30, 14], note: 14, isEasyToHit: true, overlaps: 0,
    }),
    aboveFinished: 20,
    smallest: 14,
  });
  const check = async (width, isUpright, name) => {
    await page.setViewportSize({ width, height: 5000 });
    await open(page, 'donations');
    await settle(page);
    expect.soft(await measure(), name).toEqual(expected(isUpright));
  };
  for (const width of [320, 768, 960, 1440]) await check(width, false, `${width}px`);
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
  await check(768, false, '768px, text at 200%');
  await check(320, true, '320px, text at 200%');
});

test('an empty part keeps its panel, and an older collected pledge says when it was pledged', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Beginner');
  await open(page, 'donations');
  for (const [name, title, link] of [
    ['Money', "You haven't donated money yet", 'Find a fundraiser'],
    ['Goods', "You haven't pledged goods yet", 'See who needs what you have'],
  ]) {
    const part = page.getByRole('region', { name, exact: true });
    await expect(part).toHaveCSS('border-top-width', '1px');
    await expect(part.getByText(title)).toBeVisible();
    await expect(part.getByRole('link', { name: link })).toBeVisible();
  }

  const [early, late] = makePledges(2, 'collected');
  await answerWith(page, [], [early, { ...late, collectedAt: '2026-02-03T06:30:00.000Z' }]);
  await open(page, 'donations');
  await expect(collectedOf(page).nth(0)).toContainText('Books for collected-0, Pledged 5 January 2026');
  await expect(collectedOf(page).nth(1)).toContainText('Books for collected-1, Collected 3 February 2026');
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
  const { page, other, drive } = await openBusy(openAs);
  await finishSome({ page, other });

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
          // Large enough for a finger, with the area around it that can be hit too
          small: innerWidth < 768 ? all.filter((one) =>
            one.matches('[data-slot="button"], [data-slot="menu-trigger"], [role="tab"], [role="combobox"]')
            && isShown(one) && Math.max(one.getBoundingClientRect().height,
              parseFloat(getComputedStyle(one, '::after').height) || 0) < 44).length : 0,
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
  const { page, other, drive } = await openBusy(openAs);
  await finishSome({ page, other });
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
