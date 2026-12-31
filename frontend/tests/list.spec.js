import {
  API, createCampaign, donate, DRIVE, expect, makeEvent, moderate, OLDEST_FIRST, openApproved,
  openNewcomer, test, typeButton,
} from './helpers.js';

// The list of campaigns, its filters, and what it shares with the campaign page

const PHONE = { width: 360, height: 740 };
const cards = (page) => page.getByRole('article');
const cardOf = (page, { title }) => cards(page).filter({ hasText: title });

/** Let the answers of an address wait. Returns the function that lets them go. */
async function hold(page, address) {
  let letGo;
  const isAllowed = new Promise((resolve) => { letGo = resolve; });
  await page.route(address, async (route) => {
    await isAllowed;
    await route.continue();
  });
  return letGo;
}

const expectNothingTooWide = (page) =>
  expect
    .poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBeLessThanOrEqual(0);

test('every filter works with the keyboard', async ({ openAs }) => {
  const page = await openAs();
  await page.goto(OLDEST_FIRST);
  await expect(cards(page).first()).toBeVisible();
  const status = page.getByRole('region', { name: 'All campaigns' }).getByRole('status');
  const category = page.getByLabel('Filter by category');

  await typeButton(page, 'Goods Donation').press('Space');
  await expect(page).toHaveURL(/type=goods-donation/);
  await expect(typeButton(page, 'Goods Donation')).toHaveAttribute('aria-pressed', 'true');

  await category.press('Enter');
  const education = page.getByRole('option', { name: 'Education' });
  await expect(education).toBeVisible();
  await page.keyboard.type('Educ');
  await expect(education).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/category=education/);
  await expect(category).toBeFocused();
  await expect(category).toContainText('Education');

  // Removing one keeps the others, and the focus goes to the number of results
  const chosen = page.getByRole('list', { name: 'Chosen filters' });
  await chosen.getByRole('button', { name: 'Remove filter Education' }).press('Enter');
  await expect(page).not.toHaveURL(/category/);
  await expect(page).toHaveURL(/type=goods-donation/);
  await expect(status).toBeFocused();
  await expect(status).toHaveText(/^\d+ campaigns?$/);

  // Pressing the chosen type again takes it back
  await typeButton(page, 'Goods Donation').press('Enter');
  await expect(page).not.toHaveURL(/type/);
  await expect(typeButton(page, 'Goods Donation')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
});

