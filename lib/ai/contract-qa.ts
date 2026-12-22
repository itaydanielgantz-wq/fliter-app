import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getAiClient, type AiClient } from "./client";
import { EXTRACT_MODEL, FALLBACK_BETA } from "./contract-extract";

/** One document of the lease (contract or addendum): a PDF, or the text of a Word file. Photos can't be cited, so they are not sent. */
export type ContractDoc = { docId: string; title: string } & ({ bytes: Uint8Array } | { text: string });
/** `page` is null for a Word file, which has no fixed pages. */
export type ContractCitation = { docId: string; page: number | null; quote: string };
export type ContractAnswer = { answer: string; citations: ContractCitation[] } | { notFound: true } | null;

export const NOT_FOUND = "NOT_FOUND";

const SYSTEM_PROMPT = `אתה עוזר לחברת ניהול נכסים למצוא מידע בחוזה שכירות של דירה בישראל.

כללים:
- ענה רק ממה שכתוב במסמכים המצורפים (החוזה והנספחים). אל תשתמש בידע כללי, בחוק או בניחוש.
- ענה בעברית, בקצרה: משפט אחד או שניים.
- כל תשובה חייבת להישען על ציטוט מהמסמכים.
- אם התשובה לא כתובה במסמכים, או שאינך בטוח, השב בדיוק ${NOT_FOUND} ושום דבר אחר.
- אל תיתן ייעוץ משפטי ואל תפרש מעבר למה שכתוב.`;

/** Server-side log line for a failed question. Never includes the documents, the question or the answer. */
function logFailure(reason: string, error?: unknown) {
  let detail = "";
  if (error instanceof Anthropic.APIError) detail = `${error.constructor.name} status=${error.status ?? "none"}`;
  else if (error instanceof Error) detail = error.constructor.name;
  console.error(`[contract-qa] failed: ${reason}${detail ? ` (${detail})` : ""}`);
}

function documentBlock(doc: ContractDoc): Anthropic.Beta.BetaRequestDocumentBlock {
  return {
    type: "document",
    source:
      "text" in doc
        ? { type: "text", media_type: "text/plain", data: doc.text }
        : { type: "base64", media_type: "application/pdf", data: Buffer.from(doc.bytes).toString("base64") },
    title: doc.title,
    citations: { enabled: true },
  };
}

/**
 * Answers a question about a lease from its documents, with the cited text of each source, and its page in a PDF.
 * The answer holds only the text blocks that carry a citation; uncited blocks are dropped.
 * `{notFound: true}` when the model says NOT_FOUND or gives no citation (never an uncited answer).
 * `null` on refusal, any other stop reason, or any error. Never throws.
 */
export async function askContract(docs: ContractDoc[], question: string, client?: AiClient): Promise<ContractAnswer> {
  if (docs.length === 0) return { notFound: true };
  try {
    const ai = client ?? getAiClient();
    const response = await ai.beta.messages.create({
      model: EXTRACT_MODEL,
      max_tokens: 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: [...docs.map(documentBlock), { type: "text", text: question }] }],
    });

    // Check why the model stopped before reading any output.
    if (response.stop_reason !== "end_turn") {
      const category = response.stop_reason === "refusal" ? ` category=${response.stop_details?.category ?? "none"}` : "";
      logFailure(`stop_reason=${response.stop_reason}${category}`);
      return null;
    }

    // The answer is built only from text blocks that carry a citation into a known document:
    // an uncited sentence is never shown (Global Constraints). NOT_FOUND anywhere in the reply wins.
    let answer = "";
    let fullText = "";
    const citations: ContractCitation[] = [];
    const seen = new Set<string>();
    for (const block of response.content) {
      if (block.type !== "text") continue;
      fullText += block.text;
      const blockCites: ContractCitation[] = [];
      for (const c of block.citations ?? []) {
        if (c.type !== "page_location" && c.type !== "char_location") continue;
        const doc = docs[c.document_index];
        if (!doc) continue;
        blockCites.push({ docId: doc.docId, page: c.type === "page_location" ? c.start_page_number : null, quote: c.cited_text.trim() });
      }
      if (blockCites.length === 0) continue;
      answer += block.text;
      for (const cite of blockCites) {
        const key = `${cite.docId}\u0000${cite.page}\u0000${cite.quote}`;
        if (seen.has(key)) continue;
        seen.add(key);
        citations.push(cite);
      }
    }
    answer = answer.trim();
    if (!answer || fullText.includes(NOT_FOUND) || citations.length === 0) return { notFound: true };
    return { answer, citations };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) logFailure("rate limited", error);
    else if (error instanceof Anthropic.APIConnectionError) logFailure("connection error", error);
    else if (error instanceof Anthropic.APIError) logFailure("API error", error);
    else logFailure("unexpected error", error);
    return null;
  }
}
