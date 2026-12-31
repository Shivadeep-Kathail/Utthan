import {
  donate, DRIVE, expect, moderate, openApproved, openNewcomer, pledgeRice, test,
} from './helpers.js';

// The card "Your donations" on the campaign page. What the server answers is
// real, except for the dates and refunds: nothing on the site makes a refund.

const GOAL = 50000;
const pageOf = ({ slug }) => `/campaigns/${slug}`;
const need = (page, name) => page.getByRole('region', { name, exact: true });
// Not by its role, because an open dialog hides the page from that
const track = (page) => page.locator('ol[aria-label="Your donations"]');
const points = (page) => track(page).locator('li');
const card = (page) => track(page).locator('xpath=ancestor::div[contains(@class, "rounded-xl")]');

const open = async (page, campaign) => {
  await page.goto(pageOf(campaign));
  await expect(page.getByRole('heading', { name: 'What this campaign needs' })).toBeVisible();
};

/** Change the visitor's donations before the page gets them, oldest first. */
const changeDonations = (page, change) =>
  page.route('**/api/donations/me', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.donations.reverse().forEach(change);
    json.data.donations.reverse();
    await route.fulfill({ response, json });
  });

/** On 1 December, 2 December, and so on, in every time zone of the computer. */
const onDay = (i) => new Date(Date.UTC(2026, 11, i + 1, 12)).toISOString();

/**
 * The card at both widths and in both themes: everything inside it, nothing on
 * top of something else, beside each other or below each other, and no berry.
 */
async function checkLooks(page) {
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const isDark of [false, true]) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), isDark);
      await page.waitForTimeout(250);
      const look = await card(page).evaluate((box) => {
        const sample = document.body.appendChild(document.createElement('i'));
        sample.style.color = 'var(--primary)';
        const berry = getComputedStyle(sample).color;
        sample.remove();
        const frame = box.getBoundingClientRect();
        const all = [...box.querySelectorAll('*')];
        const texts = [...box.querySelectorAll('h4, p, li span:not(:has(svg))')]
          .map((one) => {
            // As wide as the words, and as high as the lines
            const range = document.createRange();
            range.selectNodeContents(one);
            const { left, right } = range.getBoundingClientRect();
            const { top, bottom } = one.getBoundingClientRect();
            return { left, right, top, bottom };
          });
        return {
          outside: all.filter((one) => {
            const { left, right, bottom } = one.getBoundingClientRect();
            return left < frame.left || right > frame.right || bottom > frame.bottom;
          }).length,
          overlaps: texts.filter((one, i) =>
            texts.some((other, j) =>
              j > i && one.left < other.right - 1 && other.left < one.right - 1 &&
              one.top < other.bottom - 1 && other.top < one.bottom - 1)).length,
          berry: [box, ...all].filter((one) => {
            const { color, backgroundColor, borderTopColor, borderTopWidth } = getComputedStyle(one);
            const line = getComputedStyle(one, '::before').backgroundColor;
            return [color, backgroundColor, line, borderTopWidth !== '0px' && borderTopColor].includes(berry);
          }).length,
          stitches: box.querySelectorAll('[class*="stitch"], [role="progressbar"]').length,
          tops: new Set([...box.querySelectorAll('li')].map((one) => Math.round(one.getBoundingClientRect().top))).size,
          count: box.querySelectorAll('li').length,
        };
      });
      expect(look, `${width}px, ${isDark ? 'dark' : 'light'}`).toEqual({
        ...look, outside: 0, overlaps: 0, berry: 0, stitches: 0,
        tops: width === 360 ? look.count : 1,
      });
    }
  }
}

