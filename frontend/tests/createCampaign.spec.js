import {
  API, chooseInAccount, expect, expectOnlyDigits, fillEvent, fillMoney, fillNewCampaign, fillStory,
  finishSteps, goNext, makeEvent, needBox, openNewcomer, PHOTO, settle, test, UPLOADED,
} from './helpers.js';

// The form for a new campaign. Nothing is saved here: journeys.spec.js counts
// the campaigns that wait for review, and it sends one for real.

const DESCRIPTION = 'A description that is long enough. '.repeat(3);

const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page) => page.getByRole('heading', { level: 2 });
const errors = (page) => page.getByRole('main').getByRole('alert');
const amountField = (page) => page.getByLabel('How much do you need?');
const quantityField = (page) => page.getByLabel(/^Quantity/);
const peopleField = (page) => page.getByLabel('Number of people', { exact: true });
const itemField = (page) => page.getByLabel('Item', { exact: true });
const stepList = (page) => page.getByRole('navigation', { name: 'Steps' });
const send = (page) => button(page, 'Send for review').click();
const leaveDialog = (page) => page.getByRole('dialog', { name: 'Leave without sending?' });

/** An answer of the server. `from` is a page of the website. */
const answerWith = (route, from, status, json) =>
  route.fulfill({
    status,
    json,
    headers: {
      'Access-Control-Allow-Origin': new URL(from.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
    },
  });

/**
 * Catch what is sent instead of saving it. `answer.status` and `answer.json` are
 * what the server says to it. Returns the list of what was sent.
 */
async function catchCampaigns(page, answer = {}) {
  const sent = [];
  await page.route(`${API}/campaign`, (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const campaign = route.request().postDataJSON();
    sent.push(campaign);
    return answerWith(route, page, answer.status ?? 201, answer.json ?? {
      status: 'success', data: { campaign: { slug: 'made-up', title: campaign.title } },
    });
  });
  return sent;
}

const CREATOR_UPI = {
  method: 'upi', upiId: 'creator@testbank', accountHolderName: '', accountNumber: '', ifsc: '',
};

test('every answer to what is needed sends the right type and data', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Every type');
  // It is refused, so that the next one can be tried with the same answers
  const refusal = { status: 500, json: { status: 'error', message: 'Not today' } };
  const sent = await catchCampaigns(page, refusal);
  await fillNewCampaign(page, 'Blankets for the winter', {
    fillNeeds: async () => {
      for (const name of ['Money', 'Goods', 'Volunteers']) await needBox(page, name).check();
      await amountField(page).fill('5000');
      await page.getByLabel('UPI ID').fill('creator@testbank');
      await itemField(page).fill('Rice');
      await quantityField(page).fill('10');
      await page.getByRole('combobox', { name: 'Unit' }).click();
      await page.getByRole('option', { name: 'kg' }).click();
      await button(page, 'Add another item').click();
      await itemField(page).nth(1).fill('Blankets');
      await quantityField(page).nth(1).fill('5');
      await peopleField(page).fill('20');
      await fillEvent(page);
    },
  });

  const story = {
    title: 'Blankets for the winter',
    description: DESCRIPTION.trim(),
    category: 'education',
    tags: [],
    coverImage: expect.stringMatching(UPLOADED),
    images: [],
    location: { type: 'Point', coordinates: [79.08, 21.14], address: 'Nagpur, India' },
  };
  const goals = {
    Money: { amountNeeded: 5000, payoutDetails: CREATOR_UPI },
    Goods: {
      items: [
        { name: 'Rice', needed: 10, unit: 'kg' },
        { name: 'Blankets', needed: 5, unit: 'pieces' },
      ],
    },
    Volunteers: { participantGoal: 20, ...makeEvent() },
  };

  // The payout details are always directly after the amount
  const parts = page.getByRole('main').getByRole('group', { name: /^(Money|Where should|Goods|Volunteers)/ });
  await button(page, 'Change what you need').click();
  await expect(parts).toHaveCount(4);
  for (const [index, name] of ['Money', 'Where should', 'Goods', 'Volunteers'].entries()) {
    await expect(parts.nth(index)).toContainText(name);
  }

  for (const [needs, type, line] of [
    [['Money'], 'fundraising', 'This will be a Fundraising campaign.'],
    [['Goods'], 'goods-donation', 'This will be a Goods Donation campaign.'],
    [['Volunteers'], 'participation', 'This will be a Participation campaign.'],
    [['Money', 'Goods'], 'community-drive', 'This will be a Community Drive.'],
    [['Money', 'Volunteers'], 'community-drive', 'This will be a Community Drive.'],
    [['Goods', 'Volunteers'], 'community-drive', 'This will be a Community Drive.'],
    [['Money', 'Goods', 'Volunteers'], 'community-drive', 'This will be a Community Drive.'],
  ]) {
    for (const name of Object.keys(goals)) await needBox(page, name).setChecked(needs.includes(name));
    await expect(page.getByText(line, { exact: true })).toBeVisible();
    await expect(page.getByText("You can't change what you need after you send the campaign")).toBeVisible();
    await button(page, 'Done').click();
    // Only what is chosen is there to check
    for (const [name, text] of [['Money', '₹5,000'], ['Goods', '10 kg Rice'], ['Volunteers', '20 people']]) {
      await expect(page.getByRole('definition').filter({ hasText: text }))
        .toHaveCount(needs.includes(name) ? 1 : 0);
    }
    const count = sent.length;
    await send(page);
    await expect(errors(page)).toHaveText('Not today');
    expect(sent).toHaveLength(count + 1);
    expect(sent.at(-1)).toEqual(Object.assign({ ...story, type }, ...needs.map((name) => goals[name])));
    await button(page, 'Change what you need').click();
  }

  // With a bank account. What it is written like doesn't matter
  await button(page, 'Bank account').click();
  await page.getByLabel("Account holder's name").fill(' Asha Rao ');
  await page.getByLabel('Account number').fill('123456789012');
  await page.getByLabel('IFSC code').fill('hdfc0001234');
  await button(page, 'Done').click();
  refusal.status = undefined;
  refusal.json = undefined;
  await send(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waiting for review');
  expect(sent.at(-1).payoutDetails).toEqual({
    ...CREATOR_UPI,
    method: 'bank',
    accountHolderName: 'Asha Rao',
    accountNumber: '123456789012',
    ifsc: 'HDFC0001234',
  });
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('link', { name: 'See your campaign' }))
    .toHaveAttribute('href', '/campaigns/made-up');
});

