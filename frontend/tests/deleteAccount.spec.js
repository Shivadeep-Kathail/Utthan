import { randomUUID } from 'node:crypto';
import {
  accountButton, API, chooseGoogleAccount, createCampaign, donate, DRIVE, expect, findStray, moderate,
  NOTHING_STRAY, openApproved, openNewcomer, openReview, PASSWORD, pledgeRice, settle, test,
} from './helpers.js';

// Deleting an account for good: the question before it, and what others see
// afterwards. What is erased is tested in backend/tests/erase.test.js, and
// access.spec.js checks the question with axe-core and the Tab key too.

const open = async (page) => {
  await page.goto('/profile?section=delete');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  return page.getByRole('dialog', { name: 'Delete your account?' });
};
const confirmButton = (question) => question.getByRole('button', { name: /^Yes, delete my account/ });
const list = (question, name) => question.locator('section')
  .filter({ has: question.page().getByRole('heading', { name, exact: true }) })
  .getByRole('listitem');
const isLoggedIn = async (page) => (await page.request.get(`${API}/users/me`)).status() === 200;
const readMe = async (page) => (await (await page.request.get(`${API}/users/me`)).json()).data.user;
const deleteAccount = async (page) => {
  const question = await open(page);
  await question.getByLabel('Enter your password').fill(PASSWORD);
  await confirmButton(question).click();
  await expect(page.getByText('Account deleted')).toBeVisible();
};

test('the question says what is erased, what stays, and that there is no way back', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Undecided');
  const question = await open(page);
  await expect(question).toHaveAccessibleDescription("This can't be undone. Nobody can bring your account back.");
  await expect(list(question, 'This is erased')).toHaveText([
    'Your name, email address, phone number and password',
    'Your pickup addresses, and your payout and contact details',
    'Your notifications',
  ]);
  await expect(list(question, 'This stays')).toHaveText([
    'What you gave, pledged, joined and started, under the name “Deleted user”',
    'The texts and photos of your campaigns (closed ones stay public)',
    'Your name in notifications that others already have, for up to 90 days',
  ]);
  await expect(question).toContainText('Your live campaigns are hidden for good');
  await expect(question).toContainText('Print your receipts first. Nobody can open them after that.');

  // What was typed is gone when somebody has changed their mind
  const password = question.getByLabel('Enter your password');
  await expect(confirmButton(question)).toBeDisabled();
  await password.fill(PASSWORD);
  await expect(confirmButton(question)).toBeEnabled();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole('button', { name: 'Delete my account' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(password).toHaveValue('');
  await expect(confirmButton(question)).toBeDisabled();

  // To the receipts
  await question.getByRole('link', { name: 'My donations' }).click();
  await expect(page).toHaveURL('/dashboard?tab=donations');
  await expect(question).toBeHidden();
  expect(await isLoggedIn(page)).toBe(true);
});

test('only the right password deletes the account', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Leaving');
  const { email } = await readMe(page);
  const question = await open(page);
  const password = question.getByLabel('Enter your password');
  await password.fill('not-my-password');
  await password.press('Enter');
  await expect(password).toHaveAccessibleDescription('This password is incorrect.');
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  await expect(password).toBeFocused();
  expect(await isLoggedIn(page)).toBe(true);

  // Something else that is wrong isn't said at the field
  for (const [status, message] of [
    [429, 'Too many attempts. Please wait 15 minutes and try again.'],
    [409, "Demo accounts can't be deleted."],
  ]) {
    await page.route('**/users/deleteMe', (route) => route.fulfill({
      status, json: { status: 'fail', message },
    }), { times: 1 });
    await confirmButton(question).click();
    await expect(question.getByRole('alert')).toHaveText(message);
    await expect(password).toHaveAttribute('aria-invalid', 'false');
  }

  await password.fill(PASSWORD);
  await password.press('Enter');
  await expect(page.getByText('Account deleted')).toBeVisible();
  await expect(page).toHaveURL('/');
  await expect(accountButton(page)).toBeHidden();
  expect(await isLoggedIn(page)).toBe(false);

  // The address is free again, for somebody new
  const again = await page.request.post(`${API}/users/signup`, {
    data: { name: 'Back again', email, password: PASSWORD, passwordConfirm: PASSWORD },
  });
  expect(again.status()).toBe(201);
});

test('people who only use Google type their email address', async ({ openAs }) => {
  const page = await openAs();
  const email = `${randomUUID()}@gmail.com`;
  chooseGoogleAccount(page, email);
  const useGoogle = async () => {
    await page.goto('/login');
    await page.getByRole('main').getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page).toHaveURL('/dashboard');
  };
  await useGoogle();
  const { _id } = await readMe(page);

  const question = await open(page);
  await expect(question.getByLabel('Enter your password')).toHaveCount(0);
  // It isn't shown there, or typing it would say nothing
  await expect(question).not.toContainText(email);
  const address = question.getByLabel('Type your email address');
  await address.fill('somebody@gmail.com');
  await address.press('Enter');
  await expect(address).toHaveAccessibleDescription('This is not the email address of your account.');
  expect(await isLoggedIn(page)).toBe(true);
  await address.fill(email.toUpperCase());
  await confirmButton(question).click();
  await expect(page.getByText('Account deleted')).toBeVisible();

  // With Google, they are somebody new too
  await useGoogle();
  expect((await readMe(page))._id).not.toBe(_id);
});

