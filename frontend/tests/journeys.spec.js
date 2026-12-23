import { expect, logIn, openCampaign, PASSWORD, test } from './helpers.js';

const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==',
    'base64',
  ),
};

test('sign up, log out and log in', async ({ openAs }) => {
  const page = await openAs();
  const email = 'newcomer@example.com';

  await page.goto('/signup');
  await page.getByLabel('Name').fill('Newcomer');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
  await page.getByRole('main').getByRole('button', { name: /sign up|create account/i }).click();
  await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible();

  await page.getByRole('button', { name: /log ?out/i }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Dashboard' })).toBeHidden();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/login/);

  await logIn(page, email);
  await page.goto('/profile');
  await expect(page.getByLabel('Name')).toHaveValue('Newcomer');
});

test('create a campaign and approve it', async ({ openAs }) => {
  const title = 'Food & shelter <3 for $500';
  const [creator, moderator, visitor] = await Promise.all(
    ['creator', 'moderator', undefined].map(openAs),
  );

  await creator.goto('/create-campaign');
  await creator.getByLabel('Campaign Title').fill(title);
  await creator
    .getByLabel('Description')
    .fill(`First paragraph.\n\nSecond paragraph. ${'More about it. '.repeat(4)}`);
  await creator.getByLabel('Category').click();
  await creator.getByRole('option', { name: 'Education' }).click();
  await creator.getByLabel('Amount Needed').fill('500');
  await creator.getByLabel('UPI ID').fill('creator@testbank');
  await creator.getByLabel('Cover Image').setInputFiles(PHOTO);
  await expect(creator.getByAltText('Campaign cover preview')).toBeVisible();
  await creator.getByLabel('Add gallery photos').setInputFiles([PHOTO, PHOTO]);
  await expect(creator.getByAltText('Gallery photo 2')).toBeVisible();
  await creator.getByLabel('Campaign Location').fill('Nagpur');
  await creator.getByLabel('Campaign Location').press('Enter');
  await creator.getByRole('button', { name: 'Nagpur, India' }).click();
  await creator.getByRole('button', { name: 'Create Campaign' }).click();
  await expect(creator.getByRole('heading', { level: 1 })).toHaveText(title);
  const address = new URL(creator.url()).pathname;

  await visitor.goto(address);
  await expect(visitor.getByText('No campaign found')).toBeVisible();

  await moderator.goto('/admin/campaigns');
  const numbers = moderator.getByRole('region', { name: 'Overview' });
  await expect(numbers).toContainText('Awaiting review1');
  await moderator.getByRole('button', { name: `Approve ${title}` }).click();
  await moderator.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(moderator.getByText('Campaign approved.')).toBeVisible();
  await expect(numbers).toContainText('Awaiting review0');

  await visitor.goto(address);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(visitor.getByText('First paragraph.\n\nSecond paragraph.')).toBeVisible();
  await expect(visitor.getByRole('img', { name: /photo 2/ })).toBeVisible();
});

test('donate to a campaign', async ({ openAs }) => {
  const page = await openAs('user');
  await openCampaign(page, 'Books for the village');

  await page.getByRole('button', { name: 'Donate now' }).click();
  await page.getByRole('button', { name: '₹500', exact: true }).click();
  await page.getByRole('button', { name: 'Donate ₹500' }).click();
  await expect(page.getByText('Your donation of ₹500 has been verified')).toBeVisible();
  await expect(page.getByText('50% complete')).toBeVisible();

  await page.goto('/dashboard');
  await page.getByRole('tab', { name: /donations/i }).click();
  await expect(page.getByText('Total donated: ₹500')).toBeVisible();
});

test('join and leave a campaign', async ({ openAs }) => {
  const page = await openAs('user');
  await openCampaign(page, 'Clean the river bank');

  await page.getByRole('button', { name: 'Join campaign' }).click();
  await expect(page.getByText('You have joined this campaign!')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 of 10 participants')).toBeVisible();

  await page.getByRole('button', { name: 'Leave campaign' }).click();
  await expect(page.getByText('You have left this campaign.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('0 of 10 participants')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join campaign' })).toBeEnabled();
});

test('pledge goods and have them collected', async ({ openAs }) => {
  const [donor, creator] = await Promise.all(['user', 'creator'].map(openAs));
  await openCampaign(donor, 'Rice for the kitchen');

  await donor.getByRole('button', { name: 'Pledge goods' }).click();
  await donor.getByLabel('Select item for row 1').selectOption('Rice');
  await donor.getByLabel('Quantity for row 1').fill('4');
  await donor.getByLabel('Pickup address').fill('12 Main Road, Nagpur');
  const soon = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  await donor
    .getByLabel('Preferred collection date')
    .fill(soon.toISOString().slice(0, 10));
  await donor.getByRole('button', { name: 'Pledge 4 items' }).click();
  await expect(donor.getByText('Pledged 4 × Rice')).toBeVisible();

  await creator.goto('/dashboard');
  await creator.getByRole('button', { name: /^Manage Rice for the kitchen/ }).click();
  await creator.getByRole('button', { name: 'Mark collected' }).click();
  await creator.getByRole('button', { name: 'Yes, mark collected' }).click();
  await expect(creator.getByText('Collected', { exact: true })).toBeVisible();

  await donor.reload();
  await expect(donor.getByText('40% complete')).toBeVisible();
});

test('only the right people can open the admin pages', async ({ openAs }) => {
  const [visitor, user, moderator, admin] = await Promise.all(
    [undefined, 'user', 'moderator', 'admin'].map(openAs),
  );

  await visitor.goto('/admin');
  await expect(visitor).toHaveURL(/login/);

  await user.goto('/admin');
  await expect(user.getByText('Not authorized')).toBeVisible();

  await moderator.goto('/admin/users');
  await expect(moderator.getByText('Not authorized')).toBeVisible();
  await moderator.goto('/admin');
  await expect(moderator.getByRole('tab', { name: /^Pending/ })).toBeVisible();
  await expect(moderator.getByRole('link', { name: 'Users' })).toBeHidden();

  await admin.goto('/admin');
  await admin.getByRole('link', { name: 'Users' }).click();
  await expect(admin.getByRole('row', { name: /moderator@example.com/ })).toBeVisible();
});

test('the home page shows real numbers, or none', async ({ openAs }) => {
  const page = await openAs();
  const numbers = page.getByRole('region', { name: 'Platform statistics' });
  const nextSection = page.getByRole('heading', { name: 'Choose how you make an impact' });

  // From the real API: at least the three campaigns every test starts with
  await page.goto('/');
  await expect(numbers).toContainText(/[3-9]Active campaigns/);
  await expect(page.getByText(/8,500|25L|Cities reached/i)).toHaveCount(0);

  const answerWith = async (answer) => {
    await page.unrouteAll();
    await page.route('**/api/stats', answer);
    await page.reload();
    await expect(nextSection).toBeVisible();
  };
  const send = (stats) => (route) =>
    route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
      json: { status: 'success', data: { stats } },
    });
  const zero = {
    amountRaised: 0, activeCampaigns: 0, participants: 0, itemsCollected: 0,
  };

  await answerWith(send({ ...zero, amountRaised: 1234567, participants: 1 }));
  await expect(numbers).toHaveText('₹12,34,567Raised1Person taking part');

  await answerWith(send(zero));
  await expect(numbers).toHaveCount(0);

  await answerWith((route) => route.fulfill({ status: 500 }));
  await expect(numbers).toHaveCount(0);

  await answerWith((route) => route.abort());
  await expect(numbers).toHaveCount(0);
});
