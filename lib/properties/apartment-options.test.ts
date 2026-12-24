import { describe, expect, it } from "vitest";
import { apartmentOptions, searchApartments, type ApartmentRow } from "./apartment-options";

const row = (id: string, more: Partial<ApartmentRow> = {}): ApartmentRow => ({
  id,
  address: "אבן גבירול 148",
  city: "תל אביב",
  unit: null,
  floor: null,
  rooms: null,
  sizeSqm: null,
  ownerName: null,
  tenants: [],
  ...more,
});
const labels = (rows: ApartmentRow[]) => apartmentOptions(rows).map((o) => o.label);
/** What the eye sees: direction marks and extra spaces do not tell two rows apart. */
const seen = (label: string) => label.replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim();

describe("apartmentOptions", () => {
  it("shows street and number, flat or floor, city, and the tenant when there is one", () => {
    expect(labels([row("a", { unit: "5", tenants: ["דנה כהן", "גיל כהן"] })])).toEqual(["אבן גבירול 148, דירה 5, תל אביב · דנה כהן, גיל כהן"]);
    expect(labels([row("a", { floor: "3" })])).toEqual(["אבן גבירול 148, קומה 3, תל אביב"]);
  });

  it("adds nothing more when the rows already differ", () => {
    expect(labels([row("a", { floor: "1", rooms: 2, ownerName: "לוי" }), row("b", { floor: "2", rooms: 2, ownerName: "לוי" })])).toEqual([
      "אבן גבירול 148, קומה 1, תל אביב",
      "אבן גבירול 148, קומה 2, תל אביב",
    ]);
  });

  it("tells identical rows apart by the next detail that differs", () => {
    expect(labels([row("a", { rooms: 2 }), row("b", { rooms: 3 })])).toEqual(["אבן גבירול 148, תל אביב · 2 חדרים", "אבן גבירול 148, תל אביב · 3 חדרים"]);
    // Same rooms: not shown, because it tells nothing. The owner does.
    expect(labels([row("a", { rooms: 2, ownerName: "לוי" }), row("b", { rooms: 2, ownerName: "כהן" })]).sort()).toEqual([
      "אבן גבירול 148, תל אביב · בעל הדירה: כהן",
      "אבן גבירול 148, תל אביב · בעל הדירה: לוי",
    ]);
  });

  it("never has two options with the same text, even when every detail is the same", () => {
    const rows = [
      ...["c", "a", "b"].map((id) => row(id)),
      row("d", { address: "אבן גבירול  148 " }), // the same to the eye
      row("e", { floor: "2" }),
      row("f", { floor: "2" }),
      row("g", { unit: "5" }),
      row("h", { unit: "5", floor: "2" }),
      row("i", { tenants: ["כהן"], rooms: 3 }),
      row("j", { tenants: ["כהן"], rooms: "3.0" }),
      row("k", { tenants: ["כהן"], rooms: 4, sizeSqm: 70 }),
      row("l", { tenants: ["כהן"], rooms: 4, sizeSqm: 80 }),
      row("m", { address: "", city: "" }),
      row("n", { address: "", city: "" }),
      row("o", { address: "אבן גבירול 148", tenants: ["רשומה 1 מתוך 4"] }),
    ];
    const all = labels(rows).map(seen);
    expect(all).toHaveLength(rows.length);
    expect(new Set(all).size).toBe(rows.length);
  });

  it("numbers rows by id, so the same apartment keeps its number whatever order the rows came in", () => {
    const of = (rows: ApartmentRow[]) => Object.fromEntries(apartmentOptions(rows).map((o) => [o.id, o.label]));
    expect(of([row("b"), row("a")])).toEqual(of([row("a"), row("b")]));
    expect(of([row("b"), row("a")]).a).toBe("אבן גבירול 148, תל אביב · רשומה 1 מתוך 2");
  });

  it("sorts by address, with house numbers as numbers", () => {
    expect(labels([row("a", { address: "הרצל 40" }), row("b", { address: "הרצל 4" }), row("c", { address: "אלנבי 9" })])).toEqual([
      "אלנבי 9, תל אביב",
      "הרצל 4, תל אביב",
      "הרצל 40, תל אביב",
    ]);
  });
});

describe("searchApartments", () => {
  const options = apartmentOptions([
    row("ibn", { unit: "5", tenants: ["דנה ישראלי"] }),
    row("bialik", { address: "ביאליק103", city: "רמת גן", tenants: ["ג'ני לוי", "רוני אברהם"] }),
    row("herzl", { address: "הרצל 48", city: "חולון" }),
  ]);
  const find = (q: string) => searchApartments(options, q).map((o) => o.id);

  it("finds by street, by street and number, and by any tenant", () => {
    expect(find("גבירול")).toEqual(["ibn"]);
    expect(find("ביאליק 103")).toEqual(["bialik"]);
    expect(find("רוני")).toEqual(["bialik"]);
    expect(find("ישראלי דנה")).toEqual(["ibn"]);
  });
  it("ignores quotes, commas and spaces", () => {
    expect(find(" גני,  לוי ")).toEqual(["bialik"]);
    expect(find("אבן גבירול 148, דירה 5")).toEqual(["ibn"]);
  });
  it("a number matches from its first digit: 48 is not 148", () => {
    expect(find("48")).toEqual(["herzl"]);
    expect(find("14")).toEqual(["ibn"]);
  });
  it("an empty search is the whole list, and an unknown one is empty", () => {
    expect(find("  ")).toHaveLength(3);
    expect(find("דיזנגוף")).toEqual([]);
  });
});
