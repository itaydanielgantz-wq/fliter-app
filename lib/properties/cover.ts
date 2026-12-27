import type { PhotoKind } from "./status";

export type CoverPhoto = { path: string; kind: PhotoKind; taken_at: string; is_cover: boolean };

const KIND_ORDER: PhotoKind[] = ["listing", "handover", "moveout"];

/**
 * The photo an apartment is shown with in the list: the one marked as its cover, or else the newest advertising
 * photo (then handover, then moveout). null when there is no photo that a browser can show.
 */
export function coverPath(photos: CoverPhoto[]): string | null {
  const [best] = photos
    .filter((p) => !/\.hei[cf]$/i.test(p.path))
    .sort(
      (a, b) =>
        Number(b.is_cover) - Number(a.is_cover) ||
        KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
        Date.parse(b.taken_at) - Date.parse(a.taken_at) ||
        (a.path < b.path ? -1 : 1),
    );
  return best?.path ?? null;
}
