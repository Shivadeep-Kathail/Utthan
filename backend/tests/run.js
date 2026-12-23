/**
 * Test runner: `npm test` (or `npm test -- lifecycle` to run matching files).
 *
 * Starts a temporary MongoDB (see mongod.js), runs every tests/*.test.js file
 * against it, then stops it and deletes its files. config.env is never read,
 * so your real database cannot be reached from here.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const startMongod = require('./mongod');

const main = async () => {
  const filter = process.argv[2] || '';
  const files = fs
    .readdirSync(__dirname)
    .filter((name) => name.endsWith('.test.js') && name.includes(filter))
    .map((name) => path.join(__dirname, name));
  if (files.length === 0) throw new Error(`No test files match "${filter}".`);

  const mongod = await startMongod();
  try {
    const tests = spawn(process.execPath, ['--test', ...files], {
      stdio: 'inherit',
      env: { ...process.env, TEST_DB_PORT: String(mongod.port) },
    });
    const stopTests = () => tests.kill();
    process.once('SIGINT', stopTests);
    process.once('SIGTERM', stopTests);
    return await new Promise((resolve) => {
      tests.once('exit', (code) => resolve(code ?? 1));
    });
  } finally {
    await mongod.stop();
  }
};

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
