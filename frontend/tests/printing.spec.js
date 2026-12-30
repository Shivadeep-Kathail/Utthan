import {
  API, donate, expect, findStray, inDays, makeEvent, moderate, NOTHING_STRAY, openApproved,
  openNewcomer, PASSWORD, pledgeRice, setEvent, settle, test,
} from './helpers.js';

// What somebody can print: an acknowledgement for what they gave, and the pass
// for an event. Its campaigns are all approved, but some go back to review.
// journeys.spec.js counts those, so the name of this file comes after it.

const DONATIONS = '/dashboard?tab=donations';
const PARTICIPATION = '/dashboard?tab=participation';
const REASON = { reason: 'Somebody has reported this campaign.' };

const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { level: 1, name, exact: true });
const passOf = ({ slug }) => `/campaigns/${slug}/pass`;
const rowOf = (page, title) =>
  page.getByRole('tabpanel').getByRole('listitem').filter({ hasText: title });
const question = (page) => page.getByRole('dialog', { name: 'Leave this campaign?' });
const PASS_ENDS = "Your event pass won't be valid any more.";

/** Everything on the sheet, line by line. So nothing else is on it. */
const readSheet = async (page) =>
  (await page.getByRole('article').innerText()).replaceAll('\u00A0', ' ').split(/\n+/);
const stitchesOf = (page) => page.getByRole('article').locator('.sheet-stitches');
const TEST = 'Test payment. No real money was moved.';
const NO_TAX = "This is not a tax receipt and can't be used to claim a tax deduction.";
const QUESTIONS = 'Questions? support@utthan.example'; // from playwright.config.js
const ON_LIST = "Only valid while your name is on the organiser's list. Check Utthan for changes before you go.";

const write = (options) => (moment) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', ...options }).format(new Date(moment));
const writeDate = write({ day: 'numeric', month: 'short', year: 'numeric' });
const writeLongDate = write({ day: 'numeric', month: 'long', year: 'numeric' });
const writeDay = write({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** The box with the first day. The whole date is for screen readers. */
const boxOf = (moment) => [
  writeDay(moment), write({ month: 'short' })(moment), write({ day: 'numeric' })(moment),
  write({ weekday: 'short' })(moment),
];

const send = async (page, method, path, status = 200) => {
  const res = await page.request[method](`${API}${path}`);
  expect(res.status()).toBe(status);
  return res;
};
/** Returns the reference of the pass. */
const join = async (page, { slug }) => {
  const { data } = await (await send(page, 'post', `/campaign/${slug}/join`, 201)).json();
  return data.participant._id.toUpperCase().slice(-8).replace(/^(....)/, '$1 ');
};
const leave = (page, { slug }) => send(page, 'delete', `/campaign/${slug}/leave`);

/** Change what the server answers, on its way to this page. */
const change = (page, address, edit) =>
  page.route(`**/api/${address}`, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    edit(json.data);
    await route.fulfill({ response, json });
  });

const expectNotFound = async (page, address) => {
  await page.goto(address);
  await expect(heading(page, 'Page not found')).toBeVisible();
  await expect(page).toHaveTitle('Page not found - Utthan');
  await expect(page.getByRole('link', { name: 'See all campaigns' })).toBeVisible();
};

/** Instead of a sheet there is a reason, and a way back. */
const expectNone = async (page, title, reason, back) => {
  await expect(heading(page, title)).toBeVisible();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(reason);
  await expect(page.getByRole('main').getByRole('article')).toHaveCount(0);
  await expect(button(page, 'Print or save as PDF')).toHaveCount(0);
  await page.getByRole('main').getByRole('link', { name: `Go to ${back}` }).click();
  await expect(page).toHaveURL(back === 'My donations' ? DONATIONS : PARTICIPATION);
};

// ── Donations ──────────────────────────────────────────────────

test('a donation: from the dashboard to the printer', async ({ openAs }) => {
  const title = 'Ink for the village press';
  const { campaign } = await openApproved(openAs, 'Printer', title, 'fundraising');
  const page = await openNewcomer(openAs, 'Asha Rao');
  await page.addInitScript(() => {
    window.prints = 0;
    window.print = () => { window.prints += 1; };
  });
  await donate(page, campaign, 250);
  await page.goto(DONATIONS);
  await page.getByRole('link', { name: `Get receipt for ${title}, ₹250`, exact: true }).click();

  await expect(page).toHaveURL(/\/donations\/[0-9a-f]{24}\/receipt$/);
  await expect(heading(page, 'Donation acknowledgement')).toBeFocused();
  // Also the name of the PDF
  await expect(page).toHaveTitle(`Donation acknowledgement for ${title} - Utthan`);
  expect(await readSheet(page)).toEqual([
    'Utthan', 'Donation acknowledgement',
    '₹250', `given by Asha Rao to ${title}`,
    'Paid on', writeDate(Date.now()), 'Payment ID', expect.stringMatching(/^pay_/),
    TEST, NO_TAX, QUESTIONS,
  ]);
  const sheet = page.getByRole('article');
  await expect(sheet.getByText(TEST)).toHaveCSS('font-weight', '600');
  await expect(sheet.getByText(NO_TAX)).toHaveCSS('font-weight', '400');
  await expect(sheet.getByRole('link', { name: 'support@utthan.example' }))
    .toHaveAttribute('href', 'mailto:support@utthan.example?subject=Help%20with%20Utthan');
  // Decoration, in one line
  await expect(stitchesOf(page)).toHaveCount(1);
  await expect(stitchesOf(page)).toHaveAttribute('aria-hidden', 'true');

  await button(page, 'Print or save as PDF').click();
  expect(await page.evaluate(() => window.prints)).toBe(1);
  await page.getByRole('main').getByRole('link', { name: 'My donations' }).click();
  await expect(page).toHaveURL(DONATIONS);
});

test('real money, an older donation, and a campaign that was erased', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Weaver', 'Looms for the hall', 'fundraising');
  const page = await openNewcomer(openAs, 'Ravi');
  await donate(page, campaign, 100);
  await page.goto(DONATIONS);
  const link = page.getByRole('link', { name: /^Get receipt for/ });
  const address = await link.getAttribute('href');

  let edit;
  await change(page, 'donations/*/receipt', ({ receipt }) => edit(receipt));
  edit = (receipt) => { receipt.isTest = false; };
  await page.goto(address);
  await expect(heading(page, 'Donation acknowledgement')).toBeVisible();
  expect((await readSheet(page)).slice(-2)).toEqual([NO_TAX, QUESTIONS]);
  await expect(page.getByText('Test payment')).toHaveCount(0);

  // An amount is never on two lines, also on a small phone with large text
  edit = (receipt) => { receipt.amount = 1234567; };
  const browser = await page.context().newCDPSession(page);
  for (const [width, standard] of [[1280, 16], [320, 16], [320, 32]]) {
    await browser.send('Page.setFontSizes', { fontSizes: { standard, fixed: 13 } });
    await page.setViewportSize({ width, height: 800 });
    await page.reload();
    const amount = page.getByText('₹12,34,567', { exact: true });
    await expect(amount).toBeVisible();
    const { lines, isInside } = await amount.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect();
      return {
        lines: range.getClientRects().length,
        isInside: text.right <= element.getBoundingClientRect().right,
      };
    });
    expect({ lines, isInside }, `${width}px, text of ${standard}px`).toEqual({ lines: 1, isInside: true });
  }
  await browser.send('Page.setFontSizes', { fontSizes: { standard: 16, fixed: 13 } });
  await page.setViewportSize({ width: 1280, height: 800 });

  // What it doesn't have is left out
  edit = (receipt) => {
    delete receipt.paidAt;
    delete receipt.razorpayPaymentId;
    receipt.campaign = null;
  };
  await page.reload();
  await expect(page).toHaveTitle('Donation acknowledgement - Utthan');
  expect(await readSheet(page)).toEqual([
    'Utthan', 'Donation acknowledgement',
    '₹100', 'given by Ravi to a campaign that no longer exists', TEST, NO_TAX, QUESTIONS,
  ]);

  // The dashboard has the link then too
  await change(page, 'donations/me', ({ donations }) => { donations[0].campaign = null; });
  await page.goto(DONATIONS);
  await expect(link).toHaveAccessibleName('Get receipt for a campaign that no longer exists, ₹100');
});

