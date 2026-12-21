// Which apartment a contract belongs to: the choices, and a guess from the file name or the contract's address.
// Pure, shared by the browser and the server, unit-tested. A guess only fills the picker; Li sees it and can change it.

/** The picker's value for an apartment that is not in the list yet. */
export const NEW_APARTMENT = "new";

export type ContractApartment = {
  id: string;
  address: string;
  unit: string | null;
  city: string;
  ownerName: string | null;
  /** Its active lease already has a contract file: another contract is refused until that lease ends or is renewed. */
  hasContract: boolean;
  /** Its active lease (from the apartments sheet), which the contract will complete. */
  lease: { endDate: string | null; tenants: string[] } | null;
};

export function apartmentLabel(a: Pick<ContractApartment, "address" | "unit" | "city">): string {
  return [a.address, a.unit ? `דירה ${a.unit}` : "", a.city].filter(Boolean).join(", ");
}

const FILLER = new Set(["רחוב", "רח", "שדרות", "שד"]);

/** Words and numbers only: no quotes, punctuation or "רחוב"; "15א" stays one word, "15/3" becomes two. */
function words(text: string): string[] {
  return text
    .normalize("NFC")
    .replace(/["'׳״]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter((w) => w && !FILLER.has(w));
}

/** Where `part` ends inside `all` as consecutive words, or -1. */
function endOf(all: string[], part: string[]): number {
  if (part.length === 0) return -1;
  for (let i = 0; i + part.length <= all.length; i++) if (part.every((w, j) => all[i + j] === w)) return i + part.length;
  return -1;
}

export function mentionsAddress(text: string, address: string): boolean {
  return endOf(words(text), words(address)) !== -1;
}

/**
 * The one apartment this text names, or null when none or more than one fits. The street and number must both
 * appear; the flat number ("דירה 3", "15/3") decides between flats in one building and rules out a wrong one.
 */
export function guessApartment<A extends Pick<ContractApartment, "address" | "unit">>(text: string, apartments: A[]): A | null {
  const all = words(text);
  const fits = apartments.filter((a) => {
    const address = words(a.address);
    if (!address.some((w) => /\d/.test(w))) return false; // a street with no number names no apartment
    const end = endOf(all, address);
    if (end === -1) return false;
    const next = all[end];
    const unit = next === "דירה" ? all[end + 1] : /^\d+$/.test(next ?? "") ? next : null;
    return !unit || !a.unit || words(a.unit).join(" ") === unit;
  });
  return fits.length === 1 ? fits[0] : null;
}
