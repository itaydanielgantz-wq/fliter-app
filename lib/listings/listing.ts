// An empty apartment on its way to a post: the text, the time and the next step. Pure, so it is unit-tested.
import { addDays, todayInIsrael } from "@/lib/leases/reminders";
import { monthlyRent } from "@/lib/dashboard/tiles";
import { formatShekels } from "@/lib/tickets/format";

export const LISTING_PHONE = "054-660-4032";
export const LISTING_CONTACT = `טל פליטר, ${LISTING_PHONE}`;
export const MAX_LISTING_TEXT = 4000;
/** Two posts a day (my choice until Tal says how many): the groups remove whoever floods them. */
export const SLOTS = ["10:00", "18:00"] as const;

type Num = number | string | null;
export type ListingApartment = {
  address: string;
  city: string;
  floor: string | null;
  rooms: Num;
  size_sqm: Num;
  has_elevator: boolean | null;
  has_safe_room: boolean | null;
  balcony: string | null;
  parking: string | null;
  asking_price: Num;
};
export type Slot = { publish_on: string; publish_at: string };
export type Listing = Slot & { posted_at: string | null };

/** The street without the house number: a post is public, and an empty apartment's exact address stays private. */
function street(address: string): string {
  return address.split(/\d/)[0].replace(/[\s,\-–]+$/, "").trim();
}

export function publicArea({ address, city }: { address: string; city: string }): string {
  return [city, street(address)].filter(Boolean).join(", ");
}

const has = (v: string | null) => v !== null && v.trim() !== "" && !/^(לא|אין|איו|0$)/.test(v.trim());

function balconyWord(v: string): string {
  if (v.includes("גינה")) return "גינה";
  return v.includes("סגורה") ? "מרפסת סגורה" : "מרפסת";
}

/** The post, written from the apartment's card. Only details that are filled in. */
export function listingText(p: ListingApartment): string {
  const rent = monthlyRent(p.asking_price);
  const size = [
    p.rooms !== null ? `${Number(p.rooms)} חדרים` : null,
    p.size_sqm !== null ? `${Number(p.size_sqm)} מ״ר` : null,
    p.floor ? `קומה ${p.floor}` : null,
  ].filter(Boolean);
  const extras = [
    p.has_elevator ? "מעלית" : null,
    p.has_safe_room ? "ממ״ד" : null,
    has(p.balcony) ? balconyWord(p.balcony!) : null,
    has(p.parking) ? "חניה" : null,
  ].filter(Boolean);
  const facts = [size.join(" · "), extras.join(" · ")].filter(Boolean).join("\n");
  return [
    `להשכרה ב${publicArea(p)}`,
    facts,
    rent === null ? "" : `שכר דירה: ${formatShekels(rent)} בחודש`,
    `לפרטים ולתיאום ביקור:\n${LISTING_CONTACT}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export type Stage = "photos" | "price" | "schedule" | "waiting" | "posted";

/** What the apartment waits for now. A price or photos that went missing pull it out of the queue. */
export function stageOf(p: { photos: number; asking_price: Num }, listing: Listing | null): Stage {
  if (listing?.posted_at) return "posted";
  if (p.photos === 0) return "photos";
  if (monthlyRent(p.asking_price) === null) return "price";
  return listing ? "waiting" : "schedule";
}

function israelTime(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
}

/** The first free posting time from now on. Not on Friday evening or on Saturday. */
export function nextSlot(now: Date, taken: Slot[]): Slot {
  const today = todayInIsrael(now);
  const time = israelTime(now);
  const used = new Set(taken.map((t) => `${t.publish_on} ${t.publish_at.slice(0, 5)}`));
  for (let i = 0; ; i++) {
    const day = addDays(today, i);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday === 6) continue;
    for (const at of SLOTS) {
      if (weekday === 5 && at === "18:00") continue;
      if (i === 0 && at <= time) continue;
      if (!used.has(`${day} ${at}`)) return { publish_on: day, publish_at: at };
    }
  }
}

export function isDue(l: Listing, today: string): boolean {
  return l.posted_at === null && l.publish_on <= today;
}
