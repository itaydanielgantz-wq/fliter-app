// A tiny cross-process lock for e2e tests (desktop and mobile run in parallel workers on one machine).
// Use it around tests that read or change the same shared seed row, e.g. a test that briefly regenerates
// a lease token while another worker opens that lease's tenant link.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const STALE_MS = 120_000;

/** Takes the lock (waiting for it) and returns the function that releases it. Prefer withLock. */
export async function acquireLock(name: string): Promise<() => void> {
  const dir = path.join(os.tmpdir(), `fliter-e2e-lock-${name}`);
  for (;;) {
    try {
      fs.mkdirSync(dir);
      break;
    } catch {
      // A crashed run can leave the lock behind: take it over once it is old.
      try {
        if (Date.now() - fs.statSync(dir).mtimeMs > STALE_MS) fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // it was just released
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  return () => fs.rmSync(dir, { recursive: true, force: true });
}

export async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const release = await acquireLock(name);
  try {
    return await fn();
  } finally {
    release();
  }
}

/**
 * Tests that read or change bialik's active lease (its end date and end90 reminder, its token, its documents)
 * take this lock: lease-end.spec renews that lease for a moment, and the others must not see it mid-change.
 */
export const BIALIK_LEASE_LOCK = "bialik-lease";

/**
 * new-contract.spec counts every row of properties / leases / lease_tenants / guarantees / lease_documents
 * before and after. Tests that add or remove rows there take this lock, so the counts never move under it.
 * When a test needs both, take BIALIK_LEASE_LOCK first, then this one.
 */
export const ROW_COUNTS_LOCK = "row-counts";

/** vendors.spec adds vendors for a moment; triage.spec expects the suggestion to pick from the seed vendors only. */
export const VENDORS_LOCK = "vendors";
