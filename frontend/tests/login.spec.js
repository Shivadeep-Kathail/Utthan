import { randomUUID } from 'node:crypto';
import {
  API, expect, logIn, openCampaign, openNewcomer, PASSWORD, quantityOf, settle, submitLogin, test,
} from './helpers.js';

// The pages for logging in, signing up and a new password, and the pages for an
// address that doesn't exist, can't be opened or doesn't work. Google's button is
// in google.spec.js.

const heading = (page) => page.getByRole('heading', { level: 1 });
const inMain = (page, role, name) => page.getByRole('main').getByRole(role, { name, exact: true });
const panel = (page) => page.getByRole('complementary');
const newPassword = (page, label = 'New password') => page.getByLabel(label, { exact: true });
const toast = (page) => page.locator('[data-sonner-toast]');
const errorsOf = (page) => page.getByRole('main').getByRole('alert');

/** Answers of the server that this test makes up. */
const answerWith = (page, address, status, json) =>
  page.route(address, (route) => (route.request().method() === 'OPTIONS'
    ? route.fallback()
    : route.fulfill({
      status,
      json,
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
    })));

/** Holds the answer to these requests until the returned function is called. */
const hold = async (page, address) => {
  let release;
  const mayGo = new Promise((resolve) => { release = resolve; });
  await page.route(address, async (route) => { await mayGo; await route.continue(); });
  return release;
};

const watchLists = (page) => {
  const seen = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/campaign')) seen.push(request.url());
  });
  return seen;
};

const PAGES = {
  '/login': 'Log in',
  '/signup': 'Create an account',
  '/forgot-password': 'Reset your password',
  '/reset-password#wrong': 'Set a new password',
};

for (const colorScheme of ['light', 'dark']) {
  test(`the four pages have the same layout, and fit on every screen, ${colorScheme}`, async ({ openAs }) => {
    const page = await openAs();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const requests = watchLists(page);
    const berry = colorScheme === 'light' ? 'rgb(147, 32, 79)' : 'rgb(224, 127, 163)';

    for (const [address, title] of Object.entries(PAGES)) {
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(address);
      await expect(heading(page)).toHaveText(title);
      requests.length = 0;

      for (const [width, size] of [[320, 100], [360, 100], [768, 100], [959, 100], [360, 200], [960, 100], [1280, 100], [1280, 200]]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate((value) => { document.documentElement.style.fontSize = `${value}%`; }, size);
        const where = `${address} at ${width}px and ${size}%`;
        const isWide = width >= 960;
        await expect(panel(page), where).toHaveCount(isWide ? 1 : 0);
        // Phones and tablets don't even ask for a campaign
        if (!isWide) expect(requests, where).toEqual([]);
        await settle(page);

        const { tooWide, small, form, box } = await page.evaluate(() => {
          const toBox = (element) => element?.getBoundingClientRect().toJSON();
          return {
            tooWide: [...document.querySelectorAll('main *')]
              .filter((one) => !one.closest('.sr-only') && one.getBoundingClientRect().right > window.innerWidth + 0.5)
              .map((one) => one.outerHTML.slice(0, 120)),
            small: [...document.querySelectorAll('main a, main form button[type=submit]')]
              .filter((one) => one.getBoundingClientRect().height < 43.5)
              .map((one) => one.textContent),
            form: toBox(document.querySelector('main form')),
            box: toBox(document.querySelector('aside')),
          };
        });
        expect(tooWide, where).toEqual([]);
        expect(small, where).toEqual([]);
        // As wide as Google's button can be, also with larger text. On phones it
        // is as wide as the page, which has 1rem on both sides
        expect(form.width, where).toBe(Math.min(400, width - (32 * size) / 100));
        if (isWide) expect(box.left, where).toBeGreaterThan(form.right);
      }

      // Berry is only on the main action
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
      const coloured = await page.getByRole('main').evaluate((main, colour) =>
        [...main.querySelectorAll('*')]
          .filter((one) => [getComputedStyle(one).color, getComputedStyle(one).backgroundColor].includes(colour))
          .map((one) => one.type), berry);
      expect(coloured, address).toEqual(['submit']);
    }
  });
}

