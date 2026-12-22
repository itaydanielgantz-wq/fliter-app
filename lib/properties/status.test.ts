import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isPhotoKind, PHOTO_KIND_LABELS } from "./status";

describe("photo kinds", () => {
  it("has a kind for the photos an apartment was advertised with, apart from handover and moveout", () => {
    expect(PHOTO_KIND_LABELS).toEqual({ handover: "מסירה", moveout: "עזיבה", listing: "פרסום" });
  });

  it("accepts only the known kinds", () => {
    expect(isPhotoKind("listing")).toBe(true);
    expect(isPhotoKind("handover")).toBe(true);
    expect(isPhotoKind("other")).toBe(false);
    expect(isPhotoKind("toString")).toBe(false);
  });

  it("the database allows exactly the same kinds", () => {
    const sql = readFileSync("supabase/migrations/0015_listing_photos.sql", "utf8");
    const allowed = [...(sql.match(/kind in \(([^)]*)\)/)?.[1] ?? "").matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(allowed.sort()).toEqual(Object.keys(PHOTO_KIND_LABELS).sort());
  });
});
