/** With one full stop at the end, whether it had one already or not. */
module.exports = (text) => text.trim().replace(/\.?$/, '.');