/** Every page with every error that it can show: [address, how it gets there, how many]. */
const WITH_ERRORS = [
  ['/login', async (page) => { await inMain(page, 'button', 'Log in').click(); }, 2],
  ['/login', async (page) => {
    await page.getByLabel('Email').fill('user@example.com');
    await newPassword(page, 'Password').fill('not the password');
    await inMain(page, 'button', 'Log in').click();
  }, 1],
  ['/signup', async (page) => {
    await newPassword(page, 'Password').fill('short');
    await newPassword(page, 'Confirm password').fill('different');
    await inMain(page, 'button', 'Create account').click();
  }, 4],
  ['/forgot-password', async (page) => { await inMain(page, 'button', 'Send reset link').click(); }, 1],
  ['/reset-password#too-old', async (page) => {
    await newPassword(page).fill('short');
    await newPassword(page, 'Confirm new password').fill('different');
    await inMain(page, 'button', 'Reset password').click();
  }, 2],
  ['/reset-password#too-old', async (page) => {
    await newPassword(page).fill(PASSWORD);
    await newPassword(page, 'Confirm new password').fill(PASSWORD);
    await inMain(page, 'button', 'Reset password').click();
  }, 1],
];

for (const colorScheme of ['light', 'dark']) {
  for (const google of ['with', 'without']) {
    test(`with errors, everything still starts and ends on the same lines, ${google} Google, ${colorScheme}`, async ({ openAs }) => {
      const page = await openAs();
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      if (google === 'without') {
        await page.goto('/');
        await answerWith(page, '**/api/users/google', 200, { status: 'success', data: { clientId: null } });
      }

      for (const [address, showErrors, count] of WITH_ERRORS) {
        await page.goto(address);
        await showErrors(page);
        await expect(errorsOf(page)).toHaveCount(count);
        const hasGoogle = google === 'with' && ['/login', '/signup'].includes(address);
        await expect(page.getByText('or use your email')).toHaveCount(hasGoogle ? 1 : 0);

        for (const [width, left] of [[360, 16], [768, 184], [960, 36], [1440, 116]]) {
          await page.setViewportSize({ width, height: 900 });
          const right = left + (width === 360 ? 328 : 400);
          const where = `${address} at ${width}px`;
          // Google's button is drawn again for the new width
          const readEdges = () => page.getByRole('main').evaluate((main) =>
            [...main.querySelectorAll('.google-login-button button, form input, form button[type=submit]')]
              .map((one) => one.getBoundingClientRect())
              .map((box) => [box.left, box.right].map(Math.round)));
          const inputs = await page.getByRole('main').locator('form input').count();
          await expect.poll(readEdges, where)
            .toEqual(Array(inputs + 1 + (hasGoogle ? 1 : 0)).fill([left, right]));
          const outside = await errorsOf(page).evaluateAll((all, edge) =>
            all.filter((one) => one.getBoundingClientRect().right > edge + 0.5).length, right);
          expect(outside, where).toBe(0);
        }
      }
    });
  }
}

/** Made-up answers with these campaigns, made from a real one. The newest is first. */
const makeCampaigns = async (page) => {
  const { data } = await (await page.request.get(`${API}/campaign?sort=createdAt&limit=3`)).json();
  const books = data.campaigns.find(({ title }) => title === 'Books for the village');
  return (title, fields) => ({ ...books, _id: randomUUID(), slug: randomUUID(), title, ...fields });
};

