// The apartment details from the client's sheet (migration 0006), as label/value rows for the apartment card.
export type PropertyDetails = {
  floor: string | null;
  size_sqm: number | string | null;
  rooms: number | string | null;
  has_elevator: boolean | null;
  balcony: string | null;
  parking: string | null;
  has_safe_room: boolean | null;
  listing_type: string | null;
  asking_price: number | string | null;
  notes: string | null;
  contract_note: string | null;
  parking_rental: string | null;
  has_photos: boolean | null;
};

export const PROPERTY_DETAILS_COLUMNS =
  "floor, size_sqm, rooms, has_elevator, balcony, parking, has_safe_room, listing_type, asking_price, notes, contract_note, parking_rental, has_photos";

export type Fact = { label: string; value: string; ltr?: boolean };

const yesNo = (v: boolean) => (v ? "יש" : "אין");
const num = (v: number | string) => String(Number(v));

/** The filled details, in a fixed order. Empty fields are left out. */
export function propertyFacts(p: PropertyDetails): Fact[] {
  const facts: (Fact | null)[] = [
    p.listing_type ? { label: "סוג", value: p.listing_type } : null,
    p.floor ? { label: "קומה", value: p.floor } : null,
    p.size_sqm !== null ? { label: "שטח", value: `${num(p.size_sqm)} מ״ר` } : null,
    p.rooms !== null ? { label: "חדרים", value: num(p.rooms) } : null,
    p.has_elevator !== null ? { label: "מעלית", value: yesNo(p.has_elevator) } : null,
    p.has_safe_room !== null ? { label: "ממ״ד", value: yesNo(p.has_safe_room) } : null,
    p.balcony ? { label: "מרפסת", value: p.balcony } : null,
    p.parking ? { label: "חניה", value: p.parking } : null,
    p.parking_rental ? { label: "חניה להשכרה", value: p.parking_rental } : null,
    p.asking_price !== null
      ? { label: "מחיר מבוקש", value: `${Number(p.asking_price).toLocaleString("he-IL")} ₪`, ltr: true }
      : null,
    p.contract_note ? { label: "חוזה בגיליון", value: p.contract_note } : null,
    p.notes ? { label: "הערות", value: p.notes } : null,
  ];
  return facts.filter((f): f is Fact => f !== null);
}
