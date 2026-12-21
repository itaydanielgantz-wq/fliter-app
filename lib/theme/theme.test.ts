import { describe, expect, it } from "vitest";
import { themeFrom } from "./theme";

describe("themeFrom", () => {
  it("is night only when the cookie says dark", () => {
    expect(themeFrom("dark")).toBe("dark");
    expect(themeFrom("light")).toBe("light");
    expect(themeFrom(undefined)).toBe("light");
    expect(themeFrom("purple")).toBe("light");
  });
});
