import { describe, expect, it } from "vitest";
import {
  buildImportPlan,
  parseNumber,
  parseYesNo,
  scrubIdNumbers,
  extractPhones,
  parseAddress,
  parseDate,
  parseOptionMonths,
  parseRent,
  splitTenants,
} from "./apartments";

// Synthetic rows only. The real sheet never enters the repo.
const HEADER = [
  "מספר", "בעל דירה", "רחוב ומס'", "עיר", "קומה", "מר", "מעלית", "מרפסת", "שוכר", "תאריך כניסה", "תאריך יציאה",
  "מחיר", "הערות", "חוזה", "סוג", "חדרים", "חניה", "ממ״ד", "טלפון דייר", "טלפון בעל דירה", "אופציה",
  "חנייה להשכרה", "תמונות",
];
type Cells = Partial<Record<(typeof HEADER)[number], string>>;
const row = (cells: Cells) => HEADER.map((h) => cells[h] ?? "");
const sheet = (...rows: Cells[]) => [[], [], HEADER, ...rows.map(row)];
const TODAY = "2026-12-21";

describe("parseDate", () => {
  it("reads dd.mm.yyyy and d.m.yyyy as ISO dates", () => {
    expect(parseDate("01.09.2026")).toBe("2026-09-01");
    expect(parseDate("1.2.2027")).toBe("2027-02-01");
    expect(parseDate(" 30.08.2027 ")).toBe("2027-08-30");
  });
  it("returns null for empty, 'אין' and impossible dates", () => {
    expect(parseDate("")).toBeNull();
    expect(parseDate("אין")).toBeNull();
    expect(parseDate("31.02.2027")).toBeNull();
  });
});

describe("parseRent", () => {
  it("keeps the digits of a monthly rent", () => {
    expect(parseRent("6000")).toBe(6000);
    expect(parseRent('4,900 ש"ח')).toBe(4900);
    expect(parseRent("")).toBeNull();
  });
  it("treats a price above 100,000 as a sale price, not rent", () => {
    expect(parseRent("2600000")).toBeNull();
  });
});

describe("extractPhones", () => {
  it("splits several phones and drops the text around them", () => {
    expect(extractPhones("052-1111111 / 054-2222222")).toEqual(["052-1111111", "054-2222222"]);
    expect(extractPhones("054-3333333 (ישראל ישראלי)")).toEqual(["054-3333333"]);
    expect(extractPhones("מאיה 054-444-4444")).toEqual(["054-444-4444"]);
    expect(extractPhones("+1-555-123-4567")).toEqual(["+1-555-123-4567"]);
  });
  it("never keeps a bare 9-digit number, which may be an ID number", () => {
    expect(extractPhones("012345674")).toEqual([]);
    expect(extractPhones("ת.ז 012345674")).toEqual([]);
  });
});

describe("splitTenants", () => {
  it("splits 'A ו-B' into two tenants when there is a phone for each", () => {
    expect(splitTenants("דנה כהן ורון לוי", ["052-1111111", "054-2222222"])).toEqual([
      { name: "דנה כהן", phone: "052-1111111" },
      { name: "רון לוי", phone: "054-2222222" },
    ]);
  });
  it("keeps one tenant when there is one phone (names may start with ו)", () => {
    expect(splitTenants("שירה ועמית וולך", ["052-1111111"])).toEqual([{ name: "שירה ועמית וולך", phone: "052-1111111" }]);
  });
  it("returns nobody for an empty name or 'אין'", () => {
    expect(splitTenants("", [])).toEqual([]);
    expect(splitTenants("אין", [])).toEqual([]);
  });
});

describe("parseAddress", () => {
  it("takes the unit from ', דירה N'", () => {
    expect(parseAddress("הרצל 14, דירה 16", "")).toEqual({ address: "הרצל 14", unit: "16" });
  });
  it("takes the unit from the notes when the address has none", () => {
    expect(parseAddress("ביאליק 7", "דירה 4, חניה 2")).toEqual({ address: "ביאליק 7", unit: "4" });
    expect(parseAddress("קול 9", "דירה 34; כניסה מיידית")).toEqual({ address: "קול 9", unit: "34" });
  });
  it("uses the street in brackets as the address and the named unit as the unit", () => {
    expect(parseAddress("מתחם הגפן, יחידת כרם (הגפן 3)", "")).toEqual({ address: "הגפן 3", unit: "כרם" });
  });
  it("trims and leaves the unit empty when there is none", () => {
    expect(parseAddress(" הנביאים 2 ", "להשכרה")).toEqual({ address: "הנביאים 2", unit: null });
  });
});

describe("parseOptionMonths", () => {
  it("reads 'שנה נוספת' as 12 months", () => {
    expect(parseOptionMonths("שנה נוספת, עד +5%")).toBe(12);
    expect(parseOptionMonths("שנה נוספת עד 31.07.2028")).toBe(12);
  });
  it("returns null when it can't tell", () => {
    expect(parseOptionMonths("")).toBeNull();
    expect(parseOptionMonths("אופציה 2028")).toBeNull();
  });
});

