// Fault (ticket) statuses and their Hebrew labels. The class `status status-<value>` colors them (DESIGN.md).
export const TICKET_STATUSES = ["new", "with_vendor", "scheduled", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  new: "חדשה",
  with_vendor: "אצל ספק",
  scheduled: "נקבע מועד",
  closed: "סגורה",
};

export function isTicketStatus(v: unknown): v is TicketStatus {
  return typeof v === "string" && (TICKET_STATUSES as readonly string[]).includes(v);
}
