import { API, expect, openNewcomer, PASSWORD, test, widenLetters } from './helpers.js';

// Next to the menu it is a tab panel, below the picker a part of the page
const section = (page, name) =>
  page.getByRole('tabpanel', { name }).or(page.getByRole('region', { name }));

/** Make requests to an address wait. Returns a function that lets them go. */
const hold = async (page, url) => {
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  await page.route(url, async (route) => {
    await released;
    await route.fallback();
  });
  return release;
};

const SECTIONS = [
  ['details', 'Your details', 'Your name is shown on your campaigns'],
  ['password', 'Password', 'Changing it logs you out'],
  ['delete', 'Delete account', 'You will be logged out'],
];
const WIDTHS = [320, 360, 768, 959, 960, 1199, 1200, 1440];
const item = (page, name) => page.getByRole('tab', { name });
const divider = (page) => page.locator('[data-slot=divider]');
const picker = (page) => page.getByRole('combobox', { name: 'Section' });

test('a menu beside one section from 960px, and a picker above it below that', async ({ openAs }) => {
  test.slow();
  const page = await openNewcomer(openAs, 'Settled');
  const main = page.getByRole('main');

  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const [value, name, text] of SECTIONS) {
      await page.goto(`/profile?section=${value}`);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        // Until the page is drawn at that width
        await expect.poll(() => page.evaluate(() => new Promise((done) => {
          requestAnimationFrame(() => requestAnimationFrame(() => done(window.innerWidth)));
        }))).toBe(width);
        const at = `${name} at ${width}px, ${colorScheme}`;
        const hasMenu = width >= 960;
        await expect(picker(page), at).toHaveCount(hasMenu ? 0 : 1);
        await expect(page.getByRole('tab'), at).toHaveCount(hasMenu ? 3 : 0);
        await expect(divider(page), at).toHaveCount(hasMenu ? 1 : 0);
        await expect(main.getByRole('heading'), at).toHaveText(['Profile', name]);
        await expect(main.getByText(text), at).toBeVisible();
        expect(await page.evaluate(() =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth), at).toBe(0);

        const heading = await main.getByRole('heading', { level: 2 }).boundingBox();
        const panel = await section(page, name).boundingBox();
        expect(panel.width, at).toBeLessThanOrEqual(560);
        if (!hasMenu) {
          await expect(picker(page), at).toContainText(name);
          expect(heading.width, at).toBe(1); // only read out
          continue;
        }

        expect(heading.width, at).toBeGreaterThan(60);
        const menu = await page.getByRole('tablist').boundingBox();
        expect(menu.width, at).toBe(256);
        const title = await main.getByRole('heading', { level: 1 }).boundingBox();
        expect(menu.y - (title.y + title.height), at).toBe(48);

        // The line between the two, as long in every section
        const gap = width >= 1200 ? 56 : 48;
        expect(await divider(page).boundingBox(), at).toEqual({
          x: menu.x + 256 + gap, y: menu.y, width: 1, height: 480,
        });
        expect(panel.x, at).toBe(menu.x + 256 + gap + 1 + gap);
        expect(panel.y, at).toBe(menu.y);
        const [details, password, remove] = await Promise.all(
          SECTIONS.map(([, label]) => item(page, label).boundingBox()),
        );
        expect([details, password, remove].map(({ height }) => height), at).toEqual([52, 52, 52]);
        expect(details.y, at).toBe(menu.y);
        expect(password.y - (details.y + 52), at).toBe(4);
        expect(remove.y - (password.y + 52), at).toBe(24);
        // The heading is on the line of the first item
        const middle = ({ y, height }) => y + height / 2;
        expect(Math.abs(middle(heading) - middle(details)), at).toBeLessThanOrEqual(1);

        // Only these colours, so nothing is berry or red, and nothing has a line
        const looks = await page.getByRole('tablist').evaluate((list) => {
          const probe = list.appendChild(document.createElement('i'));
          probe.style.transition = 'none';
          const read = (token) => {
            probe.style.color = `var(${token})`;
            return getComputedStyle(probe).color;
          };
          const colours = {
            text: read('--foreground'), muted: read('--muted-foreground'), fill: read('--accent'),
            line: read('--border'),
          };
          probe.remove();
          const line = (element) => {
            const { borderTopWidth, boxShadow } = getComputedStyle(element);
            return `${borderTopWidth} ${boxShadow}`;
          };
          return {
            colours,
            list: [line(list), getComputedStyle(list).backgroundColor],
            divider: getComputedStyle(document.querySelector('[data-slot=divider]')).backgroundColor,
            items: [...list.querySelectorAll('[role=tab]')].map((tab) => {
              const style = getComputedStyle(tab);
              return {
                name: tab.textContent,
                look: [style.color, style.backgroundColor, style.fontWeight],
                icon: getComputedStyle(tab.querySelector('svg')).color,
                sizes: [style.fontSize, getComputedStyle(tab.querySelector('svg')).width],
                line: line(tab),
                radius: style.borderTopLeftRadius,
              };
            }),
          };
        });
        const { text: strong, muted, fill } = looks.colours;
        const NOTHING = 'rgba(0, 0, 0, 0)';
        expect(looks.list, at).toEqual(['0px none', NOTHING]);
        expect(looks.divider, at).toBe(looks.colours.line);
        for (const one of looks.items) {
          const isOpen = one.name === name;
          expect(one, at).toEqual({
            name: one.name,
            look: isOpen ? [strong, fill, '600'] : [muted, NOTHING, one.look[2]],
            icon: isOpen ? strong : muted,
            sizes: ['18px', '20px'],
            line: '0px none',
            radius: '10px',
          });
          if (!isOpen) expect(Number(one.look[2]), at).toBeLessThan(600);
        }
      }
    }
  }
});

