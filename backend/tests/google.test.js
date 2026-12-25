const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const fakeGoogle = require('./fakeGoogle');
const t = require('./helpers');

const NEW_PASSWORD = 'NewPassword456';

/** Somebody with a Google account. Gmail, unless `email` says otherwise. */
const makePerson = (name, fields = {}) => ({
  sub: crypto.randomInt(1e14).toString(),
  email: `${name.toLowerCase()}@gmail.com`,
  name,
  ...fields,
});

const send = (body) => t.request('POST', '/users/google', { body });
const logIn = (person, password) =>
  send({ credential: t.google.signLogin(person), password });
const me = (as) => t.request('GET', '/users/me', { as });
const sessionOf = (res) => ({ token: t.readToken(res) });
const countUsers = () => t.User.countDocuments();

const setPassword = async (email, password = NEW_PASSWORD) => {
  t.emails.length = 0;
  await t.request('POST', '/users/forgotPassword', { body: { email } });
  const { message } = await t.emailTo(email);
  const [, token] = message.match(/reset-password\/(\w+)/);
  const res = await t.request('PATCH', `/users/resetPassword/${token}`, {
    body: { password, passwordConfirm: password },
  });
  assert.equal(res.status, 200, res.text);
  return res;
};

/** Refused, without a login and without an account made on the way. */
const expectRefused = (res, status, message) => {
  assert.equal(res.status, status, res.text);
  assert.match(res.json.message, message);
  assert.equal(t.readToken(res), undefined);
};

before(() => t.start());
after(t.stop);

describe('somebody new', () => {
  test('gets an account without a password, and the same one later', async () => {
    const asha = makePerson('Asha', { email: 'Asha.K@Gmail.com' });
    const first = await logIn(asha);
    assert.equal(first.status, 201, first.text);
    const { user } = first.data;
    assert.equal(user.name, 'Asha');
    assert.equal(user.email, 'asha.k@gmail.com');
    assert.equal(user.role, 'user');
    assert.equal(user.googleOnly, true);
    assert.equal((await me(sessionOf(first))).data.user._id, user._id);

    const again = await logIn(asha);
    assert.equal(again.status, 200, again.text);
    assert.equal(again.data.user._id, user._id);
    assert.equal((await me(sessionOf(again))).status, 200);
  });

  test('keeps their account when their Google address changes', async () => {
    const bina = makePerson('Bina');
    const { user } = (await logIn(bina)).data;
    const moved = await logIn({ ...bina, email: 'bina.new@gmail.com' });
    assert.equal(moved.status, 200, moved.text);
    assert.equal(moved.data.user._id, user._id);
    assert.equal(moved.data.user.email, bina.email);

    // Whoever gets the old address at Google is someone else
    expectRefused(
      await logIn(makePerson('Another', { email: bina.email })),
      409,
      /already an Utthan account/,
    );
  });

  test('gets one account when they click twice', async () => {
    const chitra = makePerson('Chitra');
    const results = await Promise.all([1, 2, 3].map(() => logIn(chitra)));
    assert.deepEqual(
      results.map((res) => res.status).sort(),
      [200, 200, 201],
      results.map((res) => res.text).join('\n'),
    );
    assert.equal(await t.User.countDocuments({ email: chitra.email }), 1);
  });

  test('gets one account when the first click is a moment ahead', async () => {
    const devika = makePerson('Devika');
    const { create } = t.User;
    let first;
    t.User.create = async (...args) => {
      t.User.create = create;
      first = await logIn(devika);
      return create.apply(t.User, args);
    };
    try {
      const second = await logIn(devika);
      assert.equal(first.status, 201, first.text);
      assert.equal(second.status, 200, second.text);
      assert.equal(second.data.user._id, first.data.user._id);
    } finally {
      t.User.create = create;
    }
  });

  test('can have any name at Google, or none', async () => {
    const nameOf = async (name) => {
      const person = makePerson(`P${crypto.randomInt(1e9)}`, { name });
      const res = await logIn(person);
      assert.equal(res.status, 201, res.text);
      return [res.data.user.name, person.email.split('@')[0]];
    };
    const [none, address] = await nameOf(undefined);
    assert.equal(none, address);
    assert.equal((await nameOf('आशा'))[0], 'आशा');
    assert.equal((await nameOf('x'.repeat(150)))[0], 'x'.repeat(100));
  });

  test('does not get into the account that is open in the browser', async () => {
    for (const role of ['user', 'moderator', 'admin']) {
      const as = await t.makeUser(role);
      const person = makePerson(`New.${role}`);
      const res = await t.request('POST', '/users/google', {
        as,
        body: { credential: t.google.signLogin(person) },
      });
      assert.equal(res.status, 201, res.text);
      assert.equal(res.data.user.role, 'user');
      assert.notEqual(res.data.user._id, as.id);
      assert.equal(
        (await me(sessionOf(res))).data.user.email,
        person.email.toLowerCase(),
      );
      const opened = await t.User.findById(as.id).select('+googleId');
      assert.equal(opened.googleId, undefined);
    }
  });

  test('cannot choose anything else about the account', async () => {
    const res = await send({
      credential: t.google.signLogin(makePerson('Divya')),
      role: 'admin',
      name: 'Someone else',
      email: 'someone.else@gmail.com',
    });
    assert.equal(res.status, 201, res.text);
    const { role, name, email } = res.data.user;
    assert.deepEqual([role, name, email], ['user', 'Divya', 'divya@gmail.com']);
  });
});

