import {
  API, chooseInAccount, donate, expect, itemRow, moderate, OLDEST_FIRST, openCampaign,
  openCreator, pageAnimationEnds, pledgeRice, submitLogin, test,
} from './helpers.js';

// The phase allows two seconds from a donation to a moving bar
const SOON = { timeout: 2000 };
const SOCKET = /\/socket\.io\//;

/** A live campaign that only this test uses. */
async function makeCampaign(openAs, name, title, type) {
  const [{ page, campaign }, moderator] = await Promise.all([
    openCreator(openAs, name, title, type),
    openAs('moderator'),
  ]);
  await moderate(moderator, campaign, 'approve');
  return { creator: page, moderator, campaign };
}

const open = async (page, { slug, title }) => {
  await page.goto(`/campaigns/${slug}`);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
};

const progress = (page) => page.getByRole('main').getByRole('progressbar').first();

test('a donation in one browser moves the bar in another', async ({ openAs }) => {
  const { campaign, moderator } = await makeCampaign(openAs, 'Painter', 'Paint for the school', 'fundraising');
  const [visitor, donor] = [await openAs(), await openAs('user')];
  // An address typed with capitals works too
  const slugs = [campaign.slug.toUpperCase(), campaign.slug];
  for (const [i, page] of [visitor, donor].entries()) {
    await open(page, { ...campaign, slug: slugs[i] });
    await expect(progress(page)).toHaveAttribute('aria-valuenow', '0');
  }

  // It only needs money, so this is open from the start
  await donor.getByRole('button', { name: '₹500', exact: true }).click();
  await donor.getByRole('button', { name: 'Donate ₹500' }).click();
  await expect(donor.getByText('Your donation of ₹500 has been verified')).toBeVisible();
  await expect(progress(visitor)).toHaveAttribute('aria-valuenow', '50', SOON);
  await expect(visitor.getByText('₹500 raised of ₹1,000, 50%')).toBeVisible();
  await expect(visitor.getByText('₹500 to go')).toBeVisible();

  // Someone else is faster, while the form is open
  const amount = donor.getByLabel('Amount in whole rupees');
  await amount.fill('400');
  await donate(moderator, campaign, 300);
  await expect(donor.getByText('This campaign only needs ₹200 more.')).toBeVisible(SOON);
  await donate(moderator, campaign, 200);
  for (const page of [donor, visitor]) {
    // The donor also reads it on the card with their donations
    await expect(page.getByText('Goal reached')).toHaveCount(page === donor ? 2 : 1, SOON);
  }
  await expect(amount).toHaveCount(0);
});

test('joining and leaving move it too', async ({ openAs }) => {
  const group = await makeCampaign(openAs, 'Gardener', 'Plant trees together');
  const [visitor, user] = [await openAs(), await openAs('user')];
  await open(visitor, group.campaign);
  await open(user, group.campaign);
  await user.getByRole('button', { name: 'Join campaign' }).click();
  await expect(visitor.getByText('1 of 5 participants')).toBeVisible(SOON);
  await expect(user.getByText('1 of 5 participants')).toBeVisible();
  await user.getByRole('button', { name: 'Leave campaign' }).click();
  await expect(visitor.getByText('0 of 5 participants')).toBeVisible(SOON);
  await group.moderator.request.post(`${API}/campaign/${group.campaign.slug}/join`);
  await expect(user.getByText('1 of 5 participants')).toBeVisible(SOON);

  // Leaving fails, just when somebody else leaves
  await user.getByRole('button', { name: 'Join campaign' }).click();
  await expect(visitor.getByText('2 of 5 participants')).toBeVisible(SOON);
  await user.route('**/leave', async (route) => {
    await group.moderator.request.delete(`${API}/campaign/${group.campaign.slug}/leave`);
    await expect(visitor.getByText('1 of 5 participants')).toBeVisible(SOON);
    await route.abort();
  });
  await user.getByRole('button', { name: 'Leave campaign' }).click();
  await expect(user.getByRole('button', { name: 'Leave campaign' })).toBeEnabled();
  await expect(user.getByText('1 of 5 participants')).toBeVisible(SOON);
});

