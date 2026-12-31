import { expect, openNewcomer, settle, test } from './helpers.js';

// "Show all" in My donations. Where Money and Goods are beside each other, the
// list scrolls inside its panel. The lists are made up here, see myDashboard.

// Otherwise this browser hides all scrollbars, and they take no space
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const campaign = { title: 'Rebuild the community library in Ambazari', slug: 'some', isPublic: true };
const onDay = (i) => new Date(Date.UTC(2026, 5, 28 - i, 6)).toISOString();
const DONATIONS = [
  ...Array.from({ length: 9 }, (_, i) => ({
    _id: `d${i}`, status: i % 3 === 1 ? 'refunded' : 'captured', amount: 1234567, campaign, createdAt: onDay(i),
  })),
  ...Array.from({ length: 4 }, (_, i) => ({
    _id: `n${i}`, status: 'created', amount: 500, campaign, createdAt: onDay(20 + i),
  })),
];
const PLEDGES = Array.from({ length: 20 }, (_, i) => ({
  _id: `p${i}`, status: i === 0 ? 'pledged' : 'collected', campaign, createdAt: onDay(i),
  items: [{ item: 'Rice', quantity: i + 1, unit: 'kg' }], preferredCollectionDate: onDay(0),
}));

const LISTS = [
  { panel: 'Money', label: 'Your donations', noun: 'donations', count: 9, total: 9 },
  // One more still waits, and is above the list
  { panel: 'Goods', label: 'Your collected pledges', noun: 'pledges', count: 19, total: 19 },
];
const panelOf = (page, { panel }) => page.getByRole('region', { name: panel, exact: true });
const regionOf = (page, { label }) => page.getByRole('region', { name: label, exact: true });
const rowsOf = (page, { label }) => page.getByRole('list', { name: label, exact: true }).getByRole('listitem');
const showAll = (page, { noun, total }) => page.getByRole('button', { name: `Show all ${total} ${noun}` });
const showFewer = (page, { noun }) => page.getByRole('button', { name: `Show fewer ${noun}` });

async function open(page, { width, height = 900 }) {
  await page.setViewportSize({ width, height });
  await page.goto('/dashboard?tab=donations');
  for (const list of LISTS) await expect(rowsOf(page, list)).toHaveCount(5);
  await settle(page);
}

const openDonations = async (openAs) => {
  const page = await openNewcomer(openAs, 'Asha Rao');
  for (const [url, donations] of [['**/donations/me', DONATIONS], ['**/goods-donations/my', PLEDGES]]) {
    await page.route(url, (route) => route.fulfill({ json: { status: 'success', data: { donations } } }));
  }
  return page;
};

/** Where both panels and what never scrolls in them are, and how far the page is scrolled. */
const readPage = (page) => page.evaluate(() => ({
  scrolled: scrollY,
  height: document.documentElement.scrollHeight,
  places: [...document.querySelectorAll('main section, main section :is(h3, h4), main section button')].map((one) => {
    const { x, y, width, height } = one.getBoundingClientRect();
    // The link has other words when it was used
    return [x, y, one.matches('button') ? 0 : width, height].map((number) => Math.round(number * 2) / 2);
  }),
}));

const scrolledBy = (region) => region.evaluate((box) => box.scrollTop);

/**
 * Press a key that scrolls the list, and wait until it has come to a stop. It is
 * where it should be a moment earlier, but the browser still drops a key then.
 */
async function pressToScroll(page, region, key) {
  const scroll = await region.evaluateHandle((box) => {
    const from = box.scrollTop;
    const end = new Promise((resolve) => {
      box.addEventListener('scrollend', () => box.scrollTop !== from && resolve());
    });
    return { end };
  });
  await page.keyboard.press(key);
  await scroll.evaluate(({ end }) => end);
}