test('only a donation that was paid has one', async ({ openAs }) => {
  const title = 'Bells for the bullock carts';
  const { campaign } = await openApproved(openAs, 'Smith', title, 'fundraising');
  const page = await openNewcomer(openAs, 'Undecided');
  const list = page.getByRole('list', { name: 'Your donations' });

  // The payment window was opened, but nobody paid
  const started = await page.request.post(`${API}/payments/create-order`, {
    data: { campaign: campaign._id, amount: 100 },
  });
  const { donationId } = (await started.json()).data;
  await page.goto(DONATIONS);
  await expect(list).toContainText('Pending');
  await expect(page.getByRole('link', { name: /^Get receipt/ })).toHaveCount(0);
  await page.goto(`/donations/${donationId}/receipt`);
  await expectNone(page, 'No donation acknowledgement', 'This payment is not confirmed', 'My donations');

  // Nothing on the site makes a refund
  await change(page, 'donations/me', ({ donations }) => { donations[0].status = 'refunded'; });
  await page.reload();
  await expect(list).toContainText('Refunded');
  await expect(page.getByRole('link', { name: /^Get receipt/ })).toHaveCount(0);
});

// ── Goods ──────────────────────────────────────────────────────

test('goods: once they are collected, also when the campaign was erased', async ({ openAs }) => {
  const title = 'Rice for the boat crew';
  const { creator, campaign } = await openApproved(openAs, 'Skipper', title, 'goods-donation');
  const page = await openNewcomer(openAs, 'Meena');
  const pledge = await pledgeRice(page, campaign, 4, '12 Main Road, Nagpur');
  const address = `/goods-donations/${pledge._id}/receipt`;
  const link = page.getByRole('link', { name: `Get receipt for ${title}, 4 × Rice`, exact: true });
  const note = page.getByText("You can get a receipt once it's collected.", { exact: true });

  await page.goto(DONATIONS);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(note).toBeVisible();
  await expect(link).toHaveCount(0);
  await page.goto(address);
  await expectNone(page, 'No goods acknowledgement', 'These goods are not collected yet', 'My donations');

  await send(creator, 'patch', `/goods-donations/${pledge._id}/collect`);
  await page.reload();
  await expect(link).toBeVisible();
  await expect(note).toHaveCount(0);
  await link.click();
  await expect(page).toHaveURL(address);
  await expect(heading(page, 'Goods acknowledgement')).toBeFocused();
  await expect(page).toHaveTitle(`Goods acknowledgement for ${title} - Utthan`);
  // With both days, and without the pickup address
  const lines = [
    'Utthan', 'Goods acknowledgement',
    '4 × Rice', `given by Meena to ${title}`,
    'Collected on', writeLongDate(Date.now()), 'Pledged on', writeLongDate(pledge.createdAt),
    NO_TAX, QUESTIONS,
  ];
  expect(await readSheet(page)).toEqual(lines);
  await expect(stitchesOf(page)).toHaveCount(1);

  const admin = await openAs('admin');
  await send(creator, 'delete', `/campaign/${campaign.slug}`, 204);
  await send(admin, 'delete', `/admin/campaigns/${campaign._id}`, 204);
  await page.reload();
  await expect(heading(page, 'Goods acknowledgement')).toBeVisible();
  lines[3] = 'given by Meena to a campaign that no longer exists';
  expect(await readSheet(page)).toEqual(lines);
  await page.goto(DONATIONS);
  await expect(page.getByText('Campaign unavailable')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get receipt for a campaign that no longer exists, 4 × Rice' })).toBeVisible();
});

test('goods: the day they were collected comes first, and older ones do without it', async ({ openAs }) => {
  const title = 'Rice for the night train';
  const { creator, campaign } = await openApproved(openAs, 'Conductor', title, 'goods-donation');
  const page = await openNewcomer(openAs, 'Nisha');
  const pledge = await pledgeRice(page, campaign, 4);
  await send(creator, 'patch', `/goods-donations/${pledge._id}/collect`);
  // Late in the evening in UTC, so it is the next day in India
  let days = { collectedAt: '2026-12-25T20:00:00.000Z', pledgedAt: '2026-12-23T19:00:00.000Z' };
  await change(page, 'goods-donations/*/receipt', (data) => {
    data.receipt = { ...data.receipt, collectedAt: undefined, ...days };
  });
  const top = ['Utthan', 'Goods acknowledgement', '4 × Rice', `given by Nisha to ${title}`];

  await page.goto(`/goods-donations/${pledge._id}/receipt`);
  await expect(heading(page, 'Goods acknowledgement')).toBeVisible();
  expect(await readSheet(page)).toEqual([
    ...top, 'Collected on', '26 December 2026', 'Pledged on', '24 December 2026', NO_TAX, QUESTIONS,
  ]);
  const [collected, pledged] = ['26 December 2026', '24 December 2026'].map((day) => page.getByText(day, { exact: true }));
  await expect(collected).toHaveCSS('font-weight', '600');
  await expect(pledged).toHaveCSS('font-weight', '400');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const [first, second] = [await collected.boundingBox(), await pledged.boundingBox()];
    expect(second.x, `${width}px`).toBe(first.x);
    expect(second.y, `${width}px`).toBeGreaterThan(first.y + first.height);
  }

  days = { pledgedAt: '2026-12-23T19:00:00.000Z' };
  await page.reload();
  await expect(heading(page, 'Goods acknowledgement')).toBeVisible();
  expect(await readSheet(page)).toEqual([
    ...top, 'Pledged on', '24 December 2026', 'Status', 'Collected by the organiser', NO_TAX, QUESTIONS,
  ]);
});

