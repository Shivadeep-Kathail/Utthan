import {
  expect, moderate, openCreator, readLook, settle, submitLogin, test,
} from './helpers.js';

// The review queue. Its campaigns come from this file and not from the database,
// because journeys.spec.js counts what really awaits review.

const TITLES = ['Winter relief', 'School books', 'Trees by the road', 'Lamps for the lane'];
const toast = (page) => page.locator('[data-sonner-toast]');
const row = (page, title) => page.getByRole('button', { name: `Review ${title}` });
const rows = (page) => page.getByRole('list', { name: 'Campaigns' }).getByRole('button');
const review = (page, title) => page.getByRole('region', { name: `Review of ${title}` });
const title2 = (page, title) => page.getByRole('heading', { level: 2, name: title, exact: true });
const question = (page, name) => page.getByRole('dialog', { name });
const tab = (page, name) => page.getByRole('tab', { name: new RegExp(`^${name}`) });
// Below 960px the tabs are in a drawer, and what they open is a region
const opener = (page) => page.getByRole('button', { name: /^Status: / });
const drawer = (page) => page.getByRole('dialog', { name: 'Status' });
const list = (page, name) => page.getByRole('region', { name: `${name} campaigns` });
const action = (box, name) => box.getByRole('button', { name, exact: true });
const more = (box) => action(box, 'More actions');
const item = (page, name) => page.getByRole('menu').getByRole('menuitem', { name, exact: true });
/** The row with the decisions of a review. */
const decisions = (box) => box.locator('[data-slot="button"][aria-keyshortcuts], [data-slot="button"]')
  .filter({ hasText: /^(Approve|Reject|Flag|Reinstate|Restore|Delete)/ }).first().locator('..');

const REASON = 'The photo shows another place.';
const RESULTS = { approve: 'active', reinstate: 'active', reject: 'rejected', flag: 'flagged', close: 'closed' };

const toCampaign = (title, i, fields = {}) => ({
  _id: `c${i}`,
  slug: `campaign-${i}`,
  title,
  description: `The story of ${title}. `.repeat(4),
  type: 'fundraising',
  category: 'education',
  tags: [],
  status: 'pending',
  isDeleted: false,
  amountNeeded: 1000,
  amountRaised: 0,
  coverImage: 'https://example.com/cover.png',
  images: [],
  creator: { _id: 'u1', name: 'Asha', email: 'asha@example.com' },
  location: { address: 'Nagpur', description: 'Behind the station' },
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
  moderationHistory: [],
  ...fields,
});

/**
 * Answers for the review queue, that decide like the real server. The tests can
 * change `campaigns`, and make the next answer to an address fail with
 * `failures`: { '/c1': 500 }.
 */
async function serve(page, campaigns, pageSize = 25) {
  const server = { campaigns, asked: [], sent: [], failures: {}, message: 'Something broke.' };
  const isIn = (one, status) =>
    status === undefined || (status === 'deleted' ? one.isDeleted : !one.isDeleted && one.status === status);

  await page.route(/\/api\/(admin\/campaigns|campaign\/campaign-\d+\/payout)/, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fallback();
    const { pathname, searchParams } = new URL(request.url());
    const address = pathname.replace(/^\/api\/(admin\/campaigns|campaign)/, '');
    server.asked.push(`${request.method()} ${address}`);
    const answer = (data, more = {}) =>
      route.fulfill({ json: { status: 'success', ...more, data } });
    const fail = (status, message) =>
      route.fulfill({ status, json: { status: 'fail', message } });

    const failure = server.failures[address];
    if (failure) {
      delete server.failures[address];
      return fail(failure, server.message);
    }
    if (address.includes('payout')) {
      return answer({ payoutDetails: { method: 'upi', upiId: 'asha@testbank' } });
    }
    const [, name, act] = address.split('/');
    const found = server.campaigns.find(({ _id }) => _id === name);
    if (name === 'counts') {
      const count = (status) => server.campaigns.filter((one) => isIn(one, status)).length;
      return answer({
        counts: Object.fromEntries(
          ['pending', 'active', 'flagged', 'rejected', 'closed', 'deleted'].map((s) => [s, count(s)])
            .concat([['all', server.campaigns.length]]),
        ),
      });
    }
    if (searchParams.has('page')) return list(name);
    if (!found) return fail(404, 'No campaign found!');
    if (request.method() === 'GET') return answer({ campaign: found });
    if (request.method() === 'DELETE') {
      server.campaigns = server.campaigns.filter((one) => one !== found);
      return route.fulfill({ status: 204 });
    }

    const body = request.postDataJSON() ?? {};
    server.sent.push({ id: name, act, ...body });
    if (body.reviewedAt && body.reviewedAt !== found.updatedAt) {
      return fail(409, 'This campaign was changed by someone else. Reload it and try again.');
    }
    if (act === 'approve' && found.status !== 'pending') {
      return fail(409, 'Only pending campaigns can be approved.');
    }
    if (act === 'soft-delete') found.isDeleted = true;
    else if (act === 'restore') Object.assign(found, { isDeleted: false, status: 'pending' });
    else found.status = RESULTS[act];
    return answer({ campaign: found });

    function list(status) {
      const all = server.campaigns.filter((one) => isIn(one, status));
      const start = (Number(searchParams.get('page')) - 1) * pageSize;
      const campaigns = all.slice(start, start + pageSize).map((one) => ({ ...one, moderationHistory: undefined }));
      return answer({ campaigns }, { total: all.length, totalPages: Math.ceil(all.length / pageSize) });
    }
  });
  return server;
}

/** The page with these campaigns, for somebody with this role. */
async function openQueue(openAs, {
  role = 'moderator', campaigns, size, address = '/admin/campaigns', width = 1280, media = {},
} = {}) {
  const page = await openAs(role);
  await page.emulateMedia(media); // the theme is chosen when the page loads
  await page.setViewportSize({ width, height: 800 });
  const server = await serve(page, campaigns ?? TITLES.map((title, i) => toCampaign(title, i)), size);
  await page.goto(address);
  return { page, server };
}

/** Press the key of a question. There is none before the campaign is loaded. */
async function press(page, key, title) {
  await expect(action(review(page, title), 'Reject')).toBeEnabled();
  await page.keyboard.press(key);
}

/** Choose one of "More actions". */
async function choose(page, box, name) {
  await more(box).click();
  await item(page, name).click();
}

/** Answer yes to a question. */
async function confirm(page, name, button, reason) {
  const box = question(page, name);
  if (reason) await box.getByLabel('Reason').fill(reason);
  await action(box, button).click();
  await expect(box).toHaveCount(0);
}

// ── The layout ─────────────────────────────────────────────────

const TWO_LINES = 'Warm blankets and hot meals for the families who live by the old railway bridge';
const LONG = 'Donaudampfschifffahrtsgesellschaft'.repeat(3).slice(0, 100);
const FULL = toCampaign(LONG, 1, {
  type: 'community-drive',
  tags: ['winter', 'a-very-long-tag-for-one-line'],
  items: [{ name: LONG, needed: 10, received: 4, unit: 'kg' }, { name: 'Blankets', needed: 5, received: 0 }],
  participantGoal: 20,
  participantCount: 3,
  amountRaised: 250,
  status: 'flagged',
  images: ['https://example.com/1.png', 'https://example.com/2.png'],
  creator: { _id: 'u1', name: LONG, email: `${LONG}@example.com`.slice(-90), isDeleted: true },
  location: { address: LONG, description: LONG },
  moderationHistory: [
    { action: 'approve', by: { name: 'moderator' }, at: '2026-12-21T10:00:00.000Z' },
    { action: 'flag', by: { name: LONG }, at: '2026-12-22T10:00:00.000Z', reason: LONG },
    { action: 'edit', at: '2026-12-23T10:00:00.000Z', changed: ['title', 'payoutDetails'] },
  ],
});