describe('somebody with a password', () => {
  test('enters it once, and can then use both', async () => {
    const user = await t.signUp('Esha', { email: 'Esha@Gmail.com' });
    const esha = makePerson('Esha');
    for (const password of [undefined, '', null, { a: 1 }]) {
      const asked = await logIn(esha, password);
      expectRefused(asked, 409, /account for esha@gmail\.com.*password once/);
    }
    expectRefused(await logIn(esha, 'wrong-password'), 403, /incorrect/);
    expectRefused(await logIn(esha), 409, /password once/);

    const connected = await logIn(esha, t.PASSWORD);
    assert.equal(connected.status, 200, connected.text);
    assert.equal(connected.data.user._id, user.id);
    assert.equal(connected.data.user.googleOnly, undefined);
    assert.equal((await me(sessionOf(connected))).status, 200);

    assert.equal((await logIn(esha)).status, 200);
    assert.equal((await t.login('esha@gmail.com')).status, 200);
    assert.equal((await me(user)).status, 200, 'other sessions stay');
  });

  // We don't check at signup whose address it is
  test('keeps out whoever used their address before them', async () => {
    const farah = makePerson('Farah');
    const stranger = await t.signUp('Stranger', { email: farah.email });
    expectRefused(await logIn(farah), 409, /password once/);

    await setPassword(farah.email);
    assert.equal((await me(stranger)).status, 401);
    assert.equal((await t.login(farah.email)).status, 401);
    assert.equal((await logIn(farah, NEW_PASSWORD)).status, 200);
    assert.equal((await logIn(farah)).status, 200);
  });

  test('is not connected when the password changes at that moment', async () => {
    const user = await t.signUp('Gauri', { email: 'gauri@gmail.com' });
    const { correctPassword } = t.User.prototype;
    t.User.prototype.correctPassword = async function (...args) {
      const isCorrect = await correctPassword.apply(this, args);
      await t.User.updateOne({ _id: user.id }, { password: 'another-hash' });
      return isCorrect;
    };
    try {
      expectRefused(
        await logIn(makePerson('Gauri'), t.PASSWORD),
        403,
        /incorrect/,
      );
    } finally {
      t.User.prototype.correctPassword = correctPassword;
    }
    const saved = await t.User.findById(user.id).select('+googleId');
    assert.equal(saved.googleId, undefined);
  });
});

