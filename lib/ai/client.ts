import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  MOCK_BEDEK,
  MOCK_COMMAND_FAIL_MARKER,
  MOCK_CONTRACT_FIELDS,
  MOCK_FAIL_MARKER,
  MOCK_FAIL_ONCE_MARKER,
  MOCK_NOT_LEASE_MARKER,
  MOCK_QA_ANSWER,
  MOCK_QA_FAIL_MARKER,
  MOCK_QA_QUOTE,
  MOCK_SAVED_ANSWER,
  MOCK_TRIAGE_FAIL_MARKER,
  mockCommand,
  mockTriage,
} from "./mock-data";

/**
 * The part of the Anthropic client the app uses. Tests pass their own object of this shape
 * (dependency injection), so unit tests mock the SDK, not the network.
 */
export type AiClient = {
  beta: { messages: { parse: Anthropic["beta"]["messages"]["parse"]; create: Anthropic["beta"]["messages"]["create"] } };
};

let client: AiClient | undefined;

function isProduction(): boolean {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

/**
 * Server-only Claude client. `AI_MOCK=1` (e2e tests, local demos) returns a deterministic mock that
 * never calls the network, but never in production (NODE_ENV or VERCEL_ENV "production"): there a stray
 * AI_MOCK is logged and ignored. Otherwise a real client from ANTHROPIC_API_KEY (server-only, never NEXT_PUBLIC_).
 */
export function getAiClient(): AiClient {
  if (process.env.AI_MOCK === "1") {
    if (!isProduction()) return mockAiClient;
    console.error("[ai-client] AI_MOCK=1 is ignored in production; using the real Claude client");
  }
  if (!client) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set (see .env.example)");
    client = new Anthropic({ apiKey });
  }
  return client;
}

// ---------------------------------------------------------------------------
// AI_MOCK=1: deterministic answers for e2e.
//   - a file whose bytes contain MOCK_FAIL_MARKER: the call fails (refusal, no output) -> extraction null
//   - a file whose bytes contain MOCK_FAIL_ONCE_MARKER: fails the first time these exact bytes are read in this
//     server process, then reads as MOCK_CONTRACT_FIELDS (kept on globalThis: route handlers and pages are
//     separate bundles in dev, each with its own copy of this module)
//   - a file whose bytes contain MOCK_NOT_LEASE_MARKER: isLease false, nothing found
//   - any other file: MOCK_CONTRACT_FIELDS (matches e2e/fixtures/contract.pdf)
// ---------------------------------------------------------------------------

function attachedBytes(params: unknown): string {
  const messages = (params as { messages?: { content?: unknown }[] }).messages ?? [];
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const block of m.content as { type?: string; source?: { type?: string; data?: string } }[]) {
      if (block.type === "document" && block.source?.type === "text") return block.source.data ?? ""; // a Word file's text
      if ((block.type === "document" || block.type === "image") && block.source?.type === "base64" && block.source.data) {
        return Buffer.from(block.source.data, "base64").toString("latin1");
      }
    }
  }
  return "";
}

const mockParse = async (params: unknown) => {
  // Fault triage (lib/ai/fault-triage.ts): recognised by its system prompt, answered from keywords.
  const system = (params as { system?: unknown }).system;
  if (typeof system === "string" && system.startsWith("אתה ממיין תקלות")) {
    const text = String((params as { messages?: { content?: unknown }[] }).messages?.[0]?.content ?? "");
    if (text.includes(MOCK_TRIAGE_FAIL_MARKER)) {
      return { stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: null }, content: [], parsed_output: null };
    }
    const triage = mockTriage(text);
    return { stop_reason: "end_turn", stop_details: null, content: [{ type: "text", text: JSON.stringify(triage) }], parsed_output: triage };
  }
  // Voice commands (lib/ai/voice-command.ts): the same way.
  if (typeof system === "string" && system.startsWith("אתה מבין פקודות")) {
    const text = String((params as { messages?: { content?: unknown }[] }).messages?.[0]?.content ?? "");
    if (text.includes(MOCK_COMMAND_FAIL_MARKER)) {
      return { stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: null }, content: [], parsed_output: null };
    }
    const command = mockCommand(text);
    return { stop_reason: "end_turn", stop_details: null, content: [{ type: "text", text: JSON.stringify(command) }], parsed_output: command };
  }
  const bytes = attachedBytes(params);
  const g = globalThis as { __fliterMockSeen?: Set<string> };
  const seen = (g.__fliterMockSeen ??= new Set<string>());
  const failOnce = bytes.includes(MOCK_FAIL_ONCE_MARKER) && !seen.has(bytes);
  if (failOnce) seen.add(bytes);
  if (failOnce || bytes.includes(MOCK_FAIL_MARKER)) {
    return { stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: null }, content: [], parsed_output: null };
  }
  const fields = bytes.includes(MOCK_NOT_LEASE_MARKER)
    ? {
        isLease: false,
        address: null, city: null, unit: null, ownerName: null, ownerPhone: null, tenants: [],
        startDate: null, endDate: null, rent: null, optionMonths: null, optionNoticeDate: null, guarantees: [], bedek: null,
      }
    : { ...MOCK_CONTRACT_FIELDS, bedek: MOCK_BEDEK };
  return { stop_reason: "end_turn", stop_details: null, content: [{ type: "text", text: JSON.stringify(fields) }], parsed_output: fields };
};