describe("parseYesNo / parseNumber", () => {
  it("reads כן/לא with stray spaces, and null for anything else", () => {
    expect(parseYesNo("כן")).toBe(true);
    expect(parseYesNo("לא ")).toBe(false);
    expect(parseYesNo("")).toBeNull();
    expect(parseYesNo("אולי")).toBeNull();
  });
  it("reads decimals and returns null for text", () => {
    expect(parseNumber("70.12")).toBe(70.12);
    expect(parseNumber("3.5")).toBe(3.5);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("3 קומות")).toBeNull();
  });
});

describe("scrubIdNumbers", () => {
  it("removes bare 8-9 digit numbers from free text and keeps phones, prices and dates", () => {
    expect(scrubIdNumbers("ת.ז 012345674 של השוכר")).toBe("ת.ז [הוסר] של השוכר");
    expect(scrubIdNumbers("שמאות: 4,100,000 ש״ח, טל 054-1234567, עד 01.06.2027")).toBe(
      "שמאות: 4,100,000 ש״ח, טל 054-1234567, עד 01.06.2027",
    );
  });
});

describe("buildImportPlan", () => {
  it("finds the header row and maps a rented apartment to owner, property, lease and tenants", () => {
    const plan = buildImportPlan(
      sheet({
        "מספר": "1", "בעל דירה": "בעלים א", "רחוב ומס'": "הרצל 1", "עיר": "תל אביב", "שוכר": "דנה כהן ורון לוי",
        "תאריך כניסה": "01.09.2026", "תאריך יציאה": "31.08.2027", "מחיר": "6000", "סוג": "השכרה",
        "טלפון דייר": "052-1111111 / 054-2222222", "טלפון בעל דירה": "050-3333333", "אופציה": "שנה נוספת, עד +5%",
      }),
      TODAY,
    );
    expect(plan.owners).toEqual([{ key: "בעלים א", name: "בעלים א", phone: "050-3333333", notes: null }]);
    expect(plan.properties).toHaveLength(1);
    expect(plan.properties[0]).toMatchObject({
      sheetRow: "1", address: "הרצל 1", city: "תל אביב", unit: null, ownerKey: "בעלים א", status: "occupied",
      lease: {
        start_date: "2026-09-01", end_date: "2027-08-31", rent: 6000, option_months: 12,
        tenants: [{ name: "דנה כהן", phone: "052-1111111" }, { name: "רון לוי", phone: "054-2222222" }],
      },
    });
  });

  it("keeps the apartment details, the free text and the sheet's own words", () => {
    const plan = buildImportPlan(
      sheet({
        "מספר": "1", "בעל דירה": "בעלים א", "רחוב ומס'": "הרצל 1", "עיר": "חולון", "קומה": "קרקע", "מר": "70.5",
        "מעלית": "כן", "מרפסת": "220 גינה", "שוכר": "דנה", "תאריך כניסה": "01.01.2026", "הערות": "חניה 33",
        "חוזה": "חוזה ✓", "סוג": "השכרה (בניהול)", "חדרים": "3.5", "חניה": "2", "ממ״ד": "כן",
        "טלפון בעל דירה": "050-3333333 / 054-4444444 (משה)", "אופציה": "שנה נוספת, עד +5%",
        "חנייה להשכרה": "דנה, 250 ₪/חודש", "תמונות": "תמונה",
      }),
      TODAY,
    );
    expect(plan.properties[0].details).toEqual({
      floor: "קרקע", size_sqm: 70.5, rooms: 3.5, has_elevator: true, balcony: "220 גינה", parking: "2",
      has_safe_room: true, listing_type: "השכרה (בניהול)", asking_price: null, notes: "חניה 33",
      contract_note: "חוזה ✓", parking_rental: "דנה, 250 ₪/חודש", has_photos: true,
    });
    expect(plan.properties[0].lease?.option_terms).toBe("שנה נוספת, עד +5%");
    expect(plan.owners[0]).toMatchObject({ phone: "050-3333333", notes: "050-3333333 / 054-4444444 (משה)" });
  });

  it("keeps the asking price of a vacant apartment and a date that has no lease", () => {
    const plan = buildImportPlan(
      sheet({ "מספר": "1", "רחוב ומס'": "הרצל 1", "עיר": "חולון", "מחיר": "11,000", "תאריך יציאה": "1.2.2027", "סוג": "השכרה" }),
      TODAY,
    );
    expect(plan.properties[0].details).toMatchObject({ asking_price: 11000, notes: "תאריך יציאה בגיליון: 2027-02-01" });
  });

  it("never carries an ID number, even from a column that holds one", () => {
    const rows = sheet({ "מספר": "1", "רחוב ומס'": "הרצל 1", "עיר": "חולון", "שוכר": "דנה כהן", "סוג": "השכרה", "תאריך כניסה": "01.01.2026" });
    rows[2] = [...rows[2], "ת.ז שוכר"];
    rows[3] = [...rows[3], "012345674"];
    rows[3][HEADER.indexOf("הערות")] = "ת.ז 023456781";
    const plan = buildImportPlan(rows, TODAY);
    expect(JSON.stringify(plan)).not.toContain("012345674");
    expect(JSON.stringify(plan)).not.toContain("023456781");
    expect(plan.properties[0].lease?.tenants[0]).toEqual({ name: "דנה כהן", phone: null });
  });

  it("skips sale-only listings and empty rows, keeps 'מכירה + השכרה' as a vacant apartment", () => {
    const plan = buildImportPlan(
      sheet(
        { "מספר": "1", "רחוב ומס'": "הרצל 1", "עיר": "חולון", "סוג": "מכירה", "מחיר": "2300000" },
        { "מספר": "2", "רחוב ומס'": "הרצל 2", "עיר": "חולון", "סוג": "מכירה + השכרה", "מחיר": "2600000" },
        {},
      ),
      TODAY,
    );
    expect(plan.skipped).toEqual([{ sheetRow: "1", reason: "מכירה בלבד" }]);
    expect(plan.properties.map((p) => [p.sheetRow, p.status, p.lease])).toEqual([["2", "vacant", null]]);
  });

  it("a vacant apartment gets no lease, and its asking price is reported as not saved", () => {
    const plan = buildImportPlan(
      sheet({ "מספר": "7", "בעל דירה": "בעלים ב", "רחוב ומס'": "הנביאים 2", "עיר": "חיפה", "שוכר": "אין", "מחיר": "11,000", "סוג": "השכרה" }),
      TODAY,
    );
    expect(plan.properties[0]).toMatchObject({ status: "vacant", lease: null });
    expect(plan.properties[0].details.asking_price).toBe(11000);
  });

  it("merges owners by name, keeps the most common phone and warns about the others", () => {
    const base = { "בעל דירה": "משפחה ג ", "עיר": "נתניה", "סוג": "השכרה" };
    const plan = buildImportPlan(
      sheet(
        { ...base, "מספר": "1", "רחוב ומס'": "שחק 1", "טלפון בעל דירה": "052-5555555" },
        { ...base, "מספר": "2", "רחוב ומס'": "שחק 2", "טלפון בעל דירה": "052-5555555" },
        { ...base, "מספר": "3", "רחוב ומס'": "שחק 3", "טלפון בעל דירה": "054-6666666" },
      ),
      TODAY,
    );
    expect(plan.owners).toEqual([{ key: "משפחה ג", name: "משפחה ג", phone: "052-5555555", notes: null }]);
    expect(plan.properties.every((p) => p.ownerKey === "משפחה ג")).toBe(true);
    expect(plan.warnings.some((w) => w.sheetRow === "3" && w.message.includes("טלפון"))).toBe(true);
  });

  it("warns about a lease that already ended, a lease with no tenant name, and an invalid phone", () => {
    const plan = buildImportPlan(
      sheet(
        { "מספר": "1", "רחוב ומס'": "א 1", "עיר": "חולון", "שוכר": "דנה", "תאריך כניסה": "15.09.2025", "תאריך יציאה": "14.09.2026", "סוג": "השכרה" },
        { "מספר": "2", "רחוב ומס'": "א 2", "עיר": "חולון", "תאריך כניסה": "01.07.2026", "תאריך יציאה": "30.06.2027", "מחיר": "5200", "סוג": "השכרה" },
        { "מספר": "3", "רחוב ומס'": "א 3", "עיר": "חולון", "שוכר": "רון", "תאריך כניסה": "01.07.2026", "טלפון דייר": "052-123456", "סוג": "השכרה" },
      ),
      TODAY,
    );
    const msgs = (r: string) => plan.warnings.filter((w) => w.sheetRow === r).map((w) => w.message).join(" | ");
    expect(msgs("1")).toContain("הסתיים");
    expect(plan.properties[1]).toMatchObject({ status: "occupied", lease: { tenants: [] } });
    expect(msgs("2")).toContain("שם שוכר");
    expect(msgs("3")).toContain("טלפון");
  });

  it("warns when several apartments share an address with no unit", () => {
    const plan = buildImportPlan(
      sheet(
        { "מספר": "1", "רחוב ומס'": "הרצל 9", "עיר": "חולון", "סוג": "השכרה" },
        { "מספר": "2", "רחוב ומס'": "הרצל 9", "עיר": "חולון", "סוג": "השכרה" },
      ),
      TODAY,
    );
    expect(plan.properties).toHaveLength(2);
    expect(plan.warnings.some((w) => w.message.includes("מספר דירה"))).toBe(true);
  });

  it("throws when the header row is missing", () => {
    expect(() => buildImportPlan([["a", "b"]], TODAY)).toThrow();
  });
});
