import {
  API, createCampaign, donate, DRIVE, expect, moderate, openApproved, openNewcomer,
  pageAnimationEnds, pledgeRice, test,
} from './helpers.js';

// The home page. Its numbers are in journeys.spec.js, and where Back returns to
// in pages.spec.js

const HEADING = 'Someone nearby needs what you have';
const WAYS = [
  {
    title: 'Give money',
    text: 'Help pay for things like school fees or medical care.',
    link: 'Explore fundraisers',
    type: 'fundraising',
  },
  {
    title: 'Give time',
    text: 'Join a clean-up, teach, or serve food near you.',
    link: 'Find an event',
    type: 'participation',
  },
  {
    title: 'Give goods',
    text: 'Pledge blankets, food or books, and have them collected.',
    link: 'See what is needed',
    type: 'goods-donation',
  },
  {
    title: 'Join a drive',
    text: 'Give money, goods and time to one cause.',
    link: 'Find a drive',
    type: 'community-drive',
  },
];
const panels = (page) =>
  page.getByRole('region', { name: 'Ways to help' }).getByRole('listitem');

/** No panel is opening or closing any more. */
const expectStill = (page) =>
  expect.poll(() => panels(page).evaluateAll((all) =>
    all.flatMap((panel) => panel.getAnimations({ subtree: true })).length)).toBe(0);

/** Let the list of campaigns have these, whatever other tests are adding. */
const listOnly = (page, campaigns) =>
  page.route('**/api/campaign?*', (route) =>
    route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
      json: { status: 'success', results: campaigns.length, data: { campaigns } },
    }));

/** Four panels below each other, each with everything on it and the same size. */
const expectStacked = async (page) => {
  await expect(panels(page)).toHaveCount(4);
  // The totals above are there now, or hidden
  await expect(page.locator('main [aria-busy=true]')).toHaveCount(0);
  const boxes = [];
  for (const [i, { title, text, link }] of WAYS.entries()) {
    const panel = panels(page).nth(i);
    await panel.scrollIntoViewIfNeeded();
    // Without pointing at it
    await expect(panel.getByRole('heading', { name: title })).toBeInViewport();
    await expect(panel.getByRole('paragraph')).toHaveText(text);
    await expect(panel.locator('.way-more')).toHaveCSS('opacity', '1');
    await expect(panel.getByRole('link')).toHaveText(link);
    await expect(panel.getByRole('link')).toBeInViewport();
    await expect
      .poll(() => panel.getByRole('img').evaluate((photo) => photo.naturalWidth))
      .toBeGreaterThan(0);
    boxes.push(await panel.evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y: y + window.scrollY, width, height };
    }));
  }
  boxes.slice(1).forEach((box, i) => {
    expect(box).toMatchObject({ x: boxes[0].x, width: boxes[0].width, height: boxes[0].height });
    expect(box.y).toBeGreaterThan(boxes[i].y + boxes[i].height);
  });
  expect(await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
};

for (const width of [768, 360]) {
  test(`the four ways to help are stacked and all open, ${width}px`, async ({ openAs }) => {
    const page = await openAs();
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expectStacked(page);
  });
}

test('on a wide screen without a mouse, the four ways to help are stacked too', async ({ openAs, browser }) => {
  const first = await openAs();
  await first.goto('/');
  const tablet = await browser.newContext({
    baseURL: new URL(first.url()).origin, viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true,
  });
  const page = await tablet.newPage();
  await page.goto('/');
  await expectStacked(page);
  await tablet.close();
});

