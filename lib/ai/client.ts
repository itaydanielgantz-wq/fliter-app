import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { MOCK_CONTRACT_FIELDS, MOCK_FAIL_MARKER, MOCK_NOT_LEASE_MARKER } from "./mock-data";

/**
 * The part of the Anthropic client the app uses. Tests pass their own object of this shape
 * (dependency injection), so unit tests mock the SDK, not the network.
 */
export type AiClient = { beta: { messages: { parse: Anthropic["beta"]["messages"]["parse"] } } };

let client: AiClient | undefined;

/**
 * Server-only Claude client. `AI_MOCK=1` (e2e tests, local demos) returns a deterministic mock that
 * never calls the network. Otherwise a real client from ANTHROPIC_API_KEY (server-only, never NEXT_PUBLIC_).
 */
export function getAiClient(): AiClient {
  if (process.env.AI_MOCK === "1") return mockAiClient;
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
//   - a file whose bytes contain MOCK_NOT_LEASE_MARKER: isLease false, nothing found
//   - any other file: MOCK_CONTRACT_FIELDS (matches e2e/fixtures/contract.pdf)
// ---------------------------------------------------------------------------

function attachedBytes(params: unknown): string {
  const messages = (params as { messages?: { content?: unknown }[] }).messages ?? [];
  for (const m of messages) {
    if (!Array.isArray(m.content)) continue;
    for (const block of m.content as { type?: string; source?: { type?: string; data?: string } }[]) {
      if ((block.type === "document" || block.type === "image") && block.source?.type === "base64" && block.source.data) {
        return Buffer.from(block.source.data, "base64").toString("latin1");
      }
    }
  }
  return "";
}

const mockParse = async (params: unknown) => {
  const bytes = attachedBytes(params);
  if (bytes.includes(MOCK_FAIL_MARKER)) {
    return { stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: null }, content: [], parsed_output: null };
  }
  const fields = bytes.includes(MOCK_NOT_LEASE_MARKER)
    ? {
        isLease: false,
        address: null, city: null, unit: null, ownerName: null, ownerPhone: null, tenants: [],
        startDate: null, endDate: null, rent: null, optionMonths: null, optionNoticeDate: null, guarantees: [],
      }
    : MOCK_CONTRACT_FIELDS;
  return { stop_reason: "end_turn", stop_details: null, content: [{ type: "text", text: JSON.stringify(fields) }], parsed_output: fields };
};

const mockAiClient = { beta: { messages: { parse: mockParse } } } as unknown as AiClient;
