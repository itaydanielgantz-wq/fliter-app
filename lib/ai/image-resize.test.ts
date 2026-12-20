import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { READ_MAX_SIDE, shrinkForReading } from "./image-resize";

async function noise(width: number, height: number, format: "jpeg" | "png") {
  // Random pixels so the file is big, like a phone photo.
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 2654435761) >>> 24;
  const img = sharp(raw, { raw: { width, height, channels: 3 } });
  return new Uint8Array(await (format === "jpeg" ? img.jpeg({ quality: 100 }) : img.png()).toBuffer());
}

describe("shrinkForReading", () => {
  it("reduces a large phone photo to a JPEG whose longest side is READ_MAX_SIDE", async () => {
    const bytes = await noise(4000, 3000, "jpeg");
    expect(bytes.byteLength).toBeGreaterThan(5 * 1024 * 1024);
    const out = await shrinkForReading({ bytes, mediaType: "image/jpeg" });
    expect(out.mediaType).toBe("image/jpeg");
    const meta = await sharp(Buffer.from(out.bytes)).metadata();
    expect(meta.format).toBe("jpeg");
    expect(Math.max(meta.width!, meta.height!)).toBe(READ_MAX_SIDE);
    expect(meta.width! / meta.height!).toBeCloseTo(4 / 3, 2);
    expect(out.bytes.byteLength).toBeLessThan(5 * 1024 * 1024);
    expect(out.bytes.byteLength).toBeLessThan(bytes.byteLength);
  });

  it("turns a large PNG into a reduced JPEG", async () => {
    const bytes = await noise(2600, 3400, "png");
    const out = await shrinkForReading({ bytes, mediaType: "image/png" });
    expect(out.mediaType).toBe("image/jpeg");
    const meta = await sharp(Buffer.from(out.bytes)).metadata();
    expect(meta.height).toBe(READ_MAX_SIDE);
  });

  it("leaves a small image and a PDF as they are", async () => {
    const small = await noise(800, 600, "jpeg");
    await expect(shrinkForReading({ bytes: small, mediaType: "image/jpeg" })).resolves.toEqual({ bytes: small, mediaType: "image/jpeg" });
    const pdf = new TextEncoder().encode("%PDF-1.4 x");
    await expect(shrinkForReading({ bytes: pdf, mediaType: "application/pdf" })).resolves.toEqual({ bytes: pdf, mediaType: "application/pdf" });
  });

  it("returns the original bytes when the image can't be decoded", async () => {
    const broken = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    await expect(shrinkForReading({ bytes: broken, mediaType: "image/png" })).resolves.toEqual({ bytes: broken, mediaType: "image/png" });
  });
});
