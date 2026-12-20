import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { leaseReminders, reminderLabel, todayInIsrael, type Reminder } from "@/lib/leases/reminders";
import { createClient } from "@/lib/supabase/server";
import { daysOpen, needsOwnerApproval } from "@/lib/tickets/flags";
import { formatShekels, toMoney } from "@/lib/tickets/format";
import { isoToIsraelLocal } from "@/lib/tickets/israel-time";
import { isTicketStatus, TICKET_STATUS_LABELS } from "@/lib/tickets/status";

export const metadata = { title: "בוקר · פליטר" };

const LONGEST_OPEN = 5;

type PropertyRef = {
  id: string;
  address: string;
  city: string;
  unit: string | null;
  owners: { approval_limit: number | string } | { approval_limit: number | string }[] | null;
};
type TicketRow = {
  id: string;
  category: string;
  description: string | null;
  status: string;
  estimated_cost: number | string | null;
  owner_approved_at: string | null;
  scheduled_at: string | null;
  created_at: string;
  properties: PropertyRef | PropertyRef[] | null;
};
type LeaseRow = {
  id: string;
  end_date: string | null;
  option_notice_date: string | null;
  status: string;
  properties: Omit<PropertyRef, "owners"> | Omit<PropertyRef, "owners">[] | null;
};

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

function apartment(p: Omit<PropertyRef, "owners"> | null): string {
  if (!p) return "דירה לא ידועה";
  return `${p.address}${p.unit ? `, דירה ${p.unit}` : ""}, ${p.city}`;
}

/** Entry-animation order (`.reveal`, DESIGN.md "Motion"). */
function order(i: number): CSSProperties {
  return { "--i": i } as CSSProperties;
}

function Section({
  id,
  title,
  empty,
  index,
  children,
}: {
  id: string;
  title: string;
  empty: boolean;
  index: number;
  children: ReactNode;
}) {
  return (
    <section className="card stack reveal" style={order(index)} aria-labelledby={id}>
      <h3 id={id} className="card-title">
        {title}
      </h3>
      {empty ? (
        <p className="muted" style={{ margin: 0 }}>
          אין כרגע
        </p>
      ) : (
        <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {children}
        </ul>
      )}
    </section>
  );
}

type Kpi = {
  label: string;
  count: number;
  href: string;
  linkText: string;
  alert?: boolean;
};

function KpiCard({ kpi, index }: { kpi: Kpi; index: number }) {
  return (
    <Link className={`kpi reveal${kpi.alert ? " kpi-alert" : ""}`} style={order(index)} href={kpi.href}>
      <span className="kpi-label">{kpi.label}</span>
      <span className="kpi-value">{kpi.count}</span>
      <span className="kpi-link">{kpi.linkText}</span>
    </Link>
  );
}

function TicketItem({ t, extra }: { t: TicketRow; extra?: ReactNode }) {
  return (
    <li className="stack" style={{ gap: "var(--space-1)" }}>
      <span className="status-row">
        {isTicketStatus(t.status) && (
          <span className={`status status-${t.status}`}>{TICKET_STATUS_LABELS[t.status]}</span>
        )}
        {extra}
      </span>
      <Link href={`/tickets/${t.id}`}>
        {t.category}
        {t.description ? `: ${t.description}` : ""}
      </Link>
      <span className="muted">{apartment(one(t.properties))}</span>
    </li>
  );
}

