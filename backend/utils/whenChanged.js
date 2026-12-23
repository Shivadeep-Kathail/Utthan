/**
 * A Mongoose validator that checks a value only when it is set or changed.
 * Records saved before a rule existed can then still be edited.
 */
module.exports = (path, isValid, message) => ({
  validator: function (value) {
    return !this.isModified(path) || isValid(value);
  },
  message,
});
