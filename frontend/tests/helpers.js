import { createHmac, randomUUID } from 'node:crypto';
import { expect, test as base } from 'playwright/test';
import fakeGoogle from '../../backend/tests/fakeGoogle.js';

// The accounts made by backend/tests/browserServer.js
const PASSWORD = 'Password123';
const API = 'http://localhost:8090/api';
// Those of playwright.config.js. Not your own site, which is on localhost too
const OWN = [8090, 8092, 8093].map((port) => `http://localhost:${port}`);

const sign = (text) =>
  createHmac('sha256', 'test-key-secret').update(text).digest('hex');

/** Stands in for Razorpay's payment window: it pays at once. */
const FAKE_RAZORPAY = `
  window.Razorpay = function (options) {
    this.on = () => {};
    this.open = async () => {
      const razorpay_order_id = options.order_id;
      const razorpay_payment_id = 'pay_' + razorpay_order_id;
      const razorpay_signature = await window.signPayment(
        razorpay_order_id + '|' + razorpay_payment_id,
      );
      options.handler({
        razorpay_order_id, razorpay_payment_id, razorpay_signature,
      });
    };
  };`;

/** Stands in for Google's button: whoever clicks it has chosen an account. */
const FAKE_GOOGLE = `
  let options;
  window.google = { accounts: { id: {
    initialize(given) {
      if (options) console.error('Google was set up twice');
      options = given;
    },
    renderButton(parent, { width, theme }) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Continue with Google';
      button.dataset.theme = theme;
      // Like Google's, it never gets smaller by itself
      button.style.cssText = 'flex: none; height: 40px; width: ' + width + 'px';
      button.onclick = async () => {
        const credential = await window.chooseGoogleAccount(options.client_id);
        options.callback({ credential });
      };
      parent.append(button);
    },
  } } };`;

/**
 * The account that this window chooses at Google. `fields` replace what Google
 * says about it.
 */
export function chooseGoogleAccount(page, email, fields = {}) {
  page.context().googleAccount = { sub: email, email, name: 'Gita', ...fields };
}

/**
 * What the address search finds, as [address, lng, lat, city]. Otherwise it is
 * "Nagpur, India", from backend/tests/fakeAddressSearch.js.
 */
export const findPlaces = (page, getPlaces) =>
  page.route('**/api/places/search', (route) => {
    const places = getPlaces(route.request().postDataJSON().text)
      .map(([address, lng, lat, city = address], id) => ({ id: `${id}`, address, city, lng, lat }));
    return route.fulfill({ json: { status: 'success', results: places.length, data: { places } } });
  });

/**
 * Wait until the page is drawn with its new sizes. With less motion everything
 * has a transition of 0.01ms (index.css), so a part gets its new place a few
 * frames later. A test can be faster than that, and would measure the old one.
 *
 * The end of one transition can start the next ones, in the parts inside. So
 * nothing may change for five frames in a row.
 */
export const settle = (page) =>
  page.evaluate(async () => {
    for (let still = 0; still < 5; still += 1) {
      await new Promise((done) => { requestAnimationFrame(done); });
      if (document.getAnimations().some((one) => one instanceof CSSTransition)) still = -1;
    }
  });

/**
 * Make every letter on the page a little wider, until it is loaded again. Not all
 * computers draw a text equally wide: on Linux, each letter gets whole pixels, and
 * a line that just fits on a Mac is too long. This is about as much.
 */
export const widenLetters = (page) =>
  page.evaluate(() => { document.documentElement.style.letterSpacing = '0.2px'; });

/**
 * Wait until the animation from one page to the next is over. The browser
 * reports an error when somebody goes back while it still runs.
 */
export const pageAnimationEnds = (page) =>
  page.waitForFunction(() => document.activeViewTransition === null);

/** What can be seen of a control with a few options, and of its options. */
export const readLook = (control) => control.evaluate((box) => {
  const line = getComputedStyle(box, '::after');
  const look = (option) => {
    const style = getComputedStyle(option);
    return ['height', 'color', 'backgroundColor', 'fontSize', 'fontWeight', 'paddingLeft',
      'paddingRight', 'columnGap', 'borderTopWidth', 'boxShadow'].map((name) => style[name]);
  };
  const isChosen = (option) => option.matches('[aria-pressed="true"], [aria-selected="true"]');
  const options = [...box.children];
  return {
    line: [line.borderTopWidth, line.borderTopColor, line.borderTopLeftRadius, line.inset],
    chosen: look(options.find(isChosen)),
    // Without the first and the last, which are rounded
    other: look(options.slice(1, -1).find((option) => !isChosen(option))),
    corners: [options[0], options.at(-1)].map((option) => getComputedStyle(option).borderRadius),
  };
});

