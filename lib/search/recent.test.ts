import { describe, expect, it } from "vitest";
import { addRecent, packRecent, parseRecent, recentKey } from "./recent";

describe("addRecent", () => {
  it("puts the newest first and keeps five", () => {
    expect(addRecent(["א", "ב", "ג", "ד", "ה"], "ו")).toEqual(["ו", "א", "ב", "ג", "ד"]);
  });
  it("moves a repeated search to the top instead of listing it twice", () => {
    expect(addRecent(["א", "ב", "ג"], "  ג ")).toEqual(["ג", "א", "ב"]);
  });
  it("ignores an empty search", () => {
    expect(addRecent(["א"], "   ")).toEqual(["א"]);
  });
});

const today = "2027-01-02";

describe("parseRecent", () => {
  it("reads what was saved today", () => {
    expect(parseRecent(packRecent(["א", "ב"], today), today)).toEqual(["א", "ב"]);
  });
  it("starts over the next day", () => {
    expect(parseRecent(packRecent(["א", "ב"], today), "2027-01-03")).toEqual([]);
  });
  it("gives an empty list for nothing, broken text or another shape", () => {
    for (const raw of [null, "", "{", "{}", "null", '["א"]', `{"day":"${today}","list":"א"}`]) expect(parseRecent(raw, today)).toEqual([]);
  });
  it("drops what is not text and anything past five", () => {
    const raw = JSON.stringify({ day: today, list: ["1", 2, null, "", "3", "4", "5", "6", "7"] });
    expect(parseRecent(raw, today)).toEqual(["1", "3", "4", "5", "6"]);
  });
});

it("each user has a list of their own", () => {
  expect(recentKey("a")).not.toBe(recentKey("b"));
});
