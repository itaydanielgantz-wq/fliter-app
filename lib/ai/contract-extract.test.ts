import { readFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOCX_TYPE } from "@/lib/contracts/drafts";
import type { AiClient } from "./client";
import { extractContract } from "./contract-extract";
import type { ContractFields } from "./schemas";

const FIELDS: ContractFields = {
  isLease: true,
  address: "המייסדים 7",
  city: "חיפה",
  unit: "2",
  ownerName: "אורי בן דוד",
  ownerPhone: "050-7771111",
  tenants: [{ name: "נועה כץ", phone: "052-8882222" }],
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  rent: 5200,
  optionMonths: null,
  optionNoticeDate: null,
  guarantees: [{ kind: "cheque", amount: 15600, notes: null }],
};

const PDF = { bytes: new TextEncoder().encode("%PDF-1.4 test"), mediaType: "application/pdf" as const };
const PNG = { bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), mediaType: "image/png" as const };

function mockClient(impl: (params: unknown) => unknown): { client: AiClient; parse: ReturnType<typeof vi.fn> } {
  const parse = vi.fn(async (params: unknown) => impl(params));
  return { client: { beta: { messages: { parse } } } as unknown as AiClient, parse };
}

// The request fields the tests inspect.
type Params = {
  model: string;
  system: string;
  betas: string[];
  fallbacks: unknown;
  output_config: { effort: string; format: { type: string } };
  messages: { content: unknown[] }[];
};

const ok = (parsed: unknown, stop_reason = "end_turn") => ({
  stop_reason,
  stop_details: null,
  content: [{ type: "text", text: JSON.stringify(parsed) }],
  parsed_output: parsed,
});

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  errorSpy.mockRestore();
});

