import { accountButton, expect, openCampaign, test } from './helpers.js';

// All other tests run on one address, like in production. On your own computer
// Vite delivers the website on another port than the API, so the cookie and the
// live connection have to work between two.

test('logging in, reloading and live updates work with two ports', async ({ openAs, baseURL }) => {
  const [visitor, donor] = [await openAs(), await openAs('user')];
  const [answer] = await Promise.all([
    donor.waitForResponse(/\/api\/users\/me$/),
    donor.reload(),
  ]);
  expect(new URL(answer.url()).origin).not.toBe(new URL(baseURL).origin);
  expect(answer.status()).toBe(200);
  await expect(accountButton(donor)).toBeVisible();

  const progress = (page) => page.getByRole('main').getByRole('progressbar').first();
  for (const page of [visitor, donor]) {
    await openCampaign(page, 'Books for the village');
    await expect(progress(page)).toHaveAttribute('aria-valuenow', '0');
  }
  await donor.getByRole('button', { name: '₹500', exact: true }).click();
  await donor.getByRole('button', { name: 'Donate ₹500' }).click();
  await expect(donor.getByText('Your donation of ₹500 has been verified')).toBeVisible();
  await expect(progress(visitor)).toHaveAttribute('aria-valuenow', '50', { timeout: 2000 });
});