test('goods that were cancelled or released have no receipt, and never get one', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Shepherd', 'Rice for the high pasture', 'goods-donation');
  const page = await openNewcomer(openAs, 'Kiran');
  const goods = page.getByRole('region', { name: 'Goods', exact: true });
  const missed = goods.getByRole('list', { name: "Pledges that weren't collected" }).getByRole('listitem');
  const note = page.getByText("You can get a receipt once it's collected.");
  const released = await pledgeRice(page, campaign, 1);
  const cancelled = await pledgeRice(page, campaign, 2);
  await send(creator, 'patch', `/goods-donations/${released._id}/release`);

  await page.goto(DONATIONS);
  await button(page, 'Show it').click();
  await expect(missed).toHaveCount(1);
  await expect(note).toHaveCount(1);
  await expect(goods.getByRole('listitem').filter({ hasText: '2 × Rice' })).toContainText('You can get a receipt');

  // It goes at once when the pledge is cancelled, and stays away
  await button(page, 'Cancel pledge').click();
  await button(page.getByRole('dialog', { name: 'Cancel this pledge?' }), 'Cancel pledge').click();
  await expect(note).toHaveCount(0);
  await page.reload();
  await button(page, 'Show them').click();
  await expect(missed).toHaveCount(2);
  await expect(note).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Get receipt/ })).toHaveCount(0);
  for (const [{ _id }, reason] of [
    [released, 'This pledge was released'], [cancelled, 'This pledge was cancelled'],
  ]) {
    await page.goto(`/goods-donations/${_id}/receipt`);
    await expectNone(page, 'No goods acknowledgement', reason, 'My donations');
  }

  // The campaign page has the same pledges, but not this
  await pledgeRice(page, campaign, 3);
  await page.goto(`/campaigns/${campaign.slug}`);
  await expect(page.getByRole('heading', { name: 'Your pledges' })).toBeVisible();
  await expect(page.getByText(/receipt/)).toHaveCount(0);
});

