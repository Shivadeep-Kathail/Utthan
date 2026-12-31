import {
  accountButton, API, chooseInAccount, chooseInMenu, createCampaign, DRIVE, expect, fillMoney,
  finishSteps, fillStory, moderate, openApproved, openCreator, openNewcomer, sendCampaign, settle,
  submitLogin, test,
} from './helpers.js';

// Reaching the organiser of a campaign. Some of its campaigns await review.
// journeys.spec.js counts them, so the name of this file has to come after it.

const PHONE = '9876543210';
const EMAIL = 'help@village.example';
const BOTH = { contactPhone: PHONE, contactEmail: EMAIL };
const NONE = "The organiser hasn't added contact details.";
const HINT = 'Add a phone number or email so people can ask questions.';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const contactButton = (page) => page.getByRole('button', { name: /^Contact the organiser/ });
/** In both forms. "Phone" and "Email" alone don't say what they are for. */
const contactFields = (page) => page.getByRole('group', { name: 'Contact details (optional)' });
const phoneField = (page) => contactFields(page).getByRole('textbox', { name: 'Phone', exact: true });
const emailField = (page) => contactFields(page).getByRole('textbox', { name: 'Email', exact: true });
const panel = (page) => page.getByRole('main').getByRole('region', { name: /^Contact / });
const pageOf = ({ slug }) => `/campaigns/${slug}`;
const open = async (page, campaign) => {
  await page.goto(pageOf(campaign));
  // The page has loaded, and not only what a card knows
  await expect(page.getByRole('heading', { name: 'What this campaign needs' })).toBeVisible();
};
/** Every request for contact details that this page makes. */
const watchRequests = (page) => {
  const asked = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/contact') && request.method() === 'GET') asked.push(request.url());
  });
  return asked;
};
/** What is saved, as somebody gets it who is logged in on this page. */
const readContact = async (page, { slug }) => {
  const res = await page.request.get(`${API}/campaign/${slug}/contact`);
  return res.ok() ? (await res.json()).data : null;
};
const edit = async (page, { slug }, data) => {
  const res = await page.request.patch(`${API}/campaign/${slug}`, { data });
  expect(res.status()).toBe(200);
};