describe("extractContract", () => {
  it("returns the parsed fields on success", async () => {
    const { client } = mockClient(() => ok(FIELDS));
    await expect(extractContract(PDF, client)).resolves.toEqual(FIELDS);
  });

  it("returns isLease:false as is (the form shows the non-lease notice)", async () => {
    const notLease = { ...FIELDS, isLease: false, address: null, tenants: [] };
    const { client } = mockClient(() => ok(notLease));
    await expect(extractContract(PDF, client)).resolves.toEqual(notLease);
  });

  it("works out the option notice date from a period before the end, and keeps the period", async () => {
    const before = { amount: 60, unit: "days" };
    const { client } = mockClient(() => ok({ ...FIELDS, optionMonths: 12, optionNoticeBefore: before }));
    expect(await extractContract(PDF, client)).toMatchObject({ optionNoticeDate: "2027-11-01", optionNoticeBefore: before });
  });

  it("a notice date written in the contract wins; a period with no end date gives nothing", async () => {
    const optionNoticeBefore = { amount: 60, unit: "days" };
    const written = mockClient(() => ok({ ...FIELDS, optionNoticeDate: "2027-10-15", optionNoticeBefore }));
    expect(await extractContract(PDF, written.client)).toEqual({ ...FIELDS, optionNoticeDate: "2027-10-15" });
    const noEnd = mockClient(() => ok({ ...FIELDS, endDate: null, optionNoticeBefore }));
    expect(await extractContract(PDF, noEnd.client)).toEqual({ ...FIELDS, endDate: null });
  });

  it("asks for every field, the notice period included", async () => {
    const { client, parse } = mockClient(() => ok(FIELDS));
    await extractContract(PDF, client);
    const format = (parse.mock.calls[0][0] as Params).output_config.format as unknown as { schema: { required: string[]; properties: object } };
    expect([...format.schema.required].sort()).toEqual(Object.keys(format.schema.properties).sort());
    expect(format.schema.required).toContain("optionNoticeBefore");
  });

  it("never asks for ID numbers, and stays under the API's limit of 16 nullable fields", async () => {
    const { client, parse } = mockClient(() => ok(FIELDS));
    await extractContract(PDF, client);
    const schema = JSON.stringify((parse.mock.calls[0][0] as Params).output_config.format);
    expect(schema).not.toMatch(/idNumber|ת\.ז/);
    expect(schema.match(/"anyOf"|"type":\[/g)!.length).toBeLessThanOrEqual(16);
  });

  it("reads the builder's warranty; a length is turned into the last day", async () => {
    const bedek = { start: "2026-06-01", end: "", months: 12, contractorName: "אלון בנייה", contractorPhone: "" };
    const { client } = mockClient(() => ok({ ...FIELDS, bedek }));
    expect(await extractContract(PDF, client)).toEqual({
      ...FIELDS,
      bedekStart: "2026-06-01",
      bedekEnd: "2027-05-31",
      bedekMonths: 12,
      bedekContractorName: "אלון בנייה",
      bedekContractorPhone: null,
    });
    const none = mockClient(() => ok({ ...FIELDS, bedek: null }));
    expect(await extractContract(PDF, none.client)).toEqual(FIELDS);
  });

  it("sends claude-opus-5-5, effort low, fallbacks default and the fallback beta", async () => {
    const { client, parse } = mockClient(() => ok(FIELDS));
    await extractContract(PDF, client);
    expect(parse).toHaveBeenCalledTimes(1);
    const params = parse.mock.calls[0][0] as Params;
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.output_config.effort).toBe("low");
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.fallbacks).toBe("default");
    expect(params.betas).toContain("server-side-fallback-2026-07-01");
    expect(typeof params.system).toBe("string");
    expect(params.system).toContain("לא נמצא");
  });

  it("sends a PDF as a base64 document block", async () => {
    const { client, parse } = mockClient(() => ok(FIELDS));
    await extractContract(PDF, client);
    const params = parse.mock.calls[0][0] as Params;
    const block = params.messages[0].content[0];
    expect(block).toEqual({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: Buffer.from(PDF.bytes).toString("base64") },
    });
  });

  it("sends a photo as a base64 image block", async () => {
    const { client, parse } = mockClient(() => ok(FIELDS));
    await extractContract(PNG, client);
    const params = parse.mock.calls[0][0] as Params;
    expect(params.messages[0].content[0]).toEqual({
      type: "image",
      source: { type: "base64", media_type: "image/png", data: Buffer.from(PNG.bytes).toString("base64") },
    });
  });

  it("sends a reduced JPEG copy of a large phone photo (longest side 2000px)", async () => {
    const big = await sharp({ create: { width: 4032, height: 3024, channels: 3, background: "#ddd" } }).jpeg().toBuffer();
    const { client, parse } = mockClient(() => ok(FIELDS));
    await extractContract({ bytes: new Uint8Array(big), mediaType: "image/jpeg" }, client);
    const params = parse.mock.calls[0][0] as Params;
    const block = params.messages[0].content[0] as { type: string; source: { media_type: string; data: string } };
    expect(block.type).toBe("image");
    expect(block.source.media_type).toBe("image/jpeg");
    const meta = await sharp(Buffer.from(block.source.data, "base64")).metadata();
    expect([meta.width, meta.height]).toEqual([2000, 1500]);
  });

  it("returns null on a refusal, without reading the output", async () => {
    const { client } = mockClient(() => ({
      stop_reason: "refusal",
      stop_details: { type: "refusal", category: null, explanation: null },
      content: [],
      parsed_output: FIELDS, // must be ignored
    }));
    await expect(extractContract(PDF, client)).resolves.toBeNull();
  });

  it("returns null when the output was cut off (max_tokens)", async () => {
    const { client } = mockClient(() => ok(FIELDS, "max_tokens"));
    await expect(extractContract(PDF, client)).resolves.toBeNull();
  });

  it("returns null when parsed_output is null", async () => {
    const { client } = mockClient(() => ({ stop_reason: "end_turn", stop_details: null, content: [], parsed_output: null }));
    await expect(extractContract(PDF, client)).resolves.toBeNull();
  });

  it("returns null (and does not throw) on a connection error", async () => {
    const { client } = mockClient(() => {
      throw new Anthropic.APIConnectionError({ message: "Connection error." });
    });
    await expect(extractContract(PDF, client)).resolves.toBeNull();
  });

  it("returns null when the SDK fails to parse the structured output", async () => {
    const { client } = mockClient(() => {
      throw new Anthropic.AnthropicError("Failed to parse structured output");
    });
    await expect(extractContract(PDF, client)).resolves.toBeNull();
  });

  it("logs failures without the contract content", async () => {
    const { client } = mockClient(() => {
      throw new Anthropic.APIConnectionError({ message: "Connection error." });
    });
    await extractContract(PDF, client);
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).not.toContain(Buffer.from(PDF.bytes).toString("base64"));
    expect(logged).not.toContain("המייסדים");
  });

  it("sends a Word file as its text; one that can't be read never reaches Claude", async () => {
    const { client, parse } = mockClient(() => ({ stop_reason: "end_turn", stop_details: null, content: [], parsed_output: FIELDS }));
    const bytes = new Uint8Array(readFileSync(path.join(process.cwd(), "e2e", "fixtures", "word-contract.docx")));
    expect(await extractContract({ bytes, mediaType: DOCX_TYPE }, client)).toEqual(FIELDS);
    const [block] = (parse.mock.calls[0][0] as Params).messages[0].content as { type: string; source: { type: string; data: string } }[];
    expect(block).toMatchObject({ type: "document", source: { type: "text", media_type: "text/plain" } });
    expect(block.source.data).toContain("המייסדים 7");

    expect(await extractContract({ bytes: new TextEncoder().encode("junk"), mediaType: DOCX_TYPE }, client)).toBeNull();
    expect(parse).toHaveBeenCalledTimes(1);
  });
});
