import { z } from 'zod/v4';

// The backend can't check more than this (backend/models/userModel.js)
const MAX_BYTES = 72;

/** A password that somebody chooses. */
export const newPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .refine(
    (password) => new TextEncoder().encode(password).length <= MAX_BYTES,
    'This password is too long. Use at most 72 letters, or 24 in Hindi.',
  );
