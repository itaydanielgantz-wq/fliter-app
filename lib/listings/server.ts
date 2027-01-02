import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { nextSlot, stageOf, type Listing, type ListingApartment, type Slot } from "./listing";

export const LISTING_COLUMNS =
  "id, address, city, unit, floor, rooms, size_sqm, has_elevator, has_safe_room, balcony, parking, asking_price, vacant_since, status, listings(body, publish_on, publish_at, posted_at), property_photos(path, taken_at), reels(path, cover_path, made_from)";

export type ListingRow = ListingApartment & {
  id: string;
  unit: string | null;
  vacant_since: string | null;
  status: string;
  /** One row per apartment, so the API returns an object; null when it has no time yet. */
  listings: (Listing & { body: string | null }) | null;
  property_photos: { path: string }[];
  /** The apartment's video, if one was made (app/api/reels). */
  reels: { path: string; cover_path: string; made_from: string } | null;
};

/** The vacant apartments with their advertising photos (oldest first) and their place in the queue. */
export async function vacantListings(supabase: SupabaseClient, id?: string): Promise<ListingRow[]> {
  let query = supabase
    .from("properties")
    .select(LISTING_COLUMNS)
    .eq("status", "vacant")
    .is("archived_at", null)
    .eq("property_photos.kind", "listing")
    .order("taken_at", { referencedTable: "property_photos" });
  if (id) query = query.eq("id", id);
  const { data, error } = await query;
  if (error) throw new Error(`vacantListings: ${error.code}`);
  return data as unknown as ListingRow[];
}

/**
 * The automatic step: once a vacant apartment has photos and a rent, it takes the next free posting time.
 * Called after photos are uploaded and after the card is saved. Does nothing when something is missing or when it
 * already has a time. Returns the time it took.
 */
export async function scheduleIfReady(supabase: SupabaseClient, propertyId: string): Promise<Slot | null> {
  const [row] = await vacantListings(supabase, propertyId);
  if (!row || stageOf({ photos: row.property_photos.length, asking_price: row.asking_price }, row.listings) !== "schedule") return null;
  const { data: taken } = await supabase.from("listings").select("publish_on, publish_at").is("posted_at", null);
  const slot = nextSlot(new Date(), (taken ?? []) as Slot[]);
  const { error } = await supabase.from("listings").insert({ property_id: propertyId, ...slot });
  return error ? null : slot;
}
