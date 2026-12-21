import { toWaNumber } from "@/lib/whatsapp/link";

// Reads a pasted vendor list (from WhatsApp, Excel or a note) into rows Li previews before saving.

export type ParsedVendor = { name: string; phone: string; trades: string[]; commission: number | null };

// Field separators: tab, |, comma, en dash, em dash, or a hyphen with spaces around it.
// A phone's own dashes (050-1234567) have no spaces, so they are not separators.
const SEPARATOR = /\t|\||,|–|—|\s-\s/;
// A whole field made only of phone characters: optional +, then digits with spaces, dashes, dots or parentheses.
const PHONE_FIELD = /^\+?[\d\s\-().]+$/;
const PERCENT_FIELD = /^(?:עמלה:?\s*)?\d{1,3}(?:\.\d{1,2})?\s*%$/;
// Phone-like runs inside a longer field ("חיים 050-7654321").
const PHONE_IN_TEXT = /\+?\d[\d\-.() ]{6,}\d/g;

function digitCount(s: string): number {
  return s.replace(/\D/g, "").length;
}

/**
 * Finds the phone among the fields, in this order: a whole field that is a valid Israeli number; a valid
 * number inside a field (the rest of the field is kept); a whole field that is only phone characters with
 * 7+ digits but not a valid number (kept as written so the preview can flag it). Digits in a name that are
 * not a valid number ("חשמל 2000") stay in the name.
 */
function findPhone(fields: string[]): { phone: string; rest: string[] } {
  const wholeValid = fields.findIndex((f) => PHONE_FIELD.test(f) && toWaNumber(f));
  if (wholeValid >= 0) return { phone: fields[wholeValid], rest: fields.filter((_, i) => i !== wholeValid) };

  for (let i = 0; i < fields.length; i++) {
    for (const m of fields[i].matchAll(PHONE_IN_TEXT)) {
      const candidate = m[0].trim();
      if (toWaNumber(candidate)) {
        const left = fields[i].replace(m[0], " ").replace(/\s+/g, " ").trim();
        const rest = [...fields];
        if (left) rest[i] = left;
        else rest.splice(i, 1);
        return { phone: candidate, rest };
      }
    }
  }

  const wholeInvalid = fields.findIndex((f) => PHONE_FIELD.test(f) && digitCount(f) >= 7);
  if (wholeInvalid >= 0) return { phone: fields[wholeInvalid], rest: fields.filter((_, i) => i !== wholeInvalid) };

  return { phone: "", rest: fields };
}

function parseLine(line: string): ParsedVendor | null {
  const fields = line
    .split(SEPARATOR)
    .map((f) => f.trim())
    .filter(Boolean);
  if (fields.length === 0) return null;

  // "10%" or "עמלה 10%" is the vendor's commission.
  const percentAt = fields.findIndex((f) => PERCENT_FIELD.test(f));
  const commission = percentAt < 0 ? null : (readPercent(fields[percentAt].replace(/^עמלה:?\s*/, "")) ?? null);
  if (commission !== null) fields.splice(percentAt, 1);

  const { phone, rest } = findPhone(fields);
  const [name = "", ...tradeFields] = rest;
  const trades = tradeFields
    .flatMap((f) => f.split("/"))
    .map((t) => t.trim())
    .filter(Boolean);
  if (!name && !phone) return null;
  return { name, phone, trades, commission };
}

/** One vendor per non-empty line: name (first text field), phone (found by pattern, or ""), trades (the rest). */
export function parseVendorList(text: string): ParsedVendor[] {
  return text
    .split(/\r?\n/)
    .map(parseLine)
    .filter((v): v is ParsedVendor => v !== null);
}

/** "10%" or "7.5" → the number. Empty → null. Not a percent between 0 and 100 → undefined. */
export function readPercent(text: string): number | null | undefined {
  const clean = text.replace(/[%\s]/g, "");
  if (clean === "") return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return undefined;
  const n = Number(clean);
  return n <= 100 ? n : undefined;
}

/** "חשמל, מזגנים / גז" → ["חשמל", "מזגנים", "גז"] (comma or slash separated, duplicates dropped). */
export function splitTrades(text: string): string[] {
  const out: string[] = [];
  for (const t of text.split(/[,/،]/).map((s) => s.trim())) {
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}
