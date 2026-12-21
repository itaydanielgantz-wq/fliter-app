import { expect, test } from "@playwright/test";
import { SEED_PROPERTIES, SEED_VENDORS } from "../tests/fixtures/seed";
import { serviceClient } from "../tests/db/env";
import { signInAs } from "./helpers/auth";
import { acquireLock, VENDORS_LOCK } from "./helpers/lock";

// AI fault triage with AI_MOCK=1 (lib/ai/mock-data.ts mockTriage): a leak is plumbing, urgent, יוסי.
// The suggestion changes nothing until Li confirms it; then the vendor step is prefilled. Nothing is sent.
test.skip(({ isMobile }) => isMobile, "Li triages faults on desktop");

let releaseVendors: (() => void) | undefined;
test.beforeEach(async () => {
  releaseVendors = await acquireLock(VENDORS_LOCK);
});
test.afterEach(() => {
  releaseVendors?.();
  releaseVendors = undefined;
});

test("triage: suggest, nothing changes, confirm, and the vendor step is ready", async ({ page }) => {
  test.setTimeout(90_000);
  const svc = serviceClient();
  const { data: ticket, error } = await svc
    .from("tickets")
    .insert({ property_id: SEED_PROPERTIES.herzl.id, category: "אחר", description: "יש נזילה קטנה מהברז באמבטיה", opened_by: "staff" })
    .select("id")
    .single();
  if (error || !ticket) throw new Error(`creating a ticket: ${error?.message}`);
  const id = ticket.id as string;
  try {
    await signInAs(page, "li");
    await page.goto(`/tickets/${id}`);
    const panel = page.getByRole("region", { name: "הצעת מיון" });
    await panel.getByRole("button", { name: "הצעת מיון" }).click();

    const suggestion = panel.getByRole("definition");
    await expect(panel).toContainText("מים ואינסטלציה", { timeout: 15_000 });
    await expect(panel).toContainText("דחוף");
    await expect(panel).toContainText(SEED_VENDORS.yossi.name);
    expect(await suggestion.count()).toBeGreaterThan(0);

    // A suggestion only: the ticket keeps its category and has no urgency yet.
    const { data: mid } = await svc.from("tickets").select("category, urgency, triage_confirmed_at").eq("id", id).single();
    expect(mid).toMatchObject({ category: "אחר", urgency: null, triage_confirmed_at: null });

    await panel.getByRole("button", { name: "אישור המיון" }).click();
    await expect(panel.getByRole("status").filter({ hasText: "המיון אושר" })).toBeVisible();
    const { data: after } = await svc.from("tickets").select("category, urgency, status, vendor_id").eq("id", id).single();
    expect(after).toMatchObject({ category: "מים ואינסטלציה", urgency: "urgent", status: "new", vendor_id: null });

    // The header shows the urgency in words; the vendor step has יוסי and the suggested line.
    await expect(page.locator(".page-header .status-urgency-urgent")).toHaveText("דחוף");
    const vendorStep = page.getByRole("region", { name: "שליחה לספק" });
    await expect(vendorStep.getByLabel("ספק")).toHaveValue(SEED_VENDORS.yossi.id);
    await expect(vendorStep.getByRole("textbox")).toContainText("נזילת מים פעילה");
    await expect(page.getByRole("region", { name: "ציר זמן" })).toContainText("מיון אושר");
  } finally {
    await svc.from("ticket_events").delete().eq("ticket_id", id);
    await svc.from("tickets").delete().eq("id", id);
  }
});

test("triage in the bedek period: a leak goes to the bedek contractor, not to a paid vendor", async ({ page }) => {
  test.setTimeout(90_000);
  const svc = serviceClient();
  const { data: ticket, error } = await svc
    .from("tickets")
    .insert({ property_id: SEED_PROPERTIES.dizengoff.id, category: "אחר", description: "נזילה מהקיר ליד הברז באמבטיה", opened_by: "staff" })
    .select("id")
    .single();
  if (error || !ticket) throw new Error(`creating a ticket: ${error?.message}`);
  const id = ticket.id as string;
  try {
    await signInAs(page, "li");
    await page.goto(`/tickets/${id}`);
    const panel = page.getByRole("region", { name: "הצעת מיון" });
    await panel.getByRole("button", { name: "הצעת מיון" }).click();
    await expect(panel.getByRole("note")).toContainText("תקופת הבדק", { timeout: 15_000 });
    await expect(panel).toContainText("קבלן הבדק: שמעון בנייה");
    await expect(panel).not.toContainText(SEED_VENDORS.yossi.name);
    await panel.getByRole("button", { name: "אישור המיון" }).click();
    await expect(panel.getByRole("status").filter({ hasText: "עוברת לקבלן הבדק" })).toBeVisible();
    await expect(page.getByRole("region", { name: "שליחה לספק" }).getByLabel("ספק")).toHaveValue("");
  } finally {
    await svc.from("ticket_events").delete().eq("ticket_id", id);
    await svc.from("tickets").delete().eq("id", id);
  }
});
