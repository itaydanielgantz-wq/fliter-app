import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { DiaryForm } from "@/components/DiaryForm";
import { Dial } from "@/components/Dial";
import { Icon } from "@/components/Icon";
import { OwnerMessage } from "@/components/OwnerMessage";
import { IncomeFigure } from "@/components/IncomeFigure";
import { PopTile } from "@/components/PopTile";
import { RenewalMessage } from "@/components/RenewalMessage";
import { finishReminder } from "@/app/voice/actions";
import { formatAddress } from "@/lib/properties/address";
import { overdueBefore } from "@/lib/properties/archive";
import { requireAppUser } from "@/lib/auth";
import { attentionItems } from "@/lib/dashboard/attention";
import {
  monthActuals,
  monthStart,
  percentOf,
  TARGET_LINES,
  targetFor,
  type TargetRow,
} from "@/lib/dashboard/target";
import {
  countLabel,
  endedLeases,
  endingDetail,
  faultCounts,
  faultsDetail,
  vacancies,
  vacantBasis,
  vacantDetail,
} from "@/lib/dashboard/tiles";
import { incomeBreakdown, incomeMonths } from "@/lib/dashboard/income";
import { yearProgress, type YearTargetRow } from "@/lib/dashboard/year-target";
import { missingItems } from "@/lib/dashboard/missing";
import { todoList, type Todo } from "@/lib/dashboard/todo";
import {
  monthlyIncome,
  portfolio,
  shortMonth,
  type LeaseForIncome,
} from "@/lib/dashboard/portfolio";
import {
  ASSIGNEE_LABELS,
  ENTRY_KIND_LABELS,
  groupEntries,
  type Assignee,
  type DiaryEntry,
} from "@/lib/diary/entries";
import {
  addDays,
  leaseReminders,
  reminderLabel,
  todayInIsrael,
} from "@/lib/leases/reminders";
import {
  isRenewalStatus,
  RENEWAL_LABELS,
  type RenewalStatus,
} from "@/lib/leases/renewal";
import { ownerApprovalMessage, renewalMessage } from "@/lib/messages/templates";
import { createClient } from "@/lib/supabase/server";
import {
  daysOpen,
  RECURRING_WINDOW_DAYS,
  recurringFaults,
} from "@/lib/tickets/flags";
import { isTicketStatus, TICKET_STATUS_LABELS } from "@/lib/tickets/status";
import { formatShekels, toMoney } from "@/lib/tickets/format";
import { isNeglected } from "@/lib/tickets/stage";
import { isoToIsraelLocal } from "@/lib/tickets/israel-time";
import { waLink } from "@/lib/whatsapp/link";

export const metadata = { title: "לוח בקרה · פליטר" };

/** How many lines "פעילות אחרונה" shows. */
const ACTIVITY_MAX = 5;
/** How many vacant apartments show on Tal's first card; the link above them opens the rest. */
const EMPTY_ROWS = 3;

type PropertyRef = {
  id: string;
  address: string;
  city: string;
  unit: string | null;
  floor: string | null;
};
type Owner = { name: string; phone: string | null };
type OwnedProperty = PropertyRef & { owners: Owner | Owner[] | null };
type TicketRow = {
  id: string;
  category: string;
  description: string | null;
  status: string;
  urgency: string | null;
  estimated_cost: number | string | null;
  scheduled_at: string | null;
  created_at: string;
  property_id: string;
  ticket_events: { at: string; kind: string }[];
  properties: OwnedProperty | OwnedProperty[] | null;
};
type LeaseRow = LeaseForIncome & {
  id: string;
  option_notice_date: string | null;
  renewal_status: RenewalStatus | null;
  properties: PropertyRef | PropertyRef[] | null;
  lease_tenants: { name: string; phone: string | null }[];
};
type PropertyRow = PropertyRef & {
  status: string;
  management_fee: number | string | null;
  management_percent: number | string | null;
  asking_price: number | string | null;
  vacant_since: string | null;
  bedek_end: string | null;
  owners: Owner | Owner[] | null;
};
type RecentRow = {
  id: string;
  category: string;
  created_at: string;
  property_id: string;
  properties: PropertyRef | PropertyRef[] | null;
};
type ReminderProperty = PropertyRef & { archived_at: string | null };
type EntryRow = DiaryEntry & {
  id: string;
  text: string;
  assignee: Assignee | null;
  properties: ReminderProperty | ReminderProperty[] | null;
};
type EventRow = {
  id: string;
  kind: string;
  text: string | null;
  at: string;
  tickets:
    | {
        id: string;
        category: string;
        properties: PropertyRef | PropertyRef[] | null;
      }
    | {
        id: string;
        category: string;
        properties: PropertyRef | PropertyRef[] | null;
      }[]
    | null;
};

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

function apartment(p: PropertyRef | null): string {
  if (!p) return "דירה לא ידועה";
  return formatAddress(p);
}

/** Entry-animation order (`.reveal`, DESIGN.md "Motion"). */
function order(i: number): CSSProperties {
  return { "--i": i } as CSSProperties;
}

