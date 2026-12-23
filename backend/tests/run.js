/**
 * Test runner: `npm test` (or `npm test -- lifecycle` to run matching files).
 *
 * Starts a temporary MongoDB on this machine, runs every tests/*.test.js file
 * against it, then stops it and deletes its files. It is a replica set because
 * the app uses transactions. config.env is never read, so your real database
 * cannot be reached from here.
 *
 * Needs the `mongod` program. If it isn't on your PATH, set MONGOD_PATH.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

const HOST = '127.0.0.1';

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, HOST, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const startReplicaSet = async (port, hasFailed) => {
  const uri = `mongodb://${HOST}:${port}/admin?directConnection=true`;
  const deadline = Date.now() + 30000;
  let connection;

  while (!connection) {
    if (hasFailed()) throw new Error('mongod stopped while starting.');
    if (Date.now() > deadline) throw new Error('mongod did not start in time.');
    connection = await mongoose
      .createConnection(uri, { serverSelectionTimeoutMS: 500 })
      .asPromise()
      .catch(() => null);
  }

  const admin = connection.db.admin();
  await admin.command({
    replSetInitiate: {
      _id: 'utthan-test',
      members: [{ _id: 0, host: `${HOST}:${port}` }],
    },
  });
  while (!(await admin.command({ hello: 1 })).isWritablePrimary) {
    if (Date.now() > deadline) throw new Error('Replica set did not start.');
    await sleep(100);
  }
  await connection.close();
};

const main = async () => {
  const filter = process.argv[2] || '';
  const files = fs
    .readdirSync(__dirname)
    .filter((name) => name.endsWith('.test.js') && name.includes(filter))
    .map((name) => path.join(__dirname, name));
  if (files.length === 0) throw new Error(`No test files match "${filter}".`);

  const port = await getFreePort();
  const dbPath = fs.mkdtempSync(path.join(os.tmpdir(), 'utthan-test-'));
  let mongodError = null;
  const mongod = spawn(
    process.env.MONGOD_PATH || 'mongod',
    [
      '--dbpath',
      dbPath,
      '--port',
      String(port),
      '--bind_ip',
      HOST,
      '--replSet',
      'utthan-test',
    ],
    { stdio: 'ignore' },
  );
  const mongodClosed = new Promise((resolve) => {
    mongod.once('error', (err) => {
      mongodError = err;
      resolve();
    });
    mongod.once('exit', () => {
      mongodError ??= new Error('mongod exited.');
      resolve();
    });
  });

  let tests;
  const stop = () => tests?.kill();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);

  try {
    await startReplicaSet(port, () => mongodError);
    tests = spawn(process.execPath, ['--test', ...files], {
      stdio: 'inherit',
      env: { ...process.env, TEST_DB_PORT: String(port) },
    });
    return await new Promise((resolve) => {
      tests.once('exit', (code) => resolve(code ?? 1));
    });
  } catch (err) {
    if (mongodError?.code === 'ENOENT') {
      throw new Error(
        'mongod was not found. Install MongoDB Community, or set MONGOD_PATH.',
      );
    }
    throw err;
  } finally {
    mongod.kill();
    await mongodClosed;
    fs.rmSync(dbPath, { recursive: true, force: true });
  }
};

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