for (const colorScheme of ['light', 'dark']) {
  test(`the queue and the review fit on every screen, ${colorScheme}`, async ({ openAs }) => {
    const { page } = await openQueue(openAs, {
      role: 'admin',
      campaigns: [FULL, toCampaign('Short one', 2, { status: 'flagged' })],
      address: '/admin/campaigns?status=flagged',
      media: { colorScheme, reducedMotion: 'reduce' },
    });
    await expect(page.locator('html')).toHaveClass(colorScheme === 'dark' ? /dark/ : /^((?!dark).)*$/);
    await expect(page.getByText('asha@testbank')).toBeVisible();
    const browser = await page.context().newCDPSession(page);

    for (const [width, size] of [
      [1440, 100], [1200, 100], [1199, 100], [960, 100], [1920, 200],
      [1280, 200], [959, 100], [768, 100], [360, 200], [360, 100], [320, 100],
    ]) {
      const where = `${width}px and ${size}%`;
      await page.setViewportSize({ width, height: 800 });
      // In the settings of the browser. The width where the layout changes grows too
      await browser.send('Page.setFontSizes', { fontSizes: { standard: (16 * size) / 100, fixed: 13 } });
      await settle(page);
      const isWide = width >= (960 * size) / 100;
      // It was open beside the queue, so it stays open in the panel
      await expect(page.getByRole('dialog'), where).toHaveCount(isWide ? 0 : 1);
      await expect(page.getByText('asha@testbank'), where).toBeAttached();
      await expect(title2(page, LONG), where).toHaveCount(1);

      const measure = () => page.evaluate(() => ({
        tooWide: [...document.querySelectorAll('main *, [role=dialog] *')]
          .filter((one) => !one.closest('.sr-only')
            && one.getBoundingClientRect().right > window.innerWidth + 0.5)
          .map((one) => one.outerHTML.slice(0, 140)),
        small: [...document.querySelectorAll('main button, main a, [role=dialog] button, [role=dialog] a')]
          .filter((one) => one.getClientRects().length > 0 && one.getBoundingClientRect().height < 43.5)
          .map((one) => one.outerHTML.slice(0, 140)),
      }));
      expect(await measure(), where).toEqual({ tooWide: [], small: [] });

      // The buttons are always there, at the start and at the end of a review. In
      // the panel so are the arrows, which are beside its title. With text of
      // twice the size, this title takes the whole screen
      const box = isWide ? review(page, LONG) : page.getByRole('dialog');
      const always = ['Reject', 'More actions', ...(isWide ? [] : ['Previous campaign', 'Next campaign'])]
        .map((name) => action(box, name));
      if (size === 100) {
        for (const button of always) await expect(button, where).toBeInViewport({ ratio: 1 });
      } else if (width === 360) {
        // They would cover half of this screen, so here they come after the review
        await expect(always[0], where).not.toBeInViewport();
      }
      if (isWide) await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      else await page.getByRole('dialog').evaluate((panel) => { panel.scrollTop = panel.scrollHeight; });
      await expect(box.getByText('Approved', { exact: true }), where).toBeInViewport();
      if (size === 100) {
        for (const button of always) {
          const isOnTop = await button.evaluate((one) => {
            const { left, top, width: w, height: h } = one.getBoundingClientRect();
            // One that can't be used lets the pointer through
            return one.parentElement.contains(document.elementFromPoint(left + w / 2, top + h / 2));
          });
          expect(isOnTop, where).toBe(true);
        }
        if (isWide) await expect(row(page, 'Short one'), where).toBeInViewport({ ratio: 1 });
      }
      await page.evaluate(() => window.scrollTo(0, 0));

      if (!isWide) {
        // The list behind it
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        expect(await measure(), `list, ${where}`).toEqual({ tooWide: [], small: [] });
        await row(page, LONG).click();
      }
    }
  });
}

test('the list is calm, and what is chosen is clear', async ({ openAs }) => {
  const year = new Date().getFullYear();
  const { page } = await openQueue(openAs, {
    campaigns: [
      toCampaign(TWO_LINES, 0, { type: 'goods-donation', createdAt: `${year}-11-14T10:00:00.000Z` }),
      toCampaign('School books', 1, { createdAt: `${year - 1}-03-02T10:00:00.000Z` }),
    ],
  });
  const look = (one) => one.evaluate((element) => {
    const { backgroundColor, borderTopWidth, color, fontWeight } = getComputedStyle(element);
    return { fill: backgroundColor, width: borderTopWidth, color, weight: fontWeight };
  });
  const name = (one) => one.locator('> span').first();
  const CLEAR = 'rgba(0, 0, 0, 0)';
  const [chosen, other] = [row(page, TWO_LINES), row(page, 'School books')];

  for (const [colorScheme, fill, muted, ring] of [
    ['light', 'rgb(236, 231, 234)', 'rgb(100, 87, 96)', 'rgb(147, 32, 79)'],
    ['dark', 'rgb(58, 48, 54)', 'rgb(189, 176, 183)', 'rgb(224, 127, 163)'],
  ]) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.reload(); // the theme is chosen when the page loads
    await page.mouse.move(0, 0);
    await expect(tab(page, 'Pending')).toHaveText('Pending 2');
    // A number has no box of its own
    const count = tab(page, 'Pending').getByText('2', { exact: true });
    expect(await look(count)).toMatchObject({ fill: CLEAR, color: muted, width: '0px', weight: '400' });
    const [text, at] = [await tab(page, 'Pending').getByText('Pending').boundingBox(), await count.boundingBox()];
    expect(at.x - text.x - text.width).toBeCloseTo(8, 1);

    // No boxes: only the chosen one has a fill and a semibold title
    await expect(chosen).toHaveCSS('background-color', fill);
    await expect(chosen).toHaveCSS('border-radius', '10px');
    await expect(name(chosen)).toHaveCSS('font-weight', '600');
    await expect(other).toHaveCSS('background-color', CLEAR);
    await expect(name(other)).toHaveCSS('font-weight', '400');
    for (const one of [chosen, other]) {
      await expect(one).toHaveCSS('border-width', '0px');
      await expect(one).toHaveCSS('box-shadow', 'none');
      await expect(one).toHaveCSS('padding', '12px 16px');
      await expect(name(one)).toHaveCSS('text-decoration-line', 'none');
    }
    // On hover there is a line under the title, and still no fill
    await settle(page);
    const before = await look(other);
    await other.hover();
    await expect(name(other)).toHaveCSS('text-decoration-line', 'underline');
    await settle(page);
    expect(await look(other)).toEqual(before);

    // By keyboard, the outline is around all of them, and nothing cuts it off
    await tab(page, 'Pending').focus();
    for (const place of [tab(page, 'Pending'), chosen, other]) {
      await place.focus();
      await page.keyboard.press('Shift');
      await expect(place).toHaveCSS('outline', `${ring} solid 2px`);
      await expect(place).toHaveCSS('outline-offset', '2px');
    }
    const room = await other.evaluate((one) => {
      const [box, around] = [one, one.closest('ul')].map((each) => each.getBoundingClientRect());
      return [box.left - around.left, around.right - box.right, around.bottom - box.bottom];
    });
    expect(Math.min(...room)).toBeGreaterThanOrEqual(4);
  }

  // The title is on one line, and only cut off for the eyes. Below it the type
  // and the date, with the year when it isn't this one
  for (const width of [1440, 960, 768, 360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await settle(page);
    await expect(chosen).toHaveText(`Review ${TWO_LINES}Goods Donation · 14 Nov`);
    await expect(other).toHaveText(`Review School booksFundraising · 2 Mar ${year - 1}`);
    await expect(chosen).toHaveAccessibleName(new RegExp(`^Review ${TWO_LINES}`));
    expect((await name(chosen).boundingBox()).height, `${width}px`).toBeLessThan(30);
    await expect(name(chosen)).toHaveCSS('text-overflow', 'ellipsis');
    const isCut = await name(chosen).evaluate((one) => one.scrollWidth > one.clientWidth);
    expect(isCut, `${width}px`).toBe(width !== 768);
    if (width < 960) await expect(name(chosen)).toHaveCSS('font-weight', '400'); // none is open
  }
});

