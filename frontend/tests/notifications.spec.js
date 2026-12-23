import {
  API, expect, moderate, openCreator, PASSWORD, pledgeRice, test,
} from './helpers.js';

const bell = (page, unread) =>
  page.getByRole('link', {
    name: unread ? `Notifications, ${unread} unread` : 'Notifications',
    exact: true,
  });

test('a creator hears about an approval and new participants', async ({ openAs }) => {
  const title = 'Teach children to read';
  const { page, campaign } = await openCreator(openAs, 'Listener', title);
  await expect(bell(page)).toBeVisible();
  await bell(page).click();
  await expect(page.getByText('Nothing yet.')).toBeVisible();

  const [moderator, user] = await Promise.all(['moderator', 'user'].map(openAs));
  await moderate(moderator, campaign, 'approve');
  await user.goto(`/campaigns/${campaign.slug}`);
  await user.getByRole('button', { name: 'Join campaign' }).click();
  await expect(user.getByText('You have joined this campaign!')).toBeVisible();
  await moderator.request.post(`${API}/campaign/${campaign.slug}/join`);

  await page.goto('/');
  await bell(page, 3).click();
  const items = page.getByRole('list', { name: 'Notifications' }).getByRole('listitem');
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
  await page.goto('/dashboard');
  await page.getByRole('button', { name: `10 pledges to collect for ${title}` }).click();
  const dialog = page.getByRole('dialog', { name: `Manage: ${title}` });
  await dialog.getByRole('button', { name: 'Mark collected' }).first().click();
  await page.getByRole('button', { name: 'Yes, mark collected' }).click();
  await expect(dialog.getByText('Collected', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: /^9 pledges to collect/ })).toBeVisible();
});

test('a session that ended does not interrupt reading a public page', async ({ openAs }) => {
  const page = await openAs('user');
  const nextCount = () =>
    page.waitForResponse((res) => res.url().includes('/notifications/unread-count'));

  // End the session on a public page. The dashboard would ask for a new login.
  const [counted] = await Promise.all([nextCount(), page.goto('/')]);
  expect(counted.status()).toBe(200);
  await page.context().clearCookies();

  // The bell looks again after a minute
  await page.clock.install();
  await page.clock.fastForward('02:00');
  const [refused] = await Promise.all([
    nextCount(),
    page.getByRole('link', { name: 'Discover', exact: true }).click(),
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
