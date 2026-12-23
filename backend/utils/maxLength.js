const whenChanged = require('./whenChanged');

const NAME = 100; // of a person or an item
const ADDRESS = 500;

const getMessage = (label, max) =>
  `${label} can have at most ${max} characters.`;

/** A Mongoose validator for text that is new or was changed. */
const maxLength = (path, label, max) =>
  whenChanged(
    path,
    (text) => !text || text.length <= max,
    getMessage(label, max),
  );

module.exports = { ADDRESS, NAME, getMessage, maxLength };