/** Where the first line of a text stands. Texts of any size are level with it. */
const readBaseline = (text) => text.evaluate((element) => {
  const mark = document.createElement('span');
  mark.style.cssText = 'display: inline-block; width: 0; height: 0';
  element.prepend(mark);
  const { bottom } = mark.getBoundingClientRect();
  mark.remove();
  return bottom;
});

for (const count of [1, 11]) {
  test(`the space around the list and the campaign, with ${count} in the list`, async ({ openAs }) => {
    const campaigns = Array.from({ length: count }, (_, i) => toCampaign(i ? `Campaign ${i}` : TWO_LINES, i));
    const { page } = await openQueue(openAs, { campaigns });
    const boxOf = async (one) => {
      const { x, y, width, height } = await one.boundingBox();
      return { left: x, right: x + width, top: y, bottom: y + height };
    };
    const heading = page.getByRole('heading', { level: 1 });

    // More space from 1200px on, and the review as wide as there is room for
    for (const [width, space, reviewWidth] of [[1440, 96, 672], [1200, 96, 672], [1199, 64, 672], [960, 64, 472]]) {
      const where = `${width}px`;
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/admin/campaigns');
      const box = review(page, TWO_LINES);
      await expect(action(box, 'Approve')).toBeEnabled();
      await settle(page);
      const [title, tabs, first, right] = await Promise.all(
        [heading, page.getByRole('tablist', { name: 'Status' }), row(page, TWO_LINES), box].map(boxOf),
      );
      expect(tabs.top - title.bottom, where).toBeCloseTo(28, 0);
      expect(first.top - tabs.bottom, where).toBeCloseTo(40, 0);
      expect(first.left, where).toBe(tabs.left);
      expect(first.right - first.left, where).toBeCloseTo(352, 0);
      expect(right.left - first.right, where).toBeCloseTo(space, 0);
      expect(right.right - right.left, where).toBeCloseTo(reviewWidth, 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBe(width);
      if (count > 1) {
        const second = await boxOf(rows(page).nth(1));
        expect(second.top - first.bottom, where).toBeCloseTo(4, 0);
      }

      // Both titles begin on the same line, and so do the arrows at the right
      const listed = row(page, TWO_LINES).locator('> span').first();
      const difference = await readBaseline(listed) - await readBaseline(title2(page, TWO_LINES));
      expect(Math.abs(difference), where).toBeLessThanOrEqual(1);
      const [previous, position, next] = await Promise.all([
        action(box, 'Previous campaign'), box.getByText(`1 of ${count}`, { exact: true }), action(box, 'Next campaign'),
      ].map(boxOf));
      expect(previous.right, where).toBeLessThanOrEqual(position.left);
      expect(position.right, where).toBeLessThanOrEqual(next.left);
      expect(next.right, where).toBeCloseTo(right.right, 0);
      expect((next.top + next.bottom) / 2 - (first.top + 24), where).toBeCloseTo(0, -1);

      // The buttons, the line under them, and what comes after it
      const [above, approve, dots, story] = await Promise.all([
        box.getByText('Fundraising, Education'), action(box, 'Approve'), more(box),
        box.getByRole('heading', { name: 'Story' }),
      ].map(boxOf));
      const buttons = await boxOf(decisions(box));
      expect(approve.top - above.bottom, where).toBeCloseTo(20, 0);
      expect(dots.top, `one line, ${where}`).toBe(approve.top);
      expect(buttons.bottom - 1 - approve.bottom, where).toBeCloseTo(20, 0);
      expect(story.top - buttons.bottom, where).toBeCloseTo(20, 0);
    }

    // Below that the list has no boxes either
    for (const width of [768, 360]) {
      const where = `${width}px`;
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/admin/campaigns');
      const first = row(page, TWO_LINES);
      await expect(first).toBeVisible();
      await expect(first).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(first).toHaveCSS('border-width', '0px');
      await settle(page);
      const [title, button, top] = await Promise.all([heading, opener(page), first].map(boxOf));
      expect(button.top - title.bottom, where).toBeCloseTo(20, 0);
      expect(top.top - button.bottom, where).toBeCloseTo(20, 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBe(width);
    }
  });
}

// ── What can be done ───────────────────────────────────────────

const STATUSES = ['pending', 'active', 'flagged', 'rejected', 'closed', 'deleted'];
/** One campaign of every status, for the whole site. */
const EVERY_STATUS = () => STATUSES.map((status, i) =>
  toCampaign(`One ${status}`, i, status === 'deleted' ? { status: 'active', isDeleted: true } : { status }));

for (const [role, ofDeleted] of [['moderator', []], ['admin', ['Delete permanently']]]) {
  test(`the buttons and "More actions" of every status, as ${role}`, async ({ openAs }) => {
    const { page, server } = await openQueue(openAs, { role, campaigns: EVERY_STATUS() });
    for (const width of [1280, 768, 360]) {
      await page.setViewportSize({ width, height: 800 });
      for (const [status, buttons, others] of [
        ['pending', ['ApproveA', 'RejectR'], ['Delete']],
        ['active', ['Flag'], ['Close campaign', 'Delete']],
        ['flagged', ['Reinstate', 'RejectR'], ['Delete']],
        // One action alone needs no menu
        ['rejected', ['Delete'], []],
        ['closed', ['Delete'], []],
        ['deleted', ['Restore'], ofDeleted],
      ]) {
        const where = `${status}, ${width}px`;
        await page.goto(`/admin/campaigns?status=${status}`);
        if (width < 960) await row(page, `One ${status}`).click();
        const box = width < 960 ? page.getByRole('dialog') : review(page, `One ${status}`);
        const all = decisions(box).getByRole('button');
        await expect(all, where).toHaveText([...buttons, ...(others.length ? [''] : [])]);
        await expect(all.first(), where).toBeEnabled();
        await expect(more(box), where).toHaveCount(others.length ? 1 : 0);
        // No tag, because the tab says it
        await expect(box.locator('[data-slot=status-tag]'), where).toHaveCount(0);
        await expect(page.locator('main [data-slot=status-tag]'), where).toHaveCount(0);
        if (others.length === 0) continue;

        // By keyboard
        await all.nth(buttons.length - 1).focus();
        await page.keyboard.press('Tab');
        await expect(more(box), where).toBeFocused();
        await expect(more(box), where).toHaveCSS('outline-style', 'solid');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('menuitem'), where).toHaveText(others);
        await expect(item(page, others[0]), where).toBeFocused();
        // It stays beside the list, and in the panel
        await settle(page);
        const [menuAt, boxAt] = [await page.getByRole('menu').boundingBox(), await box.boundingBox()];
        expect(menuAt.x, where).toBeGreaterThanOrEqual(boxAt.x);
        expect(menuAt.x + menuAt.width, where).toBeLessThanOrEqual(boxAt.x + boxAt.width);
        await page.keyboard.press('j'); // the keys of the queue rest
        await page.keyboard.press('End');
        await expect(item(page, others.at(-1)), where).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('menu'), where).toHaveCount(0);
        const asked = page.getByRole('dialog', { name: /^Delete this campaign/ });
        await expect(asked, where).toBeVisible();
        await expect(asked, where).toContainText(`One ${status}`);
        // Not doing it leads back to the menu
        await page.keyboard.press('Escape');
        await expect(asked, where).toHaveCount(0);
        await expect(more(box), where).toBeFocused();
      }
    }
    expect(server.sent).toEqual([]);
  });
}

