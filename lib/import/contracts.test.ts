import { describe, expect, it } from "vitest";
import { matchContractFile, parseContractFileName, type Apartment } from "./contracts";

// Made-up apartments only.
const apt = (id: string, address: string, unit: string | null, tenants: string[], leaseId: string | null = `l-${id}`): Apartment => ({
  propertyId: id, address, city: "חולון", unit, leaseId, tenants,
});
const APARTMENTS: Apartment[] = [
  apt("a", "הרצל 150", null, ["דנה כהן", "רון לוי"]),
  apt("b", "הרצל 150", null, ["עמית שגב"]),
  apt("c", "יהושוע בן נון 7", null, ["מיכל ברק"]),
  apt("d", "שחק 9", "80", ["נועה פרץ"]),
  apt("e", "שחק 9", "31", ["אורי טל", "שני טל"]),
  apt("f", "הגפן 3", "כרם", ["תום ברק"]),
  apt("g", "הגפן 3", "דגים", []),
  apt("h", "מנדל 7", null, [], null),
  apt("i", "השיקמה 4", "2", ["ג'רמי לוין"]),
  apt("j", "הדר 38", null, ["נעמה כספי"]),
  apt("k", "ביאליק 12", "3א", ["יעל רז"]),
  apt("l", "סוקולוב 5", "3א", ["יעל רז"]),
  apt("m", "הרצל 15", null, ["גיל אור"]),
];

describe("parseContractFileName", () => {
  it("splits address, unit, kind and tenant", () => {
    expect(parseContractFileName("הרצל 150 - חוזה דנה ורון.doc")).toEqual({
      addressPart: "הרצל 150", unit: null, kind: "contract", tenant: "דנה ורון", ext: "doc",
    });
    expect(parseContractFileName("שחק 9 דירה 80 - תוספת חוזה.docx")).toMatchObject({ addressPart: "שחק 9", unit: "80", kind: "addendum", tenant: "" });
    expect(parseContractFileName("מנדל 7 - טיוטת חוזה.doc")).toMatchObject({ kind: "draft" });
    expect(parseContractFileName("הגפן 3 - חוזה חנייה תום ברק.pdf")).toMatchObject({ kind: "parking", tenant: "תום ברק" });
    expect(parseContractFileName("כרם הגפן יחידת כרם - תום.doc")).toMatchObject({ unit: "כרם", tenant: "תום" });
    expect(parseContractFileName("כרם הגפן יחידת דגים.pdf")).toMatchObject({ unit: "דגים", kind: "contract", tenant: "" });
  });
});

describe("matchContractFile", () => {
  const m = (name: string) => matchContractFile(name, APARTMENTS);

  it("matches by address and tenant, choosing between apartments at the same address", () => {
    expect(m("הרצל 150 - חוזה דנה ורון.doc")).toMatchObject({ match: { propertyId: "a", by: "address_and_tenant" } });
    expect(m("הרצל 150 - חוזה עמית.doc")).toMatchObject({ match: { propertyId: "b" } });
  });

  it("tolerates spelling differences in the street name (ו/י, spaces, geresh)", () => {
    expect(m("יהושע בן נון 7 - חוזה מיכל.doc")).toMatchObject({ match: { propertyId: "c" } });
    expect(m("השקמה 4 - חוזה ג׳רמי.docx")).toMatchObject({ match: { propertyId: "i" } });
  });

  it("matches a named unit even when the street in the file differs", () => {
    expect(m("כרם הגפן יחידת כרם - תום ברק.doc")).toMatchObject({ match: { propertyId: "f", by: "address_and_tenant" } });
  });

  it("matches a file with no tenant name only when address and unit point at one rented apartment", () => {
    expect(m("שחק 9 דירה 80 - חוזה.docx")).toMatchObject({ match: { propertyId: "d", by: "address_only", kind: "contract" } });
    expect(m("שחק 9 דירה 31 - תוספת חוזה.docx")).toMatchObject({ match: { propertyId: "e", kind: "addendum" } });
    expect(m("הרצל 150 - חוזה.doc")).toMatchObject({ match: null });
  });

  it("does not match when the tenant differs, the street number differs, or there is no lease", () => {
    expect(m("שחק 9 דירה 80 - חוזה משה.docx")).toMatchObject({ match: null, reason: expect.stringContaining("שוכר") });
    expect(m("הדר 37 חולון - חוזה נעמה כספי.doc")).toMatchObject({ match: null, reason: expect.stringContaining("כתובת") });
    expect(m("מנדל 7 - טיוטת חוזה.doc")).toMatchObject({ match: null, reason: expect.stringContaining("טיוטה") });
    expect(m("הגפן 3 - חוזה חנייה תום ברק.pdf")).toMatchObject({ match: null, reason: expect.stringContaining("חנייה") });
  });
});

describe("matchContractFile: no wrong apartment", () => {
  const m = (name: string) => matchContractFile(name, APARTMENTS);

  it("needs the street for a unit with digits, such as 3א", () => {
    expect(m("ביאליק 12 דירה 3א - חוזה יעל רז.pdf")).toMatchObject({ match: { propertyId: "k" } });
    expect(m("סוקולוב 5 דירה 3א - חוזה יעל רז.pdf")).toMatchObject({ match: { propertyId: "l" } });
    expect(m("ויצמן 1 דירה 3א - חוזה יעל רז.pdf")).toMatchObject({ match: null });
  });

  it("matches a named unit by name alone only when one apartment in the whole list has it", () => {
    const twoKerem = [...APARTMENTS, apt("n", "הזית 1", "כרם", ["תום ברק"])];
    expect(matchContractFile("כרם הגפן יחידת כרם - תום ברק.doc", twoKerem)).toMatchObject({ match: null });
    expect(matchContractFile("הזית 1 יחידת כרם - תום ברק.doc", twoKerem)).toMatchObject({ match: { propertyId: "n" } });
  });

  it("refuses a letter after the house number and a city that is not the apartment's", () => {
    expect(m("הרצל 15א - חוזה גיל אור.pdf")).toMatchObject({ match: null });
    expect(m("הרצל 15 חולון - חוזה גיל אור.pdf")).toMatchObject({ match: { propertyId: "m" } });
    expect(m("הרצל 15 רמת גן - חוזה גיל אור.pdf")).toMatchObject({ match: null });
  });

  it("reads drafts, parking and the tenant with a long dash or with no dash at all", () => {
    expect(parseContractFileName("מנדל 7 – טיוטת חוזה.doc")).toMatchObject({ addressPart: "מנדל 7", kind: "draft" });
    expect(parseContractFileName("מנדל 7 טיוטת חוזה.doc")).toMatchObject({ addressPart: "מנדל 7", kind: "draft" });
    expect(parseContractFileName("הגפן 3 חוזה חנייה תום ברק.pdf")).toMatchObject({ addressPart: "הגפן 3", kind: "parking", tenant: "תום ברק" });
    expect(parseContractFileName("הרצל 15 — חוזה גיל אור.pdf")).toMatchObject({ addressPart: "הרצל 15", kind: "contract", tenant: "גיל אור" });
    expect(m("שחק 9 דירה 80 חוזה משה.docx")).toMatchObject({ match: null });
  });
});
