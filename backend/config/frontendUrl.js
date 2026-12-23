/** Where the website runs: allowed to call the API, and used in emails. */
module.exports = (process.env.FRONTEND_URL || 'http://localhost:8081').replace(
  /\/+$/,
  '',
);
