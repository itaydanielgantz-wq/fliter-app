import { describe, expect, it } from "vitest";
import { parseVendorList, readPercent, splitTrades } from "./parse";

describe("parseVendorList", () => {
  it("reads 3 pasted lines in different formats as 3 vendors", () => {
    const text = ["יוסי – אינסטלציה – 050-1234567", "מוטי, חשמל, 0521234567", "אבי\tמזגנים\t+972 54 123 4567"].join("\n");
    expect(parseVendorList(text)).toEqual([
      { name: "יוסי", phone: "050-1234567", trades: ["אינסטלציה"], commission: null },
      { name: "מוטי", phone: "0521234567", trades: ["חשמל"], commission: null },
      { name: "אבי", phone: "+972 54 123 4567", trades: ["מזגנים"], commission: null },
    ]);
  });

  it("returns a line with no phone with phone: \"\"", () => {
    expect(parseVendorList("שלום – צבע")).toEqual([{ name: "שלום", phone: "", trades: ["צבע"], commission: null }]);
  });

  it("keeps a phone's own dashes and finds the phone in any position", () => {
    expect(parseVendorList("050-1234567 - דני - גינון")).toEqual([{ name: "דני", phone: "050-1234567", trades: ["גינון"], commission: null }]);
    expect(parseVendorList("רמי | 03-1234567 | מנעולן")).toEqual([{ name: "רמי", phone: "03-1234567", trades: ["מנעולן"], commission: null }]);
    expect(parseVendorList("קובי — 054-7654321")).toEqual([{ name: "קובי", phone: "054-7654321", trades: [], commission: null }]);
  });

  it("finds a phone written in the same field as the name", () => {
    expect(parseVendorList("חיים 050-7654321, אינסטלציה")).toEqual([{ name: "חיים", phone: "050-7654321", trades: ["אינסטלציה"], commission: null }]);
  });

  it("does not take digits in a name for a phone", () => {
    expect(parseVendorList("חשמל 2000 בעמ 62889815, חשמל")).toEqual([{ name: "חשמל 2000 בעמ 62889815", phone: "", trades: ["חשמל"], commission: null }]);
    expect(parseVendorList("דני 12345678 – 050-1234567 – גינון")).toEqual([
      { name: "דני 12345678", phone: "050-1234567", trades: ["גינון"], commission: null },
    ]);
  });

  it("keeps a phone-only field that is not a valid number, so the preview can flag it", () => {
    expect(parseVendorList("דני, 050-12345, גינון")).toEqual([{ name: "דני", phone: "050-12345", trades: ["גינון"], commission: null }]);
  });

  it("splits trades on / and on extra fields", () => {
    expect(parseVendorList("מוטי – חשמל/מזגנים – 050-1112222")).toEqual([
      { name: "מוטי", phone: "050-1112222", trades: ["חשמל", "מזגנים"], commission: null },
    ]);
    expect(parseVendorList("מוטי, חשמל, מזגנים, 050-1112222")).toEqual([
      { name: "מוטי", phone: "050-1112222", trades: ["חשמל", "מזגנים"], commission: null },
    ]);
  });

  it("skips empty lines and handles Windows line endings", () => {
    expect(parseVendorList("\n  \r\nיוסי – אינסטלציה – 050-1234567\r\n\r\n")).toHaveLength(1);
    expect(parseVendorList("")).toEqual([]);
  });
});

describe("commission", () => {
  it("is read from a percent field in any position", () => {
    expect(parseVendorList("יוסי – אינסטלציה – 050-1234567 – 10%")).toEqual([
      { name: "יוסי", phone: "050-1234567", trades: ["אינסטלציה"], commission: 10 },
    ]);
    expect(parseVendorList("יוסי, עמלה 7.5%, חשמל")).toEqual([{ name: "יוסי", phone: "", trades: ["חשמל"], commission: 7.5 }]);
  });
  it("readPercent: a number from 0 to 100, empty is unknown", () => {
    expect(readPercent("12.5 %")).toBe(12.5);
    expect(readPercent("0")).toBe(0);
    expect(readPercent(" ")).toBeNull();
    expect(readPercent("101")).toBeUndefined();
    expect(readPercent("עשר")).toBeUndefined();
  });
});

describe("splitTrades", () => {
  it("splits on commas and slashes, trims and drops empties and duplicates", () => {
    expect(splitTrades(" חשמל, מזגנים / גז ,, חשמל ")).toEqual(["חשמל", "מזגנים", "גז"]);
    expect(splitTrades("")).toEqual([]);
  });
});
