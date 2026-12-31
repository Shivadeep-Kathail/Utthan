import { expect, PHOTO, test } from './helpers.js';

// backend/config/securityHeaders.js, as a real browser understands it. That the
// website works with it is what all other tests show.

const ALLOWED = [
  ['script', 'https://checkout.razorpay.com/v1/checkout.js'],
  ['script', 'https://accounts.google.com/gsi/client'],
  ['style', 'https://accounts.google.com/gsi/style'],
  ['frame', 'https://api.razorpay.com/v1/checkout/public'],
  ['frame', 'https://accounts.google.com/gsi/button?theme=outline'],
  ['request', 'https://api.razorpay.com/v1/standard_checkout'],
  ['request', 'https://lumberjack.razorpay.com/v1/track'],
  ['request', 'https://accounts.google.com/gsi/status'],
  ['image', 'https://tile.openstreetmap.org/1/1/0.png'],
  ['image', 'https://res.cloudinary.com/test-cloud/image/upload/v1/utthan-test/a.png'],
];
const REFUSED = [
  ['script', 'https://evil.example/script.js'],
  ['script', 'https://accounts.google.com/another/script.js'],
  ['script', 'https://api.razorpay.com/script.js'],
  ['style', 'https://evil.example/style.css'],
  ['frame', 'https://frame.evil.example'], // the browser only names the website of a frame
  ['request', 'https://evil.example/request'],
  ['request', 'https://nominatim.openstreetmap.org/search'], // only our server asks it
  ['image', 'https://evil.example/image.png'],
  ['image', 'https://res.cloudinary.com/another-cloud/image/upload/v1/utthan-test/a.png'],
];

test('the browser loads what is listed, and nothing else', async ({ browser, baseURL }) => {
  // Not with openAs: there, a refusal is an error
  const context = await browser.newContext({ baseURL });
  const asked = [];
  await context.route((url) => url.origin !== baseURL, (route) => {
    const request = route.request();
    asked.push(request.url());
    const [contentType, body] = {
      image: [PHOTO.mimeType, PHOTO.buffer],
      stylesheet: ['text/css', ''],
      script: ['text/javascript', ''],
    }[request.resourceType()] ?? ['text/html', ''];
    return route.fulfill({ contentType, body, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  const page = await context.newPage();
  // The policy is the same everywhere. This page has no photos of campaigns that
  // other tests made, which would be asked for, too
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();

  await page.evaluate((all) => {
    window.refused = [];
    document.addEventListener('securitypolicyviolation', ({ blockedURI }) => window.refused.push(blockedURI));
    const add = (tag, fields) => document.body.append(Object.assign(document.createElement(tag), fields));
    const load = {
      script: (src) => add('script', { src }),
      style: (href) => add('link', { rel: 'stylesheet', href }),
      frame: (src) => add('iframe', { src }),
      image: (src) => add('img', { src }),
      request: (address) => { fetch(address).catch(() => {}); },
    };
    all.forEach(([kind, address]) => load[kind](address));
    // Written into the page, as when somebody gets past React
    add('script', { textContent: 'window.wasHacked = true' });
    document.body.insertAdjacentHTML('beforeend', '<img src="/favicon.svg" onload="window.wasHacked = true">');
  }, [...ALLOWED, ...REFUSED]);

  const addresses = (list) => list.map(([, address]) => address).sort();
  await expect.poll(() => [...asked].sort()).toEqual(addresses(ALLOWED));
  await expect
    .poll(() => page.evaluate(() => window.refused.sort()))
    .toEqual([...addresses(REFUSED), 'inline', 'inline']);
  // Still the same afterwards, so none of the others was only slower
  expect([...asked].sort()).toEqual(addresses(ALLOWED));
  expect(await page.evaluate(() => window.wasHacked)).toBe(undefined);
  await context.close();
});
