module.exports = (obj, ...allowedFields) => {
  const filteredObj = {};

  // obj is undefined when a request has no body
  Object.keys(obj ?? {}).forEach((key) => {
    if (allowedFields.includes(key)) {
      filteredObj[key] = obj[key];
    }
  });

  return filteredObj;
};
