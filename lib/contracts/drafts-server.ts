import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { extractContract } from "@/lib/ai/contract-extract";
import { NEW_APARTMENT } from "./apartment";
import {
  CONTRACT_CONCURRENCY,
  MAX_CONTRACT_BYTES,
  MAX_CONTRACTS_PER_UPLOAD,
  STALE_READING_MS,
  isContractPath,
  mediaTypeOfPath,
  runPool,
} from "./drafts";

export { STALE_READING_MS };

const BUCKET = "private";

export type ReadDraftResult = "ready" | "failed" | "skipped";

/** `apartment`: the apartment's id, or NEW_APARTMENT for one that is not in the list yet. A contract always has one. */
export type DraftItem = { path: string; originalName: string; apartment: string };
/** One entry per item, in the same order: the new draft's id, or null when that file could not be added. */
export type CreateDraftsResult = { ok: true; ids: (string | null)[] } | { ok: false };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Checks run on the server on what the browser sends: never trust the shape, paths or names. */
function parseItems(items: unknown): DraftItem[] | null {
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_CONTRACTS_PER_UPLOAD) return null;
  const out: DraftItem[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null) return null;
    const { path, originalName, apartment } = item as Record<string, unknown>;
    if (!isContractPath(path) || typeof originalName !== "string") return null;
    if (typeof apartment !== "string" || (apartment !== NEW_APARTMENT && !UUID.test(apartment))) return null;
    const name = originalName.trim().slice(0, 200);
    out.push({ path, originalName: name || path.slice("contracts/".length), apartment });
  }
  if (new Set(out.map((i) => i.path)).size !== out.length) return null;
  return out;
}

/**
 * After the browser uploaded each file to the private bucket: one "waiting" contract_drafts row per file.
 * A path must have the contracts/<uuid>.<ext> shape, exist in the bucket (at most 20 MB), and not belong to a
 * saved document already (so "ביטול" can never delete a lease's file). Every file names its apartment (or
 * NEW_APARTMENT); without one nothing is added. Reads nothing with Claude.
 */
export async function createDraftRows(supabase: SupabaseClient, items: unknown): Promise<CreateDraftsResult> {
  const parsed = parseItems(items);
  if (!parsed) return { ok: false };

  const { data: docs, error: docsError } = await supabase
    .from("lease_documents")
    .select("path")
    .in("path", parsed.map((i) => i.path));
  if (docsError) return { ok: false };
  const taken = new Set((docs ?? []).map((d) => d.path as string));

  const ids: (string | null)[] = parsed.map(() => null);
  await runPool(parsed, CONTRACT_CONCURRENCY * 3, async ({ path, originalName, apartment }, i) => {
    if (taken.has(path)) return;
    const { data: info, error: infoError } = await supabase.storage.from(BUCKET).info(path);
    if (infoError || !info) return; // not uploaded (or not visible to this user)
    if ((info.size ?? 0) > MAX_CONTRACT_BYTES) {
      await supabase.storage.from(BUCKET).remove([path]);
      return;
    }
    const { data, error } = await supabase
      .from("contract_drafts")
      .insert({
        path,
        original_name: originalName,
        status: "waiting",
        property_id: apartment === NEW_APARTMENT ? null : apartment,
        new_property: apartment === NEW_APARTMENT,
      })
      .select("id")
      .single();
    if (error || !data) {
      // 23505: a draft with this path exists already; that file is not ours to delete.
      if (error?.code !== "23505") await supabase.storage.from(BUCKET).remove([path]);
      return;
    }
    ids[i] = data.id as string;
  });
  return { ok: true, ids };
}

/** The status filter of a draft that may be read now: waiting, failed, or a stuck "reading". */
function claimableFilter(now: Date): string {
  const cutoff = new Date(now.getTime() - STALE_READING_MS).toISOString();
  return `status.in.(waiting,failed),and(status.eq.reading,or(read_started_at.is.null,read_started_at.lt."${cutoff}"))`;
}

/**
 * Claims the draft for one read, atomically: a single UPDATE … WHERE status is waiting/failed (or a stuck
 * reading) → reading. Two calls at once (the upload page and "קרא עכשיו" on the queue) get one winner; a draft
 * that is ready, approved or cancelled is never read again. Returns the file's path, or null when not claimed.
 */
export async function claimDraft(supabase: SupabaseClient, draftId: string, now = new Date()): Promise<string | null> {
  const { data, error } = await supabase
    .from("contract_drafts")
    .update({ status: "reading", read_started_at: now.toISOString() })
    .eq("id", draftId)
    .or(claimableFilter(now))
    .select("path")
    .maybeSingle();
  if (error || !data) return null;
  return data.path as string;
}

/** Writes the result of a read, only while the draft is still "reading" (Li may have approved or cancelled it meanwhile). */
async function finish(supabase: SupabaseClient, draftId: string, extracted: unknown | null, reason?: string) {
  await supabase
    .from("contract_drafts")
    .update(
      extracted
        ? { status: "ready", extracted, error: null, read_started_at: null }
        : { status: "failed", extracted: null, error: reason ?? "extraction_failed", read_started_at: null },
    )
    .eq("id", draftId)
    .eq("status", "reading");
}

/**
 * Reads one contract draft with Claude: claim → download → extractContract → ready / failed.
 * `supabase` is the signed-in user's RLS client (contract_drafts and the bucket are open only to Tal and Li).
 * Never throws. Saves nothing into properties/leases: that happens only on "אשר ושמור".
 */
export async function readDraft(supabase: SupabaseClient, draftId: string): Promise<ReadDraftResult> {
  const path = await claimDraft(supabase, draftId);
  if (!path) return "skipped";
  try {
    const mediaType = mediaTypeOfPath(path);
    if (!mediaType) {
      await finish(supabase, draftId, null, "bad_path");
      return "failed";
    }
    const { data: blob, error } = await supabase.storage.from(BUCKET).download(path);
    if (error || !blob) {
      await finish(supabase, draftId, null, "file_missing");
      return "failed";
    }
    if (blob.size > MAX_CONTRACT_BYTES) {
      await finish(supabase, draftId, null, "too_large");
      return "failed";
    }
    const extracted = await extractContract({ bytes: new Uint8Array(await blob.arrayBuffer()), mediaType });
    await finish(supabase, draftId, extracted);
    return extracted ? "ready" : "failed";
  } catch (e) {
    console.error("[readDraft] failed:", e instanceof Error ? e.constructor.name : "unknown");
    await finish(supabase, draftId, null).catch(() => undefined);
    return "failed";
  }
}
