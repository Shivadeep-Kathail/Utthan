const TIMEOUT_MS = 15000;

/**
 * Make a function that loads a script from another company's server, for those
 * that can't be part of our own. Loading it on demand means that a slow or
 * blocked one can't hold up the rest of the site.
 *
 * @param {string} url
 * @param {() => any} read  what the script puts on the page, once it is there
 * @param {string} message  for the visitor, when it is blocked, slow or broken
 * @returns {() => Promise<any>} Calling it again after a failure starts over.
 */
export function scriptLoader(url, read, message) {
  let loading = null;

  return () => {
    const loaded = read();
    if (loaded) return Promise.resolve(loaded);

    loading ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const finish = () => {
        clearTimeout(timer);
        const result = read();
        if (result) {
          resolve(result);
          return;
        }
        script.remove();
        loading = null;
        reject(new Error(message));
      };
      const timer = setTimeout(finish, TIMEOUT_MS);
      script.src = url;
      script.onload = finish;
      script.onerror = finish;
      document.head.append(script);
    });
    return loading;
  };
}
