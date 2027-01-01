import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  createCampaign, donate, DRIVE, expect, fillMoney, fillPledge, fillStory, findDay, findStray,
  goNext, inDays, makeEvent, moderate, needBox, NOTHING_STRAY, openApproved, openNewcomer, PHOTO,
  pledgeRice, quantityOf, setEvent, settle, test,
} from './helpers.js';

// Every page, and what opens on it, for everybody who can see it: checked with
// axe-core in both themes, on a computer and a phone, with the Tab key, and with
// text of twice the size. It finds what a program can find. What somebody hears
// or can do with the keyboard is tested in the file of each page.

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

const SIZES = [
  { width: 1280, text: 16 },
  { width: 360, text: 16 },
  { width: 360, text: 32 },
];

/** What is wrong: ["color-contrast: <p class=…>"]. */
const findViolations = async (page) => {
  await page.evaluate(AXE);
  return page.evaluate(async (runOnly) => {
    const { violations } = await window.axe.run(document, {
      runOnly, resultTypes: ['violations'],
    });
    const isIn = ({ target }, box) => document.querySelector(target[0])?.closest(box);
    const isFine = (id, node) =>
      // An open list or menu is at the end of the page and in no landmark. It
      // belongs to the button that opened it, and that is where the focus is
      (id === 'region' && isIn(node, '[role="menu"], [role="listbox"]'))
      // The addresses that were found cover the map until one is chosen
      || (id === 'target-size' && isIn(node, '.leaflet-container'));
    return violations.flatMap(({ id, nodes }) => nodes
      .filter((node) => !isFine(id, node))
      .map(({ html, any, all, none }) =>
        `${id}: ${html.slice(0, 160)} | ${[...any, ...all, ...none].map(({ message }) => message).join('; ')}`));
  }, RULES);
};

/**
 * What sticks out of the screen, or out of its button. Only the innermost
 * element, because everything around it does too.
 */
const findTooWide = (page) => page.evaluate(() => {
  const { scrollWidth, clientWidth } = document.documentElement;
  const isTooWide = (element) => {
    const { left, right } = element.getBoundingClientRect();
    if (right > clientWidth + 1 || left < -1) return true;
    // The number at the bell sticks out on purpose
    const isButton = element.matches('button, a') && getComputedStyle(element).display !== 'inline';
    if (!isButton || element.querySelector('.notification-badge')) return false;
    const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (texts.nextNode()) {
      // Only read out, cut off with "…", or an arrow that is drawn as an icon
      if (texts.currentNode.parentElement.closest('.sr-only, .truncate, svg')) continue;
      range.selectNode(texts.currentNode);
      const text = range.getBoundingClientRect();
      if (text.width > 0 && (text.right > right + 1 || text.left < left - 1)) return true;
    }
    return false;
  };
  const found = [...document.querySelectorAll('body *')]
    // Some parts are only read out, or only shown with the focus. The map is
    // wider than its frame. So is the text of the ways to help that are closed,
    // or it would break into other lines while they open
    .filter((element) => element.checkVisibility() && !element.closest('[class*="sr-only"], .leaflet-container, .ways'))
    .filter(isTooWide);
  return [
    ...(scrollWidth > clientWidth ? [`the page: ${scrollWidth} of ${clientWidth}px`] : []),
    ...found
      .filter((element) => !found.some((other) => other !== element && element.contains(other)))
      .map((element) => element.outerHTML.slice(0, 160)),
  ];
});

/**
 * Go through everything with the Tab key. Returns the stops without an outline,
 * and those that are behind something else, such as the header.
 */
async function findLostFocus(page) {
  const lost = [];
  for (let stops = 0; stops < 200; stops += 1) {
    await page.keyboard.press('Tab');
    await settle(page);
    const problem = await page.evaluate(() => {
      const element = document.activeElement;
      // At the end, or at the first one again in what is open
      if (element === document.body || element.dataset.wasHere) return 'end';
      element.dataset.wasHere = 'true';
      // The map has its own look
      if (element.closest('.leaflet-container') || element.closest('[data-base-ui-focus-guard]')) return null;

      // It can be on the box around it, for example of a field for photos
      const isOutlined = (one, part) => {
        const { outlineStyle, outlineWidth } = getComputedStyle(one, part);
        return outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2;
      };
      const isHidden = element.getBoundingClientRect().width <= 4;
      let outlined = isHidden ? element.parentElement : element;
      while (outlined && !isOutlined(outlined) && !isOutlined(outlined, '::after')) {
        outlined = outlined.parentElement;
      }
      const show = (what) => `${what}: ${element.outerHTML.slice(0, 160)}`;
      if (!outlined) return show('no outline');

      const seen = isHidden ? outlined : element;
      const { left, top, width, height } = seen.getBoundingClientRect();
      const isInFront = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.15], [0.5, 0.85]].some(([x, y]) => {
        const front = document.elementFromPoint(left + width * x, top + height * y);
        return front && (outlined.contains(front) || front.contains(seen));
      });
      return isInFront ? null : show('behind something');
    });
    if (problem === 'end') break;
    if (problem) lost.push(problem);
  }
  return lost;
}

