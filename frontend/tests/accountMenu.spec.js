import {
  accountButton, expect, findDay, inDays, OLDEST_FIRST, openCampaign, openNewcomer, quantityOf,
  settle, test,
} from './helpers.js';

// The menu under the name in the header, on desktop. What is in it, and that it
// stays open while a page loads, is in header.spec.js.

// With a scrollbar that takes up room, as on Windows. Playwright hides it, and on
// a Mac it can lie on top of the page. Then nothing could jump sideways when the
// page stops scrolling
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar'],
  },
});

const LOOKS = {
  light: {
    menu: 'rgb(255, 255, 255)', border: 'rgb(218, 210, 215)', fill: 'rgb(236, 231, 234)',
    shadow: 'rgba(0, 0, 0, 0.25) 0px 16px 40px 0px',
  },
  dark: {
    menu: 'rgb(50, 42, 46)', border: 'rgb(149, 135, 143)', fill: 'rgb(71, 60, 66)',
    shadow: 'rgba(0, 0, 0, 0.7) 0px 16px 48px 0px',
  },
};
const LINKS = { user: ['Dashboard', 'Profile'], admin: ['Dashboard', 'Profile', 'Admin'] };

const menuOf = (page) => page.getByRole('dialog', { name: 'Account' });
/** The layer that makes the page darker. */
const shadeOf = (page) => page.locator('[data-slot=popover-shade]');
const heading = (page) => page.getByRole('heading', { level: 1 });
const headerLink = (page, name) =>
  page.getByRole('banner').getByRole('link', { name, exact: true, includeHidden: true });
const getStyle = (locator, name) =>
  locator.evaluate((element, key) => getComputedStyle(element)[key], name);

const openMenu = async (page) => {
  await accountButton(page).click();
  await expect(menuOf(page)).toBeVisible();
};

/** The middle of something. A click there goes to whatever is on top of it. */
const middleOf = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  return [x + width / 2, y + height / 2];
};

/** The colours at these places of the window, as they are on the screen. */
const getColours = async (page, places) => {
  const picture = (await page.screenshot()).toString('base64');
  return page.evaluate(async ([data, all]) => {
    const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d');
    canvas.drawImage(image, 0, 0);
    return all.map(([x, y]) => [...canvas.getImageData(x, y, 1, 1).data].slice(0, 3));
  }, [picture, places]);
};

/** With the menu open, the first click only closes it. The second one works. */
const expectSecondClick = async (page, target, address) => {
  const before = page.url();
  const place = await middleOf(target);
  await openMenu(page);

  await page.mouse.move(...place);
  expect(await target.evaluate((element) => element.matches(':hover'))).toBe(false);
  await page.mouse.click(...place);
  await expect(menuOf(page)).toHaveCount(0);
  await settle(page);
  expect(page.url()).toBe(before);

  await page.mouse.click(...place);
  await expect(page).toHaveURL(address);
};

for (const role of ['user', 'admin']) {
  for (const colorScheme of ['light', 'dark']) {
    test(`the first click outside only closes the menu, ${role}, ${colorScheme}`, async ({ openAs }) => {
      const page = await openAs(role);
      await page.emulateMedia({ colorScheme });
      await page.goto('/give');
      await expect(heading(page)).toHaveText('What can you give?');
      await expectSecondClick(page, headerLink(page, 'Campaigns'), '/campaigns');

      await page.goto(OLDEST_FIRST);
      const card = page.getByRole('link', { name: 'Books for the village', includeHidden: true });
      await card.scrollIntoViewIfNeeded();
      await settle(page);
      await expectSecondClick(page, card, /\/campaigns\/books-for-the-village/);
    });

    test(`the menu and its items in ${colorScheme}, ${role}`, async ({ openAs }) => {
      const page = await openAs(role);
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('/campaigns');
      const menu = menuOf(page);
      const { menu: background, border, fill, shadow } = LOOKS[colorScheme];
      await openMenu(page);
      await settle(page);
      await expect(menu).toHaveCSS('background-color', background);
      await expect(menu).toHaveCSS('border', `1px solid ${border}`);
      expect(await getStyle(menu, 'boxShadow')).toContain(shadow);
      await expect(menu.getByRole('link')).toHaveText(LINKS[role]);

      const items = [...await menu.getByRole('link').all(), ...await menu.getByRole('button', { name: /^(Switch|Log out)/ }).all()];
      expect(items).toHaveLength(LINKS[role].length + 2);
      for (const item of items) {
        await item.hover();
        await expect(item).toHaveCSS('background-color', fill);
      }
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);

      // With the keyboard only. The focus goes around in the menu, and never to
      // something that can't be seen
      await page.mouse.move(5, 700);
      await accountButton(page).press('Enter');
      await expect(items[0]).toBeFocused();
      for (const key of ['Tab', 'Shift+Tab']) {
        const order = key === 'Tab' ? [...items, items[0]] : [items[0], ...items.toReversed()];
        for (const [i, item] of order.entries()) {
          if (i > 0) await page.keyboard.press(key);
          await expect(item).toBeFocused();
          await expect(item).toHaveCSS('background-color', fill);
          await expect(item).toHaveCSS('outline-style', 'solid');
        }
      }
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(accountButton(page)).toBeFocused();

      // The page you are on has the same fill
      await page.keyboard.press('Enter');
      await expect(items[0]).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(items[1]).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL('/profile');
      await expect(menu).toHaveCount(0);
      await expect(heading(page)).toBeFocused();
      await openMenu(page);
      await expect(items[1]).toHaveCSS('background-color', fill);
    });
  }
}

