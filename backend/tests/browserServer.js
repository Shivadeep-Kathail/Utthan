/**
 * The backend for the browser tests (frontend/tests). Playwright starts and
 * stops it. It is the real app, with a temporary database, and with Razorpay
 * and emails replaced like in the other tests.
 *
 * Usage: node tests/browserServer.js <port>
 */
const { json } = require('node:stream/consumers');
const startMongod = require('./mongod');

/**
 * Stands in for the AI when somebody says what they can give. It only knows
 * these words, and what campaigns call them.
 */
const WORDS = { kambal: 'Blankets', chawal: 'Rice', sofa: 'Sofas' };
const readOffer = ({ offer, wanted }) => ({
  items: Object.entries(WORDS)
    .filter(([word]) => offer.includes(word))
    .map(([word, name]) => {
      const [, quantity = 0, unit] =
        offer.match(new RegExp(`(\\d+) (kilo )?${word}`)) ?? [];
      return {
        words: word,
        quantity: Number(quantity),
        unit: unit ? 'kg' : 'pieces',
        wanted: wanted
          .filter((one) => one.name === name)
          .map(({ number }) => number),
      };
    }),
  money: offer.includes('₹'),
  amount: Number(offer.match(/₹(\d+)/)?.[1] ?? 0),
  time: offer.includes('time'),
});

/**
 * PUT /test/event/<slug> gives a campaign any dates, see setEvent in helpers.js.
 * Only this server has it: the app refuses an event that has started already,
 * and a test can't wait for one.
 */
const addEventRoute = (server, t) => {
  const [answer] = server.listeners('request');
  server.off('request', answer);
  server.on('request', async (req, res) => {
    const [, slug] = req.url.match(/^\/test\/event\/([\w-]+)$/) ?? [];
    if (!slug) {
      answer.call(server, req, res);
      return;
    }
    await t.setEvent(await t.Campaign.findOne({ slug }), await json(req));
    res.end();
  });
};

const main = async () => {
  const [port] = process.argv.slice(2);
  if (!port) throw new Error('Usage: node tests/browserServer.js <port>');

  const mongod = await startMongod();
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await mongod.stop();
    process.exit();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);

  try {
    process.env.TEST_DB_PORT = String(mongod.port);
    const t = require('./helpers');
    const server = await t.start(Number(port));
    addEventRoute(server, t);
    // Otherwise it closes a connection that was idle for 5 seconds. A test that
    // sends something at that moment would fail
    server.keepAliveTimeout = 10 * 60 * 1000;

    const { respond } = t.gemini;
    t.gemini.respond = (question) => {
      const input = JSON.parse(question.body.input);
      if (input.offer === undefined) return respond(question);
      return t.gemini.completed(JSON.stringify(readOffer(input)));
    };

    for (const role of ['user', 'moderator', 'admin']) {
      const { id } = await t.signUp(role);
      await t.User.updateOne({ _id: id }, { role });
    }
    const creator = await t.signUp('Creator');
    await t.makeCampaign(creator, { title: 'Books for the village' });
    await t.makeCampaign(creator, {
      title: 'Clean the river bank',
      type: 'participation',
    });
    await t.makeCampaign(creator, {
      title: 'Rice for the kitchen',
      type: 'goods-donation',
    });
    console.log(`Ready on port ${port}`);
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
    await stop();
  }
};

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