/** Answer the question for all tags with these. */
const answerTags = (page, tags) =>
  page.route('**/api/campaign/tags', (route) => route.fulfill({
    headers: {
      'Access-Control-Allow-Origin': new URL(page.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
    },
    json: { status: 'success', data: { tags: tags.map((tag) => ({ tag, count: 1 })) } },
  }));

test('on a computer the type is one control, above quiet menus', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  await answerTags(page, ['winter-relief']);
  const type = page.getByRole('main').getByRole('group', { name: 'Type' });
  const nearMe = page.getByRole('button', { name: 'Near me' });
  const status = page.getByRole('region', { name: 'All campaigns' }).getByRole('status');
  const [category, tag, sort] = ['Filter by category', 'Filter by tag', 'Sort campaigns']
    .map((name) => page.getByLabel(name));
  const boxOf = (part) => part.boundingBox();

  for (const width of [960, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/campaigns');
    await expect(cards(page).first()).toBeVisible();
    await expect(type.getByRole('button')).toHaveText(
      ['All', 'Fundraising', 'Participation', 'Goods Donation', 'Community Drive']);
    await expect(typeButton(page, 'All').locator('svg')).toHaveCount(0);
    await expect(type.locator('svg[aria-hidden=true]')).toHaveCount(4);
    await expect(type.getByRole('button', { pressed: true })).toHaveText('All');
    await expect(tag).toBeVisible();

    // The first row: as high as each other, from edge to edge
    const [control, near, grid] = await Promise.all(
      [type, nearMe, page.locator('.campaigns-grid')].map(boxOf));
    expect([control.height, near.height], `${width}px`).toEqual([44, 44]);
    expect(near.y).toBe(control.y);
    expect(control.x).toBe(grid.x);
    expect(near.x + near.width).toBeCloseTo(grid.x + grid.width, 0);

    // The second: 24px below, 16px between the menus, the last arrow above the
    // edge of the cards
    const menus = await Promise.all([category, tag, sort].map(boxOf));
    const count = await boxOf(status);
    for (const menu of menus) {
      expect(menu.height, `${width}px`).toBe(44);
      expect(Math.round(menu.y - control.y - control.height), `${width}px`).toBe(24);
    }
    expect(Math.round(menus[1].x - menus[0].x - menus[0].width)).toBe(16);
    expect(Math.round(menus[2].x - menus[1].x - menus[1].width)).toBe(16);
    expect(Math.round(menus[2].x + menus[2].width - 8)).toBe(Math.round(grid.x + grid.width));
    expect(count.x).toBe(grid.x);
    expect(Math.abs(count.y + count.height / 2 - menus[0].y - 22)).toBeLessThanOrEqual(1);
    await expectNothingTooWide(page);
  }

  // One outline around all, and none around a menu
  expect(await type.evaluate((element) => {
    const { borderTopWidth, borderTopLeftRadius } = getComputedStyle(element, '::after');
    return [borderTopWidth, borderTopLeftRadius];
  })).toEqual([expect.stringMatching(/^1(\.5)?px$/), '10px']);
  for (const part of [...await type.getByRole('button').all(), category, tag, sort]) {
    await expect(part).toHaveCSS('border-top-width', '0px');
  }
  for (const menu of [category, tag, sort]) {
    await expect(menu).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(menu).toHaveCSS('font-weight', '400');
  }
  await category.hover();
  await expect(category).toHaveCSS('background-color', 'rgb(236, 231, 234)');
  await page.keyboard.press('Tab');
  await category.focus();
  await expect(category).toHaveCSS('outline-width', '2px');

  // Choosing moves nothing in the first row
  const goods = typeButton(page, 'Goods Donation');
  await expect(goods).toHaveCSS('font-weight', '400');
  await expect(goods).toHaveCSS('color', 'rgb(100, 87, 96)');
  const places = await Promise.all((await type.getByRole('button').all()).map(boxOf));
  await goods.click();
  await expect(page).toHaveURL('/campaigns?type=goods-donation');
  await expect(goods).toHaveCSS('font-weight', '600');
  await expect(goods).toHaveCSS('color', 'rgb(35, 26, 32)');
  await page.mouse.move(0, 0);
  await expect(goods).toHaveCSS('background-color', 'rgb(236, 231, 234)');
  expect(await Promise.all((await type.getByRole('button').all()).map(boxOf))).toEqual(places);

  // A chosen category is semibold, and its chip is in the same row
  await category.press('Enter');
  await page.getByRole('option', { name: 'Education' }).click();
  await expect(category).toHaveCSS('font-weight', '600');
  await expect(tag).toHaveCSS('font-weight', '400');
  const chips = page.getByRole('list', { name: 'Chosen filters' });
  await expect(chips.getByRole('listitem')).toHaveText(['Education']);
  const [row, chosen] = await Promise.all([category, chips].map(boxOf));
  expect(chosen.y + chosen.height / 2).toBe(row.y + row.height / 2);

  // "All" only takes back the type, and pressed again it changes nothing
  const all = typeButton(page, 'All');
  await all.press('Enter');
  await expect(page).toHaveURL('/campaigns?category=education');
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/campaigns?category=education&sort=title');
  await expect(cards(page).first()).toBeVisible();
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL('/campaigns?category=education&sort=title');
});

const LONG_TAG = 'winter-relief-for-flood-family';
const inTheMiddle = ({ y, height }) => Math.round(y + height / 2);
const endOf = ({ x, width }) => Math.round(x + width);

test('the chosen filters are next to the number, and move nothing', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  await answerTags(page, ['winter-relief', LONG_TAG]);
  const region = page.getByRole('region', { name: 'All campaigns' });
  const status = region.getByRole('status');
  const chip = (name) => region.getByRole('button', { name: `Remove filter ${name}`, exact: true });
  const clear = region.getByRole('button', { name: 'Clear filters' });
  const [category, sort] = ['Filter by category', 'Sort campaigns'].map((name) => page.getByLabel(name));
  const list = page.locator('.campaigns-grid');
  const boxOf = (part) => part.boundingBox();

  // As many campaigns as this, when it isn't null
  let total = null;
  let isAllowed = Promise.resolve();
  await page.route('**/api/campaign?*', async (route) => {
    const url = new URL(route.request().url());
    url.searchParams.delete('category');
    url.searchParams.delete('tags');
    const response = await route.fetch({ url: url.href });
    const json = await response.json();
    await isAllowed;
    await route.fulfill({ response, json: { ...json, total: total ?? json.total } });
  });

  for (const width of [960, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    total = null;
    await page.goto('/campaigns');
    await expect(cards(page).first()).toBeVisible();
    const top = (await boxOf(list)).y;

    // One filter, then two
    for (const [address, names] of [
      ['/campaigns?category=education', ['Education']],
      ['/campaigns?category=education&tag=winter-relief', ['Education', '#winter-relief']],
    ]) {
      total = 888;
      await page.goto(address);
      await expect(status).toHaveText('888 campaigns');
      const at = `${width}px, ${address}`;
      const [number, last, menu, end, ...chips] = await Promise.all(
        [status, clear, category, sort, ...names.map(chip)].map(boxOf));
      // 16px after the number, which has some room to spare, 8px between chips
      expect(Math.round(chips[0].x) - endOf(number), at).toBeGreaterThanOrEqual(16);
      expect(Math.round(chips[0].x) - endOf(number), at).toBeLessThanOrEqual(18);
      if (chips[1]) expect(Math.round(chips[1].x) - endOf(chips[0]), at).toBe(8);
      // The words of the link start 4px after its box
      expect(Math.round(last.x) + 4 - endOf(chips.at(-1)), at).toBe(16);
      for (const part of [last, menu, end, ...chips]) {
        expect(Math.abs(inTheMiddle(part) - inTheMiddle(number)), at).toBeLessThanOrEqual(1);
      }
      expect((await boxOf(list)).y, at).toBe(top);
      await expectNothingTooWide(page);
    }

    // The number of digits moves no chip, and neither does loading
    const { x } = await boxOf(chip('Education'));
    total = 1;
    let letGo;
    isAllowed = new Promise((resolve) => { letGo = resolve; });
    await page.goto('/campaigns?category=education&tag=winter-relief');
    await expect(status).toHaveText('Loading campaigns…');
    expect((await boxOf(chip('Education'))).x, `${width}px, loading`).toBe(x);
    letGo();
    await expect(status).toHaveText('1 campaign');
    expect((await boxOf(chip('Education'))).x, `${width}px, one digit`).toBe(x);

    // A long tag is cut off, but not for screen readers. Without room for it, the
    // chips go below the number, and the menus stay where they are
    const { y, ...before } = await boxOf(sort);
    await page.goto(`/campaigns?category=education&tag=${LONG_TAG}`);
    await expect(status).toHaveText('1 campaign');
    const long = chip(`#${LONG_TAG}`);
    await expect(long).toBeVisible();
    const [number, first, cut, link, menu] = await Promise.all(
      [status, chip('Education'), long, clear, sort].map(boxOf));
    expect(cut.width).toBe(200);
    await expect(long.locator('.truncate')).toHaveCSS('text-overflow', 'ellipsis');
    expect(menu).toEqual({ y, ...before });
    expect(inTheMiddle(first)).toBe(inTheMiddle(cut));
    expect(inTheMiddle(link)).toBe(inTheMiddle(cut));
    if (width === 960) {
      expect(first.x).toBe(number.x);
      expect(first.y).toBeGreaterThanOrEqual(menu.y + menu.height);
    } else {
      expect(Math.abs(inTheMiddle(first) - inTheMiddle(number))).toBeLessThanOrEqual(1);
      expect((await boxOf(list)).y).toBe(top);
    }
    await expectNothingTooWide(page);
  }
});

test('after a chip is removed, the next one has the focus', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: 79.0882, latitude: 21.1458 });
  const chip = (name) => page.getByRole('button', { name: `Remove filter ${name}` });
  const statusOf = (region) => page.getByRole('region', { name: region }).getByRole('status');

  for (const isNear of [false, true]) {
    const status = statusOf(isNear ? 'Campaigns near you' : 'All campaigns');
    const open = async () => {
      await page.goto('/campaigns?category=education&tag=winter-relief');
      if (isNear) await page.getByRole('button', { name: 'Near me' }).click();
      await expect(status).toHaveText(isNear ? /within 25 km$/ : /^\d+ campaigns?$/);
    };
    await open();

    // From the last one there is no next
    await chip('#winter-relief').press('Enter');
    await expect(chip('#winter-relief')).toHaveCount(0);
    await expect(status).toBeFocused();

    await open();
    await chip('Education').press('Space');
    await expect(chip('Education')).toHaveCount(0);
    await expect(page).not.toHaveURL(/category/);
    await expect(chip('#winter-relief')).toBeFocused();
    await expect(chip('#winter-relief')).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('list', { name: 'Chosen filters' })).toHaveCount(0);
    await expect(status).toBeFocused();
  }

  // On a phone it is the number, as before
  await page.setViewportSize(PHONE);
  await page.goto('/campaigns?category=education&tag=winter-relief');
  await chip('Education').press('Enter');
  await expect(chip('Education')).toHaveCount(0);
  await expect(statusOf('All campaigns')).toBeFocused();
});

