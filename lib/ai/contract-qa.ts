import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { NOT_FOUND, askCited } from "./cited-answer";
import type { AiClient } from "./client";

/** One document of the lease (contract or addendum): a PDF, or the text of a Word file. Photos can't be cited, so they are not sent. */
export type ContractDoc = { docId: string; title: string } & ({ bytes: Uint8Array } | { text: string });
/** `page` is null for a Word file, which has no fixed pages. */
export type ContractCitation = { docId: string; page: number | null; quote: string };
export type ContractAnswer = { answer: string; citations: ContractCitation[] } | { notFound: true } | null;

const SYSTEM_PROMPT = `אתה עוזר לחברת ניהול נכסים למצוא מידע בחוזה שכירות של דירה בישראל.

כללים:
- ענה רק ממה שכתוב במסמכים המצורפים (החוזה והנספחים). אל תשתמש בידע כללי, בחוק או בניחוש.
- ענה בעברית, בקצרה: משפט אחד או שניים.
- כל תשובה חייבת להישען על ציטוט מהמסמכים.
- אם התשובה לא כתובה במסמכים, או שאינך בטוח, השב בדיוק ${NOT_FOUND} ושום דבר אחר.
- אל תיתן ייעוץ משפטי ואל תפרש מעבר למה שכתוב.`;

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
  const result = await askCited({ tag: "contract-qa", system: SYSTEM_PROMPT, documents: docs.map(documentBlock), question }, client);
  if (!result || "notFound" in result) return result;
  const citations: ContractCitation[] = [];
  const seen = new Set<string>();
  for (const c of result.citations) {
    const cite = { docId: docs[c.document].docId, page: c.page, quote: c.quote };
    const key = `${cite.docId}\u0000${cite.page}\u0000${cite.quote}`;
    if (!seen.has(key)) citations.push(cite);
    seen.add(key);
  }
  return { answer: result.answer, citations };
}
