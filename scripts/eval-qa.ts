// Contract Q&A eval: runs askContract on each item of a JSON file and prints the answer and citations
// next to the answer Li expects.
// Usage: npm run eval:qa -- <items.json>
//   items.json: [{ "file": "contracts/a.pdf", "question": "כמה שכר הדירה?", "expected": "5,200 ₪" }, ...]
//   "file" is a PDF path (or an array of PDF paths of the same lease), relative to the JSON file.
//
// This calls the REAL Claude API (ANTHROPIC_API_KEY) unless AI_MOCK=1 is set.
// Run it on real contracts only with Itay's yes (see CLAUDE.md).
import { readFileSync } from "node:fs";
import path from "node:path";
import { askContract, type ContractDoc } from "../lib/ai/contract-qa";

type Item = { file: string | string[]; question: string; expected: string };

async function main() {
  const listPath = process.argv[2];
  if (!listPath) {
    console.error("Usage: npm run eval:qa -- <items.json>");
    process.exit(1);
  }
  if (process.env.AI_MOCK !== "1" && !process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY is not set (or set AI_MOCK=1 to try the mock).");
    process.exit(1);
  }
  const items = JSON.parse(readFileSync(listPath, "utf8")) as Item[];
  if (!Array.isArray(items) || items.length === 0) {
    console.error(`No items in ${listPath}`);
    process.exit(1);
  }
  const base = path.dirname(path.resolve(listPath));
  for (const [i, item] of items.entries()) {
    const files = Array.isArray(item.file) ? item.file : [item.file];
    const docs: ContractDoc[] = files.map((f, j) => ({
      bytes: new Uint8Array(readFileSync(path.resolve(base, f))),
      docId: f,
      title: `מסמך ${j + 1}`,
    }));
    const result = await askContract(docs, item.question);
    console.log(`\n#${i + 1} ${files.join(", ")}`);
    console.log(`  question: ${item.question}`);
    console.log(`  expected: ${item.expected}`);
    if (result === null) console.log("  answer:   (failed: null)");
    else if ("notFound" in result) console.log("  answer:   לא מצאתי את זה בחוזה (notFound)");
    else {
      console.log(`  answer:   ${result.answer}`);
      for (const c of result.citations) console.log(`  cite:     ${c.docId} p.${c.page}: ${c.quote}`);
    }
  }
}

main();
