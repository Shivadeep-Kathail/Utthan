import {
  API, createCampaign, donate, DRIVE, expect, expectOnlyDigits, fillPledge, findDay, findStray,
  inDays, inIndia, itemRow, moderate, NOTHING_STRAY, openApproved, openCreator, openNewcomer, pledgeRice,
  quantityOf, settle, submitLogin, test, widenLetters, writeLongDate,
} from './helpers.js';

// The campaign page. No campaign may await review for longer than a moment,
// because journeys.spec.js counts them.

const pageOf = ({ slug }) => `/campaigns/${slug}`;
const need = (page, name) => page.getByRole('region', { name, exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const LOGIN_FIRST = "You'll log in first, then come back here with your items still chosen.";
const join = async (page, { slug }) =>
  expect((await page.request.post(`${API}/campaign/${slug}/join`)).status()).toBe(201);

/** Open a campaign and wait until it is there. */
const open = async (page, campaign, give = '') => {
  await page.goto(pageOf(campaign) + give);
  await expect(page.getByRole('heading', { name: 'What this campaign needs' })).toBeVisible();
};

/** Razorpay's window, but the test decides what happens in it: window.checkout. */
const CHECKOUT = `
  window.Razorpay = function (options) {
    const listeners = {};
    this.on = (name, listener) => { listeners[name] = listener; };
    this.open = () => { window.checkout = { options, listeners }; };
  };`;

async function useCheckout(page) {
  await page.route('https://checkout.razorpay.com/**', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: CHECKOUT }));
  const isOpen = () => expect.poll(() => page.evaluate(() => Boolean(window.checkout))).toBe(true);
  const act = async (action) => {
    await isOpen();
    await page.evaluate(action);
  };
  return {
    isOpen,
    decline: () => act(() =>
      window.checkout.listeners['payment.failed']({ error: { description: 'Your card was declined.' } })),
    close: () => act(() => {
      const { options } = window.checkout;
      window.checkout = null;
      options.modal.ondismiss();
    }),
    pay: () => act(async () => {
      const { options } = window.checkout;
      window.checkout = null;
      const razorpay_payment_id = `pay_${options.order_id}`;
      const razorpay_signature = await window.signPayment(`${options.order_id}|${razorpay_payment_id}`);
      options.handler({ razorpay_order_id: options.order_id, razorpay_payment_id, razorpay_signature });
    }),
  };
}

// ── Money ──────────────────────────────────────────────────────

test('Razorpay is only asked when somebody chooses an amount', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Quiet host', 'Lamps for the reading room', 'community-drive', DRIVE,
  );
  const page = await openNewcomer(openAs, 'Reader');
  const asked = [];
  page.on('request', (request) => { if (request.url().includes('razorpay')) asked.push(request); });

  await open(page, campaign);
  await button(page, 'Donate money').click();
  await expect(page.getByLabel('Amount in whole rupees')).toBeVisible();
  await page.waitForTimeout(300);
  expect(asked).toHaveLength(0);
  await page.getByLabel('Amount in whole rupees').focus();
  await expect.poll(() => asked.length).toBe(1);

  await page.reload();
  await button(page, 'Donate money').click();
  expect(asked).toHaveLength(1);
  await button(page, '₹500').click();
  await expect.poll(() => asked.length).toBe(2);
});

test('whatever happens in the payment window, the page says it', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Roofer', 'A roof for the market', 'fundraising');
  const page = await openNewcomer(openAs, 'Careful donor');
  const checkout = await useCheckout(page);
  await open(page, campaign);
  const amount = page.getByLabel('Amount in whole rupees');
  const give = page.getByRole('button', { name: /^Donate ₹200/ });

  // Nothing, or something impossible
  await page.getByRole('button', { name: 'Donate', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Please enter whole rupees.');
  await expect(amount).toBeFocused();
  await amount.fill('1001');
  await expect(page.getByRole('alert')).toHaveText('This campaign only needs ₹1,000 more.');

  // A declined card can be tried again there, and the window can be closed
  await amount.fill('200');
  await give.click();
  await checkout.decline();
  await expect(page.getByText('Your card was declined.')).toBeVisible();
  await expect(give).toHaveAttribute('data-state', 'sending');
  await checkout.close();
  await expect(give).toHaveAttribute('data-state', 'idle');
  await expect(give).toBeFocused();
  await expect(amount).toHaveValue('200');
  await expect(page.getByText('₹1,000 to go')).toBeVisible();
  await expect(page.getByText('No gifts yet')).toBeVisible();

  // The server refuses to start
  await page.route('**/create-order', (route) =>
    route.fulfill({ status: 400, json: { status: 'fail', message: 'This campaign is not active.' } }));
  await give.click();
  await expect(page.getByRole('alert')).toHaveText('This campaign is not active.');
  await page.unroute('**/create-order');

  // Paid, but we can't confirm it yet. Nobody should pay twice
  await page.route('**/verify-payment', (route) => route.abort());
  await give.click();
  await checkout.pay();
  const pending = page.getByRole('dialog', { name: 'Payment received, confirmation pending' });
  await expect(pending).toContainText('Please don’t pay again.');
  await expect(pending).toContainText(/pay_\w+/);
  await expect(page.getByText('has been verified')).toHaveCount(0);

  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.unroute('**/verify-payment');
  await page.route('**/verify-payment', async (route) => { await held; await route.continue(); });
  await pending.getByRole('button', { name: 'Check again' }).click();
  const checking = page.getByRole('dialog', { name: 'Confirming your payment' });
  await page.keyboard.press('Escape');
  await expect(checking).toBeVisible();
  await expect(checking.getByRole('button', { name: 'Close' })).toBeDisabled();
  release();
  await expect(page.getByText('Your donation of ₹200 has been verified.')).toBeVisible();
  await expect(checking).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'You gave ₹200' })).toBeVisible();
  await expect(page.getByText('₹800 to go')).toHaveCount(2); // in the row and on the card
  await expect(amount).toHaveValue('');
});

