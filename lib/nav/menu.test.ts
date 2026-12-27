import { describe, expect, it } from "vitest";
import { MENU_ITEMS, MOBILE_MORE, MOBILE_TABS, TENANT_TABS, menuItemFor } from "./menu";

const HEBREW_ONLY = /^[\u0590-\u05FF\s"'׳״/-]+$/;

describe("staff menu", () => {
  it("keeps the eight screens in the agreed order", () => {
    expect(MENU_ITEMS.map((i) => i.label)).toEqual(["לוח בקרה", "דירות", "תקלות", "ספקים", "חוזה שכירות חדש", "שאלה על חוזה", "פרסום דירות", "קידום העסק"]);
  });

  it("gives every screen an icon and a Hebrew label (icons never stand alone)", () => {
    for (const item of MENU_ITEMS) {
      expect(item.icon).toBeTruthy();
      expect(item.label).toMatch(HEBREW_ONLY);
    }
  });

  it("on the phone shows at most 4 tabs plus עוד, and every screen is reachable", () => {
    expect(MOBILE_TABS.length).toBeLessThanOrEqual(4);
    const reachable = [...MOBILE_TABS, ...MOBILE_MORE].map((i) => i.href).sort();
    expect(reachable).toEqual(MENU_ITEMS.map((i) => i.href).sort());
    // Tal's phone flows (fault, handover photos in the apartment, contract question) are one tap away.
    expect(MOBILE_TABS.map((i) => i.href)).toEqual(expect.arrayContaining(["/properties", "/tickets", "/ask"]));
  });

  it("puts עוד after the tabs: ספקים, חוזה שכירות חדש and the two posting screens (desk work) live there", () => {
    expect(MOBILE_MORE.map((i) => i.label)).toEqual(["ספקים", "חוזה שכירות חדש", "פרסום דירות", "קידום העסק"]);
  });
});

describe("menuItemFor (which tab a path belongs to)", () => {
  it("matches the screen and its sub-pages", () => {
    expect(menuItemFor("/")?.href).toBe("/");
    expect(menuItemFor("/properties")?.href).toBe("/properties");
    expect(menuItemFor("/properties/abc/end")?.href).toBe("/properties");
    expect(menuItemFor("/tickets/new")?.href).toBe("/tickets");
    expect(menuItemFor("/contracts/new")?.href).toBe("/contracts/new");
    expect(menuItemFor("/ask")?.href).toBe("/ask");
    expect(menuItemFor("/promotion")?.href).toBe("/promotion");
  });
  it("does not let / swallow every path, and returns null for pages outside the menu", () => {
    expect(menuItemFor("/search")).toBeNull();
    expect(menuItemFor("/propertiesx")).toBeNull();
  });
});

describe("tenant tabs", () => {
  it("are the tenant's two sections, in the same tab language", () => {
    expect(TENANT_TABS.map((t) => t.label)).toEqual(["פתיחת תקלה", "התקלות שלי"]);
    for (const t of TENANT_TABS) expect(t.icon).toBeTruthy();
  });
});
