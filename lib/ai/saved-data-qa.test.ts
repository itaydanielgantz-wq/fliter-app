import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AiClient } from "./client";
import { askSavedData } from "./saved-data-qa";

const FACTS = ["סוף השכירות: 31/12/2027", "שכר דירה חודשי: 5,200 ₪"];

function mockClient(content: unknown[], stop_reason = "end_turn") {
  const create = vi.fn(async (params: unknown) => (void params, { stop_reason, stop_details: null, content }));
  return { client: { beta: { messages: { create } } } as unknown as AiClient, create };
}
const cite = (i: number) => ({ type: "content_block_location", cited_text: FACTS[i], document_index: 0, document_title: null, start_block_index: i, end_block_index: i + 1, file_id: null });

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

it("answers from the saved lines and returns the lines it rests on", async () => {
  const { client, create } = mockClient([{ type: "text", text: "5,200 ₪ לחודש.", citations: [cite(1), cite(1)] }]);
  expect(await askSavedData(FACTS, "כמה שכר הדירה?", "01/01/2027", client)).toEqual({ answer: "5,200 ₪ לחודש.", facts: [FACTS[1]] });
  const [document, question] = (create.mock.calls[0][0] as { messages: { content: unknown[] }[] }).messages[0].content;
  expect(document).toMatchObject({ source: { type: "content", content: FACTS.map((text) => ({ type: "text", text })) }, citations: { enabled: true } });
  expect(question).toMatchObject({ text: expect.stringMatching(/01\/01\/2027[\s\S]*כמה שכר הדירה\?/) });
});

it("not in the saved lines, or not cited from them: notFound, so the contract is searched", async () => {
  for (const block of [{ type: "text", text: "NOT_FOUND", citations: null }, { type: "text", text: "מותר כלב.", citations: null }]) {
    expect(await askSavedData(FACTS, "מותר כלב?", "01/01/2027", mockClient([block]).client)).toEqual({ notFound: true });
  }
});

it("a refusal is a failure, not 'not found'", async () => {
  expect(await askSavedData(FACTS, "שאלה", "01/01/2027", mockClient([], "refusal").client)).toBeNull();
});