test('a visitor logs in, comes back, and opens the contact details', async ({ openAs }) => {
  const title = 'Seeds & tools: 50% for "Asha"?';
  const { campaign } = await openApproved(openAs, 'Asha Rao', title, 'participation', {
    contactPhone: '+91 98765-43210', contactEmail: 'Help+a&b@Village.example', tags: ['seeds'],
  });
  const page = await openAs();
  const asked = watchRequests(page);
  await open(page, campaign);
  const main = page.getByRole('main');

  // Below the description and above the tags, and nothing gives them away
  const below = async (upper, lower) => {
    const [a, b] = [await upper.boundingBox(), await lower.boundingBox()];
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
  };
  await below(main.getByText('A description that is long enough.'), contactButton(page));
  await below(contactButton(page), main.getByRole('list', { name: 'Tags' }));
  await expect(contactButton(page).locator('svg').first()).toBeVisible();
  expect(await page.content()).not.toMatch(/98765|village\.example/i);

  await contactButton(page).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Log in to contact the organiser');
  await submitLogin(page, 'user@example.com');
  await expect(page).toHaveURL(pageOf(campaign));
  await expect(contactButton(page)).toBeVisible();
  expect(asked).toEqual([]);

  // It says that it is busy, and asks only once
  let answer;
  await page.route('**/contact', async (route) => {
    await new Promise((resolve) => { answer = resolve; });
    await route.continue();
  });
  await contactButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(contactButton(page)).toHaveAccessibleName(/^Contact the organiser ?, loading$/);
  await expect(contactButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(contactButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await contactButton(page).click({ force: true });
  await expect.poll(() => typeof answer).toBe('function'); // the request is there
  answer();

  await expect(panel(page)).toBeFocused();
  await expect(panel(page)).toHaveAccessibleName('Contact Asha Rao');
  await expect(contactButton(page)).toHaveCount(0);
  expect(asked).toHaveLength(1);
  await expect(panel(page).getByRole('term')).toHaveText(['Phone', 'Email']);
  await expect(panel(page)).toContainText('+91 98765 43210');
  await expect(panel(page)).toContainText('help+a&b@village.example');

  const [call, email] = ['Call', 'Email'].map((name) => panel(page).getByRole('link', { name, exact: true }));
  await expect(call).toHaveAttribute('href', 'tel:+919876543210');
  const href = await email.getAttribute('href');
  expect(href).toBe(`mailto:help%2Ba%26b@village.example?subject=${encodeURIComponent(title)}`);
  expect(new URL(href).searchParams.get('subject')).toBe(title);

  // Everything in it with the Tab key, in the order on the screen
  for (const one of [call, button(page, 'Copy phone number'), email, button(page, 'Copy email address')]) {
    await page.keyboard.press('Tab');
    await expect(one).toBeFocused();
  }

  // Nothing stays on the screen for the next person
  await chooseInAccount(page, 'Log out');
  await expect(accountButton(page)).toHaveCount(0);
  await expect(panel(page)).toHaveCount(0);
  expect(await page.content()).not.toMatch(/98765|village\.example/i);
});

test('copying says so, and when it fails the text can be selected', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Copied', 'Copies for the school library', 'participation', BOTH);
  const page = await openNewcomer(openAs, 'Reader');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, campaign);
  await contactButton(page).click();
  const announced = page.locator('body > [aria-live="polite"]');
  for (const [name, text] of [['phone number', '+91 98765 43210'], ['email address', EMAIL]]) {
    const copy = page.getByRole('button', { name: new RegExp(`^Copy ${name}`) });
    await copy.click();
    await expect(copy).toHaveAccessibleName(new RegExp(`^Copy ${name} ?, copied$`));
    await expect(announced).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
    await expect(copy).toHaveAccessibleName(`Copy ${name}`);
    await expect(copy).toBeFocused();
  }

  // A browser that refuses, and one that can't do it at all
  const failed = panel(page).getByRole('alert');
  for (const clipboard of ['refuses', 'missing']) {
    await page.evaluate((how) => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: how === 'missing' ? undefined : { writeText: () => Promise.reject(new Error('No')) },
      });
    }, clipboard);
    await button(page, 'Copy phone number').click();
    await expect(failed).toHaveText("It couldn't be copied. Select it and copy it yourself.");
    await expect(button(page, 'Copy phone number')).toBeEnabled();
  }
  await panel(page).getByText('+91 98765 43210').click({ clickCount: 3 });
  expect(await page.evaluate(() => window.getSelection().toString().trim())).toBe('+91 98765 43210');
});

test('only a phone, only an email, or neither', async ({ openAs }) => {
  const { creator, campaign, moderator } = await openApproved(
    openAs, 'Half', 'Half of the contact details', 'participation', { contactPhone: PHONE },
  );
  const page = await openNewcomer(openAs, 'Caller');
  await open(page, campaign);
  await contactButton(page).click();
  const answers = panel(page).getByRole('definition');
  await expect(answers.nth(0)).toContainText('+91 98765 43210');
  await expect(answers.nth(1)).toHaveText("The organiser hasn't added an email address.");
  await expect(panel(page).getByRole('link')).toHaveCount(1);
  await expect(panel(page).getByRole('button')).toHaveCount(1);

  await edit(creator, campaign, { contactPhone: '', contactEmail: EMAIL });
  await open(page, campaign);
  await contactButton(page).click();
  await expect(answers.nth(0)).toHaveText("The organiser hasn't added a phone number.");
  await expect(answers.nth(1)).toContainText(EMAIL);

  // Removed after the page was opened
  await open(page, campaign);
  await edit(creator, campaign, { contactEmail: '' });
  await contactButton(page).click();
  await expect(page.getByText(NONE)).toBeFocused();
  await expect(contactButton(page)).toHaveCount(0);

  const visitor = await openAs();
  for (const one of [page, visitor]) {
    await open(one, campaign);
    await expect(one.getByText(NONE)).toBeVisible();
    await expect(contactButton(one)).toHaveCount(0);
  }

  // Once it is closed nobody misses them, but those that are there stay
  await moderate(moderator, campaign, 'close', { reason: 'It is over since last week.' });
  for (const one of [page, visitor]) {
    await open(one, campaign);
    await expect(one.getByText(NONE)).toHaveCount(0);
    await expect(contactButton(one)).toHaveCount(0);
  }
  await edit(creator, campaign, BOTH);
  await open(page, campaign);
  await contactButton(page).click();
  await expect(panel(page)).toContainText(EMAIL);
});

