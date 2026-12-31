/**
 * The built website (frontend/dist). In production this server delivers it, so
 * that the pages, the API and the live connection share one address.
 *
 * On your own computer Vite does that, on a port of its own. The tests set
 * WEBSITE_DIR.
 */
const fs = require('fs');
const path = require('path');
const compression = require('compression');
const express = require('express');

const isWanted =
  process.env.WEBSITE_DIR || process.env.NODE_ENV === 'production';
const DIRECTORY = path.resolve(
  process.env.WEBSITE_DIR || path.join(__dirname, '../../frontend/dist'),
);
const PAGE = 'index.html';

if (isWanted && !fs.existsSync(path.join(DIRECTORY, PAGE))) {
  throw new Error(
    'The website is not built. Run "npm run build" in frontend/ first.',
  );
}

// These have answers of their own, also when there is nothing to find
const NOT_A_PAGE = /^\/(api|uploads|socket\.io)(\/|$)/i;

const website = express.Router();

website.use((req, res, next) => {
  const isPageOrFile =
    ['GET', 'HEAD'].includes(req.method) && !NOT_A_PAGE.test(req.path);
  next(isPageOrFile ? undefined : 'router');
});

website.use(compression());

website.use(
  // Vite names these after their content, so a changed file has a new name
  '/assets',
  express.static(path.join(DIRECTORY, 'assets'), {
    immutable: true,
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);
website.use(express.static(DIRECTORY, { index: false, redirect: false }));

/**
 * All pages are the same file: the website looks at the address by itself, also
 * for pages that don't exist. The browser asks each time whether it is still
 * the newest, because it leads to the files above.
 */
website.use((req, res, next) => {
  // Something like /favicon.png, that isn't there
  if (path.posix.basename(req.path).includes('.')) return next();
  res.set('Cache-Control', 'no-cache');
  res.locals.isPage = true; // for the log, which doesn't know their addresses
  res.sendFile(PAGE, { root: DIRECTORY, cacheControl: false });
});

/** Express middleware, which does nothing where Vite delivers the website. */
exports.serve = isWanted ? website : (req, res, next) => next();
