import {
  API, donate, DRIVE, expect, fillPledge, itemRow, openApproved, openNewcomer, pledgeRice,
  quantityOf, test,
} from './helpers.js';

// How the campaign page moves. The times are what the browser was told, and
// not measured with a stopwatch, so a slow computer doesn't matter.

const pageOf = ({ slug }) => `/campaigns/${slug}`;
const need = (page, name) => page.getByRole('region', { name, exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });

/** The longest that a line of stitches may be sewn, in ms. */
const LONGEST = 600;

/**
 * Keep a diary on every page that is opened from now on, in window.diary:
 *
 * - stitches: each one that moved, with when it started and ended
 * - buttons:  every state of a button, with its width and whether it had the
 *             focus
 * - notes:    what the notes about other people's gifts said
 * - thanks:   when a thank-you text appeared
 */
const keepDiary = (page) =>
  page.addInitScript(() => {
    const diary = { stitches: [], buttons: [], notes: [], thanks: [] };
    window.diary = diary;
    document.addEventListener('animationstart', ({ target, animationName: name }) => {
      if (!name.startsWith('stitch-')) return;
      const { animationDelay, animationDuration } = getComputedStyle(target);
      const [delay, duration] = [animationDelay, animationDuration]
        .map((time) => Math.round(parseFloat(time) * 1000));
      // This is called when the delay is over
      diary.stitches.push({ name, delay, duration, endedAt: performance.now() + duration });
    });
    const look = (node) => {
      const text = node.textContent ?? '';
      if (/just (arrived|pledged|joined)$/.test(text)) diary.notes.push(text);
      if (/^(Thank you!|Pledged|You have joined)/.test(text)) {
        diary.thanks.push({ text, at: performance.now() });
      }
    };
    new MutationObserver((changes) => {
      for (const { type, target, addedNodes } of changes) {
        if (type === 'characterData') look(target);
        if (type === 'childList') addedNodes.forEach(look);
        if (type === 'attributes' && target.matches('button')) {
          diary.buttons.push({
            state: target.dataset.state,
            width: Math.round(target.getBoundingClientRect().width * 10) / 10,
            hasFocus: document.activeElement === target,
          });
        }
      }
    }).observe(document, {
      subtree: true, childList: true, characterData: true, attributeFilter: ['data-state'],
    });
  });

const read = (page, chapter) => page.evaluate((name) => window.diary[name], chapter);
const clear = (page) =>
  page.evaluate(() => { for (const list of Object.values(window.diary)) list.length = 0; });

const open = async (page, campaign) => {
  await page.goto(pageOf(campaign));
  await expect(page.getByRole('heading', { name: 'What this campaign needs' })).toBeVisible();
};

/** The same, and wait until it hears what others give. */
const openLive = async (page, campaign) => {
  const isListening = new Promise((resolve) => {
    page.on('websocket', (socket) => {
      socket.on('framereceived', ({ payload }) => {
        if (String(payload).includes('"progress"')) resolve();
      });
    });
  });
  await open(page, campaign);
  await isListening;
};

/** Make requests to an address wait. Returns a function that lets them go. */
const hold = async (page, url) => {
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  await page.route(url, async (route) => {
    await released;
    await route.fallback();
  });
  return release;
};

/** From left to right, all of them within the longest time. */
const expectInOrder = (stitches, name, count) => {
  expect(stitches.map((stitch) => stitch.name)).toEqual(Array(count).fill(name));
  const delays = stitches.map(({ delay }) => delay);
  expect(delays).toEqual([...delays].sort((a, b) => a - b));
  expect(new Set(delays).size).toBe(count);
  for (const { delay, duration } of stitches) expect(delay + duration).toBeLessThanOrEqual(LONGEST);
};