test('each step is checked by itself, and the first wrong field gets the focus', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Step by step');
  const sent = await catchCampaigns(page);
  await page.goto('/create-campaign');
  await expect(stepList(page).getByRole('button')).toHaveCount(0); // none was reached
  await expect(page.getByText('Example: The flood damaged 40 homes')).toBeVisible();

  await button(page, 'Next').click();
  await expect(page.getByLabel('Title')).toBeFocused();
  await expect(errors(page)).toHaveText([/Title must be/, /Description must be/, /select a category/]);
  // The example is needed most now
  await expect(page.getByText('Example: The flood damaged 40 homes')).toBeVisible();
  await expect(page.getByLabel('Description')).toHaveAccessibleDescription(/Example: .*at least 50/);
  await expect(stepList(page).getByText('Your story, has errors')).toBeVisible();
  await page.getByLabel('Title').fill('Blankets for the winter');
  await expect(errors(page)).toHaveCount(2);

  await fillStory(page, 'Blankets for the winter');
  await goNext(page, 'What you need');
  await expect(errors(page)).toHaveCount(0);
  for (const name of ['Money', 'Goods', 'Volunteers']) await expect(needBox(page, name)).not.toBeChecked();
  await button(page, 'Next').click();
  await expect(errors(page)).toHaveText('Choose at least one');
  await expect(needBox(page, 'Money')).toBeFocused();

  // Chosen from the last to the first, but checked in the order on the page
  for (const name of ['Volunteers', 'Goods', 'Money']) await needBox(page, name).check();
  await expect(errors(page)).toHaveCount(0);
  await button(page, 'Next').click();
  await expect(amountField(page)).toBeFocused();
  await expect(errors(page)).toHaveCount(8);
  // The errors go with their part
  await needBox(page, 'Money').uncheck();
  await needBox(page, 'Money').check();
  await expect(errors(page)).toHaveCount(6);
  await amountField(page).fill('0');
  await page.getByLabel('UPI ID').fill('creator@testbank');
  await itemField(page).fill('Rice');
  await quantityField(page).fill('10');
  await button(page, 'Add another item').click();
  await expect(itemField(page).nth(1)).toBeFocused();
  await itemField(page).nth(1).fill('rice');
  await quantityField(page).nth(1).fill('5');
  await page.getByRole('button', { name: 'Increase Number of people' }).click();
  await fillEvent(page);
  await button(page, 'Next').click();
  await expect(errors(page)).toHaveText(['Amount needed must be at least 1', 'This item is already listed']);
  await amountField(page).fill('10');
  await button(page, 'Remove item 2').click();
  await expect(button(page, 'Add another item')).toBeFocused();

  // "Back" doesn't check anything, and only what was reached can be opened
  await amountField(page).fill('');
  await button(page, 'Back').click();
  await expect(heading(page)).toHaveText('Your story');
  await expect(heading(page)).toBeFocused();
  await expect(stepList(page).getByRole('button')).toHaveText([/What you need/]);
  await stepList(page).getByRole('button').click();
  await expect(amountField(page)).toHaveValue('');
  await amountField(page).fill('10');
  await goNext(page, 'Place and photos');

  await button(page, 'Next').click();
  await expect(page.getByLabel('Address')).toBeFocused();
  await expect(errors(page)).toHaveText(['Address is required', 'Cover photo is required']);
  await page.getByLabel('Address').fill('Near the old temple');
  await button(page, 'Next').click();
  await expect(errors(page).first()).toContainText(/map/);
  await page.locator('.location-picker-map').click();
  await button(page, 'Next').click();
  await expect(page.locator('#campaign-cover')).toBeFocused();
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await goNext(page, 'Check and send');

  // Going back to change something, with an error in a step after it
  await button(page, 'Change what you need').click();
  await expect(heading(page)).toBeFocused();
  await expect(button(page, 'Back')).toHaveCount(0); // only "Done"
  await amountField(page).fill('');
  await stepList(page).getByRole('button', { name: 'Your story' }).click();
  await button(page, 'Done').click();
  await expect(heading(page)).toHaveText('What you need');
  await expect(amountField(page)).toBeFocused();
  await amountField(page).fill('750');
  await button(page, 'Done').click();
  await expect(heading(page)).toHaveText('Check and send');
  await expect(page.getByRole('definition').filter({ hasText: '₹750' })).toBeVisible();
  expect(sent).toHaveLength(0);
});

