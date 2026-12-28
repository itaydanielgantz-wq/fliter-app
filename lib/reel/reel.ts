// What an apartment's reel says and when it is out of date. Pure, so it is unit-tested.
import { createHash } from "node:crypto";
import { monthlyRent } from "@/lib/dashboard/tiles";
import { LISTING_PHONE, publicArea, type ListingApartment } from "@/lib/listings/listing";
import { formatShekels } from "@/lib/tickets/format";

export const MAX_SHOTS = 8;

export type ReelTexts = { dealLabel: string; priceText: string; hookLine: string; strip: string; phone: string };
export type ShotPlan = { hook: number; cover: number; order: { index: number; label: string }[] };
type ReelApartment = Pick<ListingApartment, "address" | "city" | "rooms" | "size_sqm" | "asking_price">;

/** The neighbourhood when the card has one ("תל אביב (נווה שאנן)"), else the city and the street. No house number. */
function place(p: ReelApartment): string {
  const [, city, area] = p.city.match(/^(.+?)\s*\((.+)\)$/) ?? [];
  return area ? `${area}, ${city}` : publicArea(p);
}

/** The words on the video, from the apartment's card. Null without a monthly rent: the reel opens with it. */
export function reelTexts(p: ReelApartment): ReelTexts | null {
  const rent = monthlyRent(p.asking_price);
  if (rent === null) return null;
  const price = formatShekels(rent);
  const rooms = p.rooms === null ? "" : Number(p.rooms) === 1 ? "חדר אחד" : `${Number(p.rooms)} חדרים`;
  const size = p.size_sqm === null ? "" : `${Number(p.size_sqm)} מ״ר`;
  return {
    dealLabel: "להשכרה",
    priceText: price,
    hookLine: [rooms, place(p)].filter(Boolean).join(" · "),
    strip: [rooms, size, price].filter(Boolean).join(" · "),
    phone: LISTING_PHONE,
  };
}

/** A fingerprint of everything the reel shows. Another one means the reel is out of date. */
export function reelSource(p: ReelApartment, photos: string[]): string {
  return createHash("sha256").update(JSON.stringify([reelTexts(p), photos])).digest("hex");
}

/** When Claude can't look at the photos: upload order, the first one opens, no room labels. */
export function fallbackPlan(count: number): ShotPlan {
  return { hook: 0, cover: 0, order: Array.from({ length: Math.min(count, MAX_SHOTS) }, (_, index) => ({ index, label: "" })) };
}