test('stitches are sewn when they are first seen, once in a visit', async ({ openAs }) => {
  // 40 stitches of ₹50, on two screens
  const { campaign, moderator } = await openApproved(
    openAs, 'Seamstress', 'Curtains for the stage', 'fundraising',
    { amountNeeded: 2000, description: 'A line of a longer text.\n'.repeat(8) },
  );
  await donate(moderator, campaign, 1950);
  const page = await openAs();
  await keepDiary(page);
  await page.setViewportSize({ width: 360, height: 500 });
  await open(page, campaign);

  // Everything is said before anything moves
  const track = page.getByRole('progressbar', { name: 'Money raised' });
  const VALUE = '₹1,950 raised, ₹50 to go, of ₹2,000';
  await page.waitForTimeout(500);
  await expect(track).toHaveAttribute('aria-valuetext', VALUE);
  await expect(track).toHaveAttribute('aria-valuenow', '98');
  await expect(track.locator('.stitch')).toHaveCount(40);
  await expect(track.locator('.stitch-piece')).toHaveCount(0);
  expect(await read(page, 'stitches')).toEqual([]);

  await track.scrollIntoViewIfNeeded();
  await expect.poll(async () => (await read(page, 'stitches')).length).toBe(39);
  expectInOrder(await read(page, 'stitches'), 'stitch-sew', 39);

  // Not again after another page, but after a reload
  await clear(page);
  await page.getByRole('link', { name: 'All campaigns' }).click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(campaign.title);
  await page.goBack();
  await track.scrollIntoViewIfNeeded();
  await expect(track.locator('.stitch-piece')).toHaveCount(39);
  await page.waitForTimeout(300);
  expect(await read(page, 'stitches')).toEqual([]);
  await page.reload();
  await track.scrollIntoViewIfNeeded();
  await expect.poll(async () => (await read(page, 'stitches')).length).toBe(39);
});

test('your stitches fill when the server has the money, and then you are thanked', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Tailor', 'Uniforms for the band', 'fundraising');
  const page = await openNewcomer(openAs, 'Drummer');
  await keepDiary(page);
  await open(page, campaign);
  await button(page, '₹500').click();
  await expect(page.locator('.stitch-track .stitch-piece--selected')).toHaveCount(10);
  await page.waitForTimeout(300);
  await clear(page);

  const release = await hold(page, '**/verify-payment');
  await button(page, 'Donate ₹500').click();
  await expect(page.getByRole('dialog', { name: 'Confirming your payment' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await read(page, 'stitches')).toEqual([]);
  expect(await read(page, 'thanks')).toEqual([]);
  expect((await read(page, 'buttons')).map(({ state }) => state)).not.toContain('done');
  release();

  await expect(page.getByText('Your donation of ₹500 has been verified.')).toBeVisible();
  const stitches = await read(page, 'stitches');
  expectInOrder(stitches, 'stitch-fill', 10);
  const [{ at }] = await read(page, 'thanks');
  expect(at).toBeGreaterThanOrEqual(stitches.at(-1).endedAt - 20);
});

test('when the server refuses, nothing fills and nobody is thanked', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Hatter', 'Rice for the hatters', 'goods-donation');
  const page = await openNewcomer(openAs, 'Unlucky');
  await keepDiary(page);
  await open(page, campaign);
  const send = await fillPledge(page, { Rice: 4 });
  await page.waitForTimeout(300);
  await clear(page);
  await page.route('**/api/goods-donations/campaigns/**', (route) =>
    route.fulfill({ status: 500, json: { status: 'error', message: 'It is broken.' } }));
  await send.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.waitForTimeout(700);
  expect(await read(page, 'stitches')).toEqual([]);
  expect(await read(page, 'thanks')).toEqual([]);
  expect((await read(page, 'buttons')).map(({ state }) => state)).toEqual(['sending', 'idle']);
  await expect(quantityOf(page, 'Rice')).toHaveValue('4');
});

