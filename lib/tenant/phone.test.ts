import { describe, expect, it } from "vitest";
import { matchTenantPhone, phoneKey } from "./phone";

describe("phoneKey", () => {
  it.each(["050-1234567", "0501234567", "+972 50 123 4567", "972501234567", "00972-50-1234567", "501234567"])(
    "reads %s as the same phone",
    (input) => expect(phoneKey(input)).toBe("972501234567"),
  );
  it("keeps a number from abroad", () => {
    expect(phoneKey("+1 (212) 555-0100")).toBe("12125550100");
    expect(phoneKey("0012125550100")).toBe("12125550100");
  });
  it.each(["", "  ", "050-12345", "abc", "+97250123", null, undefined])("%s is not a phone", (input) =>
    expect(phoneKey(input)).toBeNull(),
  );
});

describe("matchTenantPhone", () => {
  it("matches any of the lease's tenants", () => {
    expect(matchTenantPhone("+972521112222", ["050-1234567", "052-1112222"])).toBe("972521112222");
  });
  it("never matches a missing or broken number, even with a broken one", () => {
    expect(matchTenantPhone("", [null, ""])).toBeNull();
    expect(matchTenantPhone("123", ["123"])).toBeNull();
    expect(matchTenantPhone("0501234568", ["050-1234567"])).toBeNull();
    expect(matchTenantPhone("0501234567", [])).toBeNull();
  });
});