/**
 * Gives a test `openAs(name)`: a new browser window with that person logged
 * in, or logged out without a name. `options` are those of the browser, such as
 * its time zone. A test also fails when a page crashes or reports an error.
 */
export const test = base.extend({
  openAs: async ({ browser, baseURL }, provide) => {
    const problems = [];
    const contexts = [];

    await provide(async (name, options) => {
      const context = await browser.newContext({ baseURL, ...options });
      contexts.push(context);
      // Nothing may leave this computer, or reach your own site
      await context.route(
        (url) => !OWN.includes(url.origin),
        (route) => {
          const url = route.request().url();
          if (url.includes('checkout.razorpay.com')) {
            return route.fulfill({
              contentType: 'text/javascript',
              body: FAKE_RAZORPAY,
            });
          }
          if (url === 'https://accounts.google.com/gsi/client') {
            return route.fulfill({
              contentType: 'text/javascript',
              body: FAKE_GOOGLE,
            });
          }
          // Uploads go to backend/tests/fakeCloudinary.js. What it gave an
          // address can be opened, always as the same picture
          if (url.startsWith('https://res.cloudinary.com/test-cloud/')) {
            return route.fulfill({ contentType: PHOTO.mimeType, body: PHOTO.buffer });
          }
          return route.abort();
        },
      );
      await context.exposeFunction('signPayment', sign);
      await context.exposeFunction('chooseGoogleAccount', (aud) =>
        fakeGoogle.signLogin({ aud, ...context.googleAccount }),
      );

      const page = await context.newPage();
      const setSize = page.setViewportSize.bind(page);
      page.setViewportSize = async (size) => {
        await setSize(size);
        await settle(page);
      };
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        const isOwn = !message.text().startsWith('Failed to load resource');
        if (message.type() === 'error' && isOwn) problems.push(message.text());
      });

      if (name) await logIn(page, `${name}@example.com`);
      return page;
    });

    // They would stay open, and slow down the tests after this one
    await Promise.all(contexts.map((context) => context.close()));
    expect(problems).toEqual([]);
  },
});

/** Fill in and send the login form that is on the screen. */
export async function submitLogin(page, email) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('main').getByRole('button', { name: /log in/i }).click();
  await expect(page).not.toHaveURL(/login/);
}

export async function logIn(page, email) {
  await page.goto('/login');
  await submitLogin(page, email);
}

/**
 * The list with the campaigns of browserServer.js first, however many the
 * tests have added.
 */
export const OLDEST_FIRST = '/campaigns?sort=createdAt';