test('beside the form is the newest open campaign with some progress, and it is no link', async ({ openAs }) => {
  const page = await openAs();
  const make = await makeCampaigns(page);
  const campaigns = [
    make('Nothing yet', { amountRaised: 0 }),
    make('Some progress', { amountRaised: 400 }),
    make('More progress', { amountRaised: 800 }),
  ];
  await page.goto('/campaigns');
  // What this page asks for isn't meant below
  await expect(page.getByRole('article').first()).toBeVisible();

  // The form never waits for it
  let release;
  const mayAnswer = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/campaign?**', async (route) => {
    const { searchParams } = new URL(route.request().url());
    expect(searchParams.get('status')).toBe('active');
    expect(searchParams.get('sort')).toBe('-createdAt');
    await mayAnswer;
    await route.fulfill({
      json: { status: 'success', data: { campaigns } },
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
    });
  });
  const requests = watchLists(page);
  await page.goto('/login');
  await page.getByLabel('Email').fill('user@example.com');
  await expect(panel(page)).toHaveCount(0);
  const before = await inMain(page, 'button', 'Log in').boundingBox();

  await page.evaluate(() => {
    window.fades = [];
    document.addEventListener('animationstart', ({ target }) => {
      if (target.tagName === 'ASIDE') window.fades.push(getComputedStyle(target).animationDuration);
    });
  });
  release();
  await expect(panel(page)).toContainText('Some progress');
  // Only the place above the title
  await expect(panel(page).getByRole('paragraph').first()).toHaveText(campaigns[1].location.address);
  await expect(panel(page)).toContainText('₹400 of ₹1,000 raised');
  await expect(panel(page)).not.toContainText('to go');
  await expect(panel(page).getByRole('progressbar', { name: 'Money raised' })).toHaveAttribute('aria-valuenow', '40');
  await expect(panel(page).getByRole('link')).toHaveCount(0);
  await expect(panel(page).getByRole('button')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.fades)).toEqual(['0.2s']);
  expect(await inMain(page, 'button', 'Log in').boundingBox()).toEqual(before);
  await expect(page.getByLabel('Email')).toHaveValue('user@example.com');

  // The other page has the same answer, and doesn't ask again
  await inMain(page, 'link', 'Sign up').click();
  await expect(heading(page)).toHaveText('Create an account');
  await expect(panel(page)).toContainText('Some progress');
  expect(requests).toHaveLength(1);
});