test('near me has the chosen filters next to the number too', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  await answerTags(page, ['winter-relief']);
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: 79.0882, latitude: 21.1458 });
  await page.goto('/campaigns');
  await page.getByRole('button', { name: 'Near me' }).click();
  const region = page.getByRole('region', { name: 'Campaigns near you' });
  const status = region.getByRole('status');
  const list = region.locator('.dims-while-busy');
  const category = page.getByLabel('Filter by category');
  const boxOf = (part) => part.boundingBox();

  for (const width of [960, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(status).toHaveText(/within 25 km$/);
    const top = (await boxOf(list)).y;
    await category.click();
    await page.getByRole('option', { name: 'Education' }).click();
    const chip = region.getByRole('button', { name: 'Remove filter Education' });
    await expect(chip).toBeVisible();
    await expect(list).toBeVisible();
    const [number, chosen, menu, distance] = await Promise.all(
      [status, chip, category, page.getByLabel('Distance')].map(boxOf));
    expect(Math.abs(inTheMiddle(chosen) - inTheMiddle(number)), `${width}px`).toBeLessThanOrEqual(1);
    expect(chosen.x).toBeGreaterThanOrEqual(number.x + 272 + 16);
    expect(distance.y).toBe(menu.y);
    // On a narrow window the menus always have a row of their own
    if (width === 960) expect(menu.y).toBeGreaterThanOrEqual(chosen.y + chosen.height);
    else expect(inTheMiddle(menu)).toBe(inTheMiddle(chosen));
    expect((await boxOf(list)).y, `${width}px`).toBe(top);
    await expectNothingTooWide(page);
    await chip.click();
    await expect(chip).toHaveCount(0);
  }
});

