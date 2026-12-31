/** When a campaign that asks for people takes place, and what follows from it. */
const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const t = require('./helpers');
const Notification = require('../models/notificationModel');
const eventTime = require('../utils/eventTime');
const { atTime } = require('../utils/indiaTime');

const DRIVE = 'community-drive';
const REASON = 'The photos do not match the text';
const FAR = { type: 'Point', coordinates: [79.07, 21.09], address: 'Wardha' };

let creator, helper, other, moderator, admin;

before(async () => {
  await t.start();
  [creator, helper, other, moderator, admin] = await Promise.all([
    t.makeUser(),
    t.makeUser(),
    t.makeUser(),
    t.makeUser('moderator'),
    t.makeUser('admin'),
  ]);
});
after(t.stop);
beforeEach(() =>
  Promise.all([t.Campaign.deleteMany(), Notification.deleteMany()]),
);

const inDays = (days, time = '10:00') => atTime(new Date(), days, time);
/** 2027-01-09T09:00:00+05:30, like the website sends it. */
const inIndia = (date) =>
  date &&
  `${new Date(date.getTime() + 5.5 * 36e5).toISOString().slice(0, 19)}+05:30`;
/** Dates in every state, whatever time it is now. All days are days in India. */
const EVENTS = {
  'one day, before': () => t.makeEvent(),
  'one day, running': () => ({
    eventStart: inDays(0, '00:00'),
    eventEnd: new Date(inDays(1, '00:00') - 1),
  }),
  'one day, over': () => t.makeEvent({ inDays: -1 }),
  'longer, before': () => t.makeEvent({ days: 60 }),
  'longer, running': () => t.makeEvent({ inDays: -2, days: 5 }),
  'longer, over': () => t.makeEvent({ inDays: -5, days: 3 }),
  'no date': () => ({}),
};
const CAN_JOIN = [
  'one day, before',
  'longer, before',
  'longer, running',
  'no date',
];

const make = async (state = 'one day, before', fields = {}) => {
  const campaign = await t.makeCampaign(creator, {
    type: 'participation',
    ...fields,
  });
  await t.setEvent(campaign, EVENTS[state]());
  return reload(campaign);
};
const reload = ({ _id }) => t.Campaign.findById(_id);

const ok = (res, status = 200) => {
  assert.equal(res.status, status, res.text);
  return res;
};
const refused = (res, status, message) => {
  ok(res, status);
  assert.match(res.json.message, message);
};
const create = (fields, type = 'participation') =>
  t.request('POST', '/campaign', {
    as: creator,
    body: t.campaignBody({ type, ...fields }),
  });
const edit = (campaign, body, as = creator) =>
  t.request('PATCH', `/campaign/${campaign.slug}`, { as, body });
const join = (campaign, as = helper) =>
  t.request('POST', `/campaign/${campaign.slug}/join`, { as });
const leave = (campaign, as = helper) =>
  t.request('DELETE', `/campaign/${campaign.slug}/leave`, { as });
const moderate = (action, campaign, body = {}, as = moderator) =>
  t.request('PATCH', `/admin/campaigns/${campaign._id}/${action}`, {
    as,
    body,
  });

/** What everybody was told about changes, as [person, text]. */
const told = async () => {
  const names = { [helper.id]: 'helper', [other.id]: 'other' };
  const all = await Notification.find({ type: 'joined-campaign-changed' });
  return all
    .map(({ recipient, text }) => [names[recipient] ?? 'somebody else', text])
    .sort();
};
/** What somebody who joined gets about this campaign. */
const joined = async (campaign, as = helper) => {
  const res = ok(await t.request('GET', '/campaign/my-participations', { as }));
  assert.ok(!res.text.includes('moderationHistory'), res.text);
  return res.data.participations.find(
    (one) => one.campaign?._id === campaign._id.toString(),
  ).campaign;
};

