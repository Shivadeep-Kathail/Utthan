/**
 * The settings, checked before the server starts: in production all that it
 * can't run without, and everywhere those that only work together.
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
// All of them, or none. The folder has no default: a site for trying things out
// and the live one would then share it, and delete the photos of each other
const CLOUDINARY = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'CLOUDINARY_FOLDER',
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

const isName = (value) => /^[\w-]+$/.test(value.trim());
const NAME = 'must only have the letters a to z, digits, "-" and "_"';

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
  // Both become a part of addresses
  CLOUDINARY_CLOUD_NAME: [isName, NAME],
  CLOUDINARY_FOLDER: [isName, NAME],
};

const isMissing = (value) => !value?.trim();

const check = (names, env) =>
  names.flatMap((name) => {
    if (isMissing(env[name])) return `Missing setting: ${name}`;
    const [isValid, problem] = RULES[name] ?? [];
    return isValid && !isValid(env[name]) ? `${name} ${problem}` : [];
  });

const hasCloudinary = (env) => CLOUDINARY.some((name) => !isMissing(env[name]));

/** Everything that is wrong, one sentence each. */
exports.findProblems = (env) => {
  if (env.NODE_ENV !== 'production') {
    return hasCloudinary(env) ? check(CLOUDINARY, env) : [];
  }
  const required = [...REQUIRED];
  if (env.DATABASE?.includes(PASSWORD)) required.push('DATABASE_PWD');
  // Many hosts empty their folders at every restart, so nobody should end up
  // with one there without knowing
  if (hasCloudinary(env) || isMissing(env.UPLOAD_DIR)) {
    required.push(...CLOUDINARY);
  }
  return check(required, env);
};

/** How to reach Cloudinary, or null when photos go into a folder. */
exports.getCloudinary = (env = process.env) => {
  if (!hasCloudinary(env)) return null;
  const problems = check(CLOUDINARY, env);
  if (problems.length > 0) throw new Error(problems.join('\n'));
  const [cloud, key, secret, folder] = CLOUDINARY.map((name) =>
    env[name].trim(),
  );
  return { cloud, key, secret, folder };
};

/** The address of the database, with its password. */
exports.getDatabase = (env) => {
  if (isMissing(env.DATABASE)) throw new Error('Missing setting: DATABASE');
  // As a function, because "$&" in a password would otherwise mean something
  return env.DATABASE.replace(PASSWORD, () => env.DATABASE_PWD);
};