test('up to three items are large, and more become a list', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(openAs, 'Grocer', 'Shelves for the shop', 'goods-donation');
  const page = await openNewcomer(openAs, 'Lata');
  const pledge = await pledgeRice(page, campaign, 1);
  await send(creator, 'patch', `/goods-donations/${pledge._id}/collect`);
  const ITEMS = [
    { item: 'Rice', quantity: 4, unit: 'kg' }, { item: 'Blankets', quantity: 2 },
    { item: 'Shoes', quantity: 1, unit: 'pairs' }, { item: 'Soap', quantity: 6, unit: 'packets' },
  ];
  let count;
  await change(page, 'goods-donations/*/receipt', ({ receipt }) => {
    receipt.items = ITEMS.slice(0, count);
  });
  const list = page.getByRole('article').getByRole('listitem');

  count = 3;
  await page.goto(`/goods-donations/${pledge._id}/receipt`);
  await expect(page.getByText('4 kg Rice, 2 × Blankets and 1 pair Shoes', { exact: true })).toBeVisible();
  await expect(list).toHaveCount(0);
  count = 4;
  await page.reload();
  await expect(list).toHaveText(['4 kg Rice', '2 × Blankets', '1 pair Shoes', '6 packets Soap']);
});

// ── Where the links are ────────────────────────────────────────

/** On how many lines the text is that people see. */
const countLines = (locator) => locator.evaluate((element) => {
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const tops = new Set();
  while (texts.nextNode()) {
    if (texts.currentNode.parentElement.closest('.sr-only')) continue;
    range.selectNode(texts.currentNode);
    for (const { top, width } of range.getClientRects()) if (width > 0) tops.add(Math.round(top));
  }
  return tops.size;
});

test('what is beside a long title or name is never squeezed', async ({ openAs }) => {
  const title = 'Venkatanarasimharajuvaripeta school library, rebuilt after the floods';
  const { creator, campaign } = await openApproved(
    openAs, 'Librarian', title, 'community-drive',
    {
      amountNeeded: 1000,
      payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
      items: [{ name: 'Rice', needed: 10 }],
      participantGoal: 5,
    },
  );
  const page = await openNewcomer(openAs, 'Venkatanarasimharajuvaripeta Subramaniam');
  const pledge = await pledgeRice(page, campaign, 1);
  await send(creator, 'patch', `/goods-donations/${pledge._id}/collect`);
  const reference = await join(page, campaign);

  for (const width of [360, 768, 1024, 1440]) {
    for (const each of [page, creator]) await each.setViewportSize({ width, height: 900 });
    await page.goto(DONATIONS);
    const goods = page.getByRole('region', { name: 'Goods', exact: true });
    const receipt = goods.getByRole('link', { name: /^Get receipt/ });
    await expect(receipt).toBeVisible();
    expect.soft(await countLines(receipt), `${width}px, finished goods`).toBe(1);

    await page.goto(PARTICIPATION);
    const pass = page.getByRole('main').getByRole('link', { name: /^Event pass/ });
    await expect(pass).toBeVisible();
    expect.soft(await countLines(pass), `${width}px, Participation`).toBe(1);

    await creator.goto('/dashboard?tab=campaigns');
    await button(creator, `Manage ${title}`).click();
    const panel = creator.getByRole('dialog', { name: `Manage: ${title}` });
    await panel.getByRole('tab', { name: 'Volunteers' }).click();
    const shown = panel.getByText(reference, { exact: true });
    await expect(shown).toBeVisible();
    expect.soft(await countLines(shown), `${width}px, list of volunteers`).toBe(1);
  }
});

// ── The event pass ─────────────────────────────────────────────

test("an event pass has the reference that is in the organiser's list", async ({ openAs }) => {
  const title = 'Sweep the old stepwell';
  const { creator, campaign } = await openApproved(openAs, 'Mason', title, 'participation');
  const helper = await openNewcomer(openAs, 'Asha Rao');
  const first = await join(helper, campaign);
  const other = await openNewcomer(openAs, 'Ravi');
  const theirs = await join(other, campaign);

  await helper.goto(PARTICIPATION);
  await rowOf(helper, title).getByRole('link', { name: /^Event pass/ }).click();
  await expect(helper).toHaveURL(passOf(campaign));
  await expect(heading(helper, 'Event pass')).toBeFocused();
  await expect(helper).toHaveTitle(`Event pass for ${title} - Utthan`);
  expect(first).toMatch(/^[0-9A-F]{4} [0-9A-F]{4}$/);
  expect(await readSheet(helper)).toEqual([
    'Utthan', 'Event pass',
    ...boxOf(inDays(7)), title, '10:00 am to 1:00 pm', 'Delhi',
    'Name', 'Asha Rao', 'Reference', first,
    ON_LIST, expect.stringMatching(/^Created on \d+ \w+ \d{4}, \d+:\d\d [ap]m$/), QUESTIONS,
  ]);
  await expect(stitchesOf(helper)).toHaveCount(0);

  /** Everyone in the organiser's list, with their reference. */
  const panel = creator.getByRole('dialog', { name: `Manage: ${title}` });
  const readList = async (count) => {
    await creator.goto('/dashboard?tab=campaigns');
    await button(creator, `Manage ${title}`).click();
    const rows = panel.getByRole('listitem');
    await expect(rows).toHaveCount(count);
    const texts = await rows.allInnerTexts();
    return texts.map((text) => text.match(/^(.+)\n[^]*Reference\s+([0-9A-F]{4} [0-9A-F]{4})$/).slice(1));
  };
  expect(await readList(2)).toEqual([['Ravi', theirs], ['Asha Rao', first]]);
  await expect(panel).toContainText('An event pass is only valid when its reference is next to the name here.');

  // Leaving takes away the pass and the reference
  await leave(helper, campaign);
  await helper.reload();
  await expect(heading(helper, 'Page not found')).toBeVisible();
  expect(await readList(1)).toEqual([['Ravi', theirs]]);

  // Joining again gives another one, the same in both places
  const second = await join(helper, campaign);
  expect(second).not.toBe(first);
  await helper.reload();
  await expect(heading(helper, 'Event pass')).toBeVisible();
  const sheet = await readSheet(helper);
  expect(sheet[sheet.indexOf('Reference') + 1]).toBe(second);
  expect(await readList(2)).toEqual([['Asha Rao', second], ['Ravi', theirs]]);
});

