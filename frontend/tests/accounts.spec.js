import { randomUUID } from 'node:crypto';
import {
  accountButton, API, chooseInAccount, expect, openNewcomer, PASSWORD, test,
} from './helpers.js';

const readMe = async (page) =>
  (await (await page.request.get(`${API}/users/me`)).json()).data.user;

test('a short server problem does not look like being logged out', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Patient');
  await page.route('**/api/users/me', (route) =>
    route.fulfill({
      status: 503,
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
    }),
  );
  await page.goto('/dashboard?tab=donations');
  const tryAgain = page.getByRole('main').getByRole('button', { name: 'Try again' });
  await expect(tryAgain).toBeVisible();
  await expect(page).toHaveURL('/dashboard?tab=donations');

  // Still broken: the same page and button again
  await tryAgain.click();
  await expect(tryAgain).toBeVisible();

  await page.unrouteAll();
  await tryAgain.click();
  await expect(page.getByRole('tab', { name: 'My Donations' })).toHaveAttribute('aria-selected', 'true');
  await expect(accountButton(page)).toBeVisible();
});

test('signing up leads to the page that was asked for', async ({ openAs }) => {
  const page = await openAs();
  const main = page.getByRole('main');
  await page.goto('/dashboard?tab=donations');
  await expect(page).toHaveURL('/login');

  // Also after changing one's mind
  await main.getByRole('link', { name: 'Sign up' }).click();
  await main.getByRole('link', { name: 'Log in' }).click();
  await main.getByRole('link', { name: 'Sign up' }).click();

  await page.getByLabel('Name').fill('Straight on');
  await page.getByLabel('Email').fill(`${randomUUID()}@example.com`);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
  await main.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL('/dashboard?tab=donations');
});

test('logging out says so when it fails', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Leaver');
  await page.route('**/api/users/logout', (route) => route.abort());
  await chooseInAccount(page, 'Log out');
  await expect(page.getByText(/still logged in/i)).toBeVisible();
  await expect(accountButton(page)).toBeVisible();

  // Deleting the account logs out on the server, without that request
  await page.goto('/profile?section=delete');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.getByLabel('Enter your password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Yes, delete my account' }).click();
  await expect(page.getByText('Account deleted')).toBeVisible();
  await expect(page).toHaveURL('/');
  await expect(accountButton(page)).toBeHidden();
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);
});

test('the profile form never loses what is in it', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Careful');
  await page.goto('/profile');
  const phone = page.getByLabel('Phone number');
  const save = page.getByRole('button', { name: 'Save changes' });

  await phone.fill('+91 98765-43210');
  await save.click();
  await expect(phone).toHaveValue('9876543210');
  await expect(save).toBeDisabled();
  expect((await readMe(page)).phone).toBe(9876543210);

  for (const wrong of ['my number', '98765 4321O', '0123456789', '12345']) {
    await phone.fill(wrong);
    await save.click();
    await expect(page.getByText(/10-digit phone number/)).toBeVisible();
    await expect(phone).toHaveValue(wrong);
  }
  expect((await readMe(page)).phone).toBe(9876543210);

  // Changing the password loads the person again
  const name = page.getByLabel('Full name');
  await phone.fill('');
  await name.fill('Careful Person');
  await page.getByRole('tab', { name: 'Password' }).click();
  await page.getByLabel('Current password').fill(PASSWORD);
  const fillNew = async (password) => {
    await page.getByLabel('New password', { exact: true }).fill(password);
    await page.getByLabel('Confirm new password').fill(password);
    await page.getByRole('button', { name: 'Update password' }).click();
  };
  await fillNew('क'.repeat(25));
  await expect(page.getByText(/too long/)).toBeVisible();
  await fillNew('NewPassword456');
  await expect(page.getByText('Password changed successfully')).toBeVisible();
  await page.getByRole('tab', { name: 'Your details' }).click();
  await expect(name).toHaveValue('Careful Person');

  // The button is also disabled while it is being saved, so wait for the answer
  const answer = page.waitForResponse((res) => res.request().method() === 'PATCH');
  await save.click();
  await answer;
  await expect(save).toBeDisabled();
  const saved = await readMe(page);
  expect([saved.name, saved.phone]).toEqual(['Careful Person', undefined]);
});
