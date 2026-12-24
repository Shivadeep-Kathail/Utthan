import { randomUUID } from 'node:crypto';
import {
  API, createCampaign, expect, moderate, openNewcomer, PASSWORD, submitLogin, test,
} from './helpers.js';

// These leave campaigns that await review. journeys.spec.js counts them, so
// the name of this file has to come after it.

/**
 * Each test has a place of its own, far from all others, so that they don't
 * find each other's campaigns. `km` is how far north of it a campaign is.
 */
const at = ([lng, lat], km) => ({
  type: 'Point', coordinates: [lng, lat + km / 111], address: `${km} km from here`,
});

/** Approved goods campaigns at these distances. Returns their creator's page. */
async function setUp(openAs, place, campaigns) {
  const creator = await openNewcomer(openAs, 'Collector');
  const moderator = await openAs('moderator');
  const made = [];
  for (const { title, km, type = 'goods-donation', ...fields } of campaigns) {
    const campaign = await createCampaign(creator, title, type, { location: at(place, km), ...fields });
    await moderate(moderator, campaign, 'approve');
    made.push(campaign);
  }
  return { creator, made };
}

const openGive = async (page, [longitude, latitude]) => {
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude, latitude });
  await page.goto('/');
  await page.getByRole('link', { name: 'What can you give?' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What can you give?');
};
const sentence = (page) => page.getByLabel('What do you have?');
const find = (page) => page.getByRole('button', { name: 'Find who needs it' });
const locate = async (page) => {
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByText('Near your location')).toBeVisible();
};
const card = (page, title) => page.getByRole('article').filter({ hasText: title });
const tomorrow = () => new Date(Date.now() + 864e5).toISOString().slice(0, 10);