test('without Razorpay, the button says why', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Glazier', 'Windows for the hall', 'fundraising');
  const page = await openNewcomer(openAs, 'Blocker');
  await page.route('https://checkout.razorpay.com/**', (route) => route.abort());
  let orders = 0;
  page.on('request', (request) => { if (request.url().includes('create-order')) orders += 1; });
  await open(page, campaign);
  await button(page, '₹100').click();
  await button(page, 'Donate ₹100').click();
  await expect(page.getByRole('alert')).toContainText('The payment window could not be loaded.');
  await expect(button(page, 'Donate ₹100')).toBeEnabled();
  expect(orders).toBe(0);
});

// ── Stitches ───────────────────────────────────────────────────

test('stitches are few, in at most two rows, and yours can be seen', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Big plans', 'A bridge for both villages', 'community-drive', {
      ...DRIVE, amountNeeded: 5_000_000, participantGoal: 18,
      items: [{ name: 'Rice', needed: 500, unit: 'kg' }, { name: 'Bricks', needed: 39_999 }],
    },
  );
  const page = await openNewcomer(openAs, 'One rupee');
  await donate(page, campaign, 1);
  await open(page, campaign);
  await expect(page.getByRole('heading', { name: 'You gave ₹1' })).toBeVisible();

  const tracks = page.getByRole('main').getByRole('progressbar');
  await expect(tracks).toHaveCount(4);
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const track of await tracks.all()) {
      const tops = await track.locator('.stitch').evaluateAll((all) =>
        all.map((one) => Math.round(one.getBoundingClientRect().top)));
      expect(tops.length).toBeLessThanOrEqual(40);
      expect(new Set(tops).size).toBeLessThanOrEqual(width === 360 ? 2 : 1);
    }
  }
  await expect(need(page, 'Volunteers').locator('.stitch')).toHaveCount(18);

  await need(page, 'Money').scrollIntoViewIfNeeded();
  const mine = need(page, 'Money').locator('.stitch-piece--mine');
  await expect(mine).toHaveCount(1);
  // It gets this wide while it is sewn
  await expect.poll(async () => (await mine.boundingBox()).width).toBeGreaterThanOrEqual(6);
  expect((await mine.boundingBox()).height).toBe(14);
});

test('inside one stitch, your part has a gap to the others', async ({ openAs }) => {
  // Stitches of ₹5,000 and of 5 kg
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Patchworker', 'Quilts for the night shelter', 'community-drive',
    { ...DRIVE, amountNeeded: 100_000, items: [{ name: 'Rice', needed: 200, unit: 'kg' }] },
  );
  const page = await openNewcomer(openAs, 'Neighbour');
  // Mine is the last rupee of its stitch, where 6px are more than its share
  await donate(moderator, campaign, 4999);
  await donate(page, campaign, 1);
  // Mine was collected, so it comes before what others promised
  const pledge = await pledgeRice(page, campaign, 2);
  await creator.request.patch(`${API}/goods-donations/${pledge._id}/collect`);
  await pledgeRice(moderator, campaign, 2);

  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, campaign);
    for (const [name, pieces] of [['Money', ['given', 'mine']], ['Goods', ['mine', 'promised']]]) {
      const stitch = need(page, name).locator('.stitch').first();
      await stitch.scrollIntoViewIfNeeded();
      await expect(stitch.locator('.stitch-piece')).toHaveCount(2);
      // Until they are sewn
      await stitch.evaluate((element) => Promise.allSettled(
        element.getAnimations({ subtree: true }).map(({ finished }) => finished),
      ));
      const [frame, ...boxes] = await Promise.all([
        stitch.boundingBox(),
        ...pieces.map((kind) => stitch.locator(`.stitch-piece--${kind}`).boundingBox()),
      ]);
      const [first, second] = boxes;
      expect(second.x - (first.x + first.width)).toBeGreaterThanOrEqual(2.9);
      expect(first.x).toBeGreaterThanOrEqual(frame.x - 0.1);
      expect(second.x + second.width).toBeLessThanOrEqual(frame.x + frame.width + 0.1);
      expect(Math.min(first.width, second.width)).toBeGreaterThan(0);
    }
  }
});

test('"You, chosen" is explained while something is chosen, and nothing moves', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Explainer', 'Signs for the crossing', 'community-drive', DRIVE,
  );
  const page = await openNewcomer(openAs, 'Learner');
  const legend = page.getByText('You, chosen');
  const top = async () => (await page.getByRole('heading', { name: 'Money' }).boundingBox()).y;
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, campaign);
    await expect(legend).toBeHidden();
    await button(page, 'Donate money').click();
    await expect(legend).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 0));
    const before = await top();
    await page.getByLabel('Amount in whole rupees').evaluate((field) => field.focus({ preventScroll: true }));
    await page.keyboard.type('100');
    await expect(legend).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await top()).toBe(before);
    await page.getByLabel('Amount in whole rupees').fill('');
    await expect(legend).toBeHidden();
    await quantityOf(page, 'Rice').fill('2');
    await expect(legend).toBeVisible();
    await quantityOf(page, 'Rice').fill('0');
    await expect(legend).toBeHidden();
  }
});