describe('a new campaign', () => {
  test('that asks for people has a date, and everybody gets it', async () => {
    const [start, end] = [inDays(30, '09:00'), inDays(30, '13:00')];
    const saved = [start.toISOString(), end.toISOString()];
    const datesOf = ({ eventStart, eventEnd }) => [eventStart, eventEnd];

    for (const type of ['participation', DRIVE]) {
      const res = ok(
        await create(
          { eventStart: inIndia(start), eventEnd: inIndia(end) },
          type,
        ),
        201,
      );
      const { campaign } = res.data;
      assert.deepEqual(datesOf(campaign), saved);
      const isThis = ({ slug }) => slug === campaign.slug;

      const waiting = await t.request('GET', '/admin/campaigns/pending', {
        as: moderator,
      });
      assert.deepEqual(datesOf(waiting.data.campaigns.find(isThis)), saved);
      ok(await moderate('approve', campaign));
      const mine = await t.request('GET', '/campaign/my-campaigns', {
        as: creator,
      });
      const page = await t.request('GET', `/campaign/${campaign.slug}`);
      const list = await t.request('GET', '/campaign');
      const near = await t.request('POST', '/campaign/nearby', {
        body: { lng: 79.0882, lat: 21.1458 },
      });
      const offers = await t.request('POST', '/offers/matches', {
        body: { lng: 79.0882, lat: 21.1458, time: true },
      });
      for (const one of [
        mine.data.campaigns.find(isThis),
        page.data.campaign,
        list.data.campaigns.find(isThis),
        near.data.campaigns.find(isThis),
        offers.data.events.find(isThis),
      ]) {
        assert.deepEqual(datesOf(one), saved);
      }
    }
  });

  test('is refused without a start or an end', async () => {
    const { eventStart, eventEnd } = t.makeEvent();
    for (const type of ['participation', DRIVE]) {
      for (const fields of [
        { eventStart: undefined, eventEnd: undefined },
        { eventStart: null, eventEnd: '' },
        { eventStart, eventEnd: undefined },
        { eventStart: undefined, eventEnd },
      ]) {
        refused(await create(fields, type), 400, /when the event starts and/);
      }
    }
  });

  test('has a start within a year, and an end within 180 days of it', async () => {
    const minute = 60 * 1000;
    const now = Date.now();
    const oneYear = new Date(now);
    oneYear.setUTCFullYear(oneYear.getUTCFullYear() + 1);
    const start = inDays(7).getTime();
    for (const [eventStart, eventEnd, problem] of [
      [now - minute, start, /must start in the future/],
      [oneYear.getTime() + 5 * minute, now + 500 * 864e5, /at most 1 year/],
      [start, start, /must end after it starts/],
      [start, start - minute, /must end after it starts/],
      [start, start + 181 * 864e5, /at most 180 days/],
      [start, start + 180 * 864e5 + minute, /at most 180 days/],
      [start, start + 180 * 864e5],
      [start, start + minute],
      [now + 5 * minute, start],
      [oneYear.getTime() - minute, oneYear.getTime()],
    ]) {
      const res = await create({
        eventStart: new Date(eventStart).toISOString(),
        eventEnd: new Date(eventEnd).toISOString(),
      });
      if (problem) refused(res, 400, problem);
      else ok(res, 201);
    }
  });

  test('needs dates with a time zone', async () => {
    const { eventEnd } = t.makeEvent();
    for (const eventStart of [
      '2027-02-01T10:00:00',
      '2027-02-01',
      '2027-02-31T10:00:00+05:30',
      '2027-13-01T10:00:00+05:30',
      '2027-02-01T25:00:00+05:30',
      'tomorrow',
      1800000000000,
      true,
      ['2027-02-01T10:00:00+05:30'],
      { start: '2027-02-01T10:00:00+05:30' },
    ]) {
      refused(await create({ eventStart, eventEnd }), 400, /with a time zone/);
    }
  });

  test('that asks for nobody has no date, whatever is sent', async () => {
    const { eventStart, eventEnd } = t.makeEvent();
    const noPeople = { participantGoal: undefined };
    for (const [type, fields] of [
      ['fundraising', { eventStart, eventEnd }],
      ['goods-donation', { eventStart: 'tomorrow' }],
      [DRIVE, { ...noPeople, eventStart, eventEnd }],
      [DRIVE, { ...noPeople, eventStart: 'tomorrow', eventEnd: undefined }],
    ]) {
      const { campaign } = ok(await create(fields, type), 201).data;
      const saved = (await reload(campaign)).toObject();
      assert.ok(!('eventStart' in saved) && !('eventEnd' in saved), type);
      refused(await edit(campaign, { eventStart, eventEnd }), 422, /No valid/);
      ok(await edit(campaign, { eventStart, category: 'medical' }));
      assert.equal((await reload(campaign)).eventStart, undefined);
    }
  });
});

