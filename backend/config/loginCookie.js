/**
 * The options of the cookie that keeps somebody logged in. Logging out needs
 * exactly the same ones, or the browser keeps the cookie.
 *
 *   httpOnly  scripts can't read it
 *   sameSite  another website can link to us, but can't change anything here in
 *             the name of somebody who is logged in
 *   secure    never sent without encryption. Not on your own computer, where
 *             there is none
 */
module.exports = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
});
