import { expect, it } from "vitest";
import { isPhotoPdf, photosToPdf } from "./photo-pdf";

const page = (fill: number, width: number, height: number) => ({ jpeg: new Uint8Array(50).fill(fill), width, height });

it("makes one PDF with a page per photo, in order, and every object where the table says", () => {
  const pdf = photosToPdf([page(1, 1500, 2000), page(2, 2000, 1500)]);
  const text = new TextDecoder("latin1").decode(pdf);
  expect(text.startsWith("%PDF-1.4")).toBe(true);
  expect(text).toContain("/Count 2");
  expect(text).toContain("/MediaBox [0 0 595 793]");
  expect(text).toContain("/MediaBox [0 0 595 446]");
  expect(text.indexOf("\x01".repeat(50))).toBeLessThan(text.indexOf("\x02".repeat(50)));
  const offsets = [...text.matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
  expect(offsets).toHaveLength(8);
  offsets.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj`)).toBe(true));
  expect(text.slice(Number(/startxref\n(\d+)/.exec(text)![1])).startsWith("xref")).toBe(true);
});

it("knows a PDF made from photos from any other", () => {
  expect(isPhotoPdf(photosToPdf([page(1, 10, 10)]))).toBe(true);
  expect(isPhotoPdf(new TextEncoder().encode("%PDF-1.4\n1 0 obj"))).toBe(false);
});