test('the divider grows with the errors of a section, and the page scrolls only then', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Lengthy');
  const height = async () => (await divider(page).boundingBox()).height;
  const alerts = page.getByRole('main').getByRole('alert');
  const contentHeight = () => page.getByRole('tabpanel').evaluate(
    (panel) => panel.firstElementChild.getBoundingClientRect().height,
  );
  /** How far the page scrolls, once the note of a demo above the header is gone. */
  const scroll = async () => {
    const note = await page.getByRole('region', { name: 'About this website' }).boundingBox();
    return Math.max(0, await page.evaluate(() => {
      window.scrollTo(0, 5000);
      return window.scrollY;
    }) - note.height);
  };

  // A usual laptop shows each section whole, and a smaller window scrolls. Also
  // where letters are wider: no text needs one more line then
  for (const [value, name] of SECTIONS) {
    await page.goto(`/profile?section=${value}`);
    await expect(section(page, name)).toBeVisible();
    for (const letters of ['usual', 'wider']) {
      if (letters === 'wider') await widenLetters(page);
      for (const [width, windowHeight, isWhole] of [[960, 820, true], [1440, 820, true], [1440, 700, false]]) {
        await page.setViewportSize({ width, height: windowHeight });
        const at = `${name} in ${width} x ${windowHeight}px, ${letters} letters`;
        expect(await height(), at).toBe(480);
        expect(await scroll() === 0, at).toBe(isWhole);
      }
    }
  }

  for (const width of [960, 1200, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    await page.goto('/profile?section=password');
    await page.getByLabel('New password', { exact: true }).fill('short');
    await page.getByLabel('Confirm new password').fill('different');
    await page.keyboard.press('Enter');
    await expect(alerts).toHaveCount(3);
    expect(await contentHeight()).toBeGreaterThan(480);
    expect(await height(), `password at ${width}px`).toBeCloseTo(await contentHeight(), 1);
    expect(await scroll(), `password at ${width}px`).toBeGreaterThan(0);

    await page.goto('/profile');
    const name = page.getByLabel('Full name');
    await name.fill('');
    await page.getByLabel('Phone number').fill('12');
    await page.keyboard.press('Enter');
    await expect(alerts).toHaveCount(2);
    expect(await contentHeight()).toBeGreaterThan(480);
    expect(await height(), `details at ${width}px`).toBeCloseTo(await contentHeight(), 1);

    // The server can say more than fits
    await page.route('**/users/updateMe', (route) =>
      route.fulfill({ status: 400, json: { status: 'fail', message: 'Too long. '.repeat(50) } }));
    await name.fill('Lengthier');
    await page.getByLabel('Phone number').fill('');
    await page.keyboard.press('Enter');
    await expect(alerts).toHaveText(/Too long/);
    expect(await height(), `a long answer at ${width}px`).toBeCloseTo(await contentHeight(), 1);
    const { y } = await page.getByRole('tablist').boundingBox();
    expect((await item(page, 'Your details').boundingBox()).y).toBe(y);
    expect((await divider(page).boundingBox()).y).toBe(y);
    await page.unrouteAll();
  }
});

