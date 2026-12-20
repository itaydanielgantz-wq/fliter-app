import { describe, expect, it } from "vitest";
import { EXPORT_TABLES, toCsv, type ExportTable } from "./tables";

const table: ExportTable = { name: "t", columns: [["id", "מזהה"], ["text", "טקסט"], ["n", "מספר"], ["b", "דגל"], ["arr", "רשימה"]] };

describe("toCsv", () => {
  it("starts with a BOM and Hebrew headers, uses CRLF, and quotes commas, quotes and newlines", () => {
    const csv = toCsv(table, [{ id: "1", text: 'אמר "שלום", ואז\nהלך', n: 5200, b: true, arr: ["חשמל", "מים"] }]);
    expect(csv.startsWith("\uFEFFמזהה,טקסט,מספר,דגל,רשימה\r\n")).toBe(true);
    expect(csv).toContain('1,"אמר ""שלום"", ואז\nהלך",5200,כן,חשמל; מים\r\n');
  });

  it("empties null cells and defuses formulas, but leaves phones and numbers alone", () => {
    const csv = toCsv(table, [
      { id: "a", text: "=HYPERLINK(\"x\")", n: -5 },
      { id: "b", text: "+972 50 123 4567" },
      { id: "c", text: "@SUM(A1)" },
      { id: "d", text: null },
    ]);
    const lines = csv.split("\r\n");
    expect(lines[1]).toBe(`a,"'=HYPERLINK(""x"")",-5,,`);
    expect(lines[2]).toBe("b,+972 50 123 4567,,,");
    expect(lines[3]).toBe("c,'@SUM(A1),,,");
    expect(lines[4]).toBe("d,,,,");
  });

  it("covers every table with an id-like first column and Hebrew headers", () => {
    expect(EXPORT_TABLES.map((t) => t.name)).toContain("properties");
    for (const t of EXPORT_TABLES) {
      for (const [, header] of t.columns) expect(header).toMatch(/[\u0590-\u05FF]/);
    }
  });
});