test('what is to go only changes when the server has confirmed it', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Storekeeper', 'Rice for the long winter', 'community-drive', DRIVE,
  );
  const page = await openNewcomer(openAs, 'Patient donor');
  await open(page, campaign);
  const row = itemRow(page, 'Rice');
  await row.scrollIntoViewIfNeeded();
  await button(page, 'Increase Rice').click();
  await button(page, 'Increase Rice').click();
  await expect(row).toContainText('10 kg to go, 8 kg after your pledge');
  await expect(row.locator('.stitch-piece--selected')).toHaveCount(2);
  await expect(row.locator('.stitch-piece--mine')).toHaveCount(0);
  await expect(row.getByRole('progressbar')).toHaveAttribute(
    'aria-valuetext', '0 kg received, 2 kg chosen by you, 10 kg to go, of 10 kg',
  );

  const send = await fillPledge(page, {});
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/goods-donations/campaigns/**', async (route) => {
    await held;
    await route.continue();
  });
  await send.click();
  await page.waitForTimeout(300);
  await expect(row).toContainText('10 kg to go, 8 kg after your pledge');
  await expect(row.locator('.stitch-piece--mine')).toHaveCount(0);
  release();
  await expect(row).toContainText('8 kg to go');
  await expect(row).toContainText('0 of 10 kg received, 2 kg promised');
  await expect(row).not.toContainText('after your pledge');
  await expect(row.locator('.stitch-piece--mine')).toHaveCount(2);
  await expect(row.locator('.stitch-piece--selected')).toHaveCount(0);

  // The same for money
  await button(page, 'Donate money').click();
  await button(page, '₹500').click();
  await expect(need(page, 'Money')).toContainText('₹1,000 to go, ₹500 after your donation');
  await button(page, 'Donate ₹500').click();
  await expect(need(page, 'Money')).toContainText('₹500 to go');
  await expect(need(page, 'Money').getByRole('heading', { name: 'You gave ₹500' })).toBeVisible();
});

test('− and + are large enough, with the sign in the middle', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Fitter', 'Rice for the fitters', 'goods-donation');
  const page = await openNewcomer(openAs, 'Thumb');
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, campaign);
    for (const name of ['Decrease Rice', 'Increase Rice']) {
      const box = await button(page, name).boundingBox();
      const sign = await button(page, name).locator('svg').boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(Math.abs(box.x + box.width / 2 - (sign.x + sign.width / 2))).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.y + box.height / 2 - (sign.y + sign.height / 2))).toBeLessThanOrEqual(0.5);
    }
  }
  // Typing replaces the 0, and an empty field can be typed into
  const field = quantityOf(page, 'Rice');
  await field.click();
  await page.keyboard.type('5');
  await expect(field).toHaveValue('5');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('12');
  await expect(field).toHaveValue('12');
  await expect(itemRow(page, 'Rice').getByRole('alert')).toHaveText('Only 10 Rice still needed.');
});

// ── Goods ──────────────────────────────────────────────────────

test('the pledge form says what is missing, one step at a time', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Clerk', 'Rice for the clerks', 'goods-donation',
    { items: [{ name: 'Rice', needed: 10 }, { name: 'Salt', needed: 5, unit: 'packets' }] },
  );
  const page = await openNewcomer(openAs, 'Forgetful');
  await open(page, campaign);
  const alerts = page.getByRole('alert');
  const next = button(page, 'Pledge goods');

  await next.click();
  await expect(alerts).toHaveText('Choose at least one item first.');
  await expect(quantityOf(page, 'Rice')).toBeFocused();
  await quantityOf(page, 'Salt').fill('6');
  await expect(alerts).toHaveText('Only 5 packets Salt still needed.');
  await next.click();
  await expect(page.getByLabel('Pickup address')).toHaveCount(0);
  await expect(quantityOf(page, 'Salt')).toBeFocused();

  await quantityOf(page, 'Salt').fill('1');
  await next.click();
  const address = page.getByLabel('Pickup address');
  await expect(address).toBeFocused();
  const send = page.getByRole('button', { name: 'Confirm pledge' });
  await send.click();
  await expect(alerts).toHaveText([
    'Please enter a pickup address.', 'Please select a preferred collection date.',
  ]);
  await expect(address).toBeFocused();
  await address.fill('12 Main Road, Nagpur');
  await send.click();
  await expect(alerts).toHaveText('Please select a preferred collection date.');
  await expect(page.getByRole('button', { name: /^Preferred collection date/ })).toBeFocused();
  await expect(page.getByText('You will be contacted for collection.')).toBeVisible();
  await (await findDay(page, inDays(1))).click();
  await expect(alerts).toHaveCount(0);
  await send.click();
  await expect(page.getByText('Pledged 1 packet Salt — thank you!')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your pledges' })).toBeVisible();
});

test('a pledge has a second step, and only "Confirm pledge" sends it', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Knitter', 'Socks for the shelter', 'goods-donation',
    { items: [{ name: 'Blankets', needed: 10 }, { name: 'Socks', needed: 40, unit: 'pairs' }] },
  );
  const page = await openNewcomer(openAs, 'Two steps');
  await page.setViewportSize({ width: 360, height: 740 });
  const sent = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/goods-donations/')) sent.push(request);
  });
  await open(page, campaign);
  await quantityOf(page, 'Blankets').fill('2');
  await quantityOf(page, 'Socks').fill('15');
  const next = button(page, 'Pledge goods');
  await next.press('Enter');

  const pickup = page.getByRole('form', { name: 'Where and when can we collect it?' });
  const address = pickup.getByLabel('Pickup address');
  const day = pickup.getByRole('button', { name: /^Preferred collection date/ });
  const send = pickup.getByRole('button', { name: 'Confirm pledge' });
  await expect(pickup.getByRole('heading', { level: 4 })).toHaveText('Where and when can we collect it?');
  await expect(address).toBeFocused();
  await expect(pickup.getByText('You will be contacted for collection.')).toBeVisible();
  await expect(next).toHaveCount(0);
  await address.fill('12 Main Road, Nagpur');
  await (await findDay(page, inDays(2))).click();
  const chosenDay = await day.textContent();

  // Back to the items, and everything is kept
  await pickup.getByRole('button', { name: 'Change items' }).press('Enter');
  await expect(pickup).toHaveCount(0);
  await expect(next).toBeFocused();
  await expect(quantityOf(page, 'Socks')).toHaveValue('15');
  await quantityOf(page, 'Blankets').fill('3');
  await next.press('Enter');
  await expect(address).toHaveValue('12 Main Road, Nagpur');
  await expect(day).toHaveText(chosenDay);

  // What it is about is on the screen together with the button
  await send.scrollIntoViewIfNeeded();
  await expect(send).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('You are pledging 3 × Blankets, 15 pairs Socks')).toBeInViewport({ ratio: 1 });
  expect(sent).toHaveLength(0);
  await send.press('Enter');
  await expect(page.getByText('Pledged 3 × Blankets, 15 pairs Socks — thank you!')).toBeVisible();
  expect(sent).toHaveLength(1);
});

test('only typing changes the amount of a donation', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Bricklayer', 'Bricks for the market', 'fundraising');
  const page = await openNewcomer(openAs, 'Generous scroller');
  await page.setViewportSize({ width: 1280, height: 500 });
  await open(page, campaign);
  const amount = page.getByLabel('Amount in whole rupees');
  await expectOnlyDigits(page, amount);
  await amount.fill('');
  await page.keyboard.insertText('₹500.00');
  await expect(page.getByRole('button', { name: 'Donate ₹500', exact: true })).toBeVisible();
});

test('the pickup day can be chosen with the keyboard, on a small phone', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Typist', 'Rice for the typists', 'goods-donation');
  const page = await openNewcomer(openAs, 'Keyboard only');
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, campaign);
  await quantityOf(page, 'Rice').focus();
  await page.keyboard.press('ArrowUp');
  await expect(quantityOf(page, 'Rice')).toHaveValue('1');
  await button(page, 'Pledge goods').press('Enter');
  await expect(page.getByLabel('Pickup address')).toBeFocused();
  await page.keyboard.type('12 Main Road, Nagpur');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');

  const calendar = page.getByRole('dialog', { name: 'Choose a day' });
  const day = (days) => calendar.locator(`[data-day="${inDays(days)}"]`).getByRole('button').first();
  await expect(day(1)).toBeFocused();
  for (const { x, width, height } of [await calendar.boundingBox()]) {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(360);
    expect(height).toBeLessThanOrEqual(740);
  }
  const { width, height } = await day(1).boundingBox();
  expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);

  await page.keyboard.press('Escape');
  await expect(calendar).toHaveCount(0);
  const field = page.getByRole('button', { name: /^Preferred collection date/ });
  await expect(field).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(day(1)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(day(2)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(calendar).toHaveCount(0);
  await expect(field).toContainText(
    inIndia({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })(inDays(2)).replace(/^(\w+) /, '$1, '),
  );
  await button(page, 'Confirm pledge').press('Enter');
  await expect(page.getByText('Pledged 1 × Rice — thank you!')).toBeVisible();
});

test('a long list starts with a few items, and yours are always there', async ({ openAs }) => {
  const names = Array.from({ length: 14 }, (_, i) => `Item ${String(i + 1).padStart(2, '0')}`);
  const { creator, campaign } = await openApproved(
    openAs, 'Quartermaster', 'Fourteen things for the camp', 'goods-donation',
    { items: names.map((name) => ({ name, needed: 2 })) },
  );
  const page = await openNewcomer(openAs, 'List reader');
  for (const item of names.slice(0, 4)) {
    const sent = await page.request.post(`${API}/goods-donations/campaigns/${campaign.slug}`, {
      data: { items: [{ item, quantity: 2 }], address: 'Delhi', preferredCollectionDate: new Date(Date.now() + 864e5) },
    });
    const { donation } = (await sent.json()).data;
    await creator.request.patch(`${API}/goods-donations/${donation._id}/collect`);
  }
  const rows = need(page, 'Goods').getByRole('heading', { level: 4, name: /^Item/ });
  await open(page, campaign, '?give=Item%2014:1');
  await expect(rows).toHaveText([...names.slice(4, 10), 'Item 14']);
  await expect(quantityOf(page, 'Item 14')).toHaveValue('1');
  await expect(need(page, 'Goods')).toContainText('8 of 28 items received, 29%');

  await button(page, 'Show all 10 items').click();
  await expect(rows).toHaveText(names.slice(4));
  await expect(page.getByText('4 items complete.')).toBeVisible();
  await button(page, 'Show complete items').click();
  await expect(rows).toHaveCount(14);
  await expect(itemRow(page, 'Item 01')).toContainText('Complete');

  // What was chosen stays on the screen while the list is on it
  await itemRow(page, 'Item 05').scrollIntoViewIfNeeded();
  await expect(page.getByText('You are pledging 1 × Item 14')).toBeInViewport();
});

test('all promised, and only the two of them can act on it', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(openAs, 'Miller', 'Rice for the mill', 'goods-donation');
  const donor = await openNewcomer(openAs, 'Whole lot');
  await pledgeRice(donor, campaign, 10);
  const visitor = await openNewcomer(openAs, 'Too late');
  for (const page of [creator, donor, visitor]) {
    await open(page, campaign);
    await expect(page.getByText('All promised. Nothing more to pledge right now.')).toBeVisible();
    await expect(itemRow(page, 'Rice')).toContainText('0 of 10 received, 10 promised');
    await expect(quantityOf(page, 'Rice')).toHaveCount(0);
    await expect(button(page, 'Mark collected')).toHaveCount(page === creator ? 1 : 0);
    await expect(button(page, 'Release')).toHaveCount(page === creator ? 1 : 0);
    await expect(button(page, 'Cancel pledge')).toHaveCount(page === donor ? 1 : 0);
  }
  await itemRow(visitor, 'Rice').scrollIntoViewIfNeeded();
  await expect(itemRow(visitor, 'Rice').locator('.stitch-piece--promised')).toHaveCount(10);
  await expect(creator.getByText('1 to collect, 0 collected, 1 in all')).toBeVisible();
});

test('without a login, wrong quantities are found before it', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Porter', 'Rice for the porters', 'goods-donation',
    { items: [{ name: 'Rice', needed: 10 }, { name: 'Salt', needed: 5, unit: 'packets' }] },
  );
  const page = await openAs();
  // The same as for somebody who is logged in
  for (const visitor of [await openNewcomer(openAs, 'Inside already'), page]) {
    const alerts = visitor.getByRole('alert');
    await open(visitor, campaign);
    await button(visitor, 'Pledge goods').click();
    await expect(alerts).toHaveText('Choose at least one item first.');
    await expect(quantityOf(visitor, 'Rice')).toBeFocused();
    await expect(visitor.getByText(LOGIN_FIRST)).toHaveCount(0);

    await quantityOf(visitor, 'Salt').fill('6');
    await button(visitor, 'Pledge goods').click();
    // At the item and beside the button
    await expect(alerts).toHaveText(Array(2).fill('Only 5 packets Salt still needed.'));
    await expect(quantityOf(visitor, 'Salt')).toBeFocused();
    await expect(visitor).toHaveURL(new RegExp(`${pageOf(campaign)}$`));
    await expect(visitor.getByLabel('Pickup address')).toHaveCount(0);
  }

  // Corrected, it goes on to the login, and back with the right quantity
  await quantityOf(page, 'Salt').fill('5');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText(LOGIN_FIRST)).toBeVisible();
  await button(page, 'Pledge goods').click();
  await expect(page).toHaveURL('/login');
  await submitLogin(page, 'user@example.com');
  await expect(quantityOf(page, 'Salt')).toHaveValue('5');
  await expect(page).toHaveURL(new RegExp(`${pageOf(campaign)}$`));
});

test('without a login, what was chosen comes back after it', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Gatekeeper', 'Rice for the gatehouse', 'community-drive', DRIVE,
  );
  const page = await openAs();
  await open(page, campaign);
  await expect(page.getByText('You', { exact: true })).toHaveCount(0);
  await expect(page.getByText('You, chosen')).toBeHidden();
  await quantityOf(page, 'Rice').fill('3');
  await expect(page.getByText('You, chosen')).toBeVisible();
  await expect(page.getByText(LOGIN_FIRST)).toBeVisible();
  await button(page, 'Pledge goods').click();
  await submitLogin(page, 'user@example.com');
  await expect(quantityOf(page, 'Rice')).toHaveValue('3');
  await expect(page).toHaveURL(new RegExp(`${pageOf(campaign)}$`));

  // Money and joining lead there and back too
  for (const name of ['Donate money', 'Join campaign']) {
    const guest = await openAs();
    await open(guest, campaign);
    await button(guest, name).click();
    await submitLogin(guest, 'user@example.com');
    await expect(guest).toHaveURL(new RegExp(`${pageOf(campaign)}$`));
  }
});

// ── What is special about a campaign ───────────────────────────

test('money only: the amounts are open from the start', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(openAs, 'Saver', 'Money for the well', 'fundraising');
  const page = await openNewcomer(openAs, 'Direct');
  await open(page, campaign);
  await expect(page.getByLabel('Amount in whole rupees')).toBeVisible();
  await expect(button(page, 'Donate money')).toHaveCount(0);
  await expect(page.getByText('Promised, not collected yet')).toHaveCount(0);
  await expect(page.getByText('No gifts yet')).toBeVisible();
  await expect(button(page, '₹5,000')).toHaveCount(0); // more than is needed

  // The last gift: the thank-you comes first, and the focus is on it
  await button(page, '₹1,000').click();
  await button(page, 'Donate ₹1,000').click();
  const thanks = page.getByText('Your donation of ₹1,000 has been verified.');
  await expect(thanks).toBeVisible();
  await expect(page.getByText('Goal reached')).toHaveCount(2); // above the needs and on the card
  await expect(page.getByText('This campaign received everything it asked for.')).toBeVisible();
  await expect(page.getByText('Closed', { exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ has: thanks })).toBeFocused();
  await expect(need(page, 'Money')).toContainText('Complete');
  await expect(need(page, 'Money').getByRole('heading', { name: 'You gave ₹1,000' })).toBeVisible();
  await expect(need(page, 'Money').getByRole('button')).toHaveCount(0);
  await open(creator, campaign);
  await expect(button(creator, 'End campaign')).toHaveCount(0);
});

test('closed early: what came in, and no way to give', async ({ openAs }) => {
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Early closer', 'Shelter for the storks', 'community-drive', DRIVE,
  );
  const donor = await openNewcomer(openAs, 'Before the end');
  await donate(donor, campaign, 250);
  await pledgeRice(donor, campaign, 2);
  await join(donor, campaign);
  await moderate(moderator, campaign, 'close');

  await open(donor, campaign);
  await expect(donor.getByText('This campaign has ended')).toBeVisible();
  await expect(donor.getByText('Thank you to everyone who took part.')).toBeVisible();
  await expect(need(donor, 'Money')).toContainText('₹250 raised of ₹1,000');
  await expect(itemRow(donor, 'Rice')).toContainText('0 of 10 kg received');
  await expect(need(donor, 'Volunteers')).toContainText('1 of 5 places taken');
  await expect(donor.getByRole('main').getByText(/to go|places left/)).toHaveCount(0);
  await expect(quantityOf(donor, 'Rice')).toHaveCount(0);
  await expect(button(donor, 'Donate money')).toHaveCount(0);
  await expect(button(donor, 'Ways to help')).toHaveCount(0);
  // Their own can still be taken back
  await expect(button(donor, 'Cancel pledge')).toBeVisible();
  await expect(button(donor, 'Leave campaign')).toBeVisible();
  await open(creator, campaign);
  await expect(creator.getByText('This campaign has ended')).toBeVisible();
  await expect(button(creator, 'Mark collected')).toBeVisible();
});

test('waiting, under review and rejected, with the reason for its creator', async ({ openAs }) => {
  const { page: creator, campaign } = await openCreator(
    openAs, 'Hopeful', 'Shade for the bus stop', 'community-drive', DRIVE,
  );
  const other = await createCampaign(creator, 'Shade for the playground', 'community-drive', DRIVE);
  const moderator = await openAs('moderator');
  await moderate(moderator, other, 'approve');
  await open(creator, campaign);
  await expect(creator.getByText('Waiting for review')).toBeVisible();
  await expect(creator.getByText('Only you and the moderators can see this campaign.')).toBeVisible();
  await expect(creator.getByText('Pending review')).toBeVisible();
  await open(moderator, campaign);
  await expect(moderator.getByText('Only the organiser and the moderators can see this campaign.')).toBeVisible();

  const REASON = 'The photo shows another place. Please add your own.';
  for (const { shown, action, title, tag } of [
    { shown: campaign, action: 'reject', title: 'This campaign was rejected', tag: 'Rejected' },
    { shown: other, action: 'flag', title: 'A moderator is looking at it again.', tag: 'Under review' },
  ]) {
    await moderate(moderator, shown, action, { reason: REASON });
    await open(creator, shown);
    await expect(creator.getByText(title)).toBeVisible();
    await expect(creator.getByText(REASON)).toBeVisible();
    const edit = creator.getByRole('link', { name: 'Edit campaign' });
    await expect(edit).toHaveCount(action === 'reject' ? 1 : 0);
    await open(moderator, shown);
    await expect(moderator.getByText(title)).toBeVisible();
    await expect(moderator.getByText(tag, { exact: true }).first()).toBeVisible();
    await expect(moderator.getByText(REASON)).toHaveCount(0);
    await expect(moderator.getByRole('link', { name: 'Edit campaign' })).toHaveCount(0);
    for (const page of [creator, moderator]) {
      await expect(page.getByRole('main').getByRole('button', { name: /donate|join|pledge|increase/i })).toHaveCount(0);
    }
  }
});

test('its creator follows it here, and all places can be taken', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Gardener', 'Trees for the promenade', 'community-drive', { ...DRIVE, participantGoal: 1 },
  );
  const helper = await openNewcomer(openAs, 'First hand');
  await join(helper, campaign);
  await creator.setViewportSize({ width: 360, height: 740 });
  await open(creator, campaign);
  await expect(creator.getByText('Everyone who pledges is listed on this page.')).toBeVisible();
  for (const name of ['Donate money', 'Join campaign', 'Increase Rice', 'Ways to help']) {
    await expect(button(creator, name)).toHaveCount(0);
  }

  const late = await openNewcomer(openAs, 'Second hand');
  await open(late, campaign);
  await expect(need(late, 'Volunteers')).toContainText('The only place is taken');
  await expect(late.getByText('A place becomes free when someone leaves.')).toBeVisible();
  await expect(button(late, 'Join campaign')).toHaveCount(0);
  await open(helper, campaign);
  await expect(need(helper, 'Volunteers')).toContainText('including you');
  await button(helper, 'Leave campaign').click();
  await expect(button(late, 'Join campaign')).toBeVisible();
});

// ── The page ───────────────────────────────────────────────────

test('on phones, "Ways to help" leads to what is needed', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Guide', 'Benches for the path', 'community-drive', {
    ...DRIVE, description: 'One line of a longer text.\n'.repeat(30),
    images: ['/uploads/a.png', '/uploads/b.png'],
  });
  const page = await openNewcomer(openAs, 'Walker');
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, campaign);
  const help = button(page, 'Ways to help');
  const heading = page.getByRole('heading', { name: 'What this campaign needs' });
  await expect(help).toBeInViewport({ ratio: 1 });
  await help.click();
  await expect(heading).toBeInViewport();
  await expect(heading).toBeFocused();
  await expect(help).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(help).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 640 });
  await expect(help).toBeHidden();

  // The rest of a long text
  const text = page.getByText('One line of a longer text.');
  const height = async () => (await text.boundingBox()).height;
  const short = await height();
  await button(page, 'Read all').click();
  expect(await height()).toBeGreaterThan(short * 3);
  await button(page, 'Show less').click();
  expect(await height()).toBe(short);
});

test('"Ways to help" stays until what is needed can be seen above it', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Porter', 'Shelves for the seed bank', 'community-drive', {
    ...DRIVE, description: 'One line of a longer text.\n'.repeat(30),
  });
  const page = await openNewcomer(openAs, 'Climber');
  const browser = await page.context().newCDPSession(page);
  const help = button(page, 'Ways to help');
  const needs = page.getByRole('region', { name: 'What this campaign needs' });
  /** Scroll until what is needed starts so far below the top of the bar. */
  const scrollTo = async (distance) => {
    // Also while it is hidden, because its place is always kept
    const bar = await page.locator('button', { hasText: 'Ways to help' })
      .evaluate((one) => one.parentElement.getBoundingClientRect().top);
    await needs.evaluate((one, top) => window.scrollBy(0, one.getBoundingClientRect().top - top), bar + distance);
    await settle(page);
  };

  // Without loading the page again: people also turn their phone
  await page.setViewportSize({ width: 1280, height: 640 });
  await open(page, campaign);
  await expect(help).toBeHidden();
  const heights = {};
  for (const [width, text] of [[360, 16], [320, 16], [360, 32], [320, 32]]) {
    await test.step(`${width}px, text of ${text}px`, async () => {
      await browser.send('Page.setFontSizes', { fontSizes: { standard: text, fixed: 13 } });
      await page.setViewportSize({ width, height: 640 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(help).toBeInViewport({ ratio: 1 });
      heights[text] = await help.evaluate((one) => one.parentElement.offsetHeight);
      await scrollTo(8); // on the screen, but behind the bar
      await expect(help).toBeInViewport({ ratio: 1 });
      await scrollTo(-8); // above it
      await expect(help).toBeHidden();
      await scrollTo(8);
      await expect(help).toBeInViewport({ ratio: 1 });
      await help.click();
      await expect(page.getByRole('heading', { name: 'What this campaign needs' })).toBeFocused();
      await expect(help).toBeHidden();
    });
  }
  expect(heights[32]).toBeGreaterThan(heights[16]);
});