test('the filter for tags is only there when a campaign has one', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  const tag = page.getByLabel('Filter by tag');
  const filters = page.getByRole('button', { name: /^Filters/ });
  let hasTag = false;
  await page.route('**/api/campaign/tags', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response, json: { status: 'success', data: { tags: hasTag ? [{ tag: 'books', count: 1 }] : [] } },
    });
  });

  for (const { width, height } of [{ width: 1280, height: 800 }, PHONE]) {
    const isPhone = width === PHONE.width;
    await page.setViewportSize({ width, height });
    for (const [address, tagged, isThere] of [
      ['/campaigns', false, false],
      ['/campaigns', true, true],
      ['/campaigns?tag=from-an-old-link', false, true],
    ]) {
      hasTag = tagged;
      const answered = page.waitForResponse('**/api/campaign/tags');
      await page.goto(address);
      await answered;
      if (isPhone) await filters.click();
      await expect(page.getByLabel('Filter by category')).toBeVisible();
      await expect(tag, `${width}px, ${address}, ${tagged}`).toHaveCount(isThere ? 1 : 0);
    }
    await expect(tag).toContainText('#from-an-old-link');
  }
});

test('near me has the same quiet menus, also before there is a place', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  await answerTags(page, ['winter-relief']);
  await page.goto('/campaigns?near=1');
  await expect(page.getByRole('heading', { name: 'Where do you want to help?' })).toBeVisible();
  const category = page.getByLabel('Filter by category');
  await category.click();
  await page.getByRole('option', { name: 'Community Development' }).click();
  await expect(page).toHaveURL('/campaigns?near=1&category=community-development');
  await expect(page.getByLabel('Sort campaigns')).toHaveCount(0);

  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: 79.0882, latitude: 21.1458 });
  await page.getByRole('button', { name: 'Use my location' }).click();
  const distance = page.getByLabel('Distance');
  const status = page.getByRole('region', { name: 'Campaigns near you' }).getByRole('status');
  await expect(status).toContainText('within 25 km');
  for (const [width, isOneRow] of [[1280, true], [960, false]]) {
    await page.setViewportSize({ width, height: 800 });
    const [count, first, last, showAll, type] = await Promise.all([
      status, category, distance, page.getByRole('button', { name: 'Show all campaigns' }),
      page.getByRole('main').getByRole('group', { name: 'Type' }),
    ].map((part) => part.boundingBox()));
    expect([first.height, last.height, showAll.height]).toEqual([44, 44, 44]);
    expect(showAll.y, `${width}px`).toBe(type.y);
    expect(last.y, `${width}px`).toBe(first.y);
    if (isOneRow) {
      expect(first.x).toBeGreaterThan(count.x + count.width);
    } else {
      // Below the number, and in line with it
      expect(first.y).toBeGreaterThanOrEqual(count.y + count.height);
      expect(first.x + 8).toBe(count.x);
    }
    await expect(distance).toHaveCSS('border-top-width', '0px');
    await expectNothingTooWide(page);
  }
});

