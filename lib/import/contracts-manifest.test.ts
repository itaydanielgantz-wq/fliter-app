import { describe, expect, it } from "vitest";
import { emptyManifest, findAttached, loadManifest, recordAttached } from "./contracts-manifest";

const LOCAL = "http://127.0.0.1:54421";
const HOSTED = "https://example.supabase.co";

describe("contracts manifest", () => {
  it("keeps what was attached per database, so another database starts empty", () => {
    const m = recordAttached(emptyManifest(), LOCAL, { sha256: "h1", file: "a.pdf", path: "contracts/1.pdf" });
    expect(findAttached(m, LOCAL, "h1", "a.pdf")).toMatchObject({ path: "contracts/1.pdf" });
    expect(findAttached(m, HOSTED, "h1", "a.pdf")).toBeNull();
  });

  it("knows a file by its content, so two different files with the same name are not mixed up", () => {
    const m = recordAttached(emptyManifest(), LOCAL, { sha256: "h1", file: "a.pdf", path: "contracts/1.pdf" });
    expect(findAttached(m, LOCAL, "h2", "a.pdf")).toBeNull();
    expect(findAttached(m, LOCAL, "h1", "renamed.pdf")).toMatchObject({ path: "contracts/1.pdf" });
  });

  it("reads the old flat file (name → path) as the local database's, matched by name", () => {
    const m = loadManifest({ "a.pdf": "contracts/1.pdf" }, LOCAL);
    expect(findAttached(m, LOCAL, "anything", "a.pdf")).toMatchObject({ path: "contracts/1.pdf", legacy: true });
    expect(findAttached(m, HOSTED, "anything", "a.pdf")).toBeNull();
  });
});