test('closing a campaign from the menu, and an empty tab', async ({ openAs }) => {
  const { page, server } = await openQueue(openAs, {
    campaigns: [toCampaign('Running', 0, { status: 'active' }), toCampaign('Refused', 1, { status: 'rejected' })],
    address: '/admin/campaigns?status=active',
  });
  await expect(action(review(page, 'Running'), 'Flag')).toBeEnabled();
  await choose(page, review(page, 'Running'), 'Close campaign');
  await confirm(page, 'Close this campaign?', 'Close campaign');
  await expect(toast(page)).toContainText('Campaign closed.');
  expect(server.sent).toEqual([{ id: 'c0', act: 'close' }]);

  // An empty tab, also when the page starts there, doesn't take the focus
  await page.goto('/admin/campaigns?status=flagged');
  await expect(page.getByText('No flagged campaigns')).toBeVisible();
  await settle(page);
  await expect(page.getByRole('tabpanel')).not.toBeFocused();

  // Alone, "Delete" begins where the others do, and looks like a button
  await page.goto('/admin/campaigns?status=rejected');
  const alone = action(review(page, 'Refused'), 'Delete');
  expect((await alone.boundingBox()).x).toBe((await title2(page, 'Refused').boundingBox()).x);
  await expect(alone).toHaveCSS('border-top-color', 'rgb(130, 117, 125)');
});

test('the menu looks like the one on Manage users', async ({ openAs }) => {
  const { page } = await openQueue(openAs, { role: 'admin' });
  const look = (one, more = []) => one.evaluate((element, names) => {
    const style = getComputedStyle(element);
    return names.map((name) => style[name]);
  }, ['backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderRadius', 'boxShadow', 'color', 'padding', ...more]);
  const readMenu = async (button) => {
    await button.click();
    await page.getByRole('menuitem').first().hover();
    await settle(page);
    const menu = page.getByRole('menu');
    // Their heights differ with the number of items
    const parts = {
      box: await look(menu),
      item: await look(menu.getByRole('menuitem').first(), ['fontSize', 'height', 'gap']),
      icon: await look(menu.locator('svg').first(), ['height', 'width']),
      dots: await look(button.locator('svg'), ['height', 'width']),
    };
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await settle(page);
    return { ...parts, button: await look(button, ['height', 'width']) };
  };
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/admin/users');
    const expected = await readMenu(page.getByRole('button', { name: /^Actions for / }).first());
    await page.goto('/admin/campaigns');
    await expect(more(review(page, TITLES[0]))).toBeEnabled();
    expect(await readMenu(more(review(page, TITLES[0]))), colorScheme).toEqual(expected);
  }
});

test('the status is only on the tab with all of them', async ({ openAs }) => {
  const { page } = await openQueue(openAs, { campaigns: EVERY_STATUS(), address: '/admin/campaigns?status=all' });
  const LABELS = ['Pending', 'Active', 'Flagged', 'Rejected', 'Closed', 'ActiveDeleted'];
  for (const [i, status] of STATUSES.entries()) {
    const title = `One ${status}`;
    await expect(row(page, title)).toContainText(LABELS[i]);
    await row(page, title).click();
    const tags = review(page, title).locator('[data-slot=status-tag]');
    expect((await tags.allTextContents()).join('')).toBe(LABELS[i]);
  }
});

test('the reasons and warnings are still there', async ({ openAs }) => {
  const history = (act) => ({
    status: act === 'flag' ? 'flagged' : 'rejected',
    moderationHistory: [{ action: act, by: { name: 'moderator' }, at: '2026-12-21T10:00:00.000Z', reason: REASON }],
  });
  const gone = { creator: { _id: 'u1', name: 'Asha', email: 'asha@example.com', isDeleted: true } };
  const { page, server } = await openQueue(openAs, {
    campaigns: [toCampaign('Flagged one', 0, { ...history('flag'), ...gone }), toCampaign('Rejected one', 1, history('reject'))],
  });
  for (const [status, title] of [['flagged', 'Flagged one'], ['rejected', 'Rejected one']]) {
    await page.goto(`/admin/campaigns?status=${status}`);
    const entry = review(page, title).getByRole('listitem').filter({ hasText: REASON });
    await expect(entry).toBeVisible();
    await expect(entry).toContainText(new RegExp(`^${title.split(' ')[0]} by moderator`));
  }
  await page.goto('/admin/campaigns?status=flagged');
  const box = review(page, 'Flagged one');
  await expect(box.getByText("The creator's account is deactivated")).toBeVisible();
  // Reinstate isn't possible then
  await expect(decisions(box).getByRole('button')).toHaveText(['RejectR', '']);

  // Without a tag, a warning says that the tab isn't right any more
  await page.route('**/api/admin/campaigns/c1', (route) =>
    route.fulfill({ json: { status: 'success', data: { campaign: { ...server.campaigns[1], isDeleted: true } } } }));
  await page.goto('/admin/campaigns?status=rejected');
  await expect(page.getByRole('alert').filter({ hasText: 'This campaign has changed since the list was loaded' }))
    .toContainText('It is now deleted. Look at it again before you decide.');
  await expect(decisions(review(page, 'Rejected one')).getByRole('button')).toHaveText(['Restore']);
});

