import {
  expect, fillStory, findStray, goNext, logIn, needBox, NOTHING_STRAY, settle, test, widenLetters,
} from './helpers.js';

// The privacy page, and the two links that lead there: in the footer of every
// page, and above the form to sign up. access.spec.js checks it with axe-core
// and the Tab key too.

const INTRO = 'Utthan is a demo made by a student, for people aged 18 or older. Campaigns are examples, '
  + 'payments are in test mode, and no real money is taken.';
const BANK_NOTE = "Please don't enter real bank details. Made-up ones work too.";
// The one from playwright.config.js
const SUPPORT = 'support@utthan.example';

const main = (page) => page.getByRole('main');
const footer = (page) => page.getByRole('contentinfo');
const heading = (page) => page.getByRole('heading', { level: 1 });
const inFooter = (page) => footer(page).getByRole('link', { name: 'Privacy', exact: true });
const atSignup = (page) => main(page).getByRole('link', { name: /^what we save and who can see it/ });
/** One part of the page, from its heading on. */
const part = (page, name) => main(page).getByRole('region', { name, exact: true });

const setTextSize = async (page, size) => {
  const browser = await page.context().newCDPSession(page);
  await browser.send('Page.enable');
  await browser.send('Page.setFontSizes', { fontSizes: { standard: size, fixed: 13 } });
};

test('the page says what is saved, who sees it and what stays', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/privacy');
  await expect(heading(page)).toHaveText('Privacy');
  await expect(main(page).getByRole('paragraph').first()).toHaveText(`${INTRO} ${BANK_NOTE}`);
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText([
    'What we save', 'Who can see it', 'Other services', 'In your browser', 'Our log',
    'Deleting your account', 'Questions',
  ]);

  // What people would miss most if it were gone
  await expect(part(page, 'What we save')).toContainText("We don't save your location.");
  await expect(part(page, 'Who can see it')).toContainText('with the pickup address');
  const services = part(page, 'Other services');
  for (const name of [
    'Render', 'MongoDB Atlas', 'Cloudinary', 'Razorpay', 'Google Gemini', 'OpenStreetMap', 'Brevo',
  ]) await expect(services).toContainText(name);
  await expect(services).toContainText('Its log is deleted after a month.');
  const deleting = part(page, 'Deleting your account');
  await expect(deleting.getByRole('heading', { level: 3 })).toHaveText('This stays');
  await expect(deleting.getByRole('paragraph')).toHaveText([
    "Open Profile and choose “Delete account”. This can't be undone, so print your receipts first.",
    'We erase your name, email address, phone number and login details, your pickup addresses, your '
      + 'notifications, and the contact and payout details of your campaigns. Your live campaigns are '
      + 'hidden, and your open pledges are cancelled.',
    'If we deactivated your account, write to us, and we can delete it for you.',
  ]);
  await expect(deleting.getByRole('listitem')).toHaveText([
    'Records of what you gave, pledged and started, and of closed campaigns you joined, as “Deleted user” '
      + 'and with no end date.',
    'The texts and photos of your campaigns, also photos you replaced. Closed campaigns stay public.',
    'Your name in notifications that others already have, for up to 90 days.',
    'What Razorpay saves about your payments.',
  ]);

  await expect(part(page, 'Questions').getByRole('link', { name: SUPPORT }))
    .toHaveAttribute('href', `mailto:${SUPPORT}?subject=Help%20with%20Utthan`);
  await expect(main(page).getByText(/^Last changed: \d{1,2} \w+ 20\d\d$/)).toBeVisible();
});