test('an error can be tried again', async ({ openAs }) => {
  const { campaign } = await openApproved(openAs, 'Patient', 'Try again at the clinic', 'participation', BOTH);
  const page = await openNewcomer(openAs, 'Again');
  await open(page, campaign);
  const message = 'You have opened many contact details. Please wait 15 minutes and try again.';
  await page.route('**/contact', (route) => route.fulfill({
    status: 429,
    headers: {
      'Access-Control-Allow-Origin': new URL(page.url()).origin,
      'Access-Control-Allow-Credentials': 'true',
    },
    json: { status: 'fail', message },
  }));
  await contactButton(page).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(message);
  await expect(contactButton(page)).toBeFocused();
  await page.unroute('**/contact');
  await contactButton(page).click();
  await expect(panel(page)).toBeFocused();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test('the creator only reads that they are missing', async ({ openAs }) => {
  const { page, campaign } = await openCreator(openAs, 'Owner', 'Questions about the garden');
  const moderator = await openAs('moderator');
  const reason = { reason: 'Please add a photo of the place.' };
  const expectHint = async (count, one = campaign) => {
    await open(page, one);
    await expect(page.getByText(HINT)).toHaveCount(count);
    await expect(contactButton(page)).toHaveCount(0);
    await expect(page.getByText(NONE)).toHaveCount(0);
  };
  await expectHint(1); // pending
  await moderate(moderator, campaign, 'approve');
  await expectHint(1);
  await moderate(moderator, campaign, 'flag', reason);
  await expectHint(0);
  await moderate(moderator, campaign, 'reinstate');
  const rejected = await createCampaign(page, 'Questions about the fence', 'participation');
  await moderate(moderator, rejected, 'reject', reason);
  await expectHint(0, rejected);

  // The link leads to the fields
  await expectHint(1);
  await page.getByRole('link', { name: 'Add a phone number or email' }).click();
  await expect(page).toHaveURL(`${pageOf(campaign)}/edit`);
  await phoneField(page).fill('098765 43210');
  await button(page, 'Save changes').click();
  await expect(page.getByText('Campaign updated successfully!')).toBeVisible();
  await expect(page).toHaveURL(pageOf(campaign));
  await expect(page.getByText('Active', { exact: true })).toBeVisible();
  await expectHint(0);
  expect(await readContact(page, campaign)).toEqual({ contactPhone: PHONE });

  // A moderator sees what everybody else does
  await open(moderator, campaign);
  await expect(contactButton(moderator)).toBeVisible();

  await moderate(moderator, campaign, 'close', { reason: 'It is over since last week.' });
  await edit(page, campaign, { contactPhone: '' });
  await expectHint(0);
});

test('both are asked for in the form, checked and sent', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Shivani');
  // The account has a phone number of its own, which is never filled in by itself
  const saved = await page.request.patch(`${API}/users/updateMe`, { data: { phone: '8123456789' } });
  expect(saved.status()).toBe(200);
  await fillStory(page, 'Lanterns for the night school');
  const [phone, email] = [phoneField(page), emailField(page)];
  await expect(contactFields(page)).toHaveAccessibleDescription('Anyone who is logged in can see these.');
  for (const field of [phone, email]) {
    await expect(field).toHaveValue('');
    await expect(field).toHaveAttribute('autocomplete', 'off');
  }

  const next = () => button(page, 'Next').click();
  const PHONE_ERROR = 'Enter an Indian mobile number: 10 digits, starting with 6 to 9';
  for (const wrong of ['987654321', '98765432101', '5876543210', '+1 987 654 3210', 'call me']) {
    await phone.fill(wrong);
    await next();
    await expect(phone).toBeFocused();
    await expect(phone).toHaveAccessibleDescription(PHONE_ERROR);
  }
  await phone.fill('+91 98765-43210');
  for (const wrong of ['help', 'help@village', 'a@b.example, c@d.example']) {
    await email.fill(wrong);
    await next();
    await expect(email).toBeFocused();
    await expect(email).toHaveAccessibleDescription('Enter a valid email address');
  }
  await email.fill(' Help@Village.example ');
  await finishSteps(page, fillMoney);

  const answer = (name) => page.locator('dl > div')
    .filter({ has: page.getByRole('term').getByText(name, { exact: true }) }).getByRole('definition');
  const seen = 'Anyone who is logged in can see this.';
  await expect(answer('Contact phone')).toHaveText(`+91 98765 43210${seen}`);
  await expect(answer('Contact email')).toHaveText(`${EMAIL}${seen}`);
  // Without one of them
  await button(page, 'Change your story').click();
  await email.fill('');
  await button(page, 'Done').click();
  await expect(answer('Contact email')).toHaveText('None');

  const answered = page.waitForResponse((one) =>
    one.request().method() === 'POST' && one.url().endsWith('/campaign'));
  await sendCampaign(page);
  const response = await answered;
  const sent = response.request().postDataJSON();
  expect(sent.contactPhone).toBe(PHONE);
  expect(sent).not.toHaveProperty('contactEmail');
  await expect(page.getByText('Waiting for review')).toBeVisible();
  const { campaign } = (await response.json()).data;
  expect(await readContact(page, campaign)).toEqual({ contactPhone: PHONE });
});

test('the details of the profile are only filled in with a click', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Copier');
  const setPhone = async (phone) => {
    const saved = await page.request.patch(`${API}/users/updateMe`, { data: { phone } });
    expect(saved.status()).toBe(200);
  };
  const readProfile = async () =>
    (await (await page.request.get(`${API}/users/me`)).json()).data.user;
  const [phone, email] = [phoneField(page), emailField(page)];
  const use = button(page, 'Use my profile details');
  const announced = page.locator('body > [aria-live="polite"]');
  const noPhone = page.getByRole('main').getByText('Your profile has no phone number.', { exact: true });
  const { email: address } = await readProfile();
  expect(address).toContain('@');

  // Without a phone number, that field stays as it is
  await fillStory(page, 'Shelves for the reading room');
  await expect(phone).toHaveValue('');
  await expect(email).toHaveValue('');
  await expect(noPhone).toHaveCount(0);
  await phone.fill('70000 00001');
  await email.fill('nobody');
  await button(page, 'Next').click();
  await expect(email).toHaveAccessibleDescription('Enter a valid email address');
  await use.focus();
  await page.keyboard.press('Enter');
  await expect(email).toHaveValue(address);
  await expect(phone).toHaveValue('70000 00001');
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
  await expect(noPhone).toBeVisible();
  await expect(phone).toHaveAccessibleDescription('Your profile has no phone number.');
  await expect(announced).toHaveText('Filled in from your profile. Your profile has no phone number.');
  await expect(use).toBeFocused();

  // It goes when something is typed there, and is also there with an error
  await email.fill('');
  await expect(noPhone).toBeVisible();
  await phone.press('End');
  await phone.pressSequentially('2');
  await expect(noPhone).toHaveCount(0);
  await button(page, 'Next').click();
  const error = 'Enter an Indian mobile number: 10 digits, starting with 6 to 9';
  await expect(phone).toHaveAccessibleDescription(error);
  await use.click();
  await expect(phone).toHaveAccessibleDescription(`Your profile has no phone number. ${error}`);

  // A number that isn't of a mobile phone is refused at once
  page.on('dialog', (question) => question.accept());
  await setPhone('2212345678');
  await fillStory(page, 'Shelves for the reading room');
  await use.click();
  await expect(phone).toHaveValue('2212345678');
  await expect(phone).toHaveAccessibleDescription(error);

  // With one, it replaces what is in both, which can still be changed
  await setPhone('8123456789');
  await fillStory(page, 'Shelves for the reading room');
  await expect(phone).toHaveValue('');
  await expect(email).toHaveValue('');
  await phone.fill('7000000001');
  await email.fill('other@village.example');
  await use.click();
  await expect(phone).toHaveValue('8123456789');
  await expect(email).toHaveValue(address);
  await expect(announced).toHaveText('Filled in from your profile');
  await expect(use).toBeFocused();
  await expect(noPhone).toHaveCount(0);
  await email.fill('');
  const answered = page.waitForResponse((one) =>
    one.request().method() === 'POST' && one.url().endsWith('/campaign'));
  await finishSteps(page, fillMoney);
  await sendCampaign(page);
  const { campaign } = (await (await answered).json()).data;
  expect(await readContact(page, campaign)).toEqual({ contactPhone: '8123456789' });

  // It is a copy: neither changes the other
  await setPhone('9000000009');
  expect(await readContact(page, campaign)).toEqual({ contactPhone: '8123456789' });
  await edit(page, campaign, { contactPhone: '6000000006', contactEmail: EMAIL });
  expect(await readProfile()).toMatchObject({ phone: 9000000009, email: address });

  // And in the form to edit it. An admin would fill in their own
  await page.goto(`${pageOf(campaign)}/edit`);
  await expect(phone).toHaveValue('6000000006');
  await expect(email).toHaveValue(EMAIL);
  await use.click();
  await expect(phone).toHaveValue('9000000009');
  await expect(email).toHaveValue(address);
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(pageOf(campaign));
  expect(await readContact(page, campaign)).toEqual({ contactPhone: '9000000009', contactEmail: address });
  const admin = await openAs('admin');
  await admin.goto(`${pageOf(campaign)}/edit`);
  await expect(phoneField(admin)).toHaveValue('9000000009');
  await expect(button(admin, 'Use my profile details')).toHaveCount(0);
});

