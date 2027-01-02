import { describe, expect, it } from "vitest";
import { guessApartment, mentionsAddress, sameTenants } from "./apartment";

const apt = (id: string, address: string, unit: string | null = null) => ({ id, address, unit });
const list = [apt("b3", "ביאליק 15", "3"), apt("b4", "ביאליק 15", "4"), apt("h", "הרצל 40", "8"), apt("h4", "הרצל 4"), apt("no", "הרצל")];
const guess = (t: string) => guessApartment(t, list)?.id ?? null;

describe("guessApartment", () => {
  it("finds the apartment in a file name", () => {
    expect(guess("הרצל 40 - חוזה ישראל ישראלי.pdf")).toBe("h");
    expect(guess("חוזה_רח' הרצל_40.pdf")).toBe("h");
  });
  it("tells flats in one building apart by the flat number, and does not guess without it", () => {
    expect(guess("ביאליק 15 דירה 3.pdf")).toBe("b3");
    expect(guess("ביאליק 15/4.pdf")).toBe("b4");
    expect(guess("ביאליק 15.pdf")).toBeNull();
  });
  it("a different flat, house number or street is not a match", () => {
    expect(guess("הרצל 40 דירה 2")).toBeNull();
    expect(guess("הרצל 400")).toBeNull();
    expect(guess("סריקה 0012.pdf")).toBeNull();
    expect(guess("הרצל")).toBeNull();
  });
});

it("mentionsAddress ignores רחוב and punctuation", () => {
  expect(mentionsAddress("רחוב הרצל, 40", "הרצל 40")).toBe(true);
  expect(mentionsAddress("אלנבי 40", "הרצל 40")).toBe(false);
});

describe("sameTenants", () => {
  it("one shared person is enough, also with a longer name; different people are not", () => {
    expect(sameTenants(["נועה לוי כץ", "עמית"], ["נועה כץ"])).toBe(true);
    expect(sameTenants(["נועה כץ"], ["דנה כץ"])).toBe(false);
    expect(sameTenants([], ["דנה כץ"])).toBe(false);
  });
});
