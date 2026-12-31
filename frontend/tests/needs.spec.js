import {
  API, createCampaign, donate, expect, fillEvent, fillNewCampaign, fillPledge, itemRow, makeEvent, moderate,
  openCreator, openNewcomer, openReview, pledgeRice, quantityOf, sendCampaign, test, typeButton,
} from './helpers.js';

// These leave campaigns that await review. journeys.spec.js counts them, so
// the name of this file has to come after it.

const DRIVE = 'community-drive';
const MONEY = {
  amountNeeded: 1000,
  payoutDetails: { method: 'upi', upiId: 'creator@testbank' },
};
const GOODS = { items: [{ name: 'Rice', needed: 10, unit: 'kg' }] };
const PEOPLE = { participantGoal: 2 };
const EVERYTHING = { ...MONEY, ...GOODS, ...PEOPLE };

const pageOf = ({ slug }) => `/campaigns/${slug}`;
const part = (page, name) => page.getByRole('region', { name, exact: true });
const join = async (page, { slug }) =>
  expect((await page.request.post(`${API}/campaign/${slug}/join`)).status()).toBe(201);

/** An approved drive, with the pages of its creator and a moderator. */
async function openDrive(openAs, title, fields = EVERYTHING) {
  const { page: creator, campaign } = await openCreator(openAs, 'Organizer', title, DRIVE, fields);
  const moderator = await openAs('moderator');
  await moderate(moderator, campaign, 'approve');
  return { creator, moderator, campaign };
}

test('a creator makes a drive, and a moderator approves it', async ({ openAs }) => {
  const title = 'Relief camp by the river';
  const page = await openNewcomer(openAs, 'Camp leader');
  const needs = page.getByRole('group', { name: 'Choose one or more' });
  await fillNewCampaign(page, title, {
    fillNeeds: async () => {
      // Only what is ticked has fields
      const amount = page.getByLabel('How much do you need?');
      await expect(amount).toBeHidden();
      await expect(page.getByLabel('UPI ID')).toBeHidden();

      // None is not enough, and the message goes away with the first
      await page.getByRole('button', { name: 'Next' }).click();
      await expect(needs.getByRole('alert')).toContainText('Choose at least one');
      await needs.getByLabel('Goods').check();
      await expect(needs.getByRole('alert')).toHaveCount(0);
      await page.getByLabel('Item', { exact: true }).fill('Rice');
      await page.getByLabel('Quantity', { exact: true }).fill('10');
      await needs.getByLabel('Volunteers').check();
      await page.getByLabel('Number of people', { exact: true }).fill('20');
      await fillEvent(page);

      // What was typed for something that isn't needed after all is left out
      await needs.getByLabel('Money').check();
      await amount.fill('5000');
      await needs.getByLabel('Money').uncheck();
      await expect(amount).toBeHidden();
    },
  });
  let sent;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url() === `${API}/campaign`) sent = request.postDataJSON();
  });
  await sendCampaign(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  expect(sent).toMatchObject({ type: DRIVE, participantGoal: 20, ...makeEvent() });
  for (const field of ['needs', 'amountNeeded', 'payoutDetails']) expect(sent).not.toHaveProperty(field);

  await expect(part(page, 'Goods')).toBeVisible();
  await expect(part(page, 'Volunteers')).toBeVisible();
  await expect(part(page, 'Money')).toHaveCount(0);
  await expect(page.getByText('Waiting for review')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /pledge|join|donate/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'End campaign' })).toHaveCount(0);

  // It can be edited, but not what it asks for
  await page.goto(`${new URL(page.url()).pathname}/edit`);
  const locked = page.getByRole('region', { name: 'What you need' });
  await expect(locked.getByRole('term')).toHaveText(['Type', 'Goods', 'Volunteers']);
  await expect(locked.getByRole('definition')).toHaveText(['Community Drive', '10 × Rice', '20 people']);
  // Only when it takes place: several days, the day, and both times
  const event = locked.getByRole('group', { name: 'When does it take place?' });
  await expect(event.locator('input, button')).toHaveCount(4);
  await expect(locked.locator('input, button')).toHaveCount(4);
  await page.getByLabel('Title').fill('Relief camp by the lake');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Relief camp by the lake');

  const moderator = await openAs('moderator');
  await moderator.goto('/admin/campaigns');
  await expect(moderator.getByRole('button', { name: 'Review Relief camp by the lake' }))
    .toContainText('Community Drive');
  const review = await openReview(moderator, 'Relief camp by the lake');
  await expect(review.getByText('0 of 10 Rice received')).toBeVisible();
  await expect(review.getByText('0 of 20 joined')).toBeVisible();
  await expect(review.getByText(/raised/i)).toHaveCount(0);
  await review.getByRole('button', { name: 'Approve' }).click();
  await moderator.getByRole('dialog').getByRole('button', { name: /approve/i }).last().click();
  await expect(moderator.getByText(/approved/i).first()).toBeVisible();
});

