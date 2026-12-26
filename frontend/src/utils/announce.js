/**
 * Says something to people who use a screen reader, when it has finished with
 * what it is reading. For changes that others see, such as a button that is
 * busy. One place for the whole site, because a new one isn't read at once.
 */
const region = document.createElement('div');
region.setAttribute('aria-live', 'polite');
region.className = 'sr-only';
document.body.append(region);

let timer;

export function announce(text) {
  clearTimeout(timer);
  region.textContent = text;
  // Otherwise people find it again when they read the page to its end
  timer = setTimeout(() => { region.textContent = ''; }, 2000);
}
