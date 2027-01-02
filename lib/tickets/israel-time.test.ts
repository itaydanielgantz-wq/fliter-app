import { describe, expect, it } from "vitest";
import { formatArrival, israelLocalToIso, isoToIsraelLocal } from "./israel-time";

describe("israel time", () => {
  it("converts winter (UTC+2) and summer (UTC+3) wall-clock times", () => {
    expect(israelLocalToIso("2030-01-15T10:30")).toBe("2030-01-15T08:30:00.000Z");
    expect(israelLocalToIso("2030-07-15T10:30")).toBe("2030-07-15T07:30:00.000Z");
  });
  it("rejects other shapes", () => {
    expect(israelLocalToIso("")).toBeNull();
    expect(israelLocalToIso("15/01/2030 10:30")).toBeNull();
    // A typed hour that does not exist is refused, never moved to the next day.
    expect(israelLocalToIso("2030-01-15T25:00")).toBeNull();
    expect(israelLocalToIso("2030-01-15T10:75")).toBeNull();
  });
  it("round-trips for the input value", () => {
    expect(isoToIsraelLocal("2030-01-15T08:30:00.000Z")).toBe("2030-01-15T10:30");
    expect(isoToIsraelLocal("2030-07-15T07:30:00.000Z")).toBe("2030-07-15T10:30");
  });
  it("formats the arrival with the weekday", () => {
    expect(formatArrival("2030-01-15T08:30:00.000Z")).toBe("יום שלישי, 15/01/2030, בשעה 10:30");
  });
});
