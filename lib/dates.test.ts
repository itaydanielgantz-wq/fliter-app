import { describe, expect, it } from "vitest";
import { dayText, instantDayText, instantText, slashDates, readDay, readTime, typeDay, typeTime } from "./dates";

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

describe("instantText", () => {
  it("is the day and the hour in Israel", () => {
    expect(instantText("2027-01-05T07:04:00Z")).toBe("05/01/2027 09:04");
    expect(instantText("2026-12-31T22:30:00Z")).toBe("01/01/2027 00:30");
  });
});

describe("slashDates", () => {
  it("writes the days inside a free text dd/mm/yyyy, and touches nothing else", () => {
    expect(slashDates("שנה נוספת עד 31.7.2028, הודעה עד 2028-05-01")).toBe("שנה נוספת עד 31/07/2028, הודעה עד 01/05/2028");
    for (const t of ["3.5 חדרים", "גרסה 1.2.3", "99.99.2027", "054-123-4567", "12 חודשים"]) expect(slashDates(t)).toBe(t);
  });
});

describe("readTime", () => {
  it("reads a 24 hour clock", () => {
    for (const [typed, time] of [["14:30", "14:30"], ["9:05", "09:05"], ["0905", "09:05"], ["905", "09:05"], [" 9 ", "09:00"], ["00:00", "00:00"], ["", ""]])
      expect(readTime(typed)).toBe(time);
  });
  it("is null for what is not an hour", () => {
    for (const t of ["24:00", "12:60", "9:5", "2 PM", "בערב"]) expect(readTime(t)).toBeNull();
  });
});

describe("typeTime", () => {
  it("adds the colon after two digits, and never fights deleting", () => {
    expect(typeTime("1", "14")).toBe("14:");
    expect(typeTime("14:", "14")).toBe("14");
    expect(typeTime("14:", "14::")).toBe("14:");
    expect(typeTime("", "9")).toBe("9");
  });
});