for (const [colorScheme, left, nameFill] of [
  ['light', 0.75, [236, 231, 234]],
  ['dark', 0.45, [58, 48, 54]],
]) {
  test(`the page behind the menu gets darker, but not the header, in ${colorScheme}`, async ({ openAs }) => {
    const page = await openAs('user');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 700 });
    for (const [address, down] of [['/', 0], ['/', 700], [OLDEST_FIRST, 0], ['/dashboard', 0]]) {
      await page.goto(address);
      await expect(accountButton(page)).toBeVisible();
      if (address === OLDEST_FIRST) {
        await expect(page.getByRole('link', { name: 'Books for the village' })).toBeVisible();
      }
      await page.mouse.move(5, 300);
      await page.evaluate((top) => window.scrollTo(0, top), down);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(down);
      await settle(page);

      // Far enough from the shadow of the menu. 1277 is where the scrollbar was
      const header = [[3, 3], [205, 32], [700, 60]];
      const content = [[3, 66], [3, 400], [3, 697], [640, 400], [640, 697]];
      const rightEdge = [[1277, 66], [1277, 400], [1277, 697]];
      const before = await getColours(page, [...header, ...content]);
      await openMenu(page);
      await settle(page);
      const button = await accountButton(page).boundingBox();
      const [name, ...after] = await getColours(page, [
        [button.x + button.width / 2, button.y + 3], ...header, ...content, ...rightEdge,
      ]);

      expect(name).toEqual(nameFill); // as bright as when no menu is open
      expect(after.slice(0, header.length)).toEqual(before.slice(0, header.length));
      const expected = before.slice(header.length).map((colour) => colour.map((part) => part * left));
      // The edge has nothing but the background, as the first place of the page
      for (const [i, colour] of [...expected, ...rightEdge.map(() => expected[0])].entries()) {
        const seen = after[header.length + i];
        for (const part of [0, 1, 2]) {
          expect(Math.abs(seen[part] - colour[part]), `${address} ${down}, place ${i}: ${seen}, not ${colour}`)
            .toBeLessThan(2);
        }
      }
      await expect(shadeOf(page)).toHaveCSS('backdrop-filter', 'none');
      await expect(shadeOf(page)).toHaveCSS('filter', 'none');
    }
  });
}

