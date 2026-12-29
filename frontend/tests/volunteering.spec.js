import {
  API, chooseInMenu, createCampaign, DRIVE, expect, fillEvent, fillMoney, fillNewCampaign, fillStory,
  findDay, goNext, inDays, itemRow, makeEvent, needBox, openApproved, openCampaign, openCreator,
  openNewcomer, sendCampaign, setEvent, test,
} from './helpers.js';

// When a campaign that asks for people takes place. Its campaigns await review.
// journeys.spec.js counts them, so the name of this file has to come after it.

const pageOf = ({ slug }) => `/campaigns/${slug}`;
const button = (page, name) => page.getByRole('button', { name, exact: true });
const errors = (page) => page.getByRole('main').getByRole('alert');
const longer = (page) => page.getByLabel('It lasts several days or repeats');
const eventFields = (page) => page.getByRole('group', { name: 'When does it take place?' });
const volunteers = (page) => page.getByRole('region', { name: 'Volunteers', exact: true });
const join = async (page, { slug }, status = 201) =>
  expect((await page.request.post(`${API}/campaign/${slug}/join`)).status()).toBe(status);

/** What is directly below the title, without the link: { When, 'Where to come' }. */
const readFacts = (page) => page.getByRole('main').locator('header dl').evaluate((list) =>
  Object.fromEntries([...list.querySelectorAll('dt')].map((term) => {
    const fact = term.nextElementSibling.cloneNode(true);
    fact.querySelector('a')?.remove();
    return [term.textContent, fact.textContent];
  })));

const write = (options) => (moment) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', ...options }).format(new Date(moment));
const writeDay = write({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** Everything that is saved with "Save changes" from now on. */
function watchChanges(page) {
  const sent = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') sent.push(request.postDataJSON());
  });
  return sent;
}

/** Fill in the second step for volunteers, except for when it takes place. */
async function askForPeople(page, count = 20) {
  await needBox(page, 'Volunteers').check();
  await page.getByLabel('Number of people', { exact: true }).fill(String(count));
}

test('a creator says when it takes place, and everybody sees it', async ({ openAs }) => {
  const title = 'Lessons under the old tree';
  const page = await openNewcomer(openAs, 'Village teacher');
  const [first, last] = [inDays(5), inDays(80)];
  let sent;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url() === `${API}/campaign`) sent = request.postDataJSON();
  });
  await fillNewCampaign(page, title, {
    fillNeeds: async () => {
      await askForPeople(page);
      await fillEvent(page, { day: first, lastDay: last, from: '16:00', to: '17:30' });
    },
  });

  const when = `${writeDay(first)}, 4:00 pm to ${writeDay(last)}, 5:30 pm`;
  const answer = page.getByRole('definition').filter({ hasText: when });
  await expect(answer).toContainText('You can change this until the event starts.');
  await sendCampaign(page);
  expect(sent).toMatchObject({
    type: 'participation',
    eventStart: `${first}T16:00:00+05:30`,
    eventEnd: `${last}T17:30:00+05:30`,
  });
  // Neither the fields of the form nor what isn't asked for
  for (const name of ['event', 'needs', 'items']) expect(sent).not.toHaveProperty(name);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  expect(await readFacts(page)).toEqual({ When: when, 'Where to come': 'Nagpur, India' });
  await expect(page.getByText('Nagpur, India')).toHaveCount(1);
});

/** The second step of a new campaign for volunteers, on 10 March 2027 at noon in India. */
async function openNeeds(openAs, name) {
  const page = await openNewcomer(openAs, name);
  await page.clock.setFixedTime(new Date('2027-03-10T12:00:00+05:30'));
  await fillStory(page, 'Clean the lake together');
  await goNext(page, 'What you need');
  await askForPeople(page);
  return page;
}

/** The fields of the date from top to bottom, in rows: 'Date | Starts at, Ends at' */
const readRows = (page) => eventFields(page).locator('button, input:not([type="checkbox"])')
  .evaluateAll((fields) => {
    const rows = new Map();
    for (const field of fields) {
      const { x, y } = field.getBoundingClientRect();
      const label = document.querySelector(`label[for="${field.id}"], #${field.id}-label`);
      rows.set(Math.round(y), [...(rows.get(Math.round(y)) ?? []), { x, text: label.textContent }]);
    }
    const inOrder = (a, b) => a - b;
    return [...rows.keys()].sort(inOrder).map((y) =>
      rows.get(y).sort((a, b) => inOrder(a.x, b.x)).map(({ text }) => text).join(', ')).join(' | ');
  });

