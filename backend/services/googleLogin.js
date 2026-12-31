/**
 * Logging in with Google.
 *
 *   readPerson   who a login from Google is about, after checking it is real
 *   logIn        the account of that person: found, connected or created
 *
 * It only works with a GOOGLE_CLIENT_ID, so check getClientId() first.
 *
 * The browser gets a login from Google (an "ID token") and passes it on to us.
 * Google signs it, so we can tell a real one from a made-up one. We keep the
 * name, the email address and Google's number for the person, and nothing
 * else.
 *
 * https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
 */
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/userModel');
const AppError = require('../utils/appError');
const log = require('../utils/log');
const { NAME } = require('../utils/maxLength');

const DUPLICATE = 11000; // MongoDB's code for a value that must be unique

const google = new OAuth2Client({ transporterOptions: { timeout: 10 * 1000 } });

/** Public: the website shows it to Google. Null when it isn't set. */
exports.getClientId = () => process.env.GOOGLE_CLIENT_ID?.trim() || null;

const unavailable = () =>
  new AppError(
    'Google login is not available right now. Please use your email and password.',
    503,
  );

const notAccepted = () =>
  new AppError('Google login did not work. Please try again.', 401);

/**
 * Google runs this mailbox itself: Gmail, or the Google Workspace of a company
 * or school. For any other address, Google only knows that it once belonged to
 * this person.
 */
const isGoogleMailbox = (email, workspace) =>
  email.endsWith('@gmail.com') || Boolean(workspace);

/** What we keep of a login. Throws a 401 when it isn't a real one for us. */
exports.readPerson = async (credential) => {
  const audience = exports.getClientId();
  if (!audience) throw unavailable();
  if (typeof credential !== 'string') throw notAccepted();

  // Google's public keys. The package remembers them until they expire
  try {
    await google.getFederatedSignonCertsAsync();
  } catch (err) {
    log.error(`Google login: ${err.message}`);
    throw unavailable();
  }

  // Checks the signature, the time, and that it was made by Google for us
  let login;
  try {
    const ticket = await google.verifyIdToken({
      idToken: credential,
      audience,
    });
    login = ticket.getPayload();
  } catch (err) {
    // The rest of the message can contain the login itself
    log.error(`Google login refused: ${err.message.split(':')[0]}`);
    throw notAccepted();
  }

  if (!login.sub || !login.email || login.email_verified !== true) {
    throw notAccepted();
  }
  const email = login.email.trim().toLowerCase();
  return {
    googleId: login.sub,
    email,
    name: (login.name?.trim() || email.split('@')[0]).slice(0, NAME),
    isGoogleMailbox: isGoogleMailbox(email, login.hd),
  };
};

/** Google has shown who they are, so they can be told, unlike with a password. */
const refuseDeactivated = (user) => {
  if (user.isDeleted) {
    throw new AppError('This account has been deactivated.', 403);
  }
};

/**
 * Connect Google to an account that was made with a password.
 *
 * We don't check at signup whether an email address belongs to the person who
 * types it. So somebody could have made this account with the address of
 * someone else, and be waiting for them. Only the password shows that both are
 * the same person. Who doesn't know it can set a new one by email, and that
 * ends every other session.
 */
const connect = async (user, person, password) => {
  if (typeof password !== 'string' || password === '') {
    throw new AppError(
      `There is already an Utthan account for ${person.email}. Enter its password once to connect Google to it.`,
      409,
    );
  }

  const isCorrect = await user.correctPassword(password, user.password);
  const connected =
    isCorrect &&
    // Unless the password was changed or the account closed since it was read
    (await User.findOneAndUpdate(
      { _id: user._id, password: user.password, ...User.ACTIVE },
      {
        googleId: person.googleId,
        isGoogleMailbox: person.isGoogleMailbox,
      },
      { returnDocument: 'after' },
    ));
  // 403, because 401 means that Google's login was not accepted
  if (!connected) throw new AppError('This password is incorrect.', 403);
  return connected;
};

const findOrCreate = async (person, password) => {
  // In one question. Between two, a second click could create the account, and
  // it would look like it belongs to somebody else.
  const { googleId, email } = person;
  const found = await User.find({ $or: [{ googleId }, { email }] }).select(
    '+password +googleId',
  );

  // Google's number comes first: the address of a Google account can change
  const known = found.find((user) => user.googleId === googleId);
  if (known) {
    refuseDeactivated(known);
    return { user: known, isNew: false };
  }

  const [sameAddress] = found;
  if (sameAddress) {
    refuseDeactivated(sameAddress);
    const user = await connect(sameAddress, person, password);
    return { user, isNew: false };
  }

  return {
    user: await User.create({ ...person, googleOnly: true }),
    isNew: true,
  };
};

/**
 * Returns { user, isNew }. `password` is only needed once, for an account that
 * was made with one: without it, this throws a 409 that asks for it.
 */
exports.logIn = async (person, password) => {
  try {
    return await findOrCreate(person, password);
  } catch (err) {
    if (err.code !== DUPLICATE) throw err;
    // Created a moment ago, by a second click or in another tab
    return findOrCreate(person, password);
  }
};
