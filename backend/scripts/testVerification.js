/**
 * Check how campaigns get their addresses (slugs).
 *
 *   node scripts/testVerification.js     the same as `npm test -- slugs`
 *
 * The checks are in tests/slugs.test.js. They use a temporary database, which
 * needs the `mongod` program. Your own database is not touched.
 */
const { spawnSync } = require('child_process');
const path = require('path');

const { status } = spawnSync(
  process.execPath,
  [path.join(__dirname, '../tests/run.js'), 'slugs'],
  { stdio: 'inherit' },
);
process.exitCode = status ?? 1;