test('leaving the page while "Ways to help" is there causes no error', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Ferrier', 'Ropes for the ferry', 'community-drive', {
    ...DRIVE, description: 'One line of a longer text.\n'.repeat(30),
  });
  const page = await openAs();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // React removes a page first, and stops what belonged to it in a later task.
  // On a busy phone the page is drawn in between. Here that always happens
  await page.addInitScript(() => {
    const { postMessage } = MessagePort.prototype;
    MessagePort.prototype.postMessage = function postLater(...message) {
      requestAnimationFrame(() => requestAnimationFrame(() => postMessage.apply(this, message)));
    };
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, campaign);
  await expect(button(page, 'Ways to help')).toBeInViewport({ ratio: 1 });
  await page.getByRole('link', { name: 'All campaigns' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Campaigns');
  await settle(page);
  expect(errors).toEqual([]);
});

/** Answer with this campaign, but with some of it changed. */
async function changeAnswer(page, { slug }, getChanges) {
  await page.route(`${API}/campaign/${slug}`, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    Object.assign(json.data.campaign, getChanges());
    await route.fulfill({ response, json });
  });
}

test('only a text of more than six lines has "Read all", whatever the size of the text', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Writer', 'A roof for the reading room', 'fundraising');
  const page = await openAs();
  let description;
  await changeAnswer(page, campaign, () => ({ description }));
  const browser = await page.context().newCDPSession(page);
  const text = page.getByText('Line 1 of the text');
  /** How many lines can be seen. The letters are taller than a line. */
  const countLines = () => text.evaluate((box) =>
    Math.round(box.clientHeight / parseFloat(getComputedStyle(box).lineHeight)));

  // The size that somebody has chosen in the settings of their browser
  for (const size of [16, 18, 32]) {
    await browser.send('Page.setFontSizes', { fontSizes: { standard: size, fixed: 13 } });
    for (const count of [1, 6, 7]) {
      await test.step(`${count} lines, text of ${size}px`, async () => {
        description = Array.from({ length: count }, (_, i) => `Line ${i + 1} of the text`).join('\n');
        await open(page, campaign);
        await expect(page.locator('html')).toHaveCSS('font-size', `${size}px`);
        await settle(page);
        expect(await countLines()).toBe(Math.min(count, 6));
        await expect(button(page, 'Read all')).toHaveCount(count > 6 ? 1 : 0);
        if (count <= 6) return;
        await button(page, 'Read all').click();
        expect(await countLines()).toBe(count);
        await button(page, 'Show less').click();
        expect(await countLines()).toBe(6);
        await expect(button(page, 'Read all')).toBeVisible();
      });
    }
  }
  await page.unrouteAll({ behavior: 'wait' });
});

