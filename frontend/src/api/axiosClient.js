import axios from 'axios';
import { normalizeError } from '@/utils/apiError';

/**
 * Configured Axios instance for all API requests.
 *
 * Auth contract:
 * - Backend uses httpOnly `jwt` cookie — never a bearer token.
 * - `withCredentials: true` sends cookies on every request.
 * - No localStorage/sessionStorage for tokens, no Authorization header.
 *
 * Future API modules (auth.api.js, campaigns.api.js, etc.) should import
 * this client rather than creating their own Axios instance.
 */
const axiosClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let authErrorListener = null;

/**
 * Requests that onAuthError is not told about.
 *
 * /users/me is the one the listener uses to check the session, so reporting
 * it would start a loop. The bell's number is loaded in the background: when
 * the session has ended, somebody reading a public page can keep reading.
 */
const UNREPORTED = ['/users/me', '/notifications/unread-count'];

/**
 * Get told when any request is refused with a 401 or 403. AuthContext uses it
 * to notice a session that ended or a role that changed.
 * Returns a function that stops it.
 */
export function onAuthError(listener) {
  authErrorListener = listener;
  return () => {
    if (authErrorListener === listener) authErrorListener = null;
  };
}

/** Response interceptor — normalize all errors into ApiError instances. */
axiosClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const apiError = normalizeError(error);
    const isRefused = apiError.status === 401 || apiError.status === 403;
    if (isRefused && !UNREPORTED.includes(apiError.requestUrl)) authErrorListener?.();
    return Promise.reject(apiError);
  },
);

export default axiosClient;
