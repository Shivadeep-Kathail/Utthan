import {
  API, chooseInAccount, chooseInMenu, createCampaign, DRIVE, expect, moderate, openNewcomer, PHOTO,
  settle, test,
} from './helpers.js';

// The page to edit a campaign. Its campaigns await review. journeys.spec.js
// counts them, so the name of this file has to come after it.

const TITLE = 'Rebuild homes after the flood';
const OTHER_TITLE = 'Rebuild every home after the flood';
const BANK = {
  method: 'bank', accountHolderName: 'Asha Rao', accountNumber: '123456789012', ifsc: 'HDFC0001234',
};

const button = (page, name) => page.getByRole('button', { name, exact: true });
const section = (page, name) => page.getByRole('region', { name, exact: true });
const summary = (page) => page.getByRole('alert').filter({ hasText: 'Please check these fields' });
const save = (page) => button(page, 'Save changes').click();
const leaveDialog = (page) => page.getByRole('dialog', { name: 'Leave without saving?' });
const reviewDialog = (page) => page.getByRole('dialog', { name: 'Send for review again?' });
/** It was saved, and the page of the campaign is there. */
const expectSaved = async (page, address) => {
  await expect(page).toHaveURL(address);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLE);
};
/** The row with the button. While something is changed, it is the bar. */
const row = (page) => page.locator('main form > :last-child');
const unsaved = (page) => row(page).getByText('Unsaved changes', { exact: true });
const campaignsLink = (page) => page.getByRole('link', { name: 'Campaigns', exact: true }).first();

/**
 * Open the edit page of a new campaign. The page is told that the campaign has
 * this `status`, and what it saves is only written down, in `sent`. The server
 * says what is in `answer` to it.
 *
 * The campaign belongs to `owner`, and otherwise to the one who edits it.
 */
async function openEdit(page, { owner = page, type = 'community-drive', fields = DRIVE, status = 'pending' } = {}) {
  const campaign = await createCampaign(owner, TITLE, type, fields);
  const sent = [];
  const answer = {};
  await page.route(`${API}/campaign/${campaign.slug}`, async (route) => {
    const response = await route.fetch({ method: 'GET', postData: undefined });
    const json = await response.json();
    json.data.campaign.status = status;
    if (route.request().method() === 'PATCH') {
      sent.push(route.request().postDataJSON());
      if (answer.status) return route.fulfill({ response, status: answer.status, json: answer.json });
      json.data.campaign.status = answer.newStatus ?? status;
    }
    return route.fulfill({ response, json });
  });
  await page.goto(`/campaigns/${campaign.slug}/edit`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit campaign');
  return { campaign, sent, answer, address: `/campaigns/${campaign.slug}` };
}

test('all sections are on one page, and what is needed is locked', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'One page');
  const { sent, address, campaign } = await openEdit(page, { fields: { ...DRIVE, payoutDetails: BANK } });
  await expect(page.getByRole('heading', { level: 2 }))
    .toHaveText(['Your story', 'Contact', 'What you need', 'Place and photos']);
  await expect(page.getByRole('navigation', { name: 'Steps' })).toHaveCount(0);
  await expect(button(page, 'Save changes')).toHaveCount(1);
  await expect(page.getByLabel('Title')).toHaveValue(TITLE);
  await expect(page.getByLabel('Address')).toHaveValue('Delhi');
  await expect(page.locator('.location-picker-map .leaflet-marker-icon')).toBeVisible();

  // Locked, without anything to press or type in
  const needs = section(page, 'What you need');
  await expect(needs.getByText("This can't be changed.", { exact: true })).toBeVisible();
  await expect(needs.getByRole('term')).toHaveText(['Type', 'Money', 'Goods', 'Volunteers']);
  await expect(needs.getByRole('definition'))
    .toHaveText(['Community Drive', '₹1,000', '10 kg Rice', '5 people']);
  await expect(needs.getByRole('checkbox')).toHaveCount(1); // of the date, see below
  await expect(needs.getByRole('spinbutton')).toHaveCount(0);

  // When it takes place can be changed. As long as it isn't, it isn't sent
  const event = needs.getByRole('group', { name: 'When does it take place?' });
  await expect(event.getByRole('checkbox')).not.toBeChecked();
  await expect(event.getByLabel('Starts at')).toHaveValue('10:00');

  // The payout details can be changed, and are only in this form
  const payout = needs.getByRole('group', { name: 'Where should we send the money?' });
  await expect(payout.getByText("Only you and Utthan's admins can see this.", { exact: true })).toBeVisible();
  await expect(payout.getByRole('textbox')).toHaveCount(3);
  await expect(button(page, 'Bank account')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Account number')).toHaveValue(BANK.accountNumber);
  await expect(page.getByLabel('Account number')).toHaveAttribute('autocomplete', 'off');
  const kept = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, window.history.state, window.location.href]));
  for (const secret of [BANK.accountNumber, BANK.ifsc, BANK.accountHolderName]) expect(kept).not.toContain(secret);

  await expect(page.getByText('Your campaign will be reviewed before going live.')).toBeVisible();
  await page.getByLabel('IFSC code').fill('sbin0001234');
  await save(page);
  await expect(page.getByText('Campaign updated successfully!')).toBeVisible();
  await expectSaved(page, address);
  expect(sent).toEqual([{
    title: TITLE,
    description: campaign.description,
    category: 'education',
    tags: [],
    location: { type: 'Point', coordinates: [77.2, 28.6], address: 'Delhi' },
    coverImage: 'https://example.com/cover.png',
    images: [],
    payoutDetails: { ...BANK, ifsc: 'SBIN0001234', upiId: '' },
  }]);
});