/**
 * Check places in every size. A place is [name, address, open]: `open` gets what
 * is to be checked there, and only on a computer or a phone when it returns
 * false for the other one.
 */
async function checkAll(page, colorScheme, places) {
  await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
  const browser = await page.context().newCDPSession(page);
  for (const { width, text } of SIZES) {
    // The theme doesn't change how large something is
    if (text > 16 && colorScheme === 'dark') continue;
    await browser.send('Page.setFontSizes', { fontSizes: { standard: text, fixed: 13 } });
    await page.setViewportSize({ width, height: 800 });
    for (const [name, address, open] of places) {
      const where = `${name}, ${colorScheme}, ${width}px, text of ${text}px`;
      await test.step(where, async () => {
        await page.goto(address);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const waiting = page.getByRole('main').locator('[aria-busy="true"], .animate-spin');
        await expect(waiting.filter({ visible: true })).toHaveCount(0);
        if (open && await open(width > 960) === false) return;
        await settle(page);
        expect.soft(await findTooWide(page), where).toEqual([]);
        if (text > 16) return;
        expect.soft(await findViolations(page), where).toEqual([]);
        expect.soft(await findStray(page), where).toEqual(NOTHING_STRAY);
        if (colorScheme === 'light') expect.soft(await findLostFocus(page), where).toEqual([]);
      });
    }
  }
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name });

/** Somebody who gives and asks for everything, and what they have. */
async function openBusy(openAs) {
  const page = await openNewcomer(openAs, 'Asha Rao');
  const { campaign: theirs, creator: other, moderator } = await openApproved(
    openAs, 'Farmer', 'Seeds for the valley', 'community-drive',
    {
      ...DRIVE,
      contactPhone: '9876543210',
      contactEmail: 'the.friends.of.the.valley@farmers-of-the-valley.example',
      images: ['a', 'b'].map((name) => `/uploads/${name}.png`),
    },
  );
  const make = async (title, type, action, fields) => {
    const campaign = await createCampaign(page, title, type, fields);
    await moderate(moderator, campaign, action ?? 'approve', action && { reason: 'Please add a photo of the place.' });
    return campaign;
  };
  const drive = await make('Wells for the valley', 'community-drive', undefined, DRIVE);
  await make('Tents for the valley', 'goods-donation', 'reject');
  await pledgeRice(other, drive, 3);
  await donate(other, drive, 500);
  await other.request.post(`http://localhost:8090/api/campaign/${drive.slug}/join`);
  await pledgeRice(page, theirs, 2);
  await donate(page, theirs, 300);
  await page.request.post(`http://localhost:8090/api/campaign/${theirs.slug}/join`);
  return { page, drive, theirs };
}

