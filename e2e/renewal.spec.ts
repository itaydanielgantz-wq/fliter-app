import { expect, test } from "@playwright/test";
import { SEED_LEASES, SEED_PROPERTIES, SEED_TENANTS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { BIALIK_LEASE_LOCK, withLock } from "./helpers/lock";

// Lease renewal at 90/60 days: a drafted WhatsApp message to the tenant (wa.me only, nothing is sent by the app)
// and Li's record of the answer. Bialik's seed lease ends in 75 days.
const bialik = SEED_PROPERTIES.bialik;
const leaseId = SEED_LEASES.bialikActive.id;

async function renewalStatus(): Promise<string | null> {
  const { data } = await serviceClient().from("leases").select("renewal_status").eq("id", leaseId).single();
  return (data?.renewal_status as string | null) ?? null;
}

test.beforeEach(async ({ page }) => {
  await signInAs(page, "li");
});

test("renewal: message the tenant, record the answer, and the dashboard stops asking", async ({ page, context, isMobile }) => {
  test.setTimeout(90_000);
  await withLock(BIALIK_LEASE_LOCK, async () => {
    const svc = serviceClient();
    await svc.from("leases").update({ renewal_status: null, renewal_status_at: null }).eq("id", leaseId);
    // Never leave the app for real WhatsApp in a test.
    await context.route("https://wa.me/**", (route) => route.fulfill({ contentType: "text/html", body: "<p>wa</p>" }));
    try {
      await page.goto(`/properties/${bialik.id}`);
      const card = page.getByRole("region", { name: "חידוש חוזה" });
      await expect(card).toContainText("החוזה מסתיים בעוד");
      await expect(card).toContainText("עוד לא פנו לשוכר");

      const wa = card.getByRole("link", { name: `שלח בוואטסאפ ל${SEED_TENANTS.roni.name}` });
      const href = (await wa.getAttribute("href")) ?? "";
      expect(href.startsWith("https://wa.me/972522345678?text=")).toBe(true);
      const text = decodeURIComponent(href.split("?text=")[1]);
      expect(text).toContain("לחדש את החוזה");
      expect(text).toContain(bialik.address);

      const popup = context.waitForEvent("page");
      await wa.click();
      await (await popup).close();
      await expect.poll(renewalStatus).toBe("asked");

      await page.reload();
      await expect(card).toContainText("נשלחה הודעה לשוכר");
      await card.getByRole("button", { name: "מחדשים", exact: true }).click();
      await expect(card.getByRole("button", { name: "מחדשים", exact: true })).toHaveAttribute("aria-pressed", "true");
      expect(await renewalStatus()).toBe("renewing");

      // 75 days out and the tenant is renewing: nothing urgent about bialik's lease on the dashboard.
      await page.goto("/");
      const urgent = page.getByRole("region", { name: "דורש טיפול עכשיו" });
      await expect(urgent.getByRole("listitem").filter({ hasText: bialik.address }).filter({ hasText: "לסיום" })).toHaveCount(0);
      const ending = page.getByRole("region", { name: "לקראת סיום חוזה" });
      await expect(ending.getByRole("listitem").filter({ hasText: bialik.address })).toContainText("מחדשים");

      // Signed: the card points to entering the new dates.
      await page.goto(`/properties/${bialik.id}#renewal`);
      await card.getByRole("button", { name: "החידוש נחתם" }).click();
      await expect(card.getByRole("link", { name: "לעדכון החוזה" })).toHaveAttribute("href", `/properties/${bialik.id}/end`);
      expect(await renewalStatus()).toBe("signed");
      await expect(card.getByRole("link", { name: /שלח בוואטסאפ/ })).toHaveCount(0);
      if (!isMobile) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
    } finally {
      await svc.from("leases").update({ renewal_status: null, renewal_status_at: null }).eq("id", leaseId);
    }
  });
});
