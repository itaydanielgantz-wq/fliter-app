import { describe, expect, it } from "vitest";
import {
  bedekContractorMessage,
  ownerApprovalMessage,
  renewalMessage,
  tenantArrivalMessage,
  tenantGreetingMessage,
  tenantLinkMessage,
  vendorGreetingMessage,
  vendorMessage,
} from "./templates";

const SIGNATURE = "טל ולי";

describe("vendorMessage", () => {
  const msg = vendorMessage({
    vendorName: "יוסי",
    address: "דיזנגוף 120",
    unit: "5",
    description: "נזילה מתחת לכיור",
    tenantName: "דנה ישראלי",
    tenantPhone: "050-1234567",
  });
  it("contains the tenant's phone, name, address, unit and the fault", () => {
    expect(msg).toContain("050-1234567");
    expect(msg).toContain("דנה ישראלי");
    expect(msg).toContain("דיזנגוף 120");
    expect(msg).toContain("5");
    expect(msg).toContain("נזילה מתחת לכיור");
    expect(msg).toContain("יוסי");
  });
  it("is signed טל ולי", () => {
    expect(msg.trim().endsWith(SIGNATURE)).toBe(true);
  });
  it("leaves out the unit line cleanly when there is no unit", () => {
    const m = vendorMessage({ vendorName: "יוסי", address: "הרצל 40", unit: null, description: "x", tenantName: "דנה", tenantPhone: "050-1234567" });
    expect(m).not.toContain("null");
    expect(m).not.toContain("undefined");
    expect(m).toContain("הרצל 40");
  });
});

describe("the link to the fault's photos", () => {
  const url = "https://example.com/f/abc";
  const vendor = { vendorName: "יוסי", address: "הרצל 2", description: "נזילה", tenantName: "דנה", tenantPhone: "050-1234567" };
  const contractor = { contractorName: "שמעון", address: "הרצל 2", description: "נזילה" };
  it("is on its own line for the vendor and for the bedek contractor", () => {
    expect(vendorMessage({ ...vendor, photosUrl: url }).split("\n")).toContain(url);
    expect(bedekContractorMessage({ ...contractor, photosUrl: url }).split("\n")).toContain(url);
  });
  it("is left out when the fault has no photos", () => {
    expect(vendorMessage({ ...vendor, photosUrl: null })).not.toContain("תמונות");
    expect(bedekContractorMessage(contractor)).not.toContain("תמונות");
  });
});

describe("tenantArrivalMessage", () => {
  const msg = tenantArrivalMessage({ tenantName: "דנה", vendorName: "יוסי", when: "יום שלישי 14:00" });
  it("contains the vendor name and the time", () => {
    expect(msg).toContain("יוסי");
    expect(msg).toContain("יום שלישי 14:00");
    expect(msg).toContain("דנה");
  });
  it("is signed טל ולי", () => {
    expect(msg.trim().endsWith(SIGNATURE)).toBe(true);
  });
});

describe("ownerApprovalMessage", () => {
  const msg = ownerApprovalMessage({ ownerName: "משה כהן", address: "דיזנגוף 120", description: "החלפת דוד", estimatedCost: 800 });
  it("contains the owner, address, fault and cost", () => {
    expect(msg).toContain("משה כהן");
    expect(msg).toContain("דיזנגוף 120");
    expect(msg).toContain("החלפת דוד");
    expect(msg).toMatch(/800/);
    expect(msg).toContain("₪");
  });
  it("is signed טל ולי", () => {
    expect(msg.trim().endsWith(SIGNATURE)).toBe(true);
  });
});

describe("bedekContractorMessage", () => {
  const msg = bedekContractorMessage({ contractorName: "שמעון בנייה", address: "דיזנגוף 120", description: "סדק בקיר" });
  it("contains the contractor, address, fault and mentions the bedek period", () => {
    expect(msg).toContain("שמעון בנייה");
    expect(msg).toContain("דיזנגוף 120");
    expect(msg).toContain("סדק בקיר");
    expect(msg).toContain("בדק");
  });
  it("is signed טל ולי", () => {
    expect(msg.trim().endsWith(SIGNATURE)).toBe(true);
  });
});

describe("vendorGreetingMessage", () => {
  const msg = vendorGreetingMessage({ vendorName: "מוטי" });
  it("greets the vendor by name and is signed טל ולי", () => {
    expect(msg).toContain("מוטי");
    expect(msg.trim().endsWith(SIGNATURE)).toBe(true);
  });
});

describe("renewalMessage", () => {
  const msg = renewalMessage({ tenantName: "רוני", address: "ביאליק 15", unit: "3", endDate: "06/03/2027" });
  it("names the tenant, the apartment and the end date, asks about renewing, is signed טל ולי", () => {
    expect(msg).toContain("רוני");
    expect(msg).toContain("ביאליק 15, דירה 3");
    expect(msg).toContain("06/03/2027");
    expect(msg).toContain("לחדש");
    expect(msg.trim().endsWith(SIGNATURE)).toBe(true);
  });
});

describe("tenantLinkMessage", () => {
  const msg = tenantLinkMessage({ tenantName: "רוני", address: "ביאליק 15", unit: "3", url: "https://fliter.example/t/abc" });
  it("names the tenant and the apartment, gives the link for reporting a fault, is signed טל ולי", () => {
    expect(msg).toContain("רוני");
    expect(msg).toContain("ביאליק 15, דירה 3");
    expect(msg).toContain("https://fliter.example/t/abc");
    expect(msg).toContain("תקלה");
    expect(msg).toContain("מספר הטלפון שלך");
    expect(msg).toContain("קוד אישי של 6 ספרות");
    expect(msg.trim().endsWith(SIGNATURE)).toBe(true);
  });
});

describe("tenantGreetingMessage", () => {
  it("is a short hello by first name, signed טל ולי", () => {
    const msg = tenantGreetingMessage({ tenantName: "רוני" });
    expect(msg.startsWith("היי רוני")).toBe(true);
    expect(msg.trim().endsWith(SIGNATURE)).toBe(true);
  });
});

it("every message writes the address the same way: street, flat, city", () => {
  const home = { address: "ביאליק 15", unit: "3", city: "רמת גן" };
  const written = "ביאליק 15, דירה 3, רמת גן";
  expect(vendorMessage({ vendorName: "יוסי", ...home, description: "x", tenantName: "דנה", tenantPhone: "050-1234567" })).toContain(written);
  expect(renewalMessage({ tenantName: "רוני", ...home, endDate: "06/03/2027" })).toContain(written);
  expect(tenantLinkMessage({ tenantName: "רוני", ...home, url: "https://fliter.example/t/abc" })).toContain(written);
});
