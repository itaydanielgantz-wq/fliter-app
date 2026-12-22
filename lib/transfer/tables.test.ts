import { describe, expect, it } from "vitest";
import { translateUsers } from "./tables";

const source = [
  { user_id: "a1", role: "tal" },
  { user_id: "a2", role: "li" },
];
const target = [
  { user_id: "b2", role: "li" },
  { user_id: "b1", role: "tal" },
];

describe("translateUsers", () => {
  it("gives each row the target's user with the same role, and keeps an empty one empty", () => {
    const rows = [{ id: 1, created_by: "a1" }, { id: 2, created_by: "a2" }, { id: 3, created_by: null }];
    expect(translateUsers("reminders", rows, source, target)).toEqual([
      { id: 1, created_by: "b1" },
      { id: 2, created_by: "b2" },
      { id: 3, created_by: null },
    ]);
  });
  it("leaves tables without a user column alone", () => {
    const rows = [{ id: 1, name: "x" }];
    expect(translateUsers("owners", rows, source, target)).toBe(rows);
  });
  it("stops when the user is unknown or the target has none or two of that role", () => {
    expect(() => translateUsers("reminders", [{ created_by: "zz" }], source, target)).toThrow();
    expect(() => translateUsers("reminders", [{ created_by: "a1" }], source, [])).toThrow();
    expect(() => translateUsers("reminders", [{ created_by: "a1" }], source, [...target, { user_id: "b3", role: "tal" }])).toThrow();
  });
});
