import { expect, findStray, openCampaign, OLDEST_FIRST, settle, test } from './helpers.js';

// What says that this is a demo, with VITE_DEMO_NOTE: above the header of every
// page, and where people choose an amount. localDevelopment.spec.js shows the
// website without it, and access.spec.js checks every page with it.

const TEXT = 'Demo site: campaigns are examples, and no real money is taken.';
const FORM_TEXT = 'Demo: no real money is taken.';
const DONATE = '/campaigns/books-for-the-village?donate=500';

const noteOf = (page) => page.getByRole('region', { name: 'About this website' });
const amountOf = (page) => page.getByLabel('Amount in whole rupees');

/** Where a text really is, line by line, what is around it, and how clear it is. */
const readText = (note) => note.evaluate((element) => {
  const range = document.createRange();
  range.selectNodeContents(element);
  const lines = [...range.getClientRects()].map(({ left, right, top, bottom }) => ({ left, right, top, bottom }));

  const readColour = (colour) => colour.match(/[\d.]+/g).map(Number);
  const getLight = (colour) => {
    const [red, green, blue] = colour.map((part) => {
      const share = part / 255;
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  let behind = element;
  while (readColour(getComputedStyle(behind).backgroundColor)[3] === 0) behind = behind.parentElement;
  const [dark, light] = [getComputedStyle(element).color, getComputedStyle(behind).backgroundColor]
    .map((colour) => getLight(readColour(colour))).sort((a, b) => a - b);

  // Anything around it that would cut it off
  const cutting = [];
  for (let box = element; box; box = box.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(box);
    const isTooSmall = box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1;
    const isCutting = overflowX !== 'visible' || overflowY !== 'visible';
    if (box !== document.documentElement && isTooSmall && isCutting) cutting.push(box.outerHTML.slice(0, 120));
  }
  const { scrollWidth, clientWidth } = document.documentElement;
  return {
    lines, cutting, contrast: (light + 0.05) / (dark + 0.05), isPageTooWide: scrollWidth > clientWidth, clientWidth,
  };
});

test('every page says above the header that this is a demo', async ({ openAs }) => {
  const [guest, user, admin] = [await openAs(), await openAs('user'), await openAs('admin')];
  for (const [page, url] of [
    [guest, '/'], [guest, '/campaigns'], [guest, '/give'], [guest, '/login'], [guest, '/nowhere'],
    [guest, '/campaigns/books-for-the-village'], [user, '/dashboard'], [user, '/create-campaign'],
    [admin, '/admin/campaigns'],
  ]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(noteOf(page), url).toHaveText(TEXT);
    const note = await noteOf(page).boundingBox();
    expect(note.y, url).toBe(0);
    expect((await page.getByRole('banner').boundingBox()).y, url).toBe(note.height);
  }
});

for (const viewport of [{ width: 1280, height: 600 }, { width: 320, height: 640 }]) {
  test(`it scrolls away, and the header stays, ${viewport.width}px`, async ({ openAs }) => {
    const page = await openAs();
    await page.setViewportSize(viewport);
    await page.goto(OLDEST_FIRST);
    await expect(page.getByRole('article').first()).toBeVisible();
    await expect(noteOf(page)).toBeInViewport({ ratio: 1 });

    await page.evaluate(() => window.scrollTo(0, 200));
    await expect(noteOf(page)).not.toBeInViewport();
    expect((await page.getByRole('banner').boundingBox()).y).toBe(0);

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(noteOf(page)).toBeInViewport({ ratio: 1 });
    expect((await page.getByRole('banner').boundingBox()).y)
      .toBe((await noteOf(page).boundingBox()).height);
  });
}

test('it is in the middle at every width, and two lines are about equally long', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/campaigns');
  const strip = noteOf(page).getByText(TEXT, { exact: true });
  for (const width of [1920, 1280, 768, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const { lines, clientWidth } = await readText(strip);
    expect(lines.length, `${width}px`).toBe(width < 400 ? 2 : 1);
    for (const { left, right } of lines) {
      expect(Math.abs((left + right) / 2 - clientWidth / 2), `${width}px`).toBeLessThanOrEqual(1);
    }
    const lengths = lines.map(({ left, right }) => right - left);
    expect(Math.min(...lengths) / Math.max(...lengths), `${width}px`).toBeGreaterThan(0.7);

    // Balanced lines are never more lines
    const { height } = await noteOf(page).boundingBox();
    await strip.evaluate((text) => { text.style.textWrap = 'wrap'; });
    expect((await noteOf(page).boundingBox()).height, `${width}px`).toBe(height);
    await strip.evaluate((text) => { text.style.textWrap = ''; });
  }
});

test('the form to donate says it too, and reads it out with the field', async ({ openAs }) => {
  for (const page of [await openAs(), await openAs('user')]) {
    await page.goto(DONATE);
    await expect(amountOf(page)).toHaveValue('500');
    await expect(page.getByText(FORM_TEXT, { exact: true })).toBeVisible();
    await expect(amountOf(page)).toHaveAccessibleDescription(/^Any amount from ₹1 Demo: no real money is taken\. /);
  }
});

for (const colorScheme of ['light', 'dark']) {
  test(`both are complete and easy to read in every size, ${colorScheme}`, async ({ openAs }) => {
    const page = await openAs();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const browser = await page.context().newCDPSession(page);
    for (const [width, size] of [[1280, 16], [1280, 32], [360, 16], [360, 32], [320, 16], [320, 32]]) {
      const at = `${width}px, text of ${size}px`;
      await browser.send('Page.setFontSizes', { fontSizes: { standard: size, fixed: 13 } });
      await page.setViewportSize({ width, height: 800 });
      await page.goto(DONATE);
      await expect(amountOf(page)).toHaveValue('500');
      await settle(page);

      const strip = noteOf(page).getByText(TEXT, { exact: true });
      const inForm = page.getByText(FORM_TEXT, { exact: true });
      for (const [note, share] of [[strip, 0.875], [inForm, 1]]) {
        const { lines, cutting, contrast, isPageTooWide, clientWidth } = await readText(note);
        expect(lines.length, at).toBeGreaterThan(0);
        for (const { left, right } of lines) {
          expect(left, at).toBeGreaterThanOrEqual(0);
          expect(right, at).toBeLessThanOrEqual(clientWidth);
        }
        expect(cutting, at).toEqual([]);
        expect(isPageTooWide, at).toBe(false);
        expect(contrast, at).toBeGreaterThan(7);
        await expect(note, at).toHaveCSS('font-size', `${size * share}px`);
      }

      // The header starts below the last line, and the field too
      const last = async (note) => Math.max(...(await readText(note)).lines.map(({ bottom }) => bottom));
      await page.evaluate(() => window.scrollTo(0, 0));
      expect((await page.getByRole('banner').boundingBox()).y, at).toBeGreaterThanOrEqual(await last(strip));
      const [field, text] = [await amountOf(page).boundingBox(), await inForm.boundingBox()];
      const isBeside = field.x >= text.x + text.width;
      if (!isBeside) expect(field.y, at).toBeGreaterThanOrEqual(await last(inForm));

      expect((await findStray(page)).berry, at).toEqual([]);
    }
  });
}

test('it is not on printed pages', async ({ openAs }) => {
  const page = await openAs();
  await openCampaign(page, 'Books for the village');
  await expect(noteOf(page)).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByText(TEXT)).toBeHidden();
});