test('with a mouse the ways to help are an accordion', async ({ openAs }) => {
  const page = await openAs();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  const section = page.getByRole('region', { name: 'Ways to help' });
  await section.scrollIntoViewIfNeeded();
  // The totals above are there now, or hidden
  await expect(page.locator('main [aria-busy=true]')).toHaveCount(0);
  const measure = () => panels(page).evaluateAll((all) => all.map((panel) => {
    const { x, y, width, height } = panel.getBoundingClientRect();
    return { x, y, width: Math.round(width), height, end: Math.round(x + width) };
  }));
  const next = page.getByRole('heading', { name: 'Newest campaigns' });
  const getTop = () => next.evaluate((element) =>
    Math.round(element.getBoundingClientRect().top + window.scrollY));
  const nextTop = await getTop();

  const expectOpen = async (open) => {
    await expect.poll(async () => (await measure()).map(({ width }) => width > 400))
      .toEqual(WAYS.map((_, i) => i === open));
    for (const [i, { title, link }] of WAYS.entries()) {
      const panel = panels(page).nth(i);
      // The title is there in full, also in a closed panel
      const heading = panel.getByRole('heading', { name: title });
      await expect(heading).toBeInViewport({ ratio: 1 });
      expect(await heading.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().right
          <= element.closest('li').getBoundingClientRect().right - 8;
      }), title).toBe(true);
      await expect(panel.locator('.way-more')).toHaveCSS('opacity', i === open ? '1' : '0');
      // For screen readers nothing is ever hidden
      await expect(panel.getByRole('link')).toHaveAccessibleName(link);
      await expect(panel.getByRole('link')).toHaveCSS('text-decoration-line', 'underline');
    }
    expect(await getTop()).toBe(nextTop);
  };

  await expectOpen(0);
  for (const i of [2, 1, 3, 0]) {
    const { x, y, width, height } = await panels(page).nth(i).boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await expectOpen(i);
  }
  // The last one stays open
  await next.hover();
  await expectOpen(0);

  // With the keyboard
  await panels(page).nth(0).getByRole('link').focus();
  for (const i of [1, 2, 3]) {
    await page.keyboard.press('Tab');
    await expect(panels(page).nth(i).getByRole('link')).toBeFocused();
    await expectOpen(i);
  }

  // While it opens, nothing leaves the row, and it takes 350ms
  expect(await panels(page).first().evaluate((panel) => getComputedStyle(panel).transitionDuration))
    .toBe('0.35s');
  await panels(page).nth(0).getByRole('link').focus();
  for (let i = 0; i < 6; i += 1) {
    const all = await measure();
    expect(all[3].end).toBe(1244);
  }

  // Nor when a small window gets wide
  await page.setViewportSize({ width: 900, height: 900 });
  await expect.poll(async () => (await measure())[1].end).toBe(864);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(async () => (await measure())[3].end, { intervals: [0] }).toBeGreaterThan(900);
  expect((await measure())[3].end).toBe(1244);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(panels(page)).toHaveCount(4);
  await expectStill(page);
  const time = await panels(page).nth(2).evaluate((panel) => new Promise((done) => {
    const start = performance.now();
    const check = () => {
      if (panel.getBoundingClientRect().width > 540) done(performance.now() - start);
      else requestAnimationFrame(check);
    };
    panel.querySelector('a').focus();
    check();
  }));
  // A few frames, not the 350ms
  expect(time).toBeLessThan(150);
});