function Panel({
  id,
  title,
  index,
  more,
  className,
  count,
  children,
}: {
  id: string;
  title: string;
  index: number;
  more?: { href: string; label: string };
  className?: string;
  /** A small count chip beside the title (outside the heading, so the section's name stays the title). */
  count?: number;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={`card dash-panel reveal${className ? ` ${className}` : ""}`}
      style={order(index)}
      aria-labelledby={`${id}-title`}
    >
      <Glass />
      {/* A long list scrolls in here, so the glass around it stays put. */}
      <div className="dash-panel-scroll">
        <div className="dash-panel-head">
          <h2 id={`${id}-title`} className="card-title">
            {title}
          </h2>
          {count ? (
            <span className="count-chip" aria-hidden="true">
              {count}
            </span>
          ) : null}
          {more ? <Link href={more.href}>{more.label}</Link> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

/** An ISO time → "21/12/2026 14:05" in Israel time. */
function when(iso: string): string {
  const local = isoToIsraelLocal(iso); // YYYY-MM-DDTHH:mm
  const [d, t] = local.split("T");
  return `${d.split("-").reverse().join("/")} ${t}`;
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="muted" style={{ margin: 0 }}>
      {children}
    </p>
  );
}

/** One line of "ממה מורכב הסכום". */
function PartRow({
  title,
  note,
  count,
  total,
}: {
  title: string;
  note?: string;
  count: number;
  total: number | null;
}) {
  return (
    <li>
      <div className="dash-item-main">
        <b>{title}</b>
        <span className="muted">
          {count === 1 ? "חוזה אחד" : `${count} חוזים`}
          {note ? ` · ${note}` : ""}
        </span>
      </div>
      {total === null ? null : <b className="ltr">{formatShekels(total)}</b>}
    </li>
  );
}

/** "2026-12" → "דצמבר 2026". */
function monthYear(month: string): string {
  return new Intl.DateTimeFormat("he-IL", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-15T12:00:00Z`));
}

// The dashboard (לוח בקרה): Li's portfolio at a glance (occupancy, income, leases ending, faults), then what needs her today.
export default async function HomePage() {
  const user = await requireAppUser();
  const isTal = user.role === "tal";

  // RLS client (signed-in app user).
  const supabase = await createClient();
  const [{ data: ticketRows }, { data: leaseRows }, { data: propertyRows }] =
    await Promise.all([
      supabase
        .from("tickets")
        .select(
          "id, category, description, status, urgency, estimated_cost, scheduled_at, created_at, property_id, properties!inner(id, address, city, unit, floor, owners(name, phone)), ticket_events(at, kind)",
        )
        .is("properties.archived_at", null)
        .neq("status", "closed")
        .order("created_at", { ascending: false })
        .order("at", { referencedTable: "ticket_events", ascending: false })
        .limit(1, { referencedTable: "ticket_events" }),
      supabase
        .from("leases")
        .select(
          "id, property_id, start_date, end_date, rent, option_notice_date, status, renewal_status, properties(id, address, city, unit, floor), lease_tenants(name, phone)",
        ),
      supabase
        .from("properties")
        .select(
          "id, address, city, unit, floor, status, management_fee, management_percent, asking_price, vacant_since, bedek_end, owners(name, phone)",
        )
        .is("archived_at", null)
        .order("address"),
    ]);
  const { data: eventRows } = await supabase
    .from("ticket_events")
    .select(
      "id, kind, text, at, tickets!inner(id, category, properties!inner(id, address, city, unit, floor))",
    )
    .is("tickets.properties.archived_at", null)
    .order("at", { ascending: false })
    .limit(ACTIVITY_MAX);

  const today = todayInIsrael();
  // Tal's screen adds the month's target; the faults of the last half year show which ones keep coming back.
  const [
    { data: recentRows },
    { data: reminderRows },
    { data: targetRows },
    { data: closedRows },
    { data: savedMonths },
    { data: lastMonthRows },
    { count: vendorCount },
    { data: yearRows },
    { count: archiveOver },
  ] = await Promise.all([
    supabase
      .from("tickets")
      .select(
        "id, category, created_at, property_id, properties!inner(id, address, city, unit, floor)",
      )
      .is("properties.archived_at", null)
      .gte("created_at", addDays(today, -2 * RECURRING_WINDOW_DAYS)),
    supabase
      .from("reminders")
      .select(
        "id, text, kind, due_date, due_time, assignee, properties(id, address, city, unit, floor, archived_at)",
      )
      .is("done_at", null),
    supabase
      .from("monthly_targets")
      .select("month, rent, management, commission"),
    isTal
      ? supabase
          .from("tickets")
          .select("closed_at, commission")
          .eq("status", "closed")
          .not("commission", "is", null)
          .gte("closed_at", addDays(monthStart(today), -1))
      : { data: null },
    // Records this month's rents and returns the total of each month that was recorded.
    supabase.rpc("record_month_income"),
    supabase
      .from("month_rents")
      .select("property_id, rent, properties(id, address, city, unit, floor)")
      .eq("month", monthStart(addDays(monthStart(today), -1))),
    supabase.from("vendors").select("id", { count: "exact", head: true }),
    supabase.from("yearly_targets").select("year, rent"),
    // Archived apartments whose seven years are over: only the admin can delete them, so only the admin is reminded.
    user.isAdmin
      ? supabase.from("properties").select("id", { count: "exact", head: true }).lt("archived_at", overdueBefore(today))
      : { count: 0 },
  ]);
  const recurring = recurringFaults(
    (recentRows ?? []) as RecentRow[],
    new Date(),
  );
  const now = new Date().toISOString();
  const open = (ticketRows ?? []) as TicketRow[];
  const leases = ((leaseRows ?? []) as LeaseRow[]).map((l) => ({
    ...l,
    renewal_status: isRenewalStatus(l.renewal_status) ? l.renewal_status : null,
  }));
  const properties = (propertyRows ?? []) as PropertyRow[];

  // Portfolio
  const income = monthlyIncome(leases, today);
  const stats = portfolio(
    properties,
    leases,
    open.map((t) => t.property_id),
    today,
  );
  const rentedOnly = Math.max(0, stats.occupied - stats.ending);
  const { months, since } = incomeMonths(savedMonths ?? [], income, today);
  const peak = Math.max(1, ...months.map((m) => m.total ?? 0));
  const made = incomeBreakdown(leases, today, lastMonthRows ?? []);

  const year = yearProgress(savedMonths ?? [], income, (yearRows ?? []) as YearTargetRow[], today);

  const diary = groupEntries(
    ((reminderRows ?? []) as EntryRow[]).filter((e) => !one(e.properties)?.archived_at),
    today,
  );
  const missing = missingItems({
    apartments: properties.map((p) => ({
      ...p,
      owner: one(p.owners),
      tenants: leases
        .filter((l) => l.property_id === p.id && l.status === "active")
        .flatMap((l) => l.lease_tenants),
    })),
    // A count that didn't load is not a gap.
    vendors: vendorCount ?? 1,
    hasTarget: (targetRows ?? []).length > 0,
  });
  const target = targetFor((targetRows ?? []) as TargetRow[], today);
  const actuals = monthActuals({
    rent: income,
    properties: properties.map((p) => ({
      ...p,
      rent: leases.find((l) => l.property_id === p.id && l.status === "active")?.rent ?? null,
    })),
    closed: closedRows ?? [],
    today,
  });

  // Faults
  const awaitingOwner = open.filter((t) => t.status === "awaiting_owner");
  const neglected = open.filter((t) =>
    isNeglected(t, t.ticket_events[0]?.at ?? null, new Date(now)),
  );
  // What needs attention: it opens the lists in the tiles and gives their red lights.
  const attention = attentionItems(
    open,
    awaitingOwner,
    leases,
    today,
    new Date(),
    neglected,
  );
  const faultAlerts = new Map<string, ReactNode>();
  const leaseAlerts = new Map<string, string>();
  for (const a of attention) {
    if (a.kind === "renewal") leaseAlerts.set(a.lease.id, a.reason);
    else if (a.kind === "stale")
      faultAlerts.set(a.fault.id, `חדשה בלי טיפול כבר ${a.hours} שעות`);
    else if (a.kind === "neglected")
      faultAlerts.set(a.fault.id, "לא טופלה שבוע");
    else
      faultAlerts.set(
        a.fault.id,
        <>
          מחכה לבעל הדירה,{" "}
          <span className="ltr">
            {formatShekels(toMoney(a.fault.estimated_cost)!)}
          </span>
        </>,
      );
  }

  // The faults tile: urgent first, then the ones with an alert, then the longest open.
  const isUrgent = (t: TicketRow) => t.urgency === "urgent";
  const rank = (t: TicketRow) =>
    isUrgent(t) ? 0 : faultAlerts.has(t.id) || t.status === "new" ? 1 : 2;
  const faults = [...open].sort(
    (a, b) => rank(a) - rank(b) || a.created_at.localeCompare(b.created_at),
  );

  // Leases ending (and option notices), one row per lease, soonest first
  const ending = leases
    .map((lease) => ({ lease, reminders: leaseReminders(lease, today) }))
    .filter((l) => l.reminders.length > 0)
    .sort(
      (a, b) =>
        Math.min(...a.reminders.map((r) => r.daysLeft)) -
        Math.min(...b.reminders.map((r) => r.daysLeft)),
    );

  // Leases whose end has passed without a renewal or an ending: they come first in that tile.
  const ended = endedLeases(leases, today);

  // "לטפל היום": one list of actions, the most pressing first.
  // On Tal's screen the owner approvals have a card of their own, so they are not repeated in the list.
  const isApproval = (t: TicketRow) => isTal && t.status === "awaiting_owner";
  const approvals = [...awaitingOwner].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const todo = todoList({
    faults: open.filter((t) => !isApproval(t)),
    attention: attention.filter((a) => a.kind === "renewal" || !isApproval(a.fault)),
    ended,
    diary,
    today,
  });
  const daysToEnd = ending.flatMap((l) =>
    l.reminders.filter((r) => r.kind !== "option").map((r) => r.daysLeft),
  );

  // Apartments looking for tenants: how long each stands empty, and the rent that doesn't come in
  const vacant = vacancies(properties, leases, today);

  const occupancy = stats.total
    ? Math.round((stats.occupied / stats.total) * 100)
    : 0;
  const events = (eventRows ?? []) as EventRow[];

  const donut = [
    { label: "מושכרות, חוזה בתוקף", count: rentedOnly, cls: "tone-rented" },
    {
      label: "מושכרות, לקראת סיום חוזה",
      count: stats.ending,
      cls: "tone-ending",
    },
    { label: "פנויות", count: stats.vacant, cls: "tone-vacant" },
  ];
  const todayLabel = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  const timeLabel = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
  /** The approval message to the owner, ready in WhatsApp, until it was opened once. Then the step left is on the fault. */
  const ownerMessage = (t: TicketRow) => {
    const p = one(t.properties);
    const owner = one(p?.owners ?? null);
    const cost = toMoney(t.estimated_cost);
    if (t.status !== "awaiting_owner" || t.ticket_events[0]?.kind === "owner_message" || !p || !owner || cost === null) return null;
    const href = waLink(
      owner.phone ?? "",
      ownerApprovalMessage({ ownerName: owner.name, address: formatAddress(p), description: t.description || t.category, estimatedCost: cost }),
    );
    return href ? <OwnerMessage ticketId={t.id} name={owner.name} href={href} /> : null;
  };

  const faultRow = (t: TicketRow, label: ReactNode, alert: boolean, action?: ReactNode) => (
    <li key={t.id}>
      <span className="work-icon" aria-hidden="true">
        <Icon name="wrench" />
      </span>
      <div className="dash-item-main">
        <b>{apartment(one(t.properties))}</b>
        <span className="muted">
          {t.category}
          {t.description ? `: ${t.description}` : ""}
          {` · פתוחה ${countLabel(daysOpen(t.created_at, now))}`}
        </span>
      </div>
      <span className={`status ${alert ? "status-attention" : "status-todo"}`}>
        {label}
      </span>
      {action ?? (
        <Link className="btn btn-primary btn-sm" href={`/tickets/${t.id}`}>
          <Glass kind="action" />
          לטפל
        </Link>
      )}
    </li>
  );

  const entryRow = (e: EntryRow) => {
    const p = one(e.properties);
    const day = e.due_date?.split("-").reverse().join("/");
    const late = e.due_date !== null && e.due_date < today;
    const time = e.due_time?.slice(0, 5);
    return (
      <li key={e.id}>
        <span className="work-icon" aria-hidden="true">
          <Icon name={e.kind === "task" ? "check" : "calendar"} />
        </span>
        <div className="dash-item-main">
          <b>{e.text}</b>
          <span className="muted">
            {ENTRY_KIND_LABELS[e.kind]} ·{" "}
            {e.assignee ? ASSIGNEE_LABELS[e.assignee] : "לי וטל"}
            {p ? (
              <>
                {" · "}
                <Link href={`/properties/${p.id}`}>{apartment(p)}</Link>
              </>
            ) : null}
          </span>
        </div>
        <span className={`status ${late ? "status-attention" : "status-todo"}`}>
          {late ? "היה ל-" : null}
          {e.due_date === today ? "היום" : null}
          {day && e.due_date !== today ? (
            <span className="ltr">{day}</span>
          ) : null}
          {day ? null : "בלי תאריך"}
          {time ? (
            <>
              {" בשעה "}
              <span className="ltr">{time}</span>
            </>
          ) : null}
        </span>
        <form action={finishReminder}>
          <input type="hidden" name="id" value={e.id} />
          <button type="submit" className="btn btn-primary btn-sm">
            <Glass kind="action" />
            בוצע
          </button>
        </form>
      </li>
    );
  };

  const faultLabel = (t: TicketRow): ReactNode => {
    if (faultAlerts.has(t.id)) return faultAlerts.get(t.id);
    if (isUrgent(t)) return "דחופה";
    return isTicketStatus(t.status) ? TICKET_STATUS_LABELS[t.status] : t.status;
  };
  const needsAttention = (t: TicketRow) =>
    isUrgent(t) || faultAlerts.has(t.id) || t.status === "new";

  /** The renewal message to the tenant, or the apartment card when there is nobody to write to. */
  const renewalAction = (lease: (typeof leases)[number], card: string | null) => {
    const p = one(lease.properties);
    // The message asks about renewing, so only while the tenant has not answered.
    const asks = !lease.renewal_status || lease.renewal_status === "asked";
    const message =
      p && lease.end_date && asks
        ? lease.lease_tenants
            .map((t) => ({
              name: t.name,
              href: waLink(
                t.phone ?? "",
                renewalMessage({
                  tenantName: t.name.split(" ")[0],
                  address: p.address,
                  unit: p.unit,
                  city: p.city,
                  endDate: lease.end_date!.split("-").reverse().join("/"),
                }),
              ),
            }))
            .find((t) => t.href !== null)
        : undefined;
    if (message?.href) return <RenewalMessage leaseId={lease.id} name={message.name} href={message.href} />;
    return card ? (
      <Link className="btn btn-primary btn-sm" href={card}>
        <Glass kind="action" />
        לכרטיס הדירה
      </Link>
    ) : null;
  };

  const leaseRow = (lease: (typeof leases)[number], detail: string, status: ReactNode, action: ReactNode) => {
    const p = one(lease.properties);
    return (
      <li key={lease.id}>
        <span className="work-icon" aria-hidden="true">
          <Icon name="building" />
        </span>
        <div className="dash-item-main">
          <b>{p ? <Link href={`/properties/${p.id}`}>{apartment(p)}</Link> : apartment(p)}</b>
          <span className="muted">{detail}</span>
        </div>
        <span className="status status-attention">{status}</span>
        {action}
      </li>
    );
  };

  /** One row of "לטפל היום": what it is, why it is here, and one button. */
  const todoRow = (row: Todo<TicketRow, (typeof leases)[number], EntryRow>) => {
    if (row.kind === "entry") return entryRow(row.entry);
    if (row.kind === "ended") {
      const p = one(row.lease.properties);
      return leaseRow(
        row.lease,
        "צריך לחדש או לסיים את החוזה",
        `הסתיים לפני ${countLabel(row.days)}`,
        p ? (
          <Link className="btn btn-primary btn-sm" href={`/properties/${p.id}/end`}>
            <Glass kind="action" />
            לטפל
          </Link>
        ) : null,
      );
    }
    if (row.kind === "renewal") {
      const p = one(row.lease.properties);
      return leaseRow(
        row.lease,
        `החוזה מסתיים ${row.daysLeft === 0 ? "היום" : row.daysLeft === 1 ? "מחר" : `בעוד ${countLabel(row.daysLeft)}`}`,
        row.reason,
        renewalAction(row.lease, p ? `/properties/${p.id}#renewal` : null),
      );
    }
    const t = row.fault;
    if (row.why === "visit")
      return faultRow(
        t,
        <>
          ביקור היום בשעה <span className="ltr">{row.at}</span>
        </>,
        false,
      );
    const label = row.why === "urgent" ? "תקלה דחופה" : row.why === "new" ? "תקלה חדשה" : faultAlerts.get(t.id);
    return faultRow(t, label, true, ownerMessage(t));
  };

  /** A vacant apartment: how long, how much, and the next step. */
  const vacantRow = ({
    property: p,
    days,
    rent,
  }: (typeof vacant.rows)[number]) => (
    <li key={p.id}>
      <div className="dash-item-main">
        <b>
          <Link href={`/properties/${p.id}`}>
            {apartment(p)}
          </Link>
        </b>
        <span className="muted">
          {rent === null ? (
            "חסר שכר מבוקש"
          ) : (
            <>
              <span className="ltr">{formatShekels(rent)}</span>{" "}
              בחודש
            </>
          )}
        </span>
      </div>
      <span className="status status-vacant">
        {days === null
          ? "חסר תאריך פינוי"
          : days === 0
            ? "התפנתה היום"
            : `ריקה ${countLabel(days)}`}
      </span>
      {days === null || rent === null ? (
        <Link
          className="btn btn-primary btn-sm"
          href={`/properties/${p.id}/edit`}
        >
          <Glass kind="action" />
          השלמת פרטים
        </Link>
      ) : (
        <Link className="btn btn-primary btn-sm" href="/publishing">
          <Glass kind="action" />
          לפרסום
        </Link>
      )}
    </li>
  );

  // Li's screen opens with it. Tal's opens with the target and the work, and it comes after them.
  const hero = (
    <section
      id="home-chart"
      className="hero reveal"
      style={order(0)}
      aria-labelledby="home-chart-title"
    >
      <Glass />
      <div className="hero-head">
        <h2 id="home-chart-title" className="hero-title">
          הכנסה צפויה לפי חודש
        </h2>
        <div className="hero-legend" aria-hidden="true">
          <span>
            <i className="legend-dot legend-dot-current" /> החודש
          </span>
          {since ? (
            <span>
              <i className="legend-dot" /> חודשים קודמים
            </span>
          ) : null}
        </div>
      </div>
      <div className="hero-body">
        <div className="hero-kpis dash-kpis">
          <IncomeFigure
            amount={formatShekels(income)}
            basis={`לפי ${made.counted.count} מתוך ${made.active} חוזים פעילים`}
          >
            <ul className="dash-list">
              <PartRow
                title="חוזים שבתוקף היום"
                count={made.counted.count}
                total={made.counted.total}
              />
              {made.ended.count > 0 ? (
                <PartRow
                  title="הסתיימו ועוד לא חודשו"
                  note="לא נספרים בסכום"
                  {...made.ended}
                />
              ) : null}
              {made.future.count > 0 ? (
                <PartRow
                  title="עוד לא התחילו"
                  note="לא נספרים בסכום"
                  {...made.future}
                />
              ) : null}
              {made.noRent > 0 ? (
                <PartRow
                  title="בלי שכר דירה רשום"
                  note="לא נספרים בסכום"
                  count={made.noRent}
                  total={null}
                />
              ) : null}
            </ul>
            <h3 className="income-changes">מה השתנה מהחודש שעבר</h3>
            {made.changes === null ? (
              <Empty>
                אין סיכום של החודש שעבר. מה נוסף ומה ירד יופיע כאן מהחודש הבא.
              </Empty>
            ) : made.changes.length === 0 ? (
              <Empty>אין שינוי מהחודש שעבר</Empty>
            ) : (
              <ul className="dash-list">
                {made.changes.map((c) => {
                  const p = properties.find((x) => x.id === c.property_id) ?? one(lastMonthRows?.find((r) => r.property_id === c.property_id)?.properties ?? null);
                  return (
                    <li key={c.property_id}>
                      <div className="dash-item-main">
                        <b>
                          <Link href={`/properties/${c.property_id}`}>
                            {apartment(p ?? null)}
                          </Link>
                        </b>
                        <span className="muted">
                          {c.from === null
                            ? "נוספה"
                            : c.to === null
                              ? "ירדה"
                              : "השכר השתנה"}
                        </span>
                      </div>
                      <b className="ltr">
                        {(c.to ?? 0) > (c.from ?? 0) ? "+" : "-"}
                        {formatShekels(Math.abs((c.to ?? 0) - (c.from ?? 0)))}
                      </b>
                    </li>
                  );
                })}
              </ul>
            )}
          </IncomeFigure>
          <p className="muted income-since">
            {since
              ? `ההיסטוריה נשמרת מאז ${monthYear(since)}`
              : "ההיסטוריה נבנית מהחודש"}
          </p>
          <div className="year-target" role="group" aria-label={`יעד שנתי ${year.year}`}>
            <b>יעד שנתי {year.year}</b>
            {year.goal === null ? (
              <span className="muted">עוד לא נקבע יעד</span>
            ) : (
              <span className="muted">
                <span className="ltr">{formatShekels(year.made)}</span> מתוך{" "}
                <span className="ltr">{formatShekels(year.goal)}</span>
                {year.from !== year.year ? ` (היעד של ${year.from})` : ""}
              </span>
            )}
            <Link
              className="btn btn-primary btn-sm"
              href="/target#year"
              aria-label={year.goal === null ? "קביעת יעד שנתי" : "עדכון היעד השנתי"}
            >
              <Glass kind="action" />
              {year.goal === null ? "קביעת יעד" : "עדכון היעד"}
            </Link>
            {year.goal === null ? null : (
              <>
                <span className="target-track" aria-hidden="true">
                  <span style={{ inlineSize: `${Math.min(100, year.percent ?? 0)}%` }} />
                </span>
                <b className="year-left">
                  <span className="ltr">{year.percent}%</span>
                  {year.left ? (
                    <>
                      {" · חסרים "}
                      <span className="ltr">{formatShekels(year.left)}</span>
                    </>
                  ) : (
                    " · הגענו ליעד"
                  )}
                </b>
              </>
            )}
          </div>
        </div>
        <ol
          className="income-chart bar-chart"
          aria-label="הכנסה צפויה לפי חודש"
        >
          {months.map((m) => {
            const share = m.total
              ? Math.max(3, Math.round((m.total / peak) * 100))
              : 0;
            return (
              <li
                key={m.month}
                className={
                  m.current ? "is-current" : m.total === null ? "is-empty" : undefined
                }
              >
                <span className="bar-track" aria-hidden="true">
                  <span className="bar" style={{ blockSize: `${share}%` }}>
                    {m.current ? (
                      <span
                        className={`bar-tag ltr${since ? "" : " bar-tag-first"}`}
                      >
                        {formatShekels(income)}
                      </span>
                    ) : null}
                  </span>
                </span>
                <span className="income-month">{shortMonth(m.month)}</span>
                <span className="visually-hidden">
                  {m.total === null ? "אין נתון" : formatShekels(m.total)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );

  return (
    <AppShell current="/" user={user}>
      <header className="page-header dash-header">
        <div>
          <p className="eyebrow" aria-hidden="true">
            פליטר / לוח בקרה
          </p>
          <h1>לוח בקרה</h1>
          <p className="muted dash-date">
            {todayLabel} · <span className="ltr mono">{timeLabel}</span>
          </p>
        </div>
      </header>

      <div className={isTal ? "dash dash-tal" : "dash"}>
        {isTal ? (
          <div className="dash-top">
            <Panel
              id="home-empty"
              title="דירות פנויות"
              index={0}
              count={vacant.rows.length}
              more={{
                href: "/properties?status=vacant",
                label:
                  vacant.rows.length > EMPTY_ROWS
                    ? `לכל ${vacant.rows.length} הדירות הפנויות`
                    : "לכל הדירות הפנויות",
              }}
            >
              {vacant.rows.length === 0 ? (
                <Empty>כל הדירות מושכרות</Empty>
              ) : (
                <>
                  <p className="empty-rent">
                    <b className="empty-amount ltr">
                      {vacant.priced > 0 ? formatShekels(vacant.total) : "?"}
                    </b>
                    <span>עומדים ריקים בכל חודש</span>
                    <span className="muted empty-basis">
                      {vacantBasis(vacant)}
                    </span>
                  </p>
                  <ul className="dash-list">
                    {vacant.rows.slice(0, EMPTY_ROWS).map(vacantRow)}
                  </ul>
                </>
              )}
            </Panel>
            <Panel
              id="home-target"
              title="יעד מול ביצוע החודש"
              index={0}
              className="dash-target"
            >
              <ul className="target-list">
                {TARGET_LINES.map((l) => {
                  const goal = target ? toMoney(target.row[l.key]) : null;
                  const percent = percentOf(actuals[l.key], goal);
                  return (
                    <li key={l.key}>
                      <span className="kpi-label">{l.label}</span>
                      <b className="target-value ltr">
                        {formatShekels(actuals[l.key])}
                      </b>
                      {goal === null ? null : (
                        <span className="target-track" aria-hidden="true">
                          <span
                            style={{
                              inlineSize: `${Math.min(100, percent ?? 0)}%`,
                            }}
                          />
                        </span>
                      )}
                      <span className="muted">
                        {goal === null ? (
                          "עוד לא נקבע יעד"
                        ) : (
                          <>
                            {percent === null ? null : (
                              <>
                                <b className="ltr">{percent}%</b>{" "}
                              </>
                            )}
                            מתוך יעד של{" "}
                            <span className="ltr">{formatShekels(goal)}</span>
                          </>
                        )}
                      </span>
                      <span
                        className={`muted${l.key === "management" && actuals.feesMissing > 0 ? "" : " target-hint"}`}
                      >
                        {l.key === "management" && actuals.feesMissing > 0
                          ? actuals.feesMissing === 1
                            ? "בדירה מושכרת אחת עוד לא הוזנו דמי ניהול"
                            : `ב-${actuals.feesMissing} דירות מושכרות עוד לא הוזנו דמי ניהול`
                          : l.hint}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="target-foot">
                {target?.carried ? (
                  <span className="muted">
                    היעד מחודש {shortMonth(target.row.month.slice(0, 7))}
                  </span>
                ) : null}
                <Link className="btn btn-primary btn-sm" href="/target">
                  <Glass kind="action" />
                  {target ? "עדכון היעד" : "קביעת יעד"}
                </Link>
              </div>
            </Panel>
            {approvals.length > 0 ? (
              <Panel
                id="home-approvals"
                title="מחכים לאישור בעל הדירה"
                index={1}
                count={approvals.length}
              >
                <ul className="dash-list">
                  {approvals.map((t) =>
                    faultRow(t, faultLabel(t), true, ownerMessage(t)),
                  )}
                </ul>
              </Panel>
            ) : null}
          </div>
        ) : null}

        <div className="dash-cols">
          <div className="dash-tiles reveal" style={order(1)}>
            <PopTile
              id="home-faults"
              title="תקלות"
              detail={faultsDetail(open, new Date(now))}
              count={faults.length}
              alert={faults.some(needsAttention)}
            >
              <Link className="pop-all" href="/tickets">לכל התקלות</Link>
              {faults.length === 0 ? (
                <Empty>אין תקלות פתוחות</Empty>
              ) : (
                <>
                  <p className="muted tile-counts">
                    {faultCounts(open)
                      .map((c) => `${TICKET_STATUS_LABELS[c.status]}:\u00a0${c.count}`)
                      .join(" · ")}
                  </p>
                  <ul className="dash-list">
                    {faults.map((t) =>
                      faultRow(t, faultLabel(t), needsAttention(t)),
                    )}
                  </ul>
                </>
              )}
            </PopTile>

            <PopTile
              id="home-ending"
              title="דירות לפני סיום חוזה"
              detail={endingDetail(daysToEnd, ended.length)}
              count={ended.length + ending.length}
              alert={
                ended.length > 0 ||
                ending.some(
                  (l) =>
                    leaseAlerts.has(l.lease.id) ||
                    l.reminders.some((r) => r.overdue),
                )
              }
            >
              <Link className="pop-all" href="/properties?reminders=1">לכל התזכורות</Link>
              {ended.length + ending.length === 0 ? (
                <Empty>אין חוזים שמסתיימים בקרוב</Empty>
              ) : (
                <ul className="dash-list">
                  {ended.map(({ lease, days }) => {
                    const p = one(lease.properties);
                    return (
                      <li key={lease.id}>
                        <div className="dash-item-main">
                          <b>
                            {p ? (
                              <Link href={`/properties/${p.id}`}>
                                {apartment(p)}
                              </Link>
                            ) : (
                              apartment(p)
                            )}
                          </b>
                          <span className="muted">
                            צריך לחדש או לסיים
                          </span>
                        </div>
                        <span className="status status-attention">
                          החוזה הסתיים לפני {countLabel(days)}
                        </span>
                        {p ? (
                          <Link
                            className="btn btn-primary btn-sm"
                            href={`/properties/${p.id}/end`}
                          >
                            <Glass kind="action" />
                            לחידוש או לסיום
                          </Link>
                        ) : null}
                      </li>
                    );
                  })}
                  {ending.map(({ lease, reminders }) => {
                    const p = one(lease.properties);
                    const rent = toMoney(lease.rent);
                    const alert = leaseAlerts.get(lease.id);
                    const card = p
                      ? `/properties/${p.id}${alert ? "#renewal" : ""}`
                      : null;
                    return (
                      <li key={lease.id}>
                        <div className="dash-item-main">
                          <b>
                            {card ? (
                              <Link href={card}>{apartment(p)}</Link>
                            ) : (
                              apartment(p)
                            )}
                          </b>
                          <span className="muted">
                            {rent ? (
                              <span className="ltr">
                                {formatShekels(rent)}
                              </span>
                            ) : null}
                          </span>
                        </div>
                        {renewalAction(lease, card)}
                        <span className="status-row">
                          {reminders.map((r) => (
                            <span
                              key={r.kind}
                              className={`status ${r.overdue ? "status-reminder-overdue" : "status-reminder"}`}
                            >
                              {reminderLabel(r)}
                            </span>
                          ))}
                          {alert ? (
                            <span className="status status-attention">
                              {alert}
                            </span>
                          ) : lease.renewal_status ? (
                            <span
                              className={`status status-renewal-${lease.renewal_status}`}
                            >
                              {RENEWAL_LABELS[lease.renewal_status]}
                            </span>
                          ) : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {ending.length > 0 ? (
                <p className="muted tile-counts">
                  ההודעה לדייר נפתחת בוואטסאפ, ואתם שולחים.
                </p>
              ) : null}
            </PopTile>

            {isTal ? null : (
              <PopTile
                id="home-vacant"
                title="דירות פנויות"
                detail={vacantDetail(vacant)}
                count={vacant.rows.length}
                alert={vacant.rows.length > 0}
              >
                <Link className="pop-all" href="/properties?status=vacant">לכל הדירות הפנויות</Link>
                {vacant.rows.length === 0 ? (
                  <Empty>כל הדירות מושכרות</Empty>
                ) : (
                  <ul className="dash-list">
                    {vacant.rows.map(vacantRow)}
                  </ul>
                )}
              </PopTile>
            )}
          </div>
          <div className="dash-col dash-col-money">
            {hero}
            {missing.length > 0 ? (
              <PopTile
                id="home-missing"
                title="מה חסר"
                detail={`${missing
                  .slice(0, 3)
                  .map((m) => m.label)
                  .join(", ")}${missing.length > 3 ? ` ועוד ${missing.length - 3}` : ""}`}
                count={missing.length}
              >
                <p className="muted tile-counts">
                  כל שורה נעלמת כשמשלימים אותה.
                </p>
                <ul className="dash-list">
                  {missing.map((m) => (
                    <li key={m.key}>
                      <div className="dash-item-main">
                        <b>{m.label}</b>
                        <span className="muted">{m.detail}</span>
                      </div>
                      <Link className="btn btn-primary btn-sm" href={m.href}>
                        <Glass kind="action" />
                        להשלמה
                      </Link>
                    </li>
                  ))}
                </ul>
              </PopTile>
            ) : null}
            {recurring.length > 0 ? (
              <Panel
                id="home-recurring"
                title="תקלות חוזרות"
                index={4}
                count={recurring.length}
              >
                <ul className="dash-list">
                {recurring.map(({ last, count }) => (
                  <li key={last.id}>
                    <div className="dash-item-main">
                      <b>{apartment(one(last.properties))}</b>
                      <span className="muted">{last.category}</span>
                    </div>
                    <span className="status status-attention">
                      {count} פעמים ב-{RECURRING_WINDOW_DAYS} יום
                    </span>
                    <Link
                      className="btn btn-primary btn-sm"
                      href={`/tickets/${last.id}`}
                    >
                      <Glass kind="action" />
                      לתקלה האחרונה
                    </Link>
                  </li>
                ))}
              </ul>
              </Panel>
            ) : null}
          </div>
          <div className="dash-col dash-col-work">
            <Panel
              id="home-todo"
              title="לטפל היום"
              index={2}
              count={todo.count}
            >
              <DiaryForm today={today} />
              {archiveOver ? (
                <div className="notice btn-row" style={{ alignItems: "center" }}>
                  <span>
                    {archiveOver === 1 ? "דירה אחת נמצאת" : `${archiveOver} דירות נמצאות`} בארכיון יותר מ-7 שנים. אפשר להחליט אם למחוק.
                  </span>
                  <Link className="btn btn-primary btn-sm" href="/properties/archive">
                    <Glass kind="action" />
                    לארכיון
                  </Link>
                </div>
              ) : null}
              {todo.count === 0 ? (
                <Empty>הכול טופל. אין משהו שמחכה היום.</Empty>
              ) : null}
              {todo.urgent.length > 0 ? (
                <div className="diary-group">
                  <h3>דחוף ולא טופל</h3>
                  <ul className="dash-list">{todo.urgent.map(todoRow)}</ul>
                </div>
              ) : null}
              {todo.today.length > 0 ? (
                <div className="diary-group">
                  <h3>היום</h3>
                  <ul className="dash-list">{todo.today.map(todoRow)}</ul>
                </div>
              ) : null}
              {todo.waiting.length > 0 ? (
                <div className="diary-group">
                  <h3>מחכה לטיפול</h3>
                  <ul className="dash-list">{todo.waiting.map(todoRow)}</ul>
                  {todo.moreLeases > 0 ? (
                    <Link href="/properties?reminders=1">
                      {todo.moreLeases === 1
                        ? "ועוד חוזה אחד שמסתיים בקרוב"
                        : `ועוד ${todo.moreLeases} חוזים שמסתיימים בקרוב`}
                    </Link>
                  ) : null}
                </div>
              ) : null}
              {diary.later.length > 0 ? (
                <div className="diary-group">
                  <h3>בהמשך</h3>
                  <ul className="dash-list">{diary.later.map(entryRow)}</ul>
                </div>
              ) : null}
            </Panel>
          </div>
          <div className="dash-col dash-col-portfolio">
            <Panel
              id="home-portfolio"
              title={
                stats.total === 1
                  ? "התיק שלך: דירה אחת"
                  : `התיק שלך: ${stats.total} דירות`
              }
              index={3}
              more={{ href: "/properties", label: "לכל הדירות" }}
            >
              <div className="portfolio-body">
                <Dial
                  rented={rentedOnly}
                  ending={stats.occupied - rentedOnly}
                  total={stats.total}
                  label={`${occupancy}% תפוסה: ${rentedOnly} מושכרות עם חוזה בתוקף, ${stats.ending} מושכרות לקראת סיום חוזה, ${stats.vacant} פנויות`}
                />
                <p className="dial-foot">
                  <b>{stats.occupied}</b> מתוך {stats.total} דירות מושכרות
                </p>
                <ul className="donut-legend">
                  {donut.map((d) => (
                    <li key={d.label}>
                      <span className={`kpi-dot ${d.cls}`} aria-hidden="true" />
                      {d.label}
                      <b>{d.count}</b>
                    </li>
                  ))}
                </ul>
              </div>
            </Panel>
            <Panel id="home-activity" title="פעילות אחרונה" index={5}>
              {events.length === 0 ? (
                <Empty>עוד אין פעילות</Empty>
              ) : (
                <ol className="timeline">
                  {events.map((e) => {
                    const t = one(e.tickets);
                    return (
                      <li key={e.id}>
                        <span className="timeline-dot" aria-hidden="true" />
                        <div className="dash-item-main">
                          <span>
                            {e.text ?? e.kind}
                            {t ? (
                              <>
                                {" · "}
                                <Link href={`/tickets/${t.id}`}>
                                  {t.category}
                                </Link>
                              </>
                            ) : null}
                          </span>
                          <span className="muted">
                            {t ? `${apartment(one(t.properties))} · ` : ""}
                            <span className="ltr">{when(e.at)}</span>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Panel>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