// The morning screen: what Li needs today. Desktop: a grid of sections; under 768px they stack.
export default async function HomePage() {
  const user = await requireAppUser();

  // RLS client (signed-in app user).
  const supabase = await createClient();
  const [{ data: ticketRows }, { data: leaseRows }] = await Promise.all([
    supabase
      .from("tickets")
      .select(
        "id, category, description, status, estimated_cost, owner_approved_at, scheduled_at, created_at, properties(id, address, city, unit, owners(approval_limit))",
      )
      .neq("status", "closed")
      .order("created_at", { ascending: false }),
    supabase
      .from("leases")
      .select("id, end_date, option_notice_date, status, properties(id, address, city, unit)")
      .eq("status", "active"),
  ]);

  const today = todayInIsrael();
  const now = new Date().toISOString();
  const open = (ticketRows ?? []) as TicketRow[];

  const fresh = open.filter((t) => t.status === "new");
  const longest = [...open].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, LONGEST_OPEN);
  const awaitingOwner = open.filter((t) => {
    const owner = one(one(t.properties)?.owners ?? null);
    if (!owner || t.owner_approved_at) return false;
    return needsOwnerApproval(toMoney(t.estimated_cost), Number(owner.approval_limit));
  });
  const scheduledToday = open
    .filter((t) => t.scheduled_at && todayInIsrael(new Date(t.scheduled_at)) === today)
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));

  const reminders = ((leaseRows ?? []) as LeaseRow[])
    .flatMap((l) => leaseReminders(l, today).map((r) => ({ lease: l, reminder: r })))
    .sort((a, b) => a.reminder.daysLeft - b.reminder.daysLeft);

  const kpis: Kpi[] = [
    {
      label: "תקלות חדשות",
      count: fresh.length,
      href: "/tickets?status=new",
      linkText: "לרשימה",
      alert: fresh.length > 0,
    },
    {
      label: "תקלות פתוחות",
      count: open.length,
      href: "/tickets",
      linkText: "לרשימה",
    },
    {
      label: "ממתינות לבעל הדירה",
      count: awaitingOwner.length,
      href: "#home-owner",
      linkText: "לפירוט למטה",
    },
    {
      label: "תזכורות",
      count: reminders.length,
      href: "#home-reminders",
      linkText: "לפירוט למטה",
    },
    {
      label: "נקבעו להיום",
      count: scheduledToday.length,
      href: "#home-today",
      linkText: "לפירוט למטה",
    },
  ];
  const todayLabel = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const firstSection = kpis.length;

  return (
    <AppShell current="/" user={user}>
      <header className="page-header">
        <div>
          <h1>היום</h1>
          <p className="muted" style={{ margin: 0 }}>
            {todayLabel}
          </p>
        </div>
      </header>

      <div className="stack">
        <nav className="kpi-row" aria-label="מספרים להיום">
          {kpis.map((k, i) => (
            <KpiCard key={k.label} kpi={k} index={i} />
          ))}
        </nav>

        <div className="grid-2">
          <Section id="home-new" index={firstSection + 0} title="תקלות חדשות" empty={fresh.length === 0}>
            {fresh.map((t) => (
              <TicketItem key={t.id} t={t} />
            ))}
          </Section>

          <Section
            id="home-longest"
            index={firstSection + 1}
            title="תקלות פתוחות הכי הרבה זמן"
            empty={longest.length === 0}
          >
            {longest.map((t) => (
              <TicketItem
                key={t.id}
                t={t}
                extra={<span className="muted">פתוחה {daysOpen(t.created_at, now)} ימים</span>}
              />
            ))}
          </Section>

          <Section
            id="home-owner"
            index={firstSection + 2}
            title="ממתינות לאישור בעל הדירה"
            empty={awaitingOwner.length === 0}
          >
            {awaitingOwner.map((t) => (
              <TicketItem
                key={t.id}
                t={t}
                extra={
                  <span className="muted">
                    הערכה <span className="ltr">{formatShekels(toMoney(t.estimated_cost)!)}</span>
                  </span>
                }
              />
            ))}
          </Section>

          <Section id="home-reminders" index={firstSection + 3} title="תזכורות" empty={reminders.length === 0}>
            {reminders.map(({ lease, reminder }: { lease: LeaseRow; reminder: Reminder }) => {
              const p = one(lease.properties);
              return (
                <li key={`${lease.id}-${reminder.kind}`} className="stack" style={{ gap: "var(--space-1)" }}>
                  <span className="status-row">
                    <span className={`status ${reminder.overdue ? "status-reminder-overdue" : "status-reminder"}`}>
                      {reminderLabel(reminder)}
                    </span>
                  </span>
                  {p ? <Link href={`/properties/${p.id}`}>{apartment(p)}</Link> : <span>{apartment(null)}</span>}
                </li>
              );
            })}
          </Section>

          <Section id="home-today" index={firstSection + 4} title="נקבעו להיום" empty={scheduledToday.length === 0}>
            {scheduledToday.map((t) => (
              <TicketItem
                key={t.id}
                t={t}
                extra={
                  <span className="muted">
                    בשעה <span className="ltr">{isoToIsraelLocal(t.scheduled_at!).slice(11)}</span>
                  </span>
                }
              />
            ))}
          </Section>
        </div>
      </div>
    </AppShell>
  );
}