// Contract Q&A (askContract), deterministic:
//   - a question containing MOCK_QA_FAIL_MARKER: refusal -> null
//   - asked over the saved details: the rent is answered from its line, anything else is NOT_FOUND
//   - a question about a parrot ("תוכי", Review Focus 3): NOT_FOUND
//   - a question about the rent or the apartment ("שכר", "דירה"): MOCK_QA_ANSWER citing page 1 of the first document
//   - anything else: NOT_FOUND
function questionText(params: unknown): string {
  const messages = (params as { messages?: { content?: unknown }[] }).messages ?? [];
  const last = messages[messages.length - 1];
  if (!last || !Array.isArray(last.content)) return "";
  const texts = (last.content as { type?: string; text?: string }[]).filter((b) => b.type === "text");
  return texts.map((b) => b.text ?? "").join(" ");
}

/** Is the first document sent as text (a Word file)? Then the API cites characters, not pages. */
function firstIsText(params: unknown): boolean {
  const content = (params as { messages?: { content?: { source?: { type?: string } }[] }[] }).messages?.at(-1)?.content;
  return Array.isArray(content) && content[0]?.source?.type === "text";
}

function savedLines(params: unknown): string[] | null {
  const messages = (params as { messages?: { content?: { source?: { type?: string; content?: { text: string }[] } }[] }[] }).messages;
  const source = messages?.at(-1)?.content?.[0]?.source;
  return source?.type === "content" ? (source.content ?? []).map((c) => c.text) : null;
}

const mockCreate = async (params: unknown) => {
  const question = questionText(params);
  if (question.includes(MOCK_QA_FAIL_MARKER)) {
    return { stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: null }, content: [] };
  }
  // The details saved in the system (lib/ai/saved-data-qa.ts) come as a list of lines: the rent is there, the rest is not.
  const saved = savedLines(params);
  if (saved) {
    const index = question.includes("שכר") ? saved.findIndex((l) => l.startsWith("שכר דירה")) : -1;
    const text = index === -1 ? "NOT_FOUND" : `${MOCK_SAVED_ANSWER} ${saved[index]}`;
    const cite = { type: "content_block_location", cited_text: saved[index], document_index: 0, document_title: null, file_id: null, start_block_index: index, end_block_index: index + 1 };
    return { stop_reason: "end_turn", stop_details: null, content: [{ type: "text", text, citations: index === -1 ? null : [cite] }] };
  }
  const notFound = { stop_reason: "end_turn", stop_details: null, content: [{ type: "text", text: "NOT_FOUND", citations: null }] };
  if (question.includes("תוכי")) return notFound;
  if (question.includes("שכר") || question.includes("דירה")) {
    return {
      stop_reason: "end_turn",
      stop_details: null,
      content: [
        {
          type: "text",
          text: MOCK_QA_ANSWER,
          citations: [
            {
              cited_text: MOCK_QA_QUOTE,
              document_index: 0,
              document_title: null,
              file_id: null,
              ...(firstIsText(params)
                ? { type: "char_location", start_char_index: 0, end_char_index: MOCK_QA_QUOTE.length }
                : { type: "page_location", start_page_number: 1, end_page_number: 2 }),
            },
          ],
        },
      ],
    };
  }
  return notFound;
};

const mockAiClient = { beta: { messages: { parse: mockParse, create: mockCreate } } } as unknown as AiClient;
