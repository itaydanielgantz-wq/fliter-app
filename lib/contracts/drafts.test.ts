import { describe, expect, it } from "vitest";
import {
  MAX_CONTRACT_BYTES,
  STALE_READING_MS,
  checkContractFile,
  contractExtension,
  isContractPath,
  isStuckReading,
  mediaTypeOfPath,
  runPool,
} from "./drafts";

const UUID = "0b0c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3";

describe("contract upload paths", () => {
  it("accepts only contracts/<uuid>.(pdf|jpg|jpeg|png)", () => {
    for (const ext of ["pdf", "jpg", "jpeg", "png"]) expect(isContractPath(`contracts/${UUID}.${ext}`)).toBe(true);
    for (const bad of [
      `contracts/${UUID}.gif`,
      `contracts/${UUID}.PDF`,
      `contracts/${UUID}`,
      `tickets/${UUID}.pdf`,
      `contracts/../tickets/${UUID}.pdf`,
      `contracts/${UUID}.pdf/x`,
      `/contracts/${UUID}.pdf`,
      `contracts/not-a-uuid-at-all-not-a-uuid-at-all.pdf`,
      `contracts/dbtest-${UUID}.pdf`,
      "",
    ]) {
      expect(isContractPath(bad), bad).toBe(false);
    }
    expect(isContractPath(42)).toBe(false);
    expect(isContractPath(null)).toBe(false);
  });

  it("knows the media type from the path", () => {
    expect(mediaTypeOfPath(`contracts/${UUID}.pdf`)).toBe("application/pdf");
    expect(mediaTypeOfPath(`contracts/${UUID}.jpg`)).toBe("image/jpeg");
    expect(mediaTypeOfPath(`contracts/${UUID}.jpeg`)).toBe("image/jpeg");
    expect(mediaTypeOfPath(`contracts/${UUID}.png`)).toBe("image/png");
    expect(mediaTypeOfPath(`contracts/${UUID}.gif`)).toBeNull();
  });
});

describe("checkContractFile (per-file Hebrew errors)", () => {
  it("allows PDF, JPEG and PNG up to 20 MB", () => {
    expect(checkContractFile({ name: "a.pdf", type: "application/pdf", size: 1000 })).toBeNull();
    expect(checkContractFile({ name: "a.jpg", type: "image/jpeg", size: MAX_CONTRACT_BYTES })).toBeNull();
    expect(checkContractFile({ name: "a.jpg", type: "image/jpg", size: 10 })).toBeNull();
    expect(checkContractFile({ name: "a.png", type: "image/png", size: 10 })).toBeNull();
    expect(contractExtension("image/jpg")).toBe("jpg");
  });

  it("names the file in the error", () => {
    expect(checkContractFile({ name: "word.docx", type: "application/msword", size: 10 })).toBe(
      'הקובץ "word.docx" אינו PDF או תמונה (JPEG או PNG).',
    );
    expect(checkContractFile({ name: "photo.heic", type: "", size: 10 })).toMatch(/"photo.heic" אינו PDF/);
    expect(checkContractFile({ name: "big.pdf", type: "application/pdf", size: MAX_CONTRACT_BYTES + 1 })).toBe(
      'הקובץ "big.pdf" גדול מ-20 מגה.',
    );
    expect(checkContractFile({ name: "empty.pdf", type: "application/pdf", size: 0 })).toBe('הקובץ "empty.pdf" ריק.');
  });
});

describe("runPool", () => {
  it("runs every item, never more than the limit at once, and keeps going after a failure", async () => {
    let running = 0;
    let peak = 0;
    const done: number[] = [];
    await runPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (n === 2) throw new Error("boom");
      done.push(n);
    });
    expect(peak).toBe(3);
    expect(done.sort()).toEqual([1, 3, 4, 5, 6, 7]);
  });

  it("does nothing for no items", async () => {
    let calls = 0;
    await runPool([], 3, async () => void calls++);
    expect(calls).toBe(0);
  });
});

describe("isStuckReading", () => {
  const now = new Date("2026-12-20T10:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  it("is true only for a draft in reading longer than the stale limit", () => {
    expect(isStuckReading("reading", ago(STALE_READING_MS + 1), now)).toBe(true);
    expect(isStuckReading("reading", null, now)).toBe(true);
    expect(isStuckReading("reading", ago(60_000), now)).toBe(false);
    expect(isStuckReading("waiting", ago(STALE_READING_MS * 2), now)).toBe(false);
    expect(isStuckReading("ready", ago(STALE_READING_MS * 2), now)).toBe(false);
  });
});
