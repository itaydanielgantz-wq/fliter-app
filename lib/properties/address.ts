// The one way an apartment's address is written, on every screen and in every message: "רחוב מספר, דירה X, עיר".

export type AddressParts = { address: string; unit?: string | null; floor?: string | null; city?: string | null };

const clean = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

function floorText(floor: string): string {
  // The mark keeps the minus of a floor below ground on its left side inside Hebrew text.
  if (/^-?\d+$/.test(floor)) return `קומה ${floor.startsWith("-") ? "\u200e" : ""}${floor}`;
  return floor.startsWith("קומ") ? floor : `קומת ${floor}`;
}

/** What is missing is left out. The floor stands in for a missing flat number. */
export function formatAddress({ address, unit, floor, city }: AddressParts): string {
  const flat = clean(unit) ? `דירה ${clean(unit)}` : clean(floor) ? floorText(clean(floor)) : "";
  return [clean(address), flat, clean(city)].filter(Boolean).join(", ");
}