test('the open section is in the address, and is chosen with the keyboard', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Tidy');
  for (const address of ['/profile', '/profile?section=unknown', '/profile?section=']) {
    await page.goto(address);
    await expect(item(page, 'Your details')).toHaveAttribute('aria-selected', 'true');
    await expect(section(page, 'Your details')).toBeVisible();
  }

  // Up and down go through the menu, and Enter opens
  await expect(page.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
  await item(page, 'Your details').focus();
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'Password')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/profile?section=password');
  await expect(section(page, 'Password')).toBeVisible();
  await expect(item(page, 'Password')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(page).toHaveURL('/profile?section=delete');
  await page.reload();
  await expect(section(page, 'Delete account')).toBeVisible();
  await item(page, 'Delete account').focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(section(page, 'Password')).toBeVisible();
  await page.keyboard.press('Tab'); // the section itself
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Current password')).toBeFocused();

  // The same with the picker
  await page.setViewportSize({ width: 360, height: 800 });
  await picker(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('option')).toHaveText(['Your details', 'Password', 'Delete account']);
  // The keys start from the open section, once the list has marked it
  await expect(page.getByRole('option', { name: 'Password' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/profile?section=delete');
  await expect(page.getByRole('region', { name: 'Delete account' })).toBeVisible();
  await expect(picker(page)).toBeFocused();
});

test('unsaved details stay when another section is opened, and passwords do not', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Halfway');
  await page.goto('/profile');
  const name = page.getByLabel('Full name');
  const phone = page.getByLabel('Phone number');
  await expect(phone).toHaveAccessibleDescription(
    "Optional. 10 digits. Only Utthan's admins can see it.",
  );
  const details = item(page, 'Your details');
  await expect(details).toHaveAccessibleName('Your details');

  await name.fill('Halfway There');
  await phone.fill('123');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(phone).toHaveAccessibleDescription('Enter a 10-digit phone number');
  await item(page, 'Password').click();
  await expect(details).toHaveAccessibleName('Your details not saved');
  await expect(details.locator('.rounded-full')).toBeVisible();

  const passwords = [
    page.getByLabel('Current password'),
    page.getByLabel('New password', { exact: true }),
    page.getByLabel('Confirm new password'),
  ];
  for (const field of passwords) await field.fill('Secret123');
  await item(page, 'Delete account').click();
  await item(page, 'Password').click();
  for (const field of passwords) await expect(field).toHaveValue('');

  // The picker says it as well
  await page.setViewportSize({ width: 360, height: 800 });
  await picker(page).press('Enter');
  await expect(page.getByRole('option', { name: 'Your details not saved' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Password' })).toBeFocused(); // or the key comes too early
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(name).toHaveValue('Halfway There');
  await expect(phone).toHaveValue('123');
  await expect(phone).toHaveAccessibleDescription('Enter a 10-digit phone number');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(name).toHaveValue('Halfway There');

  // Nothing is unsaved after saving, or when it is typed back
  await phone.fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Account of Halfway' })).toBeVisible();
  await expect(details).toHaveAccessibleName('Your details');
  await name.fill('Somebody else');
  await expect(details).toHaveAccessibleName('Your details not saved');
  await name.fill('Halfway There');
  await expect(details).toHaveAccessibleName('Your details');
});

test('a new password is checked while it is typed', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Exact');
  await page.goto('/profile?section=password');
  const password = page.getByLabel('New password', { exact: true });
  const confirm = page.getByLabel('Confirm new password');
  const check = page.locator('#pwd-new-note svg');
  const different = section(page, 'Password').getByRole('alert');

  await password.pressSequentially('1234567');
  await expect(password).toHaveAccessibleDescription('At least 8 characters');
  await expect(check).toHaveCount(0);
  await password.press('8');
  await expect(check).toBeVisible();
  await expect(password).toHaveAccessibleDescription(/^At least 8 characters ?, done$/);
  await password.press('Backspace');
  await expect(check).toHaveCount(0);
  await password.press('8');

  // Not while typing, only after leaving the field
  await confirm.pressSequentially('1234');
  await expect(different).toHaveCount(0);
  await confirm.press('Tab');
  await expect(different).toHaveText('Passwords do not match');
  await expect(different.locator('svg')).toBeVisible();
  await expect(confirm).toHaveAttribute('aria-invalid', 'true');
  await expect(confirm).toHaveAccessibleDescription('Passwords do not match');

  // It goes with the last character, in either field
  await confirm.fill('1234567');
  await expect(different).toHaveCount(1);
  await confirm.press('8');
  await expect(different).toHaveCount(0);
  await expect(confirm).toHaveAttribute('aria-invalid', 'false');
  await confirm.press('9');
  await confirm.press('Tab');
  await expect(different).toHaveCount(1);
  await password.fill('123456789');
  await expect(different).toHaveCount(0);

  // An empty field isn't called different
  await confirm.fill('');
  await confirm.press('Tab');
  await expect(different).toHaveCount(0);

  // Enter sends the form without leaving the field
  await confirm.fill('something else');
  await confirm.press('Enter');
  await expect(different).toHaveText(['Current password is required', 'Passwords do not match']);
  await expect(page.getByLabel('Current password')).toBeFocused();
});

test('one click on the button is enough, also from a field that is wrong', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Clicker');
  const button = page.getByRole('button', { name: /^Update password/ });
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/profile?section=password');
    await page.getByLabel('New password', { exact: true }).fill('short');
    await page.getByLabel('Confirm new password').fill('different');
    await button.scrollIntoViewIfNeeded();
    const { x, y, width: size, height } = await button.boundingBox();
    // As slow as a hand. "Passwords do not match" would move the button away
    await page.mouse.move(x + size / 2, y + height / 2);
    await page.mouse.down();
    await page.waitForTimeout(100);
    await page.mouse.up();
    await expect(page.getByRole('main').getByRole('alert')).toHaveText([
      'Current password is required',
      'Password must be at least 8 characters',
      'Passwords do not match',
    ]);
    await expect(page.getByLabel('Current password')).toBeFocused();
  }
});

test('what is typed while the details are saved stays', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Hasty');
  await page.goto('/profile');
  const name = page.getByLabel('Full name');
  const phone = page.getByLabel('Phone number');
  const save = page.getByRole('button', { name: /^Save changes/ });
  const readMe = async () => (await (await page.request.get(`${API}/users/me`)).json()).data.user;

  const release = await hold(page, '**/users/updateMe');
  await name.fill('  Hasty Rao ');
  await save.click();
  await expect(save).toHaveAttribute('data-state', 'sending');
  await phone.fill('9876543210');
  release();
  await expect(save).toHaveAttribute('data-state', 'done');
  await expect(name).toHaveValue('Hasty Rao');
  await expect(phone).toHaveValue('9876543210');
  await expect(item(page, 'Your details')).toHaveAccessibleName('Your details not saved');
  expect((await readMe()).phone).toBeUndefined();

  // And can be saved like anything else
  await expect(save).toHaveAttribute('data-state', 'idle');
  await save.click();
  await expect(item(page, 'Your details')).toHaveAccessibleName('Your details');
  expect(await readMe()).toMatchObject({ name: 'Hasty Rao', phone: 9876543210 });
});

test('a password that changes while another section is open is said as well', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Quick');
  await page.goto('/profile?section=password');
  const change = async (current) => {
    const release = await hold(page, '**/users/updatePassword');
    await page.getByLabel('Current password').fill(current);
    await page.getByLabel('New password', { exact: true }).fill('NewPassword456');
    await page.getByLabel('Confirm new password').fill('NewPassword456');
    await page.getByRole('button', { name: /^Update password/ }).click();
    await item(page, 'Your details').click();
    await expect(section(page, 'Your details')).toBeVisible();
    release();
  };
  const toasts = page.locator('[data-sonner-toast]');
  await change('NotThisOne123');
  await expect(toasts.filter({ hasText: "Your password wasn't changed." })).toBeVisible();
  await item(page, 'Password').click();
  await change(PASSWORD);
  await expect(toasts.filter({ hasText: 'Password changed successfully' })).toBeVisible();
});