export async function openCampaign(page, title) {
  await page.goto(OLDEST_FIRST);
  await page.getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

const TYPES = {
  fundraising: {
    amountNeeded: 1000,
    payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
  },
  participation: { participantGoal: 5 },
  'goods-donation': { items: [{ name: 'Rice', needed: 10 }] },
};

/**
 * Writes a moment as a date or time in India: inIndia({ month: 'short' })(moment).
 *
 * The browser is in India (playwright.config.js), but the computer that runs the
 * tests can be anywhere. Until 5:30 am in India it is still yesterday in UTC, as
 * on GitHub, and on 1 January even last year. So a test never asks the computer's
 * own clock for the day or the year, but uses these.
 */
export const inIndia = (options, locale = 'en-GB') => (moment) =>
  new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Kolkata', ...options }).format(new Date(moment));
/** 1 Jan 2027 */
export const writeDate = inIndia({ day: 'numeric', month: 'short', year: 'numeric' });
/** 1 January 2027 */
export const writeLongDate = inIndia({ day: 'numeric', month: 'long', year: 'numeric' });
/** Fri, 1 Jan 2027 */
export const writeDay = inIndia({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** 2027-01-01, as findDay needs it */
export const toDay = inIndia({}, 'en-CA');
/** The same, so many days from now. */
export const inDays = (days) => toDay(Date.now() + days * 864e5);

/**
 * The dates of an event that starts in so many days, and how many days it
 * covers. With a negative `start` it has started or is over, see setEvent.
 */
export const makeEvent = ({ start = 7, days = 1, from = '10:00', to = '13:00' } = {}) => ({
  eventStart: `${inDays(start)}T${from}:00+05:30`,
  eventEnd: `${inDays(start + days - 1)}T${to}:00+05:30`,
});

/**
 * Give a campaign dates that the server would refuse, because they have passed.
 * With `{}` it has none, like campaigns from before there were dates.
 */
export async function setEvent(page, { slug }, event) {
  const res = await page.request.put(`${API.replace('/api', '')}/test/event/${slug}`, { data: event });
  expect(res.status()).toBe(200);
}

/** Create a campaign as the person logged in on this page. Returns it. */
export async function createCampaign(page, title, type, fields = {}) {
  const created = await page.request.post(`${API}/campaign`, {
    data: {
      title,
      description: 'A description that is long enough. '.repeat(3),
      type,
      category: 'education',
      coverImage: '/uploads/cover.png',
      location: { type: 'Point', coordinates: [77.2, 28.6], address: 'Delhi' },
      ...TYPES[type],
      // Whoever asks for people says when
      ...((TYPES[type]?.participantGoal || fields.participantGoal) && makeEvent()),
      ...fields,
    },
  });
  expect(created.status()).toBe(201);
  return (await created.json()).data.campaign;
}

export const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==',
    'base64',
  ),
};

/** The address of a photo that was uploaded, see backend/tests/fakeCloudinary.js. */
export const UPLOADED =
  /^https:\/\/res\.cloudinary\.com\/test-cloud\/image\/upload\/v\d+\/utthan-test\/[\w-]+\.png$/;

/** Upload a photo as the person logged in on this page. Returns its address. */
export async function uploadPhoto(page) {
  const res = await page.request.post(`${API}/upload`, { multipart: { image: PHOTO } });
  expect(res.status()).toBe(200);
  return (await res.json()).data.url;
}

/** Open the page for a new campaign and fill in its first step. */
export async function fillStory(
  page, title, description = 'A description that is long enough. '.repeat(3),
) {
  await page.goto('/create-campaign');
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Description').fill(description);
  await page.getByLabel('Category').click();
  await page.getByRole('option', { name: 'Education' }).click();
}

/** Go to the next step for a new campaign. */
export async function goNext(page, heading) {
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: heading })).toBeFocused();
}

/** The checkbox for 'Money', 'Goods' or 'Volunteers'. */
export const needBox = (page, name) =>
  page.getByRole('group', { name: 'Choose one or more' }).getByRole('checkbox', { name });

/**
 * A field for a whole number takes digits only, and nothing but typing changes
 * it. The page has to be long enough to scroll with the field in view.
 */
export async function expectOnlyDigits(page, field) {
  await field.fill('');
  await field.pressSequentially('1a0-00.e00');
  await expect(field).toHaveValue('100000');

  // The wheel moves the page, also while the field has the focus
  await field.scrollIntoViewIfNeeded();
  await field.hover();
  await expect(field).toBeFocused();
  const top = () => page.evaluate(() => window.scrollY);
  for (const down of [250, -250]) {
    const before = await top();
    await page.mouse.wheel(0, down);
    await expect.poll(async () => Math.sign(await top() - before)).toBe(Math.sign(down));
    await expect(field).toHaveValue('100000');
  }
  await field.press('ArrowUp');
  await field.press('ArrowDown');
  await field.press('ArrowDown');
  await expect(field).toHaveValue('100000');

  // In the middle, where the cursor has to stay
  for (let i = 0; i < 5; i += 1) await field.press('ArrowLeft');
  await field.pressSequentially('.x25');
  await expect(field).toHaveValue('12500000');

  // All at once, as when it is pasted. Paise don't become rupees
  for (const [text, value] of [['1,00,000', '100000'], ['₹ 2,500.50', '2500'], ['Rs. 750/-', '750'], ['ten', '']]) {
    await field.fill('');
    await page.keyboard.insertText(text);
    await expect(field).toHaveValue(value);
  }
}

/** The second step, for a campaign that asks for money. */
export async function fillMoney(page) {
  await needBox(page, 'Money').check();
  await page.getByLabel('How much do you need?').fill('500');
  await page.getByLabel('UPI ID').fill('creator@testbank');
}

/**
 * The rest of the second step, for a campaign that asks for people. With a
 * `lastDay` it lasts several days.
 */
