import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Every day on every screen is dd/mm/yyyy (Itay, 2.1.2027; DESIGN.md "Dates"). A native date field and "dateStyle" follow
// the browser or the locale ("01/02/2027", "2.1.2027"), so they stay out: DateInput and lib/dates.ts are the only way.
const files = ["app", "components", "lib"]
  .flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => join(dir, f)))
  .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.") && !f.includes("liquid-glass"));
const using = (pattern: RegExp, allowed: string[] = []) => files.filter((f) => !allowed.includes(f) && pattern.test(readFileSync(f, "utf8")));

describe("dates on screen", () => {
  it("no screen has a native date field", () => {
    expect(files.length).toBeGreaterThan(100);
    expect(using(/type(=|: )"(date|datetime-local|month|week)"/, ["components/DateInput.tsx"])).toEqual([]);
  });
  it("no screen has a native hour field: an English browser shows AM and PM in it", () => {
    expect(using(/type(=|: )"time"/)).toEqual([]);
  });
  it("no date is written in a locale's own short style, or with dots", () => {
    expect(using(/dateStyle|toLocaleDateString|\}\.\$\{[^}]+\}\.\$\{/)).toEqual([]);
  });
});
