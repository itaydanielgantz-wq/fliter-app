export const REMOVED = "[הוסר]";

/** 8 or 9 digits, also with spaces, dashes or slashes between them, that are not part of a longer number. */
const CANDIDATE = /(?<![\d,.])\d(?:[ \-/]?\d){7,8}(?!\d|[,.]\d)/g;
const LABEL = /(?:ת\s?[."״']{0,2}\s?ז|זהות)[^\d]{0,12}$/;
const LANDLINE = /^0[2-9][ -]\d{3}[ -]?\d{4}$/;

/** The check digit of an Israeli ID number. */
function isValidId(digits: string): boolean {
  const sum = [...digits.padStart(9, "0")].reduce((total, d, i) => {
    const n = Number(d) * ((i % 2) + 1);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  return sum % 10 === 0;
}

/**
 * Takes ID numbers (ת.ז.) out of a contract's text. A bare run of 8 or 9 digits always goes; one written with
 * separators goes when it is called an ID number or its check digit is right. Phones, sums and dates stay.
 */
export function removeIdNumbers(text: string): { text: string; removed: number } {
  let removed = 0;
  const out = text.replace(CANDIDATE, (match, offset: number) => {
    const before = text.slice(Math.max(0, offset - 24), offset);
    const digits = match.replace(/\D/g, "");
    if (/972[ -]?$/.test(before) || LANDLINE.test(match)) return match;
    if (match !== digits && !LABEL.test(before) && !isValidId(digits)) return match;
    removed++;
    return REMOVED;
  });
  return { text: out, removed };
}
