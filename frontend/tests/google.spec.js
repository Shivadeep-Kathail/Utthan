import { randomUUID } from 'node:crypto';
import {
  API, chooseGoogleAccount, chooseInAccount, expect, logIn, openNewcomer, PASSWORD, submitLogin,
  test,
} from './helpers.js';

const newAddress = () => `${randomUUID()}@gmail.com`;
const googleButton = (page) =>
  page.getByRole('main').getByRole('button', { name: 'Continue with Google' });
const logOut = async (page) => {
  await chooseInAccount(page, 'Log out');
  await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible();
};
const readMe = async (page) =>
  (await (await page.request.get(`${API}/users/me`)).json()).data.user;

/** An account with a password, and a logged-out window of its owner. */
const openWithPassword = async (openAs) => {
  const page = await openNewcomer(openAs, 'Gita');
  const user = await readMe(page);
  await logOut(page);
  chooseGoogleAccount(page, user.email);
  await page.goto('/login');
  return { page, user, dialog: page.getByRole('dialog') };
};

test('somebody new gets an account, and the page they asked for', async ({ openAs }) => {
  const page = await openAs();
  chooseGoogleAccount(page, newAddress());
  await page.goto('/dashboard?tab=donations');
  await expect(page).toHaveURL('/login');
  await googleButton(page).click();
  await expect(page).toHaveURL('/dashboard?tab=donations');
  await expect(page.getByText('Welcome, Gita!')).toBeVisible();
  const { _id } = await readMe(page);

  // Later, from the other page. Google is still set up only once
  await logOut(page);
  await page.getByRole('link', { name: 'Log in' }).first().click();
  await expect(googleButton(page)).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Sign up' }).click();
  await expect(page).toHaveURL('/signup');
  await expect(googleButton(page)).toHaveCount(1);
  await googleButton(page).click();
  await expect(page).toHaveURL('/dashboard');
  expect((await readMe(page))._id).toBe(_id);
});

test('an account with a password asks for it once', async ({ openAs }) => {
  const { page, user, dialog } = await openWithPassword(openAs);
  await googleButton(page).click();
  await expect(dialog).toContainText(`already an Utthan account for ${user.email}`);

  // Changing one's mind
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await googleButton(page).click();

  const password = dialog.getByLabel('Utthan password');
  await expect(password).toBeFocused();
  await password.press('Enter');
  await expect(dialog.getByText('Password is required')).toBeVisible();
  await password.fill('wrong-password');
  await password.press('Enter');
  await expect(dialog.getByText('This password is incorrect.')).toBeVisible();
  await expect(password).toHaveValue('wrong-password');
  await password.fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Connect and log in' }).click();
  await expect(page).toHaveURL('/dashboard');
  expect((await readMe(page))._id).toBe(user._id);

  // From now on, both work without a question
  await logOut(page);
  await page.goto('/login');
  await googleButton(page).click();
  await expect(page).toHaveURL('/dashboard');
  await logOut(page);
  await logIn(page, user.email);

  // They still have their password, so they can change it
  await page.goto('/profile?section=password');
  await expect(page.getByLabel('Current password')).toBeVisible();
  await expect(page.getByText('Set a password')).toBeHidden();
});

test('a forgotten password can be replaced from the question', async ({ openAs }) => {
  const { page, dialog } = await openWithPassword(openAs);
  await googleButton(page).click();
  await dialog.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL('/forgot-password');
  await expect(dialog).toBeHidden();
});

test('a login that got too old starts again with the button', async ({ openAs }) => {
  const { page, user, dialog } = await openWithPassword(openAs);
  await googleButton(page).click();
  await expect(dialog).toBeVisible();
  await page.route('**/api/users/google', (route) => {
    const now = Math.floor(Date.now() / 1000);
    chooseGoogleAccount(page, user.email, { iat: now - 7200, exp: now - 3600 });
    return page
      .evaluate(() => window.chooseGoogleAccount())
      .then((credential) =>
        route.continue({ postData: { credential, password: PASSWORD } }),
      );
  });
  await dialog.getByLabel('Utthan password').fill(PASSWORD);
  await dialog.getByLabel('Utthan password').press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Google login did not work.')).toBeVisible();

  await page.unrouteAll();
  chooseGoogleAccount(page, user.email);
  await googleButton(page).click();
  await expect(dialog.getByLabel('Utthan password')).toHaveValue('');
});

