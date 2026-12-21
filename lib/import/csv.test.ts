import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";

describe("parseCsv", () => {
  it("reads quoted cells with commas, doubled quotes and newlines, and CRLF rows", () => {
    expect(parseCsv('a,"4,900 ש""ח","x\ny"\r\nb,,c\r\n')).toEqual([
      ["a", '4,900 ש"ח', "x\ny"],
      ["b", "", "c"],
    ]);
  });
  it("drops a UTF-8 byte order mark", () => {
    expect(parseCsv("\uFEFFמספר,עיר\n1,חולון")).toEqual([["מספר", "עיר"], ["1", "חולון"]]);
  });
});