for (const width of [360, 1280]) {
  test(`buttons say what happens without changing their size, at ${width}px`, async ({ openAs }) => {
    const { campaign } = await openApproved(
      openAs, 'Buttoner', `Buttons for ${width} coats`, 'community-drive', DRIVE,
    );
    const page = await openNewcomer(openAs, 'Coat wearer');
    await keepDiary(page);
    await page.setViewportSize({ width, height: 800 });
    await open(page, campaign);
    const volunteers = need(page, 'Volunteers');
    await expect(volunteers.getByRole('button')).toHaveAttribute('data-state', 'idle');

    /** Press it twice, and then let the server answer. Nothing is sent twice. */
    const check = async (press, url) => {
      await press.scrollIntoViewIfNeeded();
      const before = Math.round((await press.boundingBox()).width * 10) / 10;
      await clear(page);
      const release = await hold(page, url);
      let sent = 0;
      const count = (request) => {
        if (request.method() !== 'GET' && request.url().match(url.replaceAll('*', '.*'))) sent += 1;
      };
      page.on('request', count);
      await press.click();
      await expect(press).toHaveAttribute('data-state', 'sending');
      await press.click({ force: true });
      await page.keyboard.press('Enter');
      await page.waitForTimeout(200);
      expect((await read(page, 'buttons')).map(({ state }) => state)).toEqual(['sending']);
      release();
      await expect.poll(() => read(page, 'buttons')).toEqual([
        { state: 'sending', width: before, hasFocus: true },
        { state: 'done', width: before, hasFocus: true },
        { state: 'idle', width: before, hasFocus: true },
      ]);
      expect(sent).toBe(1);
      page.off('request', count);
      await page.unroute(url);
    };

    // The count waits for the server, too
    const joining = check(volunteers.getByRole('button', { name: /campaign/ }), '**/join');
    await expect(volunteers.getByRole('button')).toHaveAttribute('data-state', 'sending');
    await expect(volunteers).toContainText('0 of 5 participants');
    await joining;
    await expect(volunteers).toContainText('1 of 5 participants including you');

    // And after an error it is never "Done"
    await clear(page);
    await page.route('**/leave', (route) => route.abort());
    await button(page, 'Leave campaign').click();
    await expect(volunteers.getByRole('alert')).toBeVisible();
    await expect(volunteers).toContainText('1 of 5 participants including you');
    expect((await read(page, 'buttons')).map(({ state }) => state)).toEqual(['sending', 'idle']);

    await button(page, 'Donate money').click();
    await button(page, '₹100').click();
    await check(need(page, 'Money').getByRole('button', { name: /^Donate ₹|^Donate$/ }).last(), '**/create-order');
  });
}

/** A drive in two tabs of the same visitor. `both` is what both should say. */
const openTwice = async (openAs, title) => {
  const made = await openApproved(openAs, 'Newsreader', title, 'community-drive', DRIVE);
  const page = await openNewcomer(openAs, 'Listener');
  const second = await page.context().newPage();
  const tabs = [page, second];
  for (const tab of tabs) {
    await keepDiary(tab);
    await openLive(tab, made.campaign);
  }
  const readNotes = () => Promise.all(tabs.map((tab) => read(tab, 'notes')));
  return { ...made, page, second, tabs, readNotes, both: (...notes) => [notes, notes] };
};

test('a note says what others gave, and never what you gave', async ({ openAs }) => {
  const { campaign, moderator, page, tabs, readNotes, both } = await openTwice(
    openAs, 'Radios for the valley',
  );
  await donate(moderator, campaign, 100);
  await expect.poll(readNotes).toEqual(both('₹100 just arrived'));
  await expect(need(page, 'Money').getByText('₹100 just arrived')).toBeVisible();
  await expect(page.getByRole('main').getByText(/moderator/i)).toHaveCount(0);

  // Two become one sum, and then it goes
  await donate(moderator, campaign, 50);
  await expect.poll(readNotes).toEqual(both('₹100 just arrived', '₹150 just arrived'));
  await expect(need(page, 'Money').getByText(/just arrived/)).toHaveCount(0, { timeout: 5000 });

  // Your own, while somebody else gives at the same moment
  for (const tab of tabs) await clear(tab);
  await button(page, 'Donate money').click();
  await button(page, '₹500').click();
  const release = await hold(page, '**/verify-payment');
  await button(page, 'Donate ₹500').click();
  await expect(page.getByRole('dialog', { name: 'Confirming your payment' })).toBeVisible();
  await donate(moderator, campaign, 20);
  await page.waitForTimeout(500);
  expect(await readNotes()).toEqual(both());
  release();
  await expect.poll(readNotes).toEqual(both('₹20 just arrived'));
  await expect(page.getByRole('heading', { name: 'You gave ₹500' })).toBeVisible();

});

