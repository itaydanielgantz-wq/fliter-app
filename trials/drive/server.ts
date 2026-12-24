// Trial only (stage 2 of the "contracts only in Drive" plan). Not part of the app, never deployed.
//
//   npm run trial:drive            then open http://localhost:3210
//
// Needs GOOGLE_CLIENT_ID (see README.md). Use made-up contracts only.
// The browser puts the file in Drive; this server reads it once, in memory, with the token of that one request.
// Nothing is written to disk or to a database, and neither the token nor the text is ever logged.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { removeIdNumbers } from "../../lib/contracts/id-numbers";
import { DOC_TYPE, DOCX_TYPE, MAX_CONTRACT_BYTES } from "../../lib/contracts/drafts";
import { readWordText } from "../../lib/contracts/word";

const PORT = Number(process.env.TRIAL_PORT ?? 3210);
const ORIGIN = `http://localhost:${PORT}`;
const DRIVE = process.env.TRIAL_DRIVE_API ?? "https://www.googleapis.com"; // the test points this at a fake Google
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? "";
const PAGE = readFileSync(path.join(__dirname, "page.html"), "utf8");

class TrialError extends Error {}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 10_000) throw new TrialError("הבקשה גדולה מדי");
  }
  return JSON.parse(text);
}

async function readFromDrive(fileId: string, token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const url = `${DRIVE}/drive/v3/files/${fileId}`;
  const started = performance.now();
  const infoRes = await fetch(`${url}?fields=mimeType,size,sha256Checksum`, { headers });
  if (!infoRes.ok) throw new TrialError(`Google לא נתן לקרוא את הקובץ (${infoRes.status})`);
  const info = (await infoRes.json()) as { mimeType: string; size: string; sha256Checksum?: string };
  if (Number(info.size) > MAX_CONTRACT_BYTES) throw new TrialError("הקובץ גדול מ-20 מגה");

  const fileRes = await fetch(`${url}?alt=media`, { headers });
  if (!fileRes.ok) throw new TrialError(`Google לא נתן להוריד את הקובץ (${fileRes.status})`);
  const bytes = new Uint8Array(await fileRes.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const isWord = info.mimeType === DOCX_TYPE || info.mimeType === DOC_TYPE;
  const raw = isWord ? await readWordText(bytes) : null;
  const text = raw === null ? null : removeIdNumbers(raw);
  return {
    ms: Math.round(performance.now() - started),
    bytes: bytes.length,
    sha256,
    sameAsGoogle: info.sha256Checksum === sha256,
    isWord,
    text: text?.text ?? null,
    idsRemoved: text?.removed ?? 0,
  };
}

createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(PAGE.replace("__CLIENT_ID__", CLIENT_ID.replace(/[^\w.-]/g, "")));
    }
    if (req.method === "POST" && req.url === "/read") {
      if (req.headers.origin !== ORIGIN) return json(res, 403, { error: "הבקשה לא הגיעה מעמוד הניסיון" });
      const { fileId, token } = await readBody(req);
      if (typeof fileId !== "string" || !/^[\w-]{5,100}$/.test(fileId) || typeof token !== "string" || !token) {
        return json(res, 400, { error: "חסר קובץ או אישור" });
      }
      return json(res, 200, await readFromDrive(fileId, token));
    }
    res.writeHead(404).end();
  } catch (e) {
    if (!(e instanceof TrialError)) console.error("[trial] failed:", e instanceof Error ? e.constructor.name : "unknown");
    json(res, 502, { error: e instanceof TrialError ? e.message : "הקריאה נכשלה" });
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Trial page: ${ORIGIN}${CLIENT_ID ? "" : "  (GOOGLE_CLIENT_ID is missing, see trials/drive/README.md)"}`);
});
