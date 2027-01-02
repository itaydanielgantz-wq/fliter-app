import { describe, expect, it } from "vitest";
import { nextSort, parseSort, sortApartments, type SortableApartment } from "./sort";

const apt = (id: string, over: Partial<SortableApartment> = {}) => ({
  id,
  address: "הרצל 1",
  city: "חולון",
  unit: null,
  floor: null,
  status: "occupied" as const,
  ownerName: "אבי",
  tenants: ["דנה"],
  reminders: [],
  ...over,
});
const ids = (rows: { id: string }[]) => rows.map((r) => r.id).join(" ");

describe("parseSort: the column and direction from the address bar", () => {
  it("is by city when nothing, or nonsense, is asked", () => {
    expect(parseSort({})).toEqual({ key: "city", dir: "asc" });
    expect(parseSort({ sort: "toString", dir: "up" })).toEqual({ key: "city", dir: "asc" });
    expect(parseSort({ sort: ["owner", "city"] })).toEqual({ key: "city", dir: "asc" });
  });
  it("reads a known column and direction", () => {
    expect(parseSort({ sort: "owner", dir: "desc" })).toEqual({ key: "owner", dir: "desc" });
  });
});

describe("nextSort: what a press on a column title does", () => {
  it("sorts by another column from its start, and turns the same column around", () => {
    expect(nextSort({ key: "city", dir: "desc" }, "owner")).toEqual({ key: "owner", dir: "asc" });
    expect(nextSort({ key: "owner", dir: "asc" }, "owner")).toEqual({ key: "owner", dir: "desc" });
    expect(nextSort({ key: "owner", dir: "desc" }, "owner")).toEqual({ key: "owner", dir: "asc" });
  });
});

describe("sortApartments", () => {
  it("by city, and inside a city by street, house number and flat as numbers", () => {
    const rows = [
      apt("e", { city: "תל אביב", address: "אלנבי 3" }),
      apt("d", { address: "הרצל 10" }),
      apt("c", { address: "הרצל 9", unit: "12" }),
      apt("b", { address: "הרצל 9", unit: "2" }),
      apt("a", { address: "ביאליק 30" }),
    ];
    expect(ids(sortApartments(rows, { key: "city", dir: "asc" }))).toBe("a b c d e");
    // Only the cities turn around: inside each one the streets stay in order.
    expect(ids(sortApartments(rows, { key: "city", dir: "desc" }))).toBe("e a b c d");
    expect(ids(rows)).toBe("e d c b a"); // the given list is left alone
  });
  it("by street across cities", () => {
    const rows = [apt("c", { address: "הרצל 10" }), apt("b", { address: "הרצל 9" }), apt("a", { city: "תל אביב", address: "אלנבי 3" })];
    expect(ids(sortApartments(rows, { key: "street", dir: "asc" }))).toBe("a b c");
    expect(ids(sortApartments(rows, { key: "street", dir: "desc" }))).toBe("c b a");
  });
  it("by owner and by tenant, with the unknown last in both directions", () => {
    const owners = [apt("x", { ownerName: null }), apt("b", { ownerName: "לוי" }), apt("a", { ownerName: "אבי" })];
    expect(ids(sortApartments(owners, { key: "owner", dir: "asc" }))).toBe("a b x");
    expect(ids(sortApartments(owners, { key: "owner", dir: "desc" }))).toBe("b a x");
    const tenants = [apt("x", { tenants: [] }), apt("b", { tenants: ["רוני"] }), apt("a", { tenants: ["גיל", "תמר"] })];
    expect(ids(sortApartments(tenants, { key: "tenants", dir: "asc" }))).toBe("a b x");
    expect(ids(sortApartments(tenants, { key: "tenants", dir: "desc" }))).toBe("b a x");
  });
  it("by status: the vacant ones first", () => {
    const rows = [apt("b"), apt("a", { status: "vacant" })];
    expect(ids(sortApartments(rows, { key: "status", dir: "asc" }))).toBe("a b");
    expect(ids(sortApartments(rows, { key: "status", dir: "desc" }))).toBe("b a");
  });
  it("by reminders: the nearest date first, apartments without one last", () => {
    const at = (daysLeft: number) => ({ kind: "end90" as const, dueDate: "2027-01-01", daysLeft });
    const rows = [apt("x"), apt("c", { reminders: [at(70)] }), apt("b", { reminders: [at(80), at(5)] }), apt("a", { reminders: [at(-3)] })];
    expect(ids(sortApartments(rows, { key: "reminders", dir: "asc" }))).toBe("a b c x");
    expect(ids(sortApartments(rows, { key: "reminders", dir: "desc" }))).toBe("c b a x");
  });
});