test('which campaign is beside the form, on all four pages', async ({ openAs }) => {
  const page = await openAs();
  const make = await makeCampaigns(page);
  const nothing = { amountRaised: 0 };
  const some = { amountRaised: 10 };
  const complete = { amountRaised: 1000 };
  const rice = { name: 'Rice', needed: 10, received: 0, pledged: 0 };
  const goods = (fields) => ({ type: 'goods-donation', items: [{ ...rice, ...fields }] });
  const drive = (fields) => ({ type: 'community-drive', items: [rice], participantGoal: 5, ...nothing, ...fields });

  // What the newest ones have, and which of them is shown
  const cases = [
    ['the newest has nothing, but the second has', [nothing, some, some], 1],
    ['none has anything', [nothing, nothing], 0],
    ['the newest is complete', [complete, nothing, some], 2],
    ['the newest is complete, and the others have nothing', [complete, nothing, nothing], 1],
    ['the newest has some', [some, some], 0],
    ['the only one with something is complete', [nothing, complete], 0],
    ['all are complete', [complete, complete], 0],
    ['goods that have arrived', [nothing, goods({ received: 1 })], 1],
    ['goods that are only promised', [nothing, goods({ pledged: 9 })], 0],
    ['people who have joined', [nothing, { type: 'participation', participantGoal: 5, participantCount: 1 }], 1],
    ['a drive with one of its needs complete', [nothing, drive(complete)], 1],
    ['a drive with everything complete',
      [drive({ ...complete, items: [{ ...rice, received: 10 }], participantCount: 5 }), some], 1],
  ];
  let campaigns;
  await page.goto('/campaigns');
  // What this page asks for isn't meant below
  await expect(page.getByRole('article').first()).toBeVisible();
  await page.route('**/api/campaign?**', (route) => route.fulfill({
    json: { status: 'success', data: { campaigns } },
    headers: {
      'Access-Control-Allow-Origin': new URL(page.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
    },
  }));
  for (const [number, [name, list, shown]] of cases.entries()) {
    campaigns = list.map((fields, index) => make(`Number ${index} of the newest`, fields));
    // The rule is the same everywhere, so the first four are enough on all pages
    for (const address of number < 4 ? Object.keys(PAGES) : ['/login']) {
      await page.goto(address);
      await expect(panel(page), `${name}, ${address}`).toContainText(`Number ${shown} of the newest`);
    }
  }
});

test('without a campaign, the panel says what Utthan is', async ({ openAs }) => {
  const page = await openAs();
  const sentence = 'Utthan helps people give money, goods or time to campaigns near them.';
  await page.route('**/api/campaign?**', (route) => route.abort());
  await page.goto('/login');
  await expect(panel(page)).toContainText(sentence);

  await page.unrouteAll();
  await answerWith(page, '**/api/campaign?**', 200, { status: 'success', data: { campaigns: [] } });
  await page.reload();
  await expect(panel(page)).toContainText(sentence);
  await submitLogin(page, 'user@example.com');
});

test('it says why somebody is here, and leads back with what they chose', async ({ openAs }) => {
  const page = await openAs();

  // Goods, with an account that is new
  await openCampaign(page, 'Rice for the kitchen');
  await quantityOf(page, 'Rice').fill('2');
  await page.getByRole('button', { name: 'Pledge goods' }).click();
  await expect(heading(page)).toHaveText('Log in to pledge 2 × Rice');
  await expect(page.getByRole('main')).toContainText('For “Rice for the kitchen”');
  // Their campaign, whichever is the newest
  await expect(panel(page)).toContainText('Rice for the kitchen');
  await inMain(page, 'link', 'Sign up').click();
  await expect(heading(page)).toHaveText('Sign up to pledge 2 × Rice');
  await expect(page.getByRole('main')).toContainText('For “Rice for the kitchen”');
  await expect(panel(page)).toContainText('Rice for the kitchen');
  await page.getByLabel('Full name').fill('Straight back');
  await page.getByLabel('Email').fill(`${randomUUID()}@example.com`);
  await newPassword(page, 'Password').fill(PASSWORD);
  await newPassword(page, 'Confirm password').fill(PASSWORD);
  await inMain(page, 'button', 'Create account').click();
  await expect(heading(page)).toHaveText('Rice for the kitchen');
  await expect(quantityOf(page, 'Rice')).toHaveValue('2');

  // Everything else
  const visitor = await openAs();
  await openCampaign(visitor, 'Clean the river bank');
  await visitor.getByRole('button', { name: 'Join campaign' }).click();
  await expect(heading(visitor)).toHaveText('Log in to join this campaign');
  await expect(panel(visitor)).toContainText('Clean the river bank');
  await openCampaign(visitor, 'Books for the village');
  await visitor.getByRole('button', { name: 'Donate money' }).click();
  await expect(heading(visitor)).toHaveText('Log in to donate money');
  await visitor.goto('/campaigns/books-for-the-village?donate=500');
  await visitor.getByRole('button', { name: 'Donate ₹500' }).click();
  await expect(heading(visitor)).toHaveText('Log in to donate ₹500');
  for (const [address, title] of [
    ['/create-campaign', 'Log in to start a campaign'],
    ['/campaigns/books-for-the-village/edit', 'Log in to edit your campaign'],
    ['/dashboard?tab=donations', 'Log in to see your dashboard'],
    ['/profile', 'Log in to see your profile'],
    ['/admin', 'Log in'],
  ]) {
    await visitor.goto(address);
    await expect(heading(visitor)).toHaveText(title);
  }
});

test('after the end of a session, it says where they go back to', async ({ openAs }) => {
  const page = await openAs('user');
  await page.goto('/dashboard');
  await expect(page.getByRole('tab', { name: 'My Donations' })).toBeVisible();
  // Otherwise what it still loads is refused, and the tab is gone before the click
  await expect(page.locator('main [aria-busy=true]')).toHaveCount(0);
  await page.context().clearCookies();
  await page.getByRole('tab', { name: 'My Donations' }).click();
  await expect(page).toHaveURL('/login');
  await expect(heading(page)).toHaveText('Log in');
  await expect(page.getByRole('status').filter({ hasText: 'Your session has ended' }))
    .toContainText('Log in again to go back to where you were.');
  await submitLogin(page, 'user@example.com');
  await expect(page).toHaveURL('/dashboard?tab=donations');
});

test('logging in: sending, wrong details and no connection', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/login');
  const button = page.getByRole('main').getByRole('button', { name: /^Log in/ });
  const password = newPassword(page, 'Password');
  let sent = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/users/login') && request.method() === 'POST') sent += 1;
  });

  // Nothing filled in
  await button.click();
  await expect(page.getByLabel('Email')).toBeFocused();
  await expect(errorsOf(page))
    .toHaveText(['Please enter a valid email address', 'Password is required']);
  expect(sent).toBe(0);

  await page.getByLabel('Email').fill('user@example.com');
  await password.fill('not the password');
  const { width } = await button.boundingBox();
  const release = await hold(page, '**/users/login');
  await password.press('Enter');
  await expect(button).toHaveAttribute('data-state', 'sending');
  await expect(button).toHaveAccessibleName(/^Log in ?, logging in$/);
  await password.press('Enter');
  expect((await button.boundingBox()).width).toBe(width);
  release();
  await expect(errorsOf(page)).toHaveText('Incorrect email or password');
  await expect(password).toBeFocused();
  await expect(password).toHaveValue('not the password');
  await expect(button).toHaveAttribute('data-state', 'idle');
  expect(sent).toBe(1);

  // Also after a click, which leaves the field
  await page.unrouteAll();
  await password.fill('nor is this');
  await button.click();
  await expect(password).toBeFocused();
  await expect(errorsOf(page)).toHaveText('Incorrect email or password');
  expect(sent).toBe(2);

  await page.route('**/users/login', (route) => route.abort());
  await password.fill(PASSWORD);
  await button.click();
  await expect(errorsOf(page)).toContainText('Unable to connect.');
  await expect(toast(page)).toHaveCount(0); // it is said at the button only
  await expect(button).toBeFocused();

  await page.unrouteAll();
  await button.click();
  await expect(page).toHaveURL('/dashboard');
});

