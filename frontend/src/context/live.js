import { createContext, useContext, useEffect } from 'react';

/** Filled by LiveProvider. */
export const LiveContext = createContext(null);

/**
 *   connection      the live connection, or null when there is none (yet)
 *   openConnection  ask for one. Logged-in users always have one
 */
export function useLive() {
  const context = useContext(LiveContext);
  if (context === null) {
    throw new Error('useLive must be used within a LiveProvider');
  }
  return context;
}

/**
 * Get the current totals of a public campaign, now and whenever they change.
 * `onProgress` gets the totals, and whether they are the first ones after
 * connecting: what they add may have been given long ago. It must stay the
 * same function between renders.
 */
export function useLiveProgress(slug, onProgress) {
  const { connection, openConnection } = useLive();

  useEffect(() => { openConnection(); }, [openConnection]);

  useEffect(() => {
    if (!connection) return undefined;

    let isFirst = true;
    const watch = () => {
      isFirst = true;
      connection.emit('watch', slug);
    };
    const receive = (progress) => {
      if (progress.slug !== slug) return;
      onProgress(progress, isFirst);
      isFirst = false;
    };
    connection.on('progress', receive);
    // Also after an interruption. The server answers with the current totals,
    // so it doesn't matter what was missed.
    connection.on('connect', watch);
    if (connection.connected) watch();

    return () => {
      connection.off('progress', receive);
      connection.off('connect', watch);
      if (connection.connected) connection.emit('watch', null);
    };
  }, [connection, slug, onProgress]);
}