describe('an account without a password', () => {
  test('cannot be opened with one, until they set it by email', async () => {
    const hema = makePerson('Hema');
    const first = await logIn(hema);
    for (const password of ['x', 'undefined', 'null', t.PASSWORD]) {
      expectRefused(
        await t.login(hema.email, password),
        401,
        /Incorrect email or password/,
      );
    }
    const changed = await t.request('PATCH', '/users/updatePassword', {
      as: sessionOf(first),
      body: {
        passwordCurrent: 'x',
        password: NEW_PASSWORD,
        passwordConfirm: NEW_PASSWORD,
      },
    });
    assert.equal(changed.status, 403, changed.text);

    const { user } = (await setPassword(hema.email)).data;
    assert.equal(user.googleOnly, undefined);
    assert.equal((await t.login(hema.email, NEW_PASSWORD)).status, 200);
    assert.equal((await logIn(hema)).status, 200);
  });

  test('can change its name and phone number', async () => {
    const as = sessionOf(await logIn(makePerson('Indu')));
    const res = await t.request('PATCH', '/users/updateMe', {
      as,
      body: { name: 'Indu B', phone: 9876543210 },
    });
    assert.equal(res.status, 200, res.text);
    assert.equal(res.data.user.googleOnly, true);
  });
});

// Google only knows that an address like this belonged to somebody once
describe('an address that Google does not run', () => {
  const stillConnected = async (person) => {
    assert.equal((await logIn(person)).status, 201);
    await setPassword(person.email.toLowerCase());
    return (await logIn(person)).status === 200;
  };

  test('belongs to whoever can read its email', async () => {
    const before = makePerson('Before', { email: 'info@example.org' });
    assert.equal(await stillConnected(before), false);
    expectRefused(await logIn(before), 409, /password once/);
    // The same person only has to connect it again
    assert.equal((await logIn(before, NEW_PASSWORD)).status, 200);
    assert.equal((await logIn(before)).status, 200);
  });

  test('is not one of Gmail, a company or a school', async () => {
    const student = { email: 'jaya@school.example', hd: 'school.example' };
    assert.equal(await stillConnected(makePerson('Jaya', student)), true);
    assert.equal(await stillConnected(makePerson('Kavya')), true);
    const capitals = { email: 'KIRAN@GMAIL.COM' };
    assert.equal(await stillConnected(makePerson('Kiran', capitals)), true);
    const lookalike = { email: 'x@notgmail.com' };
    assert.equal(await stillConnected(makePerson('X', lookalike)), false);
  });
});

describe('a deactivated account', () => {
  test('stays closed, and opens again when it is recovered', async () => {
    const lata = makePerson('Lata');
    const as = sessionOf(await logIn(lata));
    await t.signUp('Mira', { email: 'mira@gmail.com' });
    const mira = makePerson('Mira');
    await t.request('DELETE', '/users/deleteMe', { as });
    await t.User.updateOne({ email: mira.email }, { isDeleted: true });

    const count = await countUsers();
    expectRefused(await logIn(lata), 403, /has been deactivated/);
    expectRefused(await logIn(mira), 403, /has been deactivated/);
    expectRefused(await logIn(mira, t.PASSWORD), 403, /has been deactivated/);
    assert.equal(await countUsers(), count);

    await t.User.updateOne({ email: lata.email }, { isDeleted: false });
    assert.equal((await logIn(lata)).status, 200);
  });
});

