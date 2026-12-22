import { describe, expect, it } from "vitest";
import { groupEntries, readEntry, type DiaryEntry } from "./entries";

const TODAY = "2026-12-22";
const good = { text: " להתקשר לרונית ", kind: "task", date: "", time: "", assignee: "" };

describe("readEntry", () => {
  it("takes a task with only a text", () => {
    expect(readEntry(good, TODAY)).toEqual({
      ok: true,
      entry: { text: "להתקשר לרונית", kind: "task", due_date: null, due_time: null, assignee: null },
    });
  });
  it("takes a meeting with a day, an hour and who it is for", () => {
    expect(readEntry({ ...good, kind: "meeting", date: TODAY, time: "09:30", assignee: "tal" }, TODAY)).toMatchObject({
      entry: { kind: "meeting", due_date: TODAY, due_time: "09:30", assignee: "tal" },
    });
  });
  it.each([
    [{ text: "  " }, "כתבו מה לרשום."],
    [{ text: "א".repeat(301) }, "הטקסט ארוך מדי."],
    [{ kind: "meeting" }, "לפגישה ולכנס צריך תאריך."],
    [{ kind: "conference" }, "לפגישה ולכנס צריך תאריך."],
    [{ time: "09:30" }, "כדי לרשום שעה צריך גם תאריך."],
    [{ date: "2026-12-21" }, "התאריך כבר עבר."],
    [{ date: "2026-02-31" }, "התאריך לא תקין."],
    [{ date: TODAY, time: "25:00" }, "השעה לא תקינה."],
    [{ assignee: "dana" }, "בחרו למי זה שייך."],
  ])("refuses %o", (change, message) => {
    expect(readEntry({ ...good, ...change }, TODAY)).toEqual({ ok: false, message });
  });
  it("refuses something that is not the form", () => {
    expect(readEntry(null, TODAY)).toMatchObject({ ok: false });
  });
});

it("groups entries by when they matter; a meeting that has passed is over", () => {
  const e = (id: string, kind: DiaryEntry["kind"], due_date: string | null, due_time: string | null = null) => ({ id, kind, due_date, due_time });
  const groups = groupEntries(
    [
      e("no date", "task", null),
      e("next week", "conference", "2026-12-29"),
      e("today", "task", TODAY),
      e("today 14", "meeting", TODAY, "14:00:00"),
      e("today 9", "meeting", TODAY, "09:00:00"),
      e("late", "task", "2026-12-20"),
      e("past meeting", "meeting", "2026-12-20"),
      e("tomorrow", "task", "2026-12-23"),
    ],
    TODAY,
  );
  const ids = (list: { id: string }[]) => list.map((x) => x.id);
  expect(ids(groups.overdue)).toEqual(["late"]);
  expect(ids(groups.today)).toEqual(["today 9", "today 14", "today"]);
  expect(ids(groups.later)).toEqual(["tomorrow", "next week", "no date"]);
});
