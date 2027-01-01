import { API, expect, openNewcomer, settle, test } from './helpers.js';

// The list of users. Most of its users come from this file, so that there are as
// many as a test needs. The last tests use the real server.

const LONG = 'Donaudampfschifffahrtsgesellschaft'.repeat(3).slice(0, 100);
const toast = (page) => page.locator('[data-sonner-toast]');
const row = (page, name) => page.getByRole('row').filter({ hasText: name });
const people = (page) => page.locator('tbody tr');
const actionsOf = (page, name) => page.getByRole('button', { name: `Actions for ${name}`, exact: true });
const item = (page, name) => page.getByRole('menuitem', { name });
const dialog = (page, name) => page.getByRole('dialog', { name });
const inDialog = (box, name) => box.getByRole('button', { name, exact: true });

const toUser = (name, i, fields = {}) => ({
  _id: `u${i}`,
  name,
  email: `person${i}@example.com`,
  role: 'user',
  isDeleted: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  ...fields,
});

const EVERYBODY = [
  toUser('Asha', 1),
  toUser('Ravi', 2, { role: 'moderator' }),
  toUser('Meera', 3, {
    isDeleted: true,
    deletedAt: '2026-12-10T10:00:00.000Z',
    deletedBy: { _id: 'a1', name: 'Kiran' },
    phone: '9876543210',
  }),
];
// Only this is left of an account that was deleted
const ERASED = toUser('Deleted user', 4, {
  email: '5f0c1a52-0c1e-4a0b-9d0f-0a6f5b0c7d11@deleted.invalid',
  isDeleted: true,
  deletedAt: '2026-12-12T10:00:00.000Z',
  deletedBy: { _id: 'u4', name: 'Deleted user' },
  erasedAt: '2026-12-12T10:00:00.000Z',
});
const NO_ACTIVITY = { campaigns: 0, donations: 0, pledges: 0, participations: 0 };

const readState = ({ isDeleted, erasedAt }) => {
  if (erasedAt) return 'deleted';
  return isDeleted ? 'deactivated' : 'active';
};

/** Answers for the list of users, that change them like the real server. */
async function serve(page, users) {
  const server = { users, sent: [], failures: {}, activity: NO_ACTIVITY, message: 'Something broke.' };
  await page.route('**/api/admin/users**', async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fallback();
    const address = pathname.replace('/api/admin/users', '');
    const answer = (data, more) => route.fulfill({ json: { status: 'success', ...more, data } });
    const failure = server.failures[address];
    if (failure) {
      delete server.failures[address];
      return route.fulfill({ status: failure, json: { status: 'fail', message: server.message } });
    }
    const [, id, act] = address.split('/');
    const user = server.users.find(({ _id }) => _id === id);
    if (!id) {
      const [search, role, state] = ['search', 'role', 'state'].map((name) => searchParams.get(name));
      const found = server.users.filter((one) =>
        (!search || `${one.name} ${one.email}`.toLowerCase().includes(search.toLowerCase()))
        && (!role || one.role === role)
        && (!state || state === readState(one)));
      const limit = Number(searchParams.get('limit'));
      const start = (Number(searchParams.get('page')) - 1) * limit;
      return answer({ users: found.slice(start, start + limit) }, {
        total: found.length, totalPages: Math.ceil(found.length / limit),
      });
    }
    if (request.method() === 'GET') return answer({ user, activity: server.activity });
    server.sent.push([request.method(), address, request.postDataJSON()].filter(Boolean));
    if (request.method() === 'DELETE') {
      Object.assign(user, { ...ERASED, _id: user._id, createdAt: user.createdAt });
      return route.fulfill({ status: 204 });
    }
    if (act === 'role') user.role = request.postDataJSON().role;
    if (act === 'deactivate') user.isDeleted = true;
    if (act === 'recover') user.isDeleted = false;
    return answer({ user });
  });
  return server;
}

async function openUsers(openAs, {
  users = EVERYBODY.map((one) => ({ ...one })), address = '/admin/users', width = 1280, media = {},
} = {}) {
  const page = await openAs('admin');
  await page.emulateMedia(media); // the theme is chosen when the page loads
  await page.setViewportSize({ width, height: 800 });
  const { data } = await (await page.request.get(`${API}/users/me`)).json();
  const me = { ...toUser('admin', 0, { role: 'admin' }), _id: data.user._id, email: data.user.email };
  const server = await serve(page, [me, ...users]);
  await page.goto(address);
  return { page, server };
}

