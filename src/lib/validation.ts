/** Client-side mirrors of the API's rules (app/core/constants.py), so forms fail fast with a useful message. */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME = /^[A-Za-z][A-Za-z0-9_]{3,15}$/;
const PASSWORD = /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9]).{8,32}$/;
const BOT_TOKEN = /^[0-9]{8,10}:[A-Za-z0-9_-]{35}$/;
const OTP = /^[A-Za-z0-9]{6}$/;

export function emailError(v: string): string | null {
  return EMAIL.test(v.trim()) ? null : 'Enter a valid email address.';
}

export function usernameError(v: string): string | null {
  const s = v.trim();
  if (USERNAME.test(s)) return null;
  if (s.length < 4 || s.length > 16) return 'Use 4–16 characters.';
  if (!/^[A-Za-z]/.test(s)) return 'Start with a letter.';
  return 'Only letters, digits and underscores.';
}

export function passwordError(v: string): string | null {
  if (PASSWORD.test(v)) return null;
  if (v.length < 8 || v.length > 32) return 'Use 8–32 characters.';
  return 'Include an uppercase letter, a lowercase letter and a digit.';
}

export function botTokenError(v: string): string | null {
  return BOT_TOKEN.test(v.trim())
    ? null
    : 'That does not look like a bot token (123456789:AA…). Get one from @BotFather.';
}

export function otpError(v: string): string | null {
  return OTP.test(v.trim()) ? null : 'Enter the 6-character code from the email.';
}

/** Login accepts an email or a username. */
export function isEmailLike(v: string): boolean {
  return v.includes('@');
}
