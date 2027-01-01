import { describe, expect, it } from "vitest";
import { codeMatches, hashCode } from "./code-hash";
import { newCodeProblem } from "./code";

const PHONE = "972501234567";

describe("newCodeProblem", () => {
  it("takes six digits typed twice", () => expect(newCodeProblem("482915", "482915", PHONE)).toBeNull());
  it.each(["", "48291", "4829155", "48291a", "４８２９１５"])("%s is not six digits", (code) =>
    expect(newCodeProblem(code, code, PHONE)).toBe("shape"),
  );
  it.each(["111111", "123456", "654321", "234567", "501234"])("%s is too easy to guess", (code) =>
    expect(newCodeProblem(code, code, PHONE)).toBe("weak"),
  );
  it("refuses two different codes", () => expect(newCodeProblem("482915", "482916", PHONE)).toBe("differs"));
});

describe("code hash", () => {
  it("matches only the same code, and two hashes of one code differ", async () => {
    const hash = await hashCode("482915");
    expect(hash).not.toContain("482915");
    expect(await hashCode("482915")).not.toBe(hash);
    expect(await codeMatches("482915", hash)).toBe(true);
    expect(await codeMatches("482916", hash)).toBe(false);
  });
  it.each(["", "abc", "00:"])("a broken stored value (%s) never matches", async (stored) =>
    expect(await codeMatches("482915", stored)).toBe(false),
  );
});
