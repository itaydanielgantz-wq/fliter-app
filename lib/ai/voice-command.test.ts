import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiClient } from "./client";
import { mockCommand } from "./mock-data";
import { COMMAND_PROMPT_START, readCommand } from "./voice-command";

vi.mock("server-only", () => ({}));

const A = "00000000-0000-4000-8000-0000000000c1";
const B = "00000000-0000-4000-8000-0000000000c2";
const INPUT = {
  text: "המחיר בביאליק 15 עלה ל-5,500",
  today: "2026-12-22 (יום שלישי)",
  apartments: [{ id: A, label: "דיזנגוף 120, דירה 5, תל אביב" }, { id: B, label: "ביאליק 15, דירה 3, רמת גן" }],
};
const EMPTY = {
  propertyIds: [], price: null, category: null, description: null, address: null, city: null, unit: null, reminderText: null, dueDate: null,
};
const PRICE = { ...EMPTY, action: "update_price", propertyIds: [B], price: 5500 };

function client(impl: () => unknown) {
  const parse = vi.fn(async (params: unknown) => (void params, impl()));
  return { ai: { beta: { messages: { parse } } } as unknown as AiClient, parse };
}
const ok = (parsed: unknown) => ({ stop_reason: "end_turn", stop_details: null, content: [], parsed_output: parsed });

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe("readCommand", () => {
  it("sends the sentence, today's date and the apartments, and returns the suggestion", async () => {
    const { ai, parse } = client(() => ok(PRICE));
    expect(await readCommand(INPUT, ai)).toEqual(PRICE);
    const p = parse.mock.calls[0][0] as { system: string; messages: { content: string }[]; output_config: { effort: string } };
    expect(p.system.startsWith(COMMAND_PROMPT_START)).toBe(true);
    expect(p.output_config.effort).toBe("low");
    for (const part of [INPUT.text, INPUT.today, A, B]) expect(p.messages[0].content).toContain(part);
  });
  it("drops apartments that are not in the list, and doubles", async () => {
    const { ai } = client(() => ok({ ...PRICE, propertyIds: [B, B, "made-up"] }));
    expect((await readCommand(INPUT, ai))?.propertyIds).toEqual([B]);
  });
  it("is null on a refusal, a wrong shape or a network error, and never logs what was said", async () => {
    expect(await readCommand(INPUT, client(() => ({ stop_reason: "refusal", parsed_output: null })).ai)).toBeNull();
    expect(await readCommand(INPUT, client(() => ok({ action: "delete_all" })).ai)).toBeNull();
    expect(await readCommand(INPUT, client(() => { throw new Error(INPUT.text); }).ai)).toBeNull();
    expect(errorSpy).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("ביאליק");
  });
});

describe("mockCommand (AI_MOCK=1)", () => {
  const say = (text: string) =>
    mockCommand(`היום: ${INPUT.today}\nנאמר: ${text}\n\nדירות:\n${INPUT.apartments.map((a) => `- ${a.id}: ${a.label}`).join("\n")}`);
  it("reads the four actions, and says unknown to the rest", () => {
    expect(say(INPUT.text)).toEqual(PRICE);
    expect(say("יש נזילה בדיזנגוף 120")).toMatchObject({ action: "open_fault", propertyIds: [A], category: "מים ואינסטלציה" });
    expect(say("תוסיף דירה בהרצל 12 בחולון במחיר 4800")).toMatchObject({ action: "add_apartment", address: "הרצל 12", city: "חולון", price: 4800, propertyIds: [] });
    expect(say("תזכיר לי מחר להתקשר לבעל הדירה בביאליק 15")).toMatchObject({ action: "set_reminder", dueDate: "2026-12-23", propertyIds: [B] });
    expect(say("מה שלומך")).toMatchObject({ action: "unknown" });
  });
});