test('a review has everything there is to check', async ({ openAs }) => {
  const { page, server } = await openQueue(openAs, {
    role: 'admin', campaigns: [FULL], address: '/admin/campaigns?status=flagged',
  });
  const box = review(page, LONG);
  const part = (name) => box.getByRole('region').or(box.locator('section'))
    .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });

  await expect(box.getByText(/^Community Drive, Education · by /)).toHaveText(
    `Community Drive, Education · by ${LONG} · Open its pagein a new tab`);
  await expect(part('Story')).toContainText('The story of');
  await expect(part('Story').getByRole('listitem')).toHaveText(['#winter', '#a-very-long-tag-for-one-line']);
  await expect(part('Needs').getByRole('listitem')).toHaveText([
    '₹250 of ₹1,000 raised', `4 of 10 kg of ${LONG} received`, '0 of 5 Blankets received', '3 of 20 joined',
  ]);
  // Older than event dates
  await expect(part('When')).toHaveText('WhenDate to be announced');
  await expect(part('Place')).toContainText(LONG);
  await expect(part('Creator')).toContainText('Account deactivated');
  await expect(part('Payout details')).toContainText('UPI IDasha@testbank');
  await expect(part('Dates')).toContainText('Created 20 Dec 2026, 3:30 pm');
  // The newest first
  await expect(part('History').getByRole('listitem')).toHaveText([
    /^Edited by a deleted user.*Changed: title, payout details$/,
    /^Flagged by .*Donau/,
    /^Approved by moderator · 21 Dec 2026, 3:30 pm$/,
  ]);
  await expect(box.getByRole('link', { name: 'Open its page' })).toHaveAttribute('href', '/campaigns/campaign-1');

  // Every name is above what it is about, without lines between them
  const sections = await box.locator('section').evaluateAll((all) => all.map((one) => {
    const [name, content] = [...one.children].map((child) => child.getBoundingClientRect());
    const { top, bottom } = one.getBoundingClientRect();
    return {
      top, bottom, isAbove: name.bottom <= content.top && name.left === content.left,
      lines: getComputedStyle(one).borderWidth,
    };
  }));
  expect(sections).toHaveLength(9);
  for (const [i, { top, isAbove, lines }] of sections.entries()) {
    expect(isAbove).toBe(true);
    expect(lines).toBe('0px');
    if (i > 0) expect(top - sections[i - 1].bottom).toBeCloseTo(36, 0);
  }

  // The cover is the first photo. The keys of the queue rest while one is open
  await part('Photos').getByRole('button').first().click();
  await expect(question(page, 'Photos')).toContainText('Photo 1 of 3');
  await expect(question(page, 'Photos').locator(':focus')).toHaveCount(1); // one frame later
  await page.keyboard.press('ArrowRight');
  await expect(question(page, 'Photos')).toContainText('Photo 2 of 3');
  await page.keyboard.press('r');
  await expect(question(page, 'Reject this campaign?')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The payout details fail by themselves, and can be loaded again
  server.failures['/campaign-1/payout-details'] = 500;
  await page.reload();
  const missing = part('Payout details').getByRole('alert');
  await expect(missing).toContainText("The payout details couldn't be loaded");
  await expect(part('Story')).toContainText('The story of');
  await missing.getByRole('button', { name: 'Try again' }).click();
  await expect(part('Payout details')).toContainText('asha@testbank');
});

test('a moderator never asks for payout details', async ({ openAs }) => {
  const { page, server } = await openQueue(openAs);
  await expect(review(page, TITLES[0]).getByText('₹0 of ₹1,000 raised')).toBeVisible();
  await expect(page.getByText('Payout')).toHaveCount(0);
  expect(server.asked.filter((one) => one.includes('payout'))).toEqual([]);
});

// ── Going through the queue ────────────────────────────────────

test('J and K go through the queue, and A and R ask', async ({ openAs }) => {
  const { page, server } = await openQueue(openAs);
  const [first, second, third, fourth] = TITLES;
  // The first one opens by itself, and leaves the focus alone
  await expect(review(page, first)).toBeVisible();
  await expect(row(page, first)).toHaveAttribute('aria-current', 'true');
  await expect(title2(page, first)).not.toBeFocused();
  await expect(action(review(page, first), 'Previous campaign')).toBeDisabled();

  await page.keyboard.press('j');
  await expect(title2(page, second)).toBeFocused();
  await expect(page.locator('[aria-current=true]')).toContainText(second);
  await expect(review(page, second)).toContainText('2 of 4');
  await page.keyboard.press('K'); // with Caps Lock
  await expect(title2(page, first)).toBeFocused();
  await page.keyboard.press('k'); // there is none before it
  await expect(title2(page, first)).toBeFocused();

  // Together with Ctrl they belong to the browser
  await page.keyboard.press('Control+j');
  await expect(title2(page, first)).toBeVisible();

  // Somebody who only passes a campaign doesn't load it
  await expect(review(page, first).getByRole('heading', { name: 'Story' })).toBeVisible();
  server.asked.length = 0;
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('j');
  await expect(title2(page, fourth)).toBeFocused();
  await expect(review(page, fourth).getByRole('heading', { name: 'Story' })).toBeVisible();
  expect(server.asked).toEqual(['GET /c3']);
  await expect(action(review(page, fourth), 'Next campaign')).toBeDisabled();

  // The questions, and nothing happens while somebody types
  await page.keyboard.press('a');
  await expect(question(page, 'Approve this campaign?')).toBeVisible();
  await page.keyboard.press('k');
  await page.keyboard.press('r');
  await expect(question(page, 'Approve this campaign?')).toContainText(fourth);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.keyboard.press('r');
  const reason = question(page, 'Reject this campaign?').getByLabel('Reason');
  await expect(reason).toBeFocused();
  await expect(reason).toHaveValue('');
  await reason.pressSequentially('a rejected jackal k');
  await expect(reason).toHaveValue('a rejected jackal k');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Nor in the menu of the account
  await page.getByRole('button', { name: /^Account of/ }).click();
  await expect(page.getByRole('dialog', { name: 'Account' })).toBeVisible();
  await page.keyboard.press('k');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(title2(page, fourth)).toBeVisible();

  // The mouse and the buttons do the same
  await action(review(page, fourth), 'Previous campaign').click();
  await expect(title2(page, third)).toBeFocused();
  await row(page, first).click();
  await expect(title2(page, first)).toBeFocused();
  expect(server.sent).toEqual([]);
});

test('the keys are at their buttons', async ({ openAs }) => {
  const { page } = await openQueue(openAs);
  const box = review(page, TITLES[0]);
  await expect(box.locator('kbd:visible')).toHaveText(['A', 'R']);
  for (const [name, key] of [['Approve', 'A'], ['Reject', 'R'], ['Previous campaign', 'K'], ['Next campaign', 'J']]) {
    await expect(action(box, name)).toHaveAttribute('aria-keyshortcuts', key);
  }

  // Those of the arrows are in their tooltips, for the mouse and the keyboard
  const tooltip = page.locator('[data-slot=tooltip][data-open]'); // others may still fade out
  const next = action(box, 'Next campaign');
  await expect(tooltip).toHaveCount(0);
  await next.hover();
  await expect(tooltip).toHaveText('Next campaignJ');
  await expect(tooltip.locator('kbd')).toHaveText('J');
  await page.mouse.move(0, 0);
  await expect(tooltip).toHaveCount(0);
  await action(box, 'Previous campaign').focus();
  await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await expect(tooltip).toHaveText('Next campaignJ');
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  // The keys work while one is open
  await page.keyboard.press('Shift+Tab');
  await expect(tooltip).toHaveText('Previous campaignK');
  await page.keyboard.press('j');
  await expect(title2(page, TITLES[1])).toBeFocused();
  await expect(tooltip).toHaveCount(0);

  // 44px, without a border, and at the same place with a longer number
  for (const name of ['Previous campaign', 'Next campaign']) {
    const { width, height } = await action(review(page, TITLES[1]), name).boundingBox();
    expect([width, height]).toEqual([44, 44]);
    await expect(action(review(page, TITLES[1]), name)).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  }
});

test('the arrows stay where they are from one campaign to the next', async ({ openAs }) => {
  const campaigns = Array.from({ length: 11 }, (_, i) => toCampaign(i % 2 ? `Campaign ${i}` : `${TWO_LINES} ${i}`, i));
  const { page } = await openQueue(openAs, { campaigns });
  const places = new Set(); // from the corner of the review, because the page may scroll
  for (const [i, { title }] of campaigns.entries()) {
    const box = review(page, title);
    await expect(box).toContainText(`${i + 1} of 11`);
    await settle(page);
    const [corner, previous, next] = await Promise.all(
      [box, action(box, 'Previous campaign'), action(box, 'Next campaign')].map((one) => one.boundingBox()),
    );
    places.add([previous, next].map(({ x, y }) => `${x - corner.x}, ${y - corner.y}`).join('; '));
    if (i < 10) await action(box, 'Next campaign').click();
  }
  expect([...places]).toHaveLength(1);
});