// With less motion, styles are only there a moment later
for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`an opened list scrolls in its panel, and nothing else moves, motion: ${reducedMotion}`, async ({ openAs }) => {
    test.setTimeout(60_000);
    const page = await openDonations(openAs);
    await page.emulateMedia({ reducedMotion });

    for (const width of [960, 1280, 1440]) {
      await open(page, { width });
      for (const list of LISTS) {
        await showAll(page, list).scrollIntoViewIfNeeded();
        const before = await readPage(page);
        const textWidth = await rowsOf(page, list).first().evaluate((row) => row.clientWidth);
        await showAll(page, list).click();
        await expect(rowsOf(page, list)).toHaveCount(list.count);
        await expect(rowsOf(page, list).nth(5)).toBeFocused();
        await expect(rowsOf(page, list).nth(5)).toBeInViewport({ ratio: 0.95 });
        expect(await readPage(page), `${list.panel} opened, ${width}px`).toEqual(before);

        const region = regionOf(page, list);
        await expect(region).toHaveAttribute('tabindex', '0');
        const look = await region.evaluate((box) => {
          const row = box.querySelector('li');
          const frame = box.closest('section').getBoundingClientRect();
          const { left, right } = box.getBoundingClientRect();
          return {
            bar: box.offsetWidth - box.clientWidth,
            space: Math.round(right - (box.offsetWidth - box.clientWidth) - row.getBoundingClientRect().right),
            // The outline is 4px outside it
            isOutlineInside: left - 4 > frame.left && right + 4 < frame.right,
            sideways: getComputedStyle(box).overflowX,
            textWidth: row.clientWidth,
          };
        });
        expect(look, `${list.panel}, ${width}px`).toEqual({
          bar: 6, space: 8, isOutlineInside: true, sideways: 'hidden', textWidth,
        });

        // Scrolling it moves only what is in it
        // The mouse goes to a row that can be seen, or Playwright scrolls the page
        await rowsOf(page, list).nth(5).hover();
        const start = await scrolledBy(region);
        await page.mouse.wheel(0, 120);
        await expect.poll(() => scrolledBy(region)).toBeGreaterThan(start);
        expect(await readPage(page), `${list.panel} scrolled, ${width}px`).toEqual(before);
      }
    }
  });
}

test('the scrollbar is quiet until the list is used, and nothing moves for it', async ({ openAs }) => {
  const page = await openDonations(openAs);
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await open(page, { width: 1280 });
    const [money] = LISTS;
    await showAll(page, money).click();
    const region = regionOf(page, money);

    /** The colour in the middle of the scrollbar, this far down, as it is on the screen. */
    const readBar = async (down = 150) => {
      const { x, y, width } = await region.boundingBox();
      const picture = await page.screenshot({ clip: { x: x + width - 6, y: Math.round(y + down), width: 6, height: 1 } });
      return page.evaluate(async (data) => {
        const image = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: 6, height: 1 });
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const drawn = `rgb(${[...context.getImageData(3, 0, 1, 1).data].slice(0, 3).join(', ')})`;
        const sample = document.body.appendChild(document.createElement('i'));
        const name = ['--border', '--input', '--card'].find((token) => {
          sample.style.color = `var(${token})`;
          return getComputedStyle(sample).color === drawn;
        });
        sample.remove();
        return name ?? drawn;
      }, picture.toString('base64'));
    };
    const readPlaces = () => region.evaluate((box) =>
      [box, ...box.querySelectorAll('li, a')].map((one) => {
        const { x, width, height } = one.getBoundingClientRect();
        return [x, width, height];
      }));

    await page.mouse.move(5, 5);
    await expect.poll(() => readBar(), colorScheme).toBe('--border');
    const places = await readPlaces();
    await region.hover();
    await expect.poll(() => readBar(), `${colorScheme}, mouse`).toBe('--input');
    expect(await readPlaces()).toEqual(places);
    await page.mouse.move(5, 5);
    await expect.poll(() => readBar(), `${colorScheme}, mouse gone`).toBe('--border');

    // From the button into the list, and then to the list itself
    await showFewer(page, money).focus();
    await page.keyboard.press('Shift+Tab');
    await expect(region.getByRole('link').last()).toBeFocused();
    await region.evaluate((box) => box.scrollTo(0, 0));
    await expect.poll(() => readBar(), `${colorScheme}, a link has the focus`).toBe('--input');
    await region.focus();
    await expect.poll(() => readBar(), `${colorScheme}, the list has the focus`).toBe('--input');
    expect(await readPlaces()).toEqual(places);
    // At the end of the list, only the panel is above the scrollbar
    await region.evaluate((box) => box.scrollTo(0, box.scrollHeight));
    await expect.poll(() => readBar(10), `${colorScheme}, no track`).toBe('--card');
  }
});

test('at the end of the list, the page goes on scrolling', async ({ openAs }) => {
  const page = await openDonations(openAs);
  await open(page, { width: 1280, height: 600 });
  const [money] = LISTS;
  await showAll(page, money).click();
  const region = regionOf(page, money);
  await page.evaluate(() => scrollTo(0, 150));
  await region.evaluate((box) => box.scrollTo(0, box.scrollHeight));
  await region.hover({ position: { x: 200, y: 150 } });
  const start = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(start);
});

