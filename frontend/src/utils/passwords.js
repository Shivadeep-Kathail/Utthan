import { z } from 'zod/v4';

const MIN_LENGTH = 8;
// The backend can't check more than this (backend/models/userModel.js)
const MAX_BYTES = 72;

export const PASSWORDS_DIFFER = 'Passwords do not match';

export const isLongEnough = (password) => password.length >= MIN_LENGTH;

/** A password that somebody chooses. */
export const newPasswordSchema = z
  .string()
  .min(MIN_LENGTH, `Password must be at least ${MIN_LENGTH} characters`)
  .refine(
    (password) => new TextEncoder().encode(password).length <= MAX_BYTES,
    'This password is too long. Use at most 72 letters, or 24 in Hindi.',
  );