test('the times on a pass are Indian, and it was created by the clock of the server', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Pilot', 'Kites over the river', 'participation');
  const NOW = '2026-12-30T20:05:00.000Z'; // the next day in India
  for (const [timezoneId, zone] of [['Asia/Kolkata', ''], ['America/New_York', ' (Indian time)']]) {
    const page = await openNewcomer(openAs, 'Far away', { timezoneId });
    await join(page, campaign);
    // The clock of this device is wrong
    await page.clock.setFixedTime(new Date(Date.now() + 40 * 864e5));
    await change(page, 'campaign/*/pass', ({ pass }) => {
      expect(Math.abs(new Date(pass.createdAt) - Date.now())).toBeLessThan(60_000);
      pass.createdAt = NOW;
    });
    await page.goto(passOf(campaign));
    await expect(page.getByText(/^Created on/)).toHaveText(`Created on 31 Dec 2026, 1:35 am${zone}`);
    expect((await readSheet(page)).slice(2, 8)).toEqual(
      [...boxOf(inDays(7)), 'Kites over the river', `10:00 am to 1:00 pm${zone}`]);
  }
});

test('for several days, a pass has the first one in its box and says how long', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(openAs, 'Teacher', 'Teach the night class', 'participation');
  const helper = await openNewcomer(openAs, 'Reader');
  await join(helper, campaign);
  for (const [eventStart, eventEnd, days] of [
    ['2027-01-10T09:00:00+05:30', '2027-03-28T12:00:00+05:30', '10 Jan to 28 Mar 2027'],
    ['2026-12-31T22:00:00+05:30', '2027-01-01T06:30:00+05:30', '31 Dec 2026 to 1 Jan 2027'],
  ]) {
    await setEvent(creator, campaign, { eventStart, eventEnd });
    await helper.goto(passOf(campaign));
    await expect(heading(helper, 'Event pass')).toBeVisible();
    const time = write({ hour: 'numeric', minute: '2-digit', hour12: true });
    expect((await readSheet(helper)).slice(2, 10)).toEqual([
      ...boxOf(eventStart), 'Teach the night class', days,
      `First day from ${time(eventStart)}, last day until ${time(eventEnd)}`, 'Delhi',
    ]);
  }
});

test('why there is no pass: no date, hidden, closed or removed', async ({ openAs }) => {
  const title = 'Paint the ferry before the rain';
  const { creator, campaign, moderator } = await openApproved(openAs, 'Ferryman', title, 'participation');
  const helper = await openNewcomer(openAs, 'Painter');
  await join(helper, campaign);
  const row = rowOf(helper, title);
  const link = row.getByRole('link', { name: /^Event pass/ });

  /** What the dashboard and the page say. Without a reason there is a pass. */
  const check = async (status, reason, note) => {
    await helper.goto(PARTICIPATION);
    await expect(row).toContainText(status);
    await expect(link).toHaveCount(reason ? 0 : 1);
    if (note) await expect(row.getByText(note, { exact: true })).toBeVisible();
    else await expect(row).not.toContainText('No event pass');
    await helper.goto(passOf(campaign));
    if (reason) await expectNone(helper, 'No event pass', reason, 'Participation');
    else await expect(heading(helper, 'Event pass')).toBeVisible();
  };
  const HIDDEN = ['This campaign is hidden at the moment', 'No event pass while the campaign is hidden.'];

  await setEvent(creator, campaign, {});
  await check('Active', 'The organiser has not added a date yet');
  await setEvent(creator, campaign, makeEvent());
  await check('Active');

  // Back in review after a change, it still has one
  const edit = (data) => creator.request.patch(`${API}/campaign/${campaign.slug}`, { data });
  await edit({ title: `${title}!` });
  await check('Pending');
  await moderate(moderator, campaign, 'reject', REASON);
  await check('Rejected', ...HIDDEN);
  await edit({ category: 'medical' });
  await check('Pending', ...HIDDEN);
  await moderate(moderator, campaign, 'approve');
  await moderate(moderator, campaign, 'flag', REASON);
  await check('Flagged', ...HIDDEN);
  await moderate(moderator, campaign, 'reinstate');
  await moderate(moderator, campaign, 'close');
  await check('Closed', 'This campaign is closed');
  await send(creator, 'delete', `/campaign/${campaign.slug}`, 204);
  await check('Removed', 'This campaign was removed', 'No event pass, because the campaign was removed.');
});

