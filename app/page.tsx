import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { finishReminder } from "@/app/voice/actions";
import { requireAppUser } from "@/lib/auth";
import { attentionItems, type Attention } from "@/lib/dashboard/attention";
import {
  monthActuals,
  monthStart,
  percentOf,
  TARGET_LINES,
  targetFor,
  type TargetRow,
} from "@/lib/dashboard/target";
import {
  incomeByMonth,
  monthlyIncome,
  portfolio,
  shortMonth,
  type LeaseForIncome,
} from "@/lib/dashboard/portfolio";
import {
  addDays,
  END_REMINDER_DAYS,
  leaseReminders,
  reminderLabel,
  todayInIsrael,
  type Reminder,
} from "@/lib/leases/reminders";
import {
  isRenewalStatus,
  RENEWAL_LABELS,
  type RenewalStatus,
} from "@/lib/leases/renewal";
import type { IconName } from "@/lib/nav/menu";
import { PROPERTY_STATUS_LABELS } from "@/lib/properties/status";
import { createClient } from "@/lib/supabase/server";
import {
  daysOpen,
  RECURRING_WINDOW_DAYS,
  recurringFaults,
} from "@/lib/tickets/flags";
import { formatShekels, toMoney } from "@/lib/tickets/format";
import { isNeglected } from "@/lib/tickets/stage";
import { isoToIsraelLocal } from "@/lib/tickets/israel-time";

export const metadata = { title: "לוח בקרה · פליטר" };

/** How many faults "לטפל היום" shows at most. */
const TODO_MAX = 8;
/** How many cards "דורש טיפול עכשיו" shows before "עוד N דברים". */
const QUEUE_SHOWN = 5;
/** How many lines "פעילות אחרונה" shows. */
const ACTIVITY_MAX = 6;

type PropertyRef = {
  id: string;
  address: string;
  city: string;
  unit: string | null;
};
type TicketRow = {
  id: string;
  category: string;
  description: string | null;
  status: string;
  estimated_cost: number | string | null;
  scheduled_at: string | null;
  created_at: string;
  property_id: string;
  ticket_events: { at: string }[];
  properties: PropertyRef | PropertyRef[] | null;
};
type LeaseRow = LeaseForIncome & {
  id: string;
  option_notice_date: string | null;
  renewal_status: RenewalStatus | null;
  properties: PropertyRef | PropertyRef[] | null;
};
type PropertyRow = PropertyRef & {
  status: string;
  management_fee: number | string | null;
};
type RecentRow = {
  id: string;
  category: string;
  created_at: string;
  property_id: string;
  properties: PropertyRef | PropertyRef[] | null;
};
type ReminderRow = {
  id: string;
  text: string;
  due_date: string;
  properties: PropertyRef | PropertyRef[] | null;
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
  return `${p.address}${p.unit ? `, דירה ${p.unit}` : ""}`;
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
    </section>
  );
}

/** The hero chart: each month is a column of dots, filled up to its share of the best month. */
const DOT_ROWS = 10;
/** "לטפל היום": a strip of days, filled for each day the fault has been open (up to two weeks). */
const DAY_BARS = 14;