test('each list has a name for what it is about, and a screen reader finds it', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/privacy');
  for (const [title, names] of Object.entries({
    'What we save': ['Your account', 'Your campaigns', 'What you give', 'Campaigns you join', 'Notifications'],
    'Who can see it': ['Everyone', 'People who are logged in', 'Organisers', 'Moderators', 'Admins'],
    'Other services': [
      'Render and MongoDB Atlas', 'Cloudinary', 'Razorpay', 'Google', 'Google Gemini', 'OpenStreetMap', 'Brevo',
    ],
  })) {
    const list = part(page, title).getByRole('list');
    await expect(list.getByRole('listitem'), title).toHaveCount(names.length);
    const items = await list.getByRole('listitem').evaluateAll((all) => all.map((one) =>
      [...one.children].map((line) => line.textContent)));
    expect(items.map(([name]) => name)).toEqual(names);
    for (const [name, text, ...more] of items) {
      expect(text, name).toMatch(/^[A-Z].*\.$/s);
      expect(more, name).toEqual([]);
    }
  }
  await expect(part(page, 'Deleting your account').getByRole('listitem')).toHaveCount(4);
  // Safari doesn't take a list without bullets for a list, unless it says so
  for (const list of await main(page).getByRole('list').all()) {
    await expect(list).toHaveAttribute('role', 'list');
    await expect(list).toHaveCSS('list-style-type', 'none');
  }
});

// The page names everything that Utthan keeps in the browser. When this fails,
// its part "In your browser" has to change too
test('the browser keeps what the page says, and nothing else', async ({ openAs }) => {
  const page = await openAs();
  const readKept = async () => ({
    cookies: (await page.context().cookies()).map(({ name, httpOnly }) => ({ name, httpOnly })),
    ...await page.evaluate(() => ({
      local: Object.keys(localStorage), session: Object.keys(sessionStorage),
    })),
  });
  // Where the page was scrolled to is only kept when somebody leaves it
  const visit = async (addresses) => {
    for (const address of addresses) {
      await page.goto(address);
      await expect(heading(page)).toBeVisible();
    }
  };
  const SCROLLED = 'react-router-scroll-positions';

  await visit(['/', '/campaigns/books-for-the-village', '/give', '/signup', '/privacy']);
  expect(await readKept()).toEqual({ cookies: [], local: [], session: [SCROLLED] });

  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await logIn(page, 'user@example.com');
  await visit(['/dashboard', '/create-campaign', '/privacy']);
  expect(await readKept()).toEqual({
    cookies: [{ name: 'jwt', httpOnly: true }], local: ['utthan-theme'], session: [SCROLLED],
  });
});

test('every page leads there from its footer', async ({ openAs }) => {
  const [guest, user] = [await openAs(), await openAs('user')];
  for (const [page, address] of [
    [guest, '/'], [guest, '/campaigns'], [guest, '/login'], [guest, '/nowhere'], [guest, '/privacy'],
    [user, '/dashboard'], [user, '/profile'],
  ]) {
    await page.goto(address);
    await expect(heading(page)).toBeVisible();
    await expect(inFooter(page), address).toHaveAttribute('href', '/privacy');
  }

  // With the keyboard, and then from the top of the page
  await user.goto('/campaigns');
  await expect(user.getByRole('article').first()).toBeVisible();
  await inFooter(user).focus();
  await user.keyboard.press('Shift+Tab');
  await user.keyboard.press('Tab');
  await expect(inFooter(user)).toBeFocused();
  await expect(inFooter(user)).toHaveCSS('outline-style', 'solid');
  await user.keyboard.press('Enter');
  await expect(user).toHaveURL('/privacy');
  await expect(heading(user)).toBeFocused();
  await expect(heading(user)).toBeInViewport();
});

test('the page to sign up leads there in a new tab, so nothing typed is lost', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/signup');
  await expect(main(page).getByText('Before you sign up, see what we save and who can see it')).toBeVisible();
  // Google's button creates an account too, so it comes after the link
  const google = page.locator('.google-login-button button');
  await expect(google).toBeVisible();
  const link = await atSignup(page).boundingBox();
  expect(link.y + link.height).toBeLessThanOrEqual((await google.boundingBox()).y);

  await page.getByLabel('Email').fill('asha@example.com');
  await expect(atSignup(page)).toHaveAccessibleName('what we save and who can see it (opens in a new tab)');
  const [opened] = await Promise.all([page.context().waitForEvent('page'), atSignup(page).click()]);
  await expect(opened).toHaveURL('/privacy');
  await expect(heading(opened)).toHaveText('Privacy');
  await expect(page).toHaveURL('/signup');
  await expect(page.getByLabel('Email')).toHaveValue('asha@example.com');

  // Nobody signs up on the other pages with this form
  await page.goto('/login');
  await expect(heading(page)).toBeVisible();
  await expect(atSignup(page)).toHaveCount(0);
});

