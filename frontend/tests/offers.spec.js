import { randomUUID } from 'node:crypto';
import { findWords } from '../src/utils/offers.js';
import {
  API, createCampaign, expect, findDay, inDays, moderate, openNewcomer, pageAnimationEnds,
  PASSWORD, quantityOf, settle, submitLogin, test,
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
  await page.getByRole('banner').getByRole('link', { name: 'What can you give?' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What can you give?');
};
const sentence = (page) => page.getByLabel('What do you have?');
const find = (page) => page.getByRole('button', { name: 'Find who needs it' });
const locate = async (page) => {
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByText('Near your location')).toBeVisible();
};
const card = (page, title) => page.getByRole('article').filter({ hasText: title });
/** The items, below the sentence. Nothing was understood when they come from the list. */
const understood = (page) => page.getByRole('region', { name: /^(We understood|What you can give)$/ });
const results = (page) => page.getByRole('group', { name: 'Results' });
/** What people near the place need, before a search. */
const asked = (page) => page.getByRole('region', {
  name: /^(What people near you need|People near .+ are asking for|Nobody near .+ is asking for anything right now)$/,
});
const NOTE = "An AI reads your text, so leave out names and phone numbers. Your location isn't saved.";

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
  await expect(page.getByRole('alert')).toContainText('Say where you are first');
  await locate(page);
  await find(page).click();
  await expect(page.getByRole('alert')).toContainText('Write what you have first');
  await sentence(page).fill('mere paas 10 kambal aur 3 kilo chawal hai');

  const questions = [];
  page.on('request', (request) => {
    if (request.url().includes('/offers/')) questions.push(request);
  });
  await sentence(page).press('Enter');
  await expect(page.getByText('2 campaigns within 25 km need what you have.')).toBeVisible();
  await expect(quantityOf(page, 'kambal')).toHaveValue('10');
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
  await expect(page.getByText('You are pledging 6 × Blankets, 3 kg Rice')).toBeVisible();
  await page.getByRole('button', { name: 'Pledge goods' }).click();
  await submitLogin(page, email);

  await expect(quantityOf(page, 'Blankets')).toHaveValue('6');
  await expect(quantityOf(page, 'Rice')).toHaveValue('3');
  await expect(page).toHaveURL(/\/campaigns\/winter-on-the-island$/);
  const goods = page.getByRole('heading', { name: 'Goods' });
  await expect(goods).toBeInViewport();
  await expect(goods).toBeFocused();

  // Going back by mistake loses nothing
  const next = page.getByRole('button', { name: 'Pledge goods' });
  await next.click();
  await page.getByLabel('Pickup address').fill('Harbour Road 1');
  await page.getByRole('button', { name: 'Change items' }).click();
  await expect(quantityOf(page, 'Blankets')).toHaveValue('6');
  await next.click();
  await expect(page.getByLabel('Pickup address')).toHaveValue('Harbour Road 1');
  await (await findDay(page, inDays(1))).click();
  await page.getByRole('button', { name: 'Confirm pledge' }).click();
  await expect(page.getByText('Pledged 6 × Blankets, 3 kg Rice — thank you!')).toBeVisible();

  // Afterwards it starts empty. No more blankets are needed
  await expect(quantityOf(page, 'Rice')).toHaveValue('0');
  await expect(quantityOf(page, 'Blankets')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('6 × Blankets, 3 kg Rice')).toBeVisible();
  await expect(quantityOf(page, 'Rice')).toHaveValue('0');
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
  await expect(page.getByRole('listitem').filter({ hasText: 'Sofa' })).toHaveText('SofaNot needed nearby');
  await page.getByRole('button', { name: 'Remove sofa' }).click();
  await expect(page.getByText('Sofa', { exact: true })).toBeHidden();

  // More than they need, something that isn't a number, and another unit
  const quantity = quantityOf(page, 'chawal');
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
  await page.getByRole('button', { name: 'Look within 200 km' }).click();
  await expect(card(page, 'far island').getByRole('link', { name: 'Pledge 4 packets Rice' })).toBeVisible();

  await page.getByRole('combobox', { name: 'Add something campaigns need' }).click();
  await expect(page.getByRole('option')).toHaveText(['Soap']);
  await page.getByRole('option', { name: 'Soap' }).click();
  await quantityOf(page, 'Soap').fill('2');
  await expect(card(page, 'clinic').getByRole('link', { name: 'Pledge 2 packets Soap' })).toBeVisible();

  // Back from a campaign, everything is still there
  await card(page, 'clinic').getByRole('link', { name: 'Soap for the clinic' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Soap for the clinic');
  await pageAnimationEnds(page);
  await page.goBack();
  await expect(sentence(page)).toHaveValue('5 kilo chawal and a sofa');
  await expect(quantityOf(page, 'Soap')).toHaveValue('2');
  await expect(page.getByText('3 campaigns within 200 km need what you have.')).toBeVisible();
  expect(questions).toBe(1);

  // Another place has other campaigns, so what was found is gone
  await expect(understood(page)).toBeVisible();
  await page.getByRole('button', { name: 'Change place' }).click();
  await expect(understood(page)).toHaveCount(0);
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
  await expect(page.getByText('Nobody within 25 km needs volunteers right now.')).toBeVisible();
  await expect(events).toHaveCount(0);
  await page.getByRole('button', { name: 'Look within 200 km' }).click();
  await expect(events.getByRole('article')).toContainText('Plant trees on the hill');

  await page.getByRole('button', { name: 'Remove money' }).click();
  await expect(page.getByText('A bridge for the village')).toBeHidden();
  await page.getByRole('button', { name: 'Add money' }).click();
  await expect(page.getByText('A bridge for the village')).toBeVisible();

  // Nothing in it, and nobody collects goods here. They didn't offer any
  await sentence(page).fill('hello there');
  await find(page).click();
  await expect(page.getByText(/couldn't find anything to give in your text/)).toBeVisible();
  await expect(page.getByRole('group', { name: 'Results' }))
    .toHaveText(/^Campaigns that need it will be listed here/);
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
  await quantityOf(page, 'Tents').fill('2');
  await expect(card(page, 'storm').getByRole('link', { name: 'Pledge 2 × Tents' })).toBeVisible();

  // The server has no key
  const other = await openAs();
  await other.route(`${API}/ai/status`, (route) =>
    route.fulfill({ json: { status: 'success', data: { suggestTags: false, readOffers: false } } }));
  await openGive(other, PLACE);
  await expect(sentence(other)).toBeHidden();
  await expect(other.getByText("Your location isn't saved.", { exact: true })).toBeVisible();
  await expect(other.getByText(/\bAI\b/)).toHaveCount(0);
  // There is no text to add anything to. The list with the place is the usual one
  await expect(asked(other)).toHaveText('What people near you needChoose where you are to see it here.');
  await locate(other);
  await expect(asked(other)).toHaveCount(0);
  await expect(other.getByRole('heading', { name: 'What campaigns near you need' })).toBeVisible();
  await other.getByRole('button', { name: 'Water' }).click();
  await expect(card(other, 'storm').getByRole('link', { name: 'Pledge Water' })).toBeVisible();

  // The campaigns can't be loaded, and then they can
  await other.route(`${API}/offers/matches`, (route) => route.abort());
  await quantityOf(other, 'Water').fill('5');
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
  const [shoes, socks] = ['Shoes: size 5', 'Socks'].map((item) => quantityOf(donor, item));
  const open = async (give) => {
    const params = new URLSearchParams(give.map((one) => ['give', one]));
    await donor.goto(`/campaigns/${campaign.slug}?${params}`);
    await expect(shoes).toBeVisible();
    await expect(donor).toHaveURL(new RegExp(`/campaigns/${campaign.slug}$`));
  };

  await open(['shoes: size 5:9999', 'Shoes: size 5:1', 'Gold:3', 'Socks:-2']);
  await expect(shoes).toHaveValue('4');
  await expect(socks).toHaveValue('0');

  await open(['Gold:3', '', '<b>x</b>:1']);
  for (const field of [shoes, socks]) await expect(field).toHaveValue('0');

  // The creator can't pledge to themselves
  await creator.goto(`/campaigns/${campaign.slug}?give=Socks:2`);
  await expect(creator.getByText('This is your campaign')).toBeVisible();
  await expect(quantityOf(creator, 'Socks')).toHaveCount(0);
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
  await expect(understood(page)).toHaveCount(0);

  await find(page).click();
  await expect(card(page, 'pass').getByRole('link', { name: 'Pledge 2 × Blankets' })).toBeVisible();
});

const SENTENCE = 'mere paas 10 kambal aur 3 kilo chawal hai, and a sofa';
const rowOf = (page, words) =>
  understood(page).getByRole('listitem').filter({ hasText: words });
/** The words that are underlined: in the sentence, and in the list below it. */
const linked = (page) => page.evaluate(() => {
  const isLine = (element) => {
    const { textDecorationLine, textDecorationColor } = getComputedStyle(element);
    return textDecorationLine === 'underline' && textDecorationColor === getComputedStyle(document.body).color;
  };
  const read = (parts) => [...document.querySelectorAll(parts)].filter(isLine).map((one) => one.textContent);
  return [read('#give-text + div [data-item]'), read('li[data-item] p')];
});
/** The three campaigns that can use the sentence, and one that can't. */
const THREE = [
  { title: 'Winter on the ridge', km: 4, items: [{ name: 'Blankets', needed: 6 }, { name: 'Rice', needed: 20, unit: 'kg' }] },
  { title: 'Blankets for the valley', km: 12, items: [{ name: 'Blankets', needed: 35 }] },
  { title: 'Rice for the night shelter', km: 18, items: [{ name: 'Rice', needed: 50, unit: 'kg' }] },
  { title: 'Soap for the washhouse', km: 20, items: [{ name: 'Soap', needed: 50, unit: 'packets' }] },
];

test('the words of an item are found in the sentence', () => {
  const find = (text, ...words) =>
    findWords(text, words.map((one, id) => ({ id, words: one })))
      .map(({ id, start, end }) => [id, text.slice(start, end)]);
  // However it was typed, and in the order of the sentence
  expect(find('10 Kambal aur\nSchool   Bags', 'school bags', 'kambal')).toEqual([[1, 'Kambal'], [0, 'School   Bags']]);
  expect(find('मेरे पास 10 कंबल हैं', 'कंबल')).toEqual([[0, 'कंबल']]);
  // Not twice at the same place, and not inside of another word
  expect(find('rice bags and rice', 'rice', 'rice bags')).toEqual([[1, 'rice bags'], [0, 'rice']]);
  expect(find('a battery and a bat', 'bat')).toEqual([[0, 'bat']]);
  expect(find('rice, rice', 'rice', 'rice')).toEqual([[0, 'rice'], [1, 'rice']]);
  // The AI only named a part of it, it is no longer there, or it looks like a pattern
  expect(find('5 schoolbags', 'bags')).toEqual([[0, 'bags']]);
  expect(find('10 blankets', 'kambal')).toEqual([]);
  expect(find('2 c++ books (old)', 'c++ books (old)', '.*')).toEqual([[0, 'c++ books (old)']]);
});

test('an item and its words in the sentence point at each other', async ({ openAs, browser }) => {
  const PLACE = [74.2, 32.6];
  await setUp(openAs, PLACE, THREE);
  const page = await openAs();
  await openGive(page, PLACE);
  await locate(page);
  await sentence(page).fill(SENTENCE);
  await find(page).click();
  await expect(rowOf(page, 'chawal')).toBeVisible();
  await page.mouse.move(5, 5);
  const none = [[], []];
  await expect.poll(() => linked(page)).toEqual(none);

  // The mouse, both ways
  await rowOf(page, 'chawal').hover();
  await expect.poll(() => linked(page)).toEqual([['chawal'], ['Chawal']]);
  const word = page.locator('#give-text + div [data-item]', { hasText: 'kambal' });
  await page.evaluate(() => window.scrollTo(0, 0)); // the row was further down
  const { x, y, width, height } = await word.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await expect.poll(() => linked(page)).toEqual([['kambal'], ['Kambal']]);
  await page.mouse.move(x + width + 12, y + height / 2);
  await expect.poll(() => linked(page)).toEqual(none);

  // The keyboard, both ways: the focus in the row, and the cursor in the sentence
  await page.mouse.move(5, 5);
  await quantityOf(page, 'kambal').focus();
  await expect.poll(() => linked(page)).toEqual([['kambal'], ['Kambal']]);
  await sentence(page).focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => linked(page)).toEqual([['sofa'], ['Sofa']]);
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => linked(page)).toEqual(none);

  // What isn't in the sentence has nothing to point at
  await sentence(page).fill('mere paas 10 kambal');
  await rowOf(page, 'chawal').hover();
  await expect.poll(() => linked(page)).toEqual([[], ['Chawal']]);

  // The underlines are where the words are, also in a long text with an empty line
  await sentence(page).fill(`${SENTENCE}, `.repeat(4) + '\n');
  for (const size of [360, 768, 960, 1280]) {
    await page.setViewportSize({ width: size, height: 800 });
    const [field, copy] = await sentence(page).evaluate((element) =>
      [element, element.nextElementSibling].map((one) => {
        const { x: left, y: top, width: wide, height: high } = one.getBoundingClientRect();
        const { font, letterSpacing, paddingLeft, paddingTop } = getComputedStyle(one);
        return { left, top, wide, high, font, letterSpacing, paddingLeft, paddingTop, text: one.scrollHeight };
      }));
    expect(copy, `${size}px`).toEqual(field);
    expect(field.text, `${size}px`).toBeLessThanOrEqual(Math.ceil(field.high));
  }

  // A tap, on a phone
  const phone = await browser.newContext({
    baseURL: new URL(page.url()).origin, viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true,
  });
  const touched = await phone.newPage();
  await phone.grantPermissions(['geolocation']);
  await phone.setGeolocation({ longitude: PLACE[0], latitude: PLACE[1] });
  await touched.goto('/give');
  await locate(touched);
  await sentence(touched).fill(SENTENCE);
  await find(touched).tap();
  // The page scrolls to the list. What comes to where the finger was isn't pointed at
  await expect(touched.getByRole('button', { name: 'See 3 matches' })).toBeInViewport();
  await touched.waitForTimeout(300);
  expect(await linked(touched)).toEqual(none);
  for (const [words, label, name] of [['chawal', 'Chawal', 'Rice'], ['kambal', 'Kambal', 'Blankets']]) {
    await rowOf(touched, words).getByText(`Campaigns call it ${name}`).tap();
    await expect.poll(() => linked(touched)).toEqual([[words], [label]]);
  }
  await touched.getByRole('heading', { name: 'We understood' }).tap();
  await expect.poll(() => linked(touched)).toEqual(none);
  await phone.close();
});

test('the matches are next to the sentence, or a button leads to them', async ({ openAs }) => {
  const PLACE = [77.4, 34.1];
  await setUp(openAs, PLACE, THREE);
  const page = await openAs();
  await openGive(page, PLACE);
  await locate(page);
  await sentence(page).fill(SENTENCE);
  const found = results(page);
  await expect(asked(page)).toBeVisible();
  await find(page).click();
  await expect(found.getByRole('article')).toHaveCount(3);
  // The sentence and what was understood of it
  const panel = page.getByRole('main').locator('form').locator('..');
  await expect(panel.getByRole('region', { name: 'We understood' })).toBeVisible();
  const see = page.getByRole('button', { name: 'See 3 matches' });
  const expectFits = async (at) => expect(await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth), at).toBe(0);

  for (const [width, columns] of [[960, 1], [1056, 2], [1280, 2], [1440, 2]]) {
    const at = `${width}px`;
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(see, at).toBeHidden();
    await expectFits(at);
    const [left, right] = await Promise.all([panel, found].map((part) => part.boundingBox()));
    expect(right.y, at).toBe(left.y);
    expect(right.x - left.x - left.width, at).toBe(40);
    const cards = await Promise.all((await found.getByRole('article').all()).map((one) => one.boundingBox()));
    expect(new Set(cards.map(({ x }) => x)).size, at).toBe(columns);
  }

  // The left side stays on the screen: from its start when there is room for
  // all of it, and otherwise to its end
  for (const [height, edge] of [[1100, 'start'], [700, 'end']]) {
    await page.setViewportSize({ width: 960, height });
    await page.evaluate(() => window.scrollTo(0, 900));
    const { y, height: high } = await panel.boundingBox();
    if (edge === 'start') expect(y).toBe(80);
    else expect(Math.round(height - y - high)).toBe(16);
  }

  // Older matches are dimmed until the new ones are there
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(`${API}/offers/matches`, async (route) => { await held; await route.continue(); });
  await page.getByRole('button', { name: 'Decrease kambal' }).click();
  const matches = found.locator('.dims-while-busy').first();
  await expect(matches).toHaveCSS('opacity', '0.5');
  await expect(card(page, 'valley').getByRole('link', { name: 'Pledge 10 × Blankets' })).toBeVisible();
  release();
  await expect(card(page, 'valley').getByRole('link', { name: 'Pledge 9 × Blankets' })).toBeVisible();
  await expect(matches).toHaveCSS('opacity', '1');

  // In one column
  for (const width of [360, 768]) {
    const at = `${width}px`;
    await page.setViewportSize({ width, height: 740 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(see, at).toBeInViewport({ ratio: 1 });
    await expectFits(at);
    const [above, below] = await Promise.all([panel, found].map((part) => part.boundingBox()));
    expect(Math.round(below.y - above.y - above.height), at).toBeLessThanOrEqual(48);
    await see.focus();
    await page.keyboard.press('Enter');
    await expect(found, at).toBeFocused();
    await expect(found.getByRole('heading', { name: 'Who can use what you have' }), at).toBeInViewport({ ratio: 1 });
    await expect(see, at).toBeHidden();
  }
});

test('on a phone, the button to the matches is there after every search', async ({ openAs }) => {
  const PLACE = [70.6, 29.4];
  await setUp(openAs, PLACE, THREE);
  const page = await openAs();
  await page.setViewportSize({ width: 360, height: 740 });
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: PLACE[0], latitude: PLACE[1] });
  await page.goto('/give');
  await locate(page);
  const see = page.getByRole('button', { name: 'See 3 matches' });
  /** The page scrolled so far that the results start behind the button. */
  const expectButton = async () => {
    await expect.poll(() => results(page).evaluate((one) =>
      window.innerHeight - one.getBoundingClientRect().top)).toBeGreaterThan(0);
    await settle(page);
    await expect(see).toBeInViewport({ ratio: 1 });
  };

  await test.step('the campaigns are there before the page scrolls', async () => {
    await sentence(page).fill(SENTENCE);
    // The page scrolls in the next frame. On a busy phone that takes longer
    await page.evaluate(() => {
      const next = window.requestAnimationFrame.bind(window);
      const waiting = [];
      window.requestAnimationFrame = (draw) => waiting.push(draw);
      window.goOn = () => {
        window.requestAnimationFrame = next;
        waiting.forEach((draw) => next(draw));
      };
    });
    await find(page).click();
    await expect(results(page).getByRole('article')).toHaveCount(3);
    await page.evaluate(() => window.goOn());
    await expectButton();
  });

  await test.step('a second search, while the first campaigns are still there', async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await sentence(page).fill(SENTENCE.replace('10', '9'));
    await find(page).click();
    await expect(quantityOf(page, 'kambal')).toHaveValue('9');
    await expectButton();
  });

  await see.click();
  await expect(page.getByRole('heading', { name: 'Who can use what you have' })).toBeInViewport({ ratio: 1 });
  await expect(see).toBeHidden();
});

