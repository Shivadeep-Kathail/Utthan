const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');

let admin, moderator, donor;

before(async () => {
  await t.start();
  [admin, moderator, donor] = await Promise.all([
    t.makeUser('admin'),
    t.makeUser('moderator'),
    t.makeUser('user', {
      passwordResetToken: 'secret-reset-token',
      passwordResetTokenExpiry: new Date(),
      passwordResetEmails: [new Date()],
      passwordChangedAt: new Date(0),
    }),
  ]);
  await t.makeUser('user', { isDeleted: true });
  const campaign = await t.makeCampaign(donor);
  await t.Donation.create({
    donor: donor.id,
    campaign: campaign._id,
    amount: 50,
    status: 'captured',
    razorpayOrderId: 'order_1',
    razorpayPaymentId: 'pay_1',
    razorpaySignature: 'secret-signature',
  });
});
after(t.stop);

describe('user list', () => {
  test('never returns password or reset fields', async () => {
    for (const q of [
      '',
      '?fields=password,passwordResetToken,passwordResetEmails',
      '?fields=name,%2Bpassword',
    ]) {
      const res = await t.request('GET', `/admin/users${q}`, { as: admin });
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.total, 4);
      assert.doesNotMatch(
        res.text,
        /password|secret-reset-token|not-a-real-hash/i,
      );
    }
  });

  test('filters, deleted users and paging', async () => {
    const list = async (path) =>
      (await t.request('GET', `/admin/users${path}`, { as: admin })).json;
    assert.equal((await list('?role=user')).total, 2);
    assert.equal((await list('/deleted')).total, 1);
    const page = await list('?limit=3&page=2');
    assert.deepEqual([page.results, page.total, page.totalPages], [1, 4, 2]);
  });

  test('is for admins only', async () => {
    const res = await t.request('GET', '/admin/users', { as: moderator });
    assert.equal(res.status, 403);
  });
});

describe('donation list', () => {
  test('returns donations with names, without payment signatures', async () => {
    const res = await t.request('GET', '/donations/admin', { as: admin });
    assert.equal(res.status, 200, res.text);
    const [donation] = res.data.donations;
    assert.equal(donation.donor.email, donor.email);
    assert.equal(donation.campaign.title, 'A perfectly valid title');
    assert.equal(donation.razorpayPaymentId, 'pay_1');
    assert.doesNotMatch(res.text, /secret-signature/);
  });

  // Like a single donation: payment numbers and emails are for admins
  test('is for admins only', async () => {
    for (const [as, status] of [
      [undefined, 401],
      [donor, 403],
      [moderator, 403],
    ]) {
      for (const query of ['', '?status=captured&fields=amount']) {
        const res = await t.request('GET', `/donations/admin${query}`, { as });
        assert.equal(res.status, status, res.text);
        assert.equal(res.data, undefined);
      }
    }
  });
});