test('the titles are on one line, and at the same height on all closed panels', async ({ openAs }) => {
  const page = await openAs();
  for (const width of [360, 960, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    for (const open of width === 360 ? [0] : [0, 3]) {
      const at = `${width}px, ${open} open`;
      await panels(page).nth(open).getByRole('link').focus();
      await expectStill(page);
      const all = await panels(page).evaluateAll((items) => items.map((panel) => {
        const heading = panel.querySelector('h3');
        const words = document.createRange();
        words.selectNode(heading.lastChild);
        const { top, height } = words.getBoundingClientRect();
        const { bottom } = panel.getBoundingClientRect();
        return {
          isOpen: panel.dataset.open === 'true',
          // One line is 25px high
          isOneLine: height < 40,
          icon: Math.round(bottom - panel.querySelector('h3 svg').getBoundingClientRect().top),
          title: Math.round(bottom - top),
        };
      }));
      expect(all.map(({ isOneLine }) => isOneLine), at).toEqual([true, true, true, true]);
      if (width === 360) continue;
      const closed = all.filter(({ isOpen }) => !isOpen);
      expect(closed, at).toHaveLength(3);
      for (const panel of closed) expect(panel, at).toEqual(closed[0]);
    }
  }
});

test('in the accordion the text appears once its panel is wide enough', async ({ openAs }) => {
  const page = await openAs();
  // At 960px an open panel is only a little wider than the text
  for (const width of [960, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await panels(page).nth(3).scrollIntoViewIfNeeded();
    await expectStill(page);
    for (const i of [3, 1, 2]) {
      const frames = await panels(page).nth(i).evaluate((panel) => new Promise((done) => {
        const [title, more, text] = ['.way-title', '.way-more', '.way-more p']
          .map((part) => panel.querySelector(part));
        const seen = [];
        const look = () => {
          seen.push({
            opacity: Number(getComputedStyle(more).opacity),
            room: panel.getBoundingClientRect().right - text.getBoundingClientRect().right,
            lines: [title, text].map((part) => part.getBoundingClientRect().height).join(),
          });
          if (seen.at(-1).opacity < 1) requestAnimationFrame(look);
          else done(seen);
        };
        panel.querySelector('a').focus();
        look();
      }));
      expect(frames[0].opacity).toBe(0);
      expect(frames.at(-1).opacity).toBe(1);
      for (const { opacity, room } of frames) if (opacity > 0) expect(room).toBeGreaterThanOrEqual(0);
      // It never wraps differently, so nothing jumps
      expect(new Set(frames.map(({ lines }) => lines)).size, `${width}px, ${i}`).toBe(1);
    }
  }
});

test('a panel opens its page with a click anywhere on it, a tap or Enter', async ({ openAs, browser }) => {
  const page = await openAs();
  for (const [i, { link, type }] of WAYS.entries()) {
    await page.goto('/');
    const panel = panels(page).nth(i);
    // The photo, far from the text
    if (i % 2 === 0) {
      await panel.click({ position: { x: 20, y: 20 } });
    } else {
      await panel.getByRole('link', { name: link }).press('Enter');
    }
    await expect(page).toHaveURL(`/campaigns?type=${type}`);
  }

  const phone = await browser.newContext({
    baseURL: new URL(page.url()).origin, viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true,
  });
  const touched = await phone.newPage();
  await touched.goto('/');
  await panels(touched).nth(2).tap({ position: { x: 20, y: 20 } });
  await expect(touched).toHaveURL('/campaigns?type=goods-donation');
  await phone.close();
});

for (const colorScheme of ['light', 'dark']) {
  test(`the text on the photos has enough contrast, ${colorScheme}`, async ({ openAs }) => {
    const page = await openAs();
    // At 960px an open panel is the narrowest, at 640px the photo is closest to the text
    for (const width of [1280, 960, 768, 640, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      // What is above the photos can move them, until it is loaded
      await Promise.all([page.waitForResponse('**/api/stats'), page.goto('/')]);
      await expect(page.getByRole('article').first()).toBeVisible();
      // What is behind the letters
      await page.addStyleTag({ content: '.way-text * { opacity: 0 !important }' });
      const isAccordion = width >= 960;
      for (const [i, panel] of (await panels(page).all()).entries()) {
        await panel.scrollIntoViewIfNeeded();
        await expect
          .poll(() => panel.locator('img').evaluate((photo) => photo.complete && photo.naturalWidth))
          .toBeGreaterThan(0);
        const parts = ['h3', 'h3 svg', 'p', 'a'].map((part) => [part, i]);
        // Closed, while the next one is open
        if (isAccordion) parts.unshift(['h3', (i + 1) % 4], ['h3 svg', (i + 1) % 4]);
        for (const [part, opened] of parts) {
          if (isAccordion) {
            await panels(page).nth(opened).getByRole('link').focus();
            await expect(panels(page).nth(opened)).toHaveAttribute('data-open', 'true');
            await expectStill(page);
          }
          const clip = await panel.locator(part).evaluate((element) => {
            const range = document.createRange();
            range.selectNode(element);
            if (element.firstChild && element.tagName !== 'svg') range.selectNodeContents(element);
            const { x, y, width: w, height: h } = range.getBoundingClientRect();
            return { x: x + window.scrollX, y: y + window.scrollY, width: w, height: h };
          });
          const picture = (await page.screenshot({ clip, fullPage: true })).toString('base64');
          const lightest = await page.evaluate(async (data) => {
            const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
            const image = await createImageBitmap(new Blob([bytes]));
            const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
            canvas.drawImage(image, 0, 0);
            const { data: pixels } = canvas.getImageData(0, 0, image.width, image.height);
            const toLinear = (value) =>
              (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
            let most = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              const [r, g, b] = [...pixels.slice(i, i + 3)].map(toLinear);
              most = Math.max(most, 0.2126 * r + 0.7152 * g + 0.0722 * b);
            }
            return most;
          }, picture);
          // White on the lightest point
          expect(1.05 / (lightest + 0.05), `${width} ${colorScheme} ${part} of ${i}, ${opened} is open`).toBeGreaterThan(4.5);
        }
      }
    }
  });
}

test('the sentence goes along to the page that reads it', async ({ openAs }) => {
  const page = await openAs();
  const asked = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') asked.push(request.url());
  });
  await page.goto('/');
  const field = page.getByLabel('What do you have?');
  await page.getByRole('button', { name: 'Find who needs it' }).click();
  await expect(page.getByText('Write what you have first')).toBeVisible();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL('/');

  await page.getByRole('button', { name: 'a free Sunday' }).click();
  await expect(field).toHaveValue('I am free to help on Sunday');
  await expect(page.getByText('Write what you have first')).toHaveCount(0);
  await field.fill('12 warm blankets');
  await field.press('Enter');

  // Not in the address, and nobody has read it yet
  await expect(page).toHaveURL('/give');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What can you give?');
  await expect(field).toHaveValue('12 warm blankets');
  expect(asked.filter((url) => url.includes('/offers'))).toEqual([]);

  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(field).toHaveValue('12 warm blankets');
});

test('the heading is on two even lines, and never ends with a single word', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1, name: HEADING });
  await expect(page.getByText('Give money, goods or time, and see exactly what each campaign still needs.'))
    .toBeVisible();
  const getLines = () => heading.evaluate((element) => {
    const [text] = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
    const lines = new Map();
    for (const { index, 0: word } of text.data.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(text, index);
      range.setEnd(text, index + word.length);
      const { top } = range.getBoundingClientRect();
      lines.set(top, [...(lines.get(top) ?? []), word]);
    }
    return [...lines.values()].map((words) => words.join(' '));
  });
  for (const width of [280, 320, 360, 390, 430, 520, 640, 768, 900, 960, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const lines = await getLines();
    if (width >= 960) expect(lines, `${width}px`).toEqual(['Someone nearby', 'needs what you have']);
    expect(lines.at(-1).split(' ').length, `${width}px`).toBeGreaterThan(1);
  }
  // What search engines show
  await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /money, goods or time/);
});