test('on a phone the filters are in a drawer', async ({ openAs }) => {
  const page = await openAs();
  await page.setViewportSize(PHONE);
  await page.goto(OLDEST_FIRST);
  await expect(cards(page).first()).toBeVisible();
  await expectNothingTooWide(page);

  const trigger = page.getByRole('button', { name: /^Filters/ });
  const drawer = page.getByRole('dialog', { name: 'Filters' });
  await trigger.press('Enter');
  await expect(drawer).toBeVisible();

  // Every word is inside its button
  for (const each of await drawer.getByRole('group', { name: 'Type' }).getByRole('button').all()) {
    expect(await each.evaluate((button) => button.scrollWidth - button.clientWidth)).toBe(0);
    expect((await each.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }

  await typeButton(page, 'Fundraising').press('Space');
  await expect(page).toHaveURL(/type=fundraising/);
  const category = drawer.getByLabel('Filter by category');
  await category.press('Enter');
  await page.keyboard.type('Educ');
  await expect(page.getByRole('option', { name: 'Education' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/category=education/);
  await expect(drawer).toBeVisible();

  // Its button says how many there are, and both ways out lead back
  const show = drawer.getByRole('button', { name: /^Show \d+ campaigns?$/ });
  await show.press('Enter');
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText('Filters (2)');
  await trigger.press('Enter');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  await expectNothingTooWide(page);
});

test('the old results stay until the new ones are there', async ({ openAs }) => {
  const page = await openAs();
  await page.goto(OLDEST_FIRST);
  const books = page.getByRole('link', { name: 'Books for the village' });
  await expect(books).toBeVisible();
  const list = page.locator('.campaigns-grid');

  const letGo = await hold(page, /\/api\/campaign\?.*type=goods-donation/);
  await typeButton(page, 'Goods Donation').click();
  await expect(list).toHaveAttribute('aria-busy', 'true');
  await expect(books).toBeVisible();
  await expect.poll(() => list.evaluate((each) => Number(getComputedStyle(each).opacity)))
    .toBeLessThan(1);

  letGo();
  await expect(books).toBeHidden();
  await expect(page.getByRole('link', { name: 'Rice for the kitchen' })).toBeVisible();
  await expect(list).toHaveAttribute('aria-busy', 'false');
  await expect.poll(() => list.evaluate((each) => Number(getComputedStyle(each).opacity))).toBe(1);
});

test('a card and its marker belong together', async ({ openAs }) => {
  // Far from the campaigns of the other tests
  const { creator, campaign: near, moderator } = await openApproved(
    openAs, 'Two places', 'Fans for the library', 'participation',
    { location: { type: 'Point', coordinates: [76.27, 9.98], address: 'Kochi' } },
  );
  const far = await createCampaign(creator, 'Lamps for the harbour', 'fundraising', {
    location: { type: 'Point', coordinates: [76.35, 10.1], address: 'Aluva' },
  });
  await moderate(moderator, far, 'approve');

  const page = await openAs();
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: 76.27, latitude: 9.97 });
  await page.goto('/campaigns');
  await page.getByRole('button', { name: 'Near me' }).click();

  // Next to a map the photo is too small for the type, so it is in the text
  await expect(cardOf(page, near).getByText('Participation, Education', { exact: true })).toBeVisible();
  await expect(cardOf(page, near).getByText('Participation', { exact: true })).toHaveCount(0);

  const linkOf = ({ title }) => page.getByRole('link', { name: title });
  const markerOf = ({ title }) => page.getByRole('button', { name: title });
  const textColour = await page.evaluate(() => getComputedStyle(document.body).color);
  const expectActive = async (active) => {
    for (const each of [near, far]) {
      const isActive = each === active;
      const marker = expect(markerOf(each));
      const card = expect(cardOf(page, each));
      await (isActive ? marker : marker.not).toHaveClass(/nearby-marker--active/);
      await (isActive ? card : card.not).toHaveCSS('border-top-color', textColour);
    }
  };
  const goAway = () => page.mouse.move(2, 2);
  await expect(markerOf(near)).toBeVisible();
  await goAway();
  await expectActive(null);

  // From the list to the map, by mouse and by keyboard
  await cardOf(page, near).hover();
  await expectActive(near);
  await cardOf(page, far).hover();
  await expectActive(far);
  await goAway();
  await expectActive(null);
  await linkOf(near).focus();
  await expectActive(near);

  // And the other way round
  await markerOf(far).focus();
  await expectActive(far);
  await markerOf(far).blur();
  await expectActive(null);
  await markerOf(near).hover();
  await expectActive(near);
});

test('the type of a campaign is a chip on its photo', async ({ openAs }) => {
  const page = await openAs();
  const card = cardOf(page, { title: 'Rice for the kitchen' });
  const chip = card.getByText('Goods Donation', { exact: true });
  for (const [width, colorScheme, fill, text] of [
    [360, 'light', 'rgb(255, 255, 255)', 'rgb(35, 26, 32)'],
    [768, 'dark', 'rgb(39, 32, 36)', 'rgb(243, 237, 240)'],
    [1280, 'light', 'rgb(255, 255, 255)', 'rgb(35, 26, 32)'],
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ colorScheme });
    await page.goto(OLDEST_FIRST);
    await expect(chip).toHaveCSS('background-color', fill);
    await expect(chip).toHaveCSS('color', text);
    await expect(chip).toHaveCSS('font-size', '14px');
    await expect(chip).toHaveCSS('font-weight', '600');
    await expect(chip).toHaveCSS('border-radius', '10px');
    await expect(chip.locator('svg[aria-hidden=true]')).toHaveCount(1);
    const place = await chip.evaluate((element) => {
      const [own, photo] = [element, element.parentElement].map((part) => part.getBoundingClientRect());
      return [own.height, own.top - photo.top, photo.right - own.right].map(Math.round);
    });
    expect(place, `${width}px`).toEqual([30, 12, 12]);
    // The type isn't there twice
    await expect(card.getByText('Education · Nagpur, Maharashtra', { exact: true })).toBeVisible();
    await expect(card.getByText(/Goods Donation/)).toHaveCount(1);
  }

  // It isn't a link, but the card opens where it is, too. While it does, the
  // type stays where it is, and isn't a part of the photo that moves
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (change) => {
      const transition = start(change);
      window.layers = transition.ready.then(() =>
        document.getAnimations().map(({ effect }) => effect.pseudoElement));
      return transition;
    };
  });
  await expect(card.getByRole('link')).toHaveCount(1);
  const { x, y, width, height } = await chip.boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rice for the kitchen');
  const layers = await page.evaluate(() => window.layers);
  expect(layers).toContain('::view-transition-group(campaign-photo)');
  expect(layers).toContain('::view-transition-old(campaign-type)');
  expect(layers).not.toContain('::view-transition-group(campaign-type)');
});