test('pledging and joining is news. Collecting and leaving is not', async ({ openAs }) => {
  const { creator, campaign, moderator, page, second, tabs, readNotes, both } = await openTwice(
    openAs, 'Batteries for the valley',
  );
  const pledge = await pledgeRice(moderator, campaign, 3);
  await expect.poll(readNotes).toEqual(both('3 kg just pledged'));
  await creator.request.patch(`${API}/goods-donations/${pledge._id}/collect`);
  for (const tab of tabs) await expect(itemRow(tab, 'Rice')).toContainText('3 of 10 kg received');
  await (await fillPledge(page, { Rice: 2 })).click();
  await expect(page.getByText('Pledged 2 kg Rice — thank you!')).toBeVisible();

  const url = `${API}/campaign/${campaign.slug}`;
  await moderator.request.post(`${url}/join`);
  await expect.poll(readNotes).toEqual(both('3 kg just pledged', '1 person just joined'));
  await moderator.request.delete(`${url}/leave`);
  await expect(need(second, 'Volunteers')).toContainText('0 of 5 participants');
  await button(page, 'Join campaign').click();
  await expect(page.getByText('You have joined this campaign!')).toBeVisible();
  await expect(need(second, 'Volunteers')).toContainText('1 of 5 participants');
  await page.waitForTimeout(500);
  expect(await readNotes()).toEqual(both('3 kg just pledged', '1 person just joined'));
});

test('what came in while nobody was listening is no news', async ({ openAs }) => {
  const { campaign, moderator } = await openApproved(
    openAs, 'Operator', 'Wires for the exchange', 'fundraising',
  );
  const page = await openAs();
  await keepDiary(page);
  const sockets = [];
  let connecting = Promise.resolve();
  let hear;
  const isListening = new Promise((resolve) => { hear = resolve; });
  await page.routeWebSocket(/\/socket\.io\//, async (socket) => {
    await connecting;
    sockets.push(socket);
    const server = socket.connectToServer();
    server.onMessage((message) => {
      socket.send(message);
      if (String(message).includes('"progress"')) hear();
    });
  });
  await open(page, campaign);
  await isListening;
  await donate(moderator, campaign, 100);
  await expect.poll(() => read(page, 'notes')).toEqual(['₹100 just arrived']);

  let recover;
  connecting = new Promise((resolve) => { recover = resolve; });
  await sockets[0].close();
  await donate(moderator, campaign, 200);
  recover();
  await expect(page.getByText('₹700 to go')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(300);
  expect(await read(page, 'notes')).toEqual(['₹100 just arrived']);
  await donate(moderator, campaign, 40);
  // The first note is still there, so they are added up, without the ₹200
  await expect.poll(async () => (await read(page, 'notes')).at(-1)).toBe('₹140 just arrived');
});

test('notes and thank-you texts move nothing', async ({ openAs }) => {
  const { campaign, moderator } = await openApproved(
    openAs, 'Mason', 'Steady walls for all', 'community-drive', DRIVE,
  );
  const page = await openNewcomer(openAs, 'Leveller');
  // From the fourth donation on, the card with them stays as high as it is
  for (let i = 0; i < 4; i += 1) await donate(page, campaign, 10);
  const top = (locator) =>
    locator.evaluate((element) => Math.round(element.getBoundingClientRect().top + window.scrollY));

  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, campaign);
    const goods = page.getByRole('heading', { name: 'Goods' });
    const footer = page.getByRole('contentinfo');
    await button(page, 'Donate money').click();
    await button(page, '₹100').click();
    const before = await top(goods);
    await donate(moderator, campaign, 10);
    await expect(page.getByText('₹10 just arrived')).toBeVisible();
    expect(await top(goods)).toBe(before);
    await button(page, 'Donate ₹100').click();
    await expect(page.getByText('Your donation of ₹100 has been verified.')).toBeVisible();
    expect(await top(goods)).toBe(before);
    await expect(page.getByText(/just arrived/)).toHaveCount(0, { timeout: 5000 });
    expect(await top(goods)).toBe(before);

    const end = await top(footer);
    await button(page, 'Join campaign').click();
    await expect(page.getByText('You have joined this campaign!')).toBeVisible();
    expect(await top(footer)).toBe(end);
    await button(page, 'Leave campaign').click();
    await expect(button(page, 'Join campaign')).toBeVisible();
  }
});