test('the totals are one panel with a column for each', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/');
  const stats = { amountRaised: 35500, activeCampaigns: 11, participants: 1200, itemsCollected: 384 };
  let answer = stats;
  await page.route('**/api/stats', (route) => route.fulfill({
    headers: {
      'Access-Control-Allow-Origin': new URL(page.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
    },
    json: { status: 'success', data: { stats: answer } },
  }));
  const totals = page.getByRole('region', { name: 'Platform statistics' });

  for (const count of [2, 3]) {
    // All four are high enough, but only the first three are there
    answer = count === 3 ? stats : { ...stats, itemsCollected: 2, participants: 2 };
    for (const width of [360, 768, 1280, 1440]) {
      const size = `${count} at ${width}px`;
      await page.setViewportSize({ width, height: 900 });
      await page.reload();
      await expect(page.getByRole('article').first()).toBeVisible();
      await expect(totals.getByRole('listitem')).toHaveText(count === 3
        ? ['₹35,500 raised', '384 items collected', '11 active campaigns']
        : ['₹35,500 raised', '11 active campaigns']);

      const { panel, form, hero, below, items } = await totals.evaluate((section) => {
        const box = (element) => {
          const { left, right, top, bottom, width: w, height } = element.getBoundingClientRect();
          return { left, right, top, bottom, width: w, height };
        };
        const look = (element) => {
          const { backgroundColor, borderTopColor, borderTopWidth, borderTopLeftRadius } = getComputedStyle(element);
          return { backgroundColor, borderTopColor, borderTopWidth, borderTopLeftRadius };
        };
        const start = document.querySelector('main h1').closest('section');
        return {
          panel: { ...box(section), look: look(section) },
          form: box(start.querySelector('form')),
          hero: { ...box(start), card: box(start.querySelector('article')) },
          below: box(document.getElementById('ways-heading').closest('section')),
          items: [...section.querySelectorAll('li')].map((item) => {
            const { borderLeftWidth, borderTopWidth } = getComputedStyle(item);
            const [number, label] = ['strong', 'span'].map((part) => {
              const range = document.createRange();
              range.selectNodeContents(item.querySelector(part));
              return box(range);
            });
            const icon = item.querySelector('svg');
            return {
              ...box(item),
              lines: [borderLeftWidth, borderTopWidth].map(parseFloat),
              number,
              label,
              // One without room is cut off
              icon: box(icon).top < box(icon.parentElement).bottom - 1 && {
                ...box(icon),
                stroke: parseFloat(getComputedStyle(icon).strokeWidth) * (box(icon).width / 24),
                color: getComputedStyle(icon).color,
              },
            };
          }),
        };
      });

      // As wide as the page, on a surface of its own
      expect(panel.left, size).toBe(form.left);
      expect(Math.abs(panel.right - hero.card.right), size).toBeLessThan(1);
      expect(panel.look, size).toEqual({
        backgroundColor: 'rgb(255, 255, 255)', borderTopColor: 'rgb(218, 210, 215)',
        borderTopWidth: '1px', borderTopLeftRadius: '12px',
      });
      expect(Math.round(panel.top - hero.bottom), size).toBe(64);
      expect(Math.round(below.top - panel.bottom), size).toBe(56);

      const isPhone = width === 360;
      if (!isPhone) expect(panel.height, size).toBeLessThanOrEqual(105);
      const inside = panel.width - 2;
      items.forEach((item, i) => {
        const isAlone = isPhone && count === 3 && i === 2;
        const columns = isPhone ? 2 : count;
        expect(Math.abs(item.width - (isAlone ? inside : inside / columns)), size).toBeLessThan(1);
        // The lines go from edge to edge
        const [left, top] = isPhone ? [i % 2, i > 1 ? 1 : 0] : [i ? 1 : 0, 0];
        expect(item.lines, `${size}, ${i}`).toEqual([left, top]);
        if (!isPhone) expect(Math.round(item.height), size).toBe(Math.round(panel.height - 2));
        expect(Math.round(item.number.left - item.left), size).toBe(24 + left);
        expect(Math.abs(item.label.left - item.number.left), size).toBeLessThan(1.5);
        // One line each: 20px, a line of 36px, 4px, one of 23px and 20px
        expect(Math.round(item.height), size).toBe(103 + top);
        expect(item.label.right, size).toBeLessThan(item.right);

        // Only an icon with enough room is there
        const hasRoom = !isPhone || isAlone;
        expect(Boolean(item.icon), `${size}, ${i}`).toBe(hasRoom);
        if (!hasRoom) return;
        expect([item.icon.width, item.icon.height]).toEqual([28, 28]);
        expect(item.icon.stroke).toBeCloseTo(1.5, 2);
        expect(item.icon.color).toBe('rgb(100, 87, 96)');
        expect(Math.round(item.right - item.icon.right), size).toBe(24);
        expect(item.icon.left - Math.max(item.number.right, item.label.right), size).toBeGreaterThanOrEqual(16);
        expect(Math.abs(item.icon.top + 14 - (item.top + top + item.bottom) / 2), size).toBeLessThanOrEqual(0.5);
      });
    }
  }

  const number = totals.getByText('384', { exact: true });
  await expect(number).toHaveCSS('font-size', '34px');
  await expect(number).toHaveCSS('font-weight', '600');
  await expect(number).toHaveCSS('color', 'rgb(35, 26, 32)');
  const label = totals.getByText('items collected');
  expect((await label.boundingBox()).y - await number.evaluate((element) =>
    element.getBoundingClientRect().bottom)).toBe(4);
  await expect(label).toHaveCSS('font-size', '16px');
  await expect(label).toHaveCSS('font-weight', '400');
  await expect(label).toHaveCSS('color', 'rgb(100, 87, 96)');

  // The same icons as for the ways to help. They are nothing to read
  await expect(totals.getByRole('img')).toHaveCount(0);
  await expect(totals.locator('svg[aria-hidden=true]')).toHaveCount(3);
  const getIcons = (parts) => parts.locator('svg').evaluateAll((all) => all.map((icon) => icon.innerHTML));
  const [money, people, box] = await getIcons(panels(page).getByRole('heading'));
  const [raised, items, active] = await getIcons(totals.getByRole('listitem'));
  answer = { ...stats, activeCampaigns: 2 };
  await page.reload();
  await expect(totals.getByRole('listitem').last()).toHaveText('1,200 people taking part');
  const [participants] = await getIcons(totals.getByRole('listitem').last());
  expect([raised, items, participants]).toEqual([money, box, people]);
  expect([money, box, people]).not.toContain(active);

  // A large amount gets smaller before it leaves its column
  answer = { ...stats, amountRaised: 123456789 };
  await page.setViewportSize({ width: 360, height: 900 });
  await page.reload();
  const amount = totals.getByText('₹12,34,56,789');
  await expect(amount).toBeVisible();
  const [end, edge] = await amount.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return [range, element.closest('li')].map((part) => part.getBoundingClientRect().right);
  });
  expect(end).toBeLessThan(edge - 8);
});