test('cards in a grid have photos of 16:10, and nothing jumps when they come', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  /** Its photo, or what is there instead of one. */
  const photosIn = (grid) => grid.evaluate((element) =>
    [...element.children]
      .filter((card) => card.offsetWidth > 0)
      .map((card) => card.firstElementChild.getBoundingClientRect())
      .map(({ x, y, width, height }) => ({ x, y: y + window.scrollY, width, height })));
  const expectShape = async (grid, place) => {
    await expect(grid, place).toHaveCSS('column-gap', '24px');
    await expect(grid, place).toHaveCSS('row-gap', '32px');
    const photos = await photosIn(grid);
    for (const { width, height } of photos) expect(width / height, place).toBeCloseTo(1.6, 1);
    return photos;
  };

  for (const [width, columns] of [[360, 1], [768, 2], [1280, 3], [1440, 3]]) {
    await page.setViewportSize({ width, height: 800 });
    // First the skeletons, then the campaigns in the same places
    const letGo = await hold(page, /\/api\/campaign\?/);
    await page.goto(OLDEST_FIRST);
    const loading = page.locator('.campaigns-grid:has([data-slot=skeleton])');
    await expect(loading).toBeVisible();
    const before = await expectShape(loading, `${width}px, loading`);
    letGo();
    await expect(cards(page).first()).toBeVisible();
    await expect(loading).toHaveCount(0);
    const photos = await expectShape(page.locator('.campaigns-grid'), `${width}px`);
    expect(new Set(photos.map(({ x }) => x)).size, `${width}px`).toBe(columns);
    expect(photos.slice(0, columns)).toEqual(before.slice(0, columns));
    await expectNothingTooWide(page);
    await page.unrouteAll({ behavior: 'wait' });

    // On the home page the card at the top keeps its own shape
    await page.goto('/');
    const newest = page.getByRole('region', { name: 'Newest campaigns' });
    await expect(newest.getByRole('article').first()).toBeVisible();
    await expectShape(newest.locator('.campaigns-grid'), `${width}px, home`);
    const top = await cards(page).first().locator('> div').first().boundingBox();
    expect(top.width / top.height).toBeCloseTo(16 / 9, 1);
  }

  // Those that need what somebody has
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: 79.0882, latitude: 21.1458 });
  await page.goto('/give');
  await page.getByLabel('What do you have?').fill('something else');
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByText('Near your location')).toBeVisible();
  await page.getByRole('button', { name: 'Find who needs it' }).click();
  await page.getByRole('button', { name: 'Rice', exact: true }).click();
  await expect(cardOf(page, { title: 'Rice for the kitchen' })).toBeVisible();
  await expectShape(page.locator('.campaigns-grid').first(), 'give');

  // The campaign page has a higher photo. On the way there, both fill the frame
  await page.goto(OLDEST_FIRST);
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (change) => {
      const transition = start(change);
      window.photo = transition.ready.then(() =>
        ['group', 'old', 'new'].map((part) => {
          const { height, objectFit } = getComputedStyle(
            document.documentElement, `::view-transition-${part}(campaign-photo)`);
          return { height: Math.round(parseFloat(height)), objectFit };
        }));
      return transition;
    };
  });
  await page.getByRole('link', { name: 'Rice for the kitchen' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rice for the kitchen');
  const [group, old, next] = await page.evaluate(() => window.photo);
  expect(old).toEqual({ height: group.height, objectFit: 'cover' });
  expect(next).toEqual(old);
});

test('category and place are in one line, and the right end is never cut off', async ({ openAs }) => {
  const LONG = '12 Station Road, near the old vegetable market, Gorakhpur, Uttar Pradesh';
  // [title, fields, its line, is it cut off?, what is at the right end]
  const CASES = [
    ['Short', { category: 'medical', address: 'Lucknow, Uttar Pradesh' },
      'Medical · Lucknow, Uttar Pradesh', false, []],
    ['Without a category', { category: 'other', address: 'Ahmedabad, Gujarat' },
      'Ahmedabad, Gujarat', false, []],
    ['It has ended', { category: 'community-development', address: LONG, status: 'closed' },
      `Community Development · ${LONG}`, true, ['Closed']],
    ['With a distance', { category: 'community-development', address: LONG, distance: 123.4, amountRaised: 200 },
      `Community Development · ${LONG}`, true, ['123 km away']],
  ];
  const campaigns = CASES.map(([title, { address, ...fields }], i) => ({
    _id: `place-${i}`, slug: `place-${i}`, title, type: 'fundraising', status: 'active',
    tags: [], images: [], amountNeeded: 1000, amountRaised: 100,
    location: { type: 'Point', coordinates: [83.37, 26.76], address }, ...fields,
  }));
  const page = await openAs();
  await page.route(/\/api\/campaign(\/nearby$|\?)/, (route) =>
    route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
      json: {
        status: 'success', results: campaigns.length, total: campaigns.length, totalPages: 1,
        data: { campaigns },
      },
    }));
  const pins = page.getByRole('article').locator('svg.lucide-map-pin');

  await page.goto('/campaigns');
  for (const width of [360, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [title, , text, isCut, end] of CASES) {
      const at = `${title}, ${width}px`;
      const card = cardOf(page, { title });
      const line = card.getByText(text, { exact: true });
      await expect(line, at).toBeVisible();
      expect(await card.ariaSnapshot(), at).toContain(text);
      const look = await line.evaluate((element) => {
        const { fontSize, textOverflow } = getComputedStyle(element);
        const card = element.closest('article').getBoundingClientRect();
        const own = element.getBoundingClientRect();
        const next = [...element.parentElement.children].slice(1);
        const last = (next.at(-1) ?? element).getBoundingClientRect();
        return {
          fontSize,
          textOverflow,
          isCut: element.scrollWidth > element.clientWidth,
          height: element.parentElement.offsetHeight,
          end: next.map(({ textContent }) => textContent),
          isEndWhole: next.every((part) =>
            part.scrollWidth <= part.clientWidth || getComputedStyle(part).display === 'inline'),
          // The padding and the outline of the card
          toTheEdge: Math.round(card.right - last.right),
          hasGap: next.length === 0 || next[0].getBoundingClientRect().left - own.right >= 12,
        };
      });
      expect(look, at).toEqual({
        fontSize: '14px', textOverflow: 'ellipsis', isCut, height: 24, end, isEndWhole: true,
        toTheEdge: 17, hasGap: true,
      });
    }
    await expect(pins, `${width}px`).toHaveCount(0);
    await expectNothingTooWide(page);
  }

  // The home page has the same line, also on the card at the top. That is the
  // one furthest along, and its long line doesn't make the page wider
  await page.goto('/');
  for (const width of [1440, 1280, 768, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(cards(page).first(), `${width}px`).toContainText(LONG);
    await expect(cards(page).first().getByRole('heading')).toHaveText('With a distance');
    await expectNothingTooWide(page);
  }
  for (const [title, , text] of CASES) {
    await expect(cardOf(page, { title }).getByText(text, { exact: true }), title).toBeVisible();
  }
  await expect(pins).toHaveCount(0);

  // The narrow row next to the map still has two lines, and the pin
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: 83.37, latitude: 26.76 });
  await page.goto('/campaigns');
  await page.getByRole('button', { name: 'Near me' }).click();
  const row = cardOf(page, { title: 'Without a category' });
  await expect(row.getByText('Fundraising, Other', { exact: true })).toBeVisible();
  await expect(row.getByText('Ahmedabad, Gujarat', { exact: true })).toBeVisible();
  await expect(pins).toHaveCount(CASES.length);
});

