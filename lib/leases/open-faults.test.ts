import { describe, expect, it } from "vitest";
import { openFaultsNote } from "./open-faults";

describe("openFaultsNote", () => {
  it("is null with no open faults", () => {
    expect(openFaultsNote([])).toBeNull();
  });

  it("counts them, in the singular too", () => {
    expect(openFaultsNote([{ arrival: null }])).toBe("נשארה תקלה פתוחה אחת בדירה.");
    expect(openFaultsNote([{ arrival: null }, { arrival: null }])).toBe("נשארו 2 תקלות פתוחות בדירה.");
  });

  it("adds a visit that was set", () => {
    expect(openFaultsNote([{ arrival: null }, { arrival: "יום חמישי, 24.12.2026, בשעה 14:00" }])).toBe(
      "נשארו 2 תקלות פתוחות בדירה, ונקבע ביקור של איש מקצוע.",
    );
  });
});