test('the focus goes where the next step is, and never gets lost', async ({ openAs }) => {
  const PLACE = [79.9, 30.4];
  await setUp(openAs, PLACE, THREE);
  const page = await openAs();
  await openGive(page, PLACE);

  // What is missing is said next to it
  await find(page).click();
  await expect(place(page)).toBeFocused();
  await expect(place(page)).toHaveAccessibleDescription(/Say where you are first/);
  await expect(page.getByRole('alert')).toHaveCount(1);

  // The button goes, and its place has the focus
  const isLost = () => page.evaluate(() => document.activeElement === document.body);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Use my location' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Near your location')).toBeVisible();
  expect(await isLost()).toBe(false);
  await page.getByRole('button', { name: 'Change place' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Use my location' })).toBeVisible();
  expect(await isLost()).toBe(false);
  await locate(page);
  await find(page).click();
  await expect(sentence(page)).toBeFocused();
  await expect(sentence(page)).toHaveAccessibleDescription(/Write what you have first/);
  await sentence(page).fill('hello there');
  await expect(page.getByRole('alert')).toHaveCount(0);

  // Nothing in it. What is chosen from the list is to be counted next
  await find(page).click();
  await expect(page.getByText(/couldn't find anything to give in your text/)).toBeVisible();
  await results(page).getByRole('button', { name: 'Soap' }).click();
  await expect(quantityOf(page, 'Soap')).toBeFocused();
  await expect(quantityOf(page, 'Soap')).toHaveValue('');
  await expect(page.getByText(/couldn't find anything/)).toHaveCount(0);
  await page.keyboard.type('4');
  await expect(card(page, 'washhouse').getByRole('link', { name: 'Pledge 4 packets Soap' })).toBeVisible();

  await page.getByRole('button', { name: 'Remove Soap' }).press('Enter');
  await expect(understood(page).getByRole('heading')).toBeFocused();

  // Both buttons go when they were pressed
  await sentence(page).fill('4 kambal');
  await find(page).press('Enter');
  await expect(page.getByRole('heading', { name: 'We understood' })).toBeFocused();
  await page.getByRole('button', { name: 'Look within 200 km' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Who can use 4 kambal' })).toBeFocused();
});

/** The headings and buttons of the results, from top to bottom, without what is in cards. */
const outline = (page) => results(page).evaluate((group) =>
  [...group.querySelectorAll('h2, article, button')]
    .filter((one) => !one.parentElement.closest('article'))
    .map((one) => (one.matches('article') ? 'card' : one.innerText.trim())));
const ask = async (page, text) => {
  await sentence(page).fill(text);
  await find(page).click();
  await expect(find(page)).toHaveCount(0);
};
const MONEY = { type: 'fundraising', amountNeeded: 2000 };

test('one heading says who can use it, and what campaigns need comes last', async ({ openAs }) => {
  const PLACE = [82.3, 33.8];
  await setUp(openAs, PLACE, [
    { title: 'Blankets for the plateau', km: 3, items: [{ name: 'Blankets', needed: 35 }] },
    { title: 'A clinic on the plateau', km: 5, ...MONEY },
    { title: 'Paint the plateau school', km: 6, type: 'participation' },
    { title: 'A stove for the pass', km: 90, ...MONEY },
  ]);
  const page = await openAs();
  await openGive(page, PLACE);
  await locate(page);
  const [distance, further] = ['Within 25 km', 'Look within 200 km'];
  const needs = ['What campaigns near you need', 'Blankets'];

  for (const [text, expected] of [
    ['₹500', ['Who can use ₹500', distance, 'card', further, ...needs]],
    ['some time', ['Who can use your time', distance, 'card', further, ...needs]],
    ['10 kambal', ['Who can use 10 kambal', distance, 'card', further]],
    ['2 kilo chawal and ₹500', [
      'Who can use 2 kg of chawal and ₹500', distance, 'Fundraisers near you', 'card', further, ...needs,
    ]],
    // Three campaigns are enough
    ['10 kambal, ₹500 and some time', [
      'Who can use what you have', distance, 'Who needs your goods', 'card',
      'Fundraisers near you', 'card', 'Places to help near you', 'card',
    ]],
    ['a sofa', ['Who can use your sofa', distance, further, ...needs]],
    ['hello there', [needs[0], distance, 'Blankets']],
  ]) {
    await ask(page, text);
    await expect.poll(() => outline(page), text).toEqual(expected);
    // The browser said where, so there is no name to use
    await expect(results(page), text).not.toContainText(/your location/i);
  }

  // Further away there is one more. Then there is nowhere else to look
  await ask(page, '₹500');
  await page.getByRole('button', { name: further }).click();
  await expect.poll(() => outline(page)).toEqual(
    ['Who can use ₹500', 'Within 200 km', 'card', 'card', ...needs]);
  await expect(page.getByRole('combobox', { name: 'Distance' })).toHaveCount(1);
  await expect(page.locator('form').getByRole('combobox', { name: 'Distance' })).toHaveCount(0);

  // It is at the right end of the line with the heading
  for (const width of [360, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const [line, title, menu] = await Promise.all([
      results(page), page.getByRole('heading', { name: 'Who can use ₹500' }),
      page.getByRole('combobox', { name: 'Distance' }).locator('[data-slot="select-value"]'),
    ].map((part) => part.boundingBox()));
    const at = `${width}px`;
    expect(Math.abs(title.y + title.height / 2 - menu.y - menu.height / 2), at).toBeLessThan(3);
    expect(line.x + line.width - menu.x - menu.width, at).toBeLessThan(30);
    expect(title.x, at).toBe(line.x);
  }
});

test('what nobody needs is one line, below the campaigns', async ({ openAs }) => {
  const page = await openAs();
  await openGive(page, [-140.2, -48.7]);
  await locate(page);
  const line = (words, km = 25) => `Nobody within ${km} km needs ${words} right now.`;
  for (const [text, words] of [
    ['₹500', 'money'], ['some time', 'volunteers'], ['10 kambal', 'kambal'], ['a sofa and 2 kilo chawal', 'chawal or sofa'],
    ['10 kambal, ₹500 and some time', 'kambal, money or volunteers'],
  ]) {
    await ask(page, text);
    await expect(results(page).getByRole('status'), text).toHaveText([line(words)]);
    await expect(results(page).getByRole('heading'), text).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Look within 200 km' })).toBeVisible();
  }

  // Looking further away finds nothing either. The focus isn't lost
  await page.getByRole('button', { name: 'Look within 200 km' }).press('Enter');
  await expect(results(page).getByRole('status'))
    .toHaveText([line('kambal, money or volunteers', 200), "That's everything within 200 km."]);
  await expect(page.getByRole('button', { name: 'Look within 200 km' })).toHaveCount(0);
  await expect(results(page).getByRole('heading')).toBeFocused();
  await expect(rowOf(page, 'Kambal')).toHaveText('KambalNot needed nearby');
});

test('the button to ask is gone until the text or the place changes', async ({ openAs }) => {
  const PLACE = [84.6, 31.2];
  await setUp(openAs, PLACE, [
    { title: 'Blankets for the salt lake', km: 3, items: [{ name: 'Blankets', needed: 35 }] },
  ]);
  const page = await openAs();
  let questions = 0;
  page.on('request', (request) => { if (request.url().endsWith('/offers/read')) questions += 1; });
  await openGive(page, PLACE);
  await locate(page);
  const note = page.getByText(NOTE);
  const expectAsking = async (isThere) => {
    await expect(find(page)).toHaveCount(isThere ? 1 : 0);
    await expect(note).toHaveCount(isThere ? 1 : 0);
  };
  await expectAsking(true);
  await ask(page, '10 kambal');
  await expectAsking(false);
  await expect(understood(page)).toHaveAccessibleName('We understood');

  // Neither Enter nor another quantity asks again
  await sentence(page).press('Enter');
  await quantityOf(page, 'kambal').fill('7');
  await quantityOf(page, 'kambal').press('Enter');
  await expect(card(page, 'salt lake').getByRole('link', { name: 'Pledge 7 × Blankets' })).toBeVisible();
  await expectAsking(false);
  expect(questions).toBe(1);

  // Back from a campaign it is still answered
  await card(page, 'salt lake').getByRole('link', { name: 'Blankets for the salt lake' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Blankets for the salt lake');
  await pageAnimationEnds(page);
  await page.goBack();
  await expect(quantityOf(page, 'kambal')).toHaveValue('7');
  await expectAsking(false);

  // With another text. What was understood stays until then
  await sentence(page).press('End');
  await page.keyboard.type(' or 12');
  await expectAsking(true);
  await expect(quantityOf(page, 'kambal')).toHaveValue('7');
  await sentence(page).fill('10 kambal');
  await expectAsking(false);

  // At another place
  await page.getByRole('button', { name: 'Change place' }).click();
  await expectAsking(true);
  await locate(page);
  await expectAsking(true);
  await find(page).click();
  await expectAsking(false);
  expect(questions).toBe(2);

  // When it failed, it can be tried again
  await page.route(`${API}/offers/read`, (route) => route.fulfill({
    status: 503, json: { status: 'error', message: "We can't read your text right now." },
  }));
  await sentence(page).fill('11 kambal');
  await find(page).click();
  await expect(page.getByRole('alert')).toContainText("can't read your text");
  await expectAsking(true);

  // Also when the same text was understood before, and then written at home
  await page.unroute(`${API}/offers/read`);
  await find(page).click();
  await expectAsking(false);
  await page.getByRole('link', { name: 'Utthan' }).first().click();
  await expect(page.getByRole('heading', { name: 'Ways to help' })).toBeVisible();
  await sentence(page).fill('kambal');
  await sentence(page).fill('11 kambal');
  await page.route(`${API}/offers/read`, (route) => route.fulfill({
    status: 503, json: { status: 'error', message: "We can't read your text right now." },
  }));
  await find(page).click();
  await expect(page).toHaveURL('/give');
  await find(page).click();
  await expect(page.getByRole('alert')).toContainText("can't read your text");
  await expectAsking(true);
  await expect(understood(page)).toHaveAccessibleName('What you can give');
});

test('money can be given from the results, also after a login', async ({ openAs }) => {
  const PLACE = [86.9, 35.1];
  const { creator, made: [clinic, , drive] } = await setUp(openAs, PLACE, [
    { title: 'A clinic for the high villages', km: 3, ...MONEY },
    { title: 'A lamp for the crossing', km: 5, ...MONEY, amountNeeded: 300 },
    {
      title: 'Before the snow', km: 7, type: 'community-drive', amountNeeded: 5000, participantGoal: 5,
      payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
    },
  ]);
  const page = await openAs();
  const email = `${randomUUID()}@example.com`;
  await page.request.post(`${API}/users/signup`, {
    data: { name: 'Generous', email, password: PASSWORD, passwordConfirm: PASSWORD },
  });
  await page.context().clearCookies();
  const paid = [];
  page.on('request', (request) => {
    if (/razorpay|payments/.test(request.url())) paid.push(request.url());
  });
  await openGive(page, PLACE);
  await locate(page);
  await ask(page, '₹500');

  // Where "Pledge" is on other cards, and never more than is needed
  await expect(card(page, 'crossing').getByRole('link', { name: 'Give ₹300' })).toBeVisible();
  await expect(card(page, 'Before the snow').getByRole('link', { name: 'Give ₹500' })).toBeVisible();
  const give = card(page, 'high villages').getByRole('link', { name: 'Give ₹500' });
  await expect(give).toHaveCSS('background-color', 'rgb(147, 32, 79)');
  const [frame, button] = await Promise.all(
    [card(page, 'high villages'), give].map((part) => part.boundingBox()));
  expect(Math.round(button.x - frame.x)).toBe(17);
  expect(Math.round(frame.y + frame.height - button.y - button.height)).toBe(17);

  // The panel is open, before and after the login. It can be changed
  await give.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A clinic for the high villages');
  const amount = page.getByLabel('Amount in whole rupees');
  await expect(amount).toHaveValue('500');
  await expect(page.getByRole('heading', { name: 'Money' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Money' })).toBeInViewport();
  await expect(page.getByText('₹1,500 after your donation')).toBeVisible();
  await expect(page.getByText("You'll log in first, then come back here with the amount still filled in.")).toBeVisible();
  await amount.fill('2001');
  await page.getByRole('button', { name: 'Donate', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('This campaign only needs ₹2,000 more.');
  await amount.fill('600');
  await page.getByRole('button', { name: 'Donate ₹600' }).click();
  await submitLogin(page, email);
  await expect(page).toHaveURL(`/campaigns/${clinic.slug}`);
  await expect(amount).toHaveValue('600');
  await expect(page.getByText('You will have given ₹600')).toBeVisible();
  await page.waitForTimeout(300);
  expect(paid.filter((url) => !url.endsWith('/donations/me'))).toEqual([]);

  // Used up. In a drive the panel opens too, and "Donate money" closes it
  await page.reload();
  await expect(amount).toHaveValue('');
  await page.goto(`/campaigns/${drive.slug}?donate=500`);
  await expect(amount).toHaveValue('500');
  await expect(page).toHaveURL(`/campaigns/${drive.slug}`);
  await page.getByRole('button', { name: 'Donate money' }).click();
  await expect(amount).toHaveCount(0);

  // Anybody can write such a link. The usual checks are there, and creators can't give
  for (const [text, value] of [['99999', '99999'], ['-5', ''], ['1.5', ''], ['<b>', ''], ['', '']]) {
    await page.goto(`/campaigns/${drive.slug}?${new URLSearchParams({ donate: text })}`);
    await expect(amount, text).toHaveValue(value);
    if (value) await expect(page.getByRole('alert')).toHaveText('This campaign only needs ₹5,000 more.');
  }
  await creator.goto(`/campaigns/${drive.slug}?donate=500`);
  await expect(creator.getByText('This is your campaign')).toBeVisible();
  await expect(creator.getByLabel('Amount in whole rupees')).toHaveCount(0);

  // They didn't say how much
  await openGive(page, PLACE);
  await locate(page);
  await ask(page, 'some time');
  await page.getByRole('button', { name: 'Add money' }).click();
  await expect(page.getByRole('heading', { name: 'Who can use your money and your time' })).toBeVisible();
  await card(page, 'Before the snow').getByRole('link', { name: 'Give money' }).click();
  await expect(amount).toHaveValue('');
});

test('a place that was searched for is shown with its city and state', async ({ openAs }) => {
  const FULL = 'Hazratganj, Lucknow, Uttar Pradesh, 226001, India';
  const page = await openAs();
  await page.route(/nominatim/, (route) => {
    expect(new URL(route.request().url()).searchParams.get('addressdetails')).toBe('1');
    return route.fulfill({
      json: [
        { place_id: 1, display_name: FULL, lat: '26.85', lon: '80.94', address: { suburb: 'Hazratganj', city: 'Lucknow', state: 'Uttar Pradesh', postcode: '226001', country: 'India' } },
        { place_id: 3, display_name: 'New Delhi, Delhi, 110001, India', lat: '28.61', lon: '77.2', address: { city: 'New Delhi', state: 'Delhi', postcode: '110001' } },
        { place_id: 2, display_name: '226010, Uttar Pradesh, India', lat: '26.86', lon: '80.99', address: { postcode: '226010', state_district: 'Lucknow', state: 'Uttar Pradesh' } },
      ],
    });
  });
  await page.goto('/give');
  const choose = async (address) => {
    await page.getByLabel('Search for a place').fill('Hazratganj');
    await page.getByRole('button', { name: 'Search' }).click();
    await page.getByRole('button', { name: address }).click();
  };
  await choose(FULL);
  const chosen = page.locator('form').getByText('Near', { exact: false }).filter({ hasText: 'Lucknow' }).last();
  await expect(chosen.locator('[aria-hidden]')).toHaveText('Lucknow, Uttar Pradesh');
  await expect(chosen.locator('[aria-hidden]')).toBeInViewport();
  await expect(chosen).toHaveAttribute('title', FULL);
  // What a screen reader gets
  expect((await chosen.locator('.sr-only').boundingBox()).width).toBe(1);
  await expect(chosen.locator('.sr-only')).toHaveText(FULL);

  // Without a city, its district
  await page.getByRole('button', { name: 'Change place' }).click();
  await choose('226010, Uttar Pradesh, India');
  await expect(chosen.locator('[aria-hidden]')).toHaveText('Lucknow, Uttar Pradesh');

  // The state isn't said twice
  await page.getByRole('button', { name: 'Change place' }).click();
  await choose('New Delhi, Delhi, 110001, India');
  await expect(page.getByRole('main').locator('strong[aria-hidden]')).toHaveText('New Delhi');
});

const place = (page) => page.getByLabel('Search for a place');

test('the place is one field with the search in it, and one line afterwards', async ({ openAs }) => {
  const page = await openAs();
  const searches = [];
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(/nominatim/, async (route) => {
    searches.push(route.request().url());
    if (searches.length === 1) await held;
    await route.fallback();
  });
  await page.goto('/give');
  const search = page.getByRole('button', { name: 'Search', exact: true });
  const useMine = page.getByRole('button', { name: 'Use my location' });
  const form = page.locator('form');

  await expect(form.getByRole('heading')).toHaveText(['Where are you?']);
  await expect(place(page)).toHaveAttribute('placeholder', 'City, area or address');
  await expect(form.getByText('Use your location, or search for a place.')).toHaveCount(0);
  // The label is only there for screen readers
  expect((await form.getByText('Search for a place', { exact: true }).boundingBox()).width).toBe(1);
  await expect(form.getByText('It is not saved')).toHaveCount(0);
  await expect(place(page)).toHaveAccessibleDescription(NOTE);

  for (const width of [360, 768, 1280, 1440]) {
    const at = `${width}px`;
    await page.setViewportSize({ width, height: 800 });
    const [whole, field, icon, mine, main] = await Promise.all(
      [form, place(page), search, useMine, find(page)].map((part) => part.boundingBox()));
    expect(field.width, at).toBe(whole.width);
    expect(main.width, at).toBe(whole.width);
    // In the field, at its right end, and as high as a finger needs
    expect([icon.width, icon.height], at).toEqual([44, 44]);
    expect(field.x + field.width - icon.x - icon.width, at).toBeLessThan(2);
    expect(Math.abs(field.y + field.height / 2 - icon.y - icon.height / 2), at).toBeLessThan(1);
    expect(mine.y, at).toBeGreaterThan(field.y + field.height);
    expect(mine.y - field.y - field.height, at).toBeLessThan(10);
  }
  await expect(useMine).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(useMine).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');

  // The button keeps the focus while it searches, and asks only once
  await place(page).fill('Nagpur');
  await place(page).press('Tab');
  await expect(search).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(search).toBeDisabled();
  await expect(search).toBeFocused();
  // Read out, because the loading sign can only be seen
  const status = form.getByRole('status').filter({ hasText: /Searching…|place found/ });
  await expect(status).toHaveText('Searching…');
  expect((await status.boundingBox()).width).toBe(1);
  release();
  await expect(page.getByRole('button', { name: 'Nagpur, India' })).toBeVisible();
  await expect(status).toHaveText('1 place found.');
  expect(searches).toHaveLength(1);

  // Enter searches too, and doesn't send the form
  await place(page).fill('Na');
  await place(page).press('Enter');
  await expect(page.getByText('Please type at least 3 letters.')).toBeVisible();
  await place(page).fill('Nagpur');
  await place(page).press('Enter');
  await expect(page.getByText('Write what you have first')).toHaveCount(0);

  // What the browser says is below, and the field is marked when it is missing
  await sentence(page).fill('hello there');
  await find(page).click();
  await expect(place(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(place(page)).toHaveAccessibleDescription(/Say where you are first/);
  await useMine.click();
  await expect(form.getByText('Your location is not shared with this site.')).toBeVisible();
  await expect(place(page)).toHaveAttribute('aria-invalid', 'false');

  await place(page).fill('Nagpur');
  await place(page).press('Enter');
  await page.getByRole('button', { name: 'Nagpur, India' }).click();
  await expect(page.getByRole('button', { name: 'Change place' })).toBeVisible();
  await expect(form.getByRole('heading')).toHaveCount(0);
  await expect(place(page)).toHaveCount(0);
  await expect(useMine).toHaveCount(0);
  const line = form.getByRole('paragraph').filter({ hasText: 'Near Nagpur, India' });
  expect((await line.boundingBox()).height).toBeLessThanOrEqual(44);
});

/** The request for the list. A search has something in it, or another distance. */
const isForList = (request) => {
  if (!request.url().endsWith('/offers/matches')) return false;
  const { items, money, time, radius } = request.postDataJSON();
  return items.length === 0 && money && time && radius === 200;
};
/** Answers it. The others go to the server. */
const answerAsked = (page, answer) =>
  page.route(`${API}/offers/matches`, (route) => {
    if (!isForList(route.request())) return route.fallback();
    return typeof answer === 'function' ? answer(route) : route.fulfill({
      json: {
        status: 'success',
        data: { goods: [], total: 0, totalEverywhere: 0, fundraisers: [], events: [], wanted: [], ...answer },
      },
    });
  });
const rowsOf = (page) => asked(page).getByRole('button');
const expectRows = (page, names) =>
  expect(rowsOf(page)).toHaveText(names.map((name) => `${name} in your text`));
const ROWS = ['Woollen caps', 'Blankets', 'Rice', 'Soap', 'Tents', 'Books'];
const [TIME_ROW, MONEY_ROW] = ['A few hours of your time', 'Money, any amount'];

/** The address search finds these two, which are where a test has its campaigns. */
const knowTowns = (page, towns) => page.route(/nominatim/, (route) => {
  const states = { Lucknow: 'Uttar Pradesh', 'New Delhi': 'Delhi' };
  const city = new URL(route.request().url()).searchParams.get('q');
  const [lon, lat] = towns[city].map(String);
  return route.fulfill({
    json: [{ place_id: 1, display_name: `${city}, ${states[city]}, India`, lon, lat, address: { city, state: states[city] } }],
  });
});
const chooseTown = async (page, city) => {
  await place(page).fill(city);
  await place(page).press('Enter');
  await page.getByRole('button', { name: `${city}, ` }).click();
  await expect(page.getByRole('button', { name: 'Change place' })).toBeVisible();
};
const DRIVE = {
  type: 'community-drive', participantGoal: 5, amountNeeded: 5000,
  payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
};

test('the list waits for the place, and says what people near it need', async ({ openAs }) => {
  const TOWNS = { Lucknow: [60.2, 45.1], 'New Delhi': [30.4, 45.3] };
  await setUp(openAs, TOWNS.Lucknow, [
    { title: 'Books for the river school', km: 3, items: [{ name: 'Books', needed: 9 }, { name: 'Pens', needed: 9 }] },
    { title: 'Winter by the river', km: 20, items: ['RICE', 'Woollen caps', 'Tents', 'Stoves'].map((name) => ({ name, needed: 9 })) },
    { title: 'A kitchen by the river', km: 8, items: [{ name: 'Rice', needed: 9 }, { name: 'Soap', needed: 9 }] },
    { title: 'A bridge for the river', km: 150, ...DRIVE },
  ]);
  await setUp(openAs, TOWNS['New Delhi'], [
    { title: 'A clinic behind the hills', km: 190, ...MONEY },
    { title: 'Lamps for another town', km: 215, items: [{ name: 'Lamps', needed: 9 }] },
    { title: 'Clean another town', km: 220, type: 'participation' },
  ]);
  const page = await openAs();
  await knowTowns(page, TOWNS);
  await page.addInitScript(() => {
    window.locating = 0;
    const { geolocation } = navigator;
    const locate = geolocation.getCurrentPosition.bind(geolocation);
    geolocation.getCurrentPosition = (...how) => { window.locating += 1; locate(...how); };
  });
  const lists = [];
  page.on('request', (request) => { if (isForList(request)) lists.push(request.postDataJSON()); });

  // The place comes first. Nobody asks the browser, or the server, before there is one
  await page.goto('/give');
  await expect(asked(page)).toHaveText('What people near you needChoose where you are to see it here.');
  await expect(rowsOf(page)).toHaveCount(0);
  expect((await place(page).boundingBox()).y).toBeLessThan((await sentence(page).boundingBox()).y);
  expect(await page.evaluate(() => window.locating)).toBe(0);
  expect(lists).toEqual([]);

  const panel = page.locator('form').locator('..');
  const widths = {};
  const expectLayout = async () => {
    for (const size of [360, 768, 960, 1280, 1440]) {
      const at = `${size}px`;
      await page.setViewportSize({ width: size, height: 800 });
      const [form, side, ...rows] = await Promise.all(
        [panel, asked(page), ...await rowsOf(page).all()].map((part) => part.boundingBox()));
      widths[size] ??= form.width;
      expect(form.width, at).toBe(widths[size]);
      if (size < 960) expect(side.y, at).toBeGreaterThan(form.y + form.height);
      else expect(side.y, at).toBe(form.y);
      for (const { x, width, height } of rows) {
        expect(x, at).toBeGreaterThanOrEqual(side.x);
        expect(x + width, at).toBeLessThanOrEqual(side.x + side.width);
        expect(height, at).toBe(48);
      }
      expect(await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth), at).toBe(0);
    }
  };
  await expectLayout();

  // While it loads, there are shapes where the buttons will be, and nothing says to tap
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await answerAsked(page, async (route) => { await held; await route.continue(); });
  await chooseTown(page, 'Lucknow');
  const list = asked(page).getByRole('list');
  await expect(asked(page)).toHaveAccessibleName('People near Lucknow are asking for');
  await expect(list).toHaveAttribute('aria-busy', 'true');
  const waiting = await list.locator('li').first().boundingBox();
  const hint = asked(page).getByText('Tap what you have to add it.');
  await expect(hint).toBeHidden();
  release();

  // The nearest first, each name once, at most six. The drive needs money and people
  await expectRows(page, ['Books', 'Pens', 'Rice', 'Soap', 'Woollen caps', 'Tents', TIME_ROW, MONEY_ROW]);
  const row = await rowsOf(page).first().boundingBox();
  expect([row.x, row.y, row.height]).toEqual([waiting.x, waiting.y, waiting.height]);
  await expect(hint).toBeVisible();
  await expect(asked(page)).not.toContainText(/\d|km|No goods/);
  await expect(page.getByRole('article')).toHaveCount(0);
  const [lng, lat] = TOWNS.Lucknow;
  expect(lists).toEqual([{ items: [], money: true, time: true, radius: 200, lng, lat }]);
  await expectLayout();

  // What was tapped stays in the text at another place, and can be found there
  await rowsOf(page).filter({ hasText: 'Woollen caps' }).click();
  await rowsOf(page).filter({ hasText: MONEY_ROW }).click();
  await page.getByRole('button', { name: 'Change place' }).click();
  await expect(asked(page)).toHaveAccessibleName('What people near you need');
  await expect(sentence(page)).toHaveValue('Woollen caps, Money, any amount');
  await chooseTown(page, 'New Delhi');

  // What is more than 200 km away doesn't count
  await expect(asked(page)).toHaveAccessibleName('People near New Delhi are asking for');
  await expectRows(page, [MONEY_ROW]);
  const noGoods = asked(page).getByText('No goods are needed here right now.');
  await expect(noGoods).toBeVisible();
  const money = await rowsOf(page).boundingBox();
  expect((await noGoods.boundingBox()).y).toBeGreaterThan(money.y + money.height);
  await expect(rowsOf(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sentence(page)).toHaveValue('Woollen caps, Money, any amount');
  await expectLayout();
  await rowsOf(page).click();
  await expect(sentence(page)).toHaveValue('Woollen caps');

  // Where the browser says, and nobody needs anything
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: -140.2, latitude: -48.7 });
  await page.getByRole('button', { name: 'Change place' }).click();
  expect(await page.evaluate(() => window.locating)).toBe(0);
  await locate(page);
  await expect(asked(page).getByRole('heading')).toHaveText('Nobody near you is asking for anything right now');
  await expect(asked(page).getByRole('paragraph').first()).toHaveText('You can still look through all campaigns.');
  await expect(rowsOf(page)).toHaveCount(0);
  await expect(asked(page).getByRole('list')).toHaveCount(0);
  await expect(hint).toHaveCount(0);
  await expectLayout();

  // There is a way on, and back
  const all = asked(page).getByRole('link', { name: 'look through all campaigns' });
  await page.setViewportSize({ width: 360, height: 800 });
  expect((await all.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.setViewportSize({ width: 1440, height: 800 });
  await all.click();
  await expect(page).toHaveURL('/campaigns');
  await expect(page.getByRole('heading', { level: 1, name: 'Campaigns' })).toBeVisible();
  await page.goBack();
  await expect(asked(page)).toHaveAccessibleName('Nobody near you is asking for anything right now');

  // No answer: only the form, as wide as before
  await page.unroute(`${API}/offers/matches`);
  await answerAsked(page, (route) => route.abort());
  await page.getByRole('button', { name: 'Change place' }).click();
  await locate(page);
  await expect(asked(page)).toHaveCount(0);
  await expect(find(page)).toBeVisible();
  expect((await panel.boundingBox()).width).toBe(widths[1440]);
});

test('from the home page to the results, at two places', async ({ openAs }) => {
  const TOWNS = { Lucknow: [60.2, 52.1], 'New Delhi': [30.4, 52.3] };
  await setUp(openAs, TOWNS.Lucknow, [
    { title: 'Blankets for the ghats', km: 6, items: [{ name: 'Blankets', needed: 35 }] },
    { title: 'A clinic by the ghats', km: 120, ...MONEY },
  ]);
  await setUp(openAs, TOWNS['New Delhi'], [{ title: 'A shelter by the fort', km: 5, ...MONEY }]);
  const page = await openAs();
  await knowTowns(page, TOWNS);
  await page.goto('/');
  await sentence(page).fill('10 kambal, a sofa and ₹500');
  await find(page).click();
  await expect(page).toHaveURL('/give');
  await expect(place(page)).toBeFocused();
  await expect(sentence(page)).toHaveValue('10 kambal, a sofa and ₹500');

  // Without a place it says so at its field, and nothing is sent
  const sent = [];
  page.on('request', (request) => { if (request.method() === 'POST') sent.push(request.url()); });
  await find(page).click();
  await expect(place(page)).toBeFocused();
  await expect(place(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(place(page)).toHaveAccessibleDescription(/Say where you are first/);
  expect(sent).toEqual([]);

  await chooseTown(page, 'Lucknow');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(asked(page)).toHaveAccessibleName('People near Lucknow are asking for');
  await find(page).click();
  const title = 'Who can use what you have';
  const [near, further] = ['Within 25 km', 'Look within 200 km'];
  await expect.poll(() => outline(page)).toEqual([title, near, 'Who needs your goods', 'card', further]);
  const line = page.getByText(/^Nobody within/);
  await expect(line).toHaveText('Nobody within 25 km needs sofa or money right now.');
  await expect(rowOf(page, 'Sofa')).toHaveText('SofaNot needed nearby');
  await expect(rowOf(page, 'Kambal')).not.toContainText('Not needed');

  // Further away there is something new, so it doesn't say that this is all
  const everything = page.getByText("That's everything within 200 km.");
  await page.getByRole('button', { name: further }).click();
  await expect.poll(() => outline(page)).toEqual([
    title, 'Within 200 km', 'Who needs your goods', 'card', 'Fundraisers near you', 'card',
  ]);
  await expect(line).toHaveText('Nobody within 200 km needs sofa right now.');
  await expect(everything).toHaveCount(0);

  // At the other place, only the money is needed. Its group is the first one
  await page.getByRole('button', { name: 'Change place' }).click();
  await chooseTown(page, 'New Delhi');
  await find(page).click();
  await expect.poll(() => outline(page)).toEqual([title, 'Within 200 km', 'Fundraisers near you', 'card']);
  await expect(line).toHaveText('Nobody within 200 km needs kambal or sofa right now.');
  await expect(everything).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Distance' }).click();
  await page.getByRole('option', { name: near }).click();
  await page.getByRole('button', { name: further }).click();
  await expect(everything).toBeVisible();
  await expect(page.getByRole('button', { name: further })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: title })).toBeFocused();

  // The line is below the campaigns, and what it says after that is below the line
  for (const width of [360, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const [one, two, three] = await Promise.all(
      [card(page, 'fort'), line, everything].map((part) => part.boundingBox()));
    const at = `${width}px`;
    expect(two.y, at).toBeGreaterThan(one.y + one.height);
    expect(three.y, at).toBeGreaterThanOrEqual(two.y + two.height);
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth), at).toBe(0);
  }

  // Another question starts anew
  await ask(page, '₹500');
  await expect(everything).toHaveCount(0);
});

test('before anything is typed, it says that an AI reads the text', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/give');
  await expect(sentence(page)).toHaveValue('');
  const note = page.locator('form').getByText(NOTE, { exact: true });
  for (const width of [360, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(note, `${width}px`).toBeInViewport({ ratio: 1 });
  }
  await expect(sentence(page)).toHaveAccessibleDescription(NOTE);
  await expect(page.getByText(/Gemini/)).toHaveCount(0);
  await sentence(page).fill('10 kambal');
  await expect(note).toBeVisible();
});

test('a row adds its words to the text, and takes only these out again', async ({ openAs }) => {
  const PLACE = [89.9, 37.2];
  await setUp(openAs, PLACE, [
    { title: 'Blankets for the pass', km: 3, items: [{ name: 'Blankets', needed: 35 }] },
  ]);
  const page = await openAs();
  await answerAsked(page, {
    wanted: ROWS.map((name) => ({ name, units: ['pieces'], distance: 3 })), fundraisers: [{}], events: [{}],
  });
  const sent = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && !isForList(request)) sent.push(request.url());
  });
  await openGive(page, PLACE);
  await locate(page);
  const row = (name) => asked(page).getByRole('button', { name: `${name} in your text`, exact: true });
  const expectAdded = async (...names) => {
    for (const name of ROWS) {
      const isAdded = names.includes(name);
      await expect(row(name), name).toHaveAttribute('aria-pressed', String(isAdded));
      await expect(row(name).locator(isAdded ? '.lucide-check' : '.lucide-plus'), name).toBeVisible();
    }
  };

  await expectAdded();
  await row('Woollen caps').click();
  await expect(sentence(page)).toHaveValue('Woollen caps');
  await row('Blankets').click();
  await expect(sentence(page)).toHaveValue('Woollen caps, Blankets');
  await expectAdded('Woollen caps', 'Blankets');
  await row('Woollen caps').click();
  await expect(sentence(page)).toHaveValue('Blankets');
  await expectAdded('Blankets');
  await row('Blankets').click();
  await expect(sentence(page)).toHaveValue('');
  await expectAdded();

  // With the keyboard. The focus stays on the row
  await row('Soap').focus();
  await page.keyboard.press('Space');
  await expect(row('Soap')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(row('Tents')).toBeFocused();
  await expect(row('Tents')).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(sentence(page)).toHaveValue('Soap, Tents');
  await page.keyboard.press('Enter');
  await expect(sentence(page)).toHaveValue('Soap');
  await row('Soap').click();

  // What somebody wrote themselves stays, also the same word
  await sentence(page).fill('I have Blankets ');
  await expectAdded();
  await row('Blankets').click();
  await expect(sentence(page)).toHaveValue('I have Blankets, Blankets');
  await sentence(page).fill('I have 10 Blankets, Blankets');
  await sentence(page).fill('I have 10 Blankets, Blankets and a tent');
  await expectAdded('Blankets');
  await row('Blankets').click();
  await expect(sentence(page)).toHaveValue('I have 10 Blankets and a tent');

  // Words that were changed are theirs, and an example replaces everything
  await row('Rice').click();
  await sentence(page).fill('I have 10 Blankets and a tent, Rices');
  await expectAdded();
  await sentence(page).fill('');
  await row('Rice').click();
  await page.getByRole('button', { name: '10 blankets' }).click();
  await expect(sentence(page)).toHaveValue('I have 10 blankets');
  await expectAdded();

  // No room for more
  await sentence(page).fill('x'.repeat(290));
  await expect(row('Rice')).toBeEnabled();
  await expect(row('Woollen caps')).toBeDisabled();
  await expect(asked(page).getByRole('status')).toHaveText('Your text is full. Make it shorter to add more.');
  await sentence(page).fill('');
  await expect(asked(page).getByRole('status')).toHaveText('');

  // Time in the words of the visitor. It goes along to other pages and back
  await row('A few hours of your time').click();
  await row('Money, any amount').click();
  await row('Blankets').click();
  await expect(sentence(page)).toHaveValue('A few hours of my time, Money, any amount, Blankets');
  await page.getByRole('banner').getByRole('link', { name: 'Campaigns' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Campaigns' })).toBeVisible();
  await page.goBack();
  await expectAdded('Blankets');
  await row('Money, any amount').click();
  await expect(sentence(page)).toHaveValue('A few hours of my time, Blankets');
  expect(sent).toEqual([]);

  // The results replace it, until there is another place
  await sentence(page).fill('kambal, Blankets');
  await expect(asked(page)).toBeVisible();
  await find(page).click();
  await expect(card(page, 'Blankets for the pass')).toBeVisible();
  await expect(asked(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Change place' }).click();
  await expect(results(page)).toHaveCount(0);
  await expect(asked(page)).toHaveAccessibleName('What people near you need');
  await expect(sentence(page)).toHaveValue('kambal, Blankets');
  await locate(page);
  await expect(asked(page)).toHaveAccessibleName('People near you are asking for');
  await expect(row('Blankets')).toBeVisible();
});

const LONG_ROW = 'Hand-knitted woollen sweaters, scarves and mittens for children between two and twelve years of age';

for (const colorScheme of ['light', 'dark']) {
  test(`what people ask for are buttons as wide as their text, ${colorScheme}`, async ({ openAs }) => {
    const PLACE = colorScheme === 'light' ? [89.9, 41.2] : [89.9, 43.2];
    const page = await openAs();
    await page.emulateMedia({ colorScheme });
    let names = [LONG_ROW, ...ROWS.slice(1)];
    await answerAsked(page, (route) => route.fulfill({
      json: {
        status: 'success',
        data: {
          goods: [], total: 0, totalEverywhere: 0,
          wanted: names.map((name) => ({ name, units: ['pieces'], distance: 3 })),
          fundraisers: [{}], events: names.length ? [{}] : [],
        },
      },
    }));
    await openGive(page, PLACE);
    await locate(page);
    await expectRows(page, [...names, TIME_ROW, MONEY_ROW]);
    const long = rowsOf(page).first();
    const rice = rowsOf(page).filter({ hasText: 'Rice' });
    const boxes = async () => Promise.all((await rowsOf(page).all()).map((one) => one.boundingBox()));
    const lookOf = (part) => part.evaluate((element) => {
      const { color, backgroundColor, borderTopColor, borderTopWidth, boxShadow } = getComputedStyle(element);
      return { color, backgroundColor, borderTopColor, borderTopWidth, boxShadow };
    });
    /** Its colours fade, so this waits for the end. */
    const settle = () => rice.evaluate((button) =>
      Promise.allSettled(button.getAnimations().map(({ finished }) => finished)));

    // The surface and border of a field, in the size that was asked for
    await expect(rice).toHaveCSS('font-size', '17px');
    await expect(rice).toHaveCSS('font-weight', '600');
    await expect(rice).toHaveCSS('padding-left', '16px');
    await expect(rice).toHaveCSS('padding-right', '16px');
    await expect(rice).toHaveCSS('border-radius', '10px');
    const plain = await lookOf(rice);
    const field = await lookOf(sentence(page));
    expect(plain).toEqual(field);
    const icon = await rice.locator('svg').boundingBox();
    expect(icon.x).toBeLessThan((await rice.boundingBox()).x + 20);

    // Next to each other, 12px apart, and never wider than the column
    for (const width of [360, 768, 1280, 1440]) {
      const at = `${width}px`;
      await page.setViewportSize({ width, height: 800 });
      const side = await asked(page).boundingBox();
      const all = await boxes();
      expect(new Set(all.map(({ height }) => height)), at).toEqual(new Set([48]));
      expect(all[0].width, at).toBeLessThanOrEqual(side.width);
      expect(all.slice(1).some(({ x }) => x > side.x), at).toBe(true);
      all.slice(1).forEach((box, index) => {
        const before = all[index];
        if (box.y === before.y) expect(box.x - before.x - before.width, at).toBeCloseTo(12, 1);
        else expect([box.x, box.y - before.y], at).toEqual([side.x, 60]);
      });
      // A long name is cut off, but not for screen readers
      const isCut = await long.locator('span').first().evaluate((span) => span.scrollWidth > span.clientWidth);
      expect(isCut, at).toBe(true);
      expect(all[0].width, at).toBeCloseTo(side.width, 0);
      await expect(long).toHaveAccessibleName(`${LONG_ROW} in your text`);
      expect(await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth), at).toBe(0);
    }

    // Under the mouse it has the neutral fill, and once added a border in the text colour
    await rice.hover();
    await settle();
    const hovered = await lookOf(rice);
    expect(hovered).toEqual({ ...plain, backgroundColor: hovered.backgroundColor });
    expect(hovered.backgroundColor).not.toBe(plain.backgroundColor);
    const before = await boxes();
    await rice.click();
    await page.mouse.move(0, 0);
    await settle();
    await expect(rice).toHaveAttribute('aria-pressed', 'true');
    await expect(rice.locator('.lucide-check')).toBeVisible();
    const chosen = await lookOf(rice);
    expect([chosen.backgroundColor, chosen.borderTopColor]).toEqual([hovered.backgroundColor, plain.color]);
    expect(chosen.boxShadow).toContain('0.5px inset');
    expect(await boxes()).toEqual(before);

    // With the keyboard: the outline of everything else, and Space and Enter
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(rice).toBeFocused();
    await expect(rice).toHaveCSS('outline-style', 'solid');
    await expect(rice).toHaveCSS('outline-width', '2px');
    await expect(rice).toHaveCSS('outline-offset', '2px');
    await page.keyboard.press('Space');
    await expect(rice).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Enter');
    await expect(rice).toHaveAttribute('aria-pressed', 'true');

    // A single one is as wide as its text too
    names = [];
    await page.getByRole('button', { name: 'Change place' }).click();
    await locate(page);
    await expectRows(page, [MONEY_ROW]);
    for (const width of [360, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      expect((await rowsOf(page).boundingBox()).width, `${width}px`).toBeLessThan(220);
    }
  });
}

test('the text field is outlined for a moment when something is added to it', async ({ openAs }) => {
  const page = await openAs();
  await answerAsked(page, {
    wanted: ROWS.map((name) => ({ name, units: ['pieces'], distance: 3 })), fundraisers: [], events: [],
  });
  await openGive(page, [89.9, 45.2]);
  await locate(page);
  await expect(rowsOf(page)).toHaveCount(6);

  /** Taps it, and says at once what the field looks like and for how long. */
  const tap = (name) => rowsOf(page).filter({ hasText: name }).evaluate((button) => {
    const field = document.getElementById('give-text');
    button.click();
    const { outlineStyle, outlineWidth, outlineColor, color } = getComputedStyle(field);
    return {
      outline: outlineStyle === 'none' ? null : [outlineWidth, outlineColor === color],
      times: field.getAnimations()
        .filter((one) => !(one instanceof CSSTransition))
        .map(({ effect }) => effect.getTiming().duration),
    };
  });
  const NOTHING = { outline: null, times: [] };

  const { y, height } = await sentence(page).boundingBox();
  expect(await tap('Rice')).toEqual({ outline: ['2px', true], times: [600] });
  await expect(sentence(page)).toHaveValue('Rice');
  await expect(sentence(page)).toHaveCSS('outline-style', 'none');
  const after = await sentence(page).boundingBox();
  expect([after.y, after.height]).toEqual([y, height]);

  // Not when it is taken out again, and not for people who want less motion
  expect(await tap('Rice')).toEqual(NOTHING);
  await expect(sentence(page)).toHaveValue('');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await tap('Soap')).toEqual(NOTHING);
  await expect(sentence(page)).toHaveValue('Soap');
});

test('with a sentence from the home page, the place comes next', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1, name: 'What can you give?' });
  const viaHeader = () => page.getByRole('banner').getByRole('link', { name: 'What can you give?' }).click();

  // Without one, the focus is on the heading, as on every page
  await viaHeader();
  await expect(heading).toBeFocused();
  await page.goBack();
  await sentence(page).fill('10 kambal');
  await find(page).click();
  await expect(page).toHaveURL('/give');
  await expect(place(page)).toBeFocused();
  await expect(place(page)).toBeInViewport();

  // With Back it doesn't jump there
  await page.getByRole('banner').getByRole('link', { name: 'Campaigns' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Campaigns' })).toBeVisible();
  await page.goBack();
  await expect(heading).toBeFocused();
  await page.waitForTimeout(100);
  await expect(heading).toBeFocused();

  // The place is known already
  await place(page).fill('Nagpur');
  await place(page).press('Enter');
  await page.getByRole('button', { name: 'Nagpur, India' }).click();
  await page.getByRole('link', { name: 'Utthan' }).first().click();
  await expect(page.getByRole('heading', { name: 'Ways to help' })).toBeVisible();
  await find(page).click();
  await expect(heading).toBeFocused();
  await expect(page.getByRole('button', { name: 'Change place' })).toBeVisible();
});