test('a card shows the one need furthest from its goal, and names the others', async ({ openAs }) => {
  const money = (amountRaised) => ({ amountNeeded: 1000, amountRaised });
  const people = (participantCount, participantGoal) => ({ participantCount, participantGoal });
  const item = (name, received, needed, unit) => ({ name, received, needed, unit });
  // [what it is about, the campaign, its line, the line under the stitches]
  const CASES = [
    ['People are furthest',
      { ...money(500), items: [item('Rice', 20, 50, 'kg')], ...people(1, 4) },
      '1 of 4 joined', 'Also needs money and Rice'],
    ['An item is furthest',
      { ...money(500), items: [item('Rice', 20, 50, 'kg'), item('Oil', 1, 1, 'litres')], ...people(2, 4) },
      '20 of 50 kg of Rice received', 'Also needs money and volunteers'],
    ['Equal, so money comes first',
      { ...money(0), items: [item('Inner tubes', 5, 50), item('Tool kits', 0, 6, 'sets')], ...people(0, 12) },
      '₹0 of ₹1,000 raised', 'Also needs Tool kits, Inner tubes and volunteers'],
    ['Equal, so goods come before people',
      { ...money(1000), items: [item('Brake pads', 0, 40, 'pairs')], ...people(0, 12) },
      '0 of 40 pairs of Brake pads received', 'Also needs volunteers'],
    ['By the exact percentage',
      { ...money(334), ...people(1, 3) },
      '1 of 3 joined', 'Also needs money'],
    ['Everything else is complete',
      { ...money(1000), items: [item('Rice', 50, 50, 'kg')], ...people(3, 5) },
      '3 of 5 joined'],
    ['Only one need, without a unit',
      { type: 'goods-donation', items: [item('Ration Packets', 25, 40)] },
      '25 of 40 Ration Packets received'],
    ['Several items, in pieces and in packets',
      { type: 'goods-donation', items: [item('Soap', 4, 8, 'pieces'), item('Salt', 0, 1, 'packets')] },
      '0 of 1 packet of Salt received', 'Also needs Soap'],
    ['Everything is complete',
      { ...money(1000), items: [item('Rice', 50, 50, 'kg')], ...people(5, 5), status: 'closed' },
      '₹1,000 of ₹1,000 raised'],
    ['Nobody can join any more',
      { ...money(500), ...people(1, 4), ...makeEvent({ start: -1 }) },
      '₹500 of ₹1,000 raised'],
    ['It has started, but goes on',
      { ...money(500), ...people(1, 4), ...makeEvent({ start: -1, days: 9 }) },
      '1 of 4 joined', 'Also needs money'],
    ['It was only for people, and is over',
      { type: 'participation', ...people(1, 4), ...makeEvent({ start: -1 }) },
      '1 of 4 joined'],
  ];
  const campaigns = CASES.map(([title, fields], i) => ({
    _id: `case-${i}`, slug: `case-${i}`, title, type: 'community-drive', category: 'social',
    status: 'active', tags: [], images: [], ...fields,
  }));
  const page = await openAs();
  await page.route('**/api/campaign?*', (route) =>
    route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
      json: {
        status: 'success', results: campaigns.length, total: campaigns.length, totalPages: 1,
        data: { campaigns },
      },
    }));
  await page.goto('/campaigns');

  for (const [title, , line, others] of CASES) {
    const card = cardOf(page, { title });
    await expect(card.getByText(line, { exact: true }), title).toBeVisible();
    await expect(card.getByRole('progressbar'), title).toHaveCount(1);
    if (others) await expect(card.getByText(others, { exact: true }), title).toBeVisible();
    else await expect(card.getByText(/also needs/i), title).toHaveCount(0);
  }
});

