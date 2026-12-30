/**
 * The settings the server can't run without, checked before it starts.
 *
 * Messages from here name a setting and say what is wrong with it. They never
 * contain its value, because they end up in the log of the hosting service.
 */
const REQUIRED = [
  'FRONTEND_URL',
  'TRUST_PROXY',
  'DATABASE',
  'JWT_SECRET_KEY',
  'JWT_EXPIRY',
  'JWT_COOKIE_EXPIRY',
  'EMAIL_HOST',
  'EMAIL_PORT',
  'EMAIL_USERNAME',
  'EMAIL_PASSWORD',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
];

const PASSWORD = '<PASSWORD>'; // in DATABASE, stands for DATABASE_PWD
const MIN_SECRET = 32;
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/** Only the address of a website, such as https://utthan.example */
const isWebsite = (value) => {
  const url = URL.parse(value);
  // The browser sends exactly this, and it is compared letter by letter
  if (url?.origin !== value.replace(/\/+$/, '')) return false;
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname);
};

/** What is wrong with a value that would only show later, or never. */
const RULES = {
  FRONTEND_URL: [
    isWebsite,
    'must be the address of the website, starting with https:// and without a path',
  ],
  // Not "true": then everybody could make up an address and get past the limits
  TRUST_PROXY: [
    (value) => /^\d+$/.test(value),
    'must be a whole number: how many proxies are between visitors and this server',
  ],
  // Without a name, MongoDB silently uses a database called "test"
  DATABASE: [
    (value) => /^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/.test(value),
    'must start with mongodb:// or mongodb+srv://, and have the name of the database after the host',
  ],
  JWT_SECRET_KEY: [
    (value) => value.length >= MIN_SECRET,
    `is too short. It needs at least ${MIN_SECRET} characters`,
  ],
  // Without a unit it would be milliseconds
  JWT_EXPIRY: [
    (value) => /^[1-9]\d*[smhdwy]$/.test(value),
    'must be a number with a unit, such as 12h or 30d',
  ],
  JWT_COOKIE_EXPIRY: [(value) => Number(value) > 0, 'must be a number of days'],
  RAZORPAY_KEY_ID: [
    (value) => value.startsWith('rzp_test_'),
    'must be a test key, because this site takes no real money',
  ],
};

const isMissing = (value) => !value?.trim();

/** Everything that is wrong for production, one sentence each. */
exports.findProblems = (env) => {
  const required = env.DATABASE?.includes(PASSWORD)
    ? [...REQUIRED, 'DATABASE_PWD']
    : REQUIRED;

  return required.flatMap((name) => {
    if (isMissing(env[name])) return `Missing setting: ${name}`;
    const [isValid, problem] = RULES[name] ?? [];
    return isValid && !isValid(env[name]) ? `${name} ${problem}` : [];
  });
};

/** The address of the database, with its password. */
exports.getDatabase = (env) => {
  if (isMissing(env.DATABASE)) throw new Error('Missing setting: DATABASE');
  // As a function, because "$&" in a password would otherwise mean something
  return env.DATABASE.replace(PASSWORD, () => env.DATABASE_PWD);
};