test('the form has no panel, and starts where the heading starts', async ({ openAs }) => {
  const page = await openAs();
  const panelOf = (form) => form.evaluate((element) => {
    const { backgroundColor, borderTopWidth, paddingTop, paddingLeft } = getComputedStyle(element);
    return { backgroundColor, borderTopWidth, paddingTop, paddingLeft };
  });
  for (const [width, colorScheme, fill, border] of [
    [360, 'light', 'rgb(255, 255, 255)', 'rgb(130, 117, 125)'],
    [768, 'dark', 'rgb(39, 32, 36)', 'rgb(149, 135, 143)'],
    [1280, 'light', 'rgb(255, 255, 255)', 'rgb(130, 117, 125)'],
    [1440, 'dark', 'rgb(39, 32, 36)', 'rgb(149, 135, 143)'],
  ]) {
    const at = `${width}px`;
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expect(page.getByRole('article').first()).toBeVisible();
    const top = page.getByRole('region', { name: HEADING });
    const form = top.locator('form');
    expect(await panelOf(form), at).toEqual({
      backgroundColor: 'rgba(0, 0, 0, 0)', borderTopWidth: '0px', paddingTop: '0px', paddingLeft: '0px',
    });
    const field = form.getByLabel('What do you have?');
    await expect(field, at).toHaveCSS('background-color', fill);
    await expect(field, at).toHaveCSS('border-top-color', border);

    const [column, heading, intro, label, text, button, examples, sentence] = await Promise.all([
      top.locator('> div').first(),
      top.getByRole('heading', { level: 1 }),
      top.getByText('Give money, goods or time'),
      form.getByText('What do you have?'),
      field,
      form.getByRole('button', { name: 'Find who needs it' }),
      form.getByRole('group', { name: 'Examples' }),
      top.getByText('You can also'),
    ].map((part) => part.boundingBox()));
    // Their lines are higher on phones, so the gaps are from the words
    const words = form.getByRole('group', { name: 'Examples' }).getByRole('button');
    const [first, last] = await Promise.all(
      [words.first(), words.last()].map((part) => part.boundingBox()));
    const bottom = ({ y, height }) => y + height;
    for (const { x } of [label, text, examples, sentence]) expect(x, at).toBe(heading.x);
    expect(Math.round(label.y - bottom(intro)), at).toBe(40);
    expect(Math.round(first.y - Math.max(bottom(text), bottom(button))), at).toBe(12);
    expect(Math.round(sentence.y - bottom(last)), at).toBe(32);

    // Together they are as wide as the panel was. On a computer they are in one line
    const isRow = width >= 960;
    const right = isRow ? button.x + button.width : text.x + text.width;
    expect(right - text.x, at).toBeCloseTo(column.width, 0);
    expect([text.height, button.height], at).toEqual([isRow ? 48 : 80, 48]);
    expect(Math.round(isRow ? button.x - text.x - text.width : button.y - bottom(text)), at).toBe(12);
  }

  // The page it leads to keeps its panel
  await page.goto('/give');
  const form = page.locator('form').filter({ has: page.getByLabel('What do you have?') });
  await expect(form).toBeVisible();
  // What was understood is in it too, below the form
  expect(await panelOf(form.locator('..'))).toEqual({
    backgroundColor: 'rgb(39, 32, 36)', borderTopWidth: '1px', paddingTop: '20px', paddingLeft: '20px',
  });
});