for (const colorScheme of ['light', 'dark']) {
  test(`the users fit on every screen, ${colorScheme}`, async ({ openAs }) => {
    const { page } = await openUsers(openAs, {
      users: [
        toUser(LONG, 1, {
          email: `${LONG}@example.com`.slice(-90), role: 'moderator', isDeleted: true,
          deletedAt: '2026-12-10T10:00:00.000Z', deletedBy: { _id: 'a1', name: LONG },
        }),
        ...EVERYBODY.slice(1),
      ],
      address: '/admin/users?state=&role=',
      media: { colorScheme, reducedMotion: 'reduce' },
    });
    await expect(page.locator('html')).toHaveClass(colorScheme === 'dark' ? /dark/ : /^((?!dark).)*$/);
    await expect(people(page)).toHaveCount(4);
    const browser = await page.context().newCDPSession(page);
    const measure = (smallest) => page.evaluate((least) => ({
      tooWide: [...document.querySelectorAll('main *, [role=dialog] *, [role=menu] *')]
        .filter((one) => !one.closest('.sr-only, thead, [aria-hidden=true]')
          && (one.getBoundingClientRect().right > window.innerWidth + 0.5 || one.getBoundingClientRect().left < -0.5))
        .map((one) => one.outerHTML.slice(0, 140)),
      small: [...document.querySelectorAll('main button, main a, [role=dialog] button, [role=menuitem]')]
        .filter((one) => one.getClientRects().length > 0 && one.getBoundingClientRect().height < least - 0.5)
        .map((one) => one.outerHTML.slice(0, 140)),
    }), smallest);
    const good = { tooWide: [], small: [] };

    for (const [width, size] of [
      [1440, 100], [960, 100], [768, 100], [1280, 200], [767, 100], [360, 200], [360, 100], [320, 100],
    ]) {
      const where = `${width}px and ${size}%`;
      await page.setViewportSize({ width, height: 800 });
      await browser.send('Page.setFontSizes', { fontSizes: { standard: (16 * size) / 100, fixed: 13 } });
      await settle(page);
      // 36px in the rows of a table is enough for a mouse
      const isTable = width >= (768 * size) / 100;
      expect(await measure(isTable ? 36 : 44), where).toEqual(good);

      // A table with columns, or one block for each user
      const first = people(page).nth(2);
      const tops = await first.getByRole('cell').evaluateAll((cells) =>
        new Set(cells.map((cell) => Math.round(cell.getBoundingClientRect().top))).size);
      expect(tops === 1, where).toBe(isTable);
      // It is a table for a screen reader at every size
      await expect(page.getByRole('table', { name: 'Users' }), where).toHaveCount(1);
      await expect(page.getByRole('columnheader'), where)
        .toHaveText(['User', 'Role', 'Account', 'Joined', 'Actions']);

      await actionsOf(page, LONG).click();
      await expect(item(page, 'Details')).toBeVisible();
      expect(await measure(isTable ? 36 : 44), `menu, ${where}`).toEqual(good);
      await item(page, 'Details').click();
      const details = dialog(page, LONG);
      await expect(details.getByText('Campaigns started')).toBeVisible();
      expect(await measure(36), `details, ${where}`).toEqual(good);
      const footer = inDialog(details, 'Recover');
      await expect(footer, where).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Escape');
      await expect(details).toHaveCount(0);
      await expect(actionsOf(page, LONG), where).toBeFocused();
    }
  });
}

