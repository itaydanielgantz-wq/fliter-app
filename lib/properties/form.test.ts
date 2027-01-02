import { describe, expect, it } from "vitest";
import { NEW_OWNER, readApartmentForm, type ApartmentFormValues } from "./form";

const OWNER = "00000000-0000-4000-8000-0000000000b1";
const filled: ApartmentFormValues = {
  address: " ביאליק 103 ", city: "רמת גן", unit: "4", ownerId: OWNER, ownerName: "", ownerPhone: "",
  approvalLimit: "1,200", managementFee: "350", managementPercent: "", guarantees: "", rent: "5,500 ₪", bedekStart: "2026-01-01", bedekEnd: "2027-01-01",
  bedekContractorName: "שמעון בנייה", bedekContractorPhone: "050-9009001", vacantSince: "2026-12-01",
};
const message = (v: Partial<ApartmentFormValues>) => {
  const r = readApartmentForm({ ...filled, ...v });
  return r.ok ? null : r.message;
};

describe("readApartmentForm", () => {
  it("reads a full form: trims, and turns amounts into numbers", () => {
    expect(readApartmentForm(filled)).toEqual({
      ok: true,
      fields: {
        address: "ביאליק 103", city: "רמת גן", unit: "4", ownerId: OWNER, ownerName: null, ownerPhone: null,
        approvalLimit: 1200, managementFee: 350, managementPercent: null, guarantees: null, rent: 5500, bedekStart: "2026-01-01", bedekEnd: "2027-01-01",
        bedekContractorName: "שמעון בנייה", bedekContractorPhone: "050-9009001", vacantSince: "2026-12-01",
      },
    });
  });

  it("an empty approval limit is the default 500, but 0 stays 0; other empty amounts are unknown", () => {
    const r = readApartmentForm({ ...filled, approvalLimit: "", managementFee: "", rent: "" });
    expect(r).toMatchObject({ ok: true, fields: { approvalLimit: 500, managementFee: null, rent: null } });
    expect(readApartmentForm({ ...filled, approvalLimit: "0" })).toMatchObject({ ok: true, fields: { approvalLimit: 0 } });
  });

  it("a new owner needs a name; the typed name is ignored when one from the list is picked", () => {
    expect(message({ ownerId: NEW_OWNER })).toBe("כתבו את שם בעל הדירה.");
    expect(readApartmentForm({ ...filled, ownerId: NEW_OWNER, ownerName: "רות", ownerPhone: "050-1112222" })).toMatchObject({
      ok: true, fields: { ownerId: null, ownerName: "רות", ownerPhone: "050-1112222" },
    });
    expect(readApartmentForm({ ...filled, ownerName: "רות" })).toMatchObject({ ok: true, fields: { ownerId: OWNER, ownerName: null } });
    expect(readApartmentForm({ ...filled, ownerId: "" })).toMatchObject({ ok: true, fields: { ownerId: null, ownerName: null } });
  });

  it("explains what is wrong, in Hebrew", () => {
    expect(message({ address: " " })).toBe("כתבו את הכתובת.");
    expect(message({ city: "" })).toBe("כתבו את העיר.");
    expect(message({ approvalLimit: "אלף" })).toBe("כתבו את סף האישור במספרים, למשל 500.");
    expect(message({ managementFee: "-5" })).toBe("כתבו את דמי הניהול במספרים, למשל 350.");
    expect(message({ rent: "5.5.5" })).toBe("כתבו את שכר הדירה במספרים, למשל 5500.");
    expect(message({ bedekStart: "2027-02-01" })).toBe("סוף תקופת הבדק צריך להיות אחרי ההתחלה.");
    expect(message({ bedekEnd: "2027-02-30" })).toBe("התאריך של תקופת הבדק לא תקין.");
    expect(message({ bedekContractorPhone: "123" })).toBe("מספר הטלפון של הקבלן לא נראה תקין. בדקו אותו ונסו שוב.");
    expect(message({ ownerId: NEW_OWNER, ownerName: "רות", ownerPhone: "123" })).toBe("מספר הטלפון של בעל הדירה לא נראה תקין. בדקו אותו ונסו שוב.");
  });

  it("the day it became vacant is a real day that has come, or empty", () => {
    expect(message({ vacantSince: "" })).toBeNull();
    expect(message({ vacantSince: "2026-02-30" })).toBe("התאריך של \"פנויה מאז\" לא תקין.");
    expect(message({ vacantSince: "2999-01-01" })).toBe("התאריך של \"פנויה מאז\" עוד לא הגיע.");
  });

  it("a warranty contractor without a last day would never show, so it asks for the date", () => {
    expect(message({ bedekStart: "", bedekEnd: "" })).toBe("כתבו עד מתי תקופת הבדק.");
    expect(message({ bedekStart: "", bedekEnd: "", bedekContractorName: "", bedekContractorPhone: "" })).toBeNull();
  });
});

describe("the management fee: a percent or a fixed amount", () => {
  it("reads a percent", () => {
    expect(readApartmentForm({ ...filled, managementFee: "", managementPercent: "7.5%" })).toMatchObject({
      ok: true, fields: { managementFee: null, managementPercent: 7.5 },
    });
  });
  it("refuses more than 100, words, and both together", () => {
    expect(message({ managementFee: "", managementPercent: "120" })).toContain("באחוזים");
    expect(message({ managementFee: "", managementPercent: "הרבה" })).toContain("באחוזים");
    expect(message({ managementFee: "350", managementPercent: "8" })).toContain("רק אחד");
  });
});

describe("the guarantees", () => {
  const id = "00000000-0000-4000-8000-0000000000c1";
  const typed = (rows: object[]) => JSON.stringify(rows);
  it("reads the kept ones with their id and the new ones without", () => {
    const rows = [{ id, kind: "cheque", amount: "10,000", notes: " ערב: דן " }, { id: null, kind: "bank", amount: "", notes: "" }];
    expect(readApartmentForm({ ...filled, guarantees: typed(rows) })).toMatchObject({
      ok: true,
      fields: { guarantees: [{ id, kind: "cheque", amount: 10000, notes: "ערב: דן" }, { id: null, kind: "bank", amount: null, notes: null }] },
    });
    expect(readApartmentForm({ ...filled, guarantees: "[]" })).toMatchObject({ ok: true, fields: { guarantees: [] } });
  });
  it("says what is wrong in Hebrew", () => {
    expect(message({ guarantees: typed([{ id: null, kind: "", amount: "", notes: "" }]) })).toBe("בחרו סוג לכל בטוחה.");
    expect(message({ guarantees: typed([{ id: null, kind: "bank", amount: "הרבה", notes: "" }]) })).toContain("סכום הבטוחה");
    expect(message({ guarantees: "not json" })).toContain("הבטוחות");
  });
});