test('a sentence leads to all campaigns and to a new one', async ({ openAs }) => {
  const page = await openAs();
  const newest = page.getByRole('region', { name: 'Newest campaigns' });
  const sentence = page.getByRole('main').getByText('You can also');
  const all = sentence.getByRole('link', { name: 'look through all campaigns', exact: true });
  // Said in full to a screen reader, because it is also read without the sentence
  const own = sentence.getByRole('link', { name: 'start your own campaign', exact: true });

  await page.goto('/');
  await expect(sentence).toHaveCSS('color', 'rgb(100, 87, 96)');
  await expect(sentence).toHaveText(
    'You can also look through all campaigns or start your own campaign.');
  // Its last word is only for them
  expect((await own.getByText('campaign', { exact: true }).boundingBox()).width).toBe(1);
  const form = page.getByRole('main').locator('form');
  const [above, text] = await Promise.all([form, sentence].map((part) => part.boundingBox()));
  expect(Math.round(text.y - above.y - above.height)).toBe(32);
  for (const link of [all, own]) {
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
    await expect(link).toHaveCSS('color', 'rgb(35, 26, 32)');
  }

  for (const link of [all, newest.getByRole('link', { name: 'See all campaigns' })]) {
    await page.goto('/');
    await link.click();
    await expect(page).toHaveURL('/campaigns');
  }

  // The same as in the header: after logging in the form is open
  const arrived = [];
  for (const link of [page.getByRole('banner').getByRole('link', { name: 'Start a campaign' }), own]) {
    await page.goto('/');
    await link.click();
    await expect(page).toHaveURL(/\/login/);
    // Where the login page leads back to. Each visit has a key of its own
    arrived.push(await page.evaluate(() => ({ ...window.history.state.usr.from, key: null })));
  }
  expect(arrived[1]).toEqual(arrived[0]);
  expect(arrived[1].pathname).toBe('/create-campaign');
  const member = await openAs('user');
  await member.goto('/');
  await member.getByRole('link', { name: 'start your own campaign' }).click();
  await expect(member).toHaveURL('/create-campaign');
});

test('both links in the sentence are easy to tap on a phone', async ({ openAs, browser }) => {
  const page = await openAs();
  await page.goto('/');
  const phone = await browser.newContext({
    baseURL: new URL(page.url()).origin, viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true,
  });
  const touched = await phone.newPage();
  // Wherever the sentence wraps
  for (const width of [320, 360, 390, 430, 600]) {
    await touched.setViewportSize({ width, height: 740 });
    await touched.goto('/');
    const sentence = touched.getByRole('main').getByText('You can also');
    await expect(sentence).toBeVisible();
    const areas = await sentence.evaluate((text) => {
      text.scrollIntoView({ block: 'center' });
      const links = [...text.querySelectorAll('a')];
      const rects = links.map((link) => [...link.getClientRects()].filter((rect) => rect.width > 2));
      return {
        heights: rects.flat().map(({ height }) => height),
        overlaps: rects[0].some((a) => rects[1].some((b) =>
          a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
        isReached: rects.every((parts, i) => parts.every(({ left, right, top, bottom }) =>
          [left + 2, (left + right) / 2, right - 2].every((x) =>
            [top + 1, (top + bottom) / 2, bottom - 1].every((y) =>
              document.elementFromPoint(x, y)?.closest('a') === links[i])))),
      };
    });
    for (const height of areas.heights) expect(height, `${width}px`).toBeGreaterThanOrEqual(44);
    expect(areas, `${width}px`).toMatchObject({ overlaps: false, isReached: true });
  }
  await phone.close();
});

test('the examples are a line of text, and easy to tap on a phone', async ({ openAs, browser }) => {
  const page = await openAs();
  const sent = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url());
  });
  const examplesOf = (device) => device.getByRole('group', { name: 'Examples' });

  for (const [colorScheme, muted, normal, line] of [
    ['light', 'rgb(100, 87, 96)', 'rgb(35, 26, 32)', 'rgb(130, 117, 125)'],
    ['dark', 'rgb(189, 176, 183)', 'rgb(243, 237, 240)', 'rgb(149, 135, 143)'],
  ]) {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    await expect(examplesOf(page)).toHaveText(
      'For example: 10 blankets, 5 kilo chawal, ₹500 or a free Sunday');
    await expect(examplesOf(page)).toHaveCSS('color', muted);
    const all = examplesOf(page).getByRole('button');
    await expect(all).toHaveText(['10 blankets', '5 kilo chawal', '₹500', 'a free Sunday']);
    for (const example of await all.all()) {
      for (const [property, value] of [
        ['font-size', '14px'], ['font-weight', '400'], ['color', muted],
        ['background-color', 'rgba(0, 0, 0, 0)'], ['border-top-width', '0px'],
        ['text-decoration-line', 'underline'], ['text-decoration-style', 'solid'],
        ['text-decoration-thickness', '1px'], ['text-decoration-color', line],
      ]) await expect(example).toHaveCSS(property, value);
    }
    const second = all.nth(1);
    await second.hover();
    await expect(second).toHaveCSS('text-decoration-color', normal);
    await expect(second).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.mouse.move(0, 0);
    await expect(second).toHaveCSS('text-decoration-color', line);
    await page.getByRole('button', { name: 'Find who needs it' }).press('Tab');
    await page.keyboard.press('Tab');
    await expect(second).toBeFocused();
    await expect(second).toHaveCSS('text-decoration-color', normal);
    await expect(second).toHaveCSS('outline-width', '2px');
  }

  // Each writes a whole sentence, and sends nothing
  const field = page.getByLabel('What do you have?');
  for (const [name, text] of [
    ['10 blankets', 'I have 10 blankets'],
    ['5 kilo chawal', 'mere paas 5 kilo chawal hai'],
    ['₹500', 'I can give ₹500'],
    ['a free Sunday', 'I am free to help on Sunday'],
  ]) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(field).toHaveValue(text);
  }
  await expect(page).toHaveURL('/');
  expect(sent.filter((url) => url.includes('/offers'))).toEqual([]);

  const phone = await browser.newContext({
    baseURL: new URL(page.url()).origin, viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true,
  });
  const touched = await phone.newPage();
  for (const width of [320, 360, 390, 430, 600]) {
    await touched.setViewportSize({ width, height: 740 });
    await touched.goto('/');
    await expect(examplesOf(touched)).toBeVisible();
    const examples = await examplesOf(touched).evaluate((group) =>
      [...group.querySelectorAll('button')].map((button) => {
        button.scrollIntoView({ block: 'center' });
        const { left, right, top, bottom } = button.getBoundingClientRect();
        // From 4px before it, and 44px or more to the right
        const [start, end] = [left - 4, Math.max(right, left + 40)];
        const y = (top + bottom) / 2;
        return {
          // With its comma, or the word before it
          lines: button.parentElement.getClientRects().length,
          // Over 44px each way, a tap reaches this one and no other
          isReached: [start + 1, (start + end) / 2, end - 1].every((x) =>
            [-22, 0, 21].every((down) =>
              document.elementFromPoint(x, y + down)?.closest('button') === button)),
        };
      }));
    expect(examples, `${width}px`).toEqual(Array(4).fill({ lines: 1, isReached: true }));
  }
  await touched.getByRole('button', { name: '₹500' }).tap();
  await expect(touched.getByLabel('What do you have?')).toHaveValue('I can give ₹500');
  await phone.close();

  // The page it leads to has the same line
  await page.goto('/give');
  await expect(examplesOf(page)).toHaveText(
    'For example: 10 blankets, 5 kilo chawal, ₹500 or a free Sunday');
});