test('Enter goes on, but never sends the campaign', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Only the keyboard');
  const sent = await catchCampaigns(page);
  await page.goto('/create-campaign');

  await page.getByLabel('Title').fill('Blankets for the winter');
  await page.getByLabel('Description').fill(DESCRIPTION);
  await page.getByLabel('Description').press('Enter'); // a new line
  await page.getByLabel('Tags (optional)').fill('warm');
  await page.getByLabel('Tags (optional)').press('Enter');
  await expect(page.getByRole('list', { name: 'Added tags' })).toContainText('#warm');
  await page.getByLabel('Category').press('Enter');
  await expect(page.getByRole('option', { name: 'Education' })).toBeVisible();
  await page.keyboard.type('Edu');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Category')).toContainText('Education');
  await expect(heading(page)).toHaveText('Your story');
  await page.getByLabel('Title').press('Enter');
  await expect(heading(page)).toHaveText('What you need');

  // From the heading on with Tab only
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(needBox(page, 'Money')).toBeChecked();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type('500');
  await expect(amountField(page)).toHaveValue('500');
  await page.keyboard.press('Tab');
  await expect(button(page, 'UPI')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.type('creator@testbank');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Place and photos');

  await page.getByLabel('Address').fill('Nagpur');
  await page.getByLabel('Address').press('Enter'); // searches
  await page.getByRole('button', { name: 'Nagpur, India' }).press('Enter');
  await expect(heading(page)).toHaveText('Place and photos');
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await goNext(page, 'Check and send');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Check and send');
  expect(sent).toHaveLength(0);

  // The steps that aren't open can't be reached. Before the first button of
  // this one is the list of steps
  await button(page, 'Change your story').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(stepList(page).getByRole('button', { name: 'Place and photos' })).toBeFocused();
  const last = page.locator('div', { has: heading(page) }).last().locator('..');
  for (const name of ['Change what you need', 'Change place and photos', 'Back', 'Send for review']) {
    await button(page, name).focus();
    await expect(last.locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('main').locator(':focus')).toHaveCount(0);
});

test('payout details are nowhere but in the open form', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Private person');
  await catchCampaigns(page);
  const SECRETS = ['123456789012', 'HDFC0001234', 'Asha Rao'];

  /** What the browser keeps, and everything on the way to a server but the campaign. */
  const requests = [];
  page.on('request', (request) => {
    if (request.url() !== `${API}/campaign`) requests.push(request.url() + (request.postData() ?? ''));
  });
  const messages = [];
  page.on('console', (message) => messages.push(message.text()));
  const expectNoSecrets = async () => {
    const kept = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }, window.history.state, document.cookie, window.location.href]));
    const all = [kept, ...requests, ...messages].join('\n').toLowerCase();
    for (const secret of SECRETS) expect(all).not.toContain(secret.toLowerCase());
  };

  const fillBank = async () => {
    await needBox(page, 'Money').check();
    await expect(page.getByText("Only you and Utthan's admins can see this. You can change it later.")).toBeVisible();
    await amountField(page).fill('5000');
    await expect(button(page, 'UPI')).toHaveAttribute('aria-pressed', 'true');
    await button(page, 'Bank account').click();
    for (const [label, value] of [
      ["Account holder's name", 'Asha Rao'], ['Account number', SECRETS[0]], ['IFSC code', SECRETS[1]],
    ]) {
      await page.getByLabel(label).fill(value);
      await expect(page.getByLabel(label)).toHaveAttribute('autocomplete', 'off');
    }
    await expectNoSecrets();
  };
  await fillNewCampaign(page, 'Blankets for the winter', { fillNeeds: fillBank });
  await expectNoSecrets();

  // The last step has only the end of the number, also where nobody sees it
  const last = page.locator('div', { has: heading(page) }).last().locator('..');
  await expect(last).toContainText('Asha Rao');
  await expect(last).toContainText('Account ending in 9012');
  await expect(last).toContainText('HDFC0001234');
  expect(await last.evaluate((box) => box.outerHTML)).not.toContain(SECRETS[0]);

  // Taking the money back and choosing it again keeps them in the form
  await button(page, 'Change what you need').click();
  await needBox(page, 'Money').uncheck();
  await expect(page.getByLabel('Account number')).toHaveCount(0);
  await needBox(page, 'Money').check();
  await expect(page.getByLabel('Account number')).toHaveValue(SECRETS[0]);

  // Leaving and coming back doesn't
  await page.getByRole('link', { name: 'Campaigns', exact: true }).first().click();
  await leaveDialog(page).getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL('/campaigns');
  await page.goBack();
  await expect(heading(page)).toHaveText('Your story');
  await expect(page.getByLabel('Title')).toHaveValue('');
  await expectNoSecrets();
  await fillStory(page, 'Blankets for the winter');
  await goNext(page, 'What you need');
  await needBox(page, 'Money').check();
  await expect(page.getByLabel('UPI ID')).toHaveValue('');
  await button(page, 'Bank account').click();
  await expect(page.getByLabel('Account number')).toHaveValue('');
});

