import {
  accountButton, API, chooseInAccount, chooseInMenu, createCampaign, expect, fillMoney,
  fillNewCampaign, fillPledge, fillStory, goNext, logIn, moderate, openCampaign, openCreator,
  openReview, PASSWORD, PHOTO, sendCampaign, test,
} from './helpers.js';

test('sign up, log out and log in', async ({ openAs }) => {
  const page = await openAs();
  const email = 'newcomer@example.com';

  await page.goto('/signup');
  await page.getByLabel('Name').fill('Newcomer');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
  await page.getByRole('main').getByRole('button', { name: /sign up|create account/i }).click();
  await expect(accountButton(page)).toBeVisible();

  await chooseInAccount(page, 'Log out');
  await expect(page).toHaveURL('/');
  await expect(accountButton(page)).toBeHidden();
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/login/);

  await logIn(page, email);
  await page.goto('/profile');
  await expect(page.getByLabel('Name')).toHaveValue('Newcomer');
});

test('create a campaign and approve it', async ({ openAs }) => {
  const title = 'Food & shelter <3 for $500';
  const [creator, moderator, visitor] = await Promise.all(
    ['creator', 'moderator', undefined].map(openAs),
  );

  await fillNewCampaign(creator, title, {
    description: `First paragraph.\n\nSecond paragraph. ${'More about it. '.repeat(4)}`,
  });
  await creator.getByRole('button', { name: 'Change place and photos' }).click();
  await creator.locator('#campaign-photos').setInputFiles([PHOTO, PHOTO]);
  await creator.getByRole('button', { name: 'Done', exact: true }).click();
  await sendCampaign(creator);
  await expect(creator.getByRole('heading', { level: 1 })).toHaveText(title);
  const address = new URL(creator.url()).pathname;

  await visitor.goto(address);
  await expect(visitor.getByText('No campaign found')).toBeVisible();

  await moderator.goto('/admin/campaigns');
  const waiting = moderator.getByRole('tab', { name: /^Pending/ });
  await expect(waiting).toHaveText('Pending 1');
  await (await openReview(moderator, title)).getByRole('button', { name: 'Approve' }).click();
  await moderator.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(moderator.getByText('Campaign approved.')).toBeVisible();
  await expect(waiting).toHaveText('Pending 0');

  await visitor.goto(address);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(visitor.getByText('First paragraph.\n\nSecond paragraph.')).toBeVisible();
  await expect(visitor.getByRole('img', { name: /photo 2/ })).toBeVisible();
});

const NOT_AVAILABLE = 'The address search is not available right now.';
const refuse = (status) => (route) =>
  route.fulfill({ status, json: { status: 'error', message: 'Not today' } });
for (const [why, answer, message] of [
  ['is down', (route) => route.abort(), NOT_AVAILABLE],
  ['is refused', refuse(503), NOT_AVAILABLE],
  ['never answers', () => {}, NOT_AVAILABLE],
  ['was used too often', refuse(429), 'You have searched many times in a row.'],
]) test(`place a campaign on the map when the address search ${why}`, async ({ openAs }) => {
  const page = await openAs('creator');
  await page.route('**/api/places/search', answer);
  let sent;
  // Not saved, so other tests don't find it waiting for review
  await page.route(`${API}/campaign`, (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    sent = route.request().postDataJSON();
    return route.abort();
  });

  await fillStory(page, 'A well for the village');
  await goNext(page, 'What you need');
  await fillMoney(page);
  await goNext(page, 'Place and photos');
  await page.locator('#campaign-cover').setInputFiles(PHOTO);

  const address = page.getByLabel('Address');
  await address.fill('Near the old temple, Wardha');
  await address.press('Enter');
  // The website itself gives up after 8 seconds
  await expect(page.getByText(`${message} You can click the map instead.`)).toBeVisible({ timeout: 12_000 });
  await page.locator('.location-picker-map').click();
  await goNext(page, 'Check and send');
  await page.getByRole('button', { name: 'Send for review' }).click();
  await expect.poll(() => sent?.location.address).toBe('Near the old temple, Wardha');

  // What is typed after that counts too
  await page.getByRole('button', { name: 'Change place and photos' }).click();
  await address.fill('Behind the old temple, Wardha');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Send for review' }).click();
  await expect.poll(() => sent.location.address).toBe('Behind the old temple, Wardha');
  expect(sent.location.coordinates).toHaveLength(2);
});

