import { describe, expect, it } from "vitest";
import { readNewPrice, readReminder } from "./save";

const ID = "00000000-0000-4000-8000-0000000000c2";

describe("readNewPrice", () => {
  it("takes an apartment and an amount", () => {
    expect(readNewPrice({ propertyId: ID, price: "5,500 ₪" })).toEqual({ ok: true, propertyId: ID, price: 5500 });
  });
  it("refuses no apartment, no amount and zero", () => {
    expect(readNewPrice({ propertyId: "", price: "5500" })).toMatchObject({ ok: false, message: "בחרו דירה." });
    for (const price of ["", "0", "הרבה"]) expect(readNewPrice({ propertyId: ID, price })).toMatchObject({ ok: false });
  });
});

describe("readReminder", () => {
  const good = { text: " להתקשר לרונית ", dueDate: "2026-12-22", propertyId: "" };
  it("takes a text and a day from today on, with or without an apartment", () => {
    expect(readReminder(good, "2026-12-22")).toEqual({ ok: true, text: "להתקשר לרונית", dueDate: "2026-12-22", propertyId: null });
    expect(readReminder({ ...good, propertyId: ID }, "2026-12-22")).toMatchObject({ propertyId: ID });
  });
  it("refuses an empty text, a past day and a day that does not exist", () => {
    expect(readReminder({ ...good, text: "  " }, "2026-12-22")).toMatchObject({ ok: false });
    expect(readReminder(good, "2026-12-23")).toMatchObject({ ok: false });
    expect(readReminder({ ...good, dueDate: "2027-02-30" }, "2026-12-22")).toMatchObject({ ok: false });
    expect(readReminder({ ...good, dueDate: "" }, "2026-12-22")).toMatchObject({ ok: false });
  });
});
