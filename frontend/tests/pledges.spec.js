import {
  API, createCampaign, expect, moderate, openCreator, openNewcomer, pledgeRice, test,
} from './helpers.js';

/** A creator with an approved campaign. */
const openApproved = async (openAs, name, title, type) => {
  const [{ page, campaign }, moderator] = [
    await openCreator(openAs, name, title, type),
    await openAs('moderator'),
  ];
  await moderate(moderator, campaign, 'approve');
  return { creator: page, campaign, moderator };
};

const pageOf = ({ slug }) => `/campaigns/${slug}`;

/** Make requests to an address wait. Returns a function that lets them go. */
const hold = async (page, url) => {
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  await page.route(url, async (route) => {
    if (route.request().method() !== 'GET') await released;
    await route.fallback();
  });
  return release;
};

/** The date `days` from now, for a date field. */
const inDays = (days) =>
  new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

test('a pledge that is being sent can be refused, and the reason is shown', async ({ openAs }) => {
  const { campaign, moderator } = await openApproved(
    openAs, 'Cook', 'Rice for the canteen', 'goods-donation',
  );
  const donor = await openNewcomer(openAs, 'Slow donor');
  await donor.goto(pageOf(campaign));
  await donor.getByRole('button', { name: 'Pledge goods' }).click();
  const dialog = donor.getByRole('dialog', { name: 'Pledge Goods' });
  await dialog.getByLabel('Select item for row 1').selectOption('Rice');
  await dialog.getByLabel('Quantity for row 1').fill('1');
  await dialog.getByLabel('Pickup address').fill('12 Main Road, Nagpur');
  await dialog.getByLabel('Preferred collection date').fill(inDays(5));

  const release = await hold(donor, '**/api/goods-donations/campaigns/**');
  await dialog.getByRole('button', { name: 'Pledge 1 item', exact: true }).click();
  await expect(dialog.getByText('Submitting pledge…')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0);
  await donor.keyboard.press('Escape');
  await pledgeRice(moderator, campaign, 10); // somebody else is faster
  release();
  await expect(dialog.getByText('Rice has been fully pledged by others.')).toBeVisible();

  // Now it can be closed
  await donor.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('a double click opens a dialog and leaves it open', async ({ openAs }) => {
  const user = await openAs('user');
  const { campaign } = await openApproved(
    openAs, 'Miller', 'Flour for the hostel', 'goods-donation',
  );
  const { campaign: fundraiser } = await openApproved(
    openAs, 'Reader', 'Shelves for the library', 'fundraising',
  );
  for (const [{ slug }, button, field] of [
    [campaign, 'Pledge goods', 'Pickup address'],
    [fundraiser, 'Donate now', /amount/i],
  ]) {
    await user.goto(`/campaigns/${slug}`);
    await user.getByRole('button', { name: button }).dblclick();
    const dialog = user.getByRole('dialog');
    // It would be gone by now, or at least before it is filled in
    await user.waitForTimeout(500);
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(field).first().fill('12');

    // A click next to it still closes it
    await user.mouse.click(5, 5);
    await expect(dialog).toBeHidden();
  }
});

test('the collection date is a day from tomorrow to 90 days ahead', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Early bird', 'Rice for the night shelter', 'goods-donation',
  );
  const donor = await openNewcomer(openAs, 'Night owl');
  // In India it is already 01:30 on the next day
  const now = new Date();
  now.setUTCHours(20, 0, 0, 0);
  const cdp = await donor.context().newCDPSession(donor);
  await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kolkata' });
  await donor.clock.setFixedTime(now);
  const after = (days) =>
    new Date(now.getTime() + (1 + days) * 864e5).toISOString().slice(0, 10);

  await donor.goto(pageOf(campaign));
  await donor.getByRole('button', { name: 'Pledge goods' }).click();
  const dialog = donor.getByRole('dialog');
  const date = dialog.getByLabel('Preferred collection date');
  await expect(date).toHaveAttribute('min', after(1));
  await expect(date).toHaveAttribute('max', after(90));

  await dialog.getByLabel('Select item for row 1').selectOption('Rice');
  await dialog.getByLabel('Quantity for row 1').fill('2');
  await dialog.getByLabel('Pickup address').fill('12 Main Road, Nagpur');
  const send = dialog.getByRole('button', { name: 'Pledge 2 items' });
  for (const refused of [after(0), after(91), '9999-12-31']) {
    await date.fill(refused);
    await send.click();
    await expect(dialog.getByRole('alert')).toContainText('Please choose a collection date from');
  }

  await date.fill(after(1));
  await send.click();
  await expect(donor.getByText('Pledged 2 × Rice')).toBeVisible();
  const mine = await donor.request.get(`${API}/goods-donations/my`);
  const [saved] = (await mine.json()).data.donations;
  const inIndia = new Date(saved.preferredCollectionDate)
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  expect(inIndia).toBe(after(1));
});