test('a visitor says what they have, logs in and pledges it', async ({ openAs }) => {
  const PLACE = [92.7, 11.6];
  await setUp(openAs, PLACE, [
    { title: 'Blankets for the harbour', km: 12, items: [{ name: 'Blankets', needed: 35, unit: 'pieces' }] },
    {
      title: 'Winter on the island', km: 4,
      items: [{ name: 'Blankets', needed: 6, unit: 'pieces' }, { name: 'Rice', needed: 20, unit: 'kg' }],
    },
  ]);
  const page = await openAs();
  const email = `${randomUUID()}@example.com`;
  await page.request.post(`${API}/users/signup`, {
    data: { name: 'Generous', email, password: PASSWORD, passwordConfirm: PASSWORD },
  });
  await page.context().clearCookies();

  // It says what is missing, one thing after the other
  await openGive(page, PLACE);
  await find(page).click();
  await expect(page.getByRole('alert')).toContainText('Write what you have first');
  await sentence(page).fill('mere paas 10 kambal aur 3 kilo chawal hai');
  await find(page).click();
  await expect(page.getByRole('alert')).toContainText('Say where you are first');
  await locate(page);

  const questions = [];
  page.on('request', (request) => {
    if (request.url().includes('/offers/')) questions.push(request);
  });
  await sentence(page).press('Enter');
  await expect(page.getByText('2 campaigns within 25 km need what you have.')).toBeVisible();
  await expect(page.getByLabel('Quantity of kambal')).toHaveValue('10');
  await expect(page.getByText('Campaigns call it Blankets')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Unit of chawal' })).toContainText('kg');

  // The nearest first, and never more than is needed
  await expect(page.getByRole('article').getByRole('heading')).toHaveText([
    'Winter on the island', 'Blankets for the harbour',
  ]);
  await expect(card(page, 'harbour').getByText('Needs 35 × Blankets')).toBeVisible();
  await expect(card(page, 'harbour').getByRole('link', { name: 'Pledge 10 × Blankets' })).toBeVisible();

  // Where they are is in no address
  expect(questions.map((request) => new URL(request.url()).pathname)).toEqual([
    '/api/offers/read', '/api/offers/matches',
  ]);
  for (const url of [page.url(), ...questions.map((request) => request.url())]) {
    expect(url).not.toMatch(/92\.7|11\.6/);
  }

  await card(page, 'island').getByRole('link', { name: 'Pledge 6 × Blankets, 3 kg Rice' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Winter on the island');
  await expect(page.getByText('Log in to pledge 6 × Blankets, 3 kg Rice.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Pledge goods' }).click();
  await submitLogin(page, email);

  const dialog = page.getByRole('dialog', { name: 'Pledge Goods' });
  await expect(dialog.getByLabel('Select item for row 1')).toHaveValue('Blankets');
  await expect(dialog.getByLabel('Quantity for row 1')).toHaveValue('6');
  await expect(dialog.getByLabel('Select item for row 2')).toHaveValue('Rice');
  await expect(dialog.getByLabel('Quantity for row 2')).toHaveValue('3');
  await expect(page).toHaveURL(/\/campaigns\/winter-on-the-island$/);

  // Closing it by mistake loses nothing
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Pledge goods' }).click();
  await expect(dialog.getByLabel('Quantity for row 1')).toHaveValue('6');
  await dialog.getByLabel('Pickup address').fill('Harbour Road 1');
  await dialog.getByLabel('Preferred collection date').fill(tomorrow());
  await dialog.getByRole('button', { name: 'Pledge 2 items' }).click();
  await expect(page.getByText('Pledged 6 × Blankets, 3 kg Rice — thank you!')).toBeVisible();

  // Afterwards it starts empty, and a reload doesn't open it
  await page.getByRole('button', { name: 'Pledge goods' }).click();
  await expect(dialog.getByLabel('Select item for row 1')).toHaveValue('');
  await page.reload();
  await expect(page.getByText('6 × Blankets, 3 kg Rice')).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('what was understood can be corrected without asking again', async ({ openAs }) => {
  const PLACE = [72.6, 10.5];
  await setUp(openAs, PLACE, [
    { title: 'Rice for the lagoon', km: 3, items: [{ name: 'Rice', needed: 20, unit: 'kg' }] },
    { title: 'Soap for the clinic', km: 5, items: [{ name: 'Soap', needed: 50, unit: 'packets' }] },
    { title: 'Rice on the far island', km: 90, items: [{ name: 'Rice', needed: 50, unit: 'packets' }] },
  ]);
  const page = await openAs();
  let questions = 0;
  page.on('request', (request) => { if (request.url().endsWith('/offers/read')) questions += 1; });
  await openGive(page, PLACE);
  await locate(page);
  await sentence(page).fill('5 kilo chawal and a sofa');
  await find(page).dblclick();

  await expect(card(page, 'lagoon').getByRole('link', { name: 'Pledge 5 kg Rice' })).toBeVisible();
  await expect(page.getByText('Nobody within 200 km is asking for this right now.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove sofa' }).click();
  await expect(page.getByText('sofa', { exact: true })).toBeHidden();

  // More than they need, something that isn't a number, and another unit
  const quantity = page.getByLabel('Quantity of chawal');
  const pledge = card(page, 'lagoon').getByRole('link', { name: /^Pledge/ });
  await quantity.fill('70');
  await expect(pledge).toHaveText('Pledge 20 kg Rice');
  await quantity.fill('');
  await expect(pledge).toHaveText('Pledge Rice');
  await quantity.fill('4');
  await expect(pledge).toHaveText('Pledge 4 kg Rice');
  await page.getByRole('combobox', { name: 'Unit of chawal' }).click();
  await page.getByRole('option', { name: 'packets' }).click();
  await expect(pledge).toHaveText('Pledge Rice');

  // Further away, somebody counts in packets
  await page.getByRole('button', { name: 'Show 2 within 200 km' }).click();
  await expect(card(page, 'far island').getByRole('link', { name: 'Pledge 4 packets Rice' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Add something campaigns need' }).click();
  await expect(page.getByRole('option')).toHaveText(['Soap']);
  await page.getByRole('option', { name: 'Soap' }).click();
  await page.getByLabel('Quantity of Soap').fill('2');
  await expect(card(page, 'clinic').getByRole('link', { name: 'Pledge 2 packets Soap' })).toBeVisible();

  // Back from a campaign, everything is still there
  await card(page, 'clinic').getByRole('link', { name: 'Soap for the clinic' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Soap for the clinic');
  await page.goBack();
  await expect(sentence(page)).toHaveValue('5 kilo chawal and a sofa');
  await expect(page.getByLabel('Quantity of Soap')).toHaveValue('2');
  await expect(page.getByText('3 campaigns within 200 km need what you have.')).toBeVisible();
  expect(questions).toBe(1);

  // Another place has other campaigns, so what was found is gone
  await page.getByRole('button', { name: 'Change place' }).click();
  await expect(page.getByRole('heading', { name: 'What you can give' })).toBeHidden();
  await expect(sentence(page)).toHaveValue('5 kilo chawal and a sofa');
});

test('money and time work too', async ({ openAs }) => {
  const PLACE = [94.9, 26.9];
  await setUp(openAs, PLACE, [
    { title: 'A bridge for the village', km: 6, type: 'fundraising' },
    { title: 'Plant trees on the hill', km: 60, type: 'participation' },
  ]);
  const page = await openAs();
  await openGive(page, PLACE);
  await locate(page);
  await sentence(page).fill('₹500 and some time');
  await find(page).click();

  await expect(page.getByRole('listitem').filter({ hasText: '₹500' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Fundraisers near you' }).getByRole('article'))
    .toContainText('A bridge for the village');
  const events = page.getByRole('region', { name: 'Places to help near you' });
  await expect(events.getByText('Nobody is looking for more people within 25 km.')).toBeVisible();
  await events.getByRole('button', { name: 'Search within 200 km' }).click();
  await expect(events.getByRole('article')).toContainText('Plant trees on the hill');

  await page.getByRole('button', { name: 'Remove money' }).click();
  await expect(page.getByText('A bridge for the village')).toBeHidden();
  await page.getByRole('button', { name: 'Add money' }).click();
  await expect(page.getByText('A bridge for the village')).toBeVisible();

  // Nothing in it, and nobody collects goods here
  await sentence(page).fill('hello there');
  await find(page).click();
  await expect(page.getByText(/couldn't find anything to give in your text/)).toBeVisible();
  await expect(page.getByText('No campaign in this area is collecting goods')).toBeVisible();
});

test('without the AI, people choose from a list', async ({ openAs }) => {
  const PLACE = [70.1, 23.9];
  await setUp(openAs, PLACE, [
    { title: 'Tents after the storm', km: 8, items: [{ name: 'Tents', needed: 9, unit: 'pieces' }, { name: 'Water', needed: 90, unit: 'litres' }] },
  ]);

  // It fails, and later works again. The text stays
  const page = await openAs();
  await openGive(page, PLACE);
  await locate(page);
  await sentence(page).fill('10 kambal');
  await page.route(`${API}/offers/read`, (route) => route.fulfill({
    status: 503,
    json: { status: 'error', message: "We can't read your text right now. You can choose from the list instead." },
  }));
  await find(page).click();
  await expect(page.getByRole('alert')).toContainText('choose from the list instead');
  await expect(sentence(page)).toHaveValue('10 kambal');
  await page.getByRole('button', { name: 'Tents' }).click();
  await page.getByLabel('Quantity of Tents').fill('2');
  await expect(card(page, 'storm').getByRole('link', { name: 'Pledge 2 × Tents' })).toBeVisible();

  // The server has no key
  const other = await openAs();
  await other.route(`${API}/ai/status`, (route) =>
    route.fulfill({ json: { status: 'success', data: { suggestTags: false, readOffers: false } } }));
  await openGive(other, PLACE);
  await expect(sentence(other)).toBeHidden();
  await expect(other.getByText(/Gemini/)).toHaveCount(0);
  await locate(other);
  await other.getByRole('button', { name: 'Water' }).click();
  await expect(card(other, 'storm').getByRole('link', { name: 'Pledge Water' })).toBeVisible();

  // The campaigns can't be loaded, and then they can
  await other.route(`${API}/offers/matches`, (route) => route.abort());
  await other.getByLabel('Quantity of Water').fill('5');
  await other.getByRole('button', { name: /try again/i }).waitFor();
  await other.unroute(`${API}/offers/matches`);
  await other.getByRole('button', { name: /try again/i }).click();
  await expect(card(other, 'storm').getByRole('link', { name: 'Pledge 5 litres Water' })).toBeVisible();
});

test('a link can only fill in what the campaign still needs', async ({ openAs }) => {
  const { creator, made: [campaign] } = await setUp(openAs, [68.9, 27.1], [
    { title: 'Shoes: for the school', km: 1, items: [{ name: 'Shoes: size 5', needed: 4, unit: 'pairs' }, { name: 'Socks', needed: 9 }] },
  ]);
  const donor = await openNewcomer(openAs, 'Link opener');
  const dialog = donor.getByRole('dialog');
  const open = async (give) => {
    const params = new URLSearchParams(give.map((one) => ['give', one]));
    await donor.goto(`/campaigns/${campaign.slug}?${params}`);
    await expect(donor.getByRole('button', { name: 'Pledge goods', includeHidden: true })).toBeVisible();
    await expect(donor).toHaveURL(new RegExp(`/campaigns/${campaign.slug}$`));
  };

  await open(['shoes: size 5:9999', 'Shoes: size 5:1', 'Gold:3', 'Socks:-2']);
  await expect(dialog.getByLabel(/Select item for row/)).toHaveCount(2);
  await expect(dialog.getByLabel('Select item for row 1')).toHaveValue('Shoes: size 5');
  await expect(dialog.getByLabel('Quantity for row 1')).toHaveValue('4');
  await expect(dialog.getByLabel('Quantity for row 2')).toHaveValue('');

  await open(['Gold:3', '', '<b>x</b>:1']);
  await expect(dialog).toHaveCount(0);

  // The creator can't pledge to themselves
  await creator.goto(`/campaigns/${campaign.slug}?give=Socks:2`);
  await expect(creator.getByRole('button', { name: 'You created this campaign' })).toBeDisabled();
  await expect(creator.getByRole('dialog')).toHaveCount(0);
});

test('an answer that comes too late is ignored', async ({ openAs }) => {
  const PLACE = [97.3, 28.2];
  await setUp(openAs, PLACE, [
    { title: 'Blankets for the pass', km: 2, items: [{ name: 'Blankets', needed: 9 }] },
  ]);
  const page = await openAs();
  await openGive(page, PLACE);
  await locate(page);
  await sentence(page).fill('2 kambal');
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  await page.route(`${API}/offers/read`, async (route) => {
    await released;
    await route.continue();
  });
  const answered = page.waitForResponse(`${API}/offers/read`);
  await find(page).click();
  await page.getByRole('button', { name: 'Change place' }).click();
  await locate(page);
  release();
  await answered;
  await page.waitForTimeout(300);
  await expect(page.getByRole('heading', { name: 'What you can give' })).toHaveCount(0);

  await find(page).click();
  await expect(card(page, 'pass').getByRole('link', { name: 'Pledge 2 × Blankets' })).toBeVisible();
});