test('the page is bright again after each way of closing the menu', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Closer');
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto('/campaigns');
  await page.goto('/');
  const item = (role, name) => menuOf(page).getByRole(role, { name, exact: true });
  const clickAt = async (target) => page.mouse.click(...await middleOf(target));
  const ways = {
    Escape: () => page.keyboard.press('Escape'),
    'a click on the page': () => page.mouse.click(5, 300),
    'a click on a link in the header': () => clickAt(headerLink(page, 'Campaigns')),
    'a click on the name': () => clickAt(accountButton(page)),
    'Close menu': () => item('button', 'Close menu').evaluate((button) => button.click()),
    'the Back button of the browser': () => page.goBack(),
    'a link to another page': () => item('link', 'Dashboard').click(),
    'the link to the same page': () => item('link', 'Dashboard').click(),
    'logging out': () => item('button', 'Log out').click(),
  };

  for (const [way, close] of Object.entries(ways)) {
    await test.step(way, async () => {
      await page.mouse.move(5, 300);
      await page.mouse.wheel(0, 100);
      await settle(page);
      const [before] = await getColours(page, [[3, 300]]);
      await openMenu(page);
      await expect(shadeOf(page)).toHaveCount(1);
      await expect(shadeOf(page)).toHaveCSS('opacity', '1');
      expect(await getColours(page, [[3, 300]])).not.toEqual([before]);

      await close();
      await expect(menuOf(page)).toHaveCount(0);
      await expect(shadeOf(page)).toHaveCount(0);
      await settle(page);
      // Also the place of the scrollbar has its own colour again
      expect(await getColours(page, [[3, 300]])).toEqual([before]);
      expect(await getStyle(page.locator('html'), 'backgroundColor'))
        .toBe(await getStyle(page.locator('body'), 'backgroundColor'));
    });
  }
  await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();
});

for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`the page gets darker together with the menu, motion: ${reducedMotion}`, async ({ openAs }) => {
    const page = await openAs('user');
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize({ width: 1280, height: 500 });
    await page.goto(OLDEST_FIRST);
    await expect(page.getByRole('link', { name: 'Books for the village' })).toBeVisible();

    /** What `action` changes: how clear the layer and the menu are in every frame. */
    const watch = async (action, isOver) => {
      await page.evaluate(() => {
        window.frames = [];
        const look = () => {
          const [shade, menu] = ['shade', 'content'].map((name) => {
            const element = document.querySelector(`[data-slot=popover-${name}]`);
            return element && {
              clear: Number(getComputedStyle(element).opacity),
              times: element.getAnimations().map(({ effect }) => effect.getTiming().duration),
            };
          });
          const edge = document.documentElement.getAnimations().map(({ effect }) => effect.getTiming().duration);
          if (shade || menu) window.frames.push({ shade, menu, edge });
          window.watching = requestAnimationFrame(look);
        };
        look();
      });
      await action();
      await isOver();
      return page.evaluate(() => {
        cancelAnimationFrame(window.watching);
        return window.frames;
      });
    };

    const opening = await watch(() => accountButton(page).click(), async () => {
      await expect(menuOf(page)).toBeVisible();
      await expect(shadeOf(page)).toHaveCSS('opacity', '1');
      await settle(page);
    });
    const closing = await watch(() => page.keyboard.press('Escape'), () => expect(menuOf(page)).toHaveCount(0));

    for (const [frames, direction] of [[opening, 1], [closing, -1]]) {
      const clear = frames.map(({ shade }) => shade.clear);
      expect(clear.length).toBeGreaterThan(0);
      // Never back, so it doesn't flash at the end
      expect(clear).toEqual(clear.toSorted((a, b) => (a - b) * direction));
      for (const { shade, menu } of frames) expect(shade.clear).toBeCloseTo(menu.clear, 3);
      const times = new Set(frames.flatMap(({ shade, menu, edge }) => [...shade.times, ...menu.times, ...edge]));
      if (reducedMotion === 'reduce') {
        expect(Math.max(0, ...times)).toBeLessThan(1);
        expect(clear.filter((one) => one > 0 && one < 1)).toEqual([]);
      } else {
        expect([...times]).toEqual([200]);
      }
    }
  });
}

test('nothing moves while the menu is open, and the page does not scroll', async ({ openAs }) => {
  const page = await openAs('user');
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.goto(OLDEST_FIRST);
  await expect(page.getByRole('link', { name: 'Books for the village' })).toBeVisible();
  const bar = await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
  expect(bar).toBeGreaterThan(0); // otherwise this test proves nothing

  const getTop = () => page.evaluate(() => window.scrollY);
  /** Where everything is, and how clear the line below the header is. */
  const getPlaces = () => page.evaluate(() => [
    getComputedStyle(document.querySelector('header'), '::after').opacity,
    ...[...document.querySelectorAll('header a, header button, h1, article, footer')].map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return [x, y, width, height];
    }),
  ]);

  for (const down of [0, 200]) {
    await page.mouse.move(600, 300);
    await page.mouse.wheel(0, down);
    await expect.poll(getTop).toBe(down);
    await settle(page);
    const before = await getPlaces();
    await openMenu(page);
    await settle(page);
    expect(await getPlaces()).toEqual(before);

    // With the wheel, over the page and over the header, and with the keys
    for (const place of [[600, 300], [300, 30]]) {
      await page.mouse.move(...place);
      await page.mouse.wheel(0, 150);
    }
    await page.keyboard.press('PageDown');
    await settle(page);
    expect(await getTop()).toBe(down);
    expect(await getPlaces()).toEqual(before);

    await page.keyboard.press('Escape');
    await expect(menuOf(page)).toHaveCount(0);
    await expect(accountButton(page)).toBeFocused();
    await settle(page);
    expect(await getPlaces()).toEqual(before);
  }
  await page.mouse.move(600, 300);
  await page.mouse.wheel(0, -200);
  await expect.poll(getTop).toBe(0);
});

