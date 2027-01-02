// Fixed ids, emails, passwords and tokens that supabase/seed.sql inserts.
// Keep this file and seed.sql in step: tests import these constants.
// Dates in the seed are relative to current_date, so they stay valid on any day.

export const SEED_USERS = {
  /** App user (in app_users). The username is the part before the @ (lib/username.ts). */
  tal: {
    id: "00000000-0000-4000-8000-0000000000a1",
    email: "tal@users.fliter.internal",
    password: "seed-password-tal",
    name: "טל",
  },
  /** App user (in app_users). */
  li: {
    id: "00000000-0000-4000-8000-0000000000a2",
    email: "li@users.fliter.internal",
    password: "seed-password-li",
    name: "לי",
  },
  /** App user with the role "admin": the only one who can delete an archived apartment for good. */
  itay: {
    id: "00000000-0000-4000-8000-0000000000a4",
    email: "itay@users.fliter.internal",
    password: "seed-password-itay",
    name: "איתי",
  },
  /** Signed-in auth user who is NOT in app_users ("אין לך גישה"). */
  stranger: {
    id: "00000000-0000-4000-8000-0000000000a3",
    email: "stranger@users.fliter.internal",
    password: "seed-password-stranger",
  },
} as const;

export const SEED_OWNERS = {
  cohen: { id: "00000000-0000-4000-8000-0000000000b1", name: "משה כהן", phone: "052-7001001" },
  levi: { id: "00000000-0000-4000-8000-0000000000b2", name: "רחל לוי", phone: "054-7002002" },
} as const;

/** Details from the apartments sheet (migration 0006) on the vacant herzl apartment. */
export const SEED_HERZL_DETAILS = { floor: "4", size_sqm: 65, rooms: 3, asking_price: 7200, notes: "מרפסת שמש" } as const;

export const SEED_PROPERTIES = {
  /** Occupied, inside its bedek period (bedek_start = today-400, bedek_end = today+330). */
  dizengoff: {
    id: "00000000-0000-4000-8000-0000000000c1",
    address: "דיזנגוף 120",
    city: "תל אביב",
    unit: "5",
    bedekContractorName: "שמעון בנייה",
    bedekContractorPhone: "050-9009001",
  },
  /** Occupied, its active lease ends in exactly 75 days (the only end90 reminder). */
  bialik: { id: "00000000-0000-4000-8000-0000000000c2", address: "ביאליק 15", city: "רמת גן", unit: "3" },
  /** Vacant, no lease. */
  herzl: { id: "00000000-0000-4000-8000-0000000000c3", address: "הרצל 40", city: "תל אביב", unit: "8" },
} as const;

export const SEED_LEASES = {
  /** Active, on dizengoff. start today-10, end today+355, option notice today+265. */
  dizengoffActive: {
    id: "00000000-0000-4000-8000-0000000000d1",
    propertyId: SEED_PROPERTIES.dizengoff.id,
    token: "seedtoken-dizengoff-active-0001",
  },
  /** Active, on bialik. end = today+75, option notice today+40 (no option reminder). */
  bialikActive: {
    id: "00000000-0000-4000-8000-0000000000d2",
    propertyId: SEED_PROPERTIES.bialik.id,
    token: "seedtoken-bialik-active-0002",
  },
  /** Ended (earlier tenant) on dizengoff, with one closed ticket. Its token must not work. */
  dizengoffEnded: {
    id: "00000000-0000-4000-8000-0000000000d3",
    propertyId: SEED_PROPERTIES.dizengoff.id,
    token: "seedtoken-dizengoff-ended-0003",
  },
} as const;

export const SEED_TENANTS = {
  dana: { id: "00000000-0000-4000-8000-0000000000e1", leaseId: SEED_LEASES.dizengoffActive.id, name: "דנה ישראלי", phone: "050-1234567" },
  roni: { id: "00000000-0000-4000-8000-0000000000e2", leaseId: SEED_LEASES.bialikActive.id, name: "רוני אברהם", phone: "052-2345678" },
  gil: { id: "00000000-0000-4000-8000-0000000000e3", leaseId: SEED_LEASES.dizengoffEnded.id, name: "גיל שמש", phone: "053-3456789" },
} as const;

export const SEED_VENDORS = {
  yossi: { id: "00000000-0000-4000-8000-0000000000f1", name: "יוסי", phone: "050-5550001", trades: ["אינסטלציה"] },
  moti: { id: "00000000-0000-4000-8000-0000000000f2", name: "מוטי", phone: "050-5550002", trades: ["חשמל"] },
  avi: { id: "00000000-0000-4000-8000-0000000000f3", name: "אבי", phone: "050-5550003", trades: ["מזגנים"] },
} as const;

export const SEED_TICKETS = {
  /** The ONLY ticket with status 'new'. Tenant-opened, on the bedek apartment, current lease. */
  newLeak: { id: "00000000-0000-4000-8000-000000000101", leaseId: SEED_LEASES.dizengoffActive.id, status: "new" },
  /** with_vendor (מוטי), on bialik, opened 12 days ago. */
  bialikElectric: { id: "00000000-0000-4000-8000-000000000102", leaseId: SEED_LEASES.bialikActive.id, status: "with_vendor" },
  /** scheduled for today 14:00 (אבי), on bialik. */
  bialikAc: { id: "00000000-0000-4000-8000-000000000103", leaseId: SEED_LEASES.bialikActive.id, status: "scheduled" },
  /** closed, from the ENDED lease on dizengoff: must not show on the current tenant's page. */
  oldClosed: { id: "00000000-0000-4000-8000-000000000104", leaseId: SEED_LEASES.dizengoffEnded.id, status: "closed" },
} as const;

/** Name of the private storage bucket (public = false). */
export const PRIVATE_BUCKET = "private";