test('what is wrong is listed above the button, and leads to its field', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Full of mistakes');
  const { sent, address } = await openEdit(page);
  const title = page.getByLabel('Title');
  await expect(page.locator('.location-picker-map')).toBeVisible();
  await title.fill('Short');
  await page.getByLabel('Description').fill('Short');
  await page.getByLabel('Tags (optional)').fill('x');
  await page.getByLabel('UPI ID').fill('nonsense');
  await page.getByLabel('Address').fill('');
  await button(page, 'Remove cover photo').click();
  await expect(summary(page)).toHaveCount(0); // not before they try

  await save(page);
  await expect(title).toBeFocused(); // the first one
  await expect(title).toBeInViewport({ ratio: 1 });
  const lines = summary(page).getByRole('link');
  await expect(lines).toHaveText([
    'Title must be at least 10 characters',
    'Description must be at least 50 characters',
    /^Each tag needs 2 to 30 letters/,
    'Enter a valid UPI ID (e.g. name@bank)',
    'Address is required',
    'Cover photo is required',
  ]);
  for (const [line, field] of [
    [0, title], [1, page.getByLabel('Description')], [2, page.getByLabel('Tags (optional)')],
    [3, page.getByLabel('UPI ID')], [4, page.getByLabel('Address')], [5, page.locator('#campaign-cover')],
  ]) {
    await lines.nth(line).click();
    await expect(field).toBeFocused();
    // Nobody sees the field for a photo, but the box that it is in
    await expect(line === 5 ? field.locator('..') : field).toBeInViewport();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  }

  // Each line goes with its mistake, and the list with the last one
  await title.fill(TITLE);
  await page.getByLabel('Description').fill('A description that is long enough. '.repeat(3));
  await page.getByLabel('Tags (optional)').fill('');
  await page.getByLabel('UPI ID').fill('creator@testbank');
  await page.getByLabel('Address').fill('Delhi');
  await expect(lines).toHaveText(['Cover photo is required']);
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await expect(summary(page)).toHaveCount(0);

  // The list stays away while somebody is typing
  await title.fill('Short');
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(title).toBeFocused();
  await expect(summary(page)).toHaveCount(0);
  await title.press('Enter');
  await expect(summary(page)).toBeVisible();
  await button(page, 'Save changes').focus();
  await page.keyboard.press('Enter'); // and again for the next try
  await expect(title).toBeFocused();

  // One in the middle of the page
  await title.fill(TITLE);
  await page.getByLabel('UPI ID').fill('nonsense');
  await save(page);
  await expect(page.getByLabel('UPI ID')).toBeFocused();
  await expect(page.getByText('Enter a valid UPI ID (e.g. name@bank)').first()).toBeInViewport({ ratio: 1 });
  await page.getByLabel('UPI ID').fill('creator@testbank');
  expect(sent).toHaveLength(0);

  await title.fill(TITLE);
  await title.press('Enter');
  await expect(page.getByText('Campaign updated successfully!')).toBeVisible();
  await expectSaved(page, address);
  expect(sent).toHaveLength(1);
});

test('what the server refuses is said at its field, or next to the button', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Refused');
  const { sent, answer, address } = await openEdit(page);
  const refuse = (status, message) => Object.assign(answer, { status, json: { status: 'fail', message } });
  await page.getByLabel('Title').fill(OTHER_TITLE);

  for (const [message, field] of [
    ['Campaign title cannot exceed 100 characters', page.getByLabel('Title')],
    ['Invalid UPI ID format', page.getByLabel('UPI ID')],
    ['The address cannot exceed 500 characters.', page.getByLabel('Address')],
  ]) {
    refuse(400, `Invalid input data, ${message}`);
    await save(page);
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(summary(page).getByRole('listitem')).toHaveText([message]);
  }

  // Not about a field of this page, so it is in the bar. It can be read from
  // everywhere, and the button can be pressed again
  for (const [status, message] of [
    [409, 'This campaign was just reviewed. Reload it and try again.'],
    [400, 'Invalid input data, Amount needed must be at least 1'],
  ]) {
    refuse(status, message);
    await save(page);
    await expect(page.getByRole('main').getByRole('alert')).toHaveText(message);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(row(page).getByRole('alert')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Save changes')).toBeFocused();
  }
  delete answer.status;
  await save(page);
  await expectSaved(page, address);
  expect(sent).toHaveLength(6);
});