test('one donation: its amount, its day and what is still to go', async ({ openAs }) => {
  const { campaign, moderator } = await openApproved(
    openAs, 'Planner', 'A roof for the reading room', 'fundraising', { amountNeeded: GOAL },
  );
  await donate(moderator, campaign, 5000);
  const page = await openNewcomer(openAs, 'First timer');
  await donate(page, campaign, 2500);
  await changeDonations(page, (one) => {
    one.paidAt = onDay(4);
    one.createdAt = onDay(1);
  });
  await open(page, campaign);
  await expect(card(page).getByRole('heading', { name: 'You gave ₹2,500', level: 4 })).toBeVisible();
  await expect(card(page)).toContainText('5% of the goal');
  await expect(points(page)).toHaveText(['₹2,5005 Dec 2026', 'Goal ₹50,000₹42,500 to go']);
  // Reached points have a check, and the goal is an empty circle
  await expect(points(page).nth(0).locator('svg')).toHaveCount(1);
  await expect(points(page).nth(1).locator('svg')).toHaveCount(0);
  await checkLooks(page);

  // It is said once on the screen, and by the track for screen readers
  await expect(need(page, 'Money').getByText(/You gave/)).toHaveCount(1);
  await expect(need(page, 'Money').getByRole('progressbar')).toHaveAttribute(
    'aria-valuetext', '₹7,500 raised including ₹2,500 from you, ₹42,500 to go, of ₹50,000',
  );
});

test('five donations: the last two, and the others together', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Collector', 'Desks for the reading room', 'fundraising', { amountNeeded: GOAL },
  );
  const page = await openNewcomer(openAs, 'Regular');
  for (const amount of [200, 300, 700]) await donate(page, campaign, amount);
  await changeDonations(page, (one, i) => {
    // One without the day it was paid
    if (i === 1) {
      delete one.paidAt;
      one.createdAt = onDay(i);
    } else {
      one.paidAt = onDay(i);
    }
  });
  await open(page, campaign);
  // Three still have a point each
  await expect(points(page)).toHaveText([
    '₹2001 Dec 2026', '₹3002 Dec 2026', '₹7003 Dec 2026', 'Goal ₹50,000₹48,800 to go',
  ]);
  await checkLooks(page);

  for (const amount of [500, 800]) await donate(page, campaign, amount);
  await open(page, campaign);
  await expect(card(page).getByRole('heading')).toHaveText('You gave ₹2,500');
  await expect(points(page)).toHaveText([
    '3 earlier gifts, ₹1,200', '₹5004 Dec 2026', '₹8005 Dec 2026', 'Goal ₹50,000₹47,500 to go',
  ]);
  await checkLooks(page);
});

test('a refund is shown, but not counted', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Cashier', 'Lamps for the long evenings', 'fundraising', { amountNeeded: GOAL },
  );
  const page = await openNewcomer(openAs, 'Undecided');
  for (const amount of [500, 2000, 1000]) await donate(page, campaign, amount);
  const refunded = new Set([2000]);
  await changeDonations(page, (one, i) => {
    one.paidAt = onDay(i);
    if (refunded.has(one.amount)) one.status = 'refunded';
  });
  await open(page, campaign);
  await expect(card(page).getByRole('heading')).toHaveText('You gave ₹1,500');
  await expect(card(page)).toContainText('3% of the goal');
  await expect(points(page)).toHaveText([
    '₹5001 Dec 2026', '₹2,000Refunded', '₹1,0003 Dec 2026', 'Goal ₹50,000₹46,500 to go',
  ]);
  await expect(points(page).nth(1).locator('.lucide-x')).toHaveCount(1);
  await expect(need(page, 'Money').getByRole('progressbar')).toHaveAttribute(
    'aria-valuetext', /including ₹1,500 from you/,
  );
  await checkLooks(page);

  // Among the earlier ones it isn't counted either
  for (const amount of [100, 300]) await donate(page, campaign, amount);
  await open(page, campaign);
  await expect(points(page).first()).toHaveText('2 earlier gifts, ₹1,5001 more refunded');
  await expect(card(page).getByRole('heading')).toHaveText('You gave ₹1,900');

  // Nothing is left
  [500, 1000, 100, 300].forEach((amount) => refunded.add(amount));
  await open(page, campaign);
  await expect(card(page).getByRole('heading')).toHaveText('Your donations were refunded');
  await expect(points(page)).toHaveText([
    '3 earlier giftsRefunded', '₹100Refunded', '₹300Refunded', 'Goal ₹50,000₹46,100 to go',
  ]);
  await expect(page.locator('.stitch-track .stitch-piece--mine')).toHaveCount(0);
  await checkLooks(page);
});