test('the contact fields use the space there is', async ({ openAs }) => {
  const { creator: page, campaign } = await openApproved(
    openAs, 'Measured', 'Swings for the small park', 'participation', BOTH,
  );
  const browser = await page.context().newCDPSession(page);
  const use = button(page, 'Use my profile details');
  const [phone, email] = [phoneField(page), emailField(page)];
  const heading = contactFields(page).getByText('Contact details (optional)');
  const note = contactFields(page).getByText('Anyone who is logged in can see these.');
  const boxOf = async (one) => {
    const { x, y, width, height } = await one.boundingBox();
    return { left: x, right: x + width, top: y, bottom: y + height, height };
  };
  /** The look of a text, and where the line is that its letters stand on. */
  const readText = (one) => one.evaluate((element) => {
    const range = document.createRange();
    const { fontSize, fontWeight, fontFamily, textDecorationLine } = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d');
    context.font = `${fontWeight} ${fontSize} ${fontFamily}`;
    const { fontBoundingBoxAscent } = context.measureText('x');
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    range.selectNode(walker.nextNode());
    const { top, left } = range.getBoundingClientRect();
    return {
      left, baseline: top + fontBoundingBoxAscent, size: fontSize, weight: fontWeight, line: textDecorationLine,
    };
  });

  for (const form of ['create', 'edit']) {
    for (const [width, text] of [[1280, 16], [360, 16], [320, 16], [320, 32]]) {
      await test.step(`${form}, ${width}px, text of ${text}px`, async () => {
        await browser.send('Page.setFontSizes', { fontSizes: { standard: text, fixed: 13 } });
        await page.setViewportSize({ width, height: 800 });
        await page.goto(form === 'create' ? '/create-campaign' : `${pageOf(campaign)}/edit`);
        await expect(phone).toBeVisible();
        await use.scrollIntoViewIfNeeded();
        await settle(page);
        const group = await boxOf(contactFields(page));
        const link = await boxOf(use);
        expect(link.height).toBeGreaterThanOrEqual(44);
        expect(link.right).toBeLessThanOrEqual(group.right + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        const before = { phone: await boxOf(phone), email: await boxOf(email) };
        if (width === 1280) {
          // On one line with the heading, and both fields beside each other
          const [title, small] = [await readText(heading), await readText(use)];
          expect(Math.abs(small.baseline - title.baseline)).toBeLessThanOrEqual(0.5);
          expect(small).toMatchObject({ size: '14px', weight: '600', line: 'underline' });
          expect(Math.abs(link.right - group.right)).toBeLessThanOrEqual(1);
          expect(before.email.top).toBe(before.phone.top);
          expect(before.email.left).toBeGreaterThan(before.phone.right);
          // What is wrong with one doesn't move the other
          await phone.fill('12345');
          await button(page, form === 'create' ? 'Next' : 'Save changes').click();
          await expect(phone).toHaveAccessibleDescription(/^Enter an Indian mobile number/);
          await settle(page);
          const after = { phone: await boxOf(phone), email: await boxOf(email) };
          expect(after.email.top).toBe(after.phone.top);
          expect(after.email.height).toBe(before.email.height);
        } else {
          expect(link.top).toBeGreaterThanOrEqual((await boxOf(note)).bottom - 1);
          // Its text, and not only its box, starts where the heading does
          expect(Math.abs((await readText(use)).left - group.left)).toBeLessThanOrEqual(1);
          expect(before.email.top).toBeGreaterThan(before.phone.bottom);
        }
        if (form === 'edit') return;
        // A line between them and the tags, with the same space on both sides
        const line = await contactFields(page).evaluate((element) => {
          const box = element.parentElement;
          const { borderTopWidth, paddingTop, marginTop } = getComputedStyle(box);
          const above = box.previousElementSibling.getBoundingClientRect().bottom;
          return { borderTopWidth, paddingTop, marginTop, gap: Math.round(box.getBoundingClientRect().top - above) };
        });
        const space = 1.5 * text;
        expect(line).toMatchObject({ borderTopWidth: '1px', paddingTop: `${space}px`, gap: space });
      });
    }
  }
});

test('they can be changed later, without a new review', async ({ openAs }) => {
  const { creator: page, campaign, moderator } = await openApproved(
    openAs, 'Changer', 'Benches for the bus stop', 'community-drive', { ...DRIVE, ...BOTH },
  );
  const sent = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') sent.push(request.postDataJSON());
  });
  const [phone, email] = [phoneField(page), emailField(page)];
  const save = async () => {
    await button(page, 'Save changes').click();
    await expect(page).toHaveURL(pageOf(campaign));
    return sent.at(-1);
  };
  const status = (name) => page.getByRole('main').locator('header').getByText(name, { exact: true });

  // Removing one keeps the other. The campaign stays live, and nothing is asked
  await page.goto(`${pageOf(campaign)}/edit`);
  await expect(phone).toHaveValue(PHONE);
  await expect(email).toHaveValue(EMAIL);
  await phone.fill('');
  expect(await save()).toEqual({ contactPhone: '' });
  await expect(status('Active')).toBeVisible();
  expect(await readContact(page, campaign)).toEqual({ contactEmail: EMAIL });

  // Something wrong is listed above the button
  await page.goto(`${pageOf(campaign)}/edit`);
  await phone.fill('12345');
  await email.fill('nobody');
  await button(page, 'Save changes').click();
  await expect(phone).toBeFocused();
  const summary = page.getByRole('alert').filter({ hasText: 'Please check these fields' });
  await summary.getByRole('link', { name: 'Enter a valid email address' }).click();
  await expect(email).toBeFocused();
  await email.fill(EMAIL); // as it was, so it isn't sent
  await phone.fill('+91 60000 00001');
  await page.getByLabel('UPI ID').fill('other@testbank');
  const changes = await save();
  expect(changes).toMatchObject({ title: campaign.title, contactPhone: '6000000001' });
  expect(changes).not.toHaveProperty('contactEmail');
  await expect(status('Active')).toBeVisible();

  // A rejected one is only sent for review again with something else
  await moderate(moderator, campaign, 'flag', { reason: 'Somebody has reported this campaign.' });
  await page.goto(`${pageOf(campaign)}/edit`);
  await expect(page.getByText(`${campaign.title} is flagged, so only its payout and contact details can be changed.`)).toBeVisible();
  await phone.fill(PHONE);
  expect(await save()).toEqual({ contactPhone: PHONE });
  await moderate(moderator, campaign, 'reject', { reason: 'The photos do not match the text.' });
  await page.goto(`${pageOf(campaign)}/edit`);
  const again = page.getByText('Saving will submit your campaign for review again.');
  const notAgain = page.getByText("Your contact details will be saved immediately. This doesn't send your campaign for review.");
  await expect(again).toBeVisible();
  await phone.fill('7000000001');
  await expect(notAgain).toBeVisible();
  await page.getByLabel('Title').fill('Benches for both bus stops');
  await expect(again).toBeVisible();
  await page.getByLabel('Title').fill(campaign.title);
  await expect(notAgain).toBeVisible();
  expect(await save()).toEqual({ contactPhone: '7000000001' });
  await expect(status('Rejected')).toBeVisible();
  await page.goto(`${pageOf(campaign)}/edit`);
  await button(page, 'Save changes').click();
  await expect(status('Pending review')).toBeVisible();
  expect(await readContact(page, campaign)).toEqual({ contactPhone: '7000000001', contactEmail: EMAIL });

  // The history says what was changed, but never to what
  const history = await moderator.request.get(`${API}/admin/campaigns/${campaign._id}`);
  expect(await history.text()).not.toMatch(/7000000001|village\.example/);
  await moderate(moderator, campaign, 'approve');
  await moderator.goto('/admin/campaigns?status=active');
  await moderator.getByRole('list', { name: 'Campaigns' })
    .getByRole('button', { name: `Review ${campaign.title}` }).click();
  await expect(moderator.getByRole('region', { name: /^Review of/ })).toContainText('Changed: contact phone');
});