test('a finger does not scroll the page while the menu is open', async ({ openAs }) => {
  const page = await openAs('user');
  await page.setViewportSize({ width: 1024, height: 500 }); // a tablet
  await page.goto(OLDEST_FIRST);
  await expect(page.getByRole('link', { name: 'Books for the village' })).toBeVisible();
  const touch = await page.context().newCDPSession(page);
  await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const tapName = async () => {
    const [x, y] = await middleOf(accountButton(page));
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(menuOf(page)).toBeVisible();
    await settle(page);
  };
  /** Swipe up at a place. Returns how far down the page is then. */
  const swipe = async ([x, y]) => {
    await touch.send('Input.synthesizeScrollGesture', { x, y, yDistance: -150, gestureSourceType: 'touch', speed: 1500 });
    await settle(page);
    return page.evaluate(() => window.scrollY);
  };

  await tapName();
  expect(await swipe(await middleOf(menuOf(page)))).toBe(0);
  if (await menuOf(page).count() === 0) await tapName();
  expect(await swipe([400, 400])).toBe(0);
  await expect(menuOf(page)).toHaveCount(0); // like a click there
  expect(await swipe([400, 400])).toBeGreaterThan(100);
});

test('a screen reader can close the menu, and only reads the menu', async ({ openAs }) => {
  const page = await openAs('user');
  await page.goto('/campaigns');
  await openMenu(page);
  const close = menuOf(page).getByRole('button', { name: 'Close menu', exact: true });
  await expect(close).toHaveCount(1);
  await expect(close).toHaveAttribute('tabindex', '-1');
  const { width, height } = await close.boundingBox();
  expect(Math.max(width, height)).toBeLessThanOrEqual(1);
  // The rest of the page is hidden from it
  await expect(page.getByRole('link', { name: 'Campaigns', exact: true })).toHaveCount(0);

  await close.evaluate((button) => button.click()); // as a screen reader does
  await expect(menuOf(page)).toHaveCount(0);
  await expect(accountButton(page)).toBeFocused();
  await expect(page.getByRole('link', { name: 'Campaigns', exact: true }).first()).toBeVisible();
});

test('the button with the name also closes the menu', async ({ openAs }) => {
  const page = await openAs('user');
  await page.goto('/campaigns');
  const place = await middleOf(accountButton(page));
  await openMenu(page);
  await page.mouse.click(...place);
  await expect(menuOf(page)).toHaveCount(0);
  await expect(accountButton(page)).toBeFocused();
});

test('the page can still be used while the date picker is open', async ({ openAs }) => {
  const page = await openAs('user');
  await page.setViewportSize({ width: 1280, height: 600 });
  await openCampaign(page, 'Rice for the kitchen');
  await quantityOf(page, 'Rice').fill('1');
  await page.getByRole('button', { name: 'Pledge goods' }).click();
  await findDay(page, inDays(2));
  const calendar = page.getByRole('dialog', { name: 'Choose a day' });
  await expect(calendar.getByRole('button', { name: 'Close menu' })).toHaveCount(0);
  await expect(calendar).not.toHaveClass(/account-menu/);
  await expect(shadeOf(page)).toHaveCount(0);

  const top = await page.evaluate(() => window.scrollY);
  await page.mouse.move(300, 300);
  await page.mouse.wheel(0, -60);
  await expect.poll(() => page.evaluate(() => window.scrollY)).not.toBe(top);
  await page.mouse.click(...await middleOf(headerLink(page, 'Campaigns')));
  await expect(page).toHaveURL('/campaigns');
});