test('who organises it and since when, in one line that never starts with the dot', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Poster', 'New lamps for the lane', 'fundraising');
  const page = await openAs();
  await page.clock.setFixedTime(new Date(Date.parse(campaign.createdAt) + 31 * 864e5));
  let creator;
  await changeAnswer(page, campaign, () => ({ creator }));
  const line = page.getByRole('main').locator('header h1 + p');

  // Is the dot between both parts, or cut off to the left of the page's text?
  const readDot = () => line.evaluate((box) => {
    const [name, posted] = [...box.firstElementChild.children].map((one) => one.getBoundingClientRect());
    const dot = box.querySelector('[aria-hidden]').getBoundingClientRect();
    const start = box.getBoundingClientRect().left;
    if (posted.top < name.bottom - 1) return dot.left >= name.right - 1 ? 'between' : 'wrong';
    const isCut = getComputedStyle(box).overflowX === 'clip' && dot.right <= start + 0.5;
    return isCut && Math.abs(posted.left - start) < 0.5 ? 'gone' : 'wrong';
  });
  const NAMES = {
    Ravi: { 1280: 'between', 360: 'between', 320: 'gone' },
    'Savitribai Phule Education Society': { 1280: 'between', 360: 'gone', 320: 'gone' },
    // One word that is longer than the line
    ['Lamplighter'.repeat(4)]: { 1280: 'between', 360: 'gone', 320: 'gone' },
  };
  for (const [name, expected] of Object.entries(NAMES)) {
    creator = { ...campaign.creator, name };
    await open(page, campaign);
    await expect(line).toHaveText(`Organised by ${name} · Posted about 1 month ago`);
    await expect(line.locator('svg')).toHaveCount(0);
    for (const [width, place] of Object.entries(expected)) {
      await page.setViewportSize({ width: Number(width), height: 800 });
      expect(await readDot(), `${name}, ${width}px`).toBe(place);
    }
  }

  // The full date is still there for whoever wants it
  const time = line.locator('time');
  await expect(time).toHaveText('about 1 month ago');
  await expect(time).toHaveAttribute('datetime', campaign.createdAt);
  await expect(time).toHaveAttribute('title', writeLongDate(campaign.createdAt));

  // The account of the creator was erased
  creator = null;
  await open(page, campaign);
  await expect(line).toHaveText('Posted about 1 month ago');
  await page.unrouteAll({ behavior: 'wait' });
});

