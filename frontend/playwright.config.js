import { generateKeyPairSync } from 'node:crypto';
import path from 'node:path';
import { defineConfig } from 'playwright/test';

/**
 * Browser tests: `npm test`. They use the built website and the real backend
 * with a temporary database, on their own ports, so your running site and your
 * data are not touched.
 *
 * Like in production, the backend delivers the website too, with the rules for
 * what the browser may load. A test fails when a page needs anything else.
 * Photos go to a stand-in for Cloudinary there. Only localDevelopment.spec.js
 * has two ports and keeps photos in a folder, like `npm run dev`.
 *
 * Needs `mongod`, and once: `npx playwright install chromium`.
 */
const WEBSITE = 'http://localhost:8090';
const LOCAL_API = 'http://localhost:8092';
const LOCAL_WEBSITE = 'http://localhost:8093';
const OUT_DIR = 'node_modules/.browser-tests';
const LOCAL_TESTS = /localDevelopment\.spec\.js/;

// In UTC like Render and GitHub, whatever the clock of your computer says. Then a
// test that forgets about India's time also fails on a computer in India. Every
// worker runs this file again too. For another zone: `TZ=Pacific/Kiritimati npm test`
process.env.TZ ??= 'UTC';

// The tests sign logins like Google does, and the backend checks them. Both get
// this key, and so does every worker, which runs this file again.
process.env.TEST_GOOGLE_KEY ??= generateKeyPairSync('rsa', {
  modulusLength: 2048,
}).privateKey.export({ type: 'pkcs8', format: 'pem' });

// They count more than those in .env
const SETTINGS = {
  VITE_RAZORPAY_KEY_ID: 'test-key',
  VITE_SUPPORT_EMAIL: 'support@utthan.example',
  // Like on the public demo, so all other tests also show that the note is in
  // nobody's way. The local website has none
  VITE_DEMO_NOTE: 'true',
};

// "exec", so that the signal to stop reaches the server and not the shell
const startBackend = (port) => `exec node ../backend/tests/browserServer.js ${port}`;
const gracefulShutdown = { signal: 'SIGTERM', timeout: 10_000 };

export default defineConfig({
  testDir: 'tests',
  outputDir: `${OUT_DIR}/results`,
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: {
    // Otherwise the times on the pages depend on the computer
    timezoneId: 'Asia/Kolkata',
    actionTimeout: 10_000,
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'website', testIgnore: LOCAL_TESTS, use: { baseURL: WEBSITE } },
    { name: 'local', testMatch: LOCAL_TESTS, use: { baseURL: LOCAL_WEBSITE } },
  ],
  webServer: [
    {
      name: 'website',
      command: `npx vite build --outDir ${OUT_DIR}/site --emptyOutDir && ${startBackend(8090)}`,
      url: WEBSITE,
      env: {
        ...SETTINGS,
        TZ: 'UTC',
        TEST_FRONTEND_URL: WEBSITE,
        TEST_CLOUDINARY: 'yes',
        TEST_WEBSITE_DIR: path.resolve(import.meta.dirname, OUT_DIR, 'site'),
      },
      gracefulShutdown,
    },
    {
      name: 'local backend',
      command: startBackend(8092),
      url: LOCAL_API,
      env: { TZ: 'UTC', TEST_FRONTEND_URL: LOCAL_WEBSITE },
      gracefulShutdown,
    },
    {
      name: 'local website',
      command: 'exec npx vite --config tests/localDevelopment.vite.js --port 8093 --strictPort --bypass-lock',
      url: LOCAL_WEBSITE,
      env: { ...SETTINGS, VITE_API_BASE_URL: `${LOCAL_API}/api`, VITE_DEMO_NOTE: '' },
    },
  ],
});