test('saving waits for photos, and says when one fails', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Photographer');
  const { sent, address } = await openEdit(page, {
    fields: { ...DRIVE, images: ['https://example.com/a.png', 'https://example.com/b.png'] },
  });
  const cover = page.getByRole('group', { name: 'Cover photo' });
  const more = page.getByRole('group', { name: 'More photos (optional)' });
  await expect(more).toContainText('2 of 8 photos');
  await expect(more.getByText("This photo can't be shown.")).toHaveCount(2);

  const uploads = [];
  await page.route(`${API}/upload`, (route) => new Promise((resolve) => {
    uploads.push((isGood) => resolve(isGood ? route.fallback() : route.abort()));
  }));
  await more.getByRole('button', { name: 'Remove photo 1' }).click();
  await button(page, 'Remove cover photo').click();
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await expect(cover.getByRole('progressbar', { name: 'Uploading cover photo' })).toBeVisible();
  await page.locator('#campaign-photos').setInputFiles(PHOTO);
  await expect.poll(() => uploads.length).toBe(2);

  // Somebody can go on typing meanwhile, and leaving still asks
  await save(page);
  await expect(page.getByRole('button', { name: /^Save changes/ })).toBeDisabled();
  await expect(page.getByText('Uploading photos…').first()).toBeVisible();
  await page.getByLabel('Title').fill(OTHER_TITLE);
  await campaignsLink(page).click();
  await leaveDialog(page).getByRole('button', { name: 'Stay' }).click();
  await expect(leaveDialog(page)).toHaveCount(0);
  uploads.forEach((answer) => answer(false));
  await expect(cover).toBeFocused();
  const again = "Try the photo that wasn't uploaded again, or remove it";
  await expect(summary(page).getByRole('link')).toHaveText([again, again]);
  for (const [index, box] of [cover, more].entries()) {
    await summary(page).getByRole('link').nth(index).click();
    await expect(box).toBeFocused();
    await expect(box).toBeInViewport();
  }
  expect(sent).toHaveLength(0);

  await more.getByRole('button', { name: 'Remove photo 2' }).click();
  await cover.getByRole('button', { name: 'Try again with cover photo' }).click();
  await expect.poll(() => uploads.length).toBe(3);
  await save(page);
  expect(sent).toHaveLength(0);
  uploads[2](true);
  await expectSaved(page, address);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    title: OTHER_TITLE, images: ['https://example.com/b.png'],
  });
  expect(sent[0].coverImage).toMatch(/^\/uploads\//);
});

test('leaving with changes asks first', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'In a hurry');
  const { campaign, address, answer, sent } = await openEdit(page);
  const title = page.getByLabel('Title');
  const dialog = leaveDialog(page);

  // Not when nothing was changed, or when it is as it was
  await title.fill('Something else for now');
  await title.fill(TITLE);
  await chooseInAccount(page, 'Dashboard');
  await page.getByRole('tab', { name: 'My campaigns' }).click();
  await chooseInMenu(page, TITLE, 'Edit campaign');

  await title.fill('Something else for now');
  for (const leave of [
    () => campaignsLink(page).click(),
    () => page.goBack(),
    () => chooseInAccount(page, 'Log out'),
  ]) {
    await leave();
    await expect(dialog).toContainText('Your changes will be lost.');
    await dialog.getByRole('button', { name: 'Stay' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(`${address}/edit`);
    await expect(title).toHaveValue('Something else for now');
  }

  // The browser asks before it loads the page again
  const asked = [];
  page.on('dialog', (question) => {
    asked.push(question.type());
    question.accept();
  });
  await page.reload();
  expect(asked).toEqual(['beforeunload']);
  await expect(title).toHaveValue(TITLE);
  await title.fill('Something else for now');
  await campaignsLink(page).click();
  await dialog.getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL('/campaigns');

  // Nothing is asked after saving. Who left before the answer hears of an error
  await page.goto(`${address}/edit`);
  await title.fill('Something else for now');
  await save(page);
  await expectSaved(page, address);
  await page.reload();
  expect(asked).toHaveLength(1);
  expect(sent).toHaveLength(1);

  await page.goto(`${address}/edit`);
  Object.assign(answer, { status: 500, json: { status: 'error', message: 'Not today' } });
  let answerNow;
  const waiting = new Promise((resolve) => { answerNow = resolve; });
  await page.route(`${API}/campaign/${campaign.slug}`, async (route) => {
    if (route.request().method() === 'PATCH') await waiting;
    return route.fallback();
  });
  await title.fill('Something else for now');
  await save(page);
  await campaignsLink(page).click();
  await expect(page).toHaveURL('/campaigns');
  answerNow();
  await expect(page.getByText(`"${TITLE}" wasn't saved. Not today`)).toBeVisible();
  await expect(page).toHaveURL('/campaigns');
});

test('a live campaign asks before it is reviewed again', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Live and well');
  const { sent, answer, address } = await openEdit(page, { status: 'active' });
  const dialog = reviewDialog(page);
  // Plain text between the title and the form
  const note = page.getByText('This campaign is live. Changing the story or photos hides it until a moderator approves it again.', { exact: true });
  await expect(note).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const spaces = await note.evaluate((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return [
        top - document.querySelector('h1').getBoundingClientRect().bottom,
        document.querySelector('main form').getBoundingClientRect().top - bottom,
      ].map(Math.round);
    });
    expect(spaces, `${width}px`).toEqual([8, 40]);
  }
  await expect(page.getByText(/saved (right away|immediately)/)).toHaveCount(0);

  await page.getByLabel('Title').fill(OTHER_TITLE);
  await save(page);
  await expect(dialog).toContainText("it will be hidden and won't accept contributions until a moderator approves it.");
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(button(page, 'Save changes')).toBeFocused();
  expect(sent).toHaveLength(0);

  // Refused after the question: the question goes, and the error is on the page
  Object.assign(answer, { status: 400, json: { status: 'fail', message: 'Invalid input data, Campaign title is not allowed' } });
  await save(page);
  await dialog.getByRole('button', { name: 'Save and send for review' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel('Title')).toBeFocused();
  await expect(summary(page).getByRole('link')).toHaveText(['Campaign title is not allowed']);
  await expect(page.getByLabel('Title')).toHaveValue(OTHER_TITLE);

  // As it was, only the payout details changed. Those need no review
  delete answer.status;
  await page.getByLabel('Title').fill(TITLE);
  await page.getByLabel('UPI ID').fill('other@testbank');
  await save(page);
  await expect(page.getByText('Campaign updated successfully!')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expectSaved(page, address);

  answer.newStatus = 'pending';
  await page.goto(`${address}/edit`);
  await button(page, 'Remove cover photo').click();
  await page.locator('#campaign-cover').setInputFiles(PHOTO);
  await save(page);
  await dialog.getByRole('button', { name: 'Save and send for review' }).click();
  await expect(page.getByText('Changes saved. Your campaign will be public once it has been reviewed.')).toBeVisible();
  await expectSaved(page, address);
  await expect(dialog).toHaveCount(0);
  expect(sent).toHaveLength(3);
});