test('a new donation gets its point when it is confirmed, up to the goal', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Finisher', 'The last row of tiles', 'community-drive', DRIVE);
  const page = await openNewcomer(openAs, 'Closer');
  const today = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format();
  await open(page, campaign);
  await expect(track(page)).toHaveCount(0);

  let release;
  await page.route('**/verify-payment', async (route) => {
    await new Promise((resolve) => { release = resolve; });
    await route.continue();
  });
  const give = async (amount) => {
    await page.getByRole('button', { name: amount, exact: true }).click();
    await page.getByRole('button', { name: `Donate ${amount}`, exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Confirming your payment' })).toBeVisible();
    await page.waitForTimeout(300);
  };

  await page.getByRole('button', { name: 'Donate money' }).click();
  await give('₹500');
  await expect(track(page)).toHaveCount(0);
  release();
  await expect(card(page).getByRole('heading')).toHaveText('You gave ₹500');
  await expect(card(page)).toContainText('50% of the goal');
  await expect(points(page)).toHaveText([`₹500${today}`, 'Goal ₹1,000₹500 to go']);
  await expect(page.getByText('Your donation of ₹500 has been verified.')).toBeVisible();

  await expect(page.getByRole('button', { name: /^Donate$/ })).toBeVisible();
  await give('₹500');
  await expect(points(page)).toHaveCount(2);
  release();
  await expect(points(page)).toHaveText([`₹500${today}`, `₹500${today}`, 'Goal reached₹1,000']);
  await expect(card(page).getByRole('heading')).toHaveText('You gave ₹1,000');
  await expect(card(page)).toContainText('100% of the goal');
  await expect(points(page).last().locator('.lucide-check')).toHaveCount(1);
  await checkLooks(page);
});

test('after an early end nothing is to go any more', async ({ openAs }) => {
  const { campaign, moderator } = await openApproved(
    openAs, 'Leaver', 'Half a playground', 'fundraising', { amountNeeded: 5_000_000 },
  );
  const page = await openNewcomer(openAs, 'Small giver');
  await donate(page, campaign, 1);
  await moderate(moderator, campaign, 'close');
  await open(page, campaign);
  await expect(card(page).getByRole('heading')).toHaveText('You gave ₹1');
  await expect(card(page)).toContainText('less than 1% of the goal');
  await expect(points(page).last()).toHaveText('Goal ₹50,00,000₹1 raised');
  await checkLooks(page);
});

test('no card without a paid donation, a login, or on your own campaign', async ({ openAs }) => {
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Owner', 'Chairs for the hall', 'community-drive', DRIVE,
  );
  await donate(moderator, campaign, 100);
  const page = await openNewcomer(openAs, 'Onlooker');
  await donate(page, campaign, 200);
  await changeDonations(page, (one) => { one.status = 'created'; });
  const visitor = await openAs();

  for (const each of [page, visitor, creator]) {
    const isLoaded = each === page
      ? each.waitForResponse('**/api/donations/me') : Promise.resolve();
    await open(each, campaign);
    await isLoaded;
    await each.waitForTimeout(300);
    for (const width of [360, 1280]) {
      await each.setViewportSize({ width, height: 800 });
      await expect(track(each)).toHaveCount(0);
      await expect(each.getByText(/You gave/)).toHaveCount(0);
    }
  }
  await page.unroute('**/api/donations/me');
  await changeDonations(page, (one) => { one.status = 'failed'; });
  const answer = page.waitForResponse('**/api/donations/me');
  await open(page, campaign);
  await answer;
  await page.waitForTimeout(300);
  await expect(track(page)).toHaveCount(0);
});

