import { expect, it } from "vitest";
import { savedFacts, type FactsLease, type FactsProperty } from "./saved-facts";

const property: FactsProperty = {
  address: "הרצל 2", city: "חולון", unit: "4", floor: null, size_sqm: null, rooms: 3, has_elevator: null, balcony: null, parking: null,
  has_safe_room: null, listing_type: null, asking_price: null, notes: null, contract_note: null, parking_rental: null, has_photos: null,
  bedek_start: null, bedek_end: "2027-05-31", bedek_contractor_name: "אלון בנייה", bedek_contractor_phone: null,
  approval_limit: "500.00", management_fee: null, owners: { name: "אורי", phone: "050-7771111" },
};
const lease: FactsLease = {
  start_date: "2027-01-01", end_date: "2027-12-31", rent: "5200.00", option_months: null, option_notice_date: null, option_terms: null,
  lease_tenants: [{ name: "נועה כץ", phone: null }],
  guarantees: [{ kind: "cheque", amount: 15600, notes: null, returned: false }],
};

it("writes what is filled in as Hebrew lines, and leaves out what is not known", () => {
  expect(savedFacts(property, lease)).toEqual([
    "כתובת הדירה: הרצל 2, דירה 4, חולון",
    "בעל הדירה (המשכיר): אורי, טלפון 050-7771111",
    "דייר (השוכר): נועה כץ",
    "תחילת השכירות: 01/01/2027",
    "סוף השכירות: 31/12/2027",
    "שכר דירה חודשי: 5,200 ₪",
    "בטוחה: שיק ביטחון, סכום 15,600 ₪, עוד לא הוחזרה",
    "סוף תקופת הבדק: 31/05/2027",
    "קבלן הבדק: אלון בנייה",
    "סף אישור של בעל הדירה לתיקון: 500 ₪",
    "חדרים: 3",
  ]);
});