test('one menu for each user, with the reason when something is not allowed', async ({ openAs }) => {
  const { page } = await openUsers(openAs, {
    users: [...EVERYBODY, toUser('Kiran', 4, { role: 'admin' })],
  });
  // Not for your own account. Only a screen reader is told why there is none
  const own = row(page, 'admin@');
  await expect(own.getByText('You', { exact: true })).toBeVisible();
  await expect(own.getByRole('button')).toHaveCount(0);
  await expect(own.getByRole('cell').last()).toHaveText('No actions for your own account');
  await expect(own.getByRole('cell').last().locator('span')).toHaveClass('sr-only');
  await expect(page.getByText('Your account', { exact: true })).toHaveCount(0);
  const buttons = page.getByRole('main').locator('tbody').getByRole('button');
  await expect(buttons).toHaveText(['', '', '', '']);
  for (const [i, name] of ['Asha', 'Ravi', 'Meera', 'Kiran'].entries()) {
    await expect(buttons.nth(i)).toHaveAccessibleName(`Actions for ${name}`);
    expect(await buttons.nth(i).boundingBox()).toMatchObject({ width: 44, height: 44 });
  }

  await actionsOf(page, 'Asha').click();
  await expect(page.getByRole('menuitem')).toHaveText(['Details', 'Change role', 'Deactivate']);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(actionsOf(page, 'Asha')).toBeFocused();

  // By keyboard. Whether an account can be erased depends on what they have
  // done, so that is in the details
  await actionsOf(page, 'Meera').focus();
  await page.keyboard.press('Enter');
  await expect(item(page, 'Details')).toBeFocused();
  await expect(page.getByRole('menuitem')).toHaveText(['Details', 'Recover']);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  // The reason is in the menu, where a keyboard gets to it, and it does nothing
  await actionsOf(page, 'Kiran').focus();
  await page.keyboard.press('Enter');
  await expect(item(page, 'Details')).toBeFocused();
  await page.keyboard.press('End');
  const blocked = item(page, 'Deactivate');
  await expect(blocked).toBeFocused();
  await expect(blocked).toHaveText('DeactivateAdmins can’t be deactivated. Change their role first.');
  await expect(blocked).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await expect(blocked).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('only what is unusual about a user stands out', async ({ openAs }) => {
  const { page } = await openUsers(openAs, {
    users: [...EVERYBODY, toUser('Kiran', 4, { role: 'admin' })],
  });
  const cell = (name, i) => row(page, name).getByRole('cell').nth(i);
  const MUTED = 'rgb(100, 87, 96)';
  for (const [name, role, weight] of [['Asha', 'User', '400'], ['Ravi', 'Moderator', '600'], ['Kiran', 'Admin', '600']]) {
    await expect(cell(name, 1)).toHaveText(role);
    await expect(cell(name, 1)).toHaveCSS('font-weight', weight);
    await expect(cell(name, 2)).toHaveText('Active');
    await expect(cell(name, 2).locator('[data-slot="status-tag"]')).toHaveCount(0);
    await expect(cell(name, 2).getByText('Active')).toHaveCSS('color', MUTED);
  }
  await expect(cell('Asha', 1)).toHaveCSS('color', MUTED);
  await expect(cell('Ravi', 1)).not.toHaveCSS('color', MUTED);
  await expect(cell('Meera', 2).locator('[data-slot="status-tag"]')).toHaveText('Deactivated');

  // Between the starts of two columns there is never much more than elsewhere,
  // and they stay there with other users
  const starts = () => page.getByRole('columnheader').evaluateAll((all) =>
    all.slice(0, 4).map((one) => Math.round(one.getBoundingClientRect().left)));
  for (const width of [1440, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await settle(page);
    const before = await starts();
    const widths = before.slice(1).map((x, i) => x - before[i]);
    expect(Math.max(...widths) / Math.min(...widths), `${width}px`).toBeLessThan(1.8);
    await page.goto('/admin/users?role=moderator');
    await expect(people(page)).toHaveCount(1);
    expect(await starts(), `${width}px`).toEqual(before);
    await page.goto('/admin/users');
    await expect(people(page)).toHaveCount(5);
  }
});

test('the menu looks like the account menu, and leaves the page as it is', async ({ openAs }) => {
  const { page } = await openUsers(openAs);
  const look = (one) => one.evaluate((element) => {
    const { backgroundColor, borderTopColor, borderTopWidth, boxShadow } = getComputedStyle(element);
    return { backgroundColor, borderTopColor, borderTopWidth, boxShadow };
  });
  const fill = (one) => one.evaluate((element) => getComputedStyle(element).backgroundColor);

  for (const [colorScheme, background] of [['light', 'rgb(255, 255, 255)'], ['dark', 'rgb(50, 42, 46)']]) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.reload(); // the theme is chosen when the page loads
    await page.getByRole('button', { name: /^Account of/ }).click();
    const account = dialog(page, 'Account');
    await account.getByRole('link', { name: 'Dashboard' }).hover();
    await settle(page);
    const expected = await look(account);
    expect(expected.backgroundColor).toBe(background);
    const hovered = await fill(account.getByRole('link', { name: 'Dashboard' }));
    await page.keyboard.press('Escape');
    await expect(account).toHaveCount(0);

    await actionsOf(page, 'Asha').click();
    await item(page, 'Change role').hover();
    await settle(page);
    expect(await look(page.getByRole('menu')), colorScheme).toEqual(expected);
    expect(await fill(item(page, 'Change role')), colorScheme).toBe(hovered);
    await expect(item(page, 'Change role')).toHaveCSS('outline-style', 'none');
    // Nothing lies over the page
    await expect(page.locator('[data-slot="popover-shade"]')).toHaveCount(0);
    const isDarker = await page.evaluate(() =>
      [...document.querySelectorAll('body *')].some((one) => {
        const { width, height } = one.getBoundingClientRect();
        const { backgroundColor, position } = getComputedStyle(one);
        return position === 'fixed' && width >= innerWidth && height >= innerHeight
          && backgroundColor !== 'rgba(0, 0, 0, 0)';
      }));
    expect(isDarker, colorScheme).toBe(false);

    // With the arrow keys, an outline too: the fill alone is hard to see
    await page.keyboard.press('ArrowDown');
    await expect(item(page, 'Deactivate')).toBeFocused();
    await expect(item(page, 'Deactivate')).toHaveCSS('outline-style', 'solid');
    await expect(item(page, 'Deactivate')).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(actionsOf(page, 'Asha')).toBeFocused();
    await expect(actionsOf(page, 'Asha')).toHaveCSS('outline-style', 'solid');
  }
});

test('details, and erasing an account with history', async ({ openAs }) => {
  const { page, server } = await openUsers(openAs);
  server.activity = { campaigns: 1200, donations: 3, pledges: 0, participations: 1 };
  server.failures['/u3'] = 500;
  await actionsOf(page, 'Meera').click();
  await item(page, 'Details').click();
  const box = dialog(page, 'Meera');
  // The name is there at once, and nothing can be done before the rest is
  const missing = box.getByRole('alert');
  await expect(missing).toContainText("The details couldn't be loaded");
  await expect(inDialog(box, 'Recover')).toHaveCount(0);
  await missing.getByRole('button', { name: 'Try again' }).click();

  await expect(box.getByRole('definition')).toHaveText([
    'person3@example.com', '9876543210', '1 Dec 2026, 3:30 pm', '10 Dec 2026, 3:30 pm by Kiran',
    '1,200', '3', '0', '1',
  ]);
  await inDialog(box, 'Delete permanently').click();
  const erasing = dialog(page, 'Delete this account permanently?');
  await expect(erasing).toContainText('Meera (person3@example.com)');
  await expect(erasing).toContainText('What they gave and started stays, under the name “Deleted user”.');
  await expect(erasing).toContainText('This cannot be undone.');
  await inDialog(erasing, 'Cancel').click();

  await actionsOf(page, 'Meera').click();
  await item(page, 'Recover').click();
  const question = dialog(page, 'Recover this account?');
  await expect(question).toContainText('Meera (person3@example.com)');
  await inDialog(question, 'Recover').click();
  await expect(toast(page)).toBeVisible();
  await expect(row(page, 'Meera')).toContainText('Active');
  expect(server.sent).toEqual([['PATCH', '/u3/recover']]);
});

test('a former admin cannot be erased, and nothing is left to do for an erased one', async ({ openAs }) => {
  const former = toUser('Kiran', 5, { role: 'admin', isDeleted: true, deletedAt: '2026-12-10T10:00:00.000Z' });
  const { page } = await openUsers(openAs, { users: [former, { ...ERASED }] });
  await actionsOf(page, 'Kiran').click();
  await item(page, 'Details').click();
  await expect(inDialog(dialog(page, 'Kiran'), 'Delete permanently')).toBeDisabled();
  await expect(dialog(page, 'Kiran')).toContainText('Admins can’t be deleted permanently.');
  await page.keyboard.press('Escape');

  // Its address is made up, so it isn't shown
  const erased = row(page, 'Deleted user');
  await expect(erased).toContainText('Deleted on 12 Dec 2026');
  await expect(page.getByText('deleted.invalid')).toHaveCount(0);
  await actionsOf(page, 'Deleted user').click();
  await expect(page.getByRole('menuitem')).toHaveText(['Details']);
  await item(page, 'Details').click();
  const box = dialog(page, 'Deleted user');
  await expect(box.getByRole('definition')).toHaveText([
    '1 Dec 2026, 3:30 pm', '12 Dec 2026, 3:30 pm', '0', '0', '0', '0',
  ]);
  await expect(box.getByRole('button')).toHaveText(['Close']);

  // Those that can be recovered, and those that can't
  await page.goto('/admin/users?state=deactivated');
  await expect(people(page)).toHaveCount(1);
  await expect(row(page, 'Kiran')).toBeVisible();
  await page.goto('/admin/users?state=deleted');
  await expect(people(page)).toHaveCount(1);
  await expect(row(page, 'Deleted user')).toBeVisible();
});

test('a role changes only after it was chosen', async ({ openAs }) => {
  const { page, server } = await openUsers(openAs);
  await actionsOf(page, 'Ravi').click();
  await item(page, 'Change role').click();
  const box = dialog(page, /role/i);
  await expect(box.getByRole('radio', { name: /^Moderator/ })).toBeDisabled();
  await expect(inDialog(box, 'Change role')).toBeDisabled();
  await box.getByRole('radio', { name: /^Admin/ }).check();

  // An error stays in the question, with the answer
  server.failures['/u2/role'] = 500;
  await inDialog(box, 'Change role').click();
  await expect(box.getByRole('alert')).toHaveText('Something broke.');
  await expect(box.getByRole('radio', { name: /^Admin/ })).toBeChecked();
  await inDialog(box, 'Change role').click();
  await expect(box).toHaveCount(0);
  await expect(row(page, 'Ravi').getByRole('cell').nth(1)).toHaveText('Admin');
  expect(server.sent).toEqual([['PATCH', '/u2/role', { role: 'admin' }]]);

  // The next question starts empty
  await actionsOf(page, 'Asha').click();
  await item(page, 'Change role').click();
  await expect(box.getByRole('radio', { checked: true })).toHaveCount(0);
});

test('somebody who no longer matches the filters leaves the list', async ({ openAs }) => {
  const { page } = await openUsers(openAs, {
    users: [toUser('Asha', 1, { role: 'moderator' }), toUser('Ravi', 2, { role: 'moderator' }), toUser('Kiran', 3, { role: 'moderator' })],
    address: '/admin/users?role=moderator&state=active',
  });
  await expect(people(page)).toHaveCount(3);
  await actionsOf(page, 'Asha').click();
  await item(page, 'Deactivate').click();
  await inDialog(dialog(page, /^Deactivate/), 'Deactivate').click();
  await expect(row(page, 'Asha')).toHaveCount(0);
  // The keyboard goes on at the next one, or else at the one before
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(actionsOf(page, 'Ravi')).toBeFocused();

  // Also when the new list takes longer than the dialog
  let release;
  const mayGo = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/admin/users?**', async (route) => { await mayGo; await route.fallback(); });
  await actionsOf(page, 'Kiran').click();
  await item(page, 'Change role').click();
  await dialog(page, /role/i).getByRole('radio', { name: /^User/ }).check();
  await inDialog(dialog(page, /role/i), 'Change role').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(actionsOf(page, 'Kiran')).toBeFocused();
  release();
  await expect(people(page)).toHaveCount(1);
  await expect(actionsOf(page, 'Ravi')).toBeFocused();
});

test('when somebody else was faster, the list is loaded again', async ({ openAs }) => {
  const { page, server } = await openUsers(openAs);
  await actionsOf(page, 'Asha').click();
  await item(page, 'Deactivate').click();
  server.users[1].isDeleted = true;
  server.failures['/u1/deactivate'] = 409;
  server.message = 'This account is already deactivated.';
  await inDialog(dialog(page, /^Deactivate/), 'Deactivate').click();
  await expect(toast(page)).toContainText('This account is already deactivated.');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(row(page, 'Asha')).toContainText('Deactivated');
});

test('the filters are in the address, and old rows stay until new ones are there', async ({ openAs }) => {
  const { page } = await openUsers(openAs, { address: '/admin/users?role=king&state=nobody' });
  // What it doesn't know is ignored
  await expect(people(page)).toHaveCount(4);

  let release;
  const mayGo = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/admin/users?**role=moderator**', async (route) => { await mayGo; await route.fallback(); });
  await page.getByRole('combobox', { name: 'Filter by role' }).click();
  await page.getByRole('option', { name: 'Moderator' }).click();
  await expect(page).toHaveURL(/role=moderator/);
  const list = page.locator('main [aria-busy="true"]');
  await expect(list).toHaveCSS('opacity', '0.5');
  await expect(people(page)).toHaveCount(4);
  release();
  await expect(people(page)).toHaveCount(1);
  await expect(list).toHaveCount(0);

  await page.getByRole('searchbox', { name: 'Search users by name or email' }).fill('nobody at all');
  await expect(page.getByText('No users match these filters')).toBeVisible();
  await expect(page).toHaveURL(/search=nobody/);
  await page.reload();
  await expect(page.getByRole('searchbox')).toHaveValue('nobody at all');
  await expect(page.getByText('No users match these filters')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(people(page)).toHaveCount(4);
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(page).toHaveURL('/admin/users');
});

test('page numbers and buttons are only there for more than one page', async ({ openAs }) => {
  const { page, server } = await openUsers(openAs);
  const turn = (name) => page.getByRole('main').getByRole('button', { name, exact: true });
  const expectOnly = async (text) => {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
    await expect(page.getByText(/Page \d/)).toHaveCount(0);
    await expect(turn('Previous')).toHaveCount(0);
    await expect(turn('Next')).toHaveCount(0);
  };
  await expectOnly('4 users');
  await page.goto('/admin/users?role=moderator');
  await expectOnly('1 user');

  // 25 are on a page
  server.users = Array.from({ length: 25 }, (_, i) => toUser(`Person ${i + 1}`, i + 1));
  await page.goto('/admin/users');
  await expectOnly('25 users');
  server.users.push(toUser('Person 26', 26));
  await page.reload();
  await expect(page.getByText('Page 1 of 2 · 26 users', { exact: true })).toBeVisible();
  await expect(turn('Previous')).toBeDisabled();
  await turn('Next').click();
  await expect(page.getByText('Page 2 of 2 · 26 users', { exact: true })).toBeVisible();
  await expect(people(page)).toHaveCount(1);
  await expect(turn('Next')).toBeDisabled();
  await turn('Previous').click();
  await expect(people(page)).toHaveCount(25);
});

test('a list that fails can be loaded again', async ({ openAs }) => {
  const page = await openAs('admin');
  const server = await serve(page, EVERYBODY.map((one) => ({ ...one })));
  server.failures[''] = 500;
  await page.goto('/admin/users');
  const missing = page.getByRole('alert').filter({ hasText: "The users couldn't be loaded" });
  await expect(missing).toContainText('Something broke.');
  await missing.getByRole('button', { name: 'Try again' }).click();
  await expect(people(page)).toHaveCount(3);
});

test('an account is deactivated, recovered and erased, with the real server', async ({ openAs }) => {
  await openNewcomer(openAs, 'Tulsi Going');
  const page = await openAs('admin');
  await page.goto('/admin/users?search=Tulsi');
  const run = async (name, title) => {
    await actionsOf(page, 'Tulsi Going').click();
    await item(page, name).click();
    const box = dialog(page, title);
    await inDialog(box, name).click();
    await expect(box).toHaveCount(0);
  };
  await expect(row(page, 'Tulsi Going')).toContainText('Active');
  await run('Deactivate', /^Deactivate/);
  await expect(row(page, 'Tulsi Going')).toContainText('Deactivated');
  await run('Recover', /^Recover/);
  await expect(row(page, 'Tulsi Going')).toContainText('Active');
  await run('Deactivate', /^Deactivate/);
  await expect(row(page, 'Tulsi Going')).toContainText('Deactivated');
  await expect(actionsOf(page, 'Tulsi Going')).toBeFocused();

  await actionsOf(page, 'Tulsi Going').click();
  await item(page, 'Details').click();
  await inDialog(dialog(page, 'Tulsi Going'), 'Delete permanently').click();
  const box = dialog(page, /permanently/);
  await expect(dialog(page, 'Tulsi Going')).toHaveCount(0);
  await expect(box.getByLabel('Type DELETE to confirm')).toBeFocused();
  await expect(inDialog(box, 'Delete permanently')).toBeDisabled();
  await page.keyboard.type('DELETE');
  await page.keyboard.press('Enter');
  await expect(page.getByText('No users match these filters')).toBeVisible();
  // Nobody is left, so the keyboard stays at the place of the list
  await expect.poll(() => page.evaluate(() => document.activeElement.textContent))
    .toBe('No users match these filters');
  // The name is gone, and the empty record is still there
  await page.goto('/admin/users?state=deleted');
  await expect(row(page, 'Deleted user').first()).toContainText('Deleted on');
});
