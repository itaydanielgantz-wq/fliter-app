import { expect, test } from "@playwright/test";
import { SEED_LEASES } from "../tests/fixtures/seed";

// Global security headers (next.config.ts). One project is enough: headers don't depend on the viewport.

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "headers are the same on every viewport");
});

test("every page sends the security headers and no X-Powered-By", async ({ request }) => {
  const res = await request.get("/login");
  expect(res.status()).toBe(200);
  const h = res.headers();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=(self)");
  expect(h["permissions-policy"]).toContain("microphone=(self)");
  expect(h["permissions-policy"]).toContain("geolocation=()");
  expect(h["strict-transport-security"]).toMatch(/max-age=\d+/);
  expect(h["x-powered-by"]).toBeUndefined();
});

test("the tenant link keeps no-referrer and noindex", async ({ request }) => {
  const res = await request.get(`/t/${SEED_LEASES.dizengoffActive.token}`);
  const h = res.headers();
  expect(h["referrer-policy"]).toBe("no-referrer");
  expect(h["x-robots-tag"]).toBe("noindex, nofollow");
  expect(h["permissions-policy"]).toContain("microphone=()"); // voice is for Tal and Li only
  expect(h["x-frame-options"]).toBe("DENY");
});
