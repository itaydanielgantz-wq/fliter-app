// Limits for the public tenant link: photos (type, size, count) and submissions per hour.
// Used by the browser (instant feedback) and again by the server action (the real check).

export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** Submissions allowed per link per hour. The next one (the 6th) is refused. */
export const MAX_SUBMISSIONS_PER_HOUR = 5;
/** Wrong phone numbers and wrong codes, together, allowed per link per hour on its first screens. */
export const MAX_PHONE_TRIES_PER_HOUR = 10;
export const MAX_DESCRIPTION_LENGTH = 1000;
/**
 * The photos of one submission together. They travel in one Server Action request, whose body is capped at
 * 4 MB (next.config.ts, under Vercel's ~4.5 MB): this leaves room for the form fields and multipart overhead.
 */
export const MAX_TENANT_BODY_BYTES = 3.5 * 1024 * 1024;

/** Whether these (already shrunk) photos fit in one submission request. */
export function fitsInOneRequest(sizes: number[]): boolean {
  return sizes.reduce((sum, n) => sum + n, 0) <= MAX_TENANT_BODY_BYTES;
}

export const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"] as const;
export type PhotoType = (typeof ALLOWED_PHOTO_TYPES)[number];

export const PHOTO_EXTENSIONS: Record<PhotoType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/webp": "webp",
};

export type UploadCheck = "ok" | "count" | "type" | "size";

function normalizeType(type: string): string {
  const t = type.toLowerCase().trim();
  return t === "image/jpg" ? "image/jpeg" : t;
}

export function isAllowedPhotoType(type: string): type is PhotoType {
  return (ALLOWED_PHOTO_TYPES as readonly string[]).includes(normalizeType(type));
}

/** Up to 5 photos, each jpeg/png/heic/heif/webp and at most 10 MB. Checks count, then type, then size. */
export function validateUploads(files: { type: string; size: number }[]): UploadCheck {
  if (files.length > MAX_PHOTOS) return "count";
  if (files.some((f) => !isAllowedPhotoType(f.type))) return "type";
  if (files.some((f) => f.size > MAX_PHOTO_BYTES)) return "size";
  return "ok";
}

/** `countLastHour` = this link's submissions in the last hour, before this one. 5 before → the 6th is limited. */
export function isRateLimited(countLastHour: number): boolean {
  return countLastHour >= MAX_SUBMISSIONS_PER_HOUR;
}

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis"]);
const HEIF_BRANDS = new Set(["mif1", "msf1", "heif"]);

/** The image type from the file's first bytes (magic numbers), or null when it is not an allowed image. */
export function sniffImageType(bytes: Uint8Array): PhotoType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(1, 4) === "PNG" && bytes[4] === 0x0d && bytes[5] === 0x0a) {
    return "image/png";
  }
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (bytes.length >= 12 && ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (HEIC_BRANDS.has(brand)) return "image/heic";
    if (HEIF_BRANDS.has(brand)) return "image/heif";
  }
  return null;
}
