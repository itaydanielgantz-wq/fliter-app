import { describe, expect, it } from "vitest";
import { addDays, daysBetween, inBedek, leaseReminders, reminderLabel } from "./reminders";

const TODAY = "2026-12-20";
const lease = (over: Partial<{ end_date: string | null; option_notice_date: string | null; status: string }> = {}) => ({
  end_date: null as string | null,
  option_notice_date: null as string | null,
  status: "active",
  ...over,
});

describe("date helpers", () => {
  it("counts calendar days, across month, year and DST boundaries", () => {
    expect(daysBetween("2026-12-20", "2027-04-19")).toBe(120);
    expect(daysBetween("2026-03-26", "2026-03-28")).toBe(2); // Israel DST starts in between
    expect(daysBetween("2026-12-20", "2026-12-17")).toBe(-3);
    expect(addDays("2026-12-20", 121)).toBe("2027-04-20");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("leaseReminders: end90 / end60", () => {
  it("90 days to the end date → one end90 reminder", () => {
    const end = addDays(TODAY, 90);
    expect(leaseReminders(lease({ end_date: end }), TODAY)).toEqual([{ kind: "end90", dueDate: end, daysLeft: 90 }]);
  });

  it("91 days to the end date → nothing (the old 120-day reminder is gone)", () => {
    expect(leaseReminders(lease({ end_date: addDays(TODAY, 91) }), TODAY)).toEqual([]);
    expect(leaseReminders(lease({ end_date: addDays(TODAY, 120) }), TODAY)).toEqual([]);
  });

  it("61 days → end90; 60 days → end60", () => {
    expect(leaseReminders(lease({ end_date: addDays(TODAY, 61) }), TODAY)[0].kind).toBe("end90");
    expect(leaseReminders(lease({ end_date: addDays(TODAY, 60) }), TODAY)[0].kind).toBe("end60");
  });

  it("ends today (0 days) → end60 with 0 days left", () => {
    expect(leaseReminders(lease({ end_date: TODAY }), TODAY)).toEqual([{ kind: "end60", dueDate: TODAY, daysLeft: 0 }]);
  });

  it("end date already passed → no end reminder", () => {
    expect(leaseReminders(lease({ end_date: addDays(TODAY, -1) }), TODAY)).toEqual([]);
  });

  it("no end date → nothing", () => {
    expect(leaseReminders(lease(), TODAY)).toEqual([]);
  });

  it("an ended lease → nothing, even with dates in range", () => {
    expect(
      leaseReminders(lease({ status: "ended", end_date: addDays(TODAY, 10), option_notice_date: addDays(TODAY, 5) }), TODAY),
    ).toEqual([]);
  });

  it("a renewal that replaces the dates removes the reminder (shown exactly once before)", () => {
    const before = leaseReminders(lease({ end_date: addDays(TODAY, 75), option_notice_date: addDays(TODAY, 40) }), TODAY);
    expect(before).toHaveLength(1);
    expect(before[0].kind).toBe("end90");
    const renewed = leaseReminders(lease({ end_date: addDays(TODAY, 465), option_notice_date: addDays(TODAY, 405) }), TODAY);
    expect(renewed).toEqual([]);
  });
});

describe("leaseReminders: option", () => {
  it("30 days to the notice date → option; 31 → nothing", () => {
    const d30 = addDays(TODAY, 30);
    expect(leaseReminders(lease({ option_notice_date: d30 }), TODAY)).toEqual([
      { kind: "option", dueDate: d30, daysLeft: 30 },
    ]);
    expect(leaseReminders(lease({ option_notice_date: addDays(TODAY, 31) }), TODAY)).toEqual([]);
  });

  it("notice date today → option with 0 days left, not overdue", () => {
    expect(leaseReminders(lease({ option_notice_date: TODAY }), TODAY)).toEqual([
      { kind: "option", dueDate: TODAY, daysLeft: 0 },
    ]);
  });

  it("notice date passed 3 days ago → option, overdue, negative daysLeft", () => {
    const d = addDays(TODAY, -3);
    expect(leaseReminders(lease({ option_notice_date: d }), TODAY)).toEqual([
      { kind: "option", dueDate: d, daysLeft: -3, overdue: true },
    ]);
  });

  it("notice date passed 7 days ago → still shown; 8 days ago → nothing", () => {
    expect(leaseReminders(lease({ option_notice_date: addDays(TODAY, -7) }), TODAY)).toHaveLength(1);
    expect(leaseReminders(lease({ option_notice_date: addDays(TODAY, -8) }), TODAY)).toEqual([]);
  });

  it("both reminders at once: end reminder first, then option", () => {
    const r = leaseReminders(lease({ end_date: addDays(TODAY, 90), option_notice_date: addDays(TODAY, 20) }), TODAY);
    expect(r.map((x) => x.kind)).toEqual(["end90", "option"]);
  });
});

describe("reminderLabel", () => {
  it("Hebrew labels", () => {
    expect(reminderLabel({ kind: "end90", dueDate: TODAY, daysLeft: 75 })).toBe("החוזה מסתיים בעוד 75 ימים");
    expect(reminderLabel({ kind: "end60", dueDate: TODAY, daysLeft: 1 })).toBe("החוזה מסתיים מחר");
    expect(reminderLabel({ kind: "end60", dueDate: TODAY, daysLeft: 0 })).toBe("החוזה מסתיים היום");
    expect(reminderLabel({ kind: "option", dueDate: TODAY, daysLeft: 12 })).toBe("מועד הודעה על אופציה בעוד 12 ימים");
    expect(reminderLabel({ kind: "option", dueDate: TODAY, daysLeft: 0 })).toBe("מועד הודעה על אופציה היום");
    expect(reminderLabel({ kind: "option", dueDate: TODAY, daysLeft: -3, overdue: true })).toBe(
      "מועד הודעה על אופציה עבר (לפני 3 ימים)",
    );
  });
});

describe("inBedek", () => {
  const p = { bedek_start: "2026-01-10", bedek_end: "2026-12-20" };
  it("is inclusive of both boundary dates", () => {
    expect(inBedek(p, "2026-01-10")).toBe(true);
    expect(inBedek(p, "2026-12-20")).toBe(true);
    expect(inBedek(p, "2026-06-01")).toBe(true);
  });
  it("is false the day before the start and the day after the end", () => {
    expect(inBedek(p, "2026-01-09")).toBe(false);
    expect(inBedek(p, "2026-12-21")).toBe(false);
  });
  it("with only the last day known, it runs until that day", () => {
    expect(inBedek({ bedek_start: null, bedek_end: "2026-12-20" }, "2026-06-01")).toBe(true);
    expect(inBedek({ bedek_start: null, bedek_end: "2026-12-20" }, "2026-12-21")).toBe(false);
  });
  it("is false when the last day is missing", () => {
    expect(inBedek({ bedek_start: "2026-01-10", bedek_end: null }, "2026-06-01")).toBe(false);
  });
});
