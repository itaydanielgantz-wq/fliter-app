import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { getAiClient, type AiClient } from "./client";
import { EXTRACT_MODEL, FALLBACK_BETA } from "./contract-extract";

/** What the model replies when the answer is not in the documents it was given. */
export const NOT_FOUND = "NOT_FOUND";

/** `document`: index in the documents sent. `page`: only in a PDF. */
export type Cite = { document: number; page: number | null; quote: string };
export type CitedAnswer = { answer: string; citations: Cite[] } | { notFound: true } | null;

/** Server-side log line for a failed question. Never includes the documents, the question or the answer. */
function logFailure(tag: string, reason: string, error?: unknown) {
  let detail = "";
  if (error instanceof Anthropic.APIError) detail = `${error.constructor.name} status=${error.status ?? "none"}`;
  else if (error instanceof Error) detail = error.constructor.name;
  console.error(`[${tag}] failed: ${reason}${detail ? ` (${detail})` : ""}`);
}

/**
 * Asks Claude a question over documents and keeps only what it cites from them.
 * The answer holds only the text blocks that carry a citation; uncited blocks are dropped.
 * `{notFound: true}` when the model says NOT_FOUND or gives no citation (never an uncited answer).
 * `null` on refusal, any other stop reason, or any error. Never throws.
 */
export async function askCited(
  input: { tag: string; system: string; documents: Anthropic.Beta.BetaRequestDocumentBlock[]; question: string },
  client?: AiClient,
): Promise<CitedAnswer> {
  const { tag, system, documents, question } = input;
  try {
    const ai = client ?? getAiClient();
    const response = await ai.beta.messages.create({
      model: EXTRACT_MODEL,
      max_tokens: 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "low" },
      system,
      messages: [{ role: "user", content: [...documents, { type: "text", text: question }] }],
    });

    // Check why the model stopped before reading any output.
    if (response.stop_reason !== "end_turn") {
      const category = response.stop_reason === "refusal" ? ` category=${response.stop_details?.category ?? "none"}` : "";
      logFailure(tag, `stop_reason=${response.stop_reason}${category}`);
      return null;
    }

    // The answer is built only from text blocks that carry a citation into a known document:
    // an uncited sentence is never shown (Global Constraints). NOT_FOUND anywhere in the reply wins.
    let answer = "";
    let fullText = "";
    const citations: Cite[] = [];
    for (const block of response.content) {
      if (block.type !== "text") continue;
      fullText += block.text;
      const cites: Cite[] = [];
      for (const c of block.citations ?? []) {
        if (c.type !== "page_location" && c.type !== "char_location" && c.type !== "content_block_location") continue;
        if (!documents[c.document_index]) continue;
        cites.push({ document: c.document_index, page: c.type === "page_location" ? c.start_page_number : null, quote: c.cited_text.trim() });
      }
      if (cites.length === 0) continue;
      answer += block.text;
      citations.push(...cites);
    }
    answer = answer.trim();
    if (!answer || fullText.includes(NOT_FOUND) || citations.length === 0) return { notFound: true };
    return { answer, citations };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) logFailure(tag, "rate limited", error);
    else if (error instanceof Anthropic.APIConnectionError) logFailure(tag, "connection error", error);
    else if (error instanceof Anthropic.APIError) logFailure(tag, "API error", error);
    else logFailure(tag, "unexpected error", error);
    return null;
  }
}
