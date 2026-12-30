import { useEffect, useState } from 'react';

/**
 * Something to print, as it is now. It is loaded once, and never by itself
 * again: what is on the paper must not change while somebody looks at it.
 *
 *   content  what the server sent, or undefined
 *   error    why it couldn't be loaded, or undefined
 *   reload   try again after an error
 *
 * `load` is a function of src/api that gets the `id`. For another document,
 * use this in a component with another `key`.
 */
export function useDocument(load, id) {
  const [loaded, setLoaded] = useState({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isLatest = true;
    load(id)
      .then(({ data: content }) => ({ content }), (error) => ({ error }))
      .then((answer) => { if (isLatest) setLoaded(answer); });
    return () => { isLatest = false; };
  }, [load, id, attempt]);

  const reload = () => {
    setLoaded({});
    setAttempt((last) => last + 1);
  };

  return { ...loaded, reload };
}
