import { useState } from 'react';

/**
 * A question in a <ConfirmDialog> about one of several things. What it is
 * about stays the same while the dialog closes.
 *
 *   about, isOpen   for the dialog
 *   ask(about)      open it
 *   close()
 */
export function useQuestion() {
  const [question, setQuestion] = useState({ about: null, isOpen: false });
  return {
    ...question,
    ask: (about) => setQuestion({ about, isOpen: true }),
    close: () => setQuestion((current) => ({ ...current, isOpen: false })),
  };
}
