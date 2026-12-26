import { expect, OLDEST_FIRST, test, typeButton } from './helpers.js';

// 67 km from Nagpur, where the campaigns of every test are
const WARDHA = { latitude: 20.745321, longitude: 78.602234 };

/** The requests to an address that contains `part`, from now on. */
function watchRequests(page, part) {
  const urls = [];
  page.on('request', (request) => {
    if (request.url().includes(part)) urls.push(new URL(request.url()));
  });
  return urls;
}

test('find campaigns near me, in a list next to a map', async ({ openAs }) => {
  const page = await openAs();
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation(WARDHA);
  const searches = watchRequests(page, '/campaign/nearby');
  const books = page.getByRole('link', { name: 'Books for the village' });

  // Nothing is asked before the button is pressed
  await page.goto(OLDEST_FIRST);
  await expect(books).toBeVisible();
  expect(searches).toHaveLength(0);

  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.getByText('no active campaigns within 25 km')).toBeVisible();
  await page.getByRole('button', { name: 'Search within 200 km' }).click();
  await expect(page.getByText(/\d active campaigns within 200 km/)).toBeVisible();
  await expect(page.getByRole('article').filter({ has: books })).toContainText('67 km away');

  // The filters still work
  await typeButton(page, 'Goods Donation').click();
  await expect(page.getByText('1 active campaign within 200 km')).toBeVisible();
  await expect(books).toBeHidden();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(books).toBeVisible();

  // Campaigns at one place share a marker, which lists them all
  await page.getByRole('button', { name: /campaigns here/ }).press('Enter');
  await page.locator('.leaflet-popup').getByRole('link', { name: 'Books for the village' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Books for the village');

  // Back shows the same map, without asking for the location again
  await page.context().clearPermissions();
  await page.goBack();
  await expect(page.getByRole('button', { name: /campaigns here/ })).toBeVisible();

  // The place is only known roughly, and never part of the page's address
  expect(searches.at(-1).searchParams.get('lng')).toBe('78.602');
  expect(searches.at(-1).searchParams.get('lat')).toBe('20.745');
  expect(new URL(page.url()).search).toBe('?near=1&radius=200');
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, history.state]),
  );
  expect(stored).not.toMatch(/78\.6|20\.7/);

  // A phone shows one of the two, and keeps the choice in the address
  await page.setViewportSize({ width: 375, height: 700 });
  await expect(books).toBeVisible();
  await expect(page.locator('.leaflet-container')).toHaveCount(0);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(page.getByRole('button', { name: /campaigns here/ })).toBeVisible();
  await expect(books).toHaveCount(0);
  expect(new URL(page.url()).search).toBe('?near=1&radius=200&view=map');
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.getByRole('button', { name: 'Show all campaigns' }).click();
  await expect(page.getByLabel('Sort campaigns')).toBeVisible();
  await expect(page).toHaveURL('/campaigns');
});

test('the markers on the map have the icons of the campaign types', async ({ openAs }) => {
  const page = await openAs();
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation(WARDHA);
  await page.goto('/campaigns');
  await page.getByRole('button', { name: 'Near me' }).click();
  await page.getByRole('button', { name: 'Search within 200 km' }).click();

  // The map can't use the components, so it has copies of their shapes
  const getShape = (part) => part.locator('svg').evaluate((icon) =>
    [...icon.children].map((line) =>
      [line.localName, ...['d', 'points', 'cx', 'cy', 'r'].map((name) => line.getAttribute(name))].join()));
  const legend = page.getByRole('list', { name: 'What the markers mean' });
  for (const type of ['Fundraising', 'Participation', 'Goods Donation', 'Community Drive']) {
    const shape = await getShape(typeButton(page, type));
    expect(shape.length, type).toBeGreaterThan(0);
    expect(await getShape(legend.getByRole('listitem').filter({ hasText: type })), type).toEqual(shape);
  }

  await typeButton(page, 'Fundraising').click();
  const marker = page.getByRole('button', { name: 'Books for the village' });
  expect(await getShape(marker)).toEqual(await getShape(typeButton(page, 'Fundraising')));
});

test('search for a place when the location is refused', async ({ openAs }) => {
  const page = await openAs(); // refuses everything that wasn't granted
  const addressSearches = watchRequests(page, 'nominatim');
  await page.route('**/NearbyMap*', (route) => route.abort());

  await page.goto('/campaigns');
  await page.getByRole('button', { name: 'Near me' }).click();
  await expect(page.getByText('Your location is not shared with this site.')).toBeVisible();

  // Searches when asked to, not on every letter
  const field = page.getByLabel('Search for a place');
  await field.pressSequentially('Nagpur');
  await page.waitForTimeout(800);
  expect(addressSearches).toHaveLength(0);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Nagpur, India' }).click();
  expect(addressSearches).toHaveLength(1);

  const books = page.getByRole('article').filter({ hasText: 'Books for the village' });
  await expect(books).toContainText('1.1 km away');

  // The list still works when the map can't be downloaded
  await expect(page.getByText('The map could not be loaded.')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 700 });
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(page.getByText('The map could not be loaded.')).toBeVisible();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(books).toBeVisible();

  // A reload forgets the place, and doesn't ask for the location by itself
  await page.reload();
  await expect(page.getByText('Use your location, or search for a place.')).toBeVisible();
});

test('a slow answer never replaces a newer one', async ({ openAs }) => {
  const page = await openAs();
  let answerSlowly;
  const isFiltered = new Promise((resolve) => { answerSlowly = resolve; });
  await page.route(/\/api\/campaign\?/, async (route) => {
    const isFirst = !route.request().url().includes('type=');
    if (isFirst) await isFiltered;
    await route.continue();
  });

  await page.goto(OLDEST_FIRST);
  await typeButton(page, 'Goods Donation').click();
  await expect(page.getByRole('link', { name: 'Rice for the kitchen' })).toBeVisible();

  const slowAnswer = page.waitForResponse((res) => !res.url().includes('type='));
  answerSlowly();
  await (await slowAnswer).finished();
  await page.waitForTimeout(300);
  await expect(page.getByRole('link', { name: 'Books for the village' })).toBeHidden();
});