test('a flagged or closed campaign only has its payout and contact details', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Nothing else');
  for (const status of ['flagged', 'closed']) {
    const { sent, address } = await openEdit(page, { status });
    await expect(page.getByText(`${TITLE} is ${status}, so only its payout and contact details can be changed.`)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(3);
    for (const name of ['UPI ID', 'Phone', 'Email']) {
      await expect(page.getByLabel(name, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('Your changes will be saved immediately.')).toBeVisible();

    await expect(page.getByText('This campaign is live.')).toHaveCount(0);
    await expect(button(page, 'Save changes')).toBeDisabled();
    await page.getByLabel('UPI ID').fill('nonsense');
    await expect(unsaved(page)).toBeVisible();
    await save(page);
    await expect(page.getByLabel('UPI ID')).toBeFocused();
    await expect(summary(page)).toBeVisible();
    await campaignsLink(page).click();
    await leaveDialog(page).getByRole('button', { name: 'Stay' }).click();
    await page.getByLabel('UPI ID').fill('other@testbank');
    await save(page);
    await expectSaved(page, address);
    expect(sent.map(Object.keys)).toEqual([['payoutDetails']]);
    expect(sent[0].payoutDetails).toMatchObject({ method: 'upi', upiId: 'other@testbank' });

    // Without money there are no payout details
    const other = await openEdit(page, { status, type: 'participation', fields: {} });
    await expect(page.getByText(`${TITLE} is ${status}, so only its contact details can be changed.`)).toBeVisible();
    await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(2);
    await expect(button(page, 'Save changes')).toBeDisabled();
    await page.getByLabel('Email', { exact: true }).fill('help@village.example');
    await save(page);
    await expectSaved(page, other.address);
    expect(other.sent).toEqual([{ contactEmail: 'help@village.example' }]);
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLE);
});

test('an admin can change everything of others, and reads who sees the payout details', async ({ openAs }) => {
  const [admin, owner] = await Promise.all([openAs('admin'), openNewcomer(openAs, 'Somebody else')]);
  for (const status of ['active', 'closed']) {
    const { sent, address } = await openEdit(admin, { owner, status });
    await expect(admin.getByRole('heading', { level: 2 })).toHaveCount(4);
    const payout = admin.getByRole('group', { name: 'Where should we send the money?' });
    await expect(payout).toContainText("Only the organiser and Utthan's admins can see this.");
    await expect(payout).not.toContainText('Only you');
    await expect(admin.getByLabel('UPI ID')).toHaveValue('creator@testbank');
    await expect(admin.getByText('Your changes will be saved immediately.')).toBeVisible();
    await expect(admin.getByText('This campaign is live.')).toHaveCount(0);
    await expect(button(admin, 'Save changes')).toBeDisabled();
    await admin.getByLabel('Title').fill(OTHER_TITLE);
    await save(admin);
    await expectSaved(admin, address);
    await expect(reviewDialog(admin)).toHaveCount(0);
    expect(sent).toHaveLength(1);
  }

  // Their own one is like that of anybody else
  await openEdit(admin, { status: 'flagged' });
  await expect(admin.getByText('only its payout and contact details can be changed')).toBeVisible();
  await expect(admin.getByText("Only you and Utthan's admins can see this.")).toBeVisible();
});

test('the save bar is there while something is changed', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Second thoughts');
  const { sent } = await openEdit(page, { fields: { ...DRIVE, tags: ['winter', 'rice'] } });
  const title = page.getByLabel('Title');
  const saveButton = button(page, 'Save changes');
  const upi = button(page, 'UPI');
  await expect(page.locator('.location-picker-map')).toBeVisible();
  /** Where the row is on the page, and how high the page is. */
  const measure = () => row(page).evaluate((element) => {
    window.scrollTo(0, document.body.scrollHeight);
    const { top, bottom } = element.getBoundingClientRect();
    return [top + window.scrollY, bottom + window.scrollY, document.body.scrollHeight].map(Math.round);
  });
  /** The row is in its own place, and there is nothing to save. */
  const expectAtRest = async () => {
    await expect(saveButton).toBeDisabled();
    await expect(unsaved(page)).toHaveCount(0);
    await expect(row(page)).toHaveCSS('position', 'static');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(saveButton).not.toBeInViewport();
  };

  for (const [width, height] of [[360, 640], [768, 900], [1440, 800]]) {
    await page.setViewportSize({ width, height });
    await expectAtRest();
    const place = await measure();
    await title.press('Enter'); // nothing to send
    await title.pressSequentially('x');
    await expect(unsaved(page)).toBeVisible();
    await expect(saveButton).toBeEnabled();
    await expect(saveButton).toHaveCount(1);
    expect(await measure(), 'nothing moves').toEqual(place);

    // At the bottom of the screen everywhere, and in its own place at the end
    const bottoms = await row(page).evaluate((element) => [0, 300, 600, 900].map((top) => {
      window.scrollTo(0, top);
      return window.innerHeight - element.getBoundingClientRect().bottom;
    }));
    expect(bottoms).toEqual([0, 0, 0, 0]);
    const look = await row(page).evaluate((element) => {
      const { backgroundColor, borderTopWidth, borderTopColor, boxShadow } = getComputedStyle(element);
      const divider = getComputedStyle(document.querySelector('section + section'));
      return {
        isPage: backgroundColor === getComputedStyle(document.body).backgroundColor,
        isDivider: borderTopColor === divider.borderTopColor && borderTopWidth === divider.borderTopWidth,
        borderTopWidth,
        boxShadow,
      };
    });
    expect(look).toEqual({ isPage: true, isDivider: true, borderTopWidth: '1px', boxShadow: 'none' });
    const [text, press] = await Promise.all([unsaved(page).boundingBox(), saveButton.boundingBox()]);
    expect(text.x).toBeGreaterThan(press.x + press.width);
    expect(Math.abs(text.y + text.height / 2 - press.y - press.height / 2)).toBeLessThan(1);
    await title.press('Backspace');
    await expectAtRest();
  }

  // Every other change can be undone by hand as well
  const chooseCategory = async (name) => {
    await page.getByRole('combobox', { name: 'Category' }).click();
    await page.getByRole('option', { name }).click();
  };
  for (const [change, undo] of [
    [() => button(page, 'Bank account').click(), () => upi.click()],
    [() => chooseCategory('Medical'), () => chooseCategory('Education')],
    [() => page.getByLabel('Address').fill('Agra'), () => page.getByLabel('Address').fill('Delhi')],
    [() => button(page, 'Remove tag rice').click(), async () => {
      await page.getByLabel('Tags (optional)').fill('rice');
      await button(page, 'Add').click();
    }],
  ]) {
    await change();
    await expect(unsaved(page)).toBeVisible();
    await undo();
    await expectAtRest();
  }
  await saveButton.focus();
  await page.keyboard.press('Enter');
  expect(sent).toHaveLength(0);
});

test('the save bar never covers what has the focus', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Keyboard only');
  await openEdit(page, { fields: { ...DRIVE, tags: ['winter'], images: ['https://example.com/a.png'] } });
  const title = page.getByLabel('Title');
  await expect(page.locator('.location-picker-map')).toBeVisible();
  /** How far the field with the focus is behind the bar, or null outside of the form. */
  const getCovered = () => page.evaluate(() => {
    const field = document.activeElement;
    const bar = document.querySelector('main form > :last-child');
    if (!field.closest('main form') || bar.contains(field)) return null;
    const { top, bottom, height } = (field.type === 'file' ? field.closest('label') : field).getBoundingClientRect();
    const end = bar.getBoundingClientRect().top;
    // One that is higher than the screen can only begin there
    const isTooHigh = height > end - document.querySelector('header').offsetHeight - 16;
    return { name: field.outerHTML.slice(0, 90), px: Math.max(0, isTooHigh ? top + 40 - end : bottom - end) };
  });

  // With the keyboard, forwards and back. The third one is a phone while it
  // shows its keys, or on its side
  for (const [width, height] of [[360, 640], [768, 700], [360, 400], [1440, 700]]) {
    await page.setViewportSize({ width, height });
    await title.fill(OTHER_TITLE);
    await expect(unsaved(page)).toBeVisible();
    const seen = [];
    for (const key of ['Tab', 'Shift+Tab']) {
      await (key === 'Tab' ? title : button(page, 'Save changes')).focus();
      for (;;) {
        await page.keyboard.press(key);
        const covered = await getCovered();
        if (!covered) break;
        seen.push(covered);
      }
    }
    expect(seen.length).toBeGreaterThan(24);
    expect(seen.filter(({ px }) => px > 0), `${width} × ${height}`).toEqual([]);
  }

  // It appears while somebody types at the bottom of the screen
  await page.setViewportSize({ width: 360, height: 640 });
  for (const field of [
    page.getByLabel('Description'), page.getByLabel('Tags (optional)'),
    page.getByLabel('UPI ID'), page.getByLabel('Address'),
  ]) {
    await title.fill(TITLE);
    await expect(unsaved(page)).toHaveCount(0);
    await field.evaluate((element) => {
      element.focus({ preventScroll: true });
      element.setSelectionRange(element.value.length, element.value.length);
      window.scrollBy(0, element.getBoundingClientRect().bottom - window.innerHeight + 2);
    });
    await page.keyboard.type('x');
    await expect(unsaved(page)).toBeVisible();
    await expect.poll(async () => (await getCovered()).px).toBe(0);
    await page.keyboard.press('Backspace');
  }

  // A click on what is half behind it still counts, and brings it into view
  await title.fill(OTHER_TITLE);
  for (const field of [page.getByLabel('UPI ID'), button(page, 'Bank account')]) {
    await field.evaluate((element) => {
      const bar = document.querySelector('main form > :last-child').getBoundingClientRect();
      const { top, height } = element.getBoundingClientRect();
      window.scrollBy(0, top + height / 2 - bar.top);
    });
    const { x, y } = await field.boundingBox();
    await page.mouse.click(x + 20, y + 8);
    await expect(field).toBeFocused();
    await expect.poll(async () => (await getCovered()).px).toBe(0);
  }
  await expect(button(page, 'Bank account')).toHaveAttribute('aria-pressed', 'true');

  // The first field with an error, also on a low screen
  await page.setViewportSize({ width: 360, height: 400 });
  await button(page, 'Remove cover photo').click();
  await button(page, 'UPI').click();
  await save(page);
  await expect(page.locator('#campaign-cover')).toBeFocused();
  expect((await getCovered()).px).toBe(0);
});

