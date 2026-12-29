import { generateKeyPairSync } from 'node:crypto';
import { defineConfig } from 'playwright/test';

/**
 * Browser tests: `npm test`. They use the built website and the real backend
 * with a temporary database, on their own ports, so your running site and your
 * data are not touched.
 *
 * Needs `mongod`, and once: `npx playwright install chromium`.
 */
const API = 'http://localhost:8090';
const WEBSITE = 'http://localhost:8091';
const OUT_DIR = 'node_modules/.browser-tests';

// The tests sign logins like Google does, and the backend checks them. Both get
// this key, and so does every worker, which runs this file again.
process.env.TEST_GOOGLE_KEY ??= generateKeyPairSync('rsa', {
  modulusLength: 2048,
}).privateKey.export({ type: 'pkcs8', format: 'pem' });

export default defineConfig({
  testDir: 'tests',
  outputDir: `${OUT_DIR}/results`,
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: {
    baseURL: WEBSITE,
    // Otherwise the times on the pages depend on the computer
    timezoneId: 'Asia/Kolkata',
    actionTimeout: 10_000,
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      name: 'backend',
      command: 'node tests/browserServer.js 8090',
      cwd: '../backend',
      url: API,
      env: { TEST_FRONTEND_URL: WEBSITE },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      name: 'website',
      command: `npx vite build --outDir ${OUT_DIR}/site --emptyOutDir && npx vite preview --outDir ${OUT_DIR}/site --port 8091 --strictPort --bypass-lock`,
      url: WEBSITE,
      env: {
        VITE_API_BASE_URL: `${API}/api`,
        VITE_RAZORPAY_KEY_ID: 'test-key',
        VITE_SUPPORT_EMAIL: 'support@utthan.example',
      },
    },
  ],
});
