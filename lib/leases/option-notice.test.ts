import { describe, expect, it } from "vitest";
import { noticePeriodText, optionNoticeDate } from "./option-notice";

describe("optionNoticeDate", () => {
  it.each([
    ["2028-01-31", { amount: 60, unit: "days" }, "2027-12-02"],
    ["2027-12-31", { amount: 90, unit: "days" }, "2027-10-02"],
    ["2028-03-01", { amount: 1, unit: "days" }, "2028-02-29"], // leap year
    ["2028-01-31", { amount: 2, unit: "weeks" }, "2028-01-17"],
    ["2028-01-31", { amount: 2, unit: "months" }, "2027-11-30"], // November has no 31st
    ["2027-05-15", { amount: 3, unit: "months" }, "2027-02-15"],
    ["2027-03-31", { amount: 1, unit: "months" }, "2027-02-28"],
  ] as const)("ends %s, %o before → %s", (end, before, expected) => {
    expect(optionNoticeDate(end, before)).toBe(expected);
  });

  it("gives null when there is nothing sure to count from", () => {
    const sixty = { amount: 60, unit: "days" } as const;
    expect(optionNoticeDate(null, sixty)).toBeNull();
    expect(optionNoticeDate("31.1.2028", sixty)).toBeNull();
    expect(optionNoticeDate("2028-01-31", null)).toBeNull();
    for (const amount of [0, -5, 1.5, 5000]) expect(optionNoticeDate("2028-01-31", { amount, unit: "days" })).toBeNull();
    expect(optionNoticeDate("2028-01-31", { amount: 60, unit: "months" })).toBeNull();
  });
});

it("says the period in Hebrew", () => {
  expect(noticePeriodText({ amount: 60, unit: "days" })).toBe("60 יום לפני סוף השכירות");
  expect(noticePeriodText({ amount: 7, unit: "days" })).toBe("7 ימים לפני סוף השכירות");
  expect(noticePeriodText({ amount: 1, unit: "months" })).toBe("חודש לפני סוף השכירות");
  expect(noticePeriodText({ amount: 3, unit: "months" })).toBe("3 חודשים לפני סוף השכירות");
});
