import { describe, expect, it } from "vitest";
import { bedekFields, type BedekRead } from "./bedek-period";

const read = (over: Partial<BedekRead>) => bedekFields({ start: "", end: "", months: 0, contractorName: "", contractorPhone: "", ...over });

describe("bedekFields", () => {
  it("nothing in the contract gives nothing", () => expect(bedekFields(null)).toBeNull());

  it("a written last day wins over the length", () => {
    const f = read({ start: "2026-06-01", end: "2027-12-31", months: 12 });
    expect(f).toMatchObject({ bedekStart: "2026-06-01", bedekEnd: "2027-12-31" });
    expect(f).not.toHaveProperty("bedekMonths");
  });

  it.each([
    ["2026-06-01", 12, "2027-05-31"],
    ["2026-08-31", 6, "2027-02-28"],
    ["2026-11-15", 24, "2028-11-14"],
  ])("from %s for %i months ends on %s", (start, months, end) => {
    expect(read({ start, months })).toMatchObject({ bedekEnd: end, bedekMonths: months });
  });

  it("no first day, or a date that makes no sense, leaves the last day empty", () => {
    expect(read({ months: 12, contractorName: " אלון " })).toMatchObject({ bedekStart: null, bedekEnd: null, bedekContractorName: "אלון" });
    expect(read({ start: "יוני 2026", months: 12 })).toMatchObject({ bedekStart: null, bedekEnd: null });
  });
});