test('the donate box and the card stand on the columns of the row above', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Mason', 'Bricks for the last wall', 'community-drive', { ...DRIVE, amountNeeded: GOAL },
  );
  const page = await openNewcomer(openAs, 'Leveller');
  for (const each of [1000, 1500]) await donate(page, campaign, each);
  const money = need(page, 'Money');
  const form = money.locator('form');
  const box = form.locator('..');
  const amount = page.getByLabel('Amount in whole rupees');
  const control = form.locator('div:has(> div > input)');
  const presets = page.getByRole('group', { name: 'Usual amounts' }).getByRole('button');
  const submit = form.getByRole('button', { name: /^Donate/ });
  const sides = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    return { left: x, right: x + width, top: y, bottom: y + height, width, height };
  };

  for (const width of [360, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, campaign);
    await page.getByRole('button', { name: 'Donate money' }).click();
    await page.waitForTimeout(300); // until it is open
    const [outside, inside, field, first, last, button, given] = await Promise.all(
      [box, form, control, presets.first(), presets.last(), submit, card(page)].map(sides),
    );

    // From one side of the box to the other, and the card has the same sides
    expect(button.right).toBeCloseTo(inside.right, 0);
    expect(given.left).toBeCloseTo(outside.left, 0);
    expect(given.right).toBeCloseTo(outside.right, 0);
    // One control, large enough for a finger. On phones the amounts are below
    expect(first.height).toBeGreaterThanOrEqual(44);
    expect(first.width).toBeGreaterThanOrEqual(44);
    expect(last.right).toBeLessThanOrEqual(field.right);
    expect(last.bottom).toBeLessThanOrEqual(field.bottom);
    if (width === 360) {
      expect(field.right).toBeCloseTo(inside.right, 0);
      expect(button.top).toBeGreaterThan(field.bottom);
    } else {
      expect(button.top).toBeCloseTo(field.top, 0);
      expect(button.bottom).toBeCloseTo(field.bottom, 0);
    }
    if (width >= 1024) {
      const [stitch, one, two, goal] = await Promise.all([
        money.locator('.stitch').first(), points(page).nth(0), points(page).nth(1), points(page).nth(2),
      ].map(sides));
      expect(field.left).toBeCloseTo(stitch.left, 0);
      expect(one.left).toBeCloseTo(stitch.left, 0);
      // The gifts are together, and the goal is at the other end
      expect(two.left - one.left).toBeLessThan(200);
      expect(goal.left - two.left).toBeGreaterThan(300);
      expect(goal.right).toBeCloseTo(inside.right, 0);
    }

    // No small arrows. Whatever the line below it says, the box stays as high
    await expect(amount).toHaveAttribute('type', 'text');
    await expect(amount).toHaveAccessibleDescription(
      'Any amount from ₹1 Demo: no real money is taken. You pay in the Razorpay window that opens next.',
    );
    await amount.fill(String(GOAL * 2));
    await expect(form.getByRole('alert')).toHaveText('This campaign only needs ₹47,500 more.');
    expect((await sides(box)).height).toBeCloseTo(outside.height, 0);
    await presets.nth(1).click();
    await expect(presets.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(form.getByText('You will have given ₹3,000, 6% of the goal.')).toBeVisible();
    expect((await sides(box)).height).toBeCloseTo(outside.height, 0);
  }
});

test('its points are those of a pledge', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Twin', 'Two of a kind', 'community-drive', DRIVE,
  );
  const page = await openNewcomer(openAs, 'Both');
  await donate(page, campaign, 200);
  await pledgeRice(page, campaign, 2);
  await open(page, campaign);
  await expect(page.getByRole('list', { name: 'Your donations' })).toBeVisible();
  const pledge = page.getByRole('list', { name: 'Where this pledge is' });
  const looks = (list, i) =>
    list.getByRole('listitem').nth(i).locator('span').evaluateAll((spans) =>
      spans.slice(0, 3).map((one) => {
        const { width, height, borderRadius, borderTopWidth, borderTopColor, backgroundColor, color, fontSize, fontWeight, lineHeight } = getComputedStyle(one);
        return one.querySelector('svg') || one.matches('.rounded-full')
          ? { width, height, borderRadius, borderTopWidth, borderTopColor, backgroundColor }
          : { color, fontSize, fontWeight, lineHeight };
      }));
  for (const isDark of [false, true]) {
    await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), isDark);
    await page.waitForTimeout(250);
    expect(await looks(track(page), 0)).toEqual(await looks(pledge, 0));
    expect(await looks(track(page), 1)).toEqual(await looks(pledge, 2)); // not reached
  }
});