test('a campaign that has ended doesn\'t name its other needs', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Early end', 'Shelves for the hall', 'community-drive', DRIVE,
  );
  const page = await openAs();
  const card = cardOf(page, campaign);
  const line = card.getByText('₹0 of ₹1,000 raised', { exact: true });

  await page.goto('/campaigns');
  await expect(line).toBeVisible();
  await expect(card.getByText('Also needs Rice and volunteers', { exact: true })).toBeVisible();

  const ended = await creator.request.patch(`${API}/campaign/${campaign.slug}/end`);
  expect(ended.status()).toBe(200);
  await page.reload();
  await expect(card.getByText('Closed', { exact: true })).toBeVisible();
  // What came in is still there, with its stitches
  await expect(line).toBeVisible();
  await expect(card.getByRole('progressbar')).toHaveCount(1);
  await expect(card.getByText(/also needs/i)).toHaveCount(0);
});

test('a long line of other needs is cut off, but not for screen readers', async ({ openAs }) => {
  const PLACE = [88.4, 27.3];
  const names = [
    'Water filters', 'Sleeping bags', 'Solar lamps', 'Cooking pots', 'Tarpaulins', 'First-aid boxes',
  ];
  const { campaign } = await openApproved(openAs, 'Long list', 'Camp above the river', 'community-drive', {
    ...DRIVE,
    items: names.map((name) => ({ name, needed: 10 })),
    location: { type: 'Point', coordinates: PLACE, address: 'Upper valley' },
  });
  const text = `Also needs ${names.slice(0, -1).join(', ')}, ${names.at(-1)} and volunteers`;

  const page = await openAs();
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: PLACE[0], latitude: PLACE[1] });
  const card = cardOf(page, campaign);
  const line = card.getByText('Also needs');
  const expectCutOff = async (where) => {
    await expect(line, where).toHaveText(text);
    const { lines, isCut, look } = await line.evaluate((element) => ({
      lines: element.clientHeight / parseFloat(getComputedStyle(element).lineHeight),
      isCut: element.scrollWidth > element.clientWidth,
      look: getComputedStyle(element).textOverflow,
    }));
    expect({ lines, isCut, look }, where).toEqual({ lines: 1, isCut: true, look: 'ellipsis' });
    expect(await card.ariaSnapshot(), where).toContain(text);
  };

  await page.goto('/campaigns');
  await expect(card).toBeVisible();
  for (const width of [360, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectCutOff(`the list at ${width}px`);
    await expectNothingTooWide(page);
  }
  // The narrow row next to the map
  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.getByText('1 active campaign within 25 km')).toBeVisible();
  await expectCutOff('next to the map');
  await expect(card.getByRole('progressbar')).toHaveCount(1);
});

test('opening a card shows the campaign at once, and nothing moves later', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Quick look', 'Swings for the park', 'community-drive', { ...DRIVE, items: undefined },
  );
  // The card shows the volunteers, because they are further from their goal
  const donor = await openNewcomer(openAs, 'Early donor');
  await donate(donor, campaign, 400);
  expect((await donor.request.post(`${API}/campaign/${campaign.slug}/join`)).status()).toBe(201);

  const page = await openAs();
  await page.addInitScript(() => {
    window.sewn = 0;
    document.addEventListener('animationstart', ({ animationName, target }) => {
      if (animationName.startsWith('stitch-') && target.closest('[aria-label="Places taken"]')) {
        window.sewn += 1;
      }
    });
  });
  const countSewn = () => page.evaluate(() => window.sewn);

  // The places taken are sewn in, and the card stays where it is
  await page.goto('/campaigns');
  const card = cardOf(page, campaign);
  await expect(card).toBeVisible();
  const before = await card.boundingBox();
  await expect(card.getByText('of 5 joined')).toBeVisible();
  await card.getByRole('progressbar').scrollIntoViewIfNeeded();
  await expect.poll(countSewn).toBeGreaterThan(0);
  await page.waitForTimeout(700); // the longest that this takes
  const sewn = await countSewn();
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await card.boundingBox()).toEqual(before);

  // The title is there before the server has answered
  const letGo = await hold(page, `**/api/campaign/${campaign.slug}`);
  await card.getByRole('link').click();
  const heading = page.getByRole('heading', { level: 1, name: campaign.title });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  await expect(page.getByRole('region', { name: 'Money' })).toHaveCount(0);
  await page.waitForTimeout(400); // until the photo and the title are in their places
  const place = await heading.boundingBox();

  letGo();
  await expect(page.getByRole('region', { name: 'Money' })).toBeVisible();
  expect(await heading.boundingBox()).toEqual(place);

  // What was seen on the card isn't sewn a second time
  await page.getByRole('region', { name: 'Volunteers' }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  expect(await countSewn()).toBe(sewn);
});