for (const [who, type, rows] of [
  ['with volunteers', 'participation', ['When', 'Where to come']], ['without volunteers', 'fundraising', []],
]) {
  test(`the spaces in the header of a campaign ${who}`, async ({ openAs }) => {
    const { campaign } = await openApproved(openAs, 'Spacer', 'Shade for the market', type);
    const page = await openAs();
    await open(page, campaign);
    const header = page.getByRole('main').locator('header');
    await expect(header.getByRole('term')).toHaveText(rows);
    await expect(header.getByText('Delhi', { exact: true })).toHaveCount(1);
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const spaces = await header.locator('h1').evaluate((title) => {
        const boxes = [title];
        for (let i = 0; i < 3; i += 1) boxes.push(boxes[i].nextElementSibling);
        const measure = (all) => all.slice(1).map((one, index) =>
          Math.round(one.getBoundingClientRect().top - all[index].getBoundingClientRect().bottom));
        return { parts: measure(boxes), rows: measure([...title.parentElement.querySelectorAll('dl > div')]) };
      });
      // Title, who and when, the facts, the description
      expect(spaces).toEqual({ parts: [8, 24, 24], rows: rows.length > 0 ? [8] : [] });
    }
  });
}

test('nothing in the header moves when the campaign has loaded', async ({ openAs }) => {
  // The campaign that the bars stand for, with this name. Its text has four lines on
  // a desktop, six on a tablet and more on a phone. That is so on every computer,
  // because no line of it only just fits
  const [long, short] = [
    'This line is too long for a tablet, where it needs two, but it fits on a desktop.',
    'This fits on a tablet, but it needs two on a phone.',
  ];
  const { campaign } = await openApproved(openAs, 'Firstname Lastname', 'Reed boats', 'participation', {
    description: [long, short, long, short].join('\n'),
  });
  const page = await openAs();
  await page.clock.setFixedTime(new Date(Date.parse(campaign.createdAt) + 31 * 864e5));
  let answer;
  await page.route(`${API}/campaign/${campaign.slug}`, async (route) => {
    await new Promise((resolve) => { answer = resolve; });
    await route.continue();
  });
  /** The top and the height of each part, from the line above the title to the photo. */
  const measure = (parts) => parts.evaluateAll((all) => all.map((one) => {
    const { top, height } = one.getBoundingClientRect();
    return [Math.round(top + window.scrollY), Math.round(height)];
  }));
  const main = page.getByRole('main');
  // Where letters are wider, a wider window needs a second line for who and when too
  for (const [width, isWide] of [[1280], [820], [820, true], [768], [768, true], [360]]) {
    await test.step(`${width}px${isWide ? ', wider letters' : ''}`, async () => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(pageOf(campaign));
      const loading = main.locator('.appears-late').first();
      await expect(loading.locator('[data-slot=skeleton]').first()).toBeVisible();
      if (isWide) await widenLetters(page);
      await settle(page);
      const before = await measure(loading.locator('> div:first-child > *, > :last-child'));
      answer();
      await expect(page.getByRole('heading', { name: 'What this campaign needs' })).toBeVisible();
      const header = main.locator('header');
      // This campaign's photo doesn't exist. What takes its place comes a
      // moment later, and has to be there before it is measured
      await expect(header.locator('> img')).toHaveCount(0);
      const after = await measure(header.locator(
        '> div:first-child > :not(div), > div:first-child > div > p, > :last-child',
      ));
      expect(after).toEqual(before);
    });
  }

  // The bars fit on a phone with large text too
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 13 } });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(pageOf(campaign));
  await expect(main.locator('[data-slot=skeleton]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  answer();
  await page.unrouteAll({ behavior: 'wait' });
});