test('one visitor donates, pledges and joins on the same page', async ({ openAs }) => {
  const { creator, campaign } = await openDrive(openAs, 'Shelter for the monsoon', {
    ...EVERYTHING,
    // A long list
    items: [...GOODS.items, ...Array.from({ length: 30 }, (_, i) => ({ name: `Thing ${i}`, needed: 5 }))],
  });
  const page = await openNewcomer(openAs, 'All-rounder');
  await page.goto(pageOf(campaign));

  // On a phone, the title and the text come before the buttons
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  const top = async (locator) => (await locator.boundingBox()).y;
  const about = page.getByRole('heading', { name: 'About this campaign' });
  expect(await top(page.getByRole('heading', { level: 1 }))).toBeLessThan(await top(about));
  expect(await top(about)).toBeLessThan(await top(part(page, 'Money')));
  expect(await top(part(page, 'Money'))).toBeLessThan(await top(part(page, 'Volunteers')));

  // On a small laptop the last button comes into view with the page, and
  // doesn't wait below the screen until the page ends
  await page.setViewportSize({ width: 1280, height: 640 });
  const last = part(page, 'Volunteers').getByRole('button', { name: 'Join campaign' });
  const { y } = await last.boundingBox();
  await page.evaluate((distance) => window.scrollBy(0, distance), y - 300);
  await expect(last).toBeInViewport({ ratio: 1 });

  await part(page, 'Money').getByRole('button', { name: 'Donate money' }).click();
  await part(page, 'Money').getByLabel('Amount in whole rupees').fill('400');
  await part(page, 'Money').getByRole('button', { name: 'Donate ₹400' }).click();
  await expect(part(page, 'Money').getByRole('heading', { name: 'You gave ₹400' })).toBeVisible();

  const send = await fillPledge(page, { Rice: 4 });
  await expect(page.getByText('You are pledging 4 kg Rice')).toBeVisible();
  await send.click();
  await expect(part(page, 'Goods').getByText('4 kg Rice', { exact: true })).toBeVisible();

  await part(page, 'Volunteers').getByRole('button', { name: 'Join campaign' }).click();
  await expect(part(page, 'Volunteers').getByRole('button', { name: 'Leave campaign' })).toBeVisible();
  await expect(part(page, 'Volunteers').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  // Each has its heading and its own bars, once
  for (const name of ['Money', 'Goods', 'Volunteers']) {
    await expect(page.getByRole('heading', { level: 3, name, exact: true })).toHaveCount(1);
  }
  for (const name of ['Money raised', 'Rice received', 'Places taken']) {
    await expect(page.getByRole('progressbar', { name })).toHaveCount(1);
  }

  // The creator sees all of it, and can end it only on their own page
  await creator.goto('/dashboard?tab=campaigns');
  await expect(creator.getByText('1 pledge to collect')).toBeVisible();
  await creator.getByRole('button', { name: `Manage ${campaign.title}` }).click();
  const manage = creator.getByRole('dialog', { name: `Manage: ${campaign.title}` });
  await expect(manage.getByRole('tab')).toHaveText(['Donations', 'Pledges', 'Volunteers']);
  await expect(manage.getByText('1 donation', { exact: true })).toBeVisible();
  await manage.getByRole('tab', { name: 'Pledges' }).click();
  await expect(manage.getByText('4 kg Rice')).toBeVisible();
  await manage.getByRole('tab', { name: 'Volunteers' }).click();
  await expect(manage.getByText('All-rounder')).toBeVisible();
  await creator.keyboard.press('Escape');
  // This opens the pledges first
  await creator.getByRole('button', { name: /pledge to collect/ }).click();
  await expect(manage.getByRole('tab', { name: 'Pledges' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'End campaign' })).toHaveCount(0);
});

test('a full part is done while the others go on, live', async ({ openAs }) => {
  const { creator, campaign } = await openDrive(openAs, 'Books and paint for the school');
  const visitor = await openAs();
  await visitor.goto(pageOf(campaign));
  const donateMoney = part(visitor, 'Money').getByRole('button', { name: 'Donate money' });
  await expect(donateMoney).toBeVisible();

  const donor = await openNewcomer(openAs, 'Big heart');
  await donate(donor, campaign, 1000);
  await expect(donateMoney).toHaveCount(0);
  await expect(part(visitor, 'Money').getByText('Complete')).toBeVisible();
  await expect(part(visitor, 'Money').getByText('₹1,000 raised')).toBeVisible();
  await expect(quantityOf(visitor, 'Rice')).toBeEnabled();

  await join(donor, campaign);
  await join(await openNewcomer(openAs, 'Second pair of hands'), campaign);
  await expect(part(visitor, 'Volunteers').getByText('All 2 places are taken')).toBeVisible();
  await expect(part(visitor, 'Volunteers').getByRole('button')).toHaveCount(0);
  await pledgeRice(donor, campaign, 10);
  await expect(part(visitor, 'Goods').getByText('Nothing more to pledge right now.')).toBeVisible();
  await expect(part(visitor, 'Goods').getByRole('button')).toHaveCount(0);

  await creator.goto('/dashboard?tab=notifications');
  await expect(creator.getByText(/raised its goal of ₹1,000\. It stays open/)).toBeVisible();
});

test('a creator ends a campaign', async ({ openAs }) => {
  const { creator, campaign } = await openDrive(openAs, 'Clean-up at the old fort');
  const helper = await openNewcomer(openAs, 'Early helper');
  await join(helper, campaign);
  await pledgeRice(helper, campaign, 2);
  await helper.goto(pageOf(campaign));
  await expect(helper.getByRole('button', { name: 'Leave campaign' })).toBeVisible();

  await creator.goto(pageOf(campaign));
  // Said once, not for every part
  await expect(creator.getByText('This is your campaign')).toHaveCount(1);
  await creator.getByRole('button', { name: 'End campaign' }).click();
  const question = creator.getByRole('dialog', { name: 'End this campaign?' });
  await expect(question).toContainText("you can't open it again");
  await expect(question).toContainText('still collect the goods');
  await expect(question).toContainText('Everyone who joined will be told');
  await question.getByRole('button', { name: 'Keep it open' }).click();
  await expect(question).toBeHidden();
  await creator.getByRole('button', { name: 'End campaign' }).click();
  await question.getByRole('button', { name: 'End campaign' }).dblclick();
  await expect(creator.getByText(/has ended\. Thank you for organizing it/)).toHaveCount(1);
  await expect(creator.getByText('Closed', { exact: true })).toBeVisible();
  await expect(creator.getByRole('button', { name: 'End campaign' })).toHaveCount(0);

  // The helper sees it at once, can still leave, and was told
  await expect(helper.getByText('This campaign has ended')).toHaveCount(1);
  await expect(helper.getByRole('button', { name: 'Donate money' })).toHaveCount(0);
  await expect(quantityOf(helper, 'Rice')).toHaveCount(0);
  await expect(helper.getByRole('button', { name: 'Leave campaign' })).toBeVisible();
  await helper.goto('/dashboard?tab=notifications');
  await expect(helper.getByText('The organizer ended "Clean-up at the old fort".')).toBeVisible();

  // The goods can still be collected
  await creator.getByRole('button', { name: 'Mark collected' }).click();
  await creator.getByRole('dialog').getByRole('button', { name: /collected/i }).click();
  await expect(itemRow(creator, 'Rice')).toContainText('2 of 10 kg received');
});

test('other types can be ended too, also from the dashboard', async ({ openAs }) => {
  const title = 'Morning run for the lake';
  const { page, campaign } = await openCreator(openAs, 'Runner', title);
  await moderate(await openAs('moderator'), campaign, 'approve');
  await page.goto('/dashboard?tab=campaigns');
  await page.getByRole('button', { name: `Manage ${title}` }).click();
  const manage = page.getByRole('dialog', { name: `Manage: ${title}` });
  await expect(manage.getByRole('tab')).toHaveCount(0);

  // Somebody else closed it a moment ago
  await moderate(await openAs('moderator'), campaign, 'close');
  await manage.getByRole('button', { name: 'End campaign' }).click();
  const question = page.getByRole('dialog', { name: 'End this campaign?' });
  await expect(question).not.toContainText('goods');
  await question.getByRole('button', { name: 'End campaign' }).click();
  await expect(page.getByText('Only active campaigns can be ended.')).toBeVisible();
  await expect(question).toBeHidden();
  await expect(manage.getByRole('button', { name: 'End campaign' })).toHaveCount(0);
  await expect(manage).toBeVisible();
});

test('drives are found by what they need, and on the map', async ({ openAs }) => {
  const PLACE = [73.1, 33.9];
  const at = (fields) => ({
    ...fields, location: { type: 'Point', coordinates: PLACE, address: 'High valley' },
  });
  const { creator, moderator } = await openDrive(openAs, 'Blankets and hands', at({ ...GOODS, ...PEOPLE }));
  const run = await createCampaign(creator, 'Run through the valley', 'participation', at({}));
  await moderate(moderator, run, 'approve');

  const page = await openAs();
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: PLACE[0], latitude: PLACE[1] });
  await page.goto('/');
  await page.getByRole('link', { name: 'Find a drive' }).click();
  await expect(typeButton(page, 'Community Drive')).toHaveAttribute('aria-pressed', 'true');
  const card = page.getByRole('article').filter({ hasText: 'Blankets and hands' });
  await expect(card).toBeVisible();
  await expect(page.getByRole('article').filter({ hasText: 'Run through the valley' })).toHaveCount(0);
  // One need with its stitches, and the other only by name
  await expect(card.getByText('0 of 10 kg of Rice received')).toBeVisible();
  await expect(card.getByRole('progressbar', { name: 'Goods collected' })).toBeVisible();
  await expect(card.getByRole('progressbar')).toHaveCount(1);
  await expect(card.getByText('Also needs volunteers')).toBeVisible();

  await page.getByRole('button', { name: 'Near me' }).click();
  const choose = async (type) => {
    await typeButton(page, type).click();
  };
  for (const [type, count] of [
    ['Goods Donation', 1], ['Participation', 2], ['Fundraising', 0], ['Community Drive', 1],
  ]) {
    await choose(type);
    await expect(page.getByText(
      count === 0 ? /no active campaigns within 25 km/ : `${count} active campaign${count > 1 ? 's' : ''} within 25 km`,
    )).toBeVisible();
  }
  await page.getByRole('button', { name: 'Blankets and hands' }).press('Enter');
  await expect(page.getByText('Community Drive · Less than 1 km away')).toBeVisible();
  await expect(page.getByRole('list', { name: 'What the markers mean' })).toContainText('Community Drive');
});

