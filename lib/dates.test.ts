import { describe, expect, it } from "vitest";
import { dayText, instantDayText, readDay, typeDay } from "./dates";

describe("dayText / instantDayText", () => {
  it("are always dd/mm/yyyy, with the zeros", () => {
    expect(dayText("2027-01-05")).toBe("05/01/2027");
    expect(dayText(null)).toBe("");
    expect(dayText("")).toBe("");
  });
  it("a moment is the day it was in Israel", () => {
    expect(instantDayText("2026-12-31T22:30:00Z")).toBe("01/01/2027");
  });
});

describe("readDay", () => {
  it("reads the day first, then the month", () => {
    expect(readDay("05/01/2027")).toBe("2027-01-05");
    expect(readDay(" 5.1.27 ")).toBe("2027-01-05");
    expect(readDay("5-1-2027")).toBe("2027-01-05");
    expect(readDay("05012027")).toBe("2027-01-05");
    expect(readDay("2027-01-05")).toBe("2027-01-05");
    expect(readDay("")).toBe("");
  });
  it("is null for what is not a day", () => {
    for (const t of ["01/13/2027", "30/02/2027", "מחר", "5/1", "1/1/202"]) expect(readDay(t)).toBeNull();
  });
});

describe("typeDay", () => {
  it("adds the slashes while typing digits, and never fights deleting", () => {
    expect(typeDay("0", "05")).toBe("05/");
    expect(typeDay("05/0", "05/01")).toBe("05/01/");
    expect(typeDay("05/", "05//")).toBe("05/");
    expect(typeDay("05/", "05")).toBe("05");
    expect(typeDay("5", "5/")).toBe("5/");
  });
});
