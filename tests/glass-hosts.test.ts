import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// One look everywhere (DESIGN.md "Glass"): every card and every action button on Li's and Tal's screens has <Glass> as
// its first child. The tenant link and the Muse page stay light, without it; .btn-danger keeps its red outline.
const LIGHT = [/^app\/t\//, /^app\/muse\//, /^app\/f\//, /^app\/global-error\.tsx$/];
const files = ["app", "components"]
  .flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => join(dir, f)))
  .filter((f) => f.endsWith(".tsx") && !f.includes("liquid-glass") && !LIGHT.some((l) => l.test(f)));

function missing(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node)) {
      const attr = node.openingElement.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === "className") as
        | ts.JsxAttribute
        | undefined;
      const words: string[] = attr?.initializer?.getText().match(/[\w-]+/g) ?? [];
      const host = words.includes("card") || words.includes("btn-primary") || words.includes("btn-secondary") || words.includes("btn-whatsapp");
      if (host) {
        const first = node.children.find((c) => !(ts.isJsxText(c) && c.containsOnlyTriviaWhiteSpaces));
        const glass = first && ts.isJsxSelfClosingElement(first) && first.tagName.getText() === "Glass";
        if (!glass) out.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

describe("glass", () => {
  it("is on every card and every action button of the staff screens", () => {
    expect(files.length).toBeGreaterThan(40);
    expect(files.flatMap(missing)).toEqual([]);
  });
});
