import Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiClient } from "./client";
import { askContract, type ContractDoc } from "./contract-qa";

const DOCS = [
  { bytes: new TextEncoder().encode("%PDF-1.4 contract"), docId: "doc-contract", title: "חוזה" },
  { bytes: new TextEncoder().encode("%PDF-1.4 addendum"), docId: "doc-addendum", title: "נספח" },
] satisfies ContractDoc[];

function mockClient(impl: (params: unknown) => unknown): { client: AiClient; create: ReturnType<typeof vi.fn> } {
  const create = vi.fn(async (params: unknown) => impl(params));
  return { client: { beta: { messages: { create } } } as unknown as AiClient, create };
}

type Params = {
  model: string;
  system: string;
  betas: string[];
  fallbacks: unknown;
  output_config: { effort: string; format?: unknown };
  messages: { role: string; content: { type: string; [k: string]: unknown }[] }[];
};

const pageCite = (document_index: number, page: number, cited_text: string) => ({
  type: "page_location",
  cited_text,
  document_index,
  document_title: null,
  start_page_number: page,
  end_page_number: page + 1,
  file_id: null,
});

const reply = (content: unknown[], stop_reason = "end_turn") => ({ stop_reason, stop_details: null, content });

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  errorSpy.mockRestore();
});

describe("askContract", () => {
  it("builds the answer only from cited text blocks (uncited sentences are dropped)", async () => {
    const { client } = mockClient(() =>
      reply([
        { type: "text", text: "לפי החוזה, ", citations: null },
        { type: "text", text: "שכר הדירה הוא 5,200 ₪ לחודש.", citations: [pageCite(0, 3, "שכר הדירה החודשי יהיה 5,200 ₪")] },
        { type: "text", text: " בנוסף, מותר לגדל תוכי.", citations: null },
      ]),
    );
    await expect(askContract(DOCS, "כמה שכר הדירה?", client)).resolves.toEqual({
      answer: "שכר הדירה הוא 5,200 ₪ לחודש.",
      citations: [{ docId: "doc-contract", page: 3, quote: "שכר הדירה החודשי יהיה 5,200 ₪" }],
    });
  });

  it("sends a Word file as text and cites it without a page", async () => {
    const { client, create } = mockClient(() =>
      reply([
        {
          type: "text",
          text: "שכר הדירה הוא 5,200 ₪.",
          citations: [{ type: "char_location", cited_text: " שכר הדירה 5,200 ₪ ", document_index: 0, document_title: null, start_char_index: 0, end_char_index: 9, file_id: null }],
        },
      ]),
    );
    const word: ContractDoc = { text: "שכר הדירה 5,200 ₪", docId: "doc-word", title: "חוזה" };
    expect(await askContract([word], "כמה שכר הדירה?", client)).toEqual({
      answer: "שכר הדירה הוא 5,200 ₪.",
      citations: [{ docId: "doc-word", page: null, quote: "שכר הדירה 5,200 ₪" }],
    });
    expect((create.mock.calls[0][0] as Params).messages[0].content[0]).toEqual({
      type: "document",
      source: { type: "text", media_type: "text/plain", data: word.text },
      title: "חוזה",
      citations: { enabled: true },
    });
  });

  it("maps a page_location citation to {docId, page, quote}", async () => {
    const { client } = mockClient(() =>
      reply([
        { type: "thinking", thinking: "", signature: "x" },
        { type: "text", text: "שכר הדירה הוא ", citations: null },
        { type: "text", text: "5,200 ₪ לחודש", citations: [pageCite(0, 3, "שכר הדירה החודשי יהיה 5,200 ₪")] },
        { type: "text", text: ".", citations: null },
      ]),
    );
    await expect(askContract(DOCS, "כמה שכר הדירה?", client)).resolves.toEqual({
      answer: "5,200 ₪ לחודש",
      citations: [{ docId: "doc-contract", page: 3, quote: "שכר הדירה החודשי יהיה 5,200 ₪" }],
    });
  });

  it("maps docId by document_index and drops duplicate citations", async () => {
    const { client } = mockClient(() =>
      reply([
        { type: "text", text: "מותר בעלי חיים", citations: [pageCite(1, 2, "מותר להחזיק כלב"), pageCite(0, 5, "סעיף 9")] },
        { type: "text", text: " בתנאים.", citations: [pageCite(1, 2, "מותר להחזיק כלב")] },
      ]),
    );
    const result = await askContract(DOCS, "מותר כלב?", client);
    expect(result).toEqual({
      answer: "מותר בעלי חיים בתנאים.",
      citations: [
        { docId: "doc-addendum", page: 2, quote: "מותר להחזיק כלב" },
        { docId: "doc-contract", page: 5, quote: "סעיף 9" },
      ],
    });
  });

  it("returns notFound when the model replies NOT_FOUND", async () => {
    const { client } = mockClient(() => reply([{ type: "text", text: " NOT_FOUND\n", citations: null }]));
    await expect(askContract(DOCS, "האם מותר לגדל תוכי?", client)).resolves.toEqual({ notFound: true });
  });

  it("returns notFound when the reply has NOT_FOUND even next to a citation", async () => {
    const { client } = mockClient(() =>
      reply([{ type: "text", text: "NOT_FOUND", citations: [pageCite(0, 1, "משהו")] }]),
    );
    await expect(askContract(DOCS, "האם מותר לגדל תוכי?", client)).resolves.toEqual({ notFound: true });
  });

  it("returns notFound for a text answer with no citations (never an uncited answer)", async () => {
    const { client } = mockClient(() => reply([{ type: "text", text: "כן, מותר לגדל תוכי.", citations: null }]));
    await expect(askContract(DOCS, "האם מותר לגדל תוכי?", client)).resolves.toEqual({ notFound: true });
  });

  it("returns notFound when citations point at no known document", async () => {
    const { client } = mockClient(() => reply([{ type: "text", text: "כן.", citations: [pageCite(7, 1, "x")] }]));
    await expect(askContract(DOCS, "שאלה", client)).resolves.toEqual({ notFound: true });
  });

  it("returns notFound without calling the API when there are no documents", async () => {
    const { client, create } = mockClient(() => reply([]));
    await expect(askContract([], "שאלה", client)).resolves.toEqual({ notFound: true });
    expect(create).not.toHaveBeenCalled();
  });

  it("returns null on a refusal, without reading the output", async () => {
    const { client } = mockClient(() => ({
      stop_reason: "refusal",
      stop_details: { type: "refusal", category: null, explanation: null },
      content: [{ type: "text", text: "תשובה", citations: [pageCite(0, 1, "x")] }],
    }));
    await expect(askContract(DOCS, "שאלה", client)).resolves.toBeNull();
  });

  it("returns null when the reply was cut off (max_tokens)", async () => {
    const { client } = mockClient(() =>
      reply([{ type: "text", text: "תשובה", citations: [pageCite(0, 1, "x")] }], "max_tokens"),
    );
    await expect(askContract(DOCS, "שאלה", client)).resolves.toBeNull();
  });

  it("returns null (and does not throw) on a connection error", async () => {
    const { client } = mockClient(() => {
      throw new Anthropic.APIConnectionError({ message: "Connection error." });
    });
    await expect(askContract(DOCS, "שאלה", client)).resolves.toBeNull();
  });

  it("sends every document as a cited PDF block, with the model, effort, fallbacks and beta", async () => {
    const { client, create } = mockClient(() => reply([{ type: "text", text: "NOT_FOUND", citations: null }]));
    await askContract(DOCS, "כמה שכר הדירה?", client);
    expect(create).toHaveBeenCalledTimes(1);
    const params = create.mock.calls[0][0] as Params;
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.output_config.effort).toBe("low");
    expect(params.output_config.format).toBeUndefined(); // citations don't work with structured output
    expect(params.fallbacks).toBe("default");
    expect(params.betas).toContain("server-side-fallback-2026-07-01");
    expect(params.system).toContain("NOT_FOUND");
    expect(params.system).toContain("עברית");

    const content = params.messages[0].content;
    expect(content.slice(0, 2)).toEqual(
      DOCS.map((d) => ({
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: Buffer.from(d.bytes).toString("base64") },
        title: d.title,
        citations: { enabled: true },
      })),
    );
    expect(content[2]).toEqual({ type: "text", text: "כמה שכר הדירה?" });
  });

  it("logs failures without the contract or the question", async () => {
    const { client } = mockClient(() => {
      throw new Anthropic.APIConnectionError({ message: "Connection error." });
    });
    await askContract(DOCS, "שאלה סודית", client);
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).toContain("contract-qa");
    expect(logged).not.toContain(Buffer.from(DOCS[0].bytes).toString("base64"));
    expect(logged).not.toContain("שאלה סודית");
  });
});
