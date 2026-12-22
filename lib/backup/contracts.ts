import { createHash, timingSafeEqual } from "node:crypto";

const KIND_LABELS = { contract: "חוזה", addendum: "נספח" } as const;
const MIN_TOKEN_LENGTH = 32;

export type BackupApartment = { address: string; unit: string | null; city: string | null };

/** The stored file's own name, e.g. "<uuid>.pdf". The backup names end with it, so a copy can always be matched back. */
export function fileId(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The copy's name: the apartment for a person to find it, the stored name for a restore. No tenant names. */
export function backupName(path: string, kind: keyof typeof KIND_LABELS, apartment: BackupApartment): string {
  const unit = apartment.unit?.trim() ? ` דירה ${apartment.unit}` : "";
  const city = apartment.city?.trim() ? `, ${apartment.city}` : "";
  const label = `${apartment.address}${unit}${city}`.replace(/[\\/:*?"<>|\s]+/g, " ").trim();
  return `${label} - ${KIND_LABELS[kind]} - ${fileId(path)}`;
}

/** Is this `Authorization` header the backup token? Always no when the server's token is not set or too short. */
export function tokenMatches(header: string | null, token: string | undefined): boolean {
  if (!token || token.length < MIN_TOKEN_LENGTH || !header) return false;
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(header), hash(`Bearer ${token}`));
}
