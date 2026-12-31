/**
 * Search for one well-known town, the same way as the website does, and say
 * whether that works from here. OpenStreetMap may refuse the internet address
 * of a hosting service, which many websites share.
 *
 *   node scripts/checkAddressSearch.js
 *
 * On a host without a terminal, put it before the start of the server. What it
 * says is then in the log. It takes 5 seconds at most, and always ends well, so
 * that the server starts in any case.
 */
const path = require('path');

const TOWN = 'Nagpur';

/** `say` gets one line at a time. */
const checkAddressSearch = async (say) => {
  const start = performance.now();
  const after = () =>
    `${((performance.now() - start) / 1000).toFixed(1)} seconds`;
  try {
    // Not at the top: it reads settings that config.env may have
    const { search } = require('../services/addressSearch');
    const places = await search(TOWN);
    say(
      places.length > 0
        ? `Address search: accepted with 200 after ${after()}.`
        : `Address search: accepted, but without ${TOWN}. Look at ADDRESS_SEARCH_URL. After ${after()}.`,
    );
  } catch (err) {
    say(`${err.message}. After ${after()}.`);
    say('People can still choose a place on the map.');
  }
};

const main = async () => {
  if (process.env.NODE_ENV !== 'production') {
    require('dotenv').config({
      path: path.join(__dirname, '../config.env'),
      quiet: true,
    });
  }
  await checkAddressSearch(console.log);
};

// A lookup that hangs would otherwise keep it running for longer
if (require.main === module) main().finally(() => process.exit());

module.exports = checkAddressSearch;
