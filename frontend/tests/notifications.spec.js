import { expect, PASSWORD, test } from './helpers.js';

const API = 'http://localhost:8090/api';

/** Sign up someone only this test uses, with a campaign to review. */
async function openCreator(openAs, name, title) {
  const page = await openAs();
  // The page shares the cookie, so this also logs them in
  await page.request.post(`${API}/users/signup`, {
    data: {
      name,
      email: `${name.toLowerCase()}@example.com`,
      password: PASSWORD,
      passwordConfirm: PASSWORD,
    },
  });
  const created = await page.request.post(`${API}/campaign`, {
    data: {
      title,
      description: 'A description that is long enough. '.repeat(3),
      type: 'participation',
      category: 'education',
      coverImage: 'https://example.com/cover.png',
      participantGoal: 5,
      location: { type: 'Point', coordinates: [77.2, 28.6], address: 'Delhi' },
    },
  });
  expect(created.status()).toBe(201);
  await page.goto('/');
  return { page, campaign: (await created.json()).data.campaign };
}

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
  const approved = await moderator.request.patch(
    `${API}/admin/campaigns/${campaign._id}/approve`,
  );
  expect(approved.status()).toBe(200);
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
  await moderator.request.patch(`${API}/admin/campaigns/${campaign._id}/close`);
  await user.goto('/dashboard?tab=notifications');
  await expect(user.getByText(`A moderator closed "${title}".`)).toBeVisible();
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
  await expect(page.getByRole('link', { name: 'Books for the village' })).toBeVisible();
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