test('photos open larger, with keys, buttons and swipes', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Snapper', 'A wall for the painters', 'participation', {
    images: ['a', 'b', 'c'].map((name) => `/uploads/${name}.png`),
  });
  const page = await openAs();
  await open(page, campaign);
  const photos = need(page, 'Photos').getByRole('button');
  await expect(photos).toHaveCount(3);
  await photos.nth(1).click();
  const viewer = page.getByRole('dialog', { name: 'Photos' });
  await expect(viewer).toContainText('Photo 2 of 3');
  await expect(viewer.locator(':focus')).toHaveCount(1); // one frame later
  await page.keyboard.press('ArrowRight');
  await expect(viewer).toContainText('Photo 3 of 3');
  await page.keyboard.press('ArrowRight');
  await expect(viewer).toContainText('Photo 3 of 3');
  await expect(viewer.getByRole('button', { name: 'Next' })).toBeDisabled();
  await viewer.getByRole('button', { name: 'Previous' }).click();
  await expect(viewer).toContainText('Photo 2 of 3');
  await viewer.locator('.touch-pan-y').evaluate((box) => {
    const touch = (type, x) => {
      const at = new Touch({ identifier: 1, target: box, clientX: x, clientY: 200 });
      box.dispatchEvent(new TouchEvent(type, {
        bubbles: true, touches: type === 'touchstart' ? [at] : [], changedTouches: [at],
      }));
    };
    touch('touchstart', 100);
    touch('touchend', 300);
  });
  await expect(viewer).toContainText('Photo 1 of 3');
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(photos.nth(1)).toBeFocused();
});

test('berry is only for main buttons, your stitches and the focus', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Dyer', 'Colours for the weavers', 'community-drive', DRIVE,
  );
  const page = await openNewcomer(openAs, 'Weaver');
  await donate(page, campaign, 100);
  await pledgeRice(page, campaign, 1);
  await open(page, campaign);
  await button(page, 'Donate money').click();
  await button(page, '₹500').click();
  await fillPledge(page, { Rice: 2 });
  await page.getByRole('heading', { level: 1 }).click(); // so nothing has the focus

  for (const isDark of [false, true]) {
    await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), isDark);
    await page.waitForTimeout(300); // the colours of the buttons fade
    expect(await findStray(page)).toEqual(NOTHING_STRAY);
  }
  const main = page.getByRole('main').locator('.bg-primary');
  await expect(main).not.toHaveCount(0);
});
