import { describe, expect, it } from "vitest";
import { coverPath, type CoverPhoto } from "./cover";

const photo = (path: string, more: Partial<CoverPhoto> = {}): CoverPhoto => ({
  path,
  kind: "listing",
  taken_at: "2026-01-01T10:00:00Z",
  is_cover: false,
  ...more,
});

describe("coverPath", () => {
  it("is null without photos", () => {
    expect(coverPath([])).toBeNull();
  });

  it("takes the chosen photo, whatever its kind and date", () => {
    expect(coverPath([photo("a.jpg"), photo("b.jpg", { kind: "moveout", is_cover: true }), photo("c.jpg")])).toBe("b.jpg");
  });

  it("without a choice, prefers advertising photos, then handover, then moveout", () => {
    const moveout = photo("m.jpg", { kind: "moveout", taken_at: "2026-09-01T10:00:00Z" });
    const handover = photo("h.jpg", { kind: "handover", taken_at: "2026-05-01T10:00:00Z" });
    expect(coverPath([moveout, handover, photo("l.jpg")])).toBe("l.jpg");
    expect(coverPath([moveout, handover])).toBe("h.jpg");
    expect(coverPath([moveout])).toBe("m.jpg");
  });

  it("within a kind, takes the newest, and always the same one when the dates are equal", () => {
    expect(coverPath([photo("old.jpg"), photo("new.jpg", { taken_at: "2026-02-01T10:00:00Z" })])).toBe("new.jpg");
    expect(coverPath([photo("b.jpg"), photo("a.jpg")])).toBe("a.jpg");
    expect(coverPath([photo("a.jpg"), photo("b.jpg")])).toBe("a.jpg");
  });

  it("skips iPhone HEIC files, which most browsers can't show", () => {
    expect(coverPath([photo("x.heic", { is_cover: true }), photo("y.HEIF"), photo("z.jpg", { kind: "handover" })])).toBe("z.jpg");
    expect(coverPath([photo("x.heic")])).toBeNull();
  });
});
