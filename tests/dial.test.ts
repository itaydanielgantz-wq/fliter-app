import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Dial } from "@/components/Dial";

const render = (rented: number, ending: number, total: number) =>
  renderToStaticMarkup(createElement(Dial, { rented, ending, total, label: "תפוסה" }));
/** The class and the start and length (in percent of the ring) of each colored arc. */
const arcs = (html: string) =>
  [...html.matchAll(/class="dial-arc ([\w-]+)"[^>]*stroke-dasharray="([\d.]+) 100"[^>]*stroke-dashoffset="(-?[\d.]+)"/g)].map(
    ([, cls, length, offset]) => ({ cls, start: Math.abs(Number(offset)), length: Number(length) }),
  );

describe("Dial", () => {
  it("shows the leases about to end as their own arc, right after the rented ones", () => {
    const html = render(40, 10, 100);
    expect(html).toContain("50%");
    expect(arcs(html).sort((a, b) => a.start - b.start)).toEqual([
      { cls: "dial-arc-rented", start: 0, length: 40 },
      { cls: "dial-arc-ending", start: 40, length: 10 },
    ]);
  });

  it("draws no arc for a group with no apartments", () => {
    expect(arcs(render(40, 0, 100)).map((a) => a.cls)).toEqual(["dial-arc-rented"]);
    expect(arcs(render(0, 5, 100)).map((a) => a.cls)).toEqual(["dial-arc-ending"]);
    expect(arcs(render(0, 0, 100))).toEqual([]);
    expect(render(0, 0, 0)).toContain("0%");
  });
});