export async function fillEvent(page, { day = inDays(7), lastDay, from = '10:00', to = '13:00' } = {}) {
  if (lastDay) await page.getByLabel('It lasts several days or repeats').check();
  await (await findDay(page, day, lastDay ? 'First day' : 'Date')).click();
  if (lastDay) await (await findDay(page, lastDay, 'Last day')).click();
  await page.getByLabel('Starts at').fill(from);
  await page.getByLabel('Ends at').fill(to);
}

async function fillPlace(page) {
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await page.getByLabel('Address').fill('Nagpur');
  await page.getByLabel('Address').press('Enter');
  await page.getByRole('button', { name: 'Nagpur, India' }).click();
}

/**
 * Go on from the first step to the one to check everything. `fillNeeds` is for
 * the second step, which asks for money otherwise.
 */
export async function finishSteps(page, fillNeeds = fillMoney) {
  await goNext(page, 'What you need');
  await fillNeeds(page);
  await goNext(page, 'Place and photos');
  await fillPlace(page);
  await goNext(page, 'Check and send');
}

/** Fill in all steps for a new campaign, up to the one to check it. */
export async function fillNewCampaign(page, title, { description, fillNeeds } = {}) {
  await fillStory(page, title, description);
  await finishSteps(page, fillNeeds);
}

/** Send it from the last step, and open its page. */
export async function sendCampaign(page) {
  await page.getByRole('button', { name: 'Send for review' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waiting for review');
  await page.getByRole('link', { name: 'See your campaign' }).click();
}

/** Your initials in the header. They are only there while somebody is logged in. */
export const accountButton = (page) => page.getByRole('button', { name: /^Account of/ });

/** Open the menu under it and press 'Dashboard', 'Profile', 'Admin' or 'Log out'. */
export async function chooseInAccount(page, name) {
  await accountButton(page).click();
  const role = name === 'Log out' ? 'button' : 'link';
  await page.getByRole('dialog', { name: 'Account' }).getByRole(role, { name }).click();
}

/** One of the things behind "…" at a campaign on the dashboard: 'Edit campaign'. */
export async function chooseInMenu(page, title, name) {
  await page.getByRole('button', { name: `More for ${title}` }).click();
  await page.getByRole('menuitem', { name }).click();
}

/** One of the buttons above a list of campaigns: 'Goods Donation', or on a computer also 'All'. */
export const typeButton = (page, name) =>
  page.getByRole('group', { name: 'Type' }).getByRole('button', { name });

/** Sign up someone only this test uses, and open the website as them. For `options` see openAs. */
export async function openNewcomer(openAs, name, options) {
  const page = await openAs(undefined, options);
  // The page shares the cookie, so this also logs them in
  const signedUp = await page.request.post(`${API}/users/signup`, {
    data: {
      name,
      email: `${randomUUID()}@example.com`,
      password: PASSWORD,
      passwordConfirm: PASSWORD,
    },
  });
  expect(signedUp.status()).toBe(201);
  await page.goto('/');
  return page;
}

/** The same, with a campaign of theirs that is waiting for review. */
export async function openCreator(
  openAs, name, title, type = 'participation', fields = {},
) {
  const page = await openNewcomer(openAs, name);
  const campaign = await createCampaign(page, title, type, fields);
  return { page, campaign };
}

/** What a moderator does with a campaign: approve, close, reject with a reason, … */
export async function moderate(moderator, campaign, action, data) {
  const res = await moderator.request.patch(
    `${API}/admin/campaigns/${campaign._id}/${action}`, { data },
  );
  expect(res.status()).toBe(200);
}

/** Open a campaign on the page for moderators. Returns its review. */
export async function openReview(moderator, title) {
  await moderator.getByRole('button', { name: `Review ${title}` }).click();
  return moderator.getByRole('region', { name: `Review of ${title}` });
}

/** A creator with an approved campaign, and the moderator who approved it. */
export async function openApproved(openAs, name, title, type, fields) {
  const { page: creator, campaign } = await openCreator(openAs, name, title, type, fields);
  const moderator = await openAs('moderator');
  await moderate(moderator, campaign, 'approve');
  return { creator, campaign, moderator };
}

/** What a community drive needs that asks for everything. */
export const DRIVE = {
  amountNeeded: 1000,
  payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
  items: [{ name: 'Rice', needed: 10, unit: 'kg' }],
  participantGoal: 5,
};

/** Donate as the person logged in on this page, without using the page. */
export async function donate(page, campaign, amount) {
  const created = await page.request.post(`${API}/payments/create-order`, {
    data: { campaign: campaign._id, amount },
  });
  const { order } = (await created.json()).data;
  const payment = `pay_${order.id}`;
  const verified = await page.request.post(`${API}/payments/verify-payment`, {
    data: {
      order_id: order.id,
      payment_id: payment,
      signature: sign(`${order.id}|${payment}`),
    },
  });
  expect(verified.status()).toBe(200);
}

/** Pledge rice as the person logged in on this page. Returns the pledge. */
export async function pledgeRice(page, campaign, quantity, address = 'Delhi') {
  const pledged = await page.request.post(
    `${API}/goods-donations/campaigns/${campaign.slug}`,
    {
      data: {
        items: [{ item: 'Rice', quantity }],
        address,
        preferredCollectionDate: new Date(Date.now() + 864e5).toISOString(),
      },
    },
  );
  expect(pledged.status()).toBe(201);
  return (await pledged.json()).data.donation;
}

/** The field with how much of an item is pledged, on the campaign page. */
export const quantityOf = (page, item) =>
  page.getByRole('textbox', {
    name: new RegExp(`^${item.replace(/[^\w ]/g, '\\$&')}(, in \\w+)?$`),
  });

/** The row of an item on the campaign page. */
export const itemRow = (page, item) =>
  page.getByRole('region', { name: 'Goods' }).getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: item, exact: true }) });

