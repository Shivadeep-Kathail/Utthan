import { mergeConfig } from 'vite';
import config from '../vite.config.js';

/**
 * `npm run dev`, for localDevelopment.spec.js. What Vite prepares goes into a
 * folder of its own, so that it doesn't get in the way of the one you are using.
 */
export default mergeConfig(config, {
  cacheDir: 'node_modules/.browser-tests/vite',
});
