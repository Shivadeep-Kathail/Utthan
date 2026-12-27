import {
  API, expect, moderate, openCreator, PASSWORD, pledgeRice, test,
} from './helpers.js';

const bell = (page, unread) =>
  page.getByRole('link', {
    name: unread ? `Notifications, ${unread} unread` : 'Notifications',
    exact: true,
  });

const list = (page) =>
  page.getByRole('list', { name: 'Notifications' }).getByRole('listitem');

test('a creator hears about an approval and new participants', async ({ openAs }) => {
  const title = 'Teach children to read';
  const { page, campaign } = await openCreator(openAs, 'Listener', title);
  await expect(bell(page)).toBeVisible();
  await bell(page).click();
  await expect(page.getByText('No notifications', { exact: true })).toBeVisible();

  const [moderator, user] = await Promise.all(['moderator', 'user'].map(openAs));
  await moderate(moderator, campaign, 'approve');
  await user.goto(`/campaigns/${campaign.slug}`);
  await user.getByRole('button', { name: 'Join campaign' }).click();
  await expect(user.getByText('You have joined this campaign!')).toBeVisible();
  await moderator.request.post(`${API}/campaign/${campaign.slug}/join`);

  await page.goto('/');
  await bell(page, 3).click();
  const items = list(page);
  await expect(items).toHaveCount(3);
  await expect(items.first()).toContainText(`joined "${title}"`);
  await expect(items.last()).toContainText('Campaign approved (unread)');

  // Opening one marks it as read
  await items.last().getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(bell(page, 2)).toBeVisible();

  // The button disappears, so a second click would land on the link below it
  await page.goBack();
  await expect(items.last()).not.toContainText('(unread)');
  await items.first().getByRole('button', { name: /Mark as read/ }).dblclick();
  await expect(items.first()).not.toContainText('(unread)');
  await expect(bell(page, 1)).toBeVisible();
  await expect(page).toHaveURL('/dashboard?tab=notifications');

  await page.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(bell(page)).toBeVisible();
  await page.reload();
  await expect(page.getByText('You have read everything')).toBeVisible();

  // The participant is told when a moderator closes it
  await moderate(moderator, campaign, 'close');
  await user.goto('/dashboard?tab=notifications');
  await expect(user.getByText(`A moderator closed "${title}".`).first()).toBeVisible();
});