test('a decision opens the next campaign, up to the last one', async ({ openAs }) => {
  const { page, server } = await openQueue(openAs);
  const [first, second, third, fourth] = TITLES;
  // From the middle, further down in a review
  await row(page, second).click();
  await expect(title2(page, second)).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 400));

  await press(page, 'a', second);
  await confirm(page, 'Approve this campaign?', 'Approve');
  await expect(toast(page)).toContainText('Campaign approved.');
  await expect(title2(page, third)).toBeFocused();
  await expect(title2(page, third)).toBeInViewport({ ratio: 1 });
  await expect(rows(page)).toHaveCount(3);
  await expect(row(page, second)).toHaveCount(0);
  await expect(tab(page, 'Pending')).toContainText('3');
  await expect(tab(page, 'Active')).toContainText('1');
  // Of the version that was on the screen
  expect(server.sent).toEqual([{ id: 'c1', act: 'approve', reviewedAt: '2026-12-20T10:00:00.000Z' }]);

  await press(page, 'r', third);
  await expect(action(question(page, 'Reject this campaign?'), 'Reject')).toBeDisabled();
  await confirm(page, 'Reject this campaign?', 'Reject', REASON);
  await expect(title2(page, fourth)).toBeFocused();
  expect(server.sent[1]).toEqual({ id: 'c2', act: 'reject', reason: REASON });

  // After the last one of the list comes the one before it
  await choose(page, review(page, fourth), 'Delete');
  await confirm(page, 'Delete this campaign?', 'Delete');
  await expect(title2(page, first)).toBeFocused();

  await press(page, 'a', first);
  await confirm(page, 'Approve this campaign?', 'Approve');
  await expect(page.getByText('Nothing waiting for review')).toBeVisible();
  await expect(page.getByRole('tabpanel')).toBeFocused();
  await expect(page.getByRole('region', { name: /^Review of/ })).toHaveCount(0);
  await expect(tab(page, 'Pending')).toContainText('0');
});

test('in a panel, decisions go on until it closes', async ({ openAs }) => {
  const { page } = await openQueue(openAs, { width: 360, campaigns: TITLES.slice(0, 3).map((t, i) => toCampaign(t, i)) });
  const [first, second, third] = TITLES;
  // Nothing opens by itself here
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[aria-current=true]')).toHaveCount(0);

  await row(page, second).focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog');
  await expect(panel).toHaveAccessibleName(second);
  // It begins at its start, and not at the arrows with their tooltips
  await expect(panel).toBeFocused();
  await settle(page);
  await expect(page.locator('[data-slot=tooltip]')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(action(panel, 'Previous campaign')).toBeFocused();
  await expect(panel).toContainText('2 of 3');
  await panel.evaluate((box) => { box.scrollTop = 300; });
  await action(panel, 'Approve').click();
  await confirm(page, 'Approve this campaign?', 'Approve');
  await expect(panel).toHaveAccessibleName(third);
  await expect(panel).toBeFocused();
  expect(await panel.evaluate((box) => box.scrollTop)).toBe(0);

  // The keys work here too, for a tablet with a keyboard
  await page.keyboard.press('k');
  await expect(panel).toHaveAccessibleName(first);
  // Closing it goes back to the campaign that was open last
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(row(page, first)).toBeFocused();

  await row(page, first).click();
  for (const title of [first, third]) {
    await expect(panel).toHaveAccessibleName(title);
    await expect(action(panel, 'Reject')).toBeEnabled();
    await page.keyboard.press('r');
    await confirm(page, 'Reject this campaign?', 'Reject', REASON);
  }
  await expect(panel).toHaveCount(0);
  await expect(page.getByText('Nothing waiting for review')).toBeVisible();
  await expect(list(page, 'Pending')).toBeFocused();
});

test('on the tab with all of them, a campaign stays after a decision', async ({ openAs }) => {
  const { page } = await openQueue(openAs, { role: 'admin', address: '/admin/campaigns?status=all' });
  const [first, second] = TITLES;
  await action(review(page, first), 'Approve').click();
  await confirm(page, 'Approve this campaign?', 'Approve');
  await expect(title2(page, first)).toBeFocused();
  await expect(row(page, first)).toContainText('Active');
  await expect(action(review(page, first), 'Flag')).toBeEnabled();
  await expect(action(review(page, first), 'Approve')).toHaveCount(0);

  await choose(page, review(page, first), 'Delete');
  await confirm(page, 'Delete this campaign?', 'Delete');
  await expect(row(page, first)).toContainText('Deleted');
  await expect(review(page, first).getByRole('link', { name: 'Open its page' })).toHaveCount(0);

  // Only what is erased goes from here
  await choose(page, review(page, first), 'Delete permanently');
  const box = question(page, 'Delete this campaign permanently?');
  await expect(action(box, 'Delete permanently')).toBeDisabled();
  await box.getByLabel('Type DELETE to confirm').fill('DELETE');
  await confirm(page, 'Delete this campaign permanently?', 'Delete permanently');
  await expect(title2(page, second)).toBeFocused();
  await expect(row(page, first)).toHaveCount(0);
});

// ── The address and the pages ──────────────────────────────────

test('the tab is in the address', async ({ openAs }) => {
  const campaigns = [toCampaign('Waiting', 0), toCampaign('Closed one', 1, { status: 'closed' })];
  const { page } = await openQueue(openAs, { campaigns, width: 360, address: '/admin/campaigns?status=closed' });
  // On a phone the tabs are in a drawer, and its button says which one is open
  await expect(opener(page)).toHaveText('Status: Closed 1');
  await expect(rows(page)).toContainText(['Closed one']);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(tab(page, 'Closed')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Rejected').click();
  await expect(page).toHaveURL('/admin/campaigns?status=rejected');
  await expect(page.getByText('No rejected campaigns')).toBeVisible();
  await page.reload();
  await expect(tab(page, 'Rejected')).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Pending').click();
  await expect(page).toHaveURL('/admin/campaigns');
  await expect(review(page, 'Waiting')).toBeVisible();
  await expect(tab(page, 'Pending')).toBeFocused();

  await page.goto('/admin/campaigns?status=nonsense&page=7');
  await expect(tab(page, 'Pending')).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL('/admin/campaigns?status=nonsense');
  await expect(review(page, 'Waiting')).toBeVisible();

  // Logging in goes back to it
  const visitor = await openAs();
  await visitor.goto('/admin/campaigns?status=flagged');
  await submitLogin(visitor, 'moderator@example.com');
  await expect(visitor).toHaveURL('/admin/campaigns?status=flagged');
});

test('the statuses look like the types on the campaign list', async ({ openAs }) => {
  const { page } = await openQueue(openAs, { campaigns: [toCampaign('Running', 0, { status: 'active' })] });
  const type = page.getByRole('main').getByRole('group', { name: 'Type' });
  const statuses = page.getByRole('tablist', { name: 'Status' });
  for (const [colorScheme, border, fill] of [
    ['light', 'rgb(130, 117, 125)', 'rgb(236, 231, 234)'],
    ['dark', 'rgb(149, 135, 143)', 'rgb(58, 48, 54)'],
  ]) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const width of [960, 1440]) {
      const where = `${width}px, ${colorScheme}`;
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/campaigns');
      await expect(type.getByRole('button', { pressed: true })).toHaveText('All');
      const expected = await readLook(type);
      await page.goto('/admin/campaigns?status=active');
      await expect(tab(page, 'Active')).toHaveAttribute('aria-selected', 'true');
      await expect.poll(() => readLook(statuses), where).toEqual(expected);
      expect(expected.line.slice(1, 3), where).toEqual([border, '10px']);
      await expect(tab(page, 'Active')).toHaveCSS('background-color', fill);
      await expect(statuses.locator('svg')).toHaveCount(0);
      // The same line at the left as the title and the list
      const lefts = await Promise.all(
        [statuses, page.getByRole('heading', { level: 1 }), row(page, 'Running')]
          .map(async (one) => (await one.boundingBox()).x),
      );
      expect(new Set(lefts.map(Math.round)).size, where).toBe(1);
    }
  }
});