test('photos have their own progress, error and second try', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Photographer');
  const sent = await catchCampaigns(page);
  await fillStory(page, 'Blankets for the winter');
  await goNext(page, 'What you need');
  await fillMoney(page);
  await goNext(page, 'Place and photos');
  const cover = page.getByRole('group', { name: 'Cover photo' });
  const more = page.getByRole('group', { name: 'More photos (optional)' });

  // What can't be a photo is refused at once, with the reason
  await page.locator('#campaign-cover').setInputFiles({ ...PHOTO, name: 'notes.txt', mimeType: 'text/plain' });
  await expect(cover.getByRole('alert')).toContainText('notes.txt is not a JPEG, PNG, WebP or GIF image.');
  await page.locator('#campaign-cover').setInputFiles({ ...PHOTO, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(cover.getByRole('alert')).toContainText('photo.png is too large. The limit is 5 MB.');

  // The first one is on its way, the second one fails
  let letGo;
  const waiting = new Promise((resolve) => { letGo = resolve; });
  let uploads = 0;
  await page.route(`${API}/upload`, async (route) => {
    uploads += 1;
    if (uploads === 1) await waiting;
    if (uploads === 2) return route.abort();
    return route.fallback();
  });
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await expect(cover.getByRole('alert')).toHaveCount(0);
  await expect(cover.getByRole('progressbar', { name: 'Uploading cover photo' })).toBeVisible();
  await expect(page.locator('#campaign-cover')).toHaveCount(0); // there is only one

  /** Drop files on the box, the way the browser says it. */
  const drop = async (names) => {
    const data = await page.evaluateHandle(({ files, base64 }) => {
      const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
      const transfer = new DataTransfer();
      for (const name of files) {
        const type = name.endsWith('.png') ? 'image/png' : 'text/plain';
        transfer.items.add(new File([bytes], name, { type }));
      }
      return transfer;
    }, { files: names, base64: PHOTO.buffer.toString('base64') });
    const box = more.locator('label', { has: page.locator('input') });
    await box.dispatchEvent('dragover', { dataTransfer: data });
    await expect(box).toHaveClass(/(^| )border-foreground/);
    await box.dispatchEvent('drop', { dataTransfer: data });
    if (await box.count()) await expect(box).not.toHaveClass(/(^| )border-foreground/);
  };
  await drop(['one.png']);
  await expect(more.getByRole('alert')).toContainText('Unable to connect');
  await drop(['two.png', 'notes.txt', 'three.png']);
  await expect(more.getByRole('img')).toHaveCount(3);
  await expect(more.getByRole('alert')).toContainText(['Unable to connect', 'notes.txt is not a JPEG']);

  // One that failed has to be tried again or removed. One on its way is fine
  await page.getByLabel('Address').fill('Nagpur');
  await page.getByLabel('Address').press('Enter');
  await page.getByRole('button', { name: 'Nagpur, India' }).click();
  await button(page, 'Next').click();
  await expect(more.getByRole('alert').last()).toContainText("Try the photo that wasn't uploaded again, or remove it");
  await more.getByRole('button', { name: 'Try again with photo 1' }).click();
  await expect(more.getByRole('progressbar')).toHaveCount(0);
  await expect(more.getByRole('button', { name: /Try again/ })).toHaveCount(0);
  await more.getByRole('button', { name: 'Remove photo 3' }).click();
  await expect(more).toBeFocused();
  await expect(more.getByRole('alert')).toHaveCount(0);
  await expect(more).toContainText('2 of 8 photos');
  await goNext(page, 'Check and send');

  // Sending waits for the cover photo, and asks before it is left alone
  await expect(page.getByText('1 photo is still being uploaded.')).toBeVisible();
  await send(page);
  await expect(page.getByRole('button', { name: /^Send for review/ })).toBeDisabled();
  await expect(page.getByText('Uploading photos…').first()).toBeVisible();
  await page.getByRole('link', { name: 'Campaigns', exact: true }).first().click();
  await leaveDialog(page).getByRole('button', { name: 'Stay' }).click();
  await expect(leaveDialog(page)).toHaveCount(0);
  expect(sent).toHaveLength(0);
  letGo();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waiting for review');
  expect(sent).toHaveLength(1);
  expect(sent[0].coverImage).toMatch(UPLOADED);
  expect(sent[0].images).toHaveLength(2);
});

test('a photo that fails while it is sent opens its step again, and eight are the most', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Bad connection');
  const sent = await catchCampaigns(page);
  await fillNewCampaign(page, 'Blankets for the winter');
  await button(page, 'Change place and photos').click();
  const more = page.getByRole('group', { name: 'More photos (optional)' });

  let stop;
  await page.route(`${API}/upload`, async (route) => {
    await new Promise((resolve) => { stop = resolve; });
    await route.abort();
  });
  await page.locator('#campaign-photos').setInputFiles(PHOTO);
  await button(page, 'Done').click();
  await send(page);
  await expect(page.getByText('Uploading photos…').first()).toBeVisible();
  stop();
  await expect(heading(page)).toHaveText('Place and photos');
  await expect(page.locator('#campaign-photos')).toBeFocused();
  await expect(more.getByRole('alert').last()).toContainText('or remove it');
  expect(sent).toHaveLength(0);

  await page.unroute(`${API}/upload`);
  await more.getByRole('button', { name: 'Remove photo 1' }).click();
  await page.locator('#campaign-photos').setInputFiles(Array.from({ length: 9 }, () => PHOTO));
  await expect(more.getByRole('img')).toHaveCount(8);
  await expect(more.getByRole('alert')).toHaveText('You can add at most 8 photos.');
  await expect(page.locator('#campaign-photos')).toHaveCount(0);
  await expect(more).toBeFocused();
});