test('signing up: both checks of the password, and an email that is taken', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/signup');
  const [password, confirm] = [newPassword(page, 'Password'), newPassword(page, 'Confirm password')];
  const differ = page.getByText('Passwords do not match');
  const hint = page.locator('#signup-password-note');

  await password.fill('1234567');
  await expect(hint).toHaveText('At least 8 characters');
  await expect(hint.locator('svg')).toHaveCount(0);
  await password.press('8');
  await expect(hint).toHaveText('At least 8 characters, done');
  await expect(hint.locator('svg')).toBeVisible();
  await confirm.fill('1234567');
  await expect(differ).toHaveCount(0);
  await confirm.press('Tab');
  await expect(differ).toBeVisible();
  await confirm.fill('12345678');
  await expect(differ).toHaveCount(0);

  // One click right from the last field shows everything that is wrong
  await confirm.fill('something else');
  await inMain(page, 'button', 'Create account').click();
  await expect(errorsOf(page)).toHaveText([
    'Name is required', 'Please enter a valid email address', 'Passwords do not match',
  ]);
  await expect(page.getByLabel('Full name')).toBeFocused();

  await page.getByLabel('Full name').fill('Twice');
  await page.getByLabel('Email').fill('user@example.com');
  await confirm.fill('12345678');
  await inMain(page, 'button', 'Create account').click();
  await expect(errorsOf(page)).toHaveText('This email is already in use');
  await expect(page.getByLabel('Email')).toBeFocused();
});

