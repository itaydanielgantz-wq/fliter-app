import Link from "next/link";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { ApartmentPicker } from "@/components/ApartmentPicker";
import { Icon } from "@/components/Icon";
import { requireAppUser } from "@/lib/auth";
import { formatAddress } from "@/lib/properties/address";
import { loadApartmentOptions } from "@/lib/properties/apartment-options-server";
import { daysOpen, isRecurring } from "@/lib/tickets/flags";
import { OPENED_BY_LABELS } from "@/lib/tickets/format";
import { isNeglected } from "@/lib/tickets/stage";
import { isTicketStatus, TICKET_STATUS_LABELS, TICKET_STATUSES, type TicketStatus } from "@/lib/tickets/status";
import { formatIsraelDate } from "@/lib/tenant/format";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "תקלות · פליטר" };

type StatusFilter = "open" | "all" | TicketStatus;
type PropertyRef = { id: string; address: string; city: string; unit: string | null; floor: string | null };
type Row = {
  id: string;
  property_id: string;
  category: string;
  description: string | null;
  status: string;
  opened_by: "tenant" | "staff";
  created_at: string;
  scheduled_at: string | null;
  ticket_events: { at: string }[];
  properties: PropertyRef | PropertyRef[] | null;
  vendors: { name: string } | { name: string }[] | null;
};

const UUID_RE = /^[0-9a-f-]{36}$/i;

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

type View = "table" | "board";

/** Closed faults shown on the board (the most recent ones). */
const BOARD_CLOSED_MAX = 10;

function filterHref(status: StatusFilter, property: string | null, view: View = "table"): string {
  const q = new URLSearchParams();
  if (view === "board") q.set("view", "board");
  else if (status !== "open") q.set("status", status);
  if (property) q.set("property", property);
  const s = q.toString();
  return s ? `/tickets?${s}` : "/tickets";
}

const STATUS_CHIPS: { value: StatusFilter; label: string }[] = [
  { value: "open", label: "פתוחות" },
  ...TICKET_STATUSES.map((s) => ({ value: s as StatusFilter, label: TICKET_STATUS_LABELS[s] })),
  { value: "all", label: "הכל" },
];

