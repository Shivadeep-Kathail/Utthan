const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { findProblems, getDatabase } = require('../config/settings');
const productionSettings = require('./productionSettings');

const problemsWith = (changes) => findProblems(productionSettings(changes));

describe('settings for production', () => {
  test('nothing is wrong when they are complete', () => {
    assert.deepEqual(problemsWith({}), []);
  });

  for (const name of Object.keys(productionSettings())) {
    if (name === 'NODE_ENV') continue; // is what makes it production
    test(`without ${name}, only that one is named`, () => {
      for (const nothing of [undefined, '', '  ']) {
        assert.deepEqual(problemsWith({ [name]: nothing }), [
          `Missing setting: ${name}`,
        ]);
      }
    });
  }

  test('all that are missing are named at once', () => {
    const problems = problemsWith({ DATABASE: '', JWT_SECRET_KEY: '' });
    assert.deepEqual(problems, [
      'Missing setting: DATABASE',
      'Missing setting: JWT_SECRET_KEY',
    ]);
  });

  test('the database password can also be in the address', () => {
    const DATABASE = 'mongodb+srv://site:inside@cluster.example/utthan';
    assert.deepEqual(problemsWith({ DATABASE, DATABASE_PWD: '' }), []);
  });

  const WRONG = {
    FRONTEND_URL: [
      'utthan.example',
      'http://utthan.example',
      'https://utthan.example/home',
      'https://utthan.example?a=b',
      'https://Utthan.example',
      'ftp://localhost',
      'http://localhost.example',
    ],
    DATABASE: [
      'cluster.example/utthan',
      'https://cluster.example/utthan',
      'mongodb+srv://site:secret@cluster.example',
      'mongodb+srv://site:secret@cluster.example/',
      'mongodb+srv://site:secret@cluster.example/?w=majority',
    ],
    TRUST_PROXY: ['true', '-1', '1.5', '10.0.0.0/8', 'loopback'],
    JWT_SECRET_KEY: ['a'.repeat(31)],
    JWT_EXPIRY: ['30', '0d', 'd', 'soon', '30 fish'],
    JWT_COOKIE_EXPIRY: ['30d', '0', '-1', 'soon'],
    RAZORPAY_KEY_ID: ['rzp_live_madeup', 'madeup'],
  };
  for (const [name, values] of Object.entries(WRONG)) {
    test(`a ${name} that can't work is refused, without repeating it`, () => {
      for (const value of values) {
        const problems = problemsWith({ [name]: value });
        assert.equal(problems.length, 1, value);
        assert.ok(problems[0].startsWith(`${name} `), problems[0]);
        // "30d" is also the example of how to write it
        if (value.length > 4) assert.ok(!problems[0].includes(value), value);
      }
    });
  }

  test('these are fine', () => {
    for (const changes of [
      { FRONTEND_URL: 'https://utthan.example/' },
      { FRONTEND_URL: 'http://localhost:8081' },
      { FRONTEND_URL: 'http://127.0.0.1:8081' },
      { DATABASE: 'mongodb://127.0.0.1:27018/utthan' },
      { DATABASE: 'mongodb://a.example:1,b.example:2/utthan?replicaSet=x' },
      { TRUST_PROXY: '0' },
      { JWT_SECRET_KEY: 'a'.repeat(32) },
      { JWT_EXPIRY: '12h' },
    ]) {
      assert.deepEqual(problemsWith(changes), [], JSON.stringify(changes));
    }
  });
});

describe('the address of the database', () => {
  test('gets its password, whatever characters it has', () => {
    const DATABASE = 'mongodb://site:<PASSWORD>@localhost/utthan';
    for (const DATABASE_PWD of ['simple', "a$&b$'c$$"]) {
      assert.equal(
        getDatabase({ DATABASE, DATABASE_PWD }),
        `mongodb://site:${DATABASE_PWD}@localhost/utthan`,
      );
    }
  });

  test('is also needed outside of production', () => {
    assert.throws(() => getDatabase({}), /^Error: Missing setting: DATABASE$/);
  });
});
