import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiClient } from "./client";
import { planReel } from "./reel-plan";

const IMAGES = [0, 1, 2, 3, 4].map((n) => Buffer.from(`image ${n}`));
const photo = (index: number, room: string, more: object = {}) => ({
  index, room, label: ` ${room} `, size: 5, wow: 5, brightness: 5, tidy: 5, usable: true, ...more,
});

function client(impl: () => unknown) {
  const parse = vi.fn(async (params: unknown) => (void params, impl()));
  return { ai: { beta: { messages: { parse } } } as unknown as AiClient, parse };
}
const ok = (photos: unknown) => ({ stop_reason: "end_turn", stop_details: null, content: [], parsed_output: { photos } });

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe("planReel", () => {
  it("walks living room, kitchen, bedrooms (largest first), bathroom; the balcony opens and closes", async () => {
    const { ai, parse } = client(() =>
      ok([photo(0, "bathroom"), photo(1, "balcony", { wow: 9 }), photo(2, "bedroom", { size: 8 }), photo(3, "kitchen", { brightness: 9, tidy: 9 }), photo(4, "living")]),
    );
    const plan = await planReel(IMAGES, ai);
    expect(plan?.hook).toBe(1);
    expect(plan?.cover).toBe(3);
    expect(plan?.order).toEqual([
      { index: 4, label: "living" }, { index: 3, label: "kitchen" }, { index: 2, label: "bedroom" }, { index: 0, label: "bathroom" }, { index: 1, label: "balcony" },
    ]);
    const p = parse.mock.calls[0][0] as { model: string; betas: string[]; fallbacks: unknown; output_config: { effort: string }; messages: { content: { type: string }[] }[] };
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.output_config.effort).toBe("low");
    expect(p.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect(p.fallbacks).toBe("default");
    expect(p.messages[0].content.filter((c) => c.type === "image")).toHaveLength(5);
  });

  it("an indoor opening shot is not repeated, and unusable, repeated or made-up photos are left out", async () => {
    const { ai } = client(() =>
      ok([photo(0, "living", { wow: 9 }), photo(1, "kitchen"), photo(1, "kitchen"), photo(2, "bedroom", { usable: false }), photo(3, "bathroom"), photo(9, "view")]),
    );
    const plan = await planReel(IMAGES, ai);
    expect(plan?.hook).toBe(0);
    expect(plan?.order.map((o) => o.index)).toEqual([1, 3]);
  });

  it("returns null on a refusal, a bad shape, nothing usable or an API error, and never throws", async () => {
    expect(await planReel(IMAGES, client(() => ({ stop_reason: "refusal", stop_details: { category: null }, content: [], parsed_output: null })).ai)).toBeNull();
    expect(await planReel(IMAGES, client(() => ok([{ index: 0 }])).ai)).toBeNull();
    expect(await planReel(IMAGES, client(() => ok([photo(0, "living", { usable: false })])).ai)).toBeNull();
    expect(await planReel(IMAGES, client(() => { throw new Anthropic.APIConnectionError({ message: "down" }); }).ai)).toBeNull();
  });
});