test('collected goods move it too', async ({ openAs }) => {
  const goods = await makeCampaign(openAs, 'Cook', 'Rice for the winter', 'goods-donation');
  const [visitor, user] = [await openAs(), await openAs('user')];
  await open(visitor, goods.campaign);
  await open(goods.creator, goods.campaign);
  await expect(goods.creator.getByText('No pledges have been made')).toBeVisible();
  await pledgeRice(user, goods.campaign, 4);
  // This list, too, is loaded at most every ten seconds
  const pledge = goods.creator.getByRole('article', { name: 'Pledge from user' });
  await expect(pledge).toContainText('4 × Rice', { timeout: 12_000 });
  await pledge.getByRole('button', { name: 'Mark collected' }).click();
  await goods.creator.getByRole('button', { name: 'Yes, mark collected' }).click();
  await expect(pledge.getByText('You marked it as collected.')).toBeVisible();
  await expect(progress(visitor)).toHaveAttribute('aria-valuenow', '40', SOON);
  for (const page of [visitor, goods.creator]) {
    await expect(itemRow(page, 'Rice')).toContainText('4 of 10 received');
  }

  // Only the creator sees who pledged, and where to collect it
  for (const page of [visitor, user]) {
    await open(page, goods.campaign);
    await expect(page.getByRole('heading', { name: 'Pledges', exact: true })).toHaveCount(0);
  }
});

test('new notifications appear on every open page', async ({ openAs }) => {
  const { creator, moderator, campaign } = await makeCampaign(openAs, 'Teacher', 'Books for everyone');
  const other = await creator.context().newPage();
  await other.goto('/campaigns');
  await creator.goto('/dashboard?tab=notifications');
  const items = creator.getByRole('list', { name: 'Notifications' }).getByRole('listitem');
  await expect(items).toHaveCount(1);
  const bell = (page, count) => page.getByRole('link', { name: `Notifications, ${count} unread` });
  await expect(bell(other, 1)).toBeVisible();

  await moderator.request.post(`${API}/campaign/${campaign.slug}/join`);
  await expect(bell(creator, 2)).toBeVisible(SOON);
  await expect(bell(other, 2)).toBeVisible(SOON);
  // The list itself is loaded at most every ten seconds
  await expect(items).toHaveCount(2, { timeout: 12_000 });
  await expect(items.first()).toContainText('joined "Books for everyone"');

  await items.first().getByRole('button', { name: /Mark as read/ }).click();
  await expect(bell(other, 1)).toBeVisible(SOON);
});

test('after an interruption the values are right again', async ({ openAs }) => {
  const { campaign, moderator } = await makeCampaign(openAs, 'Electrician', 'Lamps for the street', 'fundraising');
  const page = await openAs();
  const sockets = [];
  let connecting = Promise.resolve();
  await page.routeWebSocket(SOCKET, async (socket) => {
    await connecting;
    sockets.push(socket);
    socket.connectToServer();
  });
  await open(page, campaign);
  await donate(moderator, campaign, 100);
  await expect(progress(page)).toHaveAttribute('aria-valuenow', '10', SOON);

  let recover;
  connecting = new Promise((resolve) => { recover = resolve; });
  await sockets[0].close();
  await donate(moderator, campaign, 200);
  await page.waitForTimeout(500);
  await expect(progress(page)).toHaveAttribute('aria-valuenow', '10');
  recover();
  await expect(progress(page)).toHaveAttribute('aria-valuenow', '30', { timeout: 10_000 });
  await donate(moderator, campaign, 100);
  await expect(progress(page)).toHaveAttribute('aria-valuenow', '40', SOON);
});