const STATES = [
  {
    state: 'not ticked: one day, with its times below it',
    isTicked: false,
    hint: '',
    order: ['Date', 'Starts at', 'Ends at'],
    rows: { 1280: 'Date | Starts at, Ends at', 360: 'Date | Starts at, Ends at', 320: 'Date | Starts at | Ends at' },
  },
  {
    state: 'ticked: two days, each with its time',
    isTicked: true,
    hint: 'If it repeats, write the days and times in the description.',
    order: ['First day', 'Starts at', 'Last day', 'Ends at'],
    rows: {
      1280: 'First day, Starts at | Last day, Ends at',
      360: 'First day | Starts at | Last day | Ends at',
      320: 'First day | Starts at | Last day | Ends at',
    },
  },
];
for (const { state, isTicked, hint, order, rows } of STATES) {
  test(`the box for several days, ${state}`, async ({ openAs }) => {
    const { page, campaign } = await openCreator(openAs, 'Two forms', 'Sort the books for the school');
    const check = async () => {
      const fields = eventFields(page);
      await longer(page).setChecked(isTicked);
      // This browser is in India, so nothing has to be said about the time
      await expect(fields).toHaveAccessibleDescription('You can change this until the event starts.');
      await expect(fields.getByText(/Indian time/)).toHaveCount(0);
      // The hint is only there with the box ticked, and is read out with it
      await expect(longer(page)).toHaveAccessibleDescription(hint);
      await expect(fields.getByText(/repeats, write/)).toHaveCount(isTicked ? 1 : 0);
      for (const [width, expected] of Object.entries(rows)) {
        await page.setViewportSize({ width: Number(width), height: 800 });
        await expect.poll(() => readRows(page)).toBe(expected);
      }
      // The Tab key goes the same way
      await longer(page).focus();
      for (const name of order) {
        await page.keyboard.press('Tab');
        // A time has its own parts, and sometimes a button
        while (await page.evaluate((id) => document.activeElement.id === id, 'event-from')
          && name !== 'Starts at') await page.keyboard.press('Tab');
        await expect(page.locator(':focus')).toHaveAccessibleName(new RegExp(`^${name}`));
      }
    };

    // In the form to edit a campaign, and in the one to create one
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${pageOf(campaign)}/edit`);
    await check();
    await page.setViewportSize({ width: 1280, height: 800 });
    await fillStory(page, 'Clean the lake together');
    await goNext(page, 'What you need');
    await askForPeople(page);
    await check();
  });
}

test('ticking the box keeps what is filled in, and the focus', async ({ openAs }) => {
  const page = await openNeeds(openAs, 'Undecided');
  const [from, to] = ['Starts at', 'Ends at'].map((name) => page.getByLabel(name));
  const day = (name) => page.getByRole('button', { name: new RegExp(`^${name}`) });
  await fillEvent(page, { day: '2027-03-12', from: '09:30', to: '11:00' });
  // A time that is half typed has no value yet, so it has to stay the same field
  await from.evaluate((field) => { field.dataset.isSame = 'yes'; });
  await to.evaluate((field) => { field.dataset.isSame = 'yes'; });
  const checkTimes = async () => {
    await expect(longer(page)).toBeFocused();
    await expect(from).toHaveValue('09:30');
    await expect(to).toHaveValue('11:00');
    for (const field of [from, to]) await expect(field).toHaveAttribute('data-is-same', 'yes');
  };

  await longer(page).focus();
  await page.keyboard.press('Space');
  await expect(day('First day')).toContainText('12 March 2027');
  await expect(day('Last day')).toContainText('Choose a day');
  await checkTimes();

  await (await findDay(page, '2027-03-20', 'Last day')).click();
  await longer(page).click();
  await expect(day('Date')).toContainText('12 March 2027');
  await expect(day('Last day')).toHaveCount(0);
  await checkTimes();

  // Somebody who only wanted to look finds the last day again too
  await longer(page).click();
  await expect(day('First day')).toContainText('12 March 2027');
  await expect(day('Last day')).toContainText('20 March 2027');
  await checkTimes();
});

test('what is wrong with the date is said at its field', async ({ openAs }) => {
  const page = await openNeeds(openAs, 'Careless');
  const next = () => button(page, 'Next').click();
  const day = page.getByRole('button', { name: /^Date/ });
  const to = page.getByLabel('Ends at');

  await next();
  await expect(day).toBeFocused();
  await expect(day).toHaveAccessibleDescription('Please select a date');
  await expect(errors(page))
    .toHaveText(['Please select a date', 'Enter a start time', 'Enter an end time']);

  // An error goes as soon as it is right. Nothing else has to be pressed
  await fillEvent(page, { day: '2027-03-12', from: '22:00', to: '02:00' });
  await expect(errors(page)).toHaveText(['The event must end after it starts. Does it last several days?']);
  await expect(to).toHaveAttribute('aria-invalid', 'true');
  await longer(page).check();
  await expect(errors(page)).toHaveText(['Please select the last day']);
  await next();
  await expect(page.getByRole('button', { name: /^Last day/ })).toBeFocused();
  // The last day comes after the first one
  await expect(await findDay(page, '2027-03-12', 'Last day')).toBeDisabled();
  await page.keyboard.press('Escape');
  await (await findDay(page, '2027-03-13', 'Last day')).click();
  await expect(errors(page)).toHaveCount(0);
  await (await findDay(page, '2027-03-15', 'First day')).click();
  await expect(errors(page)).toHaveText(['The last day must be after the first day']);

  // 180 days, to the minute
  await expect(await findDay(page, '2027-09-12', 'Last day')).toBeDisabled();
  await page.keyboard.press('Escape');
  await (await findDay(page, '2027-09-11', 'Last day')).click();
  await to.fill('22:01');
  await expect(errors(page)).toHaveText(['The event can last at most 180 days']);
  await to.fill('22:00');
  await expect(errors(page)).toHaveCount(0);

  // Without the last day, it is one day again
  await longer(page).uncheck();
  await expect(errors(page)).toHaveText([/must end after it starts/]);
  await to.fill('23:00');
  await expect(errors(page)).toHaveCount(0);

  // What was typed is neither checked nor sent once nobody is needed
  await to.fill('');
  await expect(errors(page)).toHaveText(['Enter an end time']);
  await needBox(page, 'Goods').check();
  await needBox(page, 'Volunteers').uncheck();
  await expect(errors(page)).toHaveCount(0);
});

test('an event starts later today at the earliest, and in a year at the latest', async ({ openAs }) => {
  const page = await openNeeds(openAs, 'Planner');
  const from = page.getByLabel('Starts at');
  await expect(await findDay(page, '2027-03-09', 'Date')).toBeDisabled();
  await page.keyboard.press('Escape');
  await fillEvent(page, { day: '2027-03-10', from: '12:00' });
  await button(page, 'Next').click();
  await expect(errors(page)).toHaveText(['The event must start in the future']);
  await expect(from).toBeFocused();
  await from.fill('12:01');
  await expect(errors(page)).toHaveCount(0);

  await expect(await findDay(page, '2028-03-11', 'Date')).toBeDisabled();
  await page.keyboard.press('Escape');
  await (await findDay(page, '2028-03-10', 'Date')).click();
  await expect(errors(page)).toHaveText(['The event can start at most 1 year from now']);
  await from.fill('12:00');
  await expect(errors(page)).toHaveCount(0);
  await goNext(page, 'Place and photos');
});

test('a date that passes before it is sent is refused by the server, at its field', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Slow clock');
  // For this page the day before yesterday is still tomorrow
  await page.clock.setFixedTime(new Date(`${inDays(-3)}T12:00:00+05:30`));
  await fillNewCampaign(page, 'Clean the lake together', {
    fillNeeds: async () => {
      await askForPeople(page);
      await fillEvent(page, { day: inDays(-2) });
    },
  });
  await button(page, 'Send for review').click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('What you need');
  await expect(errors(page)).toHaveText('The event must start in the future.');
  await expect(page.getByRole('button', { name: /^Date/ })).toBeFocused();
});

test('how long people can join', async ({ openAs }) => {
  test.setTimeout(60_000);
  const { campaign, creator } = await openApproved(
    openAs, 'Lake friend', 'Paint the benches at the lake', 'community-drive', DRIVE,
  );
  const [visitor, helper] = [await openAs(), await openNewcomer(openAs, 'Quick helper')];
  await join(helper, campaign);

  const TAKEN = '1 of 5 places taken';
  const LEFT = '4 places left';
  for (const [name, event, headline, note] of [
    ['one day, before', makeEvent(), LEFT],
    // From the first to the last minute of today
    ['one day, running', makeEvent({ start: 0, from: '00:00', to: '23:59' }), TAKEN,
      'The event has started, so joining is closed.'],
    ['one day, over', makeEvent({ start: -1 }), TAKEN, 'This event has ended.'],
    ['longer, before', makeEvent({ days: 30 }), LEFT],
    ['longer, running', makeEvent({ start: -1, days: 30 }), LEFT, 'Already started, you can still join.'],
    ['longer, over', makeEvent({ start: -9, days: 5 }), TAKEN, 'This event has ended.'],
    ['no date', {}, LEFT],
  ]) {
    await test.step(name, async () => {
      await setEvent(creator, campaign, event);
      const isOpen = headline === LEFT;
      for (const page of [visitor, helper, creator]) {
        await page.goto(pageOf(campaign));
        await expect(volunteers(page).getByText(headline, { exact: true })).toBeVisible();
      }
      await expect(button(visitor, 'Join campaign')).toHaveCount(isOpen ? 1 : 0);
      await expect(button(helper, 'Leave campaign')).toBeEnabled();
      const NOTES = /has started|has ended|Already started/;
      await expect(volunteers(visitor).getByText(NOTES)).toHaveText(note ? [note] : []);
      // Who has joined, or can't, doesn't need to know that others still can
      for (const page of [helper, creator]) {
        await expect(volunteers(page).getByText(NOTES)).toHaveText(note && !isOpen ? [note] : []);
      }
      // It still needs money and goods
      await expect(button(visitor, 'Donate money')).toBeEnabled();
      await expect(itemRow(visitor, 'Rice').getByRole('textbox')).toBeEnabled();

      const { When: when } = await readFacts(visitor);
      if (event.eventStart) expect(when).toContain(`${writeDay(event.eventStart)}, `);
      else expect(when).toBe('Date to be announced');
    });
  }
});

test('Google Maps shows the way until the event has ended', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Guide to the lake', 'Plant reeds along the lake', 'participation',
    { location: { type: 'Point', coordinates: [79.0882, 21.1458], address: 'Futala Lake, Nagpur' } },
  );
  const visitor = await openAs();
  const link = visitor.getByRole('main').getByRole('link', { name: /Get directions/ });
  const STATES = [
    ['no date yet', {}, 1],
    ['before the start', makeEvent({ start: 3 }), 1],
    ['while it is running', makeEvent({ start: -2, days: 5 }), 1],
    ['after the end', makeEvent({ start: -5, days: 2 }), 0],
  ];
  for (const [state, event, count] of STATES) {
    await test.step(state, async () => {
      await setEvent(creator, campaign, event);
      await visitor.goto(pageOf(campaign));
      await expect(visitor.getByText('Futala Lake, Nagpur')).toBeVisible();
      await expect(link).toHaveCount(count);
    });
  }

  // Campaigns have [longitude, latitude], and Google Maps wants the latitude first
  const address = 'https://www.google.com/maps/search/?api=1&query=21.1458,79.0882';
  await setEvent(creator, campaign, makeEvent());
  await visitor.reload();
  await expect(link).toHaveAccessibleName('Get directions (opens Google Maps in a new tab)');
  await expect(link).toHaveAttribute('href', address);
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await visitor.context().route('https://www.google.com/**', (route) => route.fulfill({ body: 'A map' }));
  const [map] = await Promise.all([visitor.context().waitForEvent('page'), link.press('Enter')]);
  await expect(map).toHaveURL(address);
  await expect(visitor).toHaveURL(pageOf(campaign));
});

test('the address of a new campaign says that volunteers come there', async ({ openAs }) => {
  const hint = 'Volunteers will come here, so put the pin on the exact meeting place.';
  const page = await openNewcomer(openAs, 'Pin setter');
  const address = page.getByLabel('Address');
  await fillStory(page, 'Mend the wall of the well');
  await goNext(page, 'What you need');
  await askForPeople(page);
  await fillEvent(page);
  await goNext(page, 'Place and photos');
  await expect(page.getByText(hint)).toBeVisible();
  await expect(address).toHaveAccessibleDescription(hint);
  // An error is read out after it
  await button(page, 'Next').click();
  await expect(address).toHaveAccessibleDescription(`${hint} Address is required`);

  // Nobody comes when only money is needed
  await button(page, 'Back').click();
  await needBox(page, 'Volunteers').uncheck();
  await fillMoney(page);
  await goNext(page, 'Place and photos');
  await expect(address).toHaveAccessibleDescription('Address is required');
  await expect(page.getByText(hint)).toHaveCount(0);
});

test('leaving after the start asks first, because there is no way back', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Tree friend', 'Water the young trees', 'participation', { participantGoal: 1 },
  );
  const page = await openNewcomer(openAs, 'Has to go');
  await join(page, campaign);
  await setEvent(page, campaign, makeEvent({ start: 0, from: '00:00', to: '23:59' }));
  await page.goto(pageOf(campaign));
  // Full, but nobody can take a place that becomes free
  await expect(volunteers(page).getByText('The only place is taken')).toBeVisible();
  await expect(volunteers(page).getByText('A place becomes free')).toHaveCount(0);

  await button(page, 'Leave campaign').click();
  const question = page.getByRole('dialog', { name: 'Leave this campaign?' });
  await expect(question).toContainText('The event has started, so joining is closed.');
  await expect(question).toContainText("You can't join it again.");
  await button(question, 'Stay').click();
  await expect(question).toHaveCount(0);
  await button(page, 'Leave campaign').click();
  await button(question, 'Leave campaign').click();
  await expect(volunteers(page).getByText('0 of 1 places taken')).toBeVisible();
  await expect(volunteers(page).getByRole('button')).toHaveCount(0);
  // The button is gone, but Tab goes on from here
  await expect(volunteers(page)).toBeFocused();
});

test('a page that was left open until the event started', async ({ openAs }) => {
  const { campaign } = await openApproved(
    openAs, 'Early bird', 'Count the birds at sunrise', 'participation',
  );
  const page = await openNewcomer(openAs, 'Too late');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(pageOf(campaign));
  await expect(button(page, 'Ways to help')).toBeVisible();
  await expect(button(page, 'Join campaign')).toBeEnabled();
  await setEvent(page, campaign, makeEvent({ start: 0, from: '00:00', to: '23:59' }));

  // This page doesn't know it yet, but the server does
  await button(page, 'Join campaign').click();
  await expect(errors(page)).toHaveText('The event has started, so joining is closed.');
  await expect(volunteers(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  // Meanwhile it has loaded the new date
  await expect(volunteers(page).getByText('0 of 5 places taken')).toBeVisible();
  await expect(volunteers(page).getByText(/joining is closed/)).toHaveCount(1);
  await expect(volunteers(page).getByRole('button')).toHaveCount(0);
  await expect(volunteers(page)).toBeFocused();
  await page.reload();
  await expect(volunteers(page).getByText(/joining is closed/)).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(button(page, 'Ways to help')).toHaveCount(0);
});

test('a new date is saved without a review, and who joined is told', async ({ openAs }) => {
  const title = 'Mend the fence of the school';
  const { creator, campaign } = await openApproved(openAs, 'Carpenter', title, 'participation');
  const helper = await openNewcomer(openAs, 'Has a hammer');
  await join(helper, campaign);
  const sent = watchChanges(creator);
  const save = async () => {
    await button(creator, 'Save changes').click();
    await expect(creator).toHaveURL(pageOf(campaign));
  };

  await creator.goto('/dashboard?tab=campaigns');
  await chooseInMenu(creator, title, 'Edit campaign');
  const fields = eventFields(creator);
  await expect(creator.getByRole('button', { name: /^Date/ })).toContainText(/\d{4}$/);
  await expect(creator.getByLabel('Starts at')).toHaveValue('10:00');
  await expect(creator.getByLabel('Ends at')).toHaveValue('13:00');
  await expect(fields.getByRole('checkbox')).not.toBeChecked();

  // Once it has a date, it can't be without one
  await creator.getByLabel('Starts at').fill('');
  await button(creator, 'Save changes').click();
  const summary = errors(creator).filter({ hasText: 'Please check these fields' });
  await expect(summary.getByRole('link')).toHaveText(['Enter a start time']);
  await expect(creator.getByLabel('Starts at')).toBeFocused();

  await fillEvent(creator, { day: inDays(12), from: '08:15', to: '11:45' });
  await save();
  expect(sent.at(-1)).toMatchObject({
    eventStart: `${inDays(12)}T08:15:00+05:30`, eventEnd: `${inDays(12)}T11:45:00+05:30`,
  });
  await expect(creator.getByText('Active', { exact: true })).toBeVisible();
  const when = `${writeDay(inDays(12))}, 8:15 am to 11:45 am`;
  expect((await readFacts(creator)).When).toBe(when);

  await helper.goto('/dashboard?tab=notifications');
  await expect(helper.getByText('A campaign you joined has changed')).toHaveCount(1);
  await expect(helper.getByText(`"${title}" has a new date or time: ${when}.`)).toBeVisible();

  // Something else is changed: the date isn't sent, and nobody is told
  await creator.goto(`${pageOf(campaign)}/edit`);
  await creator.getByLabel('Tags (optional)').fill('fence');
  await button(creator, 'Save changes').click();
  await button(creator.getByRole('dialog'), 'Save and send for review').click();
  await expect(creator).toHaveURL(pageOf(campaign));
  expect(sent).toHaveLength(2);
  for (const name of ['event', 'eventStart', 'eventEnd']) expect(sent[1]).not.toHaveProperty(name);
  await helper.reload();
  await expect(helper.getByText('A campaign you joined has changed')).toHaveCount(1);
});

test('an older campaign can be edited without a date, and get one', async ({ openAs }) => {
  const { page, campaign } = await openCreator(openAs, 'Old hand', 'Sweep the steps of the fort');
  await setEvent(page, campaign, {});
  const sent = watchChanges(page);
  await page.goto(pageOf(campaign));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await readFacts(page)).toEqual({ When: 'Date to be announced', 'Where to come': 'Delhi' });

  await page.goto(`${pageOf(campaign)}/edit`);
  await expect(page.getByRole('button', { name: /^Date/ })).toContainText('Choose a day');
  await page.getByLabel('Title').fill('Sweep the stairs of the fort');
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(pageOf(campaign));
  expect(sent[0]).not.toHaveProperty('eventStart');

  // Half a date is none
  await page.goto(`${pageOf(campaign)}/edit`);
  await page.getByLabel('Starts at').fill('09:00');
  await button(page, 'Save changes').click();
  await expect(errors(page).getByRole('link')).toHaveText(['Please select a date', 'Enter an end time']);
  await errors(page).getByRole('link', { name: 'Please select a date' }).click();
  await expect(page.getByRole('button', { name: /^Date/ })).toBeFocused();
  await fillEvent(page, { day: inDays(9), lastDay: inDays(11), from: '09:00', to: '12:00' });
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(pageOf(campaign));
  expect((await readFacts(page)).When)
    .toBe(`${writeDay(inDays(9))}, 9:00 am to ${writeDay(inDays(11))}, 12:00 pm`);

  await page.goto(`${pageOf(campaign)}/edit`);
  await expect(longer(page)).toBeChecked();
  await expect(page.getByRole('button', { name: /^Last day/ })).toBeVisible();
});

test('the date is locked once the event has started', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Reader', 'Read to the children', 'participation',
  );
  await setEvent(creator, campaign, makeEvent({ start: -2, days: 30 }));
  await creator.goto(`${pageOf(campaign)}/edit`);
  const needs = creator.getByRole('region', { name: 'What you need' });
  await expect(needs.getByRole('term')).toHaveText(['Type', 'Volunteers', 'When']);
  await expect(needs.getByRole('definition').last()).toContainText(`${writeDay(inDays(-2))}, 10:00 am to `);
  await expect(needs.locator('input, button')).toHaveCount(0);

  // It started while the page was open: the server says so, and nothing is lost
  await setEvent(creator, campaign, makeEvent());
  await creator.reload();
  await fillEvent(creator, { day: inDays(20) });
  await setEvent(creator, campaign, makeEvent({ start: -2, days: 30 }));
  await button(creator, 'Save changes').click();
  await expect(creator.getByText("The event has started, so its date can't be changed any more.")).toBeVisible();
  await expect(creator.getByLabel('Starts at')).toHaveValue('10:00');
});

test('a date that passed before the review can be changed', async ({ openAs }) => {
  const { page, campaign } = await openCreator(openAs, 'Patient', 'Plant a hedge for the birds');
  await setEvent(page, campaign, makeEvent({ start: -40 }));
  await page.goto(`${pageOf(campaign)}/edit`);
  await expect(page.getByText('This date has passed, so please choose a new one.')).toBeVisible();
  // The calendar starts with days that can be chosen
  await (await findDay(page, inDays(4), 'Date')).click();
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(pageOf(campaign));
  expect((await readFacts(page)).When).toBe(`${writeDay(inDays(4))}, 10:00 am to 1:00 pm`);
});

test('times are those in India, wherever somebody is', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Far away', { timezoneId: 'America/New_York' });
  // In New York it is still the day before
  const day = inDays(6);
  const campaign = await createCampaign(page, 'Sing at the early market', 'participation', {
    eventStart: `${day}T06:30:00+05:30`, eventEnd: `${day}T09:00:00+05:30`,
  });
  await page.goto(pageOf(campaign));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect((await readFacts(page)).When).toBe(`${writeDay(day)}, 6:30 am to 9:00 am (Indian time)`);

  await page.goto(`${pageOf(campaign)}/edit`);
  await expect(longer(page)).not.toBeChecked();
  await expect(eventFields(page)).toHaveAccessibleDescription(
    'You can change this until the event starts. Times are in Indian time.',
  );
  await expect(page.getByLabel('Starts at')).toHaveValue('06:30');
  await expect(page.getByRole('button', { name: /^Date/ }))
    .toContainText(write({ day: 'numeric', month: 'long', year: 'numeric' })(day));
  const sent = watchChanges(page);
  await fillEvent(page, { day: inDays(8), from: '00:30', to: '02:00' });
  await button(page, 'Save changes').click();
  await expect(page).toHaveURL(pageOf(campaign));
  expect(sent[0]).toMatchObject({
    eventStart: `${inDays(8)}T00:30:00+05:30`, eventEnd: `${inDays(8)}T02:00:00+05:30`,
  });
  expect((await readFacts(page)).When).toBe(`${writeDay(inDays(8))}, 12:30 am to 2:00 am (Indian time)`);
});

test('the date is there at once when a campaign is opened from a list', async ({ openAs }) => {
  const page = await openAs();
  let answer;
  await page.route(`${API}/campaign/clean-the-river-bank*`, async (route) => {
    await new Promise((resolve) => { answer = resolve; });
    await route.continue();
  });
  await openCampaign(page, 'Clean the river bank');
  await expect(page.getByText('Loading campaign…')).toBeVisible();
  const before = await readFacts(page);
  expect(before.When).toMatch(/^\w{3}, \d+ \w+ \d{4}, 10:00 am to 1:00 pm$/);
  const top = async () => (await page.getByRole('heading', { name: 'About this campaign' }).boundingBox()).y;
  const topBefore = await top();
  answer();
  await expect(page.getByRole('heading', { name: 'What this campaign needs' })).toBeVisible();
  expect(await readFacts(page)).toEqual(before);
  expect(await top()).toBe(topBefore);
});

test('a campaign that needs nobody has no date', async ({ openAs }) => {
  const { creator, campaign } = await openApproved(
    openAs, 'Cook', 'Rice for the long road', 'community-drive', { ...DRIVE, participantGoal: undefined },
  );
  await creator.goto(pageOf(campaign));
  await expect(creator.getByText('Delhi', { exact: true })).toBeVisible();
  await expect(creator.getByText(/Where to come|Date to be announced/)).toHaveCount(0);
  await creator.goto(`${pageOf(campaign)}/edit`);
  await expect(creator.getByLabel('Title')).toBeVisible();
  await expect(eventFields(creator)).toHaveCount(0);
});