test('what the server refuses is said at its field', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Refused');
  const refusal = {};
  await catchCampaigns(page, refusal);
  await fillNewCampaign(page, 'Blankets for the winter');

  const say = (message, status = 400) => {
    Object.assign(refusal, { status, json: { status: status < 500 ? 'fail' : 'error', message } });
  };
  for (const [message, step, field] of [
    ['Campaign title cannot exceed 100 characters', 'Your story', page.getByLabel('Title')],
    ['Invalid UPI ID format', 'What you need', page.getByLabel('UPI ID')],
    ['The address cannot exceed 500 characters.', 'Place and photos', page.getByLabel('Address')],
  ]) {
    say(`Invalid input data, ${message}`);
    await send(page);
    await expect(heading(page)).toHaveText(step);
    await expect(field).toBeFocused();
    await expect(errors(page)).toHaveText(message);
    await button(page, 'Done').click();
    await expect(heading(page)).toHaveText('Check and send');
  }

  // Not about a field
  say('Too many requests', 429);
  await send(page);
  await expect(errors(page)).toHaveText('Too many requests');
  await expect(heading(page)).toHaveText('Check and send');
});

test('leaving with answers asks first', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'In a hurry');
  await catchCampaigns(page);
  const campaigns = page.getByRole('link', { name: 'Campaigns', exact: true }).first();
  const title = page.getByLabel('Title');
  const dialog = leaveDialog(page);

  // Not without answers
  await page.goto('/campaigns');
  await page.getByRole('link', { name: 'Start a campaign' }).first().click();
  await expect(title).toBeVisible();
  await campaigns.click();
  await expect(page).toHaveURL('/campaigns');
  await page.getByRole('link', { name: 'Start a campaign' }).first().click();

  await title.fill('Blankets for the winter');
  for (const leave of [
    () => campaigns.click(),
    () => page.goBack(),
    () => chooseInAccount(page, 'Profile'),
    () => chooseInAccount(page, 'Log out'),
  ]) {
    await leave();
    await expect(dialog).toContainText('Your answers and photos will be lost.');
    await dialog.getByRole('button', { name: 'Stay' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/create-campaign');
    await expect(title).toHaveValue('Blankets for the winter');
  }

  // The browser asks before it loads the page again
  const asked = [];
  page.on('dialog', (question) => {
    asked.push(question.type());
    question.accept();
  });
  await page.reload();
  expect(asked).toEqual(['beforeunload']);
  await expect(title).toHaveValue('');
  await page.reload(); // empty again
  expect(asked).toHaveLength(1);

  // Logging out goes on after "Leave", and to the home page
  await title.fill('Blankets for the winter');
  await chooseInAccount(page, 'Log out');
  await dialog.getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('nothing is asked after sending, or when the session has ended', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'All done');
  await catchCampaigns(page);
  await fillNewCampaign(page, 'Blankets for the winter');
  await send(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waiting for review');
  await page.getByRole('link', { name: 'My campaigns' }).click();
  await expect(page).toHaveURL('/dashboard?tab=campaigns');

  await fillStory(page, 'Blankets for the winter');
  await page.context().clearCookies();
  await button(page, 'Suggest category and tags').click();
  await expect(page).toHaveURL('/login');
  await expect(leaveDialog(page)).toHaveCount(0);
});

test('buttons that wait for an answer keep their size and the focus', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Patient');
  let answer;
  for (const address of ['**/api/places/search', '**/ai/suggest-tags']) {
    await page.route(address, async (route) => {
      await new Promise((done) => { answer = done; });
      await route.fallback();
    });
  }
  const press = async (name, busyName, readOut) => {
    const one = page.getByRole('button', { name: new RegExp(`^${name}`) });
    const before = await one.boundingBox();
    await one.press('Enter');
    await expect(one).toBeDisabled();
    await expect(one.locator('.animate-spin')).toBeVisible();
    await expect(one).toHaveAccessibleName(busyName);
    // The loading sign can only be seen
    await expect(page.locator('[role="status"], [aria-live="polite"]').filter({ hasText: readOut }))
      .toBeAttached();
    await expect(one).toBeFocused();
    const { width, height } = await one.boundingBox();
    expect([width, height]).toEqual([before.width, before.height]);
    // The button is faster than its request
    await expect.poll(() => typeof answer).toBe('function');
    answer();
    answer = undefined;
    await expect(one).toBeEnabled();
    await expect(one).toBeFocused();
    await expect(one).toHaveAccessibleName(name);
  };

  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await fillStory(page, 'Blankets for the winter');
    await press('Suggest category and tags', 'Suggest category and tags , asking', 'Asking…');
    await goNext(page, 'What you need');
    await fillMoney(page);
    await goNext(page, 'Place and photos');
    const field = page.getByLabel('Address');
    // The example in the field can be read, also on a phone
    expect(await field.evaluate((one) => one.scrollWidth <= one.clientWidth)).toBe(true);
    await field.fill('Nagpur');
    await press('Search', 'Search', 'Searching…');
    await expect(button(page, 'Nagpur, India')).toBeVisible();
    await page.evaluate(() => sessionStorage.clear());
  }
});

