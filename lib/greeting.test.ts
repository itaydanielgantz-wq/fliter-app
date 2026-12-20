import { describe, expect, it } from "vitest";
import { greetingFor } from "./greeting";

// Israel is UTC+2 in December (winter time) and UTC+3 in July (summer time).
describe("greetingFor (by the hour in Israel)", () => {
  it("says בוקר טוב from 05:00 to 11:59", () => {
    expect(greetingFor(new Date("2026-12-20T03:00:00Z"))).toBe("בוקר טוב"); // 05:00
    expect(greetingFor(new Date("2026-12-20T09:59:00Z"))).toBe("בוקר טוב"); // 11:59
  });
  it("says צהריים טובים from 12:00 to 16:59", () => {
    expect(greetingFor(new Date("2026-12-20T10:00:00Z"))).toBe("צהריים טובים"); // 12:00
    expect(greetingFor(new Date("2026-12-20T14:59:00Z"))).toBe("צהריים טובים"); // 16:59
  });
  it("says ערב טוב from 17:00, through the night, until 04:59", () => {
    expect(greetingFor(new Date("2026-12-20T15:00:00Z"))).toBe("ערב טוב"); // 17:00
    expect(greetingFor(new Date("2026-12-20T21:30:00Z"))).toBe("ערב טוב"); // 23:30
    expect(greetingFor(new Date("2026-12-20T02:59:00Z"))).toBe("ערב טוב"); // 04:59
  });
  it("uses Israel time, not the server's (summer time UTC+3)", () => {
    expect(greetingFor(new Date("2026-07-01T06:30:00Z"))).toBe("בוקר טוב"); // 09:30 local (06:30 UTC)
    expect(greetingFor(new Date("2026-07-01T09:00:00Z"))).toBe("צהריים טובים"); // 12:00 local
    expect(greetingFor(new Date("2026-07-01T08:59:00Z"))).toBe("בוקר טוב"); // 11:59 local
  });
});
