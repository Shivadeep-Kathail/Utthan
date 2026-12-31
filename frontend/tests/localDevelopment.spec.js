import { accountButton, expect, fillNewCampaign, openCampaign, sendCampaign, test } from './helpers.js';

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

// All other tests upload to a stand-in for Cloudinary
test('photos go into a folder, and are shown from there', async ({ openAs, baseURL }) => {
  const page = await openAs('user');
  const title = 'Paint for the bridge';
  await fillNewCampaign(page, title);
  await sendCampaign(page);
  const photo = page.getByRole('main').getByRole('img', { name: title });
  const { address, width } = await photo.evaluate(async (one) => {
    await one.decode();
    return { address: one.currentSrc, width: one.naturalWidth };
  });
  expect(new URL(address).origin).not.toBe(new URL(baseURL).origin);
  expect(new URL(address).pathname).toMatch(/^\/uploads\/[\w-]+\.png$/);
  expect(width).toBe(1);
});

// All other tests run with VITE_DEMO_NOTE
test('without its setting, nothing says that this is a demo', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect((await page.getByRole('banner').boundingBox()).y).toBe(0);
  await expect(page.getByText(/demo/i)).toHaveCount(0);

  await page.goto('/campaigns/books-for-the-village?donate=500');
  const field = page.getByLabel('Amount in whole rupees');
  await expect(field).toHaveValue('500');
  await expect(field).toHaveAccessibleDescription(/^Any amount from ₹1 You'll log in first/);
  await expect(page.getByText(/no real money/i)).toHaveCount(0);
});