test('on a phone, the menu asks before leaving too', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'On the phone');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/create-campaign');
  await expect(page.getByText('Step 1 of 4')).toBeVisible();
  await expect(stepList(page)).toBeHidden();
  await page.getByLabel('Title').fill('Blankets for the winter');

  const menu = page.getByRole('dialog', { name: 'Menu' });
  for (const answer of ['Stay', 'Leave']) {
    await page.getByRole('button', { name: 'Open menu' }).click();
    await menu.getByRole('link', { name: 'Campaigns' }).click();
    await leaveDialog(page).getByRole('button', { name: answer }).click();
    await expect(leaveDialog(page)).toHaveCount(0);
    if (answer === 'Stay') {
      await expect(page.getByLabel('Title')).toHaveValue('Blankets for the winter');
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    }
  }
  await expect(page).toHaveURL('/campaigns');
  await expect(menu).toHaveCount(0);
});

for (const colorScheme of ['light', 'dark']) {
  test(`every step fits on every screen, ${colorScheme}`, async ({ openAs }) => {
    const page = await openNewcomer(openAs, 'Any screen');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

    const expectFits = async () => {
      for (const [width, size] of [[320, 100], [360, 100], [768, 100], [960, 100], [1280, 100], [360, 200], [1280, 200]]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate((value) => { document.documentElement.style.fontSize = `${value}%`; }, size);
        await settle(page);
        const wide = await page.evaluate(() =>
          [...document.querySelectorAll('main *')]
            .filter((one) => !one.closest('.leaflet-container, .sr-only') && one.getBoundingClientRect().right > window.innerWidth + 0.5)
            .map((one) => one.outerHTML.slice(0, 120)));
        const where = `${await heading(page).textContent()} at ${width}px and ${size}%`;
        expect(wide, where).toEqual([]);
        // Nor a word that is longer than its box
        expect(await page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth), where).toBe(0);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    };

    await page.goto('/create-campaign');
    await button(page, 'Next').click();
    await expectFits();
    await fillStory(page, `Blankets ${'verylongword'.repeat(6)}`);
    await goNext(page, 'What you need');
    await button(page, 'Next').click();
    for (const name of ['Money', 'Goods', 'Volunteers']) await needBox(page, name).check();
    await button(page, 'Bank account').click();
    await button(page, 'Add another item').click();
    await button(page, 'Next').click();
    await expect(errors(page)).toHaveCount(12);
    await expectFits();
    await button(page, 'Remove item 2').click();
    await needBox(page, 'Volunteers').uncheck();
    await amountField(page).fill('500');
    await page.getByLabel("Account holder's name").fill('Asha '.repeat(15));
    await page.getByLabel('Account number').fill('123456789012345678');
    await page.getByLabel('IFSC code').fill('HDFC0001234');
    await itemField(page).fill('blankets'.repeat(12));
    await quantityField(page).fill('100000');
    await goNext(page, 'Place and photos');
    await expect(page.locator('.location-picker-map')).toBeVisible();
    await button(page, 'Next').click();
    await expectFits();
    await page.locator('#campaign-cover').setInputFiles(PHOTO);
    await page.locator('#campaign-photos').setInputFiles([PHOTO, PHOTO, PHOTO]);
    await page.getByLabel('Address').fill('Nagpur');
    await page.getByLabel('Address').press('Enter');
    await page.getByRole('button', { name: 'Nagpur, India' }).click();
    await expectFits();
    await goNext(page, 'Check and send');
    await expectFits();
  });
}

test('the map has its size when its step is opened again', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Map reader');
  await catchCampaigns(page);
  await page.setViewportSize({ width: 700, height: 800 });
  await fillNewCampaign(page, 'Blankets for the winter');
  // The window changes while the map can't be seen
  await page.setViewportSize({ width: 1280, height: 800 });
  await button(page, 'Change place and photos').click();
  const map = page.locator('.location-picker-map');
  const marker = map.getByRole('button', { name: 'Marker' });
  await expect(marker).toBeVisible();
  await expect.poll(async () => {
    const [outer, inner] = [await map.boundingBox(), await marker.boundingBox()];
    return Math.abs(inner.x + inner.width / 2 - (outer.x + outer.width / 2));
  }).toBeLessThan(3);
});