test('the save bar is quiet when its page closes after saving', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Saved and gone');
  const { address } = await openEdit(page, { status: 'closed' });
  await page.getByLabel('UPI ID').fill('other@testbank');
  await expect(unsaved(page)).toBeVisible();

  // The browser can report a new size when the bar is gone, but before the page
  // has stopped listening. This makes it happen every time instead of rarely.
  // The test fails by itself when the page reports an error, see helpers.js
  await page.evaluate(() => {
    const bar = document.querySelector('main form > :last-child');
    window.sizesAfterBar = 0;
    new MutationObserver((_, observer) => {
      if (bar.isConnected) return;
      observer.disconnect();
      window.sizesAfterBar += 1;
      window.dispatchEvent(new Event('resize'));
    }).observe(document.body, { childList: true, subtree: true });
  });
  await save(page);
  await expectSaved(page, address);
  expect(await page.evaluate(() => window.sizesAfterBar)).toBe(1);
});

test('a rejected campaign can be sent again without a change', async ({ openAs }) => {
  const [admin, page] = await Promise.all([openAs('admin'), openNewcomer(openAs, 'Once more')]);
  const campaign = await createCampaign(page, TITLE, 'community-drive', DRIVE);
  await moderate(admin, campaign, 'reject', { reason: 'Please add more about the place.' });
  const getStatus = async () => {
    const response = await page.request.get(`${API}/campaign/${campaign.slug}`);
    return (await response.json()).data.campaign.status;
  };
  expect(await getStatus()).toBe('rejected');

  // Only its creator sends it again. For an admin there is nothing to save
  await admin.goto(`/campaigns/${campaign.slug}/edit`);
  await expect(admin.getByText('Your changes will be saved immediately.')).toBeVisible();
  await expect(button(admin, 'Save changes')).toBeDisabled();

  await page.goto(`/campaigns/${campaign.slug}/edit`);
  await expect(page.getByText('Saving will submit your campaign for review again.')).toBeVisible();
  await expect(page.getByText('This campaign is live.')).toHaveCount(0);
  await expect(button(page, 'Save changes')).toBeEnabled();
  await expect(unsaved(page)).toHaveCount(0);
  await expect(row(page)).toHaveCSS('position', 'static');
  await page.getByLabel('Title').fill(OTHER_TITLE);
  await expect(unsaved(page)).toBeVisible();
  await expect(row(page)).toHaveCSS('position', 'sticky');
  await page.getByLabel('Title').fill(TITLE);
  await expect(unsaved(page)).toHaveCount(0);
  await save(page);
  await expect(page.getByText('Changes saved. Your campaign will be public once it has been reviewed.')).toBeVisible();
  await expectSaved(page, `/campaigns/${campaign.slug}`);
  expect(await getStatus()).toBe('pending');
});