test('the statuses by keyboard, beside each other', async ({ openAs }) => {
  const campaigns = [toCampaign('Waiting', 0), toCampaign('Gone', 1, { isDeleted: true })];
  const { page } = await openQueue(openAs, { role: 'admin', campaigns, width: 960 });
  await expect(review(page, 'Waiting')).toBeVisible();
  // One stop between the links above and the list
  await page.getByRole('link', { name: 'Users' }).focus();
  await page.keyboard.press('Tab');
  await expect(tab(page, 'Pending')).toBeFocused();
  // Around the end too. The outline is above the others, also at the rounded ends
  for (const [key, name] of [[null, 'Pending'], ['ArrowLeft', 'All'], ['ArrowLeft', 'Deleted'], ['Home', 'Pending'], ['End', 'All'], ['ArrowLeft', 'Deleted']]) {
    if (key) await page.keyboard.press(key);
    await expect(tab(page, name)).toBeFocused();
    await expect(tab(page, name)).toHaveCSS('outline', 'rgb(147, 32, 79) solid 2px');
    await expect(tab(page, name)).toHaveCSS('z-index', '10');
  }
  // It opens with Enter, and not on the way
  await expect(page).toHaveURL('/admin/campaigns');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/admin/campaigns?status=deleted');
  await expect(review(page, 'Gone')).toBeVisible();
  await expect(tab(page, 'Deleted')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tabpanel').or(row(page, 'Gone')).and(page.locator(':focus'))).toHaveCount(1);
});

for (const [colorScheme, border, fill] of [
  ['light', 'rgb(35, 26, 32)', 'rgb(236, 231, 234)'], ['dark', 'rgb(243, 237, 240)', 'rgb(58, 48, 54)'],
]) {
  test(`the statuses in a drawer, by keyboard, ${colorScheme}`, async ({ openAs }) => {
    const campaigns = [
      ...Array.from({ length: 120 }, (_, i) => toCampaign(`Waiting ${i + 1}`, i)),
      toCampaign('Flagged one', 200, { status: 'flagged' }),
    ];
    const { page } = await openQueue(openAs, {
      campaigns, width: 320, media: { colorScheme, reducedMotion: 'reduce' },
    });
    const inside = (name) => drawer(page).getByRole('group', { name: 'Status' }).getByRole('button', { name });
    const isTooWide = () => page.evaluate(() =>
      [...document.querySelectorAll('main *, [role=dialog] *')].some((one) =>
        !one.closest('.sr-only') && one.getBoundingClientRect().right > window.innerWidth + 0.5));

    const browser = await page.context().newCDPSession(page);
    for (const [width, size] of [[360, 200], [360, 125], [320, 100], [360, 100], [768, 100], [959, 100]]) {
      const where = `${width}px and ${size}%`;
      await page.setViewportSize({ width, height: 800 });
      await browser.send('Page.setFontSizes', { fontSizes: { standard: (16 * size) / 100, fixed: 13 } });
      await page.goto('/admin/campaigns');
      await expect(page.getByRole('tab')).toHaveCount(0);
      await expect(opener(page)).toHaveText('Status: Pending 120');
      await expect(rows(page).first()).toBeVisible();
      expect(await isTooWide(), where).toBe(false);
      const [button, title] = [await opener(page).boundingBox(), await page.getByRole('heading', { level: 1 }).boundingBox()];
      expect(button.x, where).toBe(title.x);
      if (size === 100) {
        expect(await page.evaluate(() => document.documentElement.scrollWidth), where).toBe(width);
      }

      await opener(page).focus();
      await page.keyboard.press('Enter');
      await expect(drawer(page).getByRole('group', { name: 'Status' }).getByRole('button')).toHaveText(
        ['Pending 120', 'Active 0', 'Flagged 1', 'Rejected 0', 'Closed 0', 'Deleted 0', 'All 121']);
      await settle(page);
      expect(await isTooWide(), where).toBe(false);
      for (const one of await drawer(page).getByRole('button').all()) {
        expect((await one.boundingBox()).height, where).toBeGreaterThanOrEqual(43.9);
        const name = await one.textContent();
        expect(await one.evaluate((element) => element.scrollWidth - element.clientWidth), `${name}, ${where}`).toBeLessThanOrEqual(0);
      }
      await expect(inside('Pending 120')).toHaveAttribute('aria-pressed', 'true');
      await expect(inside('Pending 120')).toHaveCSS('background-color', fill);
      await expect(inside('Pending 120')).toHaveCSS('border-top-color', border);

      // The one that is open stays when it is pressed again
      await inside('Pending 120').focus();
      await page.keyboard.press('Enter');
      await expect(inside('Pending 120')).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await expect(inside('Flagged 1')).toBeFocused();
      await expect(inside('Flagged 1')).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL('/admin/campaigns?status=flagged');
      const show = drawer(page).getByRole('button', { name: 'Show 1 campaign', exact: true });
      await show.focus();
      await page.keyboard.press('Enter');
      await expect(drawer(page)).toHaveCount(0);
      await expect(opener(page)).toBeFocused();
      await expect(opener(page)).toHaveText('Status: Flagged 1');
      await expect(list(page, 'Flagged').getByRole('button')).toHaveText([/Flagged one/]);
    }
  });
}

test('next and previous go on to other pages', async ({ openAs }) => {
  const { page, server } = await openQueue(openAs, { size: 2 });
  const [first, second, third, fourth] = TITLES;
  await expect(page.getByText('Page 1 of 2 · 4 campaigns')).toBeVisible();
  await page.keyboard.press('j');
  await expect(title2(page, second)).toBeFocused();
  await page.keyboard.press('j');
  await expect(title2(page, third)).toBeFocused();
  await expect(page).toHaveURL('/admin/campaigns?page=2');
  await expect(rows(page)).toHaveCount(2);
  await page.keyboard.press('k');
  await expect(title2(page, second)).toBeFocused();
  await expect(page).toHaveURL('/admin/campaigns');

  // What was on the next page moves up
  await press(page, 'a', second);
  await confirm(page, 'Approve this campaign?', 'Approve');
  await expect(rows(page)).toContainText([first, third]);
  await expect(title2(page, first)).toBeFocused();

  // The last one of the last page
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(review(page, fourth)).toBeVisible();
  await choose(page, review(page, fourth), 'Delete');
  await confirm(page, 'Delete this campaign?', 'Delete');
  await expect(page).toHaveURL('/admin/campaigns');
  await expect(rows(page)).toHaveCount(2);
  await expect(review(page, first)).toBeVisible();
  // One page is left, so there is nothing to turn. How many there are is on the tab
  await expect(page.getByText(/^Page \d/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
  await expect(tab(page, 'Pending')).toHaveText('Pending 2');
  expect(server.sent).toHaveLength(2);
});

test('the old campaigns stay, dimmed, until another tab is there', async ({ openAs }) => {
  const { page } = await openQueue(openAs, {
    campaigns: [toCampaign('Waiting', 0), toCampaign('Running', 1, { status: 'active' })],
  });
  await expect(review(page, 'Waiting')).toBeVisible();
  let release;
  const mayGo = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/admin/campaigns/active?**', async (route) => { await mayGo; await route.fallback(); });
  await tab(page, 'Active').click();
  await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('tabpanel')).toHaveCSS('opacity', '0.5');
  await expect(row(page, 'Waiting')).toBeVisible();
  release();
  await expect(review(page, 'Running')).toBeVisible();
  await expect(page.getByRole('tabpanel')).toHaveCSS('opacity', '1');
  await expect(row(page, 'Waiting')).toHaveCount(0);
});

for (const [speed, delay] of [['quickly', 0], ['slowly', 500]]) {
  test(`another tab is opened right after a decision, and loads ${speed}`, async ({ openAs }) => {
    const { page, server } = await openQueue(openAs, {
      campaigns: [
        toCampaign('Waiting', 0), toCampaign('Next in line', 1), toCampaign('Running', 2, { status: 'active' }),
      ],
    });
    await page.route('**/api/admin/campaigns/active?**', async (route) => {
      await new Promise((resolve) => { setTimeout(resolve, delay); });
      await route.fallback();
    });
    // While the question closes. A click from here could come too late
    await tab(page, 'Active').evaluate((active) => {
      new MutationObserver((changes, observer) => {
        if (!document.querySelector('[data-sonner-toast]')) return;
        observer.disconnect();
        active.click();
      }).observe(document.body, { childList: true, subtree: true });
    });
    await press(page, 'a', 'Waiting');
    await confirm(page, 'Approve this campaign?', 'Approve');

    // After the decision, the list of the open tab is loaded again
    const lists = () => server.asked.filter((one) => /pending|active/.test(one));
    await expect.poll(lists).toEqual(['GET /pending', 'GET /active', 'GET /active']);
    await expect(page.getByRole('tabpanel')).toHaveAttribute('aria-busy', 'false');
    await expect(rows(page)).toHaveText([/Waiting/, /Running/]);
    await expect(tab(page, 'Active')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Active')).toContainText('2');
    // And the next one of the old tab wasn't opened any more
    expect(server.asked).not.toContain('GET /c1');
  });
}

// ── When something is wrong ────────────────────────────────────

test('a campaign that somebody else has changed is shown again', async ({ openAs }) => {
  const { page, server } = await openQueue(openAs);
  const [first, second, third] = TITLES;
  await expect(review(page, first).getByText('The story of')).toBeVisible();

  // Its creator edits it while a moderator is reading
  Object.assign(server.campaigns[0], {
    description: 'Another story, that nobody has read yet.', updatedAt: '2026-12-21T10:00:00.000Z',
  });
  await page.keyboard.press('a');
  await confirm(page, 'Approve this campaign?', 'Approve');
  const notice = page.getByRole('alert').filter({ hasText: 'This campaign has changed since you opened it' });
  await expect(notice).toContainText('This is how it is now. Look at it again');
  await expect(review(page, first)).toContainText('Another story');
  expect(server.campaigns[0].status).toBe('pending');
  // Now it was seen
  await action(review(page, first), 'Approve').click();
  await confirm(page, 'Approve this campaign?', 'Approve');
  await expect(title2(page, second)).toBeFocused();
  await expect(notice).toHaveCount(0);

  // Another moderator was faster. It stays on the screen, and "next" goes on
  await expect(action(review(page, second), 'Approve')).toBeEnabled();
  server.campaigns[1].status = 'active';
  await page.keyboard.press('a');
  await confirm(page, 'Approve this campaign?', 'Approve');
  await expect(notice).toBeVisible();
  await expect(row(page, second)).toHaveCount(0);
  // The tab says "Pending", so the notice says what it is now
  await expect(notice).toContainText('It is now active. Look at it again');
  await expect(action(review(page, second), 'Flag')).toBeVisible();
  await expect(review(page, second)).not.toContainText(' of 2');
  await page.keyboard.press('j');
  await expect(title2(page, third)).toBeFocused();

  // An admin has erased it
  await expect(action(review(page, third), 'Approve')).toBeEnabled();
  server.campaigns = server.campaigns.filter(({ _id }) => _id !== 'c2');
  await page.keyboard.press('a');
  await confirm(page, 'Approve this campaign?', 'Approve');
  await expect(review(page, third).getByRole('alert')).toContainText('No campaign found!');
  await expect(action(review(page, third), 'Approve')).toBeDisabled();
});

test('an error stays in the question, and nothing is decided', async ({ openAs }) => {
  const { page, server } = await openQueue(openAs);
  await press(page, 'r', TITLES[0]);
  const box = question(page, 'Reject this campaign?');
  server.failures['/c0/reject'] = 500;
  await box.getByLabel('Reason').fill(REASON);
  await action(box, 'Reject').click();
  await expect(box.getByRole('alert')).toHaveText('Something broke.');
  await expect(box.getByLabel('Reason')).toHaveValue(REASON);
  await expect(toast(page)).toHaveCount(0);
  await action(box, 'Reject').click();
  await expect(title2(page, TITLES[1])).toBeFocused();

  // It isn't there when the next question opens
  server.failures['/c1/reject'] = 500;
  await press(page, 'r', TITLES[1]);
  await box.getByLabel('Reason').fill(REASON);
  await action(box, 'Reject').click();
  await expect(box.getByRole('alert')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  await page.keyboard.press('r');
  await expect(box).toBeVisible();
  await expect(box.getByRole('alert')).toHaveCount(0);
});

test('the list and a review can be loaded again', async ({ openAs }) => {
  const page = await openAs('moderator');
  await page.setViewportSize({ width: 1280, height: 800 });
  const server = await serve(page, TITLES.map((title, i) => toCampaign(title, i)));
  server.failures['/pending'] = 500;
  await page.goto('/admin/campaigns');
  const missing = page.getByRole('alert').filter({ hasText: "The campaigns couldn't be loaded" });
  await expect(missing).toContainText('Something broke.');
  server.failures['/c0'] = 500;
  await missing.getByRole('button', { name: 'Try again' }).click();

  const box = review(page, TITLES[0]);
  await expect(box.getByRole('alert')).toContainText("This campaign couldn't be loaded");
  // Nobody decides about something they haven't seen
  await expect(action(box, 'Approve')).toBeDisabled();
  await page.keyboard.press('a');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await box.getByRole('button', { name: 'Try again' }).click();
  await expect(box.getByText('The story of')).toBeVisible();
  await expect(action(box, 'Approve')).toBeEnabled();
});

test('restoring a campaign, with the real server', async ({ openAs }) => {
  const { campaign } = await openCreator(openAs, 'Restorer', 'Benches for the park');
  const page = await openAs('moderator');
  await moderate(page, campaign, 'soft-delete');
  await page.goto('/admin/campaigns?status=deleted');
  await row(page, campaign.title).click();
  const box = review(page, campaign.title);
  await expect(box.getByRole('listitem').filter({ hasText: 'Deleted by moderator' })).toBeVisible();
  // Only admins can erase it
  await expect(more(box)).toHaveCount(0);
  await action(box, 'Restore').click();
  await confirm(page, 'Restore this campaign?', 'Restore');
  await expect(toast(page)).toContainText('Campaign restored. It is now pending review.');
  await expect(row(page, campaign.title)).toHaveCount(0);
  // journeys.spec.js counts what awaits review
  await moderate(page, campaign, 'reject', { reason: REASON });
});
