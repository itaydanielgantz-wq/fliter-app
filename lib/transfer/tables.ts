/**
 * What moves from one database to another (scripts/move-data.ts), parents before children.
 * Not here: app_users (each database has its own users; see USER_COLUMNS) and tenant_submissions (an hourly counter)
 * and posting_link (each database has its own secret link) and tenant_codes (a tenant chooses a new code)
 * and lease_clauses (copies of what is in the contracts, found again when asked).
 */
export const TABLES = [
  "owners",
  "vendors",
  "properties",
  "leases",
  "lease_tenants",
  "guarantees",
  "lease_documents",
  "property_photos",
  "tickets",
  "ticket_photos",
  "ticket_events",
  "contract_drafts",
  "monthly_targets",
  "yearly_targets",
  "reminders",
  "month_rents",
  "month_rents_removed",
  "listings",
  "promotion_approvals",
  "reels",
] as const;
export type Table = (typeof TABLES)[number];
export const NOT_MOVED = ["app_users", "tenant_submissions", "posting_link", "tenant_codes", "lease_clauses"] as const;

/** Columns that hold a user's id. The id differs between databases, so it is translated by role (tal / li / admin). */
export const USER_COLUMNS: Partial<Record<Table, string>> = {
  ticket_events: "by_user",
  contract_drafts: "created_by",
  monthly_targets: "updated_by",
  yearly_targets: "updated_by",
  reminders: "created_by",
};

export type Row = Record<string, unknown>;
export type AppUserRow = { user_id: string; role: string };

/** The rows with user ids of the target database. A user the target doesn't have stops the move. */
export function translateUsers(table: Table, rows: Row[], source: AppUserRow[], target: AppUserRow[]): Row[] {
  const column = USER_COLUMNS[table];
  if (!column) return rows;
  return rows.map((row) => {
    const id = row[column];
    if (id == null) return row;
    const role = source.find((u) => u.user_id === id)?.role;
    const match = role ? target.filter((u) => u.role === role) : [];
    if (match.length !== 1) throw new Error(`${table}.${column}: no single matching user (role ${role ?? "unknown"}) in the target`);
    return { ...row, [column]: match[0].user_id };
  });
}
