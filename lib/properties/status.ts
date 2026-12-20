// Apartment statuses and their Hebrew labels (class `status status-<value>`, DESIGN.md).
export const PROPERTY_STATUS_LABELS = { occupied: "מושכרת", vacant: "פנויה" } as const;
export type PropertyStatus = keyof typeof PROPERTY_STATUS_LABELS;

// Property photo kinds (handover = מסירה, moveout = עזיבה).
export type PhotoKind = "handover" | "moveout";
export const PHOTO_KIND_LABELS: Record<PhotoKind, string> = {
  handover: "מסירה",
  moveout: "עזיבה",
};
