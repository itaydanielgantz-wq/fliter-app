"use server";

import { z } from "zod";
import { askContract, type ContractAnswer, type ContractCitation } from "@/lib/ai/contract-qa";
import { askSavedData } from "@/lib/ai/saved-data-qa";
import { requireAppUser } from "@/lib/auth";
import { MAX_TOPICS, TOPICS, clauseQuestion, clauseTopics, docsKey, hideIdNumbers, type ClauseTopic } from "@/lib/contracts/clauses";
import { openLeaseDocs, type ContractFile, type DocRow } from "@/lib/contracts/lease-docs";
import { israeliDate, savedFacts, type FactsLease, type FactsProperty } from "@/lib/contracts/saved-facts";
import { todayInIsrael } from "@/lib/leases/reminders";
import { PROPERTY_DETAILS_COLUMNS } from "@/lib/properties/details";
import { createClient } from "@/lib/supabase/server";

const Input = z.object({ propertyId: z.uuid(), question: z.string().trim().min(2).max(500) });
const ClausesInput = z.object({ propertyId: z.uuid(), topics: z.array(z.enum(TOPICS)).min(1).max(MAX_TOPICS) });

export type AskState =
  | { status: "fromData"; answer: string; facts: string[]; topics: ClauseTopic[] }
  | { status: "answered"; result: ContractAnswer }
  | { status: "unreadable"; files: ContractFile[] }
  | { status: "noContract" }
  | { status: "invalid"; message: string };

/**
 * A question about one apartment's contract. First over what is saved in the database; when the answer is there, the
 * contract is not opened for it (Itay, 1.1.2027); findClauses then adds the clause. Only when it is not there, the PDFs and Word files of the active
 * lease are loaded from the private bucket and Claude looks for it in them.
 * RLS client as the signed-in user (only Tal and Li can read leases and the bucket).
 * Photos of contracts (JPEG/PNG, or a PDF made here from photos) are skipped: a photo can't be cited. A lease that has only photos
 * returns `unreadable` with links to them, not "not in the contract" (that would be misleading). With no file at all
 * it returns `noContract`, for the same reason.
 */
export async function askAboutContract(propertyId: string, question: string): Promise<AskState> {
  await requireAppUser();
  const input = Input.safeParse({ propertyId, question });
  if (!input.success) return { status: "invalid", message: "כתבו שאלה ובחרו דירה." };

  const supabase = await createClient();
  const { data: leases, error } = await supabase
    .from("leases")
    .select(
      `id, start_date, end_date, rent, option_months, option_notice_date, option_terms, lease_tenants(name, phone), guarantees(kind, amount, notes, returned), lease_documents(id, kind, path, uploaded_at), properties(address, city, unit, bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone, approval_limit, management_fee, ${PROPERTY_DETAILS_COLUMNS}, owners(name, phone))`,
    )
    .eq("property_id", input.data.propertyId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return { status: "answered", result: null }; // not read, which is not "no contract"
  const lease = leases?.[0] as unknown as (FactsLease & { properties: FactsProperty; lease_documents: DocRow[] }) | undefined;
  if (!lease) return { status: "noContract" };

  const saved = await askSavedData(savedFacts(lease.properties, lease), input.data.question, israeliDate(todayInIsrael()));
  if (!saved) return { status: "answered", result: null }; // could not ask, so we don't know whether the contract is needed
  if ("answer" in saved) return { status: "fromData", ...saved, topics: clauseTopics(saved.facts) };

  const files = await openLeaseDocs(supabase, lease.lease_documents);
  if (files === "none") return { status: "noContract" };
  if (files === "failed") return { status: "answered", result: null };
  if ("photos" in files) return { status: "unreadable", files: files.photos };
  return { status: "answered", result: await askContract(files.docs, input.data.question) };
}

/** Where the contract says a saved detail. `summary` starts with the clause's number when it has one. */
export type Clause = { topic: ClauseTopic; summary: string; citations: ContractCitation[] };
/** `files`: the lease's files, to open by hand when no clause was found or the contract is a photo. */
export type ClauseState =
  | { status: "found"; clauses: Clause[] }
  | { status: "notFound" | "photo"; files: ContractFile[] }
  | { status: "noContract" }
  | { status: "failed" };

type SavedClause = { topic: string; docs_key: string; summary: string | null; citations: ContractCitation[] };

/**
 * The contract's clauses behind an answer that came from the database (Itay, 2.1.2027). The answer itself is already on
 * screen and doesn't wait for this. A clause is looked for in the contract once and kept in lease_clauses; after that
 * the contract is not opened for it again, until a file is added to the lease or removed.
 */
export async function findClauses(propertyId: string, topics: ClauseTopic[]): Promise<ClauseState> {
  await requireAppUser();
  const input = ClausesInput.safeParse({ propertyId, topics });
  if (!input.success) return { status: "failed" };
  const wanted = [...new Set(input.data.topics)];

  const supabase = await createClient();
  const { data: leases, error } = await supabase
    .from("leases")
    .select("id, lease_documents(id, kind, path, uploaded_at)")
    .eq("property_id", input.data.propertyId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) return { status: "failed" };
  const lease = leases?.[0] as { id: string; lease_documents: DocRow[] } | undefined;
  if (!lease?.lease_documents.length) return { status: "noContract" };

  const key = docsKey(lease.lease_documents);
  const { data: rows } = await supabase
    .from("lease_clauses")
    .select("topic, docs_key, summary, citations")
    .eq("lease_id", lease.id)
    .eq("docs_key", key)
    .in("topic", wanted);
  const known = new Map(((rows ?? []) as SavedClause[]).map((r) => [r.topic, r]));

  const missing = wanted.filter((t) => !known.has(t));
  let failed = false;
  if (missing.length) {
    const files = await openLeaseDocs(supabase, lease.lease_documents);
    if (files === "none") return { status: "noContract" };
    if (files !== "failed" && "photos" in files) return { status: "photo", files: files.photos };
    const found =
      files === "failed"
        ? []
        : await Promise.all(missing.map(async (topic) => ({ topic, result: await askContract(files.docs, clauseQuestion(topic)) })));
    failed = files === "failed" || found.some((f) => f.result === null);
    const fresh = found.flatMap(({ topic, result }): SavedClause[] => {
      if (!result) return []; // could not ask: try again next time
      if ("notFound" in result) return [{ topic, docs_key: key, summary: null, citations: [] }];
      const citations = result.citations.map((c) => ({ ...c, quote: hideIdNumbers(c.quote) }));
      return [{ topic, docs_key: key, summary: hideIdNumbers(result.answer), citations }];
    });
    for (const f of fresh) known.set(f.topic, f);
    // Not saved = searched again next time; the clause is shown either way.
    if (fresh.length) await supabase.from("lease_clauses").upsert(fresh.map((f) => ({ ...f, lease_id: lease.id, found_at: new Date().toISOString() })));
  }

  const clauses = wanted.flatMap((topic): Clause[] => {
    const row = known.get(topic);
    return row?.summary ? [{ topic, summary: row.summary, citations: row.citations }] : [];
  });
  if (clauses.length) return { status: "found", clauses };
  if (failed) return { status: "failed" };
  return { status: "notFound", files: lease.lease_documents.map((d) => ({ docId: d.id, title: d.kind === "addendum" ? "נספח" : "חוזה" })) };
}