test('saving says so in its button, and what went wrong next to it', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Before');
  await page.goto('/profile');
  const save = page.getByRole('button', { name: /^Save changes/ });
  await expect(save).toBeDisabled();

  // The field says what is wrong with it
  const name = page.getByLabel('Full name');
  await name.fill('   ');
  await save.click();
  await expect(name).toHaveAccessibleDescription('Name is required');
  await expect(name).toBeFocused();

  await name.fill('  After  ');
  await page.route('**/users/updateMe', (route) => route.abort());
  await save.click();
  await expect(section(page, 'Your details').getByRole('alert')).toContainText('Unable to connect.');
  await expect(save).toHaveAttribute('data-state', 'idle');
  await expect(save).toBeFocused();
  await expect(name).toHaveValue('  After  ');
  await page.unrouteAll();

  const release = await hold(page, '**/users/updateMe');
  await save.click();
  await expect(save).toHaveAttribute('data-state', 'sending');
  await expect(save.getByText('Saving…')).toBeVisible();
  release();
  await expect(save).toHaveAttribute('data-state', 'done');
  await expect(section(page, 'Your details').getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Account of After' })).toBeVisible();
  await expect(save).toHaveAttribute('data-state', 'idle');
  await expect(save).toBeDisabled();
  await expect(save).toBeFocused();
});