test('donate to a campaign', async ({ openAs }) => {
  const page = await openAs('user');
  await openCampaign(page, 'Books for the village');

  // It only needs money, so this is open from the start
  await page.getByRole('button', { name: '₹500', exact: true }).click();
  await page.getByRole('button', { name: 'Donate ₹500' }).click();
  await expect(page.getByText('Your donation of ₹500 has been verified')).toBeVisible();
  await expect(page.getByText('₹500 raised of ₹1,000, 50%')).toBeVisible();

  await page.goto('/dashboard');
  await page.getByRole('tab', { name: /donations/i }).click();
  await expect(page.getByText('₹500 donated in total')).toBeVisible();
});

test('join and leave a campaign', async ({ openAs }) => {
  const page = await openAs('user');
  await openCampaign(page, 'Clean the river bank');

  await page.getByRole('button', { name: 'Join campaign' }).click();
  await expect(page.getByText('You have joined this campaign!')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 of 10 participants')).toBeVisible();

  await page.getByRole('button', { name: 'Leave campaign' }).click();
  await expect(page.getByText('You have left this campaign.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('0 of 10 participants')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join campaign' })).toBeEnabled();
});

test('pledge goods and have them collected', async ({ openAs }) => {
  const [donor, creator] = await Promise.all(['user', 'creator'].map(openAs));
  await openCampaign(donor, 'Rice for the kitchen');

  const send = await fillPledge(donor, { Rice: 4 });
  await expect(donor.getByText('You are pledging 4 × Rice')).toBeVisible();
  await send.click();
  await expect(donor.getByText('Pledged 4 × Rice')).toBeVisible();

  await creator.goto('/dashboard?tab=campaigns');
  await creator.getByRole('button', { name: /^Manage Rice for the kitchen/ }).click();
  await creator.getByRole('button', { name: 'Mark collected' }).click();
  await creator.getByRole('button', { name: 'Yes, mark collected' }).click();
  await expect(creator.getByText('You marked it as collected.')).toBeVisible();

  await donor.reload();
  await expect(donor.getByText('4 of 10 items received, 40%')).toBeVisible();
  await expect(donor.getByText('The organiser marked it as collected.')).toBeVisible();
});

test('only the right people can open the admin pages', async ({ openAs }) => {
  const [visitor, user, moderator, admin] = await Promise.all(
    [undefined, 'user', 'moderator', 'admin'].map(openAs),
  );

  await visitor.goto('/admin');
  await expect(visitor).toHaveURL(/login/);

  await user.goto('/admin');
  await expect(user.getByText('Not authorized')).toBeVisible();

  await moderator.goto('/admin/users');
  await expect(moderator.getByText('Not authorized')).toBeVisible();
  await moderator.goto('/admin');
  await expect(moderator.getByRole('tab', { name: /^Pending/ })).toBeVisible();
  await expect(moderator.getByRole('link', { name: 'Users' })).toBeHidden();

  await admin.goto('/admin');
  await admin.getByRole('link', { name: 'Users' }).click();
  // Other tests add more users than there are on a page
  await admin.getByRole('searchbox').fill('moderator@example.com');
  await expect(admin.getByRole('row', { name: /moderator@example.com/ })).toBeVisible();
});

