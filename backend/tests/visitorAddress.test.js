/**
 * Whom the limits count, on a host with two proxies in front of the server.
 *
 * Each proxy adds the address it was called from to the end of the list. What a
 * visitor writes into it is at the start: "made up, visitor, first proxy". The
 * second proxy is the one that calls us.
 */
process.env.TRUST_PROXY = '2';
process.env.SHOW_VISITOR_ADDRESS = 'true';
process.env.AUTH_RATE_LIMIT_MAX = '3';
process.env.LIVE_CONNECTIONS_MAX = '3';

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

before(() => t.start());
after(t.stop);

const PROXY = '172.70.1.1';
const from = (visitor, madeUp) => ({
  headers: {
    'X-Forwarded-For': [madeUp, visitor, PROXY].filter(Boolean).join(', '),
  },
});

const readAddress = async (options) =>
  (await t.request('GET', '/health/address', options)).data;

describe('the address that counts', () => {
  test('is the one from before our proxies', async () => {
    const { addresses, counted } = await readAddress(from('49.1.1.1'));
    assert.match(addresses[0], /127\.0\.0\.1$/);
    assert.deepEqual(addresses.slice(1), [PROXY, '49.1.1.1']);
    assert.equal(counted, '49.1.1.1');
  });

  test('stays the same, whatever a visitor writes in front of it', async () => {
    for (const madeUp of ['1.2.3.4', '1.2.3.4, 5.6.7.8', PROXY, 'nonsense']) {
      const { counted } = await readAddress(from('49.1.1.1', madeUp));
      assert.equal(counted, '49.1.1.1', madeUp);
    }
  });

  test('is shown only while it is asked for', async () => {
    process.env.SHOW_VISITOR_ADDRESS = '';
    const res = await t.request('GET', '/health/address', from('49.1.1.1'));
    process.env.SHOW_VISITOR_ADDRESS = 'true';
    assert.equal(res.status, 404);
    assert.doesNotMatch(res.text, /49\.1/);
  });
});

test('nobody gets more attempts with a made-up address', async () => {
  const { email } = await t.signUp('Meena');
  const logIn = async (visitor, madeUp, password = 'wrong-password') => {
    const res = await t.request('POST', '/users/login', {
      ...from(visitor, madeUp),
      body: { email, password },
    });
    return res.status;
  };
  assert.deepEqual(
    [
      await logIn('49.1.1.1', '1.1.1.1'),
      await logIn('49.1.1.1', '2.2.2.2'),
      await logIn('49.1.1.1', '3.3.3.3'),
      await logIn('49.1.1.1', '4.4.4.4'),
    ],
    [401, 401, 401, 429],
  );
  // And others don't have to suffer for it
  assert.equal(await logIn('49.1.1.2', undefined, t.PASSWORD), 200);
});

describe('live connections', () => {
  const connect = (...address) => t.connect(null, from(...address));
  const count = () => t.getIo().engine.clientsCount;
  const until = async (isTrue) => {
    const deadline = Date.now() + 5000;
    while (!isTrue()) {
      if (Date.now() > deadline) throw new Error('Waited too long');
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  const closeAll = async (clients) => {
    clients.forEach((client) => client.disconnect());
    await until(() => count() === 0);
  };

  test('each address has so many, and a closed one makes room', async () => {
    const open = [
      await connect('49.2.2.1'),
      await connect('49.2.2.1', '1.1.1.1'),
      await connect('49.2.2.1', '2.2.2.2'),
    ];
    await assert.rejects(connect('49.2.2.1'));
    await assert.rejects(connect('49.2.2.1', '3.3.3.3'), 'made up');
    // Trying again and again doesn't use up places, and others have their own
    open.push(await connect('49.2.2.2'));

    open.shift().disconnect();
    await until(() => count() === 3);
    open.push(await connect('49.2.2.1'));
    await assert.rejects(connect('49.2.2.1'));
    await closeAll(open);
  });

  test('all at the same time are not more', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => connect('49.2.2.3')),
    );
    const open = results.filter(({ status }) => status === 'fulfilled');
    assert.equal(open.length, 3);
    await closeAll(open.map(({ value }) => value));
  });

  test('one that another website asks for takes no place', async () => {
    for (let i = 0; i < 4; i++) {
      const { headers } = from('49.2.2.4');
      const Origin = 'https://evil.example';
      await assert.rejects(
        t.connect(null, { headers: { ...headers, Origin } }),
      );
    }
    await closeAll([await connect('49.2.2.4')]);
  });

  test('a whole IPv6 network counts as one, like in the other limits', async () => {
    const open = [
      await connect('2001:db8:1:1::1'),
      await connect('2001:db8:1:1::2'),
      await connect('2001:db8:1:2::1'),
    ];
    await assert.rejects(connect('2001:db8:1:3::1'));
    open.push(await connect('2001:db8:2:1::1'));
    await closeAll(open);
  });
});