function DaysOpen({ days }: { days: number }) {
  const filled = Math.min(DAY_BARS, Math.max(1, days));
  return (
    <span className="days-open">
      <span className="day-bars" aria-hidden="true">
        {Array.from({ length: DAY_BARS }, (_, i) => (
          <span
            key={i}
            className={
              i < filled ? (days >= 7 ? "is-on is-long" : "is-on") : undefined
            }
          />
        ))}
      </span>
      <span className="days-open-n">
        {days === 0 ? "נפתחה היום" : days === 1 ? "יום אחד" : `${days} ימים`}
      </span>
    </span>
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

type Kpi = {
  label: string;
  value: ReactNode;
  detail: ReactNode;
  href: string;
  icon: IconName;
  tone: "blue" | "green" | "amber" | "pink";
  alert?: boolean;
  extra?: ReactNode;
};

type Todo = {
  t: TicketRow;
  why: ReactNode;
  tone: "new" | "owner" | "today" | "open";
};

// The dashboard (לוח בקרה): Li's portfolio at a glance (occupancy, income, leases ending, faults), then what needs her today.
export default async function HomePage() {
  const user = await requireAppUser();

  // RLS client (signed-in app user).
  const supabase = await createClient();
  const [{ data: ticketRows }, { data: leaseRows }, { data: propertyRows }] =
    await Promise.all([
      supabase
        .from("tickets")
        .select(
          "id, category, description, status, estimated_cost, scheduled_at, created_at, property_id, properties(id, address, city, unit), ticket_events(at)",
        )
        .neq("status", "closed")
        .order("created_at", { ascending: false })
        .order("at", { referencedTable: "ticket_events", ascending: false })
        .limit(1, { referencedTable: "ticket_events" }),
      supabase
        .from("leases")
        .select(
          "id, property_id, start_date, end_date, rent, option_notice_date, status, renewal_status, properties(id, address, city, unit)",
        ),
      supabase
        .from("properties")
        .select("id, address, city, unit, status, management_fee")
        .order("address"),
    ]);
  const { data: eventRows } = await supabase
    .from("ticket_events")
    .select(
      "id, kind, text, at, tickets(id, category, properties(id, address, city, unit))",
    )
    .order("at", { ascending: false })
    .limit(ACTIVITY_MAX);

  const today = todayInIsrael();
  // Tal's screen adds the month's target; the faults of the last half year show which ones keep coming back.
  const [
    { data: recentRows },
    { data: reminderRows },
    { data: targetRows },
    { data: closedRows },
  ] = await Promise.all([
    supabase
      .from("tickets")
      .select(
        "id, category, created_at, property_id, properties(id, address, city, unit)",
      )
      .gte("created_at", addDays(today, -2 * RECURRING_WINDOW_DAYS)),
    supabase
      .from("reminders")
      .select("id, text, due_date, properties(id, address, city, unit)")
      .is("done_at", null)
      .order("due_date"),
    user.role === "tal"
      ? supabase
          .from("monthly_targets")
          .select("month, rent, management, commission")
      : { data: null },
    user.role === "tal"
      ? supabase
          .from("tickets")
          .select("closed_at, commission")
          .eq("status", "closed")
          .not("commission", "is", null)
          .gte("closed_at", addDays(monthStart(today), -1))
      : { data: null },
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
  const activeLeases = leases.filter((l) => l.status === "active").length;
  const stats = portfolio(
    properties,
    leases,
    open.map((t) => t.property_id),
    today,
  );
  const rentedOnly = Math.max(0, stats.occupied - stats.ending);
  const months = incomeByMonth(leases, today);
  const peak = Math.max(1, ...months.map((m) => m.total));

  const toRemind = (reminderRows ?? []) as ReminderRow[];
  const target = targetFor((targetRows ?? []) as TargetRow[], today);
  const actuals = monthActuals({
    rent: income,
    properties,
    closed: closedRows ?? [],
    today,
  });

  // Faults
  const fresh = open.filter((t) => t.status === "new");
  const awaitingOwner = open.filter((t) => t.status === "awaiting_owner");
  const neglected = open.filter((t) =>
    isNeglected(t, t.ticket_events[0]?.at ?? null, new Date(now)),
  );
  const scheduledToday = open
    .filter(
      (t) =>
        t.scheduled_at && todayInIsrael(new Date(t.scheduled_at)) === today,
    )
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));
  const longest = [...open].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );

  // "דורש טיפול עכשיו" first; "לטפל היום" then skips the faults already listed there.
  const urgent: Attention<TicketRow, LeaseRow>[] = attentionItems(
    open,
    awaitingOwner,
    leases,
    today,
    new Date(),
    neglected,
  );
  const seen = new Set<string>(
    urgent.flatMap((u) => (u.kind === "renewal" ? [] : [u.fault.id])),
  );
  const todos: Todo[] = [];
  const add = (t: TicketRow, why: ReactNode, tone: Todo["tone"]) => {
    if (seen.has(t.id) || todos.length >= TODO_MAX) return;
    seen.add(t.id);
    todos.push({ t, why, tone });
  };
  fresh.forEach((t) => add(t, "חדשה", "new"));
  awaitingOwner.forEach((t) =>
    add(
      t,
      <>
        מחכה לבעל הדירה,{" "}
        <span className="ltr">{formatShekels(toMoney(t.estimated_cost)!)}</span>
      </>,
      "owner",
    ),
  );
  scheduledToday.forEach((t) =>
    add(
      t,
      <>
        היום בשעה{" "}
        <span className="ltr">
          {isoToIsraelLocal(t.scheduled_at!).slice(11)}
        </span>
      </>,
      "today",
    ),
  );
  longest.forEach((t) =>
    add(t, `פתוחה ${daysOpen(t.created_at, now)} ימים`, "open"),
  );

  // Leases ending (and option notices), soonest first
  const reminders = leases
    .flatMap((l) =>
      leaseReminders(l, today).map((r) => ({ lease: l, reminder: r })),
    )
    .sort((a, b) => a.reminder.daysLeft - b.reminder.daysLeft);

  // Apartments looking for tenants, with the last known rent
  const vacant = properties
    .filter((p) => p.status === "vacant")
    .map((p) => {
      const last = leases
        .filter((l) => l.property_id === p.id && l.rent != null)
        .sort((a, b) =>
          (b.end_date ?? "9999").localeCompare(a.end_date ?? "9999"),
        )[0];
      return { p, lastRent: last ? toMoney(last.rent) : null };
    });

  const occupancy = stats.total
    ? Math.round((stats.occupied / stats.total) * 100)
    : 0;
  const lastMonth = months.at(-2)?.total ?? 0;
  const change = lastMonth
    ? Math.round(((income - lastMonth) / lastMonth) * 100)
    : null;
  const events = (eventRows ?? []) as EventRow[];

  const kpis: Kpi[] = [
    {
      label: "תפוסה",
      value: `${occupancy}%`,
      detail: `${stats.occupied} מתוך ${stats.total} דירות מושכרות`,
      href: "/properties?status=occupied",
      icon: "building",
      tone: "blue",
      extra: (
        <span className="kpi-progress" aria-hidden="true">
          <span style={{ inlineSize: `${occupancy}%` }} />
        </span>
      ),
    },
    {
      label: "שכר דירה צפוי החודש",
      value: <span className="ltr">{formatShekels(income)}</span>,
      detail:
        change === null || change === 0 ? (
          `${activeLeases} חוזים פעילים`
        ) : (
          <span className={change > 0 ? "trend trend-up" : "trend trend-down"}>
            {change > 0 ? "▲" : "▼"}{" "}
            <span className="ltr">{Math.abs(change)}%</span> לעומת החודש שעבר
          </span>
        ),
      href: "#home-chart",
      icon: "list",
      tone: "green",
    },
    {
      label: "לקראת סיום חוזה",
      value: stats.ending,
      detail: `ב-${END_REMINDER_DAYS} הימים הקרובים`,
      href: "#home-ending",
      icon: "file-plus",
      tone: "amber",
    },
    {
      label: "תקלות פתוחות",
      value: open.length,
      detail: fresh.length === 1 ? "חדשה אחת" : `${fresh.length} חדשות`,
      href: "/tickets",
      icon: "wrench",
      tone: "pink",
      alert: fresh.length > 0,
    },
  ];
  const donut = [
    { label: "מושכרות, חוזה בתוקף", count: rentedOnly, cls: "tone-rented" },
    {
      label: "מושכרות, לקראת סיום חוזה",
      count: stats.ending,
      cls: "tone-ending",
    },
    { label: "פנויות", count: stats.vacant, cls: "tone-vacant" },
  ];
  let acc = 0;
  const stops = donut
    .map((d) => {
      const from = stats.total ? (acc / stats.total) * 100 : 0;
      acc += d.count;
      const to = stats.total ? (acc / stats.total) * 100 : 0;
      return `var(--${d.cls}) ${from}% ${to}%`;
    })
    .join(", ");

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
  const incomeKpi = kpis[1]; // "שכר דירה צפוי החודש" is the hero number; the other three are the rows beside it
  const statKpis = kpis.filter((k) => k !== incomeKpi);
  const firstUrgent = urgent[0] ?? null;

  const queueItem = (u: Attention<TicketRow, LeaseRow>) => {
    if (u.kind === "renewal") {
      const p = one(u.lease.properties);
      return (
        <li key={`lease-${u.lease.id}`} className="queue-item">
          <p className="queue-meta">
            <span className="queue-kind">חידוש חוזה</span>
            <span>
              <span className="mono">{u.daysLeft}</span> ימים
            </span>
          </p>
          <b>{apartment(p)}</b>
          <span className="muted">
            {p?.city} · החוזה מסתיים בעוד {u.daysLeft} ימים
          </span>
          <div className="queue-actions">
            <span className="status status-attention">{u.reason}</span>
            {p ? (
              <Link
                className="btn btn-primary btn-sm"
                href={`/properties/${p.id}#renewal`}
              >
                לחידוש החוזה
              </Link>
            ) : null}
          </div>
        </li>
      );
    }
    const t = u.fault;
    return (
      <li key={`fault-${t.id}`} className="queue-item">
        <p className="queue-meta">
          <span className="queue-kind">
            {u.kind === "stale"
              ? "תקלה חדשה"
              : u.kind === "owner"
                ? "אישור בעל הדירה"
                : "תקלה תקועה"}
          </span>
          {u.kind === "stale" ? (
            <span>
              <span className="mono">{u.hours}</span> שעות
            </span>
          ) : null}
        </p>
        <b>{apartment(one(t.properties))}</b>
        <span className="muted">
          {t.category}
          {t.description ? `: ${t.description}` : ""}
        </span>
        <div className="queue-actions">
          {u.kind === "stale" ? (
            <span className="status status-todo-new">
              תקלה חדשה בלי טיפול כבר {u.hours} שעות
            </span>
          ) : u.kind === "neglected" ? (
            <span className="status status-attention">
              לא טופלה שבוע, פתוחה {daysOpen(t.created_at, now)} ימים
            </span>
          ) : (
            <span className="status status-todo-owner">
              מחכה לאישור בעל הדירה,{" "}
              <span className="ltr">
                {formatShekels(toMoney(t.estimated_cost)!)}
              </span>
            </span>
          )}
          <Link className="btn btn-primary btn-sm" href={`/tickets/${t.id}`}>
            לתקלה
          </Link>
        </div>
      </li>
    );
  };

  // Li's screen opens with it. Tal's opens with the target and the work, and it comes after them.
  const hero = (
    <section
      id="home-chart"
      className="hero reveal"
      style={order(0)}
      aria-labelledby="home-chart-title"
    >
      <div className="hero-head">
        <h2 id="home-chart-title" className="hero-title">
          הכנסה צפויה לפי חודש
        </h2>
        <div className="hero-legend" aria-hidden="true">
          <span>
            <i className="legend-dot legend-dot-current" /> החודש
          </span>
          <span>
            <i className="legend-dot" /> חודשים קודמים
          </span>
          <span className="muted">שכר דירה מכל החוזים</span>
        </div>
      </div>
      <div className="hero-body">
        <nav className="hero-kpis dash-kpis" aria-label="מספרים על התיק">
          <Link className="kpi kpi-hero" href={incomeKpi.href}>
            <span className="kpi-label">{incomeKpi.label}</span>
            <span className="kpi-value">{incomeKpi.value}</span>
            <span className="kpi-sub">{incomeKpi.detail}</span>
          </Link>
          <div className="hero-stats">
            {statKpis.map((k) => (
              <Link
                key={k.label}
                className={`kpi kpi-stat${k.alert ? " kpi-alert" : ""}`}
                href={k.href}
              >
                <span className="kpi-label">{k.label}</span>
                <span className="kpi-value">{k.value}</span>
                <span className="kpi-sub">{k.detail}</span>
                <Icon name="chevron" className="kpi-go" />
              </Link>
            ))}
          </div>
        </nav>
        <ol
          className="income-chart dot-chart"
          aria-label="הכנסה צפויה לפי חודש"
        >
          {months.map((m) => {
            const n =
              m.total > 0
                ? Math.max(1, Math.round((m.total / peak) * DOT_ROWS))
                : 0;
            return (
              <li
                key={m.month}
                className={m.current ? "is-current" : undefined}
              >
                {m.current ? (
                  <span className="dot-tag ltr" aria-hidden="true">
                    {formatShekels(m.total)}
                  </span>
                ) : null}
                <span className="dot-col" aria-hidden="true">
                  {Array.from({ length: DOT_ROWS }, (_, i) => (
                    <span key={i} className={i < n ? "is-on" : undefined} />
                  ))}
                </span>
                <span className="income-month">{shortMonth(m.month)}</span>
                <span className="visually-hidden">
                  {formatShekels(m.total)}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      {firstUrgent && user.role === "li" ? (
        <div className="hero-strip">
          <span className="hero-strip-icon" aria-hidden="true">
            <Icon name="alert" />
          </span>
          <p>
            {firstUrgent.kind === "renewal" ? (
              <>
                <b>{apartment(one(firstUrgent.lease.properties))}</b>: החוזה
                מסתיים בעוד {firstUrgent.daysLeft} ימים, {firstUrgent.reason}.
              </>
            ) : firstUrgent.kind === "stale" ? (
              <>
                <b>{apartment(one(firstUrgent.fault.properties))}</b>: תקלה חדשה
                בלי טיפול כבר {firstUrgent.hours} שעות.
              </>
            ) : firstUrgent.kind === "neglected" ? (
              <>
                <b>{apartment(one(firstUrgent.fault.properties))}</b>: תקלה שלא
                טופלה שבוע.
              </>
            ) : (
              <>
                <b>{apartment(one(firstUrgent.fault.properties))}</b>: תקלה מחכה
                לאישור בעל הדירה.
              </>
            )}
            {urgent.length > 1 ? (
              <span className="muted">{` ועוד ${urgent.length - 1} ברשימה.`}</span>
            ) : null}
          </p>
          <Link className="btn btn-primary btn-sm" href="#home-urgent">
            לרשימה
          </Link>
        </div>
      ) : null}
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
        <div className="btn-row">
          <Link className="btn btn-secondary" href="/contracts/new">
            חוזה חדש
          </Link>
          <Link className="btn btn-primary" href="/tickets/new">
            <Icon name="plus" />
            פתיחת תקלה
          </Link>
        </div>
      </header>

      <div className="dash">
        {user.role === "tal" ? (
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
                    <span className="target-track" aria-hidden="true">
                      <span
                        style={{
                          inlineSize: `${Math.min(100, percent ?? 0)}%`,
                        }}
                      />
                    </span>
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
                {target ? "עדכון היעד" : "קביעת יעד"}
              </Link>
            </div>
          </Panel>
        ) : null}

        {user.role === "li" ? hero : null}

        {toRemind.length > 0 ? (
          <Panel
            id="home-reminders"
            title="תזכורות"
            index={1}
            count={toRemind.length}
          >
            <ul className="dash-list">
              {toRemind.map((r) => {
                const p = one(r.properties);
                const day = r.due_date.split("-").reverse().join("/");
                return (
                  <li key={r.id}>
                    <div className="dash-item-main">
                      <b>{r.text}</b>
                      {p ? (
                        <Link href={`/properties/${p.id}`}>{apartment(p)}</Link>
                      ) : null}
                    </div>
                    <span
                      className={`status ${r.due_date <= today ? "status-reminder-overdue" : "status-reminder"}`}
                    >
                      {r.due_date === today ? (
                        "היום"
                      ) : (
                        <span className="ltr">{day}</span>
                      )}
                    </span>
                    <form action={finishReminder}>
                      <input type="hidden" name="id" value={r.id} />
                      <button type="submit" className="btn btn-primary btn-sm">
                        בוצע
                      </button>
                    </form>
                  </li>
                );
              })}
            </ul>
          </Panel>
        ) : null}

        <div
          className={`dash-row dash-row-work${todos.length === 0 ? " is-single" : ""}`}
        >
          <Panel
            id="home-todo"
            title="לטפל היום"
            index={1}
            count={todos.length}
            more={{ href: "/tickets", label: "לכל התקלות" }}
            className="dash-work"
          >
            {todos.length === 0 ? (
              <Empty>אין תקלות פתוחות</Empty>
            ) : (
              <ul className="dash-list work-list">
                {todos.map(({ t, why, tone }) => (
                  <li key={t.id}>
                    <span className="work-icon" aria-hidden="true">
                      <Icon name="wrench" />
                    </span>
                    <div className="dash-item-main">
                      <b>{apartment(one(t.properties))}</b>
                      <span className="muted">
                        {t.category}
                        {t.description ? `: ${t.description}` : ""}
                      </span>
                    </div>
                    <DaysOpen days={daysOpen(t.created_at, now)} />
                    <span className={`status status-todo-${tone}`}>{why}</span>
                    <Link
                      className="btn btn-primary btn-sm"
                      href={`/tickets/${t.id}`}
                    >
                      לתקלה
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            id="home-urgent"
            title="דורש טיפול עכשיו"
            index={2}
            count={urgent.length}
            className={`dash-queue${urgent.length ? " dash-urgent" : ""}`}
          >
            {urgent.length === 0 ? (
              <Empty>אין כרגע דברים דחופים</Empty>
            ) : (
              <>
                <ul className="queue">
                  {urgent.slice(0, QUEUE_SHOWN).map(queueItem)}
                </ul>
                {urgent.length > QUEUE_SHOWN ? (
                  <details className="queue-more">
                    <summary>עוד {urgent.length - QUEUE_SHOWN} דברים</summary>
                    <ul className="queue">
                      {urgent.slice(QUEUE_SHOWN).map(queueItem)}
                    </ul>
                  </details>
                ) : null}
              </>
            )}
          </Panel>
        </div>

        {user.role === "tal" ? hero : null}

        <div className="dash-row dash-row-3">
          <Panel
            id="home-ending"
            title="לקראת סיום חוזה"
            index={3}
            more={{ href: "/properties?reminders=1", label: "לכל התזכורות" }}
          >
            {reminders.length === 0 ? (
              <Empty>אין חוזים שמסתיימים בקרוב</Empty>
            ) : (
              <ul className="dash-list">
                {reminders.map(
                  ({
                    lease,
                    reminder,
                  }: {
                    lease: LeaseRow;
                    reminder: Reminder;
                  }) => {
                    const p = one(lease.properties);
                    const rent = toMoney(lease.rent);
                    return (
                      <li key={`${lease.id}-${reminder.kind}`}>
                        <div className="dash-item-main">
                          <b>{apartment(p)}</b>
                          <span className="muted">
                            {p?.city}
                            {rent ? (
                              <>
                                {" · "}
                                <span className="ltr">
                                  {formatShekels(rent)}
                                </span>
                              </>
                            ) : null}
                          </span>
                        </div>
                        <span className="status-row">
                          <span
                            className={`status ${reminder.overdue ? "status-reminder-overdue" : "status-reminder"}`}
                          >
                            {reminderLabel(reminder)}
                          </span>
                          {reminder.kind !== "option" &&
                          lease.renewal_status ? (
                            <span
                              className={`status status-renewal-${lease.renewal_status}`}
                            >
                              {RENEWAL_LABELS[lease.renewal_status]}
                            </span>
                          ) : null}
                        </span>
                        {p ? (
                          <Link
                            className="btn btn-primary btn-sm"
                            href={`/properties/${p.id}`}
                          >
                            לכרטיס הדירה
                          </Link>
                        ) : null}
                      </li>
                    );
                  },
                )}
              </ul>
            )}
          </Panel>

          <Panel
            id="home-vacant"
            title="בחיפוש שוכרים"
            index={4}
            more={{
              href: "/properties?status=vacant",
              label: "לכל הדירות הפנויות",
            }}
          >
            {vacant.length === 0 ? (
              <Empty>כל הדירות מושכרות</Empty>
            ) : (
              <ul className="dash-list">
                {vacant.map(({ p, lastRent }) => (
                  <li key={p.id}>
                    <div className="dash-item-main">
                      <b>{apartment(p)}</b>
                      <span className="muted">{p.city}</span>
                    </div>
                    <span className="status status-vacant">
                      {PROPERTY_STATUS_LABELS.vacant}
                    </span>
                    <span className="muted">
                      {lastRent ? (
                        <>
                          שכר אחרון{" "}
                          <span className="ltr">{formatShekels(lastRent)}</span>
                        </>
                      ) : (
                        "אין חוזה קודם"
                      )}
                    </span>
                    <Link
                      className="btn btn-primary btn-sm"
                      href={`/properties/${p.id}`}
                    >
                      לכרטיס הדירה
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            id="home-portfolio"
            title={
              stats.total === 1
                ? "התיק שלך: דירה אחת"
                : `התיק שלך: ${stats.total} דירות`
            }
            index={5}
            more={{ href: "/properties", label: "לכל הדירות" }}
          >
            <div className="portfolio-body">
              <div
                className="donut"
                role="img"
                aria-label={`${occupancy}% תפוסה: ${rentedOnly} מושכרות עם חוזה בתוקף, ${stats.ending} מושכרות לקראת סיום חוזה, ${stats.vacant} פנויות`}
                style={{
                  background: stats.total
                    ? `conic-gradient(${stops})`
                    : undefined,
                }}
              >
                <span className="donut-hole">
                  <b className="ltr">{occupancy}%</b>
                  <span>תפוסה</span>
                </span>
              </div>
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
        </div>

        <div className="dash-row dash-row-2">
          <Panel
            id="home-recurring"
            title="תקלות חוזרות"
            index={6}
            count={recurring.length}
          >
            {recurring.length === 0 ? (
              <Empty>
                אין תקלות שחזרו שלוש פעמים ב-{RECURRING_WINDOW_DAYS} יום
              </Empty>
            ) : (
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
                      לתקלה האחרונה
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel id="home-activity" title="פעילות אחרונה" index={7}>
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
    </AppShell>
  );
}
