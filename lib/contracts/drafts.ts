// "חוזה חדש": limits and helpers shared by the browser (instant per-file feedback) and the server (the real check).
// The browser uploads each file straight to the private bucket at contracts/<uuid>.<ext>, so no contract ever
// passes through a request body of ours (Vercel caps those at about 4.5 MB).

export type ContractMediaType = "application/pdf" | "image/jpeg" | "image/png";

export const MAX_CONTRACT_BYTES = 20 * 1024 * 1024;
/** Files per "העלאה וקריאה". Li bulk-uploads every existing contract at go-live (100+). */
export const MAX_CONTRACTS_PER_UPLOAD = 150;
/** How many files the browser uploads, and how many contracts it has read, at the same time. */
export const CONTRACT_CONCURRENCY = 3;

/**
 * A draft left in "reading" this long is taken to be stuck (the request that read it timed out or the server
 * died) and may be claimed again. Longer than any one read is allowed to run (maxDuration 300 s).
 */
export const STALE_READING_MS = 10 * 60 * 1000;

/** A draft stuck in "reading": the queue offers "קרא עכשיו" for it (as for a "waiting" one). */
export function isStuckReading(status: string, readStartedAt: string | null, now = new Date()): boolean {
  return status === "reading" && (!readStartedAt || new Date(readStartedAt).getTime() < now.getTime() - STALE_READING_MS);
}

/** The only object names a contract draft may point to. */
export const CONTRACT_PATH = /^contracts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png)$/;

const EXTENSION_BY_TYPE: Record<string, "pdf" | "jpg" | "png"> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
};

const TYPE_BY_EXTENSION: Record<string, ContractMediaType> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

/** The file's extension in the bucket, from the type the browser reports; null when it is not a PDF/JPEG/PNG. */
export function contractExtension(type: string): "pdf" | "jpg" | "png" | null {
  return EXTENSION_BY_TYPE[type.toLowerCase().trim()] ?? null;
}

export function contentTypeOf(ext: "pdf" | "jpg" | "png"): ContractMediaType {
  return TYPE_BY_EXTENSION[ext];
}

/** The media type of a stored contract, from its path; null when the path is not a contract path. */
export function mediaTypeOfPath(path: string): ContractMediaType | null {
  const match = CONTRACT_PATH.exec(path);
  return match ? TYPE_BY_EXTENSION[match[1]] : null;
}

export function isContractPath(path: unknown): path is string {
  return typeof path === "string" && CONTRACT_PATH.test(path);
}

/** A Hebrew error for one picked file, or null when it can be uploaded. */
export function checkContractFile(file: { name: string; type: string; size: number }): string | null {
  if (!contractExtension(file.type)) return `הקובץ "${file.name}" אינו PDF או תמונה (JPEG או PNG).`;
  if (file.size === 0) return `הקובץ "${file.name}" ריק.`;
  if (file.size > MAX_CONTRACT_BYTES) return `הקובץ "${file.name}" גדול מ-20 מגה.`;
  return null;
}

/** Runs `work` on every item, at most `limit` at a time. `work` should not throw; if it does, the rest still run. */
export async function runPool<T>(items: readonly T[], limit: number, work: (item: T, index: number) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        await work(items[i], i);
      } catch {
        // one item failing never stops the others
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
}
