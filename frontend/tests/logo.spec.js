import {
  API, donate, expect, findStray, NOTHING_STRAY, openApproved, openNewcomer, test, widenLetters,
} from './helpers.js';

// The logo: in the header, in the footer, beside the login form, on the sheets
// that somebody can print, and in the tab of the browser.

const SYMBOL = '.logo-mark';
const home = (page) => page.getByRole('banner').getByRole('link', { name: 'Utthan', exact: true });
const footer = (page) => page.getByRole('contentinfo');
const panel = (page) => page.getByRole('complementary', { name: 'About Utthan' });
const sheet = (page) => page.getByRole('article');

const LOOKS = {
  light: { text: 'rgb(35, 26, 32)', berry: 'rgb(147, 32, 79)' },
  dark: { text: 'rgb(243, 237, 240)', berry: 'rgb(224, 127, 163)' },
};
/** The letter and two stitches are like the text, and only the last one is berry. */
const coloursOf = ({ text, berry }) => [text, text, text, berry];

const readColours = (place) => place.locator(SYMBOL).evaluate((symbol) =>
  [...symbol.querySelectorAll('path, rect')].map((shape) => getComputedStyle(shape).fill));

/** The size of the word, and how the symbol is beside it. */
const readLogo = (place) => place.locator(SYMBOL).evaluate((symbol) => {
  const range = document.createRange();
  range.selectNode(symbol.nextSibling);
  const word = range.getBoundingClientRect();
  const box = symbol.getBoundingClientRect();
  const size = parseFloat(getComputedStyle(symbol.parentElement).fontSize);
  return {
    word: range.toString(),
    size,
    symbol: box.width / size,
    isSquare: Math.abs(box.width - box.height) < 0.1,
    isBeside: box.right < word.left && box.top < word.bottom && box.bottom > word.top,
  };
});

/** Without the campaign that is there otherwise, the panel has the logo. */
async function openLogin(page) {
  await page.route('**/api/campaign?**', (route) => route.abort());
  await page.goto('/login');
  await expect(panel(page)).toBeVisible();
}

const setTextSize = async (page, size) => {
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.enable');
  await browser.send('Page.setFontSizes', { fontSizes: { standard: size, fixed: 13 } });
};

for (const colorScheme of ['light', 'dark']) {
  test(`the logo has the colours of the ${colorScheme} theme`, async ({ openAs }) => {
    const page = await openAs();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openLogin(page);

    for (const [place, size] of [[home(page), 25], [footer(page), 19], [panel(page), 46]]) {
      expect(await readColours(place)).toEqual(coloursOf(LOOKS[colorScheme]));
      const logo = await readLogo(place);
      expect(logo).toEqual({ word: 'Utthan', size: expect.any(Number), symbol: 1.25, isSquare: true, isBeside: true });
      // The word is as large as it was without a symbol
      expect(Math.round(logo.size)).toBe(size);
      // The word is there for screen readers, so the symbol isn't
      await expect(place.locator(SYMBOL)).toHaveAttribute('aria-hidden', 'true');
      await expect(place.getByRole('img')).toHaveCount(0);
    }
    expect(await findStray(page)).toEqual(NOTHING_STRAY);
  });
}

test('the header fits with the logo, on a small phone and with text of twice the size', async ({ openAs }) => {
  for (const page of [await openAs(), await openAs('user')]) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const textSize of [16, 32]) {
      await setTextSize(page, textSize);
      for (const width of [320, 360, 768, 900, 1280, 1920]) {
        const at = `${width}px, text ${textSize}px`;
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/nowhere');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await widenLetters(page);
        // A phone with such large text only has room for the name
        await expect(home(page).locator(SYMBOL), at).toBeVisible({ visible: width / textSize > 15 });

        const header = await page.getByRole('banner').evaluate((banner) => {
          const boxes = [...banner.querySelectorAll('a, button')]
            .filter((one) => one.checkVisibility()).map((one) => one.getBoundingClientRect());
          return {
            height: banner.offsetHeight,
            isInside: boxes.every((box) => box.left >= 0 && box.right <= window.innerWidth),
            isApart: boxes.every((box, index) => !index || box.left >= boxes[index - 1].right),
            isTooWide: document.documentElement.scrollWidth > window.innerWidth,
          };
        });
        expect(header, at).toEqual({
          height: 64 * (textSize / 16), isInside: true, isApart: true, isTooWide: false,
        });
      }
    }
  }
});