test('with less motion, everything is there at once', async ({ openAs }) => {
  const { campaign, moderator } = await openApproved(
    openAs, 'Calm host', 'A quiet room to read', 'fundraising',
  );
  await donate(moderator, campaign, 200);
  const page = await openNewcomer(openAs, 'Calm guest');
  await keepDiary(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 360, height: 300 });
  await open(page, campaign);
  // Also what is further down
  await expect(page.locator('.stitch-track .stitch-piece--given')).toHaveCount(4);

  await button(page, '₹500').click();
  const release = await hold(page, '**/create-order');
  await button(page, 'Donate ₹500').click();
  const give = page.getByRole('button', { name: /^Donate ₹500/ });
  await expect(give).toHaveAttribute('data-state', 'sending');
  await expect(give.getByText('Opening payment…')).toBeVisible();
  const moving = () =>
    page.evaluate(() =>
      document.getAnimations()
        .filter(({ effect }) => effect.getComputedTiming().endTime > 50)
        .map(({ animationName, transitionProperty }) => animationName ?? transitionProperty));
  expect(await moving()).toEqual([]);
  release();
  await expect(page.getByText('Your donation of ₹500 has been verified.')).toBeVisible();
  await expect(page.locator('.stitch-track .stitch-piece--mine')).toHaveCount(10);
  await donate(moderator, campaign, 50);
  await expect(page.getByText('₹50 just arrived')).toBeVisible();
  expect(await moving()).toEqual([]);
  await expect(page.getByText('₹50 just arrived')).toHaveCount(0, { timeout: 5000 });
  expect(await read(page, 'stitches')).toEqual([]);
});

test('no broken lines, and nothing goes on for ever', async ({ openAs }) => {
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Inspector', 'Rules for the workshop', 'community-drive', DRIVE,
  );
  await pledgeRice(moderator, campaign, 1);
  const page = await openNewcomer(openAs, 'Apprentice');

  const check = async (each) => {
    expect(await each.evaluate(() =>
      [...document.querySelectorAll('main *')]
        .filter((element) => /dashed|dotted/.test(getComputedStyle(element).borderStyle))
        .map((element) => element.outerHTML.slice(0, 120)))).toEqual([]);
    expect(await each.evaluate(() =>
      document.getAnimations()
        .filter(({ effect }) => effect.getComputedTiming().iterations === Infinity)
        .map(({ effect }) => effect.target.closest('.animate-spin')?.tagName ?? 'other')
        .filter((name) => name === 'other'))).toEqual([]);
  };

  // While it is loading
  const release = await hold(page, `**/api/campaign/${campaign.slug}`);
  await page.goto(pageOf(campaign));
  await expect(page.getByRole('status').filter({ hasText: 'Loading campaign…' })).toBeAttached();
  await expect(page.locator('main [data-slot="skeleton"]').first()).toBeVisible();
  await check(page);
  release();
  await button(page, 'Donate money').click();
  await fillPledge(page, { Rice: 2 });
  await check(page);
  const letGo = await hold(page, '**/api/goods-donations/campaigns/**');
  await page.getByRole('button', { name: 'Confirm pledge' }).click();
  await expect(page.getByRole('button', { name: 'Confirm pledge' })).toHaveAttribute('data-state', 'sending');
  await check(page);
  letGo();
  await expect(page.getByRole('heading', { name: 'Your pledges' })).toBeVisible();
  await check(page);
  await open(creator, campaign);
  await expect(button(creator, 'Mark collected').first()).toBeVisible();
  await check(creator);
});