test('the footer is as high as without the link', async ({ openAs }) => {
  const page = await openAs();
  await page.goto('/nowhere');
  await expect(heading(page)).toBeVisible();
  for (const width of [320, 360, 390, 412, 480, 560, 600, 640, 768, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    const { height, without } = await inFooter(page).evaluate((link) => {
      const box = link.closest('footer');
      const read = () => box.getBoundingClientRect().height;
      const first = read();
      link.style.display = 'none';
      const second = read();
      link.style.display = '';
      return { height: first, without: second };
    });
    expect(height, `${width}px`).toBe(without);
  }
});

for (const colorScheme of ['light', 'dark']) {
  test(`the page and both links fit, also with text of twice the size, ${colorScheme}`, async ({ openAs }) => {
    const page = await openAs();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const textSize of [16, 32]) {
      await setTextSize(page, textSize);
      for (const width of [320, 360, 767, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        for (const address of ['/privacy', '/signup']) {
          const at = `${address}, ${width}px, text of ${textSize}px`;
          await page.goto(address);
          await expect(heading(page)).toBeVisible();
          if (address === '/signup') await expect(page.locator('.google-login-button button')).toBeVisible();
          await widenLetters(page);
          await settle(page);

          const look = await page.evaluate(() => {
            const { scrollWidth, clientWidth } = document.documentElement;
            const toBox = (element) => element.getBoundingClientRect().toJSON();
            return {
              tooWide: [
                ...(scrollWidth > clientWidth ? ['the page'] : []),
                ...[...document.querySelectorAll('main *, footer *')]
                  .filter((one) => one.checkVisibility() && !one.closest('.sr-only'))
                  .filter((one) => one.getBoundingClientRect().right > clientWidth + 0.5 || one.getBoundingClientRect().left < 0)
                  .map((one) => one.outerHTML.slice(0, 120)),
              ],
              links: [...document.querySelectorAll('footer a')].map(toBox),
            };
          });
          expect(look.tooWide, at).toEqual([]);

          // Fingers can hit each link in the footer, and only that one
          const [help, privacy] = look.links;
          expect(look.links, at).toHaveLength(2);
          for (const { height } of look.links) expect(height, at).toBeGreaterThanOrEqual(44);
          const isApart = privacy.top >= help.bottom || help.top >= privacy.bottom
            || privacy.left >= help.right || help.left >= privacy.right;
          expect(isApart, at).toBe(true);

          const stray = await findStray(page);
          if (address === '/privacy') expect(stray, at).toEqual(NOTHING_STRAY);
        }

        // A line of text never gets too long to read
        await page.goto('/privacy');
        await expect(heading(page)).toBeVisible();
        const letters = await main(page).getByRole('paragraph').evaluateAll((texts) => texts.map((text) => {
          const range = document.createRange();
          range.selectNodeContents(text);
          const lines = new Set([...range.getClientRects()].map(({ bottom }) => Math.round(bottom / 10))).size;
          return text.textContent.length / lines;
        }));
        expect(Math.max(...letters), `${width}px, text of ${textSize}px`).toBeLessThan(80);
      }
    }
  });
}

const COLOURS = {
  light: { text: 'rgb(35, 26, 32)', soft: 'rgb(100, 87, 96)', line: 'rgb(218, 210, 215)' },
  dark: { text: 'rgb(243, 237, 240)', soft: 'rgb(189, 176, 183)', line: 'rgb(71, 60, 66)' },
};

/** Where the heading and the content of each part are, and how they look. */
const readParts = (page) => main(page).getByRole('region').evaluateAll((parts) => parts.map((one) => {
  const box = (element) => element.getBoundingClientRect();
  const look = (element) => getComputedStyle(element);
  const [title, content] = one.children;
  const isBeside = box(content).left >= box(title).right;
  // Everything that is below something else in there
  const gaps = [content, ...content.querySelectorAll('div, ul, li')].flatMap(({ children }) =>
    [...children].slice(1).map((child, i) => box(child).top - box(children[i]).bottom));
  const names = [...content.querySelectorAll('li > :first-child:not(:last-child)')];
  return {
    isBeside,
    titleWidth: box(title).width,
    isOnTop: box(content).top >= box(title).bottom && box(content).left === box(title).left,
    line: [look(one).borderTopWidth, look(one).borderTopColor],
    above: box(one).top - box(one.previousElementSibling).bottom,
    below: Math.min(box(title).top, box(content).top) - box(one).top,
    inside: Math.max(...gaps, isBeside ? 0 : box(content).top - box(title).bottom),
    titleColour: look(title).color,
    contentColour: look(content).color,
    nameColours: [...new Set(names.map((name) => look(name).color))],
    textColours: [...new Set(names.map((name) => look(name.nextElementSibling).color))],
    areNamesAlone: names.every((name) => box(name.nextElementSibling).top >= box(name).bottom),
  };
}));

for (const colorScheme of ['light', 'dark']) {
  test(`headings and content are easy to tell apart, ${colorScheme}`, async ({ openAs }) => {
    const page = await openAs();
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/privacy');
    await expect(heading(page)).toBeVisible();
    const { text, soft, line } = COLOURS[colorScheme];

    for (const [width, hasColumns] of [[320, false], [767, false], [768, true], [1280, true]]) {
      const at = `${width}px`;
      await page.setViewportSize({ width, height: 800 });
      const parts = await readParts(page);
      expect(parts, at).toHaveLength(7);
      for (const one of parts) {
        expect(one, at).toMatchObject({
          isBeside: hasColumns, isOnTop: !hasColumns, line: ['1px', line],
          titleColour: text, contentColour: soft, areNamesAlone: true,
        });
        if (hasColumns) expect(one.titleWidth, at).toBe(220);
        if (one.nameColours.length) expect([one.nameColours, one.textColours], at).toEqual([[text], [soft]]);
        // The line is further away from both parts than anything inside them
        expect(Math.min(one.above, one.below), at).toBeGreaterThan(one.inside * 1.5);
      }
    }

    // The first sentences and the warning about what stays are more than a text
    const sizeOf = (place) => place.evaluate((one) => parseFloat(getComputedStyle(one).fontSize));
    const deleting = part(page, 'Deleting your account');
    const normal = await sizeOf(deleting.getByRole('paragraph').first());
    for (const place of [main(page).getByRole('paragraph').first(), deleting.getByRole('heading', { level: 3 })]) {
      await expect(place).toHaveCSS('color', text);
      expect(await sizeOf(place)).toBeGreaterThan(normal);
    }
    await expect(deleting.getByRole('heading', { level: 3 })).toHaveCSS('font-weight', '600');
    // A line on the left of everything that stays, and of nothing else
    const stays = deleting.getByRole('heading', { level: 3 }).locator('..');
    await expect(stays).toHaveCSS('border-left', `2px solid ${text}`);
    await expect(stays.getByRole('listitem')).toHaveCount(4);
    await expect(stays).not.toContainText('If we deactivated your account');
    await expect(deleting).toContainText('If we deactivated your account');
  });
}

test('where bank details are asked for, it says that made-up ones work', async ({ openAs }) => {
  const page = await openAs('user');
  await fillStory(page, 'Lamps for the long lane');
  await goNext(page, 'What you need');
  await expect(page.getByText(BANK_NOTE)).toHaveCount(0);

  await needBox(page, 'Money').check();
  const payout = page.getByRole('group', { name: 'Where should we send the money?' });
  await expect(payout.getByText(BANK_NOTE, { exact: true })).toBeVisible();
  await expect(payout)
    .toHaveAccessibleDescription(`Only you and Utthan's admins can see this. You can change it later. ${BANK_NOTE}`);
  await payout.getByRole('button', { name: 'Bank account' }).click();
  await expect(payout.getByText(BANK_NOTE, { exact: true })).toBeVisible();

  // The form to edit one is in myCampaignEdit.spec.js
  await needBox(page, 'Money').uncheck();
  await expect(page.getByText(BANK_NOTE)).toHaveCount(0);
});
