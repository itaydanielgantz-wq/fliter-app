import { describe, expect, it } from "vitest";
import { ilikePattern, normalizeQuery } from "./query";

describe("normalizeQuery", () => {
  it("trims, collapses spaces and caps the length", () => {
    expect(normalizeQuery("  ביאליק   15 ")).toBe("ביאליק 15");
    expect(normalizeQuery(undefined)).toBe("");
    expect(normalizeQuery(["דנה", "x"])).toBe("דנה");
    expect(normalizeQuery("א".repeat(200))).toHaveLength(80);
  });
});

describe("ilikePattern", () => {
  it("wraps the text for a contains match", () => {
    expect(ilikePattern("ביאליק")).toBe("%ביאליק%");
  });
  it("escapes LIKE wildcards and the escape character, so they match literally", () => {
    expect(ilikePattern("50%")).toBe("%50\\%%");
    expect(ilikePattern("a_b")).toBe("%a\\_b%");
    expect(ilikePattern("a\\b")).toBe("%a\\\\b%");
  });
  it("drops * (PostgREST reads it as a wildcard)", () => {
    expect(ilikePattern("ב*")).toBe("%ב%");
  });
});
