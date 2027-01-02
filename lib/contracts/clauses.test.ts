import { expect, it } from "vitest";
import { CLAUSE_TOPICS, TOPICS, clauseQuestion, clauseTopics, docsKey, hideIdNumbers } from "./clauses";
import { savedFacts, type FactsLease, type FactsProperty } from "./saved-facts";

it("finds the contract topics behind the saved lines, once each, and none for details that are not from the contract", () => {
  expect(clauseTopics(["סוף השכירות: 31/05/2027"])).toEqual(["end"]);
  expect(clauseTopics(["בטוחה: צ'ק", "בטוחה: ערבות", "שכר דירה חודשי: 5,200 ₪"])).toEqual(["guarantees", "rent"]);
  expect(clauseTopics(["דמי ניהול לחודש: 300 ₪", "כתובת הדירה: הרצל 1"])).toEqual([]);
});

it("every label is one that savedFacts writes", () => {
  const property = {
    address: "הרצל 1", city: "חיפה", unit: null, floor: null, bedek_start: "2026-01-01", bedek_end: "2027-01-01",
    bedek_contractor_name: "קבלן", bedek_contractor_phone: "0500000000", approval_limit: 1, management_fee: 1, owners: { name: "רות", phone: null },
  } as unknown as FactsProperty;
  const lease: FactsLease = {
    start_date: "2026-01-01", end_date: "2027-01-01", rent: 1, option_months: 12, option_notice_date: "2026-11-01", option_terms: "תנאי",
    lease_tenants: [{ name: "דנה", phone: null }], guarantees: [{ kind: "cheque", amount: 1, notes: null, returned: false } as FactsLease["guarantees"][number]],
  };
  const facts = savedFacts(property, lease);
  for (const t of TOPICS) for (const l of CLAUSE_TOPICS[t].labels) expect(facts.some((f) => f.startsWith(`${l}: `)), l).toBe(true);
});

it("asks for the clause's number and forbids inventing one", () => {
  expect(clauseQuestion("end")).toMatch(/מתי מסתיימת תקופת השכירות[\s\S]*אל תמציא מספר/);
});

it("hides ID numbers and keeps phones, dates and sums", () => {
  expect(hideIdNumbers('דנה לוי ת"ז 012345678, וגם 01234567-8.')).toBe('דנה לוי ת"ז •••••••••, וגם •••••••••.');
  const keep = "טלפון 0501234567 או 050-1234567, עד 31.12.2027, 31/12/2027, סכום 12,500,000 ₪";
  expect(hideIdNumbers(keep)).toBe(keep);
});

it("the key follows the files, not their order", () => {
  expect(docsKey([{ id: "b" }, { id: "a" }])).toBe(docsKey([{ id: "a" }, { id: "b" }]));
});
