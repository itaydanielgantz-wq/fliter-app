import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readWordText } from "./word";

vi.mock("server-only", () => ({}));

const fixture = (name: string) => new Uint8Array(readFileSync(path.join(process.cwd(), "e2e", "fixtures", name)));

describe("readWordText", () => {
  it.each(["word-contract.docx", "word-contract.doc"])("reads the Hebrew text and the table of %s", async (name) => {
    const text = await readWordText(fixture(name));
    expect(text).toContain("שכר הדירה החודשי יהיה 5,200 ₪, שישולם בכל 1 לחודש.");
    expect(text).toContain("שיק ביטחון\t15,600");
  });
  it("is null for a file that is not Word, whatever its name", async () => {
    expect(await readWordText(new TextEncoder().encode("not a document"))).toBeNull();
    expect(await readWordText(fixture("contract.pdf"))).toBeNull();
    expect(await readWordText(new Uint8Array())).toBeNull();
  });
});