test('a creator releases a pledge, and the donor cancels another', async ({ openAs }) => {
  const title = 'Rice for the festival';
  const { creator, campaign } = await openApproved(
    openAs, 'Host', title, 'goods-donation',
  );
  const donor = await openNewcomer(openAs, 'Absent donor');
  await pledgeRice(donor, campaign, 6);
  await pledgeRice(donor, campaign, 4);

  await creator.goto(pageOf(campaign));
  const pledge = creator.getByRole('article', { name: 'Pledge from Absent donor' })
    .filter({ hasText: '6 × Rice' });
  await pledge.getByRole('button', { name: 'Release' }).click();
  const question = creator.getByRole('dialog', { name: 'Release this pledge?' });
  const release = await hold(creator, '**/api/goods-donations/*/release');
  await question.getByRole('button', { name: 'Release pledge' }).click();
  await creator.keyboard.press('Escape');
  await expect(question.getByRole('button', { name: 'Close' })).toHaveCount(0);
  await expect(question).toBeVisible();
  release();
  await expect(creator.getByText('Pledge released.')).toBeVisible();
  await expect(question).toBeHidden();
  await expect(pledge.getByText('Released', { exact: true })).toBeVisible();
  await expect(pledge.getByRole('button')).toHaveCount(0);

  // The donor is told, and others can have the items
  await donor.goto('/dashboard?tab=notifications');
  await donor.getByRole('link', { name: 'Pledge released' }).click();
  await expect(donor).toHaveURL('/dashboard?tab=donations');
  await expect(donor.getByRole('main').getByText('Released', { exact: true })).toBeVisible();
  await donor.goto(pageOf(campaign));
  await expect(donor.getByRole('button', { name: 'Pledge goods' })).toBeEnabled();
  await expect(donor.getByText('released', { exact: true })).toBeVisible();

  // Cancelling asks first
  const cancel = donor.getByRole('main').getByRole('button', { name: 'Cancel pledge' });
  const sure = donor.getByRole('dialog', { name: 'Cancel this pledge?' });
  await cancel.click();
  await expect(sure.getByText('4 × Rice')).toBeVisible();
  await sure.getByRole('button', { name: 'Keep pledge' }).click();
  await expect(sure).toBeHidden();
  await cancel.click();
  await sure.getByRole('button', { name: 'Cancel pledge' }).click();
  await expect(donor.getByText('Pledge cancelled.')).toBeVisible();
  await expect(donor.getByText('cancelled', { exact: true })).toBeVisible();
});