// ── How far an approved campaign can be moved ─────────────────

const TOO_FAR = 'Choose a place within 10 km of the original location.';
const LIMIT_HINT = 'You can move it up to 10 km from the original location.';
const PLACE = [79.08, 21.14];
const MUMBAI = [72.8777, 19.076];
const picker = (page) => page.locator('.location-picker');
const circle = (page) => page.locator('.location-picker-circle');
const tooFar = (page) => page.locator('.location-picker-map-wrap').getByRole('alert');
const pin = (page) => page.locator('.location-picker-map .leaflet-marker-icon');

/**
 * A campaign that was approved, and waits for another review because its title
 * was changed. So it isn't in the lists that other tests look at.
 */
async function createApproved(owner, moderator) {
  const location = { type: 'Point', coordinates: PLACE, address: 'Old town' };
  const campaign = await createCampaign(owner, OTHER_TITLE, 'community-drive', { ...DRIVE, location });
  await moderate(moderator, campaign, 'approve');
  const edited = await owner.request.patch(`${API}/campaign/${campaign.slug}`, { data: { title: TITLE } });
  expect((await edited.json()).data.campaign.status).toBe('pending');
  return campaign;
}

const openMap = async (page, campaign) => {
  await page.goto(`/campaigns/${campaign.slug}/edit`);
  await expect(pin(page)).toBeVisible();
  await page.locator('.location-picker-map').scrollIntoViewIfNeeded();
};

/** A point east of the original place, where 1 is on the circle. */
const eastOf = async (page, share) => {
  const { x, y, width, height } = await circle(page).boundingBox();
  return [x + (width / 2) * (1 + share), y + height / 2];
};
/** Where the pin points at. */
const tipOf = async (page) => {
  const { x, y, width, height } = await pin(page).boundingBox();
  return [x + width / 2, y + height];
};
const expectPinAt = async (page, [x, y]) => {
  await expect.poll(async () => {
    const [left, top] = await tipOf(page);
    return Math.hypot(left - x, top - y);
  }).toBeLessThan(3);
};
const dragPin = async (page, [x, y]) => {
  const [left, top] = await tipOf(page);
  await page.mouse.move(left, top - 25);
  await page.mouse.down();
  await page.mouse.move((left + x) / 2, (top + y) / 2 - 25, { steps: 5 });
  await page.mouse.move(x, y - 25, { steps: 5 });
  await page.mouse.up();
};