test('the question before leaving says that the pass ends', async ({ openAs }) => {
  const title = 'Count the birds at the lake';
  const { creator, campaign, moderator } = await openApproved(openAs, 'Birder', title, 'participation');
  const helper = await openNewcomer(openAs, 'Counter');
  await join(helper, campaign);
  const row = rowOf(helper, title);
  const dialog = question(helper);

  const askOnDashboard = async (text) => {
    await helper.goto(PARTICIPATION);
    await row.getByRole('button', { name: /^Leave campaign/ }).click();
    await expect(dialog.getByText(text, { exact: true })).toBeVisible();
    await button(dialog, 'Stay').click();
    await expect(dialog).toHaveCount(0);
  };
  const askOnPage = async (text) => {
    await helper.goto(`/campaigns/${campaign.slug}`);
    await button(helper, 'Leave campaign').click();
    await expect(dialog.getByText(text, { exact: true })).toBeVisible();
    await button(dialog, 'Stay').click();
    await expect(dialog).toHaveCount(0);
  };

  await askOnDashboard(`You can join it again while it has free places. ${PASS_ENDS}`);
  await setEvent(creator, campaign, {});
  await askOnDashboard('You can join it again while it has free places.');

  await setEvent(creator, campaign, makeEvent({ start: -3 }));
  const over = "This event has ended. You can't join it again.";
  await askOnDashboard(`${over} ${PASS_ENDS}`);
  await askOnPage(`${over} ${PASS_ENDS}`);

  // A closed campaign has no pass
  await moderate(moderator, campaign, 'close');
  await askOnDashboard("It is not active, so you can't join it again at the moment.");
  await askOnPage("It is not active, so you can't join it again.");
});

test('on its page, a campaign that can be joined again is left without a question', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Gardener', 'Weed the temple garden', 'participation');
  const helper = await openNewcomer(openAs, 'Weeder');
  await join(helper, campaign);
  await helper.goto(`/campaigns/${campaign.slug}`);
  await button(helper, 'Leave campaign').click();
  await expect(helper.getByText('You have left this campaign.')).toBeVisible();
  await expect(question(helper)).toHaveCount(0);
  await expectNotFound(helper, passOf(campaign));
});

// ── Who can open them ──────────────────────────────────────────

test('nobody else finds them, and a login leads back to them', async ({ openAs }) => {
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Potter', 'Clay for the potters', 'community-drive',
    {
      amountNeeded: 1000,
      payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
      items: [{ name: 'Rice', needed: 10 }],
      participantGoal: 5,
    },
  );
  const owner = await openAs();
  const email = `owner-${Date.now()}@example.com`;
  const signedUp = await owner.request.post(`${API}/users/signup`, {
    data: { name: 'Owner', email, password: PASSWORD, passwordConfirm: PASSWORD },
  });
  expect(signedUp.status()).toBe(201);
  await donate(owner, campaign, 100);
  const pledge = await pledgeRice(owner, campaign, 1);
  await send(creator, 'patch', `/goods-donations/${pledge._id}/collect`);
  await join(owner, campaign);
  const { data } = await (await send(owner, 'get', '/donations/me')).json();
  const ALL = [
    [`/donations/${data.donations[0]._id}/receipt`, 'Donation acknowledgement'],
    [`/goods-donations/${pledge._id}/receipt`, 'Goods acknowledgement'],
    [passOf(campaign), 'Event pass'],
  ];

  const admin = await openAs('admin');
  for (const [address] of ALL) {
    for (const page of [creator, moderator, admin]) await expectNotFound(page, address);
  }
  for (const address of [
    '/donations/65f000000000000000000000/receipt', '/donations/abc/receipt',
    '/goods-donations/abc/receipt', '/campaigns/no-such-campaign/pass',
  ]) await expectNotFound(owner, address);

  // Logged out, they lead to the login, and from there back
  await owner.context().clearCookies();
  for (const [address, title] of ALL) {
    await owner.goto(address);
    await expect(owner).toHaveURL('/login');
    await owner.getByLabel('Email').fill(email);
    await owner.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await owner.getByRole('main').getByRole('button', { name: /log in/i }).click();
    await expect(owner).toHaveURL(address);
    await expect(heading(owner, title)).toBeVisible();
    await owner.context().clearCookies();
  }
});

test('it can be loaded again after an error', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Baker', 'Bread for the night shift', 'participation');
  const helper = await openNewcomer(openAs, 'Sleepless');
  await join(helper, campaign);
  await helper.route('**/api/campaign/*/pass', (route) => route.fulfill({
    status: 500, json: { status: 'error', message: 'Something went very wrong!' },
  }));
  await helper.goto(passOf(campaign));
  await expect(heading(helper, 'Something went wrong')).toBeVisible();
  await helper.unrouteAll();
  await button(helper, 'Try again').click();
  await expect(heading(helper, 'Event pass')).toBeVisible();
});

