import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiClient } from "./client";
import { triageFault, TRIAGE_PROMPT_START } from "./fault-triage";
import { mockTriage } from "./mock-data";

vi.mock("server-only", () => ({}));

const VENDORS = [
  { id: "00000000-0000-4000-8000-0000000000f1", name: "יוסי", trades: ["אינסטלציה"] },
  { id: "00000000-0000-4000-8000-0000000000f2", name: "מוטי", trades: ["חשמל"] },
];
const INPUT = { category: "מים ואינסטלציה", description: "נזילה מתחת לכיור", vendors: VENDORS, inBedek: false };
const GOOD = { category: "מים ואינסטלציה", urgency: "urgent", bedek: false, vendorId: VENDORS[0].id, vendorNote: "נזילה מתחת לכיור.", reason: "נזילה פעילה" };

function client(impl: (params: unknown) => unknown) {
  const parse = vi.fn(async (params: unknown) => impl(params));
  return { ai: { beta: { messages: { parse } } } as unknown as AiClient, parse };
}
const ok = (parsed: unknown) => ({ stop_reason: "end_turn", stop_details: null, content: [], parsed_output: parsed });

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe("triageFault", () => {
  it("sends the planned request: model, low effort, fallback beta, the vendor list, the triage prompt", async () => {
    const { ai, parse } = client(() => ok(GOOD));
    expect(await triageFault(INPUT, ai)).toEqual(GOOD);
    const p = parse.mock.calls[0][0] as { model: string; betas: string[]; fallbacks: unknown; output_config: { effort: string }; system: string; messages: { content: string }[] };
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.output_config.effort).toBe("low");
    expect(p.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect(p.fallbacks).toBe("default");
    expect(p.system.startsWith(TRIAGE_PROMPT_START)).toBe(true);
    expect(p.messages[0].content).toContain(VENDORS[1].id);
    expect(p.messages[0].content).toContain("נזילה מתחת לכיור");
  });

  it("tells the model about the bedek period; a bedek fault gets no paid vendor; bedek is false outside it", async () => {
    const inBedek = client(() => ok({ ...GOOD, bedek: true }));
    expect(await triageFault({ ...INPUT, inBedek: true }, inBedek.ai)).toMatchObject({ bedek: true, vendorId: null });
    expect((inBedek.parse.mock.calls[0][0] as { messages: { content: string }[] }).messages[0].content).toContain("הדירה בתקופת בדק.");
    const outside = client(() => ok({ ...GOOD, bedek: true }));
    expect(await triageFault(INPUT, outside.ai)).toMatchObject({ bedek: false, vendorId: VENDORS[0].id });
  });

  it("drops a vendor id that is not in the list", async () => {
    const { ai } = client(() => ok({ ...GOOD, vendorId: "made-up" }));
    expect((await triageFault(INPUT, ai))?.vendorId).toBeNull();
  });

  it("returns null on a refusal, a bad shape or an API error, and never throws", async () => {
    expect(await triageFault(INPUT, client(() => ({ stop_reason: "refusal", stop_details: { category: "cyber" }, content: [], parsed_output: null })).ai)).toBeNull();
    expect(await triageFault(INPUT, client(() => ok({ ...GOOD, urgency: "panic" })).ai)).toBeNull();
    const failing = client(() => {
      throw new Anthropic.APIConnectionError({ message: "down" });
    });
    expect(await triageFault(INPUT, failing.ai)).toBeNull();
  });
});

describe("mockTriage (AI_MOCK)", () => {
  it("answers from keywords and picks the listed vendor with the matching trade", () => {
    const text = `תיאור: נזילה\n\nספקים:\n- ${VENDORS[0].id}: יוסי (אינסטלציה)\n- ${VENDORS[1].id}: מוטי (חשמל)`;
    expect(mockTriage(text)).toMatchObject({ category: "מים ואינסטלציה", urgency: "urgent", vendorId: VENDORS[0].id });
    expect(mockTriage("שקע לא עובד")).toMatchObject({ category: "חשמל", vendorId: null });
    // Words in the vendor list never decide the category.
    expect(mockTriage(`תיאור: שקע בסלון לא עובד\n\nספקים:\n- ${VENDORS[0].id}: יוסי (אינסטלציה)`)).toMatchObject({ category: "חשמל" });
    expect(mockTriage("משהו קטן")).toMatchObject({ category: "אחר", urgency: "low" });
  });
});
