import {
  API, chooseInAccount, chooseInMenu, createCampaign, expect, fillNewCampaign, openCreator,
  PHOTO, test,
} from './helpers.js';

// These leave campaigns that await review. journeys.spec.js counts them, so
// the name of this file has to come after it.

const editPage = ({ slug }) => `/campaigns/${slug}/edit`;

test('a cover photo that cannot be shown can be replaced', async ({ openAs }) => {
  const { page, campaign } = await openCreator(
    openAs, 'Photographer', 'Cameras for the club',
  );
  await page.goto(editPage(campaign));
  await expect(page.getByText(/photo can.t be shown/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove cover photo' }).click();
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await expect(page.getByRole('img', { name: 'Cover photo' })).toBeVisible();
});

test('someone else approves the campaign of a moderator', async ({ openAs }) => {
  const title = 'Umbrellas for the market';
  const [moderator, admin] = await Promise.all(['moderator', 'admin'].map(openAs));
  const { slug } = await createCampaign(moderator, title, 'fundraising');

  await moderator.goto('/admin/campaigns');
  await expect(moderator.getByRole('button', { name: `Reject ${title}` })).toBeVisible();
  await expect(moderator.getByRole('button', { name: `Approve ${title}` })).toHaveCount(0);
  await moderator.getByRole('button', { name: `Review ${title}` }).click();
  const dialog = moderator.getByRole('dialog');
  await expect(dialog.getByText(/your own campaign/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  await admin.goto('/admin/campaigns');
  await admin.getByRole('button', { name: `Approve ${title}` }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByText('Campaign approved.')).toBeVisible();

  // What the creator changes from now on is in the history
  const changed = await moderator.request.patch(`${API}/campaign/${slug}`, {
    data: { payoutDetails: { method: 'upi', upiId: 'other@testbank' } },
  });
  expect(changed.status()).toBe(200);
  await admin.getByRole('tab', { name: /^Active/ }).click();
  await admin.getByRole('button', { name: `Review ${title}` }).click();
  await expect(admin.getByRole('listitem').filter({ hasText: 'Edited' }))
    .toContainText('Changed: payout details');
});

test('a campaign that was already deleted disappears from the list', async ({ openAs }) => {
  const title = 'Kites for the festival';
  const { page, campaign } = await openCreator(openAs, 'Two tabs', title);
  await page.goto('/dashboard?tab=campaigns');
  await chooseInMenu(page, title, 'Delete campaign');
  await page.request.delete(`${API}/campaign/${campaign.slug}`);
  await page.getByRole('button', { name: 'Yes, delete campaign' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('link', { name: title, exact: true })).toHaveCount(0);
});

test('the rest can be saved when the payout details cannot be loaded', async ({ openAs }) => {
  const { page, campaign } = await openCreator(
    openAs, 'Patient person', 'Desks for the school', 'fundraising',
  );
  const readUpiId = async () => {
    const res = await page.request.get(
      `${API}/campaign/${campaign.slug}/payout-details`,
    );
    return (await res.json()).data.payoutDetails.upiId;
  };
  const save = () => page.getByRole('button', { name: /save/i }).click();
  await page.route('**/payout-details', (route) => route.abort());

  await page.goto(editPage(campaign));
  await expect(page.getByText(/leave the fields empty to keep them/i)).toBeVisible();
  await page.getByLabel('Title').fill('Desks and chairs for the school');
  await save();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Desks and chairs for the school',
  );
  expect(await readUpiId()).toBe('creator@testbank');

  // What is typed there is still checked and saved
  await page.goto(editPage(campaign));
  await page.getByLabel('UPI ID').fill('nonsense');
  await save();
  await expect(page.getByRole('group', { name: 'Where should we send the money?' }).getByRole('alert'))
    .toContainText('Enter a valid UPI ID');
  await page.getByLabel('UPI ID').fill('new@testbank');
  await save();
  await expect(page).not.toHaveURL(/edit/);
  expect(await readUpiId()).toBe('new@testbank');
});

test('a slow save never takes people away from the next page', async ({ openAs }) => {
  const { page, campaign } = await openCreator(
    openAs, 'Quick person', 'Lanterns for the street',
  );

  /** Go on to the profile page while the button's request is still running. */
  const leaveWhileSaving = async (method, button, message) => {
    const typed = `${method} is still running`;
    let answer;
    const waiting = new Promise((resolve) => { answer = resolve; });
    await page.route(/\/api\/campaign(\/|$)/, async (route) => {
      if (route.request().method() === method) await waiting;
      await route.fallback();
    });
    await page.getByRole('button', { name: button }).click();
    await chooseInAccount(page, 'Profile');
    const name = page.getByLabel('Full name');
    await name.fill(typed);
    answer();
    await expect(page.getByText(message)).toBeVisible();
    // Saving takes a moment, enough to be taken away in
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    // The header shows the first name that was saved
    await expect(page.getByRole('banner').getByText(method)).toBeVisible();
    await expect(page).toHaveURL('/profile');
    await expect(name).toHaveValue(typed);
  };

  await page.goto(editPage(campaign));
  await page.getByLabel('Title').fill('Lanterns for every street');
  await leaveWhileSaving('PATCH', /save/i, 'Campaign updated successfully!');

  await fillNewCampaign(page, 'Lanterns for the station');
  await leaveWhileSaving('POST', 'Send for review', /under review/);
});
