import { describe, expect, it } from "vitest";
import { backupName, tokenMatches } from "./contracts";

const FILE = "contracts/11111111-1111-4111-8111-111111111111.pdf";

describe("backupName", () => {
  it("says which apartment and what it is, and keeps the stored file's own name for a restore", () => {
    expect(backupName(FILE, "contract", { address: "ביאליק 103", unit: "4", city: "רמת גן" })).toBe(
      "ביאליק 103 דירה 4, רמת גן - חוזה - 11111111-1111-4111-8111-111111111111.pdf",
    );
  });
  it("works without a unit or a city, and names an addendum", () => {
    expect(backupName(FILE, "addendum", { address: "הדר 37", unit: null, city: "" })).toBe(
      "הדר 37 - נספח - 11111111-1111-4111-8111-111111111111.pdf",
    );
  });
  it("leaves out characters that a file name can't hold", () => {
    expect(backupName(FILE, "contract", { address: 'רח\' א/ב: "ג"', unit: null, city: null })).toBe(
      "רח' א ב ג - חוזה - 11111111-1111-4111-8111-111111111111.pdf",
    );
  });
});

describe("tokenMatches", () => {
  const token = "t".repeat(40);
  it("accepts only the exact token, as a bearer", () => {
    expect(tokenMatches(`Bearer ${token}`, token)).toBe(true);
    expect(tokenMatches(`Bearer ${token}x`, token)).toBe(false);
    expect(tokenMatches(token, token)).toBe(false);
    expect(tokenMatches(null, token)).toBe(false);
  });
  it("is closed when the server has no token, or a short one", () => {
    expect(tokenMatches("Bearer ", undefined)).toBe(false);
    expect(tokenMatches("Bearer ", "")).toBe(false);
    expect(tokenMatches("Bearer short", "short")).toBe(false);
  });
});
