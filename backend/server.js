/**
 * Starts the server, one step after the other: the settings, the database, and
 * only then requests. If a step fails, it says why and ends.
 *
 *   npm run dev    on your own computer, starts again after every change
 *   npm start      everywhere else
 */
const { once } = require('events');
const http = require('http');
const path = require('path');
const mongoose = require('mongoose');

// The hosting service ends the server 30 seconds after asking it to stop
const MAX_SHUTDOWN = 20 * 1000;

/**
 * Settings come from config.env, but in production only from the environment.
 * Then trying that out on your own computer can't use the real database by
 * accident.
 */
const readSettings = () => {
  if (process.env.NODE_ENV !== 'production') {
    require('dotenv').config({
      path: path.join(__dirname, 'config.env'),
      quiet: true,
    });
  }

  const { findProblems, getDatabase } = require('./config/settings');
  const problems =
    process.env.NODE_ENV === 'production' ? findProblems(process.env) : [];
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return getDatabase(process.env);
};

/**
 * Finish what has been started, and accept nothing new. Open pages connect
 * again by themselves, to the server that takes over.
 *
 * It ends when nothing is left to do, so an email on its way is still sent.
 */
const stop = async (app, live) => {
  if (app.locals.isStopping) return;
  app.locals.isStopping = true;
  console.log('Stopping…');
  setTimeout(() => {
    console.error('Stopped before everything was finished.');
    process.exit(1);
  }, MAX_SHUTDOWN).unref();

  await live.close();
  await mongoose.disconnect();
  console.log('Stopped.');
};

const start = async () => {
  const database = readSettings();
  // Not at the top: these read their settings when they are loaded
  const app = require('./app');
  const live = require('./services/live');

  await mongoose.connect(database);
  console.log('Database connected');

  const server = http.createServer(app);
  live.attach(server);
  server.listen(process.env.PORT || 8001);
  await once(server, 'listening');

  // Only once each: a second Ctrl+C ends it at once
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => stop(app, live));
  }
  console.log(`Utthan is running on port ${server.address().port}`);
};

start().catch((err) => {
  console.error(`The server can't start.\n${err.message}`);
  process.exit(1);
});
