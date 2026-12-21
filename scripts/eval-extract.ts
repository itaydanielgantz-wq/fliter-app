// Runs extractContract over every PDF / Word file / JPEG / PNG in a folder and prints the fields as JSON.
// Usage: npm run eval:extract -- <folder>
//
// This calls the REAL Claude API (ANTHROPIC_API_KEY) unless AI_MOCK=1 is set.
// Run it on real contracts only with Itay's yes (see CLAUDE.md), and compare the output with Li's reading.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { extractContract, type ContractFile } from "../lib/ai/contract-extract";
import { DOC_TYPE, DOCX_TYPE } from "../lib/contracts/drafts";

const TYPES: Record<string, ContractFile["mediaType"]> = {
  ".pdf": "application/pdf",
  ".docx": DOCX_TYPE,
  ".doc": DOC_TYPE,
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
};

async function main() {
  const folder = process.argv[2];
  if (!folder) {
    console.error("Usage: npm run eval:extract -- <folder with contracts>");
    process.exit(1);
  }
  if (process.env.AI_MOCK !== "1" && !process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY is not set (or set AI_MOCK=1 to try the mock).");
    process.exit(1);
  }
  const files = readdirSync(folder)
    .filter((name) => TYPES[path.extname(name).toLowerCase()])
    .sort();
  if (files.length === 0) {
    console.error(`No PDF, JPEG or PNG files in ${folder}`);
    process.exit(1);
  }
  const results: Record<string, unknown> = {};
  for (const name of files) {
    const bytes = new Uint8Array(readFileSync(path.join(folder, name)));
    results[name] = await extractContract({ bytes, mediaType: TYPES[path.extname(name).toLowerCase()] });
  }
  console.log(JSON.stringify(results, null, 2));
}

main();
