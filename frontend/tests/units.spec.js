import {
  API, expect, fillNewCampaign, fillPledge, itemRow, moderate, needBox, openCreator,
  openNewcomer, openReview, quantityOf, sendCampaign, test,
} from './helpers.js';

// These leave campaigns that await review. journeys.spec.js counts them, so
// the name of this file has to come after it.

test('a creator chooses units, and everyone sees them', async ({ openAs }) => {
  const title = 'Food for the relief camp';
  const creator = await openNewcomer(openAs, 'Relief cook');
  const unit = creator.getByRole('combobox', { name: 'Unit' });
  await fillNewCampaign(creator, title, {
    fillNeeds: async () => {
      await needBox(creator, 'Goods').check();
      const item = creator.getByLabel('Item', { exact: true });
      const quantity = creator.getByLabel(/^Quantity/);
      await item.fill('Rice');
      await quantity.fill('10');
      await expect(unit).toContainText('pieces');
      await unit.click();
      await creator.getByRole('option', { name: 'kg' }).click();
      await creator.getByRole('button', { name: 'Add another item' }).click();
      await item.nth(1).fill('Blankets');
      await quantity.nth(1).fill('5');
    },
  });
  await sendCampaign(creator);
  await expect(creator.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(itemRow(creator, 'Rice')).toContainText('0 of 10 kg received');
  await expect(itemRow(creator, 'Blankets')).toContainText('0 of 5 received');

  // They can't be changed any more
  const page = new URL(creator.url()).pathname;
  await creator.goto(`${page}/edit`);
  await expect(creator.getByText('10 kg Rice', { exact: true })).toBeVisible();
  await expect(creator.getByText('5 × Blankets', { exact: true })).toBeVisible();
  await expect(unit).toHaveCount(0);

  const moderator = await openAs('moderator');
  await moderator.goto('/admin/campaigns');
  const review = await openReview(moderator, title);
  await expect(review.getByText('0 of 10 kg of Rice received')).toBeVisible();
  const { data } = await (await creator.request.get(`${API}${page.replace('campaigns', 'campaign')}`)).json();
  await moderate(moderator, data.campaign, 'approve');

  const donor = await openNewcomer(openAs, 'Rice donor');
  await donor.goto(page);
  await expect(itemRow(donor, 'Rice')).toContainText('10 kg to go');
  await quantityOf(donor, 'Rice').fill('11');
  await expect(itemRow(donor, 'Rice').getByRole('alert')).toHaveText('Only 10 kg Rice still needed.');
  await quantityOf(donor, 'Rice').fill('4');
  await expect(itemRow(donor, 'Rice')).toContainText('0 of 10 kg received');
  await expect(donor.getByText('You are pledging 4 kg Rice')).toBeVisible();

  // 4 kg and 2 blankets are not 6 of anything
  await expect(donor.getByText('0 of 2 items complete')).toBeVisible();
  const send = await fillPledge(donor, { Blankets: 2 });
  await expect(donor.getByText('You are pledging 4 kg Rice, 2 × Blankets')).toBeVisible();
  await send.click();
  await expect(donor.getByText('Pledged 4 kg Rice, 2 × Blankets — thank you!')).toBeVisible();
  await expect(donor.getByText('4 kg Rice, 2 × Blankets', { exact: true })).toBeVisible();

  await donor.goto('/dashboard?tab=donations');
  await expect(donor.getByText('4 kg Rice, 2 × Blankets', { exact: true })).toBeVisible();
  await donor.getByRole('button', { name: 'Cancel pledge' }).click();
  await expect(donor.getByRole('dialog').getByText('4 kg Rice, 2 × Blankets')).toBeVisible();

  await creator.goto(page);
  const pledge = creator.getByRole('article', { name: 'Pledge from Rice donor' });
  await expect(pledge.getByText('4 kg Rice, 2 × Blankets', { exact: true })).toBeVisible();
  await pledge.getByRole('button', { name: 'Mark collected' }).click();
  await creator.getByRole('dialog').getByRole('button', { name: /collected/i }).click();
  await expect(itemRow(creator, 'Rice')).toContainText('4 of 10 kg received');
});

test('totals are only in a unit when all items share it', async ({ openAs }) => {
  const title = 'Grain for the winter';
  const { page, campaign } = await openCreator(openAs, 'Farmer', title, 'goods-donation', {
    items: [{ name: 'Rice', needed: 10, unit: 'kg' }, { name: 'Wheat', needed: 5, unit: 'kg' }],
  });
  await page.goto(`/campaigns/${campaign.slug}`);
  await expect(page.getByText('0 of 15 kg received, 0%')).toBeVisible();

  const moderator = await openAs('moderator');
  await moderator.goto('/admin/campaigns');
  const review = await openReview(moderator, title);
  await expect(review.getByText('0 of 10 kg of Rice received')).toBeVisible();
  await expect(review.getByText('0 of 5 kg of Wheat received')).toBeVisible();
});

test('a campaign from before units looks the same and can be edited', async ({ openAs }) => {
  const { page, campaign } = await openCreator(
    openAs, 'Old hand', 'Rice for the old kitchen', 'goods-donation',
  );
  await page.goto(`/campaigns/${campaign.slug}`);
  await expect(itemRow(page, 'Rice')).toContainText('0 of 10 received');
  await expect(page.getByText('0 of 10 items received, 0%')).toBeVisible();

  await page.goto(`/campaigns/${campaign.slug}/edit`);
  await expect(page.getByText('10 × Rice', { exact: true })).toBeVisible();
  await page.getByLabel('Title').fill('Rice for the new kitchen');
  await page.getByRole('button', { name: /save|update/i }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rice for the new kitchen');
});
