import { describe, expect, it } from "vitest";
import { isRenewalChoice, isRenewalStatus, renewalAttention } from "./renewal";

describe("renewalAttention", () => {
  it("more than 90 days or already ended → nothing", () => {
    expect(renewalAttention(91, null)).toBeNull();
    expect(renewalAttention(-1, null)).toBeNull();
  });
  it("90-61 days: only while nobody asked the tenant", () => {
    expect(renewalAttention(90, null)).toBe("90 יום לסיום, עוד לא פנו לשוכר");
    expect(renewalAttention(61, "asked")).toBeNull();
    expect(renewalAttention(75, "renewing")).toBeNull();
  });
  it("60 days and less: until signed or not renewing", () => {
    expect(renewalAttention(60, null)).toBe("60 יום לסיום, אין תשובה מהשוכר");
    expect(renewalAttention(30, "asked")).toBe("60 יום לסיום, אין תשובה מהשוכר");
    expect(renewalAttention(10, "renewing")).toBe("60 יום לסיום, החידוש עוד לא נחתם");
    expect(renewalAttention(10, "signed")).toBeNull();
    expect(renewalAttention(10, "not_renewing")).toBeNull();
  });
});

describe("status guards", () => {
  it("accept only known values; 'asked' is not a hand-picked choice", () => {
    expect(isRenewalStatus("asked")).toBe(true);
    expect(isRenewalStatus("x")).toBe(false);
    expect(isRenewalChoice("signed")).toBe(true);
    expect(isRenewalChoice("asked")).toBe(false);
  });
});
