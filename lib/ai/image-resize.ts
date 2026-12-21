import "server-only";
import sharp from "sharp";
import type { ContractMediaType, WordMediaType } from "@/lib/contracts/drafts";

type PdfOrPhoto = { bytes: Uint8Array; mediaType: Exclude<ContractMediaType, WordMediaType> };

/** Longest side of the copy Claude reads. The API caps images at ~5 MB and scales big ones down anyway. */
export const READ_MAX_SIDE = 2000;
const JPEG_QUALITY = 85;
/** Under this size and side, a photo is sent as it is. */
const SEND_AS_IS_BYTES = 3.5 * 1024 * 1024;

/**
 * A reduced copy of a contract photo, for reading only (the original stays in storage untouched):
 * turned upright by its EXIF orientation, longest side READ_MAX_SIDE, JPEG q85. PDFs, small photos and anything
 * sharp can't decode come back unchanged. Never throws.
 */
export async function shrinkForReading(file: PdfOrPhoto): Promise<PdfOrPhoto> {
  if (file.mediaType === "application/pdf") return file;
  try {
    const meta = await sharp(file.bytes).metadata();
    if (!meta.width || !meta.height) return file;
    if (Math.max(meta.width, meta.height) <= READ_MAX_SIDE && file.bytes.byteLength <= SEND_AS_IS_BYTES) return file;
    const out = await sharp(file.bytes)
      .autoOrient()
      .resize({ width: READ_MAX_SIDE, height: READ_MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: JPEG_QUALITY })
      .toBuffer();
    return { bytes: new Uint8Array(out), mediaType: "image/jpeg" };
  } catch {
    return file;
  }
}