test('a forgotten password: the answer, a new link and no connection', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/login');
  await inMain(page, 'link', 'Forgot password?').click();
  await expect(heading(page)).toHaveText('Reset your password');
  const email = page.getByLabel('Email');
  const send = page.getByRole('main').getByRole('button', { name: /^Send reset link/ });

  // Never looks like a success when it isn't one
  await page.route('**/users/forgotPassword', (route) => route.abort());
  await email.fill('nobody@example.com');
  await send.click();
  await expect(errorsOf(page)).toContainText('Unable to connect.');
  await expect(heading(page)).toHaveText('Reset your password');
  await page.unrouteAll();

  // The same words with and without an account
  const answers = [];
  for (const address of ['nobody@example.com', 'user@example.com']) {
    await email.fill(address);
    await send.click();
    await expect(heading(page)).toHaveText('Check your inbox');
    await expect(heading(page)).toBeFocused();
    answers.push(await page.getByRole('main').innerText());
    await inMain(page, 'button', 'Ask for a new link').click();
    await expect(email).toBeFocused();
    await expect(email).toHaveValue(address);
  }
  expect(answers[0]).toBe(answers[1]);
  expect(answers[0]).toContain('It works once, for 10 minutes.');
  expect(answers[0]).toContain('Please look in your spam folder, too.');
});

test('a new password: a link that is too old, and one that works', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Forgetful');
  const { data } = await (await page.request.get(`${API}/users/me`)).json();
  await page.goto('/reset-password#too-old');
  const [password, confirm] = [newPassword(page), newPassword(page, 'Confirm new password')];
  const button = page.getByRole('main').getByRole('button', { name: /^Reset password/ });

  // The same two checks as on the other pages with a new password
  const hint = page.locator('#reset-password-note');
  await password.fill('1234567');
  await expect(hint).toHaveText('At least 8 characters');
  await expect(hint.locator('svg')).toHaveCount(0);
  await password.press('8');
  await expect(hint).toHaveText('At least 8 characters, done');
  await expect(hint.locator('svg')).toBeVisible();
  await confirm.fill('1234567');
  await expect(errorsOf(page)).toHaveCount(0);
  await confirm.press('Tab');
  await expect(errorsOf(page)).toHaveText('Passwords do not match');
  await confirm.fill('12345678');
  await expect(errorsOf(page)).toHaveCount(0);

  await password.fill('NewPassword456');
  await confirm.fill('NewPassword45');
  await button.click();
  await expect(errorsOf(page)).toHaveText('Passwords do not match');
  await expect(confirm).toBeFocused();
  await confirm.fill('NewPassword456');
  await expect(errorsOf(page)).toHaveCount(0);

  await button.click();
  const problem = errorsOf(page);
  await expect(problem).toContainText('This reset link is invalid or has expired.');
  await expect(password).toHaveValue('NewPassword456');
  await expect(problem.getByRole('link', { name: 'Request a new reset link' }))
    .toHaveAttribute('href', '/forgot-password');

  await answerWith(page, '**/users/resetPassword', 200, { status: 'success', data });
  await button.click();
  await expect(page).toHaveURL('/dashboard');
  await expect(heading(page)).toBeFocused();
  await expect(toast(page)).toHaveText(/Password reset successfully!/);
});

test('the code of a reset link is only in the open page', async ({ openAs }) => {
  const page = await openAs();
  const addresses = [];
  page.on('request', (request) => addresses.push(request.url()));
  const sent = [];
  await page.route('**/users/resetPassword', (route) => {
    sent.push(route.request().postDataJSON().code);
    return route.fallback();
  });
  const send = async () => {
    await newPassword(page).fill(PASSWORD);
    await newPassword(page, 'Confirm new password').fill(PASSWORD);
    await inMain(page, 'button', 'Reset password').click();
    await expect(errorsOf(page)).toContainText('This reset link is invalid or has expired.');
  };
  const expectNoCode = async () => {
    await expect(page.getByText('This page no longer has your reset link. Ask for a new one.')).toBeVisible();
    await expect(page.getByRole('main').locator('form')).toHaveCount(0);
  };
  const expectGone = async () => {
    await expect(page).toHaveURL('/reset-password');
    const kept = await page.evaluate(() => JSON.stringify([
      window.navigation.entries().map(({ url }) => url),
      history.state, { ...localStorage }, { ...sessionStorage }, document.cookie, document.referrer,
    ]));
    expect(kept).not.toMatch(/secret/);
  };

  await page.goto('/');
  await page.goto('/reset-password#first-secret');
  await expectGone();
  await send();
  expect(sent).toEqual(['first-secret']);

  // Another link in the same tab only changes the part after "#"
  await page.goto('/reset-password#second-secret');
  await expectGone();
  await expect(newPassword(page)).toHaveValue('');
  await send();
  expect(sent).toEqual(['first-secret', 'second-secret']);

  // Neither Back nor Forward has it
  await inMain(page, 'link', 'Log in').click();
  await expect(heading(page)).toHaveText('Log in');
  await page.goBack();
  await expectNoCode();
  await expectGone();
  await page.goBack();
  await expectNoCode();
  await expectGone();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await page.goForward();
  await expectNoCode();
  await expectGone();

  // Nor a page that is loaded again
  await page.goto('/reset-password#third-secret');
  await expect(newPassword(page)).toBeVisible();
  await page.reload();
  await expectNoCode();

  // Nor one that the browser kept when it was left. The browser of the tests
  // never does that, so this only says that it is left
  await page.goto('/reset-password#fourth-secret');
  await expect(newPassword(page)).toBeVisible();
  await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); });
  await expectNoCode();

  await inMain(page, 'link', 'Ask for a new link').click();
  await expect(page).toHaveURL('/forgot-password');
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(addresses.join('\n')).not.toMatch(/secret/);
});

