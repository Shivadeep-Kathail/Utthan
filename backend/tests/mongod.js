/**
 * A temporary MongoDB on this machine, for the tests. It is a replica set
 * because the app uses transactions. Stopping it deletes its files.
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

/** Start it. Returns its port and a function that stops it. */
module.exports = async () => {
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

  const stop = async () => {
    mongod.kill();
    await mongodClosed;
    fs.rmSync(dbPath, { recursive: true, force: true });
  };

  try {
    await startReplicaSet(port, () => mongodError);
  } catch (err) {
    const isMissing = mongodError?.code === 'ENOENT';
    await stop();
    if (!isMissing) throw err;
    throw new Error(
      'mongod was not found. Install MongoDB Community, or set MONGOD_PATH.',
      { cause: err },
    );
  }
  return { port, stop };
};
