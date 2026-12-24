import {
  API, expect, fillNewCampaign, moderate, openCreator, openNewcomer, test,
} from './helpers.js';

// These leave campaigns that await review. journeys.spec.js counts them, so
// the name of this file has to come after it.

const tomorrow = () => new Date(Date.now() + 864e5).toISOString().slice(0, 10);

test('a creator chooses units, and everyone sees them', async ({ openAs }) => {
  const title = 'Food for the relief camp';
  const creator = await openNewcomer(openAs, 'Relief cook');
  await fillNewCampaign(creator, title);
  await creator.getByLabel('Campaign Type').click();
  await creator.getByRole('option', { name: 'Goods Donation' }).click();

  await creator.getByLabel('Item Name').fill('Rice');
  await creator.getByLabel('Qty Needed').fill('10');
  const unit = creator.getByRole('combobox', { name: 'Unit' });
  await expect(unit).toContainText('pieces');
  await unit.click();
  await creator.getByRole('option', { name: 'kg' }).click();
  await creator.getByRole('button', { name: 'Add Item' }).click();
  await creator.getByLabel('Item Name').nth(1).fill('Blankets');
  await creator.getByLabel('Qty Needed').nth(1).fill('5');
  await creator.getByRole('button', { name: 'Create Campaign' }).click();
  await expect(creator.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(creator.getByRole('row', { name: /^Rice/ })).toContainText('0 kg');
  await expect(creator.getByRole('row', { name: /^Rice/ })).toContainText('10 kg');
  await expect(creator.getByRole('row', { name: /^Blankets/ }).getByRole('cell').nth(2)).toHaveText('5');

  // They can't be changed any more
  const page = new URL(creator.url()).pathname;
  await creator.goto(`${page}/edit`);
  await expect(unit).toContainText(['kg', 'pieces']);
  await expect(unit.first()).toBeDisabled();

  const moderator = await openAs('moderator');
  await moderator.goto('/admin/campaigns');
  await moderator.getByRole('button', { name: `Review ${title}` }).click();
  await expect(moderator.getByRole('dialog').getByText('0 / 10 kg')).toBeVisible();
  const { data } = await (await creator.request.get(`${API}${page.replace('campaigns', 'campaign')}`)).json();
  await moderate(moderator, data.campaign, 'approve');

  const donor = await openNewcomer(openAs, 'Rice donor');
  await donor.goto(page);
  await donor.getByRole('button', { name: 'Pledge goods' }).click();
  const dialog = donor.getByRole('dialog', { name: 'Pledge Goods' });
  await dialog.getByLabel('Select item for row 1').selectOption('Rice (10 kg still needed)');
  await dialog.getByLabel('Quantity for row 1').fill('11');
  await expect(dialog.getByRole('alert')).toHaveText('Only 10 kg Rice still needed.');
  await dialog.getByLabel('Quantity for row 1').fill('4');
  await expect(dialog.getByText('0 of 10 kg received')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Pledge 4 kg' })).toBeVisible();

  // 4 kg and 2 blankets are not 6 of anything
  await dialog.getByRole('button', { name: 'Add another item' }).click();
  await dialog.getByLabel('Select item for row 2').selectOption('Blankets');
  await dialog.getByLabel('Quantity for row 2').fill('2');
  await dialog.getByLabel('Pickup address').fill('12 Main Road, Nagpur');
  await dialog.getByLabel('Preferred collection date').fill(tomorrow());
  await dialog.getByRole('button', { name: 'Pledge 2 items' }).click();
  await expect(donor.getByText('Pledged 4 kg Rice, 2 × Blankets — thank you!')).toBeVisible();
  await expect(donor.getByText('4 kg Rice, 2 × Blankets', { exact: true })).toBeVisible();

  await donor.goto('/dashboard?tab=donations');
  await expect(donor.getByText('4 kg Rice', { exact: true })).toBeVisible();
  await donor.getByRole('button', { name: 'Cancel pledge' }).click();
  await expect(donor.getByRole('dialog').getByText('4 kg Rice, 2 × Blankets')).toBeVisible();

  await creator.goto(page);
  const pledge = creator.getByRole('article', { name: 'Pledge from Rice donor' });
  await expect(pledge.getByText('4 kg Rice', { exact: true })).toBeVisible();
  await expect(pledge.getByText('2 × Blankets', { exact: true })).toBeVisible();
  await pledge.getByRole('button', { name: 'Mark collected' }).click();
  await creator.getByRole('dialog').getByRole('button', { name: /collected/i }).click();
  await expect(creator.getByRole('row', { name: /^Rice/ })).toContainText('4 kg');
});

test('totals are only in a unit when all items share it', async ({ openAs }) => {
  const title = 'Grain for the winter';
  const { page, campaign } = await openCreator(openAs, 'Farmer', title, 'goods-donation', {
    items: [{ name: 'Rice', needed: 10, unit: 'kg' }, { name: 'Wheat', needed: 5, unit: 'kg' }],
  });
  await page.goto(`/campaigns/${campaign.slug}`);
  const sidebar = page.getByRole('complementary');
  await expect(sidebar.getByText('15 kg', { exact: true })).toBeVisible();
  await expect(sidebar.getByText('needed', { exact: true })).toBeVisible();

  const moderator = await openAs('moderator');
  await moderator.goto('/admin/campaigns');
  await expect(moderator.getByRole('row').filter({ hasText: title })).toContainText('0 / 15 kg');
});

test('a campaign from before units looks the same and can be edited', async ({ openAs }) => {
  const { page, campaign } = await openCreator(
    openAs, 'Old hand', 'Rice for the old kitchen', 'goods-donation',
  );
  await page.goto(`/campaigns/${campaign.slug}`);
  await expect(page.getByRole('row', { name: /^Rice/ }).getByRole('cell').nth(2)).toHaveText('10');
  await expect(page.getByRole('complementary').getByText('items needed')).toBeVisible();

  await page.goto(`/campaigns/${campaign.slug}/edit`);
  await expect(page.getByRole('combobox', { name: 'Unit' })).toContainText('Not given');
  await page.getByLabel('Campaign Title').fill('Rice for the new kitchen');
  await page.getByRole('button', { name: /save|update/i }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rice for the new kitchen');
});