test('the footer never gets another row for the logo, and on a phone it only has the word', async ({ openAs }) => {
  const page = await openAs();
  for (const [width, hasSymbol] of [[360, false], [390, false], [412, false], [768, true], [1280, true]]) {
    const at = `${width}px`;
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/nowhere');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await widenLetters(page);
    await expect(footer(page).getByText('Utthan', { exact: true }), at).toBeVisible();
    await expect(footer(page).locator(SYMBOL), at).toBeVisible({ visible: hasSymbol });

    const { height, isOneRow, without } = await footer(page).evaluate((box) => {
      const first = box.getBoundingClientRect().height;
      const [logo, ...others] = [...box.firstElementChild.children].map((one) => one.getBoundingClientRect());
      // As it was before there was a symbol
      box.querySelector('.logo-mark').remove();
      return {
        height: first,
        isOneRow: others.every((one) => one.top < logo.bottom),
        without: box.getBoundingClientRect().height,
      };
    });
    expect(height, at).toBe(without);
    expect(isOneRow, at).toBe(hasSymbol);
  }
});

test('the symbol makes no line higher, and leaves the word on its line', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Potter', 'Clay for the potters', 'fundraising');
  const page = await openNewcomer(openAs, 'Asha Rao');
  await donate(page, campaign, 100);
  const { data } = await (await page.request.get(`${API}/donations/me`)).json();
  const visitor = await openAs();
  await openLogin(visitor);
  await page.goto(`/donations/${data.donations[0]._id}/receipt`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  for (const place of [home(page), footer(page), sheet(page), panel(visitor)]) {
    const { withSymbol, without } = await place.locator(SYMBOL).evaluate((symbol) => {
      const logo = symbol.parentElement;
      const word = document.createRange();
      word.selectNode(symbol.nextSibling);
      const line = logo.parentElement;
      const read = () => [
        ...[logo, line, line.parentElement].map((one) => one.getBoundingClientRect().height),
        word.getBoundingClientRect().top,
      ];
      const first = read();
      symbol.style.display = 'none';
      const second = read();
      symbol.style.display = '';
      return { withSymbol: first, without: second };
    });
    expect(withSymbol).toEqual(without);
  }
});

test('a receipt and an event pass have the logo in the colours of paper', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Gardener', 'Seeds for the school garden', 'community-drive',
    {
      amountNeeded: 1000,
      payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
      items: [{ name: 'Rice', needed: 10 }],
      participantGoal: 5,
    },
  );
  const page = await openNewcomer(openAs, 'Asha Rao');
  await donate(page, campaign, 100);
  expect((await page.request.post(`${API}/campaign/${campaign.slug}/join`)).status()).toBe(201);
  const { data } = await (await page.request.get(`${API}/donations/me`)).json();
  await page.emulateMedia({ colorScheme: 'dark' });

  for (const address of [`/donations/${data.donations[0]._id}/receipt`, `/campaigns/${campaign.slug}/pass`]) {
    await page.goto(address);
    const title = sheet(page).getByRole('heading', { level: 1 });
    await expect(title).toBeVisible();
    for (const media of ['screen', 'print']) {
      await page.emulateMedia({ media });
      expect(await readColours(sheet(page)), media).toEqual(coloursOf(LOOKS.light));
      await expect(sheet(page).locator(SYMBOL)).toBeVisible();
    }
    // One page, see /MediaBox in printing.spec.js
    const pdf = await page.pdf({ preferCSSPageSize: true });
    expect(pdf.toString('latin1').match(/\/MediaBox/g)).toHaveLength(1);
    await page.emulateMedia({ media: 'screen' });

    // On a phone the title goes below the logo, before it breaks into lines
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      const { lines, isInside } = await title.evaluate((heading) => {
        const range = document.createRange();
        range.selectNodeContents(heading);
        const box = heading.closest('article').getBoundingClientRect();
        const text = range.getBoundingClientRect();
        return { lines: range.getClientRects().length, isInside: text.left >= box.left && text.right <= box.right };
      });
      expect({ lines, isInside }, `${width}px`).toEqual({ lines: 1, isInside: true });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
  }
});

test('the browser tab and the home screen of a phone have the logo', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/');
  const icons = await page.locator('link[rel*="icon"]').evaluateAll((links) =>
    links.map((link) => [link.rel, link.getAttribute('href')]));
  expect(icons).toEqual([['icon', '/favicon.svg'], ['apple-touch-icon', '/apple-touch-icon.png']]);

  const svg = await page.request.get('/favicon.svg');
  expect(svg.headers()['content-type']).toContain('image/svg+xml');
  // Berry, and not the violet logo of Vite
  expect(await svg.text()).toContain('fill="#93204F"');
  expect(await svg.text()).not.toContain('#863bff');

  const png = await page.request.get('/apple-touch-icon.png');
  expect(png.headers()['content-type']).toBe('image/png');
  const sizes = await page.evaluate(async (addresses) => {
    const read = async (address) => {
      const image = new Image();
      image.src = address;
      await image.decode();
      return [image.naturalWidth, image.naturalHeight];
    };
    return Promise.all(addresses.map(read));
  }, ['/favicon.svg', '/apple-touch-icon.png']);
  expect(sizes[0][0]).toBeGreaterThan(0);
  expect(sizes[1]).toEqual([180, 180]); // What an iPhone asks for
});
