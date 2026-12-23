import { createHmac } from 'node:crypto';
import { expect, test as base } from 'playwright/test';

// The accounts made by backend/tests/browserServer.js
const PASSWORD = 'Password123';

/** Stands in for Razorpay's payment window: it pays at once. */
const FAKE_RAZORPAY = `
  window.Razorpay = function (options) {
    this.on = () => {};
    this.open = async () => {
      const razorpay_order_id = options.order_id;
      const razorpay_payment_id = 'pay_' + razorpay_order_id;
      const razorpay_signature = await window.signPayment(
        razorpay_order_id + '|' + razorpay_payment_id,
      );
      options.handler({
        razorpay_order_id, razorpay_payment_id, razorpay_signature,
      });
    };
  };`;

/** The address search of OpenStreetMap always finds Nagpur. */
const ADDRESSES = [
  { place_id: 1, display_name: 'Nagpur, India', lat: '21.14', lon: '79.08' },
];

/**
 * Gives a test `openAs(name)`: a new browser window with that person logged
 * in, or logged out without a name. A test also fails when a page crashes or
 * reports an error.
 */
export const test = base.extend({
  openAs: async ({ browser, baseURL }, provide) => {
    const problems = [];

    await provide(async (name) => {
      const context = await browser.newContext({ baseURL });
      // Nothing may leave this computer
      await context.route(
        (url) => url.hostname !== 'localhost',
        (route) => {
          const url = route.request().url();
          if (url.includes('checkout.razorpay.com')) {
            return route.fulfill({
              contentType: 'text/javascript',
              body: FAKE_RAZORPAY,
            });
          }
          if (url.includes('nominatim')) {
            return route.fulfill({ json: ADDRESSES });
          }
          return route.abort();
        },
      );
      await context.exposeFunction('signPayment', (text) =>
        createHmac('sha256', 'test-key-secret').update(text).digest('hex'),
      );

      const page = await context.newPage();
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        const isOwn = !message.text().startsWith('Failed to load resource');
        if (message.type() === 'error' && isOwn) problems.push(message.text());
      });

      if (name) await logIn(page, `${name}@example.com`);
      return page;
    });

    expect(problems).toEqual([]);
  },
});

export async function logIn(page, email) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('main').getByRole('button', { name: /log in/i }).click();
  await expect(page).not.toHaveURL(/login/);
}

export async function openCampaign(page, title) {
  await page.goto('/campaigns');
  await page.getByRole('link', { name: title }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

export { expect, PASSWORD };
