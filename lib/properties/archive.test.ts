import { describe, expect, it } from "vitest";
import { keepUntil, overdueBefore } from "./archive";

// Bookkeeping rules count seven years from the END of the tax year, so both dates are on 1 January (Israel time).
describe("how long an archived apartment is kept", () => {
  it("is seven full years after the year it was archived in", () => {
    expect(keepUntil("2027-01-02T10:00:00Z")).toBe("2035-01-01");
    expect(keepUntil("2027-12-30T10:00:00Z")).toBe("2035-01-01");
  });
  it("uses the day in Israel", () => {
    expect(keepUntil("2026-12-31T22:30:00Z")).toBe("2035-01-01");
  });
  it("overdueBefore agrees with keepUntil, on the last day and the first", () => {
    const due = (archivedAt: string, today: string) => Date.parse(archivedAt) < Date.parse(overdueBefore(today));
    for (const at of ["2027-06-01T10:00:00Z", "2027-12-31T21:59:00Z"]) {
      expect(due(at, "2034-12-31")).toBe(false);
      expect(due(at, "2035-01-01")).toBe(true);
    }
    expect(due("2027-12-31T22:30:00Z", "2035-01-01")).toBe(false); // already 2028 in Israel
  });
});