// ── On paper ───────────────────────────────────────────────────

/** The size of each page of a PDF in points. */
const readPages = (pdf) =>
  [...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)]
    .map(([, width, height]) => [Math.round(width), Math.round(height)]);
const A4 = [595, 842];

for (const theme of ['light', 'dark']) {
  test(`on paper there is only the sheet, in light colours, from the ${theme} theme`, async ({ openAs }) => {
    const title = `Maps for the ${theme} caves`;
    const { campaign } = await openApproved(openAs, 'Guide', title, 'participation');
    const page = await openNewcomer(openAs, 'Asha Rao');
    await join(page, campaign);
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(passOf(campaign));
    await expect(heading(page, 'Event pass')).toBeVisible();
    const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(await isDark()).toBe(theme === 'dark');
    expect(await findStray(page)).toEqual(NOTHING_STRAY);
    // White like paper, also around a dark page
    const readColours = () => page.getByRole('article').evaluate((sheet) => {
      const { color, backgroundColor, borderTopWidth } = getComputedStyle(sheet);
      const muted = getComputedStyle(sheet.querySelector('dt')).color;
      return { color, backgroundColor, borderTopWidth, muted };
    });
    const PAPER = {
      color: 'rgb(35, 26, 32)',
      backgroundColor: 'rgb(255, 255, 255)',
      borderTopWidth: '0px',
      muted: 'rgb(100, 87, 96)',
    };
    expect(await readColours()).toEqual(PAPER);

    // A message at the edge of the screen isn't printed either
    await page.getByRole('main').getByRole('link', { name: 'Participation' }).click();
    await rowOf(page, title).getByRole('button', { name: /^Leave campaign/ }).click();
    await page.route('**/api/campaign/*/leave', (route) => route.fulfill({
      status: 500, json: { status: 'error', message: 'Not now' },
    }));
    await question(page).getByRole('button', { name: 'Leave campaign' }).click();
    const message = page.locator('[data-sonner-toast]');
    await expect(message).toBeVisible();
    await rowOf(page, title).getByRole('link', { name: /^Event pass/ }).click();
    await expect(heading(page, 'Event pass')).toBeVisible();
    await expect(message).toBeVisible();

    await page.emulateMedia({ media: 'print' });
    await settle(page);
    const paper = await page.evaluate(() => {
      const isSeen = (element) => element.checkVisibility();
      return {
        seen: [...document.querySelectorAll('header, footer, nav, button, a, [data-sonner-toast]')]
          .filter(isSeen).map((element) => element.textContent),
        page: getComputedStyle(document.body).backgroundColor,
      };
    });
    // The only link is the address on the sheet
    expect(paper).toEqual({ seen: ['support@utthan.example'], page: 'rgb(255, 255, 255)' });
    expect(await readColours()).toEqual(PAPER);
    // Only screen readers get what is left of "Sending…"
    const text = await page.evaluate(() => {
      document.querySelectorAll('.sr-only').forEach((element) => element.remove());
      return document.body.innerText.trim();
    });
    expect(text).toMatch(/^Utthan\s+Event pass\s[^]*Created on [^\n]+\s+Questions\? \S+$/);

    expect(readPages(await page.pdf({ preferCSSPageSize: true }))).toEqual([A4]);
    // Back on the screen, it has the theme it had
    await page.emulateMedia({ media: 'screen' });
    expect(await isDark()).toBe(theme === 'dark');
    await expect(page.getByRole('banner')).toBeVisible();
  });
}

test('the stitches have the berry of the light theme, everywhere', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Tailor', 'Thread for the tailors', 'fundraising');
  const page = await openNewcomer(openAs, 'Asha Rao');
  await donate(page, campaign, 100);
  const { data } = await (await send(page, 'get', '/donations/me')).json();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`/donations/${data.donations[0]._id}/receipt`);
  await expect(heading(page, 'Donation acknowledgement')).toBeVisible();
  for (const media of ['screen', 'print']) {
    await page.emulateMedia({ media });
    await expect(stitchesOf(page).locator('span').first())
      .toHaveCSS('border-top-color', 'rgb(147, 32, 79)');
  }
  expect(readPages(await page.pdf({ preferCSSPageSize: true }))).toEqual([A4]);
});

test('without an address for help, there is no line for questions', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Hermit', 'A bench by the well', 'participation');
  const page = await openNewcomer(openAs, 'Quiet');
  await join(page, campaign);
  await page.route('**/assets/*.js', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll('support@utthan.example', '');
    await route.fulfill({ response, body });
  });
  await page.goto(passOf(campaign));
  await expect(heading(page, 'Event pass')).toBeVisible();
  expect((await readSheet(page)).at(-1)).toMatch(/^Created on/);
  await page.unrouteAll({ behavior: 'wait' });
});

/** Texts on the sheet that are wider than it, or cut off by what they are in. */
const findCutOff = (page) => page.getByRole('article').evaluate((sheet) => {
  const { left, right } = sheet.getBoundingClientRect();
  const texts = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const found = [];
  while (texts.nextNode()) {
    const { parentElement } = texts.currentNode;
    if (parentElement.closest('.sr-only')) continue;
    range.selectNode(texts.currentNode);
    const isOutside = [...range.getClientRects()]
      .some((line) => line.left < left - 1 || line.right > right + 1);
    const isHidden = getComputedStyle(parentElement).overflow !== 'visible';
    if (isOutside || isHidden) found.push(texts.currentNode.data);
  }
  if (document.documentElement.scrollWidth > window.innerWidth) found.push('the page is too wide');
  return found;
});
/** A4 without its margins, as wide as the sheet is there. */
const ON_A4 = { width: 657, height: 986 };