test('an approved campaign stays within the circle on the map', async ({ openAs }) => {
  const [moderator, page] = await Promise.all([openAs('moderator'), openNewcomer(openAs, 'Near the old town')]);
  const campaign = await createApproved(page, moderator);
  await page.route('**/*nominatim*/**', (route) => route.fulfill({ json: [
    { place_id: 1, display_name: 'Mumbai, India', lat: '19.076', lon: '72.8777' },
    { place_id: 2, display_name: 'New town, India', lat: '21.18', lon: '79.08' },
  ] }));
  await openMap(page, campaign);
  const address = page.getByLabel('Address');
  await expect(circle(page)).toBeVisible();
  await expect(picker(page).getByText(LIMIT_HINT)).toBeVisible();
  await expect(tooFar(page)).toHaveCount(0);
  const start = await eastOf(page, 0);
  await expectPinAt(page, start);

  // With a click
  await page.mouse.click(...await eastOf(page, 1.1));
  await expect(tooFar(page)).toHaveText(TOO_FAR);
  await expectPinAt(page, start);
  await expect(address).toHaveValue('Old town');
  await expect(unsaved(page)).toHaveCount(0);
  const inside = await eastOf(page, 0.9);
  await page.mouse.click(...inside);
  await expect(tooFar(page)).toHaveCount(0);
  await expectPinAt(page, inside);
  await expect(unsaved(page)).toBeVisible();

  // With the pin itself, twice, because the message is already there then
  for (const share of [1.2, 1.4]) {
    await dragPin(page, await eastOf(page, share));
    await expect(tooFar(page)).toHaveText(TOO_FAR);
    await expectPinAt(page, inside);
  }
  const nearer = await eastOf(page, 0.5);
  await dragPin(page, nearer);
  await expect(tooFar(page)).toHaveCount(0);
  await expectPinAt(page, nearer);

  // With the search. Its words are in the field for the address until then
  const choose = async (name) => {
    await address.fill('town');
    await address.press('Enter');
    await button(page, name).click();
  };
  for (let i = 0; i < 2; i += 1) {
    await choose('Mumbai, India');
    await expect(tooFar(page)).toHaveText(TOO_FAR);
    await expect(address).toHaveValue('Old town');
    await expectPinAt(page, nearer);
  }
  await choose('New town, India');
  await expect(tooFar(page)).toHaveCount(0);
  await expect(address).toHaveValue('New town, India');

  await save(page);
  await expectSaved(page, `/campaigns/${campaign.slug}`);
  const { data } = await (await page.request.get(`${API}/campaign/${campaign.slug}`)).json();
  expect(data.campaign.location).toMatchObject({ coordinates: [79.08, 21.18], address: 'New town, India' });
  expect(data.campaign.originalLocation).toEqual(PLACE);
});

test('a place that only the server knows to be too far is said at the address', async ({ openAs }) => {
  const [admin, page] = await Promise.all([openAs('admin'), openNewcomer(openAs, 'Moved meanwhile')]);
  const campaign = await createApproved(page, admin);
  await openMap(page, campaign);
  const moved = await admin.request.patch(`${API}/campaign/${campaign.slug}`, {
    data: { location: { type: 'Point', coordinates: MUMBAI, address: 'Mumbai' } },
  });
  expect(moved.status()).toBe(200);

  await page.mouse.click(...await eastOf(page, 0.5));
  await save(page);
  await expect(summary(page).getByRole('link')).toHaveText([TOO_FAR]);
  await expect(page.getByLabel('Address')).toBeFocused();
});

test('there is no circle for an admin, nor before the first approval', async ({ openAs }) => {
  const [admin, page] = await Promise.all([openAs('admin'), openNewcomer(openAs, 'No limit yet')]);
  const approved = await createApproved(page, admin);
  const waiting = await createCampaign(page, TITLE, 'community-drive', DRIVE);
  for (const [who, campaign] of [[admin, approved], [page, waiting]]) {
    await openMap(who, campaign);
    await expect(circle(who)).toHaveCount(0);
    await expect(picker(who)).not.toContainText('10 km');
    // More than 10 km away, after zooming out from the streets
    const before = await tipOf(who);
    for (let i = 0; i < 5; i += 1) {
      await who.getByRole('button', { name: 'Zoom out' }).click();
      await who.waitForTimeout(300); // Leaflet ignores a click while it zooms
    }
    const place = [before[0] + 100, before[1] - 50];
    await who.mouse.click(...place);
    await expectPinAt(who, place);
    await expect(tooFar(who)).toHaveCount(0);
    await expect(unsaved(who)).toBeVisible();
  }

  // On their own campaign an admin has the limit like everyone else
  const moderator = await openAs('moderator');
  await openMap(admin, await createApproved(admin, moderator));
  await expect(circle(admin)).toBeVisible();
  await expect(picker(admin).getByText(LIMIT_HINT)).toBeVisible();
});

for (const colorScheme of ['light', 'dark']) {
  test(`the whole circle is on the map on every screen, ${colorScheme}`, async ({ openAs }) => {
    const [moderator, page] = await Promise.all([openAs('moderator'), openNewcomer(openAs, 'Round')]);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const campaign = await createApproved(page, moderator);
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await openMap(page, campaign);
      const [map, round] = await Promise.all([
        page.locator('.location-picker-map').boundingBox(), circle(page).boundingBox(),
      ]);
      expect(round.x, `${width}px`).toBeGreaterThan(map.x);
      expect(round.y, `${width}px`).toBeGreaterThan(map.y);
      expect(round.x + round.width, `${width}px`).toBeLessThan(map.x + map.width);
      expect(round.y + round.height, `${width}px`).toBeLessThan(map.y + map.height);
      expect(round.width, `${width}px`).toBeGreaterThan(80);
      // The map is light in both themes
      await expect(circle(page)).toHaveCSS('stroke', 'rgb(35, 26, 32)');
      await expect(circle(page)).toHaveCSS('fill', 'rgb(35, 26, 32)');

      await page.mouse.click(map.x + map.width - 12, map.y + 20);
      await expect(tooFar(page)).toHaveText(TOO_FAR);
      for (const size of [100, 200]) {
        await page.evaluate((value) => { document.documentElement.style.fontSize = `${value}%`; }, size);
        await settle(page);
        const more = await page.evaluate(() => {
          const main = document.querySelector('main');
          return main.scrollWidth - main.clientWidth;
        });
        expect(more, `${width}px and ${size}%`).toBe(0);
        if (process.env.SHOTS) {
          await picker(page).screenshot({ path: `${process.env.SHOTS}/${colorScheme}-${width}-${size}.png` });
        }
      }
    }
  });
}