describe('joining', () => {
  const at = (time) => new Date(`2027-01-${time}:00+05:30`);
  const event = (start, end) => ({ eventStart: at(start), eventEnd: at(end) });

  test('goes by the days in India', () => {
    for (const [name, one, now, isOpen] of [
      ['a day', event('09T09:00', '09T13:00'), '09T08:59', true],
      ['a day', event('09T09:00', '09T13:00'), '09T09:00', false],
      ['a day', event('09T09:00', '09T13:00'), '09T13:00', false],
      // One day in India, and two in London
      ['early', event('09T04:00', '09T07:00'), '09T03:59', true],
      ['early', event('09T04:00', '09T07:00'), '09T05:00', false],
      // Two days in India, and one in London
      ['over midnight', event('09T23:00', '10T01:00'), '10T00:59', true],
      ['over midnight', event('09T23:00', '10T01:00'), '10T01:00', false],
      ['weeks', event('09T09:00', '30T13:00'), '20T09:00', true],
      ['weeks', event('09T09:00', '30T13:00'), '30T13:00', false],
      ['no date', {}, '20T09:00', true],
    ]) {
      assert.equal(
        eventTime.canJoinAt(one, at(now)),
        isOpen,
        `${name}, ${now}`,
      );
    }
  });

  for (const state of Object.keys(EVENTS)) {
    const isOpen = CAN_JOIN.includes(state);
    test(`${state}: it is ${isOpen ? 'open' : 'closed'}`, async () => {
      for (const type of ['participation', DRIVE]) {
        const campaign = await make(state, { type });
        const res = await join(campaign);
        if (isOpen) {
          ok(res, 201);
        } else {
          const why = /over/.test(state)
            ? /^This event has ended\.$/
            : /^The event has started, so joining is closed\.$/;
          refused(res, 400, why);
        }
        const { participantCount } = await reload(campaign);
        assert.equal(participantCount, isOpen ? 1 : 0);
      }
    });

    test(`${state}: people can leave`, async () => {
      const campaign = await make('one day, before');
      ok(await join(campaign), 201);
      await t.setEvent(campaign, EVENTS[state]());
      refused(await join(campaign), 409, /already joined/);
      ok(await leave(campaign));
      assert.equal((await reload(campaign)).participantCount, 0);
    });

    test(`${state}: it is ${isOpen ? '' : 'not '}suggested to volunteers`, async () => {
      const campaign = await make(state);
      const drive = await make(state, { type: DRIVE });
      const find = async (body) =>
        ok(
          await t.request('POST', '/offers/matches', {
            body: { lng: 79.0882, lat: 21.1458, ...body },
          }),
        ).data;
      assert.deepEqual(
        (await find({ time: true })).events.map(({ slug }) => slug).sort(),
        isOpen ? [campaign.slug, drive.slug].sort() : [],
      );
      // It may still need money
      const { fundraisers } = await find({ time: true, money: true });
      assert.deepEqual(
        fundraisers.map(({ slug, alsoTakes }) => [slug, alsoTakes]),
        [[drive.slug, isOpen ? ['people'] : undefined]],
      );
    });
  }

  test('a drive that nobody can join any more still takes money and goods', async () => {
    const drive = await make('one day, over', { type: DRIVE });
    ok(await t.createOrder(helper, drive, 100), 201);
    const pledge = await t.request(
      'POST',
      `/goods-donations/campaigns/${drive.slug}`,
      {
        as: helper,
        body: {
          items: [{ item: 'Rice', quantity: 2 }],
          address: 'Nagpur',
          preferredCollectionDate: inDays(1).toISOString(),
        },
      },
    );
    ok(pledge, 201);
    assert.equal((await reload(drive)).status, 'active');
  });
});

