// WhatsApp links. Nothing is ever sent from the app: Li or Tal opens the wa.me link on their own phone.

/**
 * An Israeli phone number in the international form wa.me expects (digits only, "972…"), or null when
 * the value is empty or not a valid Israeli number.
 *
 * Accepts a local number with a leading 0 (050-1234567, 03-1234567) or an international one
 * (972…, +972…, 00972…, also "+972 (0)50…"). Spaces, dashes, parentheses and dots are ignored.
 * The national part (without the 0) must be: mobile 5X + 7 digits, 07X + 7 digits, or a landline
 * 2/3/4/8/9 + 7 digits.
 */
export function toWaNumber(phone: string): string | null {
  if (typeof phone !== "string") return null;
  let digits = phone.trim().replace(/[\s\-().\u200e\u200f]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;

  let national: string;
  if (digits.startsWith("00972")) national = digits.slice(5);
  else if (digits.startsWith("972")) national = digits.slice(3);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else return null;
  if (national.startsWith("0")) national = national.slice(1); // "+972 (0)50…"

  const valid = /^5\d{8}$/.test(national) || /^7\d{8}$/.test(national) || /^[2-489]\d{7}$/.test(national);
  return valid ? `972${national}` : null;
}

/** `https://wa.me/972…?text=…`, or null when the phone is empty or invalid. */
export function waLink(phone: string, text: string): string | null {
  const number = toWaNumber(phone);
  if (!number) return null;
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}