test('long names, Hindi and 20 items are never cut off, and fit on one page', async ({ openAs }) => {
  test.setTimeout(60_000);
  const { creator, campaign } = await openApproved(
    openAs, 'Editor', 'Pages for the long book', 'community-drive',
    {
      amountNeeded: 1000,
      payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
      items: [{ name: 'Rice', needed: 10 }],
      participantGoal: 5,
    },
  );
  const page = await openNewcomer(openAs, 'Asha Rao');
  await donate(page, campaign, 100);
  const pledge = await pledgeRice(page, campaign, 1);
  await send(creator, 'patch', `/goods-donations/${pledge._id}/collect`);
  await join(page, campaign);
  const { data } = await (await send(page, 'get', '/donations/me')).json();
  const browser = await page.context().newCDPSession(page);

  const LONG = [
    // The longest title and address, and names without a space
    ['Venkatanarasimharajuvaripeta'.repeat(2), 'Rebuild the community library after the floods of last July and '
      + 'Llanfairpwllgwyngyllgogerychwyrn', `${'Old Station Road, '.repeat(9)}Nagpur, Maharashtra 440033`],
    ['शिवदीप लक्ष्मीनारायण काठाइल त्रिपाठी', 'बाढ़ के बाद गाँव के विद्यालय के पुस्तकालय का पुनर्निर्माण और बच्चों के लिए नई पुस्तकें',
      'पुराना बस अड्डा, गांधी चौक के पास, नागपुर, महाराष्ट्र ४४००३३'],
  ];
  const ITEMS = ['Blankets', 'चावल और गेहूँ का आटा', 'Woollen sweaters for children between six and twelve', 'Soap'];
  let texts;
  for (const kind of ['donations', 'goods-donations']) {
    await change(page, `${kind}/*/receipt`, ({ receipt }) => {
      [receipt.donor, receipt.campaign] = texts;
      if (receipt.items) {
        receipt.items = Array.from({ length: 20 }, (_, i) => (
          { item: `${ITEMS[i % 4]} ${i + 1}`, quantity: 1000 + i, unit: 'packets' }));
      }
    });
  }
  await change(page, 'campaign/*/pass', ({ pass }) => {
    [pass.name, pass.campaign, pass.address] = texts;
  });

  for (texts of LONG) {
    for (const address of [
      `/donations/${data.donations[0]._id}/receipt`, `/goods-donations/${pledge._id}/receipt`, passOf(campaign),
    ]) {
      const at = `${address}, ${texts[0]}`;
      await page.goto(address);
      const sheet = page.getByRole('article');
      await expect(sheet, at).toContainText(texts[0]);
      await expect(sheet, at).toContainText(texts[1]);
      if (address.includes('goods')) await expect(sheet.getByRole('listitem')).toHaveCount(20);
      for (const [width, standard] of [[320, 16], [320, 32], [1280, 16]]) {
        await browser.send('Page.setFontSizes', { fontSizes: { standard, fixed: 13 } });
        await page.setViewportSize({ width, height: 800 });
        expect(await findCutOff(page), `${at}, ${width}px, text of ${standard}px`).toEqual([]);
      }

      await page.emulateMedia({ media: 'print' });
      await page.setViewportSize(ON_A4);
      expect(await findCutOff(page), `${at}, on paper`).toEqual([]);
      expect(readPages(await page.pdf({ preferCSSPageSize: true })), at).toEqual([A4]);
      await page.emulateMedia({ media: 'screen' });
    }
  }
});

test('long texts and many goods continue on a second page', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(openAs, 'Cook', 'A kitchen for the camp', 'goods-donation');
  const page = await openNewcomer(openAs, 'Generous');
  const pledge = await pledgeRice(page, campaign, 2);
  await send(creator, 'patch', `/goods-donations/${pledge._id}/collect`);
  await change(page, 'goods-donations/*/receipt', ({ receipt }) => {
    receipt.donor = 'W'.repeat(100);
    receipt.campaign = `${'Verylongword'.repeat(6)} and more words after it`;
    receipt.items = Array.from({ length: 90 }, (_, i) => ({
      item: `Blankets of kind ${i + 1}`, quantity: i + 1, unit: 'packets',
    }));
  });
  await page.goto(`/goods-donations/${pledge._id}/receipt`);
  await expect(page.getByRole('article').getByRole('listitem')).toHaveCount(90);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  const pages = readPages(await page.pdf({ preferCSSPageSize: true }));
  expect(pages.length).toBeGreaterThan(1);
  expect(pages).toEqual(pages.map(() => A4));

  // No line is cut in two between them, and nothing is wider than the paper
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize(ON_A4);
  expect(await findCutOff(page)).toEqual([]);
  for (const row of [page.locator('article li').first(), page.locator('article dl > div').first()]) {
    await expect(row).toHaveCSS('break-inside', 'avoid');
  }
});