test('only typing changes the amount, which is written out below it', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Mouse user');
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // places are measured here
  await fillStory(page, 'Blankets for the winter');
  await goNext(page, 'What you need');
  await needBox(page, 'Money').check();
  const amount = amountField(page);
  await expect(amount).toHaveAccessibleDescription('');
  // Both at the same moment, because the part slides in
  const distance = () => amount.evaluate((field) =>
    document.getElementById('payout-upiId').getBoundingClientRect().y - field.getBoundingClientRect().y);
  const before = await distance();
  for (const [text, written] of [['1', '₹1'], ['100000', '₹1,00,000'], ['12500000', '₹1,25,00,000']]) {
    await amount.fill(text);
    await expect(amount).toHaveAccessibleDescription(written);
  }
  expect(await distance()).toBeCloseTo(before, 1); // nothing moved
  await expectOnlyDigits(page, amount);

  // The fields with − and + don't listen to the wheel either
  await needBox(page, 'Goods').check();
  await quantityField(page).fill('100000');
  await quantityField(page).hover();
  await page.mouse.wheel(0, 200);
  await page.mouse.wheel(0, -100);
  await expect(quantityField(page)).toHaveValue('100000');
});

test('from 768px every item is one line, with the labels once', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Shopkeeper');
  await page.emulateMedia({ reducedMotion: 'reduce' }); // places are measured here
  await page.setViewportSize({ width: 768, height: 800 });
  await fillStory(page, 'Blankets for the winter');
  await goNext(page, 'What you need');
  await needBox(page, 'Goods').check();
  await button(page, 'Add another item').click();
  await button(page, 'Add another item').click();
  const items = page.getByRole('group', { name: /^Item \d$/ });
  await expect(items).toHaveCount(3);

  /** How many of these words are on the screen, without those for screen readers only. */
  const countSeen = (text) =>
    page.getByRole('group', { name: 'Goods' }).getByText(text, { exact: true }).evaluateAll((all) =>
      all.filter((one) => one.getBoundingClientRect().width > 1).length);
  const partsOf = (item) => [
    item.getByLabel('Item', { exact: true }),
    item.locator('[data-slot=quantity-field] [role=group]'),
    item.getByRole('combobox', { name: 'Unit' }),
  ];

  for (const width of [768, 960, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const label of ['Item', 'Quantity', 'Unit']) expect(await countSeen(label)).toBe(1);
    expect(await countSeen('Item 1')).toBe(0);
    const lefts = [];
    for (let index = 0; index < 3; index += 1) {
      const item = items.nth(index);
      await expect(item.getByLabel('Quantity', { exact: true })).toBeVisible();
      const remove = item.getByRole('button', { name: `Remove item ${index + 1}` });
      const boxes = await Promise.all([...partsOf(item), remove].map((part) => part.boundingBox()));
      for (const { y, height } of boxes) {
        expect(y).toBeCloseTo(boxes[0].y, 0);
        expect(height).toBeCloseTo(46, 0);
      }
      lefts.push(boxes.map(({ x }) => Math.round(x)).join());
    }
    expect(new Set(lefts).size).toBe(1); // columns
  }

  // Below that, each has its own labels and number
  await page.setViewportSize({ width: 767, height: 800 });
  for (const label of ['Item', 'Quantity', 'Unit']) expect(await countSeen(label)).toBe(3);
  expect(await countSeen('Item 1')).toBe(1);

  await page.setViewportSize({ width: 768, height: 800 });
  await itemField(page).nth(2).fill('Rice');
  await button(page, 'Remove item 1').click();
  await expect(button(page, 'Add another item')).toBeFocused();
  await expect(itemField(page).nth(1)).toHaveValue('Rice');
  await button(page, 'Remove item 1').click();
  await expect(page.getByRole('button', { name: /^Remove item/ })).toHaveCount(0); // one has to stay
});

for (const colorScheme of ['light', 'dark']) {
  test(`an empty checkbox is only a border, ${colorScheme}`, async ({ openAs }) => {
    const page = await openNewcomer(openAs, 'Box ticker');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await fillStory(page, 'Blankets for the winter');
    await goNext(page, 'What you need');
    const box = needBox(page, 'Money');
    const tick = box.locator('xpath=following-sibling::*');
    const text = await page.locator('body').evaluate((body) => getComputedStyle(body).color);

    await expect(box).toHaveCSS('appearance', 'none');
    await expect(box).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(box).toHaveCSS('border-top-width', /^1(\.5)?px$/);
    await expect(tick).toHaveCSS('opacity', '0');
    await box.check();
    await expect(box).toHaveCSS('background-color', text);
    await expect(tick).toHaveCSS('opacity', '1');
  });
}