test('"What can you give?" shows a drive once, with all it can use', async ({ openAs }) => {
  const PLACE = [95.2, 5.6];
  const { campaign } = await openDrive(openAs, 'Harbour relief', {
    ...EVERYTHING, location: { type: 'Point', coordinates: PLACE, address: 'Harbour' },
  });
  const page = await openNewcomer(openAs, 'Generous guest');
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ longitude: PLACE[0], latitude: PLACE[1] });
  await page.goto('/give');
  await page.getByRole('button', { name: 'Use my location' }).click();
  await page.getByLabel('What do you have?').fill('3 kilo chawal, ₹500 and some time');
  await page.getByRole('button', { name: 'Find who needs it' }).click();

  const card = page.getByRole('article').filter({ hasText: campaign.title });
  await expect(card).toHaveCount(1);
  await expect(card.getByText('Also needs Rice and volunteers')).toBeVisible();
  await expect(card.getByText('Can also use your money and time')).toBeVisible();
  for (const name of ['Fundraisers near you', 'Places to help near you']) {
    await expect(page.getByRole('region', { name }))
      .toContainText('You can already help with this in a campaign above.');
  }

  // Without the goods, it moves to the fundraisers
  await page.getByRole('button', { name: 'Remove chawal' }).click();
  const fundraisers = page.getByRole('region', { name: 'Fundraisers near you' });
  await expect(fundraisers.getByRole('article')).toContainText('Can also use your time');
  await expect(card).toHaveCount(1);

  await page.getByRole('combobox', { name: 'Add something campaigns need' }).click();
  await page.getByRole('option', { name: 'Rice' }).click();
  await quantityOf(page, 'Rice').fill('3');
  await page.getByRole('combobox', { name: 'Unit of Rice' }).click();
  await page.getByRole('option', { name: 'kg' }).click();
  await card.getByRole('link', { name: 'Pledge 3 kg Rice' }).click();
  await expect(quantityOf(page, 'Rice')).toHaveValue('3');
});

