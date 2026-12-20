import { describe, expect, it } from "vitest";
import { toWaNumber, waLink } from "./link";

describe("toWaNumber", () => {
  it.each([
    ["050-1234567", "972501234567"],
    ["0501234567", "972501234567"],
    ["+972 50 123 4567", "972501234567"],
    ["972501234567", "972501234567"],
    ["00972-50-123-4567", "972501234567"],
    ["+972 (0)50 123 4567", "972501234567"],
    ["050.123.4567", "972501234567"],
    ["03-1234567", "97231234567"],
    ["077-1234567", "972771234567"],
  ])("%s → %s", (input, expected) => {
    expect(toWaNumber(input)).toBe(expected);
  });

  it.each([[""], ["   "], ["12"], ["050-123456"], ["050-12345678"], ["1234567890"], ["01-1234567"], ["abc"], ["050-123456a"]])(
    "%j → null",
    (input) => {
      expect(toWaNumber(input)).toBeNull();
    },
  );

  it("treats null/undefined as missing", () => {
    expect(toWaNumber(null as unknown as string)).toBeNull();
    expect(toWaNumber(undefined as unknown as string)).toBeNull();
  });
});

describe("waLink", () => {
  it("builds a wa.me link with digits only and encodes Hebrew and newlines", () => {
    const text = "שלום דנה\nמחר ב-10:00";
    const link = waLink("050-1234567", text);
    expect(link).toBe(`https://wa.me/972501234567?text=${encodeURIComponent(text)}`);
    expect(link).toContain("%0A");
    expect(link).not.toMatch(/[\u0590-\u05FF\n ]/);
    expect(decodeURIComponent(new URL(link!).searchParams.get("text")!)).toBe(text);
  });

  it("returns null for an empty or invalid phone", () => {
    expect(waLink("", "שלום")).toBeNull();
    expect(waLink("12", "שלום")).toBeNull();
  });
});