// Li's faults: a table (desktop first; under 768px it stacks into cards) or a board with one column per stage.
// The board has no drag and drop on purpose: each stage has its own step (choose a vendor, set the visit),
// so a card opens its fault, where the next step is.
export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const sp = await searchParams;
  const rawStatus = first(sp.status);
  const status: StatusFilter = rawStatus === "all" || isTicketStatus(rawStatus) ? rawStatus : "open";
  const rawProperty = first(sp.property);
  const propertyId = rawProperty && UUID_RE.test(rawProperty) ? rawProperty : null;
  const view: View = first(sp.view) === "board" ? "board" : "table";

  const supabase = await createClient();
  let query = supabase
    .from("tickets")
    .select("id, property_id, category, description, status, opened_by, created_at, scheduled_at, properties!inner(id, address, city, unit, floor), vendors(name), ticket_events(at)")
    .is("properties.archived_at", null)
    .order("created_at", { ascending: false })
    // Only the newest line of each timeline: when something was last done.
    .order("at", { referencedTable: "ticket_events", ascending: false })
    .limit(1, { referencedTable: "ticket_events" });
  if (view === "table") {
    if (status === "open") query = query.neq("status", "closed");
    else if (status !== "all") query = query.eq("status", status);
  }
  if (propertyId) query = query.eq("property_id", propertyId);

  const [{ data: rows }, { data: allRows }, apartments] = await Promise.all([
    query,
    // For the recurring flag: every fault's property, category and date.
    supabase.from("tickets").select("id, property_id, category, created_at"),
    loadApartmentOptions(supabase),
  ]);
  const tickets = (rows ?? []) as Row[];
  const all = (allRows ?? []) as { id: string; property_id: string; category: string; created_at: string }[];
  const byProperty = new Map<string, typeof all>();
  for (const t of all) byProperty.set(t.property_id, [...(byProperty.get(t.property_id) ?? []), t]);
  const now = new Date().toISOString();
  const neglected = (t: Row) => isNeglected(t, t.ticket_events[0]?.at ?? null, new Date(now));
  const columns = TICKET_STATUSES.map((st) => {
    const inColumn = tickets.filter((t) => t.status === st);
    return { status: st, tickets: st === "closed" ? inColumn.slice(0, BOARD_CLOSED_MAX) : inColumn, total: inColumn.length };
  });

  return (
    <AppShell current="/tickets" user={user}>
      <header className="page-header">
        <h1>תקלות</h1>
        <div className="btn-row">
          <Link className="btn btn-primary" href="/tickets/new">
            <Glass kind="action" />
            תקלה חדשה
          </Link>
        </div>
      </header>

      <div className="stack">
        <div className="toolbar">
          <nav aria-label="תצוגה" className="segmented">
            <Link href={filterHref(status, propertyId, "table")} aria-current={view === "table" ? "true" : undefined}>
              <Icon name="table" />
              טבלה
            </Link>
            <Link href={filterHref(status, propertyId, "board")} aria-current={view === "board" ? "true" : undefined}>
              <Icon name="columns" />
              לוח לפי שלבים
            </Link>
          </nav>
        </div>
        {view === "table" ? (
          <nav aria-label="סינון תקלות" className="chip-row">
          {STATUS_CHIPS.map((c) => (
            <Link
              key={c.value}
              className="chip"
              href={filterHref(c.value, propertyId)}
              aria-current={status === c.value ? "true" : undefined}
            >
              {c.label}
            </Link>
          ))}
          </nav>
        ) : null}

        <form method="get" action="/tickets" className="btn-row" style={{ alignItems: "end" }}>
          {view === "board" ? <input type="hidden" name="view" value="board" /> : null}
          {view === "table" && status !== "open" && <input type="hidden" name="status" value={status} />}
          <div className="field picker-field" style={{ marginBlockEnd: 0 }}>
            <label htmlFor="property-filter">דירה</label>
            <ApartmentPicker
              key={propertyId ?? ""}
              id="property-filter"
              name="property"
              apartments={apartments}
              defaultValue={propertyId ?? ""}
              first={{ value: "", label: "כל הדירות" }}
            />
          </div>
          <button type="submit" className="btn btn-secondary">
            <Glass kind="soft" />
            סינון
          </button>
        </form>

        {view === "board" ? (
          <div className="board" role="list" aria-label="תקלות לפי שלבים">
            {columns.map((c) => (
              <section key={c.status} className="board-column" role="listitem" aria-labelledby={`col-${c.status}`}>
                <h2 id={`col-${c.status}`} className="board-column-title">
                  <span className={`status status-${c.status}${c.total ? "" : " is-empty"}`}>{TICKET_STATUS_LABELS[c.status]}</span>
                  <span className="board-count">{c.total}</span>
                </h2>
                {c.tickets.length === 0 ? (
                  <p className="muted board-empty">אין תקלות בשלב הזה</p>
                ) : (
                  <ul className="board-cards">
                    {c.tickets.map((t) => {
                      const p = one(t.properties);
                      const v = one(t.vendors);
                      const recurring = isRecurring(t, byProperty.get(t.property_id) ?? []);
                      return (
                        <li key={t.id}>
                          <Link className="board-card" href={`/tickets/${t.id}`}>
                            <b>{t.category}</b>
                            {t.description ? <span className="board-desc">{t.description}</span> : null}
                            <span className="muted">{p ? formatAddress(p) : ""}</span>
                            <span className="board-meta">
                              <span>{v ? v.name : "בלי ספק"}</span>
                              <span className="ltr">{formatIsraelDate(t.created_at)}</span>
                            </span>
                            {recurring || t.status !== "closed" ? (
                              <span className="status-row">
                                {t.status !== "closed" ? <span className="muted">פתוחה {daysOpen(t.created_at, now)} ימים</span> : null}
                                {neglected(t) && <span className="status status-attention">לא טופלה שבוע</span>}
                          {recurring && <span className="status status-attention">תקלה חוזרת</span>}
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {c.status === "closed" && c.total > c.tickets.length ? (
                  <Link className="board-more" href={filterHref("closed", propertyId)}>
                    לכל {c.total} הסגורות
                  </Link>
                ) : null}
              </section>
            ))}
          </div>
        ) : tickets.length ? (
          <div className="table-wrap">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">מצב</th>
                  <th scope="col">דירה</th>
                  <th scope="col">תחום</th>
                  <th scope="col">תיאור</th>
                  <th scope="col">נפתחה על ידי</th>
                  <th scope="col">ספק</th>
                  <th scope="col">נפתחה</th>
                  <th scope="col">פעולות</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => {
                  const p = one(t.properties);
                  const v = one(t.vendors);
                  const recurring = isRecurring(t, byProperty.get(t.property_id) ?? []);
                  return (
                    <tr key={t.id}>
                      <td data-label="מצב">
                        <span className="status-row">
                          {isTicketStatus(t.status) ? (
                            <span className={`status status-${t.status}`}>{TICKET_STATUS_LABELS[t.status]}</span>
                          ) : (
                            t.status
                          )}
                          {neglected(t) && <span className="status status-attention">לא טופלה שבוע</span>}
                          {recurring && <span className="status status-attention">תקלה חוזרת</span>}
                        </span>
                        {t.status !== "closed" && (
                          <span className="muted" style={{ display: "block" }}>
                            פתוחה {daysOpen(t.created_at, now)} ימים
                          </span>
                        )}
                      </td>
                      <td data-label="דירה">{p ? formatAddress(p) : ""}</td>
                      <td data-label="תחום">{t.category}</td>
                      <td data-label="תיאור">{t.description ?? ""}</td>
                      <td data-label="נפתחה על ידי">{OPENED_BY_LABELS[t.opened_by] ?? ""}</td>
                      <td data-label="ספק">{v ? v.name : <span className="muted">—</span>}</td>
                      <td data-label="נפתחה">
                        <span className="ltr">{formatIsraelDate(t.created_at)}</span>
                      </td>
                      <td data-label="פעולות">
                        <Link className="btn btn-primary" href={`/tickets/${t.id}`}>
                          <Glass kind="action" />
                          פתח תקלה
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">אין תקלות להצגה.</p>
        )}
      </div>
    </AppShell>
  );
}
