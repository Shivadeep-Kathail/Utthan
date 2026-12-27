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
    .toHaveText(['Your story', 'What you need', 'Place and photos']);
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
  await expect(needs.getByRole('checkbox')).toHaveCount(0);
  await expect(needs.getByRole('spinbutton')).toHaveCount(0);

  // The payout details can be changed, and are only in this form
  const payout = needs.getByRole('group', { name: 'Where should we send the money?' });
  await expect(payout.getByText("Only you and Utthan's admins can see this.", { exact: true })).toBeVisible();
  await expect(needs.getByRole('textbox')).toHaveCount(3);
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

test('a flagged or closed campaign only has its payout details', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Nothing else');
  for (const status of ['flagged', 'closed']) {
    const { sent, address } = await openEdit(page, { status });
    await expect(page.getByText(`${TITLE} is ${status}, so only its payout details can be changed.`)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(1);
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

    // Without money there is nothing to change
    await openEdit(page, { status, type: 'participation', fields: {} });
    await expect(page.getByText(status === 'closed'
      ? 'This campaign is closed, so it can no longer be edited.'
      : 'This campaign is being reviewed by our moderators, so it cannot be edited right now.')).toBeVisible();
    await expect(button(page, 'Save changes')).toHaveCount(0);
  }
  await page.getByRole('link', { name: 'See the campaign' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLE);
});

test('an admin can change everything of others, and reads who sees the payout details', async ({ openAs }) => {
  const [admin, owner] = await Promise.all([openAs('admin'), openNewcomer(openAs, 'Somebody else')]);
  for (const status of ['active', 'closed']) {
    const { sent, address } = await openEdit(admin, { owner, status });
    await expect(admin.getByRole('heading', { level: 2 })).toHaveCount(3);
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
  await expect(admin.getByText('only its payout details can be changed')).toBeVisible();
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
            low: [...main.querySelectorAll('button:not(.tag-remove), input:not([type=file])')]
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
    for (const name of ["Account holder's name", 'Account number', 'IFSC code']) await page.getByLabel(name).fill('');
    await button(page, 'Remove cover photo').click();
    await save(page);
    await expect(summary(page).getByRole('link')).toHaveCount(7);
    await expectFits('all errors');

    page.on('dialog', (question) => question.accept());
    await page.route('**/payout-details', (route) => route.abort());
    await openEdit(page, { status: 'closed' });
    await expect(page.getByText('You can still enter new ones.')).toBeVisible();
    await expectFits('only the payout details');
    await openEdit(page, { status: 'flagged', type: 'participation', fields: {} });
    await expectFits('nothing to edit');
  });
}