test('the home page shows real numbers, or none', async ({ openAs }) => {
  const page = await openAs();
  const numbers = page.getByRole('region', { name: 'Platform statistics' });
  const nextSection = page.getByRole('heading', { name: 'Ways to help' });

  // The real API counts at least the three campaigns every test starts with
  await page.goto('/');
  const { data: { stats: real } } = await (await page.request.get(`${API}/stats`)).json();
  expect(real.activeCampaigns).toBeGreaterThanOrEqual(3);
  await expect(page.getByText(/8,500|25L|Cities reached/i)).toHaveCount(0);

  const answerWith = async (answer) => {
    await page.unrouteAll();
    await page.route('**/api/stats', answer);
    await page.reload();
    await expect(nextSection).toBeVisible();
  };
  const send = (stats) => (route) =>
    route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': new URL(page.url()).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
      json: { status: 'success', data: { stats } },
    });
  const zero = {
    amountRaised: 0, activeCampaigns: 0, participants: 0, itemsCollected: 0,
  };

  // Its answer with enough campaigns and items to be shown
  const more = {
    ...real,
    activeCampaigns: real.activeCampaigns + 10,
    itemsCollected: real.itemsCollected + 100,
  };
  await answerWith(send(more));
  await expect(numbers).toContainText(`${more.activeCampaigns} active campaigns`);
  await expect(numbers).toContainText(`${more.itemsCollected} items collected`);

  await answerWith(send({ ...zero, amountRaised: 1234567, participants: 25 }));
  await expect(numbers).toHaveText('₹12,34,567 raised25 people taking part');

  // Each from its minimum on, always in this order, and only the first three
  const least = {
    amountRaised: 5000, activeCampaigns: 5, participants: 20, itemsCollected: 50,
  };
  const texts = {
    amountRaised: '₹5,000 raised',
    itemsCollected: '50 items collected',
    activeCampaigns: '5 active campaigns',
    participants: '20 people taking part',
  };
  await answerWith(send(least));
  await expect(numbers.getByRole('listitem')).toHaveText(Object.values(texts).slice(0, 3));
  for (const name of Object.keys(least)) {
    await answerWith(send({ ...least, [name]: least[name] - 1 }));
    const { [name]: tooLow, ...others } = texts;
    await expect(numbers.getByRole('listitem'), `without ${tooLow}`).toHaveText(Object.values(others));
  }

  // One alone isn't shown
  await answerWith(send({ ...zero, amountRaised: 1234567 }));
  await expect(numbers).toHaveCount(0);

  await answerWith(send(zero));
  await expect(numbers).toHaveCount(0);

  await answerWith((route) => route.fulfill({ status: 500 }));
  await expect(numbers).toHaveCount(0);

  await answerWith((route) => route.abort());
  await expect(numbers).toHaveCount(0);
});

// These two are last, because 'create a campaign and approve it' counts what
// awaits review
test('a campaign stays hidden while its creator is deactivated', async ({ openAs }) => {
  const title = 'Trees along the road';
  const [moderator, admin] = await Promise.all(['moderator', 'admin'].map(openAs));
  const { campaign } = await openCreator(openAs, 'Leaving soon', title);
  await moderate(moderator, campaign, 'approve');
  const res = await admin.request.patch(
    `${API}/admin/users/${campaign.creator}/deactivate`,
  );
  expect(res.status()).toBe(200);

  await moderator.goto('/admin/campaigns');
  await moderator.getByRole('tab', { name: /^Flagged/ }).click();
  const review = await openReview(moderator, title);
  await expect(review.getByText(/until an admin recovers the account/)).toBeVisible();
  await expect(review.getByRole('button', { name: 'Reject' })).toBeVisible();
  await expect(review.getByRole('button', { name: 'Reinstate' })).toHaveCount(0);
});

test('going back to another edit page shows and saves that campaign', async ({ openAs }) => {
  const { page, campaign: books } = await openCreator(
    openAs, 'Creator of two', 'Books for the school', 'fundraising',
  );
  const lamps = await createCampaign(page, 'Lamps for the school', 'fundraising', {
    payoutDetails: { method: 'upi', upiId: 'lamps@testbank' },
  });
  const title = page.getByLabel('Title');

  await page.goto('/dashboard?tab=campaigns');
  await chooseInMenu(page, books.title, 'Edit campaign');
  await expect(title).toHaveValue(books.title);
  await chooseInAccount(page, 'Dashboard');
  await page.getByRole('tab', { name: 'My campaigns' }).click();
  await chooseInMenu(page, lamps.title, 'Edit campaign');
  await expect(title).toHaveValue(lamps.title);

  // Two pages back at once, straight from one edit page to the other
  await page.evaluate(() => window.history.go(-2));
  await expect(page).toHaveURL(`/campaigns/${books.slug}/edit`);
  await expect(title).toHaveValue(books.title);
  await expect(page.getByLabel('UPI ID')).toHaveValue('creator@testbank');

  await page.getByLabel('Description').fill('Books for every child in the school. '.repeat(3));
  await page.getByRole('button', { name: /save/i }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(books.title);

  const readPayout = async ({ slug }) => {
    const res = await page.request.get(`${API}/campaign/${slug}/payout-details`);
    return (await res.json()).data.payoutDetails.upiId;
  };
  expect(await readPayout(books)).toBe('creator@testbank');
  expect(await readPayout(lamps)).toBe('lamps@testbank');
});