test('a closed campaign without money can still get contact details', async ({ openAs }) => {
  const { creator: page, campaign, moderator } = await openApproved(
    openAs, 'Closer', 'Songs for the old people', 'participation',
  );
  await moderate(moderator, campaign, 'close', { reason: 'It is over since last week.' });
  await page.goto('/dashboard?tab=campaigns');
  await chooseInMenu(page, campaign.title, 'Edit campaign');
  await expect(page.getByText(`${campaign.title} is closed, so only its contact details can be changed.`)).toBeVisible();
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(2);
  await emailField(page).fill(EMAIL);
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(pageOf(campaign));
  expect(await readContact(page, campaign)).toEqual({ contactEmail: EMAIL });
});

test('what could not be loaded is never lost', async ({ openAs }) => {
  const { creator: page, campaign } = await openApproved(
    openAs, 'Keeper', 'Kites for the long summer', 'fundraising', BOTH,
  );
  await page.route('**/contact', (route) => route.abort());
  await page.goto(`${pageOf(campaign)}/edit`);
  const warning = page.getByRole('alert').filter({ hasText: 'The saved contact details could not be loaded.' });
  await expect(warning).toContainText('Leave the fields empty to keep them, or enter new ones.');
  await emailField(page).fill('new@village.example');
  await page.getByLabel('UPI ID').fill('other@testbank');
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(pageOf(campaign));
  expect(await readContact(page, campaign)).toEqual({ contactPhone: PHONE, contactEmail: 'new@village.example' });

  // Nothing was filled in, so there is nothing to send
  await page.route('**/payout-details', (route) => route.abort());
  await page.request.patch(`${API}/campaign/${campaign.slug}/end`);
  await page.goto(`${pageOf(campaign)}/edit`);
  await page.getByRole('button', { name: 'Bank account' }).click();
  await button(page, 'Save changes').click();
  await expect(page.getByText('Nothing was changed yet.')).toBeVisible();
  await phoneField(page).fill('7000000001');
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(pageOf(campaign));
  expect(await readContact(page, campaign)).toEqual({ contactPhone: '7000000001', contactEmail: 'new@village.example' });

  // An admin isn't told about those of a creator whose account is closed, and
  // can't remove them by accident
  const admin = await openAs('admin');
  const deactivate = (action) =>
    admin.request.patch(`${API}/admin/users/${campaign.creator}/${action}`);
  expect((await deactivate('deactivate')).status()).toBe(200);
  await open(admin, campaign);
  await expect(contactButton(admin)).toHaveCount(0);
  await admin.goto(`${pageOf(campaign)}/edit`);
  await expect(phoneField(admin)).toHaveValue('');
  await admin.getByLabel('Title').fill('Kites for the long winter');
  await button(admin, 'Save changes').click();
  await expect(admin).toHaveURL(pageOf(campaign));
  expect(await readContact(admin, campaign)).toBeNull();
  expect((await deactivate('recover')).status()).toBe(200);
  expect(await readContact(admin, campaign)).toEqual({ contactPhone: '7000000001', contactEmail: 'new@village.example' });
});

