import {
  createCampaign, donate, DRIVE, expect, moderate, OLDEST_FIRST, openApproved, openNewcomer,
  test, typeButton,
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
    await expect(card.getByText('Education', { exact: true })).toBeVisible();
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

test('opening a card shows the campaign at once, and nothing moves later', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Quick look', 'Swings for the park', 'community-drive', DRIVE);
  const donor = await openNewcomer(openAs, 'Early donor');
  await donate(donor, campaign, 400);

  const page = await openAs();
  await page.addInitScript(() => {
    window.sewn = 0;
    document.addEventListener('animationstart', ({ animationName }) => {
      if (animationName.startsWith('stitch-')) window.sewn += 1;
    });
  });
  const countSewn = () => page.evaluate(() => window.sewn);

  // The gifts are sewn in, and the card stays where it is
  await page.goto('/campaigns');
  const card = cardOf(page, campaign);
  await expect(card).toBeVisible();
  const before = await card.boundingBox();
  await card.getByText('of 5 joined').scrollIntoViewIfNeeded();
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
