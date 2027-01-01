import axiosClient from '@/api/axiosClient';

/**
 * Auth & user API calls.
 *
 * Convention: every function returns the parsed JSON body (response.data).
 * signup, login, loginWithGoogle, updatePassword and resetPassword set the
 * httpOnly login cookie. The token is never in the response body, so nothing here handles it.
 */

// ── Public auth ────────────────────────────────────────────────

export function signup({ name, email, password, passwordConfirm }) {
  return axiosClient
    .post('/users/signup', { name, email, password, passwordConfirm })
    .then((res) => res.data);
}

export function login({ email, password }) {
  return axiosClient
    .post('/users/login', { email, password })
    .then((res) => res.data);
}

/**
 * What Google's button needs. Response: { data: { clientId: string | null } }
 * Null when the server isn't set up for it.
 */
export function getGoogle() {
  return axiosClient.get('/users/google').then((res) => res.data);
}

/**
 * `credential` is what Google's button returned. `password` is only needed
 * once, to connect Google to an account that was made without it.
 *
 * Errors: 401 (login not accepted or too old), 403 (wrong password, or a
 * deactivated account), 409 (needs the password), 503 (not available)
 */
export function loginWithGoogle({ credential, password }) {
  return axiosClient
    .post('/users/google', { credential, password })
    .then((res) => res.data);
}

export function logout() {
  return axiosClient.post('/users/logout').then((res) => res.data);
}

export function forgotPassword({ email }) {
  return axiosClient
    .post('/users/forgotPassword', { email })
    .then((res) => res.data);
}

/** `code` is from the link in the email. It must never be part of an address. */
export function resetPassword(code, { password, passwordConfirm }) {
  return axiosClient
    .patch('/users/resetPassword', { code, password, passwordConfirm })
    .then((res) => res.data);
}

// ── Protected (require cookie) ─────────────────────────────────

export function getMe() {
  return axiosClient.get('/users/me').then((res) => res.data);
}

export function updateMe(fields) {
  return axiosClient.patch('/users/updateMe', fields).then((res) => res.data);
}

export function updatePassword({ passwordCurrent, password, passwordConfirm }) {
  return axiosClient
    .patch('/users/updatePassword', { passwordCurrent, password, passwordConfirm })
    .then((res) => res.data);
}

/**
 * Erases the account for good. `password`, or the `email` of somebody who only
 * uses Google. Returns 204.
 *
 * Errors: 403 (wrong password or address), 409 (the only admin, or a demo
 * account), 429 (too many wrong ones)
 */
export function deleteMe({ password, email }) {
  return axiosClient.delete('/users/deleteMe', { data: { password, email } });
}