test('nothing moves when the button appears, and the panel can be seen', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Venkatanarasimharajuvaripeta Subramaniam', 'Steady as the banyan tree', 'participation',
    { ...BOTH, contactEmail: `${'very.long.'.repeat(5)}address@${'friends-of-the-village.'.repeat(3)}example`, tags: ['trees'] },
  );
  const page = await openNewcomer(openAs, 'Watcher');
  const browser = await page.context().newCDPSession(page);
  const tag = page.getByRole('main').getByRole('list', { name: 'Tags' });
  const card = page.getByRole('main').getByRole('link', { name: campaign.title });
  let answer;
  await page.route(`${API}/campaign/${campaign.slug}`, async (route) => {
    await new Promise((resolve) => { answer = resolve; });
    await route.continue();
  });
  for (const [width, text] of [[1280, 16], [360, 16], [320, 16], [320, 32]]) {
    await test.step(`${width}px, text of ${text}px`, async () => {
      await browser.send('Page.setFontSizes', { fontSizes: { standard: text, fixed: 13 } });
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/campaigns');
      await card.click();
      // What the card knows is there at once, and the rest is on its way
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(campaign.title);
      await expect(tag).toBeVisible();
      await settle(page);
      const top = async () => Math.round((await tag.boundingBox()).y);
      const before = await top();
      await expect(contactButton(page)).toHaveCount(0);
      answer();
      await expect(contactButton(page)).toBeVisible();
      await settle(page);
      // With very large text the button has two lines
      if (text === 16) expect(await top()).toBe(before);

      await contactButton(page).click();
      await expect(panel(page)).toBeFocused();
      await settle(page);
      const { wide, box, bar } = await page.evaluate(() => {
        const region = document.activeElement;
        const { left, right, top: start, bottom } = region.getBoundingClientRect();
        const jump = [...document.querySelectorAll('button')].find((one) => one.textContent === 'Ways to help');
        return {
          wide: [...region.querySelectorAll('*')].filter((one) => {
            const { left: from, right: to } = one.getBoundingClientRect();
            // What isn't displayed has no place, and would be at 0
            return one.checkVisibility() && !one.closest('.sr-only') && (from < left || to > right);
          }).map((one) => one.outerHTML.slice(0, 100)),
          box: { start, bottom },
          bar: jump?.checkVisibility({ visibilityProperty: true })
            ? jump.parentElement.getBoundingClientRect().top : window.innerHeight,
        };
      });
      expect(wide).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (text === 16) {
        expect(box.start).toBeGreaterThanOrEqual(64); // below the header
        expect(box.bottom).toBeLessThanOrEqual(bar);
      }
      for (const one of await panel(page).locator('a, button').all()) {
        expect((await one.boundingBox()).height).toBeGreaterThanOrEqual(width < 768 ? 44 : 36);
      }
    });
  }
});
