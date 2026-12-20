import type { ContractFields } from "./schemas";

// Fixed answers of the AI_MOCK=1 client (see lib/ai/client.ts). e2e tests import these too.

/** A file whose bytes contain this makes the mock extraction fail. */
export const MOCK_FAIL_MARKER = "FLITER-MOCK-FAIL";
/** A file whose bytes contain this is answered as "not a lease". */
export const MOCK_NOT_LEASE_MARKER = "FLITER-MOCK-NOT-LEASE";

/** What the mock "reads" from e2e/fixtures/contract.pdf. The option fields are not found (null). */
export const MOCK_CONTRACT_FIELDS: ContractFields = {
  isLease: true,
  address: "המייסדים 7",
  city: "חיפה",
  unit: "2",
  ownerName: "אורי בן דוד",
  ownerPhone: "050-7771111",
  tenants: [
    { name: "נועה כץ", phone: "052-8882222", idNumber: "123456782" },
    { name: "עמית כץ", phone: null, idNumber: null },
  ],
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  rent: 5200,
  optionMonths: null,
  optionNoticeDate: null,
  guarantees: [
    { kind: "cheque", amount: 15600, notes: null },
    { kind: "promissory", amount: 30000, notes: "ערב: דוד כץ" },
  ],
};