test('without a password, the profile offers to set one', async ({ openAs }) => {
  const page = await openAs();
  const email = newAddress();
  chooseGoogleAccount(page, email);
  await page.goto('/signup');
  await googleButton(page).click();
  await expect(page).toHaveURL('/dashboard');

  await page.goto('/profile?section=password');
  await expect(page.getByRole('heading', { name: 'Set a password' })).toBeVisible();
  await expect(page.getByLabel('Current password')).toBeHidden();

  // It also says so when it fails while another section is open
  let letGo;
  const isAllowed = new Promise((resolve) => { letGo = resolve; });
  await page.route('**/users/forgotPassword', async (route) => {
    await isAllowed;
    await route.abort();
  });
  await page.getByRole('button', { name: 'Email me a link' }).click();
  await page.getByRole('tab', { name: 'Delete account' }).click();
  await expect(page.getByRole('button', { name: 'Delete my account' })).toBeVisible();
  letGo();
  await expect(page.getByText("The link wasn't sent.")).toBeVisible();
  await page.unrouteAll();
  await page.getByRole('tab', { name: 'Set a password' }).click();

  await page.getByRole('button', { name: 'Email me a link' }).click();
  await expect(page.getByText(`sent a link to ${email}`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send it again' })).toBeEnabled();

  // Saving something else doesn't lose it
  await page.getByRole('tab', { name: 'Your details' }).click();
  await page.getByLabel('Full name').fill('Gita Rao');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: /^Save changes ?, saved$/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Set a password' }).click();
  await expect(page.getByRole('heading', { name: 'Set a password' })).toBeVisible();
  await expect(page.getByText(`sent a link to ${email}`)).toBeVisible();
});

test('a deactivated account is told so', async ({ openAs }) => {
  const { page } = await openWithPassword(openAs);
  const { email } = await page.context().googleAccount;
  const admin = await openAs('admin');
  const { data } = await (await admin.request.get(`${API}/admin/users`, { params: { search: email } })).json();
  const closed = await admin.request.patch(`${API}/admin/users/${data.users[0]._id}/deactivate`);
  expect(closed.status()).toBe(200);
  await page.goto('/login');
  await googleButton(page).click();
  await expect(page.getByText('This account has been deactivated.')).toBeVisible();
  await expect(page).toHaveURL('/login');
  await expect(googleButton(page)).toBeVisible();
});

test('without a connection, it says so and can be tried again', async ({ openAs }) => {
  const page = await openAs();
  chooseGoogleAccount(page, newAddress());
  await page.goto('/login');
  await expect(googleButton(page)).toBeVisible();
  await page.route('**/api/users/google', (route) => route.abort());
  await googleButton(page).click();
  await expect(page.getByText('Unable to connect.')).toBeVisible();

  await page.unrouteAll();
  await googleButton(page).click();
  await expect(page).toHaveURL('/dashboard');
});

test('a slow answer cannot be sent twice', async ({ openAs }) => {
  const page = await openAs();
  chooseGoogleAccount(page, newAddress());
  let answer;
  const mayAnswer = new Promise((resolve) => {
    answer = resolve;
  });
  let sent = 0;
  await page.goto('/login');
  await expect(googleButton(page)).toBeVisible();
  await page.route('**/api/users/google', async (route) => {
    if (route.request().method() === 'POST') sent += 1;
    await mayAnswer;
    await route.continue();
  });
  await googleButton(page).click();
  await expect(page.getByText('Logging you in…')).toBeVisible();
  await expect(googleButton(page)).toBeHidden();
  answer();
  await expect(page).toHaveURL('/dashboard');
  expect(sent).toBe(1);
});

test('the forms work without Google', async ({ openAs }) => {
  // The server isn't set up for it
  const page = await openAs();
  await page.route('**/api/users/google', (route) =>
    route.fulfill({
      json: { status: 'success', data: { clientId: null } },
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
    }),
  );
  await page.goto('/login');
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByText('or use your email')).toBeHidden();
  await expect(googleButton(page)).toBeHidden();
  await submitLogin(page, 'user@example.com');

  // An ad blocker stops Google's script
  const blocked = await openAs();
  await blocked.route('https://accounts.google.com/**', (route) => route.abort());
  await blocked.goto('/login');
  await expect(blocked.getByText(/Google login couldn't be loaded/)).toBeVisible();
  await submitLogin(blocked, 'user@example.com');
});

test('the button is exactly as wide as the form, and the same in both themes', async ({ openAs }) => {
  const page = await openAs();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/signup');
  const button = googleButton(page);
  const submit = page.getByRole('button', { name: 'Create account' });
  const fits = async () => {
    const [google, field, form] = await Promise.all(
      [button, page.getByLabel('Email'), submit].map((one) => one.boundingBox()),
    );
    // Missing for a moment while it is drawn again
    return [field, form].every((one) => one.width <= 400
      && Math.abs(google?.x - one.x) < 1 && Math.abs(google?.width - one.width) < 1);
  };

  await expect(button).toBeVisible();
  for (const width of [390, 320, 768, 959, 960, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    await expect.poll(fits, `at ${width} px`).toBe(true);
    await expect(button).toHaveCount(1);
  }

  await expect(button).toHaveAttribute('data-theme', 'outline');
  await page.getByRole('button', { name: /dark/i }).click();
  await page.reload(); // drawn for the dark page from the start
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(button).toHaveAttribute('data-theme', 'outline');
});
