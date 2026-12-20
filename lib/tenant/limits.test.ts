import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, MAX_TENANT_BODY_BYTES, fitsInOneRequest, isRateLimited, sniffImageType, validateUploads } from "./limits";

const jpeg = (size = 100_000) => ({ type: "image/jpeg", size });
const MB = 1024 * 1024;

describe("validateUploads", () => {
  it("accepts no photos and up to 5 photos", () => {
    expect(validateUploads([])).toBe("ok");
    expect(validateUploads([jpeg(), jpeg(), jpeg(), jpeg(), jpeg()])).toBe("ok");
  });

  it("rejects a 6th photo (count)", () => {
    expect(validateUploads([jpeg(), jpeg(), jpeg(), jpeg(), jpeg(), jpeg()])).toBe("count");
  });

  it("accepts jpeg, png, heic, heif and webp", () => {
    for (const type of ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"]) {
      expect(validateUploads([{ type, size: 1000 }])).toBe("ok");
    }
  });

  it("rejects a pdf and other non-image types (type)", () => {
    expect(validateUploads([jpeg(), { type: "application/pdf", size: 1000 }])).toBe("type");
    expect(validateUploads([{ type: "image/gif", size: 1000 }])).toBe("type");
    expect(validateUploads([{ type: "", size: 1000 }])).toBe("type");
  });

  it("rejects a 20 MB photo (size); exactly 10 MB is allowed", () => {
    expect(MAX_PHOTO_BYTES).toBe(10 * MB);
    expect(validateUploads([jpeg(20 * MB)])).toBe("size");
    expect(validateUploads([jpeg(10 * MB + 1)])).toBe("size");
    expect(validateUploads([jpeg(10 * MB)])).toBe("ok");
  });
});

describe("fitsInOneRequest (the photos travel in one Server Action request, capped at 4 MB)", () => {
  it("allows five shrunk photos and refuses photos that together pass 3.5 MB", () => {
    expect(MAX_TENANT_BODY_BYTES).toBeLessThan(4 * MB);
    expect(fitsInOneRequest([])).toBe(true);
    expect(fitsInOneRequest([500_000, 500_000, 500_000, 500_000, 500_000])).toBe(true);
    expect(fitsInOneRequest([MAX_TENANT_BODY_BYTES])).toBe(true);
    expect(fitsInOneRequest([MAX_TENANT_BODY_BYTES, 1])).toBe(false);
    expect(fitsInOneRequest([3 * MB, 1 * MB])).toBe(false);
  });
});

describe("isRateLimited (counts this link's submissions in the last hour)", () => {
  it("allows the 5th submission (4 before it)", () => {
    expect(isRateLimited(0)).toBe(false);
    expect(isRateLimited(4)).toBe(false);
  });
  it("limits the 6th submission (5 before it) and beyond", () => {
    expect(isRateLimited(5)).toBe(true);
    expect(isRateLimited(6)).toBe(true);
  });
});

describe("sniffImageType (server side: the file's bytes, not the browser's word)", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

  it("recognises jpeg, png, webp and heic/heif", () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffImageType(bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")))).toBe("image/webp");
    expect(sniffImageType(bytes(0, 0, 0, 0x18, ...ascii("ftypheic")))).toBe("image/heic");
    expect(sniffImageType(bytes(0, 0, 0, 0x18, ...ascii("ftypmif1")))).toBe("image/heif");
  });

  it("returns null for a pdf or random bytes", () => {
    expect(sniffImageType(bytes(...ascii("%PDF-1.7")))).toBeNull();
    expect(sniffImageType(bytes(1, 2, 3, 4))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});