for (const colorScheme of ['light', 'dark']) {
  test(`the question fits on every screen, ${colorScheme}`, async ({ openAs }) => {
    const page = await openNewcomer(openAs, 'Small screen');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const question = await open(page);
    const password = question.getByLabel('Enter your password');
    await password.fill('not-my-password');
    await password.press('Enter');
    await expect(question.getByRole('alert')).toBeVisible();

    for (const [width, height] of [[320, 568], [360, 740], [768, 1024], [1280, 800]]) {
      const at = `${width} × ${height}`;
      await page.setViewportSize({ width, height });
      const box = await question.evaluate((one) => {
        const { left, right } = one.getBoundingClientRect();
        return {
          left,
          right: window.innerWidth - right,
          outside: [...one.querySelectorAll('*')].filter((part) => {
            const place = part.getBoundingClientRect();
            return place.width > 0 && (place.left < left || place.right > right);
          }).map((part) => part.outerHTML.slice(0, 200)),
          isScrolled: one.scrollWidth > one.clientWidth,
        };
      });
      expect(box, at).toMatchObject({ outside: [], isScrolled: false });
      expect(Math.min(box.left, box.right), at).toBeGreaterThanOrEqual(15);
      // On a low screen one has to scroll to the buttons, and can
      for (const part of [question.getByRole('heading', { level: 2 }), confirmButton(question)]) {
        await part.scrollIntoViewIfNeeded();
        await expect(part, at).toBeInViewport({ ratio: 1 });
      }
    }
    await settle(page);
    expect(await findStray(page)).toEqual(NOTHING_STRAY);
  });
}

test('others see "Deleted user", and no address', async ({ openAs }) => {
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Organiser', 'Rice for the school in the hills', 'community-drive', DRIVE,
  );
  const leaver = await openNewcomer(openAs, 'Revathi Leaving');
  const pledge = await pledgeRice(leaver, campaign, 2, '5 Secret Street');
  const collected = await creator.request.patch(`${API}/goods-donations/${pledge._id}/collect`);
  expect(collected.status()).toBe(200);
  await pledgeRice(leaver, campaign, 1, '5 Secret Street');
  await donate(leaver, campaign, 100);
  const pledges = creator.getByRole('article', { name: 'Pledge from' });

  await creator.goto(`/campaigns/${campaign.slug}?pledge=${pledge._id}`);
  await expect(pledges.filter({ hasText: '5 Secret Street' })).toHaveCount(2);

  // Two campaigns of their own: one has ended, and one waits for its review
  const closed = await createCampaign(leaver, 'Paint for the old library', 'fundraising');
  const waiting = await createCampaign(leaver, 'Lamps for the old library', 'fundraising');
  await moderate(moderator, closed, 'approve');
  await moderate(moderator, closed, 'close');
  await deleteAccount(leaver);

  await creator.reload();
  await expect(pledges).toHaveCount(2);
  for (const one of await pledges.all()) {
    await expect(one).toHaveAccessibleName('Pledge from Deleted user');
    await expect(one).not.toContainText('Pickup');
  }
  await expect(creator.getByText('5 Secret Street')).toHaveCount(0);

  const visitor = await openAs();
  await visitor.goto(`/campaigns/${closed.slug}`);
  await expect(visitor.getByRole('heading', { level: 1, name: closed.title })).toBeVisible();
  await expect(visitor.getByRole('main')).toContainText('Deleted user');
  await expect(visitor.getByRole('main')).not.toContainText('Revathi');

  // Nobody can approve it, also not an admin
  const admin = await openAs('admin');
  for (const page of [moderator, admin]) {
    await page.goto(`/admin/campaigns?status=pending&q=Lamps`);
    const review = await openReview(page, waiting.title);
    await expect(review.getByText("The creator's account was deleted")).toBeVisible();
    await expect(review).toContainText("This campaign can't go live any more. You can reject or delete it.");
    await expect(review).toContainText('Account deleted');
    await expect(review).not.toContainText('deleted.invalid');
    await expect(review.getByRole('button', { name: /^Reject/ })).toBeVisible();
    await expect(review.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
  }
  // They can reject it. journeys.spec.js also needs the list to be empty again
  await moderate(moderator, waiting, 'reject', { reason: 'Its creator has left the website.' });

  // An admin can still take a name out of a text, without payout details
  await admin.goto(`/campaigns/${closed.slug}/edit`);
  const text = 'We painted the library together, and it looks wonderful now.';
  await admin.getByLabel('Description').fill(text);
  await admin.getByRole('button', { name: 'Save changes' }).click();
  await expect(admin).toHaveURL(`/campaigns/${closed.slug}`);
  await expect(admin.getByText(text)).toBeVisible();
});