/** Open the calendar of a field and go to the month of a day: 2027-01-02. Returns the day. */
export async function findDay(page, day, field = 'Preferred collection date') {
  const calendar = page.getByRole('dialog', { name: 'Choose a day' });
  await expect(calendar).toHaveCount(0); // the one of another field may still close
  await page.getByRole('button', { name: new RegExp(`^${field}`) }).click();
  const month = calendar.getByRole('grid');
  await expect(month).toBeVisible();
  const button = calendar
    .locator(`[data-day="${day}"]:not([data-outside="true"])`).getByRole('button');
  while ((await button.count()) === 0) {
    const name = await month.getAttribute('aria-label');
    await calendar.getByRole('button', { name: /next month/i }).click();
    await expect(month).not.toHaveAttribute('aria-label', name);
  }
  return button;
}

/**
 * Pledge on the campaign page, up to the button that sends it: { Rice: 4 }.
 * Returns that button.
 */
export async function fillPledge(page, quantities, day = inDays(3)) {
  for (const [item, quantity] of Object.entries(quantities)) {
    await quantityOf(page, item).fill(String(quantity));
  }
  await page.getByRole('button', { name: 'Pledge goods' }).click();
  await page.getByLabel('Pickup address').fill('12 Main Road, Nagpur');
  await (await findDay(page, day)).click();
  return page.getByRole('button', { name: 'Confirm pledge' });
}

/**
 * What the design doesn't allow, on the page and in what is open on it: berry on
 * anything but main buttons, your own stitches, the last stitch of the logo and
 * the focus, dashed borders, and anything that moves forever. Only loading signs
 * may do that.
 */
export const findStray = (page) => page.evaluate(() => {
  const sample = document.body.appendChild(document.createElement('i'));
  sample.style.color = 'var(--primary)';
  const berry = getComputedStyle(sample).color;
  sample.remove();
  const ALLOWED = '.bg-primary, .stitch-piece--mine, .stitch-piece--selected, .stitch-label, .sheet-stitches, .logo-mark rect:last-child';
  const show = (element) => element.outerHTML.slice(0, 120);
  const all = [...document.querySelectorAll('body *')];
  return {
    berry: all.filter((element) => {
      const style = getComputedStyle(element);
      const colours = [style.color, style.backgroundColor, style.fill, style.stroke];
      if (parseFloat(style.borderTopWidth) > 0) colours.push(style.borderTopColor);
      return colours.includes(berry) && !element.closest(ALLOWED);
    }).map(show),
    dashed: all.filter((element) =>
      /dashed|dotted/.test(getComputedStyle(element).borderStyle)).map(show),
    moving: document.getAnimations()
      .filter(({ effect }) => effect.getComputedTiming().iterations === Infinity)
      .map(({ effect }) => effect.target)
      .filter((element) => !element.closest('.animate-spin')).map(show),
  };
});
export const NOTHING_STRAY = { berry: [], dashed: [], moving: [] };

export { API, expect, PASSWORD };
