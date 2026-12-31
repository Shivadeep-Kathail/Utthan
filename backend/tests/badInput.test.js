const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

let user, admin;

before(async () => {
  await t.start();
  [user, admin] = await Promise.all([t.makeUser(), t.makeUser('admin')]);
});
after(t.stop);

/**
 * Every endpoint that reads something, with values of every wrong kind in
 * every field. Whatever comes back, it must never be a server error.
 */
describe('bad input never causes a server error', () => {
  const VALUES = [
    null,
    true,
    -1,
    1e308,
    '',
    ' ',
    'text',
    '\u0000',
    '\ud800',
    'गरीब',
    '99999999999999999999',
    [],
    [null],
    [[]],
    {},
    { a: 1 },
    { toString: 1 },
    { length: -1 },
  ];
  const id = '64b000000000000000000000';

  const ENDPOINTS = (campaign, goods) => [
    ['POST', '/users/signup', 'name email password passwordConfirm'],
    ['POST', '/users/login', 'email password'],
    ['POST', '/users/forgotPassword', 'email'],
    [
      'PATCH',
      '/users/resetPassword',
      'code password passwordConfirm',
      { code: 'abc', password: 'Password123', passwordConfirm: 'Password123' },
    ],
    [
      'POST',
      '/campaign/nearby',
      'lng lat radius type category tags status fields',
      { lng: 79, lat: 21 },
    ],
    ['POST', '/places/search', 'text'],
    ['PATCH', '/users/updateMe', 'name image phone'],
    [
      'PATCH',
      '/users/updatePassword',
      'passwordCurrent password passwordConfirm',
    ],
    [
      'POST',
      '/campaign',
      'title description type category coverImage images location amountNeeded payoutDetails',
      t.campaignBody(),
    ],
    ['POST', '/campaign', 'items', t.campaignBody({ type: 'goods-donation' })],
    [
      'POST',
      '/campaign',
      'participantGoal',
      t.campaignBody({ type: 'participation' }),
    ],
    [
      'PATCH',
      `/campaign/${campaign.slug}`,
      'title description category coverImage images location payoutDetails',
    ],
    [
      'POST',
      '/payments/create-order',
      'campaign amount isAnonymous',
      { campaign: campaign._id, amount: 10 },
    ],
    [
      'POST',
      '/payments/verify-payment',
      'order_id payment_id signature',
      { order_id: 'a', payment_id: 'b', signature: 'c' },
    ],
    [
      'POST',
      `/goods-donations/campaigns/${goods.slug}`,
      'address items preferredCollectionDate',
      {
        address: 'Nagpur',
        items: [{ item: 'Rice', quantity: 1 }],
        preferredCollectionDate: new Date(Date.now() + 864e5),
      },
    ],
    ['PATCH', `/goods-donations/${id}`, 'address items status'],
    ['PATCH', `/admin/campaigns/${id}/reject`, 'reason'],
    ['PATCH', `/admin/campaigns/${campaign._id}/approve`, 'reason updatedAt'],
    ['PATCH', `/admin/users/${id}/role`, 'role'],
    ['PATCH', '/notifications/read-all', 'recipient'],
    ['PATCH', `/notifications/${id}/read`, 'recipient readAt'],
  ];

  test('in the body', async () => {
    const campaign = await t.makeCampaign(admin);
    const goods = await t.makeCampaign(user, { type: 'goods-donation' });
    const failures = [];

    for (const [method, path, fields, valid = {}] of ENDPOINTS(
      campaign,
      goods,
    )) {
      const bodies = fields
        .split(' ')
        .flatMap((field) =>
          VALUES.map((value) => ({ ...valid, [field]: value })),
        );
      // One level deeper, for the fields that hold objects
      for (const value of VALUES) {
        bodies.push(
          { ...valid, items: [value] },
          { ...valid, items: [{ name: value, needed: value }] },
          { ...valid, items: [{ item: value, quantity: value }] },
          { ...valid, location: { type: value, coordinates: value } },
          {
            ...valid,
            location: { type: value, coordinates: [79, 21], address: 'Nagpur' },
          },
          { ...valid, location: { address: value, coordinates: [value, 1] } },
          { ...valid, payoutDetails: { method: 'upi', upiId: value } },
          {
            ...valid,
            payoutDetails: {
              method: 'bank',
              accountHolderName: value,
              accountNumber: value,
              ifsc: value,
            },
          },
        );
      }
      const results = await Promise.all(
        [undefined, {}, ...bodies].map(async (body, i) => ({
          body,
          res: await t.request(method, path, {
            as: admin,
            // Many campaigns with one title would only make this slow
            body:
              body?.title === valid.title && valid.title
                ? { ...body, title: `${valid.title} ${i}` }
                : body,
          }),
        })),
      );
      for (const { body, res } of results) {
        if (res.status >= 500) {
          failures.push(`${method} ${path} ${JSON.stringify(body)}`);
        }
      }
    }
    assert.deepEqual(failures.slice(0, 20), [], `${failures.length} failed`);
  });

  test('in the address', async () => {
    const values = [
      'x',
      '%00',
      '%20',
      '-1',
      '..',
      'a.b',
      '$ne',
      'x'.repeat(5000),
    ];
    const queries = [
      'page',
      'limit',
      'sort',
      'fields',
      'type',
      'status',
      'search',
      'role',
      'createdAt',
      'createdAt[gte]',
      'amountNeeded',
      'amountNeeded[gt]',
      'lng',
      'lat',
      'radius',
      '__proto__',
      'constructor',
      'toString',
    ];
    const lists = [
      '/campaign',
      '/admin/campaigns',
      '/admin/campaigns/pending',
      '/admin/users',
      '/notifications',
      '/donations/my-donations',
      '/goods-donations/my-donations',
    ];
    const paths = [
      ...lists.flatMap((list) =>
        queries.flatMap((key) => values.map((v) => `${list}?${key}=${v}`)),
      ),
      ...[
        '/campaign/:v',
        '/campaign/:v/participants',
        '/campaign/:v/donations',
        '/campaign/:v/payout-details',
        '/admin/campaigns/:v',
        '/admin/users/:v',
        '/donations/:v',
        '/goods-donations/:v',
      ].flatMap((path) => values.map((v) => path.replace(':v', v))),
    ];
    const results = [];
    // In groups: a computer refuses too many new connections at once
    for (let i = 0; i < paths.length; i += 100) {
      results.push(
        ...(await Promise.all(
          paths.slice(i, i + 100).map(async (path) => ({
            path,
            res: await t.request('GET', path, { as: admin }),
          })),
        )),
      );
    }
    assert.deepEqual(
      results
        .filter(({ res }) => res.status >= 500)
        .map(({ path }) => path.slice(0, 90)),
      [],
    );
  });
});