test('a wrong current password is said at its field', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Forgetful');
  await page.goto('/profile?section=password');
  const current = page.getByLabel('Current password');
  const fill = async (password) => {
    await current.fill(password);
    await page.getByLabel('New password', { exact: true }).fill('NewPassword456');
    await page.getByLabel('Confirm new password').fill('NewPassword456');
    await page.getByRole('button', { name: /^Update password/ }).click();
  };
  await expect(page.getByLabel('New password', { exact: true }))
    .toHaveAccessibleDescription('At least 8 characters');
  await fill('NotThisOne123');
  await expect(current).toHaveAccessibleDescription('Current password is incorrect');
  await expect(current).toBeFocused();
  await expect(page.getByText('Password changed successfully')).toHaveCount(0);

  await fill(PASSWORD);
  await expect(section(page, 'Password').getByRole('status')).toContainText('Password changed successfully');
  await expect(current).toHaveValue('');
});

test('deleting the account says what will happen, and asks first', async ({ openAs }) => {
  const page = await openNewcomer(openAs, 'Undecided');
  await page.goto('/profile?section=delete');
  await expect(section(page, 'Delete account').getByRole('listitem')).toHaveCount(4);
  const open = page.getByRole('button', { name: 'Delete my account' });
  await open.click();
  const question = page.getByRole('dialog', { name: 'Delete your account?' });
  await expect(question).toContainText('@example.com');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await expect(question).toBeHidden();
  await expect(open).toBeFocused();
  expect((await page.request.get(`${API}/users/me`)).status()).toBe(200);
});