test('on a computer the campaign card starts at the top of the heading', async ({ openAs }) => {
  const page = await openAs();
  for (const width of [960, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const top = page.getByRole('region', { name: HEADING });
    const card = top.getByRole('article');
    await expect(card).toBeVisible();
    const heading = await top.getByRole('heading', { level: 1 }).boundingBox();
    // The letters start 10px below the top of their line
    expect(Math.abs((await card.boundingBox()).y - heading.y - 10)).toBeLessThanOrEqual(1);
  }
});

test('the card at the top has a name for screen readers, but no label', async ({ openAs }) => {
  const page = await openAs();
  const top = page.getByRole('region', { name: HEADING });
  const card = top.getByRole('article');
  for (const width of [320, 360, 768, 959, 960, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(card).toBeVisible();
    const name = await top.getByRole('heading', { name: 'Open right now' }).boundingBox();
    expect([name.width, name.height], `${width}px`).toEqual([1, 1]);
    // It leaves no gap: below the text on phones, and next to it from 768px on
    const [own, around] = await Promise.all([card, card.locator('..')].map((part) => part.boundingBox()));
    expect(own.y, `${width}px`).toBe(around.y);
  }
});

test('the header, the page and the footer have the same width', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/');
  for (const [width, left, right] of [
    [1920, 356, 1564], [1440, 116, 1324], [1280, 36, 1244], [768, 36, 732], [360, 16, 344],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    for (const part of ['banner', 'main', 'contentinfo']) {
      const sides = await page.getByRole(part).locator('.page-width').evaluate((element) => {
        const { left: x, right: end } = element.getBoundingClientRect();
        const { paddingLeft, paddingRight } = getComputedStyle(element);
        return [x + parseFloat(paddingLeft), end - parseFloat(paddingRight)];
      });
      expect(sides, `${part} at ${width}px`).toEqual([left, right]);
    }
  }
});

test('without the AI there is a link instead of the field', async ({ openAs }) => {
  const page = await openAs();
  await page.route('**/api/ai/**', (route) => route.abort());
  await page.goto('/');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'What can you give?' }).click();
  await expect(page).toHaveURL('/give');
  await page.goBack();
  await expect(main.getByRole('link', { name: 'What can you give?' })).toBeVisible();
  await expect(page.getByLabel('What do you have?')).toHaveCount(0);
});

