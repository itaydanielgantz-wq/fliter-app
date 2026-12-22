/**
 * Tal and Li sign in with a username, not an email. Supabase Auth only knows emails, so a username becomes a
 * fixed address that receives no mail ("tal" → tal@users.fliter.internal). A Hebrew username works too: its
 * letters are written as hex. scripts/set-user.ts creates the users with the same function.
 */
export const USERNAME_DOMAIN = "users.fliter.internal";
export const MIN_PASSWORD_LENGTH = 10;

/** The address for a username, or null when it can't be one. */
export function usernameToEmail(input: string): string | null {
  const name = input.normalize("NFC").trim().toLowerCase();
  if (/^[a-z0-9][a-z0-9._-]{0,31}$/.test(name) && !name.startsWith("u-")) return `${name}@${USERNAME_DOMAIN}`;
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._-]{0,14}$/u.test(name) || /^[\x00-\x7f]*$/.test(name)) return null;
  const hex = [...new TextEncoder().encode(name)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex.length <= 62 ? `u-${hex}@${USERNAME_DOMAIN}` : null;
}

export type NewPasswordCheck = { ok: true } | { ok: false; message: string };

export function checkNewPassword(current: string, next: string, again: string): NewPasswordCheck {
  if (!current) return { ok: false, message: "נא להזין את הסיסמה הנוכחית." };
  if (next.length < MIN_PASSWORD_LENGTH) return { ok: false, message: `הסיסמה החדשה צריכה לפחות ${MIN_PASSWORD_LENGTH} תווים.` };
  if (next === current) return { ok: false, message: "הסיסמה החדשה זהה לנוכחית." };
  if (next !== again) return { ok: false, message: "שתי הסיסמאות החדשות לא זהות." };
  return { ok: true };
}