test('a pledge notification opens that pledge', async ({ openAs }) => {
  const title = 'Flour for the bakery';
  const [{ page, campaign }, moderator, user] = [
    await openCreator(openAs, 'Baker', title, 'goods-donation'),
    await openAs('moderator'),
    await openAs('user'),
  ];
  await moderate(moderator, campaign, 'approve');
  const address = `${'House 12, behind the old post office, '.repeat(4)}Nagpur`;
  const cancelled = await pledgeRice(moderator, campaign, 5, address);
  await moderator.request.patch(`${API}/goods-donations/${cancelled._id}/cancel`);
  // Newer ones, and still open, so they come first in the list
  for (let i = 0; i < 10; i++) await pledgeRice(user, campaign, 1);

  const main = page.getByRole('main');
  const pledges = main.getByRole('article', { name: /^Pledge from/ });
  const chosen = main.locator('[aria-current="true"]');
  await page.goto('/dashboard?tab=notifications');
  await page.getByRole('link', { name: 'Goods pledged' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/campaigns/${campaign.slug}\\?pledge=`));
  await expect(chosen).toBeInViewport();
  await expect(chosen).toBeFocused();
  await expect(chosen).toContainText('1 × Rice');
  await expect(pledges).toHaveCount(10);

  // One further down is found too, with the whole address
  await page.goBack();
  await page.getByRole('link', { name: 'Pledge cancelled' }).click();
  await expect(chosen).toBeInViewport({ ratio: 1 });
  await expect(chosen).toHaveAccessibleName('Pledge from moderator');
  await expect(chosen).toContainText(address);
  await expect(chosen.getByText('Cancelled', { exact: true })).toBeVisible();
  await expect(pledges).toHaveCount(11);

  await page.goto(`/campaigns/${campaign.slug}`);
  await expect(pledges).toHaveCount(10);
  await expect(chosen).toHaveCount(0);
  await page.getByRole('button', { name: 'Show all 11 pledges' }).click();
  await expect(pledges).toHaveCount(11);

  // The dashboard says that there is something to collect
  await page.goto('/dashboard?tab=campaigns');
  await page.getByRole('button', { name: `10 pledges to collect for ${title}` }).click();
  const dialog = page.getByRole('dialog', { name: `Manage: ${title}` });
  await dialog.getByRole('button', { name: 'Mark collected' }).first().click();
  await page.getByRole('button', { name: 'Yes, mark collected' }).click();
  await expect(dialog.getByText('You marked it as collected.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: /^9 pledges to collect/ })).toBeVisible();
});

const remove = (item) => item.getByRole('button', { name: /^Delete: / });

/** A creator with an approved campaign, and `count` people who joined it. */
const openWithJoined = async (openAs, name, title, count) => {
  const [{ page, campaign }, moderator] = [
    await openCreator(openAs, name, title),
    await openAs('moderator'),
  ];
  const join = async () => {
    const url = `${API}/campaign/${campaign.slug}`;
    await moderator.request.post(`${url}/join`);
    await moderator.request.delete(`${url}/leave`);
  };
  await moderate(moderator, campaign, 'approve');
  for (let i = 0; i < count; i++) await join();
  return { page, join };
};

test('deleting notifications one by one', async ({ openAs }) => {
  const { page } = await openWithJoined(openAs, 'Collector', 'Sweep the station', 22);
  await page.goto('/dashboard?tab=notifications');
  const items = list(page);
  await expect(items).toHaveCount(20);

  // It comes back when it could not be deleted
  await page.route('**/api/notifications/*', (route) =>
    route.request().method() === 'DELETE' ? route.abort() : route.fallback());
  await remove(items.last()).click();
  await expect(page.getByText('Unable to connect.')).toBeVisible();
  await expect(items).toHaveCount(20);
  await page.unrouteAll();

  // The next one moves up, below the second click of a double click
  await remove(items.first()).dblclick();
  await expect(bell(page, 22)).toBeVisible();
  // Filled up from the next page
  await expect(page.getByText('Page 1 of 2 · 22 notifications')).toBeVisible();
  await expect(items).toHaveCount(20);

  await page.getByRole('button', { name: 'Next' }).click();
  await expect(items).toHaveCount(2);
  await expect(items.last()).toContainText('Campaign approved');
  // Also when the server needs a moment to delete them
  await page.route('**/api/notifications/*', async (route) => {
    if (route.request().method() === 'DELETE') await page.waitForTimeout(700);
    await route.fallback();
  });
  await remove(items.last()).press('Enter');
  await expect(items).toHaveCount(1);
  await expect(items).toBeFocused(); // the keyboard keeps its place
  await remove(items).press('Enter');
  // Nothing is left on that page
  await expect(items).toHaveCount(20);
  await expect(page.getByText(/^Page /)).toHaveCount(0);
});

test('clearing all notifications', async ({ openAs }) => {
  const { page, join } = await openWithJoined(openAs, 'Clearer', 'Sweep the square', 3);
  const other = await page.context().newPage();
  for (const tab of [page, other]) {
    await tab.goto('/dashboard?tab=notifications');
    await expect(list(tab)).toHaveCount(4);
  }
  const items = list(page);

  // Another tab follows, also when it was not the newest
  await remove(items.last()).click();
  await expect(items).toHaveCount(3);
  await expect(list(other)).toHaveCount(3, { timeout: 12_000 });

  const clear = page.getByRole('button', { name: 'Clear all' });
  await clear.click();
  const dialog = page.getByRole('dialog', { name: 'Clear all notifications?' });
  await expect(dialog).toContainText('Notifications: 3');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(items).toHaveCount(3);

  // One that comes in after the question stays, even when the list behind the
  // question already has it
  await clear.click();
  await join();
  await expect(page.locator('.notification')).toHaveCount(4, { timeout: 12_000 });
  await dialog.getByRole('button', { name: 'Clear all' }).click();
  await expect(dialog).toBeHidden();
  await expect(items).toHaveCount(1);
  await expect(bell(page, 1)).toBeVisible();

  await remove(items).click();
  await expect(page.getByText('No notifications', { exact: true })).toBeVisible();
  await expect(bell(page)).toBeVisible();
  await page.reload();
  await expect(page.getByText('No notifications', { exact: true })).toBeVisible();
});

test('a session that ended does not interrupt reading a public page', async ({ openAs }) => {
  const page = await openAs('user');
  const nextCount = () =>
    page.waitForResponse((res) => res.url().includes('/notifications/unread-count'));

  // End the session on a public page. The dashboard would ask for a new login.
  await page.goto('/', { waitUntil: 'commit' }); // no more answers for the page before
  expect((await nextCount()).status()).toBe(200);
  await page.context().clearCookies();

  // The bell looks again after a minute
  await page.clock.install();
  await page.clock.fastForward('02:00');
  const [refused] = await Promise.all([
    nextCount(),
    page.getByRole('link', { name: 'Campaigns', exact: true }).click(),
  ]);
  expect(refused.status()).toBe(401);
  await expect(page.getByRole('main').locator('a[href^="/campaigns/"]').first()).toBeVisible();
  await expect(page).toHaveURL('/campaigns');

  // The notifications themselves do need a login
  await page.getByRole('link', { name: /^Notifications/ }).click();
  await expect(page).toHaveURL(/login/);
  await logInHere(page);
  await expect(page).toHaveURL('/dashboard?tab=notifications');
});

/** Fill in the login page that is already open. */
async function logInHere(page) {
  await page.getByLabel('Email').fill('user@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('main').getByRole('button', { name: /log in/i }).click();
}