test('the campaign at the top is the furthest along, and live', async ({ openAs }) => {
  const creator = await openNewcomer(openAs, 'Organiser');
  const moderator = await openAs('moderator');
  const make = async (title, type, fields) => {
    const campaign = await createCampaign(creator, title, type, fields);
    await moderate(moderator, campaign, 'approve');
    return campaign;
  };
  const quiet = await make('Nobody gave here yet', 'participation');
  const busy = await make('Halfway to a new well', 'community-drive', DRIVE);
  const donor = await openNewcomer(openAs, 'Donor');
  await donate(donor, busy, 500);

  const page = await openAs();
  await page.goto('/');
  const latest = await Promise.all([quiet, busy].map(async ({ slug }) =>
    (await (await page.request.get(`${API}/campaign/${slug}`)).json()).data.campaign));
  await listOnly(page, latest);
  await page.reload();

  const top = page.getByRole('region', { name: HEADING });
  const newest = page.getByRole('region', { name: 'Newest campaigns' });
  await expect(top.getByRole('article')).toContainText('Halfway to a new well');
  // Of what it needs, the one furthest from its goal
  await expect(top.getByText('0 of 10 kg of Rice received')).toBeVisible();
  await expect(top.getByText('Also needs money and volunteers')).toBeVisible();
  // Never twice
  await expect(newest.getByRole('article')).toHaveCount(1);
  await expect(newest.getByRole('article')).toContainText('Nobody gave here yet');

  // The totals are there now, or hidden
  await expect(page.locator('main [aria-busy=true]')).toHaveCount(0);
  const before = await panels(page).first().boundingBox();
  const { _id: pledge } = await pledgeRice(donor, busy, 3);
  await creator.request.patch(`${API}/goods-donations/${pledge}/collect`);
  // It stays with the rice, although nobody has joined yet
  await expect(top.getByText('3 of 10 kg of Rice received')).toBeVisible({ timeout: 2000 });
  await expect(top.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '30');
  expect(await panels(page).first().boundingBox()).toEqual(before);

  await top.getByRole('link', { name: 'Halfway to a new well' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Halfway to a new well');
  await expect(page.getByText('₹500 raised of ₹1,000, 50%')).toBeVisible();
});

test('a complete need makes room for the next one on the live card', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Next need', 'Rice first, then hands', 'community-drive', DRIVE,
  );
  const donor = await openNewcomer(openAs, 'Rice donor');
  const page = await openAs();
  await page.goto('/');
  const { data } = await (await page.request.get(`${API}/campaign/${campaign.slug}`)).json();
  await donate(donor, campaign, 100);
  await listOnly(page, [{ ...data.campaign, amountRaised: 100 }]);
  await page.reload();

  const card = page.getByRole('region', { name: HEADING }).getByRole('article');
  await expect(card.getByText('0 of 10 kg of Rice received')).toBeVisible();
  const { _id: pledge } = await pledgeRice(donor, campaign, 10);
  await creator.request.patch(`${API}/goods-donations/${pledge}/collect`);
  await expect(card.getByText('0 of 5 joined')).toBeVisible({ timeout: 2000 });
  await expect(card.getByText('Also needs money', { exact: true })).toBeVisible();
  await expect(card.getByRole('progressbar')).toHaveCount(1);
});

test('when the campaign at the top closes, an open one takes its place', async ({ openAs }) => {
  const creator = await openNewcomer(openAs, 'Closing organiser');
  const moderator = await openAs('moderator');
  const [next, last] = await Promise.all(['Benches by the lake', 'Shade for the market'].map(async (title) => {
    const campaign = await createCampaign(creator, title, 'participation');
    await moderate(moderator, campaign, 'approve');
    return campaign;
  }));
  const page = await openAs();
  await page.goto('/');
  const latest = await Promise.all([last, next].map(async ({ slug }) =>
    (await (await page.request.get(`${API}/campaign/${slug}`)).json()).data.campaign));
  await listOnly(page, latest);
  await page.reload();

  const card = page.getByRole('region', { name: HEADING }).getByRole('article');
  await expect(card).toContainText('Shade for the market');
  await expect(page.getByRole('article')).toHaveCount(2);
  // Not even for a moment
  await page.evaluate(() => {
    window.wasClosed = false;
    new MutationObserver(() => {
      window.wasClosed ||= document.querySelector('main').innerText.includes('Closed');
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await moderate(moderator, last, 'close');
  await expect(card).toContainText('Benches by the lake');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByText('Shade for the market')).toHaveCount(0);
  expect(await page.evaluate(() => window.wasClosed)).toBe(false);

  // Back doesn't bring it back
  await card.getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Benches by the lake');
  await pageAnimationEnds(page);
  await page.goBack();
  await expect(card).toContainText('Benches by the lake');
  await expect(page.getByText('Shade for the market')).toHaveCount(0);
});

test('no campaigns, a single one, or no answer', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/');
  const [one] = (await (await page.request.get(`${API}/campaign?limit=1&sort=createdAt`)).json())
    .data.campaigns;
  const newest = page.getByRole('region', { name: 'Newest campaigns' });
  const ways = page.getByRole('heading', { name: 'Ways to help' });

  await listOnly(page, []);
  await page.reload();
  await expect(newest.getByText('No campaigns yet')).toBeVisible();
  await expect(newest.getByRole('link', { name: 'Start the first one' }))
    .toHaveAttribute('href', '/create-campaign');
  await expect(page.getByText('Open right now')).toHaveCount(0);
  await expect(ways).toBeVisible();

  await page.unrouteAll();
  await listOnly(page, [one]);
  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(newest).toHaveCount(0);

  await page.unrouteAll();
  await page.route('**/api/campaign?*', (route) => route.abort());
  await page.reload();
  await expect(newest.getByRole('alert')).toContainText("The newest campaigns can't be shown");
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(ways).toBeVisible();
  await page.unrouteAll();
  await listOnly(page, [one]);
  await newest.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
});