test('the description grows, the steps are in line, and tags stay whole', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Careful reader');
  await page.goto('/create-campaign');
  const description = page.getByLabel('Description');
  const heightOf = async () => (await description.boundingBox()).height;
  expect(await heightOf()).toBeCloseTo(160, 0);
  await description.fill('A line.\n'.repeat(10));
  const grown = await heightOf();
  expect(grown).toBeGreaterThan(200);
  expect(grown).toBeLessThan(400);
  await description.fill('A line.\n'.repeat(60));
  expect(await heightOf()).toBeCloseTo(400, 0);

  // The circles below the first letter of the title, the first one next to the heading
  const middle = ({ y, height }) => y + height / 2;
  const expectInLine = async () => {
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    const circles = stepList(page).locator('span[aria-hidden]');
    for (const circle of await circles.all()) {
      const { x, width } = await circle.boundingBox();
      expect(x).toBeCloseTo(title.x, 0);
      expect(width).toBeCloseTo(28, 0);
    }
    const first = middle(await circles.first().boundingBox());
    expect(Math.abs(first - middle(await heading(page).boundingBox()))).toBeLessThan(1);
  };
  for (const width of [960, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expectInLine();
  }
  await description.fill('');
  await button(page, 'Next').click();
  await expect(stepList(page).getByText('has errors')).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectInLine();

  await fillStory(page, 'Blankets for the winter');
  const tags = ['winter-blankets-for-children', 'flood-relief', 'nagpur', 'warm-clothes-for-the-night', 'help'];
  await page.getByLabel('Tags (optional)').fill(`${tags.join(',')},`);
  await finishSteps(page);
  const chips = page.getByRole('definition').getByRole('listitem').filter({ hasText: '#' });
  await expect(chips).toHaveText(tags.map((tag) => `#${tag}`));
  for (const width of [320, 360, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const chip of await chips.all()) expect((await chip.boundingBox()).height).toBeLessThan(30);
  }
});

test('a divider stands between the steps and the form, as long as the steps', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Line drawer');
  await page.emulateMedia({ reducedMotion: 'reduce' }); // places are measured here
  await page.goto('/profile');
  const colour = await page.locator('[data-slot=divider]').evaluate((one) => getComputedStyle(one).backgroundColor);

  const divider = stepList(page).locator('[data-slot=divider]');
  const circles = stepList(page).locator('span[aria-hidden]');
  const boxOf = (locator) => locator.boundingBox();
  const lengths = new Set();

  const expectLayout = async () => {
    for (const [width, column, space] of [[960, 200, 32], [1199, 200, 32], [1200, 256, 56], [1440, 256, 56]]) {
      await page.setViewportSize({ width, height: 800 });
      for (const place of ['top', 'bottom']) {
        await page.evaluate((at) => window.scrollTo(0, at === 'top' ? 0 : document.body.scrollHeight), place);
        await expect(divider).toBeInViewport({ ratio: 1 });
        const [title, line, first, last, form] = await Promise.all([
          boxOf(page.getByRole('heading', { level: 1 })), boxOf(divider),
          boxOf(circles.first()), boxOf(circles.last()), boxOf(heading(page)),
        ]);
        expect(line.width).toBe(1);
        expect(line.x - title.x).toBeCloseTo(column + space, 0);
        expect(form.x - line.x - 1).toBeCloseTo(space, 0);
        expect(form.width).toBeLessThanOrEqual(672);
        if (width >= 1200) expect(form.width).toBeCloseTo(672, 0);
        // From the first circle to the last one, also after scrolling
        expect(line.y).toBeCloseTo(first.y, 0);
        expect(line.y + line.height).toBeCloseTo(last.y + last.height, 0);
        lengths.add(Math.round(line.height));
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
    // Above the form there are no steps, and no divider
    for (const width of [360, 768, 959]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(divider).toBeHidden();
    }
    await page.setViewportSize({ width: 1440, height: 800 });
  };

  await page.goto('/create-campaign');
  await expect(divider).toHaveCSS('background-color', colour);
  await button(page, 'Next').click(); // with errors
  await expect(errors(page)).toHaveCount(3);
  await expectLayout();
  await fillStory(page, 'Blankets for the winter');
  await goNext(page, 'What you need');
  await needBox(page, 'Goods').check();
  await button(page, 'Add another item').click();
  await button(page, 'Add another item').click();
  await button(page, 'Next').click();
  await expect(errors(page)).toHaveCount(6);
  await expectLayout();

  // The goods still fit on one line where the form is narrowest
  await page.setViewportSize({ width: 960, height: 800 });
  for (const item of await page.getByRole('group', { name: /^Item \d$/ }).all()) {
    const name = await boxOf(item.getByLabel('Item', { exact: true }));
    const remove = await boxOf(item.getByRole('button', { name: /^Remove/ }));
    expect(remove.y).toBeCloseTo(name.y, 0);
  }
  await page.setViewportSize({ width: 1440, height: 800 });
  await needBox(page, 'Goods').uncheck();
  await fillMoney(page);
  await goNext(page, 'Place and photos');
  await expect(page.locator('.location-picker-map')).toBeVisible();
  await expectLayout();
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await page.getByLabel('Address').fill('Nagpur');
  await page.getByLabel('Address').press('Enter');
  await page.getByRole('button', { name: 'Nagpur, India' }).click();
  await goNext(page, 'Check and send');
  await expectLayout();
  expect(lengths.size).toBe(1);
});
