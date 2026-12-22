// Remembers which contract files were already attached, per database and by file content (sha256), so that a
// second run skips them, a run against another database starts fresh, and two different files that happen to
// share a name are not mixed up. Pure: the script reads and writes the JSON file.

export type AttachedEntry = { sha256: string; file: string; path: string };
export type Manifest = {
  version: 2;
  databases: Record<string, AttachedEntry[]>;
  /** The old flat file (file name → storage path), from before v2. It was only ever used with the local database. */
  legacy?: { database: string; byName: Record<string, string> };
};

export const emptyManifest = (): Manifest => ({ version: 2, databases: {} });

/** Reads the JSON file. A flat old file is kept as name-only entries of `localDatabase`. */
export function loadManifest(json: unknown, localDatabase: string): Manifest {
  if (json && typeof json === "object" && (json as Manifest).version === 2) return json as Manifest;
  if (json && typeof json === "object") {
    return { ...emptyManifest(), legacy: { database: localDatabase, byName: json as Record<string, string> } };
  }
  return emptyManifest();
}

export function findAttached(
  m: Manifest,
  database: string,
  sha256: string,
  file: string,
): (AttachedEntry & { legacy?: true }) | null {
  const hit = (m.databases[database] ?? []).find((e) => e.sha256 === sha256);
  if (hit) return hit;
  const old = m.legacy?.database === database ? m.legacy.byName[file] : undefined;
  return old ? { sha256, file, path: old, legacy: true } : null;
}

export function recordAttached(m: Manifest, database: string, entry: AttachedEntry): Manifest {
  return { ...m, databases: { ...m.databases, [database]: [...(m.databases[database] ?? []), entry] } };
}