test('a question stays open until it is answered by the server', async ({ openAs }) => {
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Patient host', 'Rice for the school', 'goods-donation',
  );
  const drive = await createCampaign(creator, 'Paint the school wall', 'participation');
  await moderate(moderator, drive, 'approve');
  const user = await openNewcomer(openAs, 'Impatient');
  await pledgeRice(user, campaign, 2);
  await pledgeRice(moderator, campaign, 1);
  await user.request.post(`${API}/campaign/${drive.slug}/join`);

  /** Confirm, press Escape while it is being saved, and then let it happen. */
  const confirm = async (page, url, button, message) => {
    const dialog = page.getByRole('dialog').last();
    const release = await hold(page, url);
    await dialog.getByRole('button', { name: button }).click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300); // longer than it takes to close
    await expect(dialog.getByRole('button', { name: button })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0);
    release();
    await expect(page.getByText(message)).toBeVisible();
    await page.unrouteAll();
  };

  await user.goto('/dashboard?tab=donations');
  await user.getByRole('button', { name: 'Cancel pledge' }).click();
  await confirm(user, '**/cancel', 'Yes, cancel pledge', 'Pledge cancelled.');

  await user.goto('/dashboard?tab=participation');
  await user.getByRole('button', { name: 'Leave' }).click();
  await confirm(user, '**/leave', 'Yes, leave campaign', 'You have left the campaign.');

  await creator.goto('/dashboard?tab=notifications');
  await creator.getByRole('button', { name: 'Clear all' }).click();
  await confirm(creator, '**/api/notifications*', 'Clear all', /^No notifications\./);

  await creator.goto('/dashboard');
  await creator.getByRole('button', { name: 'Manage Rice for the school' }).click();
  await creator.getByRole('button', { name: 'Mark collected' }).click();
  await confirm(creator, '**/collect', 'Yes, mark collected', 'Pledge marked as collected.');
  // Only the question was closed, not the dialog it belongs to
  await expect(creator.getByRole('dialog', { name: /^Manage: / })).toBeVisible();
  await creator.keyboard.press('Escape');

  await creator.getByRole('button', { name: 'Delete Paint the school wall' }).click();
  await confirm(
    creator, '**/api/campaign/paint*', 'Yes, delete campaign', /has been deleted/,
  );

  const fundraiser = await createCampaign(creator, 'Paint for the school', 'fundraising');
  await moderate(moderator, fundraiser, 'approve');
  await user.goto(pageOf(fundraiser));
  await user.getByRole('button', { name: 'Donate now' }).click();
  await user.getByRole('dialog').getByRole('button', { name: '₹500', exact: true }).click();
  await confirm(user, '**/create-order', 'Donate ₹500', /₹500 has been verified/);

  await user.goto('/profile');
  await user.getByRole('button', { name: 'Delete my account' }).click();
  await confirm(user, '**/deleteMe', 'Yes, delete my account', 'Account deleted');
});

test('a closed or deleted campaign can be left', async ({ openAs }) => {
  const { creator, campaign: closed, moderator } = await openApproved(
    openAs, 'Organizer', 'Clean the old fort', 'participation',
  );
  const deleted = await createCampaign(creator, 'Clean the new fort', 'participation');
  const other = await createCampaign(creator, 'Clean the last fort', 'participation');
  const user = await openNewcomer(openAs, 'Leaver');
  for (const campaign of [closed, deleted, other]) {
    if (campaign !== closed) await moderate(moderator, campaign, 'approve');
    const joined = await user.request.post(`${API}/campaign/${campaign.slug}/join`);
    expect(joined.status()).toBe(201);
  }
  await moderate(moderator, closed, 'close');
  await moderate(moderator, other, 'close');
  await creator.request.delete(`${API}/campaign/${deleted.slug}`);

  // On its page. It asks first, because there is no way back
  await user.goto(pageOf(closed));
  await user.getByRole('button', { name: 'Leave campaign' }).click();
  const question = user.getByRole('dialog', { name: 'Leave this campaign?' });
  await expect(question).toContainText('join it again');
  await question.getByRole('button', { name: 'Leave campaign' }).click();
  await expect(user.getByText('You have left this campaign.')).toBeVisible();
  await expect(user.getByRole('button', { name: 'Campaign closed' })).toBeDisabled();

  // On the dashboard
  await user.goto('/dashboard?tab=participation');
  const rows = user.getByRole('main').getByRole('article');
  await expect(rows).toHaveCount(2);
  for (const title of ['Clean the new fort', 'Clean the last fort']) {
    await rows.filter({ hasText: title }).getByRole('button', { name: 'Leave' }).click();
    const sure = user.getByRole('dialog');
    await expect(sure).toContainText(title);
    await expect(sure).toContainText('join it again');
    await sure.getByRole('button', { name: 'Yes, leave campaign' }).click();
    await expect(sure).toBeHidden();
    await expect(rows.filter({ hasText: title })).toHaveCount(0);
  }
});