test('an address that does not exist, or that this account cannot open', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/nowhere');
  await expect(heading(page)).toHaveText('Page not found');
  await expect(page.getByText('404')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('link')).toHaveCount(1);
  await inMain(page, 'link', 'See all campaigns').click();
  await expect(page).toHaveURL('/campaigns');

  await logIn(page, 'user@example.com');
  await page.goto('/admin/users');
  await expect(heading(page)).toHaveText('Not authorized');
  await expect(page).toHaveTitle('Not authorized - Utthan');
  await expect(page.getByRole('main').getByRole('link')).toHaveCount(1);
  await inMain(page, 'link', 'Go to the home page').click();
  await expect(page).toHaveURL('/');
});

for (const colorScheme of ['light', 'dark']) {
  test(`the error pages have the same layout, and fit on every screen, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const layouts = [];
    const expectFits = async (title) => {
      await expect(heading(page)).toHaveText(title);
      for (const [width, size] of [[320, 100], [768, 100], [360, 200], [1280, 100]]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate((value) => { document.documentElement.style.fontSize = `${value}%`; }, size);
        await settle(page);
        expect(await page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth), `${title} at ${width}px`).toBe(0);
      }
      await expect(heading(page)).toHaveCSS('font-size', '38px'); // as wide as the last size
      layouts.push(await heading(page).evaluate((h1) => {
        const { fontSize, fontWeight } = getComputedStyle(h1);
        const box = h1.getBoundingClientRect();
        return [fontSize, fontWeight, Math.round(box.left + box.width / 2)];
      }));
    };

    await page.goto('/nowhere');
    await expectFits('Page not found');

    // A page that can't be downloaded, until the connection is back
    await page.route('**/assets/GivePage*', (route) => route.abort());
    await page.goto('/campaigns');
    await page.getByRole('banner').getByRole('link', { name: 'What can you give?' }).click();
    await expectFits('This page could not be loaded');
    await page.unrouteAll();
    await inMain(page, 'button', 'Reload page').click();
    await expect(heading(page)).toHaveText('What can you give?');

    // A page that crashes, because of an answer it doesn't understand
    await page.goto('/');
    await page.route('**/api/campaign?**', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.data.campaigns[0] = null;
      await route.fulfill({ response, json });
    });
    await page.goto('/campaigns');
    await expectFits('Something went wrong');
    await expect(page).toHaveTitle('Something went wrong - Utthan');
    await page.unrouteAll();
    await inMain(page, 'link', 'Go to the home page').click();
    await expect(heading(page)).toContainText('Someone nearby needs');

    await page.request.post(`${API}/users/login`, {
      data: { email: 'user@example.com', password: PASSWORD },
    });
    await page.goto('/admin/users');
    await expectFits('Not authorized');

    expect(layouts).toEqual(Array(4).fill(layouts[0]));
  });
}
