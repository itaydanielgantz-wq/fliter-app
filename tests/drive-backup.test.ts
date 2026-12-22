// Runs the Apps Script file itself, with stand-ins for Google's services.
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { beforeEach, describe, expect, it } from "vitest";

const CODE = readFileSync(path.join(__dirname, "../scripts/drive-backup/Code.gs"), "utf8");
const TOKEN = "k".repeat(43);

type DriveFile = { name: string; size: number; trashed: boolean };
type Listed = { id: string; name: string; size: number; url: string };

let props: Record<string, string>;
let saved: DriveFile[];
let access: string;
let folderTrashed: boolean;
let foldersMade: number;
let triggers: string[];
let server: { status: number; body: { files: Listed[]; missing: string[] } };
let downloads: Record<string, { status: number; bytes: number[] }>;
let fetched: string[];
let clock: number;

const file = (n: number, size = 3): Listed => ({ id: `${n}.pdf`, name: `דירה ${n} - חוזה - ${n}.pdf`, size, url: `https://files.test/${n}` });

function script() {
  const iterator = <T,>(items: T[]) => {
    let i = 0;
    return { hasNext: () => i < items.length, next: () => items[i++] };
  };
  const folder = {
    getId: () => "folder-1",
    getUrl: () => "https://drive.test/folder-1",
    isTrashed: () => folderTrashed,
    getSharingAccess: () => access,
    getFiles: () => iterator(saved.map((f) => ({ getName: () => f.name, getSize: () => f.size, isTrashed: () => f.trashed }))),
    createFile: (blob: { name: string; bytes: number[] }) => saved.push({ name: blob.name, size: blob.bytes.length, trashed: false }),
  };
  const context = vm.createContext({
    console: { log: () => undefined },
    Date: { now: () => clock },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => void (props[k] = v) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    DriveApp: {
      Access: { PRIVATE: "PRIVATE" },
      createFolder: () => (foldersMade++, folder),
      getFolderById: () => folder,
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.map((t) => ({ getHandlerFunction: () => t })),
      deleteTrigger: (t: { getHandlerFunction: () => string }) => void triggers.splice(triggers.indexOf(t.getHandlerFunction()), 1),
      newTrigger: (name: string) => {
        const b = { timeBased: () => b, atHour: () => b, everyDays: () => b, inTimezone: () => b, create: () => void triggers.push(name) };
        return b;
      },
    },
    UrlFetchApp: {
      fetch: (url: string, options?: { headers?: Record<string, string> }) => {
        fetched.push(url);
        if (url.endsWith("/api/backup")) {
          const ok = options?.headers?.Authorization === `Bearer ${TOKEN}`;
          return { getResponseCode: () => (ok ? server.status : 401), getContentText: () => JSON.stringify(server.body) };
        }
        // The token is only for our own site, never for the file links.
        expect(options?.headers).toBeUndefined();
        const d = downloads[url] ?? { status: 200, bytes: [1, 2, 3] };
        return {
          getResponseCode: () => d.status,
          getBlob: () => {
            const blob = { name: "", bytes: d.bytes, getBytes: () => d.bytes, setName: (n: string) => ((blob.name = n), blob) };
            return blob;
          },
        };
      },
    },
  });
  vm.runInContext(CODE, context);
  return context as unknown as { install: () => void; backup: () => void };
}

beforeEach(() => {
  props = { BACKUP_TOKEN: TOKEN };
  saved = [];
  access = "PRIVATE";
  folderTrashed = false;
  foldersMade = 0;
  triggers = [];
  server = { status: 200, body: { files: [file(1), file(2)], missing: [] } };
  downloads = {};
  fetched = [];
  clock = 0;
});

describe("the Drive backup script", () => {
  it("install makes one folder and one nightly run, and backs up at once", () => {
    script().install();
    script().install(); // pressing it twice changes nothing
    expect(foldersMade).toBe(1);
    expect(triggers).toEqual(["backup"]);
    expect(saved.map((f) => f.name)).toEqual([file(1).name, file(2).name]);
  });

  it("copies only what is not there yet, also after an address changed", () => {
    script().install();
    server.body.files = [{ ...file(1), name: "כתובת מתוקנת - חוזה - 1.pdf" }, file(2), file(3)];
    fetched = [];
    script().backup();
    expect(fetched).toHaveLength(2); // the list and file 3
    expect(saved).toHaveLength(3);
  });

  it("does not take 11.pdf for 1.pdf", () => {
    server.body.files = [file(11)];
    script().install();
    server.body.files = [file(11), file(1)];
    script().backup();
    expect(saved).toHaveLength(2);
  });

  it("keeps a copy of a contract that was deleted on the site", () => {
    script().install();
    server.body.files = [];
    script().backup();
    expect(saved).toHaveLength(2);
  });

  it("copies again a file that is in the trash", () => {
    script().install();
    saved[0].trashed = true;
    script().backup();
    expect(saved.filter((f) => !f.trashed)).toHaveLength(2);
  });

  it("refuses to write when the folder is open by link, or in the trash", () => {
    script().install();
    server.body.files.push(file(3));
    access = "ANYONE_WITH_LINK";
    expect(() => script().backup()).toThrow(/פתוחה/);
    access = "PRIVATE";
    folderTrashed = true;
    expect(() => script().backup()).toThrow(/אשפה/);
    expect(saved).toHaveLength(2);
  });

  it("a file that fails or comes cut is not saved, the others are, and the run fails so Google reports it", () => {
    server.body.files.push(file(3));
    downloads["https://files.test/1"] = { status: 500, bytes: [] };
    downloads["https://files.test/2"] = { status: 200, bytes: [1] };
    expect(() => script().install()).toThrow(/2/);
    expect(saved.map((f) => f.name)).toEqual([file(3).name]);
    expect(triggers).toEqual(["backup"]); // tonight tries again
  });

  it("fails when the site refuses, or a contract's file is missing on the server", () => {
    props.BACKUP_TOKEN = "wrong";
    expect(() => script().install()).toThrow(/401/);
    props.BACKUP_TOKEN = TOKEN;
    server.body.missing = ["9.pdf"];
    expect(() => script().backup()).toThrow(/9\.pdf/);
  });

  it("asks for the token before doing anything", () => {
    props = {};
    expect(() => script().install()).toThrow(/BACKUP_TOKEN/);
    expect(foldersMade).toBe(0);
  });
});
