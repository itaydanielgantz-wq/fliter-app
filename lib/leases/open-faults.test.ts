import { describe, expect, it } from "vitest";
import { openFaultsNote } from "./open-faults";

describe("openFaultsNote", () => {
  it("is null with no open faults", () => {
    expect(openFaultsNote([])).toBeNull();
  });

  it("counts them, in the singular too", () => {
    expect(openFaultsNote([{ upcoming: false }])).toBe("נשארה תקלה פתוחה אחת בדירה.");
    expect(openFaultsNote([{ upcoming: false }, { upcoming: false }])).toBe("נשארו 2 תקלות פתוחות בדירה.");
  });

  it("adds a visit that is still ahead, not one that has passed", () => {
    expect(openFaultsNote([{ upcoming: false }, { upcoming: true }])).toBe(
      "נשארו 2 תקלות פתוחות בדירה, ונקבע ביקור של איש מקצוע.",
    );
  });
});