test('an opened list is never higher than the window without the header', async ({ openAs }) => {
  const page = await openDonations(openAs);
  await open(page, { width: 1280, height: 500 });
  for (const list of LISTS) {
    await showAll(page, list).click();
    expect((await regionOf(page, list).boundingBox()).height).toBeCloseTo(500 - 64 - 128, 0);
    await expect(rowsOf(page, list).nth(5)).toBeInViewport({ ratio: 0.95 });
  }
  // It follows the window
  await page.setViewportSize({ width: 1280, height: 420 });
  await expect.poll(async () => Math.round((await regionOf(page, LISTS[0]).boundingBox()).height)).toBe(228);
});

test('the keyboard reaches the last receipt, and "Show fewer" goes back', async ({ openAs }) => {
  const page = await openDonations(openAs);
  await open(page, { width: 1440 });

  for (const list of LISTS) {
    const { count } = list;
    const before = await readPage(page);
    await expect(regionOf(page, list)).toHaveCount(0);
    await showAll(page, list).focus();
    const { scrolled } = await readPage(page);
    await page.keyboard.press('Enter');
    await expect(rowsOf(page, list).nth(5)).toBeFocused();

    // From the first new row to the last link, and then out of the list
    const last = rowsOf(page, list).nth(count - 1).getByRole('link').last();
    await expect(last).toHaveAccessibleName(/^Get receipt for/);
    for (let i = 0; i < 2 * count && !(await last.evaluate((one) => one === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
      await expect(page.locator(':focus')).toBeInViewport({ ratio: 0.95 });
    }
    await expect(last).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(showFewer(page, list)).toBeFocused();

    // The list itself gets the focus too, for the arrow keys
    const region = regionOf(page, list);
    await region.focus();
    await pressToScroll(page, region, 'Home');
    await expect.poll(() => scrolledBy(region)).toBe(0);
    await pressToScroll(page, region, 'ArrowDown');
    await expect.poll(() => scrolledBy(region)).toBeGreaterThan(0);
    await pressToScroll(page, region, 'End');
    await expect.poll(() => region.evaluate((box) =>
      Math.round(box.scrollHeight - box.clientHeight - box.scrollTop))).toBe(0);

    // Back to the first five, without losing the focus or the place on the page
    await showFewer(page, list).focus();
    await page.evaluate((top) => scrollTo(0, top), scrolled);
    await page.keyboard.press('Enter');
    await expect(rowsOf(page, list)).toHaveCount(5);
    await expect(showAll(page, list)).toBeFocused();
    await expect(rowsOf(page, list).first()).toBeInViewport({ ratio: 0.95 });
    await expect(regionOf(page, list)).toHaveCount(0);
    expect((await readPage(page)).height).toBe(before.height);

    // It starts at the same row when it is opened again
    await page.keyboard.press('Enter');
    await expect(rowsOf(page, list).nth(5)).toBeFocused();
    await expect(rowsOf(page, list).nth(5)).toBeInViewport({ ratio: 0.95 });
    await showFewer(page, list).press('Enter');
    await page.evaluate(() => scrollTo(0, 0));
  }
});

test('where the panels are below each other, the list only gets longer', async ({ openAs }) => {
  test.setTimeout(60_000);
  const page = await openDonations(openAs);
  const check = async (width, name) => {
    await open(page, { width, height: 800 });
    for (const list of LISTS) {
      const before = await panelOf(page, list).boundingBox();
      await showAll(page, list).press('Enter');
      await expect(rowsOf(page, list)).toHaveCount(list.count);
      await expect(rowsOf(page, list).nth(5)).toBeFocused();
      expect((await panelOf(page, list).boundingBox()).height, name).toBeGreaterThan(before.height + 200);
      await expect(regionOf(page, list)).toHaveCount(0);
      expect(await panelOf(page, list).evaluate((box) => [...box.querySelectorAll('*')].filter((one) =>
        /auto|scroll/.test(getComputedStyle(one).overflowY) || one.matches('div[tabindex="0"], ul[tabindex="0"]')).length), name).toBe(0);

      // Many rows go above the button, but it stays under the finger
      await showFewer(page, list).focus();
      const { y } = await showFewer(page, list).boundingBox();
      await page.keyboard.press('Enter');
      await expect(showAll(page, list)).toBeFocused();
      expect((await showAll(page, list).boundingBox()).y, name).toBeCloseTo(y, 0);
      expect((await panelOf(page, list).boundingBox()).height, name).toBeCloseTo(before.height, 0);
    }
  };
  for (const width of [320, 360, 768, 959]) await check(width, `${width}px`);

  // A wide window that gets smaller while a list is open
  await open(page, { width: 1280 });
  await showAll(page, LISTS[0]).click();
  await expect(regionOf(page, LISTS[0])).toHaveCount(1);
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(regionOf(page, LISTS[0])).toHaveCount(0);
  await expect(rowsOf(page, LISTS[0])).toHaveCount(9);

  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 26 } });
  await check(1440, '1440px, text at 200%');
});
