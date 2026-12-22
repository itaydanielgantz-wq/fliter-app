import { describe, expect, it } from "vitest";
import { checkNewPassword, usernameToEmail } from "./username";

describe("usernameToEmail", () => {
  it("maps a username to its fixed address, whatever the case and spaces around it", () => {
    expect(usernameToEmail("tal")).toBe("tal@users.fliter.internal");
    expect(usernameToEmail("  Li ")).toBe("li@users.fliter.internal");
  });
  it("accepts a Hebrew username, and different names give different addresses", () => {
    expect(usernameToEmail("טל")).toBe("u-d798d79c@users.fliter.internal");
    expect(usernameToEmail("לי")).not.toBe(usernameToEmail("טל"));
  });
  it("refuses an email, an empty name, signs, and a name that looks like an encoded one", () => {
    for (const bad of ["", "   ", "tal@fliter.co.il", "a b", "tal\nli", "u-d798d79c", "x".repeat(33), "ט".repeat(16)]) {
      expect(usernameToEmail(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("checkNewPassword", () => {
  it("needs the current password, 10 characters, a new value and the same value twice", () => {
    expect(checkNewPassword("", "longenough1", "longenough1").ok).toBe(false);
    expect(checkNewPassword("old-password", "short", "short").ok).toBe(false);
    expect(checkNewPassword("old-password", "old-password", "old-password").ok).toBe(false);
    expect(checkNewPassword("old-password", "new-password", "new-passwore").ok).toBe(false);
    expect(checkNewPassword("old-password", "new-password", "new-password")).toEqual({ ok: true });
  });
});