test('without a live connection a refresh is enough', async ({ openAs }) => {
  const { campaign, moderator } = await makeCampaign(openAs, 'Runner', 'Shoes for the runners', 'fundraising');
  const page = await openAs();
  await page.routeWebSocket(SOCKET, (socket) => socket.close());
  await open(page, campaign);
  await donate(moderator, campaign, 100);
  await page.waitForTimeout(500);
  await expect(progress(page)).toHaveAttribute('aria-valuenow', '0');
  await page.reload();
  await expect(progress(page)).toHaveAttribute('aria-valuenow', '10');
});

test('one connection for 20 campaign pages, and a new one for every login', async ({ openAs }) => {
  const page = await openAs('admin');
  await page.goto('about:blank'); // ends the connection of the dashboard
  const sockets = [];
  page.on('websocket', (socket) => sockets.push(socket));
  await page.goto(OLDEST_FIRST);
  await expect.poll(() => sockets.length).toBe(1);

  const watched = [];
  sockets[0].on('framesent', ({ payload }) => {
    const [, slug] = String(payload).match(/^42\["watch",(.*)\]$/) ?? [];
    if (slug) watched.push(JSON.parse(slug));
  });
  const titles = ['Books for the village', 'Clean the river bank'];
  for (let i = 0; i < 20; i++) {
    const title = titles[i % 2];
    await page.getByRole('link', { name: title }).click();
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await pageAnimationEnds(page);
    await page.goBack();
  }
  // Every page was watched once, and let go of again
  await expect.poll(() => watched.length).toBe(40);
  expect(watched.filter((slug) => slug === null)).toHaveLength(20);
  expect(sockets).toHaveLength(1);

  await page.getByRole('link', { name: titles[0] }).click();
  await chooseInAccount(page, 'Log out');
  await expect.poll(() => sockets.length).toBe(2);
  await expect.poll(() => sockets[0].isClosed()).toBe(true);
  expect(sockets[1].isClosed()).toBe(false);

  // Without loading the page again, which would close it anyway
  await page.getByRole('link', { name: 'Log in' }).first().click();
  await submitLogin(page, 'admin@example.com');
  await expect.poll(() => sockets.length).toBe(3);
  await expect.poll(() => sockets[1].isClosed()).toBe(true);
  expect(sockets[2].isClosed()).toBe(false);
});

test('a slow answer never replaces newer totals', async ({ openAs }) => {
  const { campaign, moderator } = await makeCampaign(openAs, 'Reader', 'Desks for the library', 'fundraising');
  const page = await openAs();
  const isLive = new Promise((resolve) => {
    page.on('websocket', (socket) => {
      socket.on('framereceived', ({ payload }) => {
        if (String(payload).includes('"amountRaised":200')) resolve();
      });
    });
  });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(`**/api/campaign/${campaign.slug}`, async (route) => {
    const response = await route.fetch(); // still without the donation
    await donate(moderator, campaign, 200);
    await held;
    await route.fulfill({ response });
  });
  await page.goto(`/campaigns/${campaign.slug}`);
  await isLive;
  release();
  await expect(progress(page)).toHaveAttribute('aria-valuenow', '20', SOON);
});

test('a slow answer never shows another campaign', async ({ openAs }) => {
  const page = await openAs();
  await openCampaign(page, 'Books for the village');
  await page.getByRole('link', { name: 'All campaigns' }).click();
  const other = page.getByRole('main').locator('a[href^="/campaigns/"]').first();
  const slug = (await other.getAttribute('href')).split('/').at(-1);
  expect(slug).not.toBe('books-for-the-village');

  let answer;
  const isAsked = new Promise((resolve) => {
    page.route(`**/api/campaign/${slug}`, async (route) => {
      await new Promise((release) => { answer = release; resolve(); });
      await route.continue();
    });
  });
  await other.click();
  await isAsked;
  // Straight back to the first campaign, past the list
  await page.evaluate(() => window.history.go(-2));
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Books for the village');

  const late = page.waitForResponse((res) => res.url().endsWith(slug));
  answer();
  await late;
  await page.waitForTimeout(300);
  await expect(heading).toHaveText('Books for the village');
});