test('somebody else sees no form, and one that cannot be loaded can be tried again', async ({ openAs }) => {
  const [page, owner] = await Promise.all([openNewcomer(openAs, 'Curious'), openNewcomer(openAs, 'Somebody else')]);
  const { slug } = await createCampaign(owner, TITLE, 'fundraising');
  let isDown = true;
  const asked = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.route(`${API}/campaign/${slug}`, async (route) => {
    if (isDown) return route.abort();
    const response = await route.fetch({ url: `${API}/campaign/${slug}`, headers: { ...route.request().headers(), cookie: (await owner.context().cookies()).map(({ name, value }) => `${name}=${value}`).join('; ') } });
    return route.fulfill({ response });
  });
  await page.goto(`/campaigns/${slug}/edit`);
  await expect(page.getByRole('alert')).toContainText('Unable to connect');
  isDown = false;
  await button(page, 'Try again').click();
  await expect(page.getByText('You can only edit your own campaigns.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'See the campaign' })).toHaveAttribute('href', `/campaigns/${slug}`);
  expect(asked.filter((url) => url.includes('payout-details'))).toEqual([]);
});

test('on a computer the form is where it is for a new campaign', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Good eye');
  await page.emulateMedia({ reducedMotion: 'reduce' }); // places are measured here
  await openEdit(page);
  const measure = async (heading) => {
    const places = [];
    for (const width of [960, 1199, 1200, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const { x, width: wide } = await page.getByLabel('Title').boundingBox();
      places.push([Math.round(x), Math.round(wide)]);
      if (!heading) continue;
      const box = await page.getByRole('heading', { level: 2 }).first().boundingBox();
      expect(box.x + box.width).toBeLessThan(x);
      expect(box.x).toBeCloseTo((await page.getByRole('heading', { level: 1 }).boundingBox()).x, 0);
    }
    return places;
  };
  const places = await measure(true);
  await page.goto('/create-campaign');
  expect(places).toEqual(await measure(false));
});

for (const colorScheme of ['light', 'dark']) {
  test(`the edit page fits on every screen, ${colorScheme}`, async ({ openAs }) => {
    const page = await openNewcomer(openAs, 'Any screen');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

    const expectFits = async (name) => {
      for (const [width, size] of [[320, 100], [360, 100], [768, 100], [960, 100], [1280, 100], [1440, 100], [360, 200], [1280, 200]]) {
        await page.setViewportSize({ width, height: 800 });
        await page.evaluate((value) => { document.documentElement.style.fontSize = `${value}%`; }, size);
        await settle(page);
        const { wide, more, low } = await page.evaluate(() => {
          const main = document.querySelector('main');
          const shown = (one) => !one.closest('.leaflet-container, .sr-only') && one.checkVisibility();
          return {
            wide: [...main.querySelectorAll('*')]
              .filter((one) => shown(one) && one.getBoundingClientRect().right > window.innerWidth + 0.5)
              .map((one) => one.outerHTML.slice(0, 120)),
            more: main.scrollWidth - main.clientWidth,
            // A checkbox can be pressed on all of its label
            low: [...main.querySelectorAll('button:not(.tag-remove), input:not([type=file], [type=checkbox]), label:has([type=checkbox])')]
              .filter((one) => shown(one) && !one.ariaHidden && one.getBoundingClientRect().height < (window.innerWidth < 768 ? 44 : 36))
              .map((one) => one.outerHTML.slice(0, 120)),
          };
        });
        const where = `${name} at ${width}px and ${size}%`;
        expect(wide, where).toEqual([]);
        expect(more, where).toBe(0);
        expect(low, where).toEqual([]);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
    };

    const long = 'verylongword'.repeat(6);
    await openEdit(page, {
      status: 'active', // with the text below the title
      fields: { ...DRIVE, payoutDetails: BANK, items: [{ name: long, needed: 10, unit: 'kg' }], images: ['https://example.com/a.png'] },
    });
    await expect(page.locator('.location-picker-map')).toBeVisible();
    await expectFits('the form');
    await page.getByLabel('Title').fill('');
    await page.getByLabel('Description').fill('');
    await page.getByLabel('Address').fill('');
    for (const name of ["Account holder's name", 'Account number', 'IFSC code', 'Starts at', 'Ends at']) await page.getByLabel(name).fill('');
    await button(page, 'Remove cover photo').click();
    await save(page);
    await expect(summary(page).getByRole('link')).toHaveCount(9);
    await expectFits('all errors');

    page.on('dialog', (question) => question.accept());
    await page.route('**/payout-details', (route) => route.abort());
    await openEdit(page, { status: 'closed' });
    await expect(page.getByText('Leave the fields empty to keep them, or enter new ones.')).toBeVisible();
    await expectFits('only the payout and contact details');
    await openEdit(page, { status: 'flagged', type: 'participation', fields: {} });
    await expect(page.getByLabel('Phone', { exact: true })).toBeVisible();
    await expectFits('only the contact details');
  });
}