test('payout details of a drive', async ({ openAs }) => {
  const { creator, campaign } = await openDrive(openAs, 'Roof for the clinic', { ...MONEY, ...GOODS });
  await creator.goto(`${pageOf(campaign)}/edit`);
  await expect(creator.getByLabel('UPI ID')).toHaveValue('creator@testbank');
  await creator.goto(pageOf(campaign));
  await creator.getByRole('button', { name: 'End campaign' }).click();
  await creator.getByRole('dialog').getByRole('button', { name: 'End campaign' }).click();
  await expect(creator.getByText('Closed', { exact: true })).toBeVisible();

  // Afterwards, only they can change
  await creator.goto(`${pageOf(campaign)}/edit`);
  await expect(creator.getByText('only its payout and contact details can be changed')).toBeVisible();
  await expect(creator.getByLabel('Title')).toHaveCount(0);
  await expect(creator.getByText('10 kg Rice')).toHaveCount(0);
  await creator.getByLabel('UPI ID').fill('other@testbank');
  await creator.getByRole('button', { name: 'Save changes' }).click();
  await expect(creator.getByText('Campaign updated successfully!')).toBeVisible();

  const admin = await openAs('admin');
  await admin.goto('/admin/campaigns');
  await admin.getByRole('tab', { name: /^Closed/ }).click();
  const review = await openReview(admin, campaign.title);
  await expect(review.getByText('other@testbank')).toBeVisible();

  // One that raises no money has none
  const { creator: other, campaign: second } = await openDrive(
    openAs, 'Hands for the clinic', { ...GOODS, ...PEOPLE },
  );
  await other.request.patch(`${API}/campaign/${second.slug}/end`);
  await other.goto(`${pageOf(second)}/edit`);
  await expect(other.getByText('only its contact details can be changed')).toBeVisible();
  await expect(other.getByLabel('UPI ID')).toHaveCount(0);
});

test('with large text on a small phone, the form to donate stays in its panel', async ({ openAs }) => {
  const page = await openAs();
  const browser = await page.context().newCDPSession(page);
  for (const [width, size] of [[320, 16], [320, 32], [340, 32], [360, 32]]) {
    const at = `${width}px, text of ${size}px`;
    await browser.send('Page.setFontSizes', { fontSizes: { standard: size, fixed: 13 } });
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/campaigns/books-for-the-village?donate=1000');
    await expect(page.getByLabel('Amount in whole rupees')).toHaveValue('1000');
    const outside = await page.getByLabel('Amount in whole rupees').evaluate((field) => {
      const { form } = field;
      const { left, right } = form.getBoundingClientRect();
      return [...form.querySelectorAll('*')].filter((one) => {
        const box = one.getBoundingClientRect();
        // Also the texts that the button shows later, such as "Opening payment…"
        return box.width > 0 && (box.right > right + 0.5 || box.left < left - 0.5);
      }).map((one) => one.outerHTML.slice(0, 80));
    });
    expect(outside, at).toEqual([]);
  }
});
