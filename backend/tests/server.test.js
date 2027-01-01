/**
 * Starts the real server.js in production mode, as a program of its own.
 *
 * It reaches the temporary database through a gate, which can hold back one
 * question of the server, or cut it off. So nothing here depends on being fast.
 */
const { test, before, beforeEach, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const socketClient = require('socket.io-client');
const productionSettings = require('./productionSettings');

const HOST = '127.0.0.1';
const FRONTEND_URL = 'http://localhost:8081';
const SLUG = 'made-up-campaign'; // doesn't exist, so the answer is a 404

const PAGE = '<!doctype html><title>The website</title>';
const site = fs.mkdtempSync(path.join(os.tmpdir(), 'utthan-website-'));
process.once('exit', () => fs.rmSync(site, { recursive: true }));
fs.writeFileSync(path.join(site, 'index.html'), PAGE);

const until = async (isTrue, what, seconds = 15) => {
  const deadline = Date.now() + seconds * 1000;
  while (!(await isTrue())) {
    if (Date.now() > deadline) throw new Error(`Waited too long for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

const listen = async (server, host) => {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
};

const getFreePort = async () => {
  const server = net.createServer();
  const port = await listen(server);
  server.close();
  await once(server, 'close');
  return port;
};

/** The way to the database. Starts open. */
const makeGate = async () => {
  const sockets = new Set();
  const held = [];
  let isCut = false;
  let textToHold = null;
  const gate = {
    /**
     * Hold back what has this text in it. Only that: the server also builds
     * its indexes after it has started, and opens new connections for it.
     */
    hold: (text) => {
      textToHold = text;
    },
    isHolding: () => held.length > 0,
    open: () => {
      textToHold = null;
      isCut = false;
      held.splice(0).forEach(({ chunk, database }) => database.write(chunk));
    },
    cut: () => {
      isCut = true;
      sockets.forEach((socket) => socket.destroy());
    },
  };

  const server = net.createServer((client) => {
    if (isCut) {
      client.destroy();
      return;
    }
    const database = net.connect(Number(process.env.TEST_DB_PORT), HOST);
    for (const socket of [client, database]) {
      sockets.add(socket);
      socket.on('error', () => {}); // it was cut off
      socket.on('close', () => {
        sockets.delete(socket);
        client.destroy();
        database.destroy();
      });
    }
    client.on('data', (chunk) => {
      const isHeld = textToHold !== null && chunk.includes(textToHold);
      if (isHeld) held.push({ chunk, database });
      else database.write(chunk);
    });
    database.on('data', (chunk) => client.write(chunk));
  });
  const port = await listen(server, HOST);
  gate.address = `mongodb://${HOST}:${port}/server_test?directConnection=true`;
  gate.close = () => {
    gate.cut();
    server.close();
  };
  return gate;
};

const running = new Set();

/** Start server.js with these settings and nothing else. */
const run = (settings) => {
  const offline = require.resolve('./offline');
  const child = spawn(process.execPath, ['--require', offline, 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { PATH: process.env.PATH, ...settings },
  });
  running.add(child);
  const server = {
    output: '',
    exitCode: null,
    stop: (signal = 'SIGTERM') => child.kill(signal),
    /** Its exit code, or the signal that ended it. */
    end: async (seconds) => {
      const hasEnded = () => server.exitCode !== null;
      await until(hasEnded, `the end: ${server.output}`, seconds);
      return server.exitCode;
    },
    says: (text) =>
      until(() => server.output.includes(text), `"${text}": ${server.output}`),
  };
  child.once('close', (code, signal) => {
    running.delete(child);
    server.exitCode = code ?? signal;
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (chunk) => {
      server.output += chunk;
    });
  }
  return server;
};

let gate;
before(async () => {
  gate = await makeGate();
});
beforeEach(() => gate.open());
after(() => {
  running.forEach((child) => child.kill('SIGKILL'));
  gate.close();
});

const start = async (changes) => {
  const port = await getFreePort();
  const server = run(
    productionSettings({
      PORT: String(port),
      FRONTEND_URL,
      WEBSITE_DIR: site,
      DATABASE: gate.address,
      ...changes,
    }),
  );
  server.address = `http://${HOST}:${port}`;
  server.isRefusing = () =>
    fetch(`${server.address}/api/health`).then(
      () => false,
      (err) => err.cause.code === 'ECONNREFUSED',
    );
  server.getHealth = async () => {
    const res = await fetch(`${server.address}/api/health`);
    return { status: res.status, ...(await res.json()).data };
  };
  return server;
};

/** One connection, like a browser that keeps it for its next request. */
const openConnection = async (server) => {
  const socket = net.connect(new URL(server.address).port, HOST);
  const connection = {
    answers: '',
    isClosed: false,
    ask: (path) => socket.write(`GET ${path} HTTP/1.1\r\nHost: x\r\n\r\n`),
    statuses: () => connection.answers.match(/(?<=HTTP\/1\.1 )\d+/g) ?? [],
    /** Until it has this many answers. */
    hasAnswers: (count) =>
      until(() => connection.statuses().length === count, 'an answer'),
    end: () => socket.destroy(),
  };
  socket.on('data', (chunk) => {
    connection.answers += chunk;
  });
  socket.on('error', () => {}); // the server has ended
  socket.once('close', () => {
    connection.isClosed = true;
  });
  await once(socket, 'connect');
  return connection;
};

describe('starting', () => {
  test('"npm start" needs nothing that is only for development', () => {
    const { scripts } = require('../package.json');
    assert.equal(scripts.start, 'node server.js');
  });

  // If config.env was read, less would be missing on your own computer. The
  // wrong key makes sure that this can't start even then
  test('production settings only come from the environment', async () => {
    const server = run({
      NODE_ENV: 'production',
      RAZORPAY_KEY_ID: 'rzp_live_wrong',
    });
    assert.equal(await server.end(), 1);
    // Whether there is a DATABASE_PWD only matters once there is a DATABASE
    const others = ['NODE_ENV', 'RAZORPAY_KEY_ID', 'DATABASE_PWD'];
    // These are only needed without the first one, so they are all in one line
    const smtp = [
      'EMAIL_HOST',
      'EMAIL_PORT',
      'EMAIL_USERNAME',
      'EMAIL_PASSWORD',
    ];
    const line = `Missing setting: BREVO_API_KEY, or all of ${smtp.join(', ')}`;
    assert.ok(server.output.split('\n').includes(line), server.output);
    others.push(...smtp);
    for (const name of Object.keys(productionSettings())) {
      if (others.includes(name)) continue;
      assert.match(server.output, new RegExp(`Missing setting: ${name}$`, 'm'));
    }
  });

  test('it says what is wrong, but never the value', async () => {
    const wrong = {
      FRONTEND_URL: 'http://wrong.example',
      TRUST_PROXY: 'wrong-number',
      DATABASE: 'mongodb://site:wrong-inside@wrong.example',
      JWT_SECRET_KEY: 'wrong-secret',
      JWT_EXPIRY: 'wrong-expiry',
      JWT_COOKIE_EXPIRY: 'wrong-days',
      RAZORPAY_KEY_ID: 'rzp_live_wrong',
    };
    const settings = productionSettings(wrong);
    const server = run(settings);
    assert.equal(await server.end(), 1);
    for (const name of Object.keys(wrong)) {
      assert.match(server.output, new RegExp(`^${name} must|^${name} is`, 'm'));
    }
    assert.doesNotMatch(server.output, /wrong|made-up/);
  });

  test('nobody gets an answer before the database is there', async () => {
    gate.hold(''); // everything
    const server = await start();
    await until(gate.isHolding, 'the first question to the database');
    assert.equal(await server.isRefusing(), true);

    gate.open();
    await server.says('is running on port');
    assert.deepEqual(await server.getHealth(), {
      status: 200,
      database: 'connected',
    });
    server.stop();
    assert.equal(await server.end(), 0);
  });

  test('without the database it ends and says why', async () => {
    const port = await getFreePort(); // where nothing is
    const server = await start({
      DATABASE: `mongodb://site:<PASSWORD>@${HOST}:${port}/x?serverSelectionTimeoutMS=100`,
    });
    assert.equal(await server.end(), 1);
    assert.match(server.output, /can't start[^]*ECONNREFUSED/);
    assert.doesNotMatch(server.output, /made-up|running/);
  });

  test('so it does when the website is not built', async () => {
    const empty = path.join(site, 'empty');
    const server = await start({ WEBSITE_DIR: empty });
    assert.equal(await server.end(), 1);
    assert.match(server.output, /can't start[^]*npm run build/);
    assert.doesNotMatch(server.output, /made-up|running/);
  });

  test('so it does when the port is taken', async () => {
    const other = net.createServer();
    const PORT = String(await listen(other));
    const server = await start({ PORT });
    assert.equal(await server.end(), 1);
    assert.match(server.output, /can't start[^]*EADDRINUSE/);
    assert.doesNotMatch(server.output, /running/);
    other.close();
  });
});

describe('running', () => {
  test('pages, the API and a login work on one address', async () => {
    const server = await start({ TRUST_PROXY: '1' });
    await server.says('is running on port');
    const page = await fetch(`${server.address}/campaigns/books`);
    assert.equal(page.status, 200);
    assert.equal(await page.text(), PAGE);

    const send = async (method, address, options) => {
      const res = await fetch(`${server.address}/api${address}`, {
        method,
        ...options,
      });
      const [cookie] = res.headers.getSetCookie();
      const [value, ...rest] = cookie.split('; ');
      // When it ends is different for each of them
      const names = rest.filter((one) => !one.startsWith('Expires='));
      return { status: res.status, value, options: names.sort() };
    };
    const signUp = await send('POST', '/users/signup', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Asha',
        email: 'asha@example.com',
        password: 'Password123',
        passwordConfirm: 'Password123',
      }),
    });
    assert.equal(signUp.status, 201);
    assert.match(signUp.value, /^jwt=.{20}/);
    // Never without encryption, and not when another website sends something
    const options = ['HttpOnly', 'Path=/', 'SameSite=Lax', 'Secure'];
    assert.deepEqual(signUp.options, options);

    // With other options, the browser would keep the login
    const headers = {
      Cookie: signUp.value,
      'Content-Type': 'application/json',
    };
    const body = JSON.stringify({ password: 'Password123' });
    for (const [method, address] of [
      ['POST', '/users/logout'],
      ['DELETE', '/users/deleteMe'],
    ]) {
      const ended = await send(method, address, { headers, body });
      assert.equal(ended.value, 'jwt=', address);
      assert.deepEqual(ended.options, options, address);
    }

    // How it finds the address of a visitor isn't for everybody
    const res = await fetch(`${server.address}/api/health/address`);
    assert.equal(res.status, 404);

    // Without a setting, a visitor has 30 address searches. This one has no text
    const search = await fetch(`${server.address}/api/places/search`, {
      method: 'POST',
    });
    assert.equal(search.status, 400);
    assert.equal(search.headers.get('x-ratelimit-limit'), '30');

    // The log has a line of JSON for each, without who and what it was
    await server.says('/places/search"');
    const lines = server.output.split('\n').filter((line) => line[0] === '{');
    assert.deepEqual(
      lines.map((line) => {
        const { level, method, route, status } = JSON.parse(line);
        return [level, method, route, status].join(' ');
      }),
      [
        'info GET page 200',
        'info POST /api/users/signup 201',
        'info POST /api/users/logout 200',
        'info DELETE /api/users/deleteMe 204',
        'info POST /api/places/search 400',
      ],
    );
    const id = page.headers.get('x-request-id');
    assert.equal(JSON.parse(lines[0]).request, id);
    assert.doesNotMatch(server.output, /books|asha|jwt|127\.0\.0\.1/i);
    server.stop();
    assert.equal(await server.end(), 0);
  });

  test('health says when the database is gone, and when it is back', async () => {
    const server = await start({ RATE_LIMIT_MAX: '1' });
    await server.says('is running on port');
    const is = (database) => async () =>
      (await server.getHealth()).database === database;

    gate.cut();
    await until(is('disconnected'), 'the end of the connection');
    // Otherwise the hosting service would take the whole site away
    assert.equal((await server.getHealth()).status, 200);
    gate.open();
    await until(is('connected'), 'the new connection');

    server.stop();
    assert.equal(await server.end(), 0);
  });
});

// Takes 7 seconds. Node itself closes an idle connection after 5, and one more.
// What a proxy sends at that moment would be lost
test('a connection that was idle for a while still answers', async () => {
  const server = await start();
  await server.says('is running on port');
  const connection = await openConnection(server);
  connection.ask('/api/health');
  await connection.hasAnswers(1);

  await new Promise((resolve) => setTimeout(resolve, 7000));
  assert.equal(connection.isClosed, false);
  connection.ask('/api/health');
  await connection.hasAnswers(2);
  assert.deepEqual(connection.statuses(), ['200', '200']);
  // This is how long a proxy may count on it
  assert.match(connection.answers, /^Keep-Alive: timeout=120\r$/m);
  connection.end();
});

describe('stopping', () => {
  // Otherwise it would take two minutes, and be ended by force after 20 seconds
  for (const [what, prepare] of Object.entries({
    'is idle': async (connection) => {
      connection.ask('/api/health');
      await connection.hasAnswers(1);
    },
    // Browsers open some in reserve. The server has it when it answers the next
    'was never used': (connection, server) => server.getHealth(),
  })) {
    test(`does not wait for a connection that ${what}`, async () => {
      const server = await start();
      await server.says('is running on port');
      const connection = await openConnection(server);
      await prepare(connection, server);
      server.stop();
      assert.equal(await server.end(5), 0);
      assert.match(server.output, /Stopped\.\s*$/);
    });
  }

  test('does not wait for a connection that gets its last answer', async () => {
    const server = await start();
    await server.says('is running on port');
    const connection = await openConnection(server);
    gate.hold(SLUG);
    connection.ask(`/api/campaign/${SLUG}`);
    await until(gate.isHolding, 'the request');
    server.stop();
    await until(server.isRefusing, 'the end of new connections');

    gate.open();
    assert.equal(await server.end(5), 0);
    assert.deepEqual(connection.statuses(), ['404']);
  });

  test('finishes what was started, and accepts nothing new', async () => {
    const server = await start();
    await server.says('is running on port');
    const page = socketClient(server.address, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: { Origin: FRONTEND_URL },
    });
    await once(page, 'connect');
    const disconnected = once(page, 'disconnect');

    // One connection, like a browser that keeps it for its next request
    const browser = net.connect(new URL(server.address).port, HOST);
    const ask = (path) =>
      browser.write(`GET ${path} HTTP/1.1\r\nHost: x\r\n\r\n`);
    let answers = '';
    browser.on('data', (chunk) => {
      answers += chunk;
    });
    const isClosed = once(browser, 'close');

    gate.hold(SLUG);
    ask(`/api/campaign/${SLUG}`);
    await until(gate.isHolding, 'the request');
    server.stop();

    // For any other reason, the page would not connect again by itself
    assert.equal((await disconnected)[0], 'transport close');
    await until(server.isRefusing, 'the end of new connections');
    ask('/api/health');
    assert.equal(server.exitCode, null);

    gate.open();
    await isClosed;
    assert.deepEqual(answers.match(/HTTP\/1\.1 \d+/g), [
      'HTTP/1.1 404',
      'HTTP/1.1 503',
    ]);
    assert.equal(await server.end(), 0);
    assert.match(server.output, /Stopped\.\s*$/);
  });

  test('Ctrl+C does the same, and a second one ends it at once', async () => {
    const server = await start();
    await server.says('is running on port');
    gate.hold(SLUG);
    const answer = fetch(`${server.address}/api/campaign/${SLUG}`);
    await until(gate.isHolding, 'the request');

    server.stop('SIGINT');
    await server.says('Stopping');
    server.stop('SIGINT');
    await assert.rejects(answer);
    assert.equal(await server.end(), 'SIGINT');
  });

  // Takes 20 seconds, because that is what it is about
  test('it ends anyway when something never finishes', async () => {
    const server = await start();
    await server.says('is running on port');
    gate.hold(SLUG);
    const answer = fetch(`${server.address}/api/campaign/${SLUG}`);
    await until(gate.isHolding, 'the request');
    const stoppedAt = Date.now();
    server.stop();

    await assert.rejects(answer);
    assert.equal(await server.end(), 1);
    // The hosting service would end it after 30
    assert.ok(Date.now() - stoppedAt < 28_000);
    assert.match(server.output, /before everything was finished/);
  });
});