describe('a login that is not from Google, or not for us', () => {
  const now = () => Math.floor(Date.now() / 1000);
  const HOUR = 60 * 60;
  const victim = makePerson('Nandini');

  const encode = (part) =>
    Buffer.from(JSON.stringify(part)).toString('base64url');
  const tampered = () => {
    const [head, , signature] = t.google
      .signLogin(makePerson('Attacker'))
      .split('.');
    const body = { ...jwt.decode(t.google.signLogin(victim)) };
    return [head, encode(body), signature].join('.');
  };
  const unsigned = () => {
    const body = jwt.decode(t.google.signLogin(victim));
    return `${encode({ alg: 'none', kid: 'test-google-key' })}.${encode(body)}.`;
  };
  // Our public key is no secret, so it must not work as a password
  const signedWithPublicKey = () => {
    const body = jwt.decode(t.google.signLogin(victim));
    const text = `${encode({ alg: 'HS256', kid: 'test-google-key' })}.${encode(body)}`;
    const signature = crypto
      .createHmac('sha256', fakeGoogle.publicKey)
      .update(text)
      .digest('base64url');
    return `${text}.${signature}`;
  };

  const LOGINS = {
    'signed by someone else': () =>
      t.google.signLogin(victim, { key: fakeGoogle.makeKey() }),
    'signed with an unknown key': () =>
      t.google.signLogin(victim, { keyid: 'unknown' }),
    changed: tampered,
    'not signed': unsigned,
    'signed with the public key': signedWithPublicKey,
    'for another website': () =>
      t.google.signLogin({
        ...victim,
        aud: 'other.apps.googleusercontent.com',
      }),
    'from another service': () =>
      t.google.signLogin({ ...victim, iss: 'https://accounts.example.com' }),
    'too old': () =>
      t.google.signLogin({
        ...victim,
        iat: now() - 2 * HOUR,
        exp: now() - HOUR,
      }),
    'from the future': () =>
      t.google.signLogin({
        ...victim,
        iat: now() + HOUR,
        exp: now() + 2 * HOUR,
      }),
    'with an address that was not checked': () =>
      t.google.signLogin({ ...victim, email_verified: false }),
    'without an address': () =>
      t.google.signLogin({ ...victim, email: undefined }),
    'without a person': () => t.google.signLogin({ ...victim, sub: undefined }),
    'our own login token': () =>
      jwt.sign({ id: 'x' }, process.env.JWT_SECRET_KEY),
    nonsense: () => 'nonsense',
    empty: () => '',
    missing: () => undefined,
    'not text': () => ({ a: 1 }),
  };

  for (const [name, make] of Object.entries(LOGINS)) {
    test(`is refused: ${name}`, async (ctx) => {
      const log = ctx.mock.method(console, 'error', () => {});
      const count = await countUsers();
      expectRefused(await send({ credential: make() }), 401, /did not work/);
      assert.equal(await countUsers(), count);

      const logged = log.mock.calls.flatMap((c) => c.arguments).join(' ');
      assert.doesNotMatch(logged, /nandini|eyJ/i, 'the log has private data');
    });
  }

  test('is refused without a body', async () => {
    expectRefused(await t.request('POST', '/users/google'), 401, /not work/);
  });
});

describe('when Google cannot be used', () => {
  test('because its keys cannot be loaded, it says so', async (ctx) => {
    const log = ctx.mock.method(console, 'error', () => {});
    const { sendKeys } = t.google;
    const olga = makePerson('Olga');
    t.google.sendKeys = async () => {
      throw new Error('Failed to retrieve verification certificates: down');
    };
    try {
      expectRefused(await logIn(olga), 503, /use your email and password/);
    } finally {
      t.google.sendKeys = sendKeys;
    }
    assert.match(log.mock.calls[0].arguments.join(' '), /certificates: down/);
    assert.equal((await logIn(olga)).status, 201);
  });

  test('because it is not set up, the website can tell', async () => {
    const clientId = async () =>
      (await t.request('GET', '/users/google')).data.clientId;
    assert.equal(await clientId(), fakeGoogle.CLIENT_ID);

    const parul = makePerson('Parul');
    for (const value of ['', '  ']) {
      process.env.GOOGLE_CLIENT_ID = value;
      try {
        assert.equal(await clientId(), null);
        expectRefused(await logIn(parul), 503, /not available/);
        // A login for no website in particular
        expectRefused(await logIn({ ...parul, aud: value }), 503, /available/);
      } finally {
        process.env.GOOGLE_CLIENT_ID = fakeGoogle.CLIENT_ID;
      }
    }
  });
});

test('responses never show what we keep from Google', async () => {
  const rani = makePerson('Rani');
  const first = await logIn(rani);
  const as = sessionOf(first);
  const admin = await t.makeUser('admin');
  const { _id } = first.data.user;
  for (const res of [
    first,
    await me(as),
    await t.request('PATCH', '/users/updateMe', { as, body: { name: 'R' } }),
    await setPassword(rani.email),
    await logIn(rani),
    await t.request('GET', '/admin/users', { as: admin }),
    await t.request('GET', `/admin/users/${_id}`, { as: admin }),
  ]) {
    assert.ok(res.status < 300, res.text);
    assert.ok(res.text.includes(rani.email));
    assert.doesNotMatch(res.text, /googleId|isGoogleMailbox|password|"token"/i);
    assert.ok(!res.text.includes(rani.sub));
  }
});
