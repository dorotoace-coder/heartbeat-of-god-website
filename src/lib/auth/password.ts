/**
 * One password rule for every screen that sets a password (sign-up, reset, invitations).
 * Signing in with an older, shorter password still works; this only applies to new passwords.
 * The server-side Supabase setting is separate and is not changed here.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_RULE = `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
export const passwordTooShort = (password: string) => password.length < PASSWORD_MIN_LENGTH;