describe('changing the date', () => {
  test('keeps the campaign live, and tells everyone who joined once', async () => {
    const campaign = await make();
    ok(await join(campaign), 201);
    ok(await join(campaign, other), 201);
    const eventStart = inDays(9, '16:00');
    const eventEnd = inDays(9, '18:30');

    const res = ok(await edit(campaign, { eventStart, eventEnd }));
    assert.equal(res.data.campaign.status, 'active');
    assert.equal(res.data.campaign.eventStart, eventStart.toISOString());
    const text = `"${campaign.title}" has a new date or time: ${eventTime.describe({ eventStart, eventEnd })}.`;
    assert.deepEqual(await told(), [
      ['helper', text],
      ['other', text],
    ]);
    assert.match(text, /: \w{3}, \d+ \w+ \d{4}, 4:00 pm to 6:30 pm\.$/);
    const [{ title, link }] = await Notification.find({ recipient: helper.id });
    assert.equal(title, 'A campaign you joined has changed');
    assert.equal(link, '/dashboard?tab=participation');

    // Sent again, there is nothing new
    ok(await edit(campaign, { eventStart, eventEnd }));
    assert.equal((await told()).length, 2);
  });

  test('is written with both days when it is a longer event', () => {
    const at = (time) => new Date(`2027-${time}+05:30`);
    const text = eventTime.describe({
      eventStart: at('01-09T00:30'),
      eventEnd: at('04-03T12:00'),
    });
    assert.equal(
      text,
      'Sat, 9 Jan 2027, 12:30 am to Sat, 3 Apr 2027, 12:00 pm',
    );
  });

  test('an edit of something else tells nobody', async () => {
    for (const state of ['one day, before', 'longer, running', 'no date']) {
      const campaign = await make(state);
      ok(await join(campaign), 201);
      const { eventStart, eventEnd, location } = campaign.toObject();
      // The same moment and place, written in another way
      const same = {
        eventStart: inIndia(eventStart) ?? null,
        eventEnd: inIndia(eventEnd) ?? '',
        location: {
          address: ` ${location.address} `,
          coordinates: location.coordinates.map(String),
        },
      };
      ok(await edit(campaign, same));
      ok(await edit(campaign, { ...same, category: 'medical' }));
      assert.deepEqual(await told(), [], state);
      const saved = await reload(campaign);
      assert.equal(saved.eventStart?.getTime(), eventStart?.getTime());
      await t.Campaign.deleteMany();
    }
  });

  test('a new place is told too, and both at once in one message', async () => {
    const campaign = await make();
    ok(await join(campaign), 201);
    ok(await edit(campaign, { location: FAR }));
    const { eventStart, eventEnd } = t.makeEvent({ inDays: 20 });
    ok(
      await edit(campaign, {
        eventStart,
        eventEnd,
        location: { ...FAR, address: 'Ramtek.' },
      }),
    );
    const when = eventTime.describe({
      eventStart: new Date(eventStart),
      eventEnd: new Date(eventEnd),
    });
    const { title } = campaign;
    assert.deepEqual(
      (await told()).map(([, text]) => text).sort(),
      [
        `"${title}" has a new date or time: ${when}. It also has a new place: Ramtek.`,
        `"${title}" has a new place: Wardha.`,
      ].sort(),
    );
  });

  test('a new place is news until the event is over', async () => {
    for (const [state, count] of [
      ['one day, running', 1],
      ['longer, running', 1],
      ['no date', 1],
      ['one day, over', 0],
      ['longer, over', 0],
    ]) {
      const campaign = await make();
      ok(await join(campaign), 201);
      await t.setEvent(campaign, EVENTS[state]());
      ok(await edit(campaign, { location: FAR }));
      assert.equal((await told()).length, count, state);
      await Notification.deleteMany();
    }
  });

  test('an older campaign can get a date, and works without one', async () => {
    const campaign = await make('no date');
    ok(await join(campaign), 201);
    ok(await edit(campaign, { category: 'medical' }));
    ok(await moderate('approve', campaign));
    const { eventStart, eventEnd } = t.makeEvent();
    refused(await edit(campaign, { eventStart }), 400, /starts and when it/);
    refused(await edit(campaign, { eventEnd }), 400, /starts and when it/);
    assert.deepEqual(await told(), []);
    ok(await edit(campaign, { eventStart, eventEnd }));
    const [[, text], ...more] = await told();
    assert.match(text, /" now has a date: \w{3}, /);
    assert.deepEqual(more, []);
  });

  test('follows the same rules as for a new campaign', async () => {
    const campaign = await make();
    const { eventEnd } = campaign;
    for (const [fields, problem] of [
      [{ eventStart: inDays(-1) }, /must start in the future/],
      [{ eventStart: inDays(400), eventEnd: inDays(401) }, /at most 1 year/],
      [{ eventStart: new Date(+eventEnd + 1000) }, /must end after/],
      [{ eventEnd: inDays(300) }, /at most 180 days/],
      [{ eventStart: 'soon' }, /with a time zone/],
      [{ eventStart: null }, /can't be removed/],
      [{ eventEnd: '' }, /can't be removed/],
      [{ eventStart: null, eventEnd: null }, /can't be removed/],
    ]) {
      for (const as of [creator, admin]) {
        refused(await edit(campaign, fields, as), 400, problem);
      }
    }
    assert.deepEqual((await reload(campaign)).eventEnd, eventEnd);
  });

  test('is refused once the event has started, also for admins', async () => {
    const later = t.makeEvent({ inDays: 30 });
    for (const state of [
      'one day, running',
      'one day, over',
      'longer, running',
      'longer, over',
    ]) {
      const campaign = await make(state);
      for (const as of [creator, admin]) {
        refused(await edit(campaign, later, as), 409, /has started/);
        refused(
          await edit(campaign, { eventEnd: later.eventEnd }, as),
          409,
          /has started/,
        );
      }
      // Everything else can be changed, also when the dates are sent with it
      const { eventStart, eventEnd } = campaign;
      ok(
        await edit(campaign, { eventStart, eventEnd, category: 'medical' }),
        200,
      );
      assert.equal((await reload(campaign)).category, 'medical');
    }
  });

  test('unless it has passed before the review, and nobody has joined', async () => {
    const later = t.makeEvent({ inDays: 30 });
    for (const status of ['pending', 'rejected']) {
      for (const [participantCount, answer] of [
        [0, 200],
        [1, 409],
      ]) {
        const campaign = await make('one day, over', {
          status,
          participantCount,
        });
        ok(await edit(campaign, later), answer);
      }
    }
  });

  test('of a closed or flagged campaign is not for its creator', async () => {
    for (const status of ['closed', 'flagged']) {
      const campaign = await make('one day, before', { status });
      const later = t.makeEvent({ inDays: 30 });
      refused(
        await edit(campaign, later),
        409,
        /^Only contact details can be changed on a/,
      );
      ok(await edit(campaign, later, admin));
    }
  });

  test('twice at the same moment never mixes the two', async () => {
    for (let i = 0; i < 5; i++) {
      const campaign = await make();
      const results = await Promise.all([
        edit(campaign, { eventStart: inDays(7, '12:30') }),
        edit(campaign, { eventEnd: inDays(7, '11:00') }),
      ]);
      const { eventStart, eventEnd } = await reload(campaign);
      assert.ok(eventStart < eventEnd);
      const refusedOnes = results.filter(({ status }) => status !== 200);
      assert.equal(refusedOnes.length, 1);
    }
  });
});

describe('people who joined', () => {
  /** A campaign that `helper` has joined, with a date and an address. */
  const makeJoined = async () => {
    const campaign = await make();
    ok(await join(campaign), 201);
    return campaign;
  };
  const statusOf = async (campaign) => (await reload(campaign)).status;
  const NEW_TITLE = { title: 'A completely different title' };

  /** What happened to the campaign, and whether they still see the details. */
  const CASES = {
    active: [async () => {}, 'active', true],
    'ended by its creator': [
      (one) => t.request('PATCH', `/campaign/${one.slug}/end`, { as: creator }),
      'closed',
      true,
    ],
    'edited while it was live': [
      (one) => edit(one, NEW_TITLE),
      'pending',
      true,
    ],
    'edited while it was live, then by an admin': [
      async (one) => {
        ok(await edit(one, NEW_TITLE));
        return edit(one, { category: 'medical' }, admin);
      },
      'pending',
      true,
    ],
    flagged: [
      (one) => moderate('flag', one, { reason: REASON }),
      'flagged',
      false,
    ],
    'flagged, then reinstated': [
      async (one) => {
        ok(await moderate('flag', one, { reason: REASON }));
        return moderate('reinstate', one);
      },
      'active',
      true,
    ],
    rejected: [
      async (one) => {
        ok(await edit(one, NEW_TITLE));
        return moderate('reject', one, { reason: REASON });
      },
      'rejected',
      false,
    ],
    'rejected, then sent again': [
      async (one) => {
        ok(await edit(one, NEW_TITLE));
        ok(await moderate('reject', one, { reason: REASON }));
        return edit(one, { category: 'medical' });
      },
      'pending',
      false,
    ],
    'rejected, then sent again and edited by an admin': [
      async (one) => {
        ok(await edit(one, NEW_TITLE));
        ok(await moderate('reject', one, { reason: REASON }));
        ok(await edit(one, { category: 'medical' }));
        return edit(one, { category: 'other' }, admin);
      },
      'pending',
      false,
    ],
    deleted: [
      (one) => t.request('DELETE', `/campaign/${one.slug}`, { as: creator }),
      'active',
      false,
    ],
    'deleted, then restored': [
      async (one) => {
        ok(
          await t.request('DELETE', `/campaign/${one.slug}`, { as: creator }),
          204,
        );
        return moderate('restore', one, {}, admin);
      },
      'pending',
      false,
    ],
    'restored, approved and edited again': [
      async (one) => {
        ok(
          await t.request('DELETE', `/campaign/${one.slug}`, { as: creator }),
          204,
        );
        ok(await moderate('restore', one, {}, admin));
        ok(await moderate('approve', one));
        return edit(one, NEW_TITLE);
      },
      'pending',
      true,
    ],
  };

  for (const [name, [change, status, isShown]] of Object.entries(CASES)) {
    test(`${name}: they ${isShown ? 'see' : "don't see"} when and where`, async () => {
      const campaign = await makeJoined();
      const res = await change(campaign);
      assert.ok(!res || res.status < 300, res?.text);
      assert.equal(await statusOf(campaign), status);

      const seen = await joined(campaign);
      const dates = {
        eventStart: campaign.eventStart.toISOString(),
        eventEnd: campaign.eventEnd.toISOString(),
        address: 'Nagpur, Maharashtra',
      };
      const { eventStart, eventEnd, address } = seen;
      assert.deepEqual(
        { eventStart, eventEnd, address },
        isShown
          ? dates
          : { eventStart: undefined, eventEnd: undefined, address: undefined },
      );
      assert.ok(!('location' in seen));

      // A change is told by the same rule. A deleted campaign can't be edited
      if (name === 'deleted') return;
      const later = t.makeEvent({ inDays: 30 });
      ok(await edit(campaign, { ...later, location: FAR }, admin));
      const [[, text], ...more] = await told();
      assert.deepEqual(more, []);
      if (isShown) {
        assert.match(text, /new date or time: .* new place: Wardha\.$/);
      } else {
        assert.match(text, /^Something about ".*" has changed\./);
        assert.doesNotMatch(text, /Wardha|\d/);
      }
    });
  }

  test('a rejected campaign that its creator changes and sends again', async () => {
    const campaign = await makeJoined();
    ok(await edit(campaign, NEW_TITLE));
    ok(await moderate('reject', campaign, { reason: REASON }));
    ok(await edit(campaign, { location: FAR }));
    assert.equal(await statusOf(campaign), 'pending');
    const [[, text]] = await told();
    assert.match(text, /^Something about/);
  });

  test('of an older campaign get only the address', async () => {
    const campaign = await make('no date');
    ok(await join(campaign), 201);
    const seen = await joined(campaign);
    assert.equal(seen.address, 'Nagpur, Maharashtra');
    assert.ok(!('eventStart' in seen) && !('eventEnd' in seen));
  });

  test('of an erased campaign keep the rest of their list', async () => {
    const [gone, campaign] = [await makeJoined(), await makeJoined()];
    await t.Campaign.collection.deleteOne({ _id: gone._id });
    const res = await t.request('GET', '/campaign/my-participations', {
      as: helper,
    });
    const list = ok(res).data.participations;
    assert.ok(list.some((one) => one.campaign === null));
    assert.ok((await joined(campaign)).address);
  });
});
