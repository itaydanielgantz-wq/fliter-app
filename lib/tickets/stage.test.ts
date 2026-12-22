import { describe, expect, it } from "vitest";
import { approvalStillHolds, isNeglected, openStage, type StageFacts } from "./stage";

const facts: StageFacts = { estimatedCost: null, limit: 500, approved: false, vendorId: null, scheduledAt: null };
const at = "2030-01-15T08:30:00Z";

describe("openStage", () => {
  it("follows the work when no approval is needed", () => {
    expect(openStage(facts)).toBe("new");
    expect(openStage({ ...facts, vendorId: "v" })).toBe("with_vendor");
    expect(openStage({ ...facts, vendorId: "v", scheduledAt: at })).toBe("scheduled");
    expect(openStage({ ...facts, estimatedCost: 500 })).toBe("new"); // at the limit is fine
  });
  it("over the limit it waits for the owner, whatever else was done, until the approval", () => {
    expect(openStage({ ...facts, estimatedCost: 501 })).toBe("awaiting_owner");
    expect(openStage({ ...facts, estimatedCost: 501, vendorId: "v", scheduledAt: at })).toBe("awaiting_owner");
    expect(openStage({ ...facts, estimatedCost: 501, vendorId: "v", scheduledAt: at, approved: true })).toBe("scheduled");
    expect(openStage({ ...facts, estimatedCost: 501, vendorId: "v", approved: true })).toBe("with_vendor");
  });
});

describe("approvalStillHolds", () => {
  it("covers the approved amount or less, not more", () => {
    expect(approvalStillHolds(800, 800)).toBe(true);
    expect(approvalStillHolds(800, 700)).toBe(true);
    expect(approvalStillHolds(800, 801)).toBe(false);
    expect(approvalStillHolds(null, 801)).toBe(false);
  });
});

describe("isNeglected", () => {
  const now = new Date("2026-12-21T12:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const t = { status: "with_vendor", created_at: daysAgo(12), scheduled_at: null as string | null };
  it("nothing was done for 7 days", () => {
    expect(isNeglected(t, daysAgo(7), now)).toBe(true);
    expect(isNeglected(t, daysAgo(6.9), now)).toBe(false);
    expect(isNeglected(t, null, now)).toBe(true); // no action at all: counted from the opening
    expect(isNeglected({ ...t, created_at: daysAgo(3) }, null, now)).toBe(false);
  });
  it("a visit still ahead is being handled, and so is one that passed less than a week ago", () => {
    expect(isNeglected({ ...t, scheduled_at: daysAgo(-3) }, daysAgo(9), now)).toBe(false);
    expect(isNeglected({ ...t, scheduled_at: daysAgo(2) }, daysAgo(9), now)).toBe(false);
    expect(isNeglected({ ...t, scheduled_at: daysAgo(8) }, daysAgo(9), now)).toBe(true);
  });
  it("a closed fault never is", () => {
    expect(isNeglected({ ...t, status: "closed" }, daysAgo(30), now)).toBe(false);
  });
});