for (const theme of ['light', 'dark']) {
  test(`what a visitor sees, ${theme}`, async ({ openAs }) => {
    test.setTimeout(180_000);
    const { campaign, creator, moderator } = await openApproved(
      openAs, 'Teacher', `Chairs for the ${theme} school`, 'community-drive',
      {
        ...DRIVE,
        contactPhone: '9876543210',
        images: ['a', 'b'].map((name) => `/uploads/${name}.png`),
      },
    );
    const at = `/campaigns/${campaign.slug}`;
    const openEvent = async (title, event) => {
      const made = await createCampaign(creator, `${title} ${theme} school`, 'participation');
      await moderate(moderator, made, 'approve');
      await setEvent(creator, made, event);
      return made;
    };
    const running = await openEvent('Lessons at the', makeEvent({ start: -3, days: 40 }));
    const over = await openEvent('Painting the', makeEvent({ start: -3 }));
    const page = await openAs();
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ longitude: 77.2, latitude: 28.6 });

    await checkAll(page, theme, [
      ['home', '/'],
      ['the menu', '/', async (isWide) => {
        if (isWide) return false;
        await button(page, 'Open menu').click();
        await expect(dialog(page, 'Menu')).toBeVisible();
      }],
      ['campaigns', '/campaigns'],
      ['no campaigns', '/campaigns?search=nothingcalledlikethis'],
      ['the filters', '/campaigns', async (isWide) => {
        if (isWide) await page.getByRole('combobox', { name: 'Filter by category' }).click();
        else await page.getByRole('button', { name: /^Filters/ }).click();
        await expect(isWide ? page.getByRole('listbox') : dialog(page, 'Filters')).toBeVisible();
      }],
      ['near me', '/campaigns', async () => {
        await button(page, 'Near me').click();
        await expect(page.getByText(/km away/).first()).toBeVisible();
      }],
      ['a campaign', at],
      ['a campaign that has started', `/campaigns/${running.slug}`],
      ['a campaign whose event is over', `/campaigns/${over.slug}`],
      ['a donation', `${at}?donate=500`, async () => {
        await expect(page.getByLabel('Amount in whole rupees')).toHaveValue('500');
      }],
      ['a photo', at, async () => {
        await page.getByRole('button', { name: /photo/i }).first().click();
        await expect(dialog(page, 'Photos')).toBeVisible();
      }],
      ['no such campaign', '/campaigns/nothing'],
      ['what can you give', '/give'],
      ['who needs it', '/give', async () => {
        await button(page, 'Use my location').click();
        await expect(page.getByText('Near your location')).toBeVisible();
        await page.getByLabel('What do you have?').fill('3 kilo chawal');
        await button(page, 'Find who needs it').click();
        await expect(page.getByRole('group', { name: 'Results' })).toBeVisible();
        await expect(page.getByRole('article').first()).toBeVisible();
      }],
      ['log in', '/login'],
      ['errors when logging in', '/login', async () => {
        await page.getByRole('main').getByRole('button', { name: 'Log in' }).click();
        await expect(page.getByRole('alert').first()).toBeVisible();
      }],
      ['sign up', '/signup'],
      ['errors when signing up', '/signup', async () => {
        await button(page, 'Create account').click();
        await expect(page.getByRole('alert').first()).toBeVisible();
      }],
      ['forgot password', '/forgot-password'],
      ['new password', '/reset-password#abc'],
      ['new password without a code', '/reset-password'],
      ['privacy', '/privacy'],
      ['no such page', '/nowhere'],
    ]);
  });

  test(`what somebody has, ${theme}`, async ({ openAs }) => {
    test.setTimeout(180_000);
    const { page, drive, theirs } = await openBusy(openAs);
    const at = `/campaigns/${theirs.slug}`;
    const manage = (tab) => async () => {
      await button(page, `Manage ${drive.title}`).click();
      const panel = dialog(page, `Manage: ${drive.title}`);
      await panel.getByRole('tab', { name: tab }).click();
      await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0);
      return true;
    };

    await checkAll(page, theme, [
      ['the account menu', '/', async (isWide) => {
        if (!isWide) await button(page, 'Open menu').click();
        else await page.getByRole('button', { name: /^Account of/ }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
      }],
      ['overview', '/dashboard'],
      ['my campaigns', '/dashboard?tab=campaigns'],
      ['the menu of a campaign', '/dashboard?tab=campaigns', async () => {
        await button(page, `More for ${drive.title}`).click();
        await expect(page.getByRole('menu')).toBeVisible();
      }],
      ['its donations', '/dashboard?tab=campaigns', manage('Donations')],
      ['its pledges', '/dashboard?tab=campaigns', manage('Pledges')],
      ['its volunteers', '/dashboard?tab=campaigns', manage('Volunteers')],
      ['my donations', '/dashboard?tab=donations'],
      ['my participation', '/dashboard?tab=participation'],
      ['notifications', '/dashboard?tab=notifications'],
      ['a campaign with my gifts', at],
      ['contact details', at, async () => {
        await button(page, 'Contact the organiser').click();
        await expect(page.getByRole('region', { name: /^Contact/ })).toBeFocused();
      }],
      ['a pledge', at, async () => { await fillPledge(page, { Rice: 2 }); }],
      ['the day of a pledge', at, async () => {
        await quantityOf(page, 'Rice').fill('2');
        await button(page, 'Pledge goods').click();
        await findDay(page, inDays(3));
      }],
      ['a question', '/dashboard?tab=participation', async () => {
        await page.getByRole('main').getByRole('button', { name: /^Leave campaign/ }).first().click();
        await expect(page.getByRole('dialog')).toBeVisible();
      }],
      ['my own campaign', `/campaigns/${drive.slug}`],
      ['profile', '/profile'],
      ['password', '/profile?section=password'],
      ['deleting an account', '/profile?section=delete', async () => {
        await button(page, 'Delete my account').click();
        await expect(page.getByRole('dialog')).toBeVisible();
      }],
      ['a wrong password there', '/profile?section=delete', async () => {
        await button(page, 'Delete my account').click();
        const password = page.getByLabel('Enter your password');
        await password.fill('not-my-password');
        await password.press('Enter');
        await expect(page.getByRole('alert')).toHaveText('This password is incorrect.');
      }],
    ]);
  });

  test(`what somebody can print, ${theme}`, async ({ openAs }) => {
    test.setTimeout(180_000);
    const { creator, campaign, moderator } = await openApproved(
      openAs, 'Carpenter', `Benches for the ${theme} school`, 'community-drive', DRIVE,
    );
    const hidden = await createCampaign(creator, `Stools for the ${theme} school`, 'participation');
    await moderate(moderator, hidden, 'approve');
    const page = await openNewcomer(openAs, 'Asha Rao');
    for (const amount of [100, 200, 150, 50, 120]) await donate(page, campaign, amount);
    const pledge = await pledgeRice(page, campaign, 1);
    await creator.request.patch(`http://localhost:8090/api/goods-donations/${pledge._id}/collect`);
    // One of each kind: one that waits, and two finished ones
    const released = await pledgeRice(page, campaign, 2);
    await creator.request.patch(`http://localhost:8090/api/goods-donations/${released._id}/release`);
    await pledgeRice(page, campaign, 3);
    for (const { slug } of [campaign, hidden]) {
      await page.request.post(`http://localhost:8090/api/campaign/${slug}/join`);
    }
    await moderate(moderator, hidden, 'flag', { reason: 'Please add a photo of the place.' });
    // Nothing on the site makes a refund. The last payment was never completed
    await page.route('**/api/donations/me', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const { donations } = json.data;
      ['refunded', 'failed', 'created', 'created'].forEach((status, i) => { donations[i + 1].status = status; });
      donations[4].createdAt = new Date(Date.UTC(2026, 0, 1));
      // Enough for a list that can be opened
      donations.push(...['one', 'more'].map((_id) => ({ ...donations[0], _id })));
      await route.fulfill({ response, json });
    });
    await page.goto('/dashboard?tab=donations');
    const donation = await page.getByRole('list', { name: 'Your donations' }).getByRole('link', { name: /^Get receipt/ })
      .first().getAttribute('href');

    await checkAll(page, theme, [
      ['a donation', donation],
      ['goods', `/goods-donations/${pledge._id}/receipt`],
      ['an event pass', `/campaigns/${campaign.slug}/pass`],
      ['no event pass', `/campaigns/${hidden.slug}/pass`],
      ['their links, and why there is none', '/dashboard?tab=donations'],
      ['a payment that was not completed', '/dashboard?tab=donations', async () => {
        await page.getByRole('region', { name: 'Money' }).getByRole('button', { name: 'Show it' }).click();
        await expect(page.getByText('Not completed', { exact: true })).toBeVisible();
      }],
      ['a pledge that was not collected', '/dashboard?tab=donations', async () => {
        await page.getByRole('region', { name: 'Goods' }).getByRole('button', { name: 'Show it' }).click();
        await expect(page.getByText('Released', { exact: true })).toBeVisible();
      }],
      ['a list that is opened', '/dashboard?tab=donations', async () => {
        await page.getByRole('button', { name: 'Show all 6 donations' }).click();
        await expect(page.getByRole('button', { name: 'Show fewer donations' })).toBeVisible();
      }],
      ['the same for events', '/dashboard?tab=participation'],
    ]);
  });

  test(`the forms for a campaign, ${theme}`, async ({ openAs }) => {
    test.setTimeout(180_000);
    const { creator: page, campaign } = await openApproved(
      openAs, 'Mason', `Bricks for the ${theme} house`, 'community-drive', DRIVE,
    );
    const toNeeds = async () => {
      await fillStory(page, 'Lamps for the long lane');
      await goNext(page, 'What you need');
    };
    const toPlace = async () => {
      await toNeeds();
      await fillMoney(page);
      await goNext(page, 'Place and photos');
    };
    const form = '/create-campaign';

    await checkAll(page, theme, [
      ['step 1', form],
      ['the details of the profile', form, async () => {
        await button(page, 'Use my profile details').click();
        await expect(page.getByRole('main').getByText('Your profile has no phone number.')).toBeVisible();
      }],
      ['errors in step 1', form, async () => {
        await button(page, 'Next').click();
        await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible();
      }],
      ['step 2', form, async () => {
        await toNeeds();
        for (const need of ['Money', 'Goods', 'Volunteers']) await needBox(page, need).check();
        await button(page, 'Next').click();
        await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible();
      }],
      ['the day of an event', form, async () => {
        await toNeeds();
        await needBox(page, 'Volunteers').check();
        await page.getByLabel('It lasts several days or repeats').check();
        await findDay(page, inDays(3), 'First day');
      }],
      ['step 3', form, async () => {
        await toPlace();
        await page.locator('#campaign-cover').setInputFiles(PHOTO);
        await page.getByLabel('Address').fill('Nagpur');
        await button(page, 'Search').click();
        await expect(button(page, 'Nagpur, India')).toBeVisible();
      }],
      ['step 4', form, async () => {
        await toPlace();
        await page.locator('#campaign-cover').setInputFiles(PHOTO);
        await page.getByLabel('Address').fill('Nagpur');
        await button(page, 'Search').click();
        await button(page, 'Nagpur, India').click();
        await goNext(page, 'Check and send');
      }],
      ['editing', `/campaigns/${campaign.slug}/edit`],
      ['leaving the form', `/campaigns/${campaign.slug}/edit`, async (isWide) => {
        await page.getByLabel('Title').fill('A changed title for it');
        if (isWide) await page.getByRole('banner').getByRole('link', { name: 'Campaigns' }).click();
        else await page.getByRole('banner').getByRole('link', { name: 'Utthan' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
      }],
    ]);
  });

  for (const role of ['moderator', 'admin']) {
    test(`what a ${role} sees, ${theme}`, async ({ openAs }) => {
      test.setTimeout(180_000);
      const { creator, campaign } = await openApproved(
        openAs, 'Late', `Kites for the ${role}, ${theme}`, 'participation',
      );
      await setEvent(creator, campaign, makeEvent({ start: -3 }));
      const page = await openAs(role);
      // Shows the active campaigns as if they were waiting for review.
      // journeys.spec.js counts those that really are
      await page.route('**/api/admin/campaigns/**', async (route) => {
        const url = route.request().url();
        if (route.request().method() !== 'GET' || page.url().includes('status=')) return route.fallback();
        const response = await route.fetch({ url: url.replace('/pending', '/active') });
        const body = (await response.text()).replaceAll('"status":"active"', '"status":"pending"');
        await route.fulfill({ response, body });
      });
      const review = async (isWide, name = /^Review/) => {
        const first = page.getByRole('list', { name: 'Campaigns' }).getByRole('button', { name }).first();
        await expect(first).toBeVisible();
        await first.click();
        const box = isWide ? page.getByRole('region', { name: /^Review of/ }) : page.getByRole('dialog');
        await expect(box.getByRole('heading').first()).toBeVisible();
        await expect(box.locator('[aria-busy="true"]')).toHaveCount(0);
        return box;
      };

      await checkAll(page, theme, [
        ['the queue', '/admin/campaigns'],
        ['a review', '/admin/campaigns', async (isWide) => { await review(isWide); }],
        ['a review with a date that has passed', '/admin/campaigns', async (isWide) => {
          const box = await review(isWide, `Review ${campaign.title}`);
          await expect(box.getByText('This event has ended')).toBeVisible();
        }],
        ['a rejection', '/admin/campaigns', async (isWide) => {
          await button(await review(isWide), 'Reject').click();
          await expect(page.getByRole('dialog', { name: /^Reject/ })).toBeVisible();
        }],
        ['active campaigns', '/admin/campaigns?status=active'],
        ['more actions', '/admin/campaigns?status=active', async (isWide) => {
          await button(await review(isWide), 'More actions').click();
          await expect(page.getByRole('menu')).toBeVisible();
        }],
        ['the statuses', '/admin/campaigns?status=all', async (isWide) => {
          if (isWide) return;
          await page.getByRole('button', { name: /^Status: / }).click();
          await expect(dialog(page, 'Status')).toBeVisible();
        }],
        ...(role === 'admin' ? [
          ['users', '/admin/users'],
          ['no users', '/admin/users?search=nobodycalledlikethis'],
          ['what to do with a user', '/admin/users', async () => {
            await page.getByRole('button', { name: /^Actions for/ }).last().click();
            await expect(page.getByRole('menu')).toBeVisible();
          }],
          ['one of these', '/admin/users', async () => {
            await page.getByRole('button', { name: /^Actions for/ }).last().click();
            await page.getByRole('menuitem').first().click();
            await expect(page.getByRole('dialog')).toBeVisible();
          }],
        ] : [
          ['no page for them', '/admin/users'],
        ]),
      ]);
    });
  }
}
