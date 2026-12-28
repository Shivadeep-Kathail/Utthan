import { scriptLoader } from '@/lib/scriptLoader';

const MAX_WIDTH = 400; // Google doesn't make the button wider

/**
 * Google's own login button. Google doesn't allow its script to be copied, and
 * the button has to be theirs, so that people can trust it.
 * https://developers.google.com/identity/gsi/web/reference/js-reference
 */
const loadGoogle = scriptLoader(
  'https://accounts.google.com/gsi/client',
  () => window.google?.accounts?.id,
  "Google login couldn't be loaded. Please use your email instead.",
);

// Google may only be set up once per page load, so it always tells this one
let listener = null;
let isSetUp = false;

/**
 * Get told when somebody has chosen their Google account. What we get is a
 * signed text that only the server can check.
 * Returns a function that stops it.
 */
export function onGoogleLogin(newListener) {
  listener = newListener;
  return () => {
    if (listener === newListener) listener = null;
  };
}

/** @returns {Promise<Function>} which puts the button into an element. */
export async function loadGoogleButton(clientId) {
  const google = await loadGoogle();
  if (!isSetUp) {
    google.initialize({
      client_id: clientId,
      callback: ({ credential }) => listener?.(credential),
    });
    isSetUp = true;
  }

  return (element, width) => {
    element.replaceChildren();
    google.renderButton(element, {
      // In the dark theme too: Google's black one is hard to see on our dark page
      theme: 'outline',
      text: 'continue_with',
      width: Math.min(Math.floor(width), MAX_WIDTH),
      locale: 'en', // like the rest of the website
    });
  };
}
