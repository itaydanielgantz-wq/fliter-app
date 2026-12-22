// Apartment statuses and their Hebrew labels (class `status status-<value>`, DESIGN.md).
export const PROPERTY_STATUS_LABELS = { occupied: "מושכרת", vacant: "פנויה" } as const;
export type PropertyStatus = keyof typeof PROPERTY_STATUS_LABELS;

// Property photo kinds (handover = מסירה, moveout = עזיבה, listing = the photos the apartment was advertised with).
export type PhotoKind = "handover" | "moveout" | "listing";
export const PHOTO_KIND_LABELS: Record<PhotoKind, string> = {
  handover: "מסירה",
  moveout: "עזיבה",
  listing: "פרסום",
};

export function isPhotoKind(v: unknown): v is PhotoKind {
  return typeof v === "string" && Object.hasOwn(PHOTO_KIND_LABELS, v);
}
