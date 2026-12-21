import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { incomeByMonth, monthlyIncome, portfolio, shortMonth, type LeaseForIncome } from "@/lib/dashboard/portfolio";
import { leaseReminders, reminderLabel, todayInIsrael, type Reminder } from "@/lib/leases/reminders";
import { createClient } from "@/lib/supabase/server";
import { daysOpen, needsOwnerApproval } from "@/lib/tickets/flags";
import { formatShekels, toMoney } from "@/lib/tickets/format";
import { isoToIsraelLocal } from "@/lib/tickets/israel-time";

export const metadata = { title: "בוקר · פליטר" };

/** How many faults "לטפל היום" shows at most. */
const TODO_MAX = 8;

type PropertyRef = { id: string; address: string; city: string; unit: string | null };
type OwnerRef = { approval_limit: number | string };
type TicketRow = {
  id: string;
  category: string;
  description: string | null;
  status: string;
  estimated_cost: number | string | null;
  owner_approved_at: string | null;
  scheduled_at: string | null;
  created_at: string;
  property_id: string;
  properties: (PropertyRef & { owners: OwnerRef | OwnerRef[] | null }) | (PropertyRef & { owners: OwnerRef | OwnerRef[] | null })[] | null;
};
type LeaseRow = LeaseForIncome & {
  id: string;
  option_notice_date: string | null;
  properties: PropertyRef | PropertyRef[] | null;
};
type PropertyRow = PropertyRef & { status: string };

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
  children,
}: {
  id: string;
  title: string;
  index: number;
  more?: { href: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className={`card dash-panel reveal${className ? ` ${className}` : ""}`} style={order(index)} aria-labelledby={`${id}-title`}>
      <div className="dash-panel-head">
        <h2 id={`${id}-title`} className="card-title">
          {title}
        </h2>
        {more ? <Link href={more.href}>{more.label}</Link> : null}
      </div>
      {children}
    </section>
  );
}

/** 12,700 → "12.7", 13,000 → "13" (the chart's caption says "באלפי ₪"). */
function thousands(n: number): string {
  return (n / 1000).toLocaleString("he-IL", { maximumFractionDigits: 1 });
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="muted" style={{ margin: 0 }}>
      {children}
    </p>
  );
}

type Tile = { label: string; count: number; sub: string; href: string; tone: "rented" | "ending" | "vacant" | "faults"; alert?: boolean };

type Todo = { t: TicketRow; why: ReactNode; tone: "new" | "owner" | "today" | "open" };

// The morning screen: Li's portfolio at a glance (income, how the apartments stand), then what needs her today.
export default async function HomePage() {
  const user = await requireAppUser();

  // RLS client (signed-in app user).
  const supabase = await createClient();
  const [{ data: ticketRows }, { data: leaseRows }, { data: propertyRows }] = await Promise.all([
    supabase
      .from("tickets")
      .select(
        "id, category, description, status, estimated_cost, owner_approved_at, scheduled_at, created_at, property_id, properties(id, address, city, unit, owners(approval_limit))",
      )
      .neq("status", "closed")
      .order("created_at", { ascending: false }),
    supabase.from("leases").select("id, property_id, start_date, end_date, rent, option_notice_date, status, properties(id, address, city, unit)"),
    supabase.from("properties").select("id, address, city, unit, status").order("address"),
  ]);

  const today = todayInIsrael();
  const now = new Date().toISOString();
  const open = (ticketRows ?? []) as TicketRow[];
  const leases = (leaseRows ?? []) as LeaseRow[];
  const properties = (propertyRows ?? []) as PropertyRow[];

  // Portfolio
  const income = monthlyIncome(leases, today);
  const activeLeases = leases.filter((l) => l.status === "active").length;
  const stats = portfolio(properties, leases, open.map((t) => t.property_id), today);
  const months = incomeByMonth(leases, today);
  const peak = Math.max(1, ...months.map((m) => m.total));

  // Faults
  const fresh = open.filter((t) => t.status === "new");
  const awaitingOwner = open.filter((t) => {
    const owner = one(one(t.properties)?.owners ?? null);
    if (!owner || t.owner_approved_at) return false;
    return needsOwnerApproval(toMoney(t.estimated_cost), Number(owner.approval_limit));
  });
  const scheduledToday = open
    .filter((t) => t.scheduled_at && todayInIsrael(new Date(t.scheduled_at)) === today)
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));
  const longest = [...open].sort((a, b) => a.created_at.localeCompare(b.created_at));

  const seen = new Set<string>();
  const todos: Todo[] = [];
  const add = (t: TicketRow, why: ReactNode, tone: Todo["tone"]) => {
    if (seen.has(t.id) || todos.length >= TODO_MAX) return;
    seen.add(t.id);
    todos.push({ t, why, tone });
  };
  fresh.forEach((t) => add(t, "חדשה", "new"));
  awaitingOwner.forEach((t) =>
    add(t, <>מחכה לבעל הדירה, <span className="ltr">{formatShekels(toMoney(t.estimated_cost)!)}</span></>, "owner"),
  );
  scheduledToday.forEach((t) => add(t, <>היום בשעה <span className="ltr">{isoToIsraelLocal(t.scheduled_at!).slice(11)}</span></>, "today"));
  longest.forEach((t) => add(t, `פתוחה ${daysOpen(t.created_at, now)} ימים`, "open"));

  // Leases ending (and option notices), soonest first
  const reminders = leases
    .flatMap((l) => leaseReminders(l, today).map((r) => ({ lease: l, reminder: r })))
    .sort((a, b) => a.reminder.daysLeft - b.reminder.daysLeft);

  // Apartments looking for tenants, with the last known rent
  const vacant = properties
    .filter((p) => p.status === "vacant")
    .map((p) => {
      const last = leases
        .filter((l) => l.property_id === p.id && l.rent != null)
        .sort((a, b) => (b.end_date ?? "9999").localeCompare(a.end_date ?? "9999"))[0];
      return { p, lastRent: last ? toMoney(last.rent) : null };
    });

  const tiles: Tile[] = [
    { label: "מושכרות ומכניסות", count: stats.occupied, sub: `${activeLeases} חוזים פעילים`, href: "/properties?status=occupied", tone: "rented" },
    { label: "לקראת סיום חוזה", count: stats.ending, sub: "ב-120 יום", href: "#home-ending", tone: "ending" },
    { label: "בחיפוש שוכרים", count: stats.vacant, sub: "דירות פנויות", href: "#home-vacant", tone: "vacant" },
    {
      label: "תקלות פתוחות",
      count: open.length,
      sub: fresh.length === 1 ? "חדשה אחת" : `${fresh.length} חדשות`,
      href: "/tickets",
      tone: "faults",
      alert: fresh.length > 0,
    },
  ];
  const rentedOnly = Math.max(0, stats.occupied - stats.ending);

  const todayLabel = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const monthName = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", month: "long" }).format(new Date());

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

      <div className="dash">
        <div className="dash-top">
          <section className="dash-hero reveal" style={order(0)} aria-labelledby="home-hero-title">
            <h2 id="home-hero-title" className="dash-hero-label">
              הכנסה חודשית מהתיק
            </h2>
            <p className="dash-hero-value ltr">{formatShekels(income)}</p>
            <p className="dash-hero-sub">שכר דירה צפוי ב{monthName}</p>
            <div className="btn-row">
              <Link className="btn btn-on-hero" href="/tickets/new">
                פתיחת תקלה
              </Link>
              <Link className="btn btn-primary" href="/contracts/new">
                חוזה חדש
              </Link>
            </div>
          </section>

          <section className="card dash-portfolio reveal" style={order(1)} aria-labelledby="home-portfolio-title">
            <div className="dash-panel-head">
              <h2 id="home-portfolio-title" className="card-title">
                {stats.total === 1 ? "התיק שלך: דירה אחת" : `התיק שלך: ${stats.total} דירות`}
              </h2>
              <Link href="/properties">לכל הדירות</Link>
            </div>
            {stats.total > 0 ? (
              <div
                className="portfolio-bar"
                role="img"
                aria-label={`${rentedOnly} מושכרות, ${stats.ending} לקראת סיום חוזה, ${stats.vacant} בחיפוש שוכרים`}
              >
                {rentedOnly > 0 && <span className="portfolio-seg tone-rented" style={{ flexGrow: rentedOnly }} />}
                {stats.ending > 0 && <span className="portfolio-seg tone-ending" style={{ flexGrow: stats.ending }} />}
                {stats.vacant > 0 && <span className="portfolio-seg tone-vacant" style={{ flexGrow: stats.vacant }} />}
              </div>
            ) : null}
            <nav className="kpi-row" aria-label="מספרים על התיק">
              {tiles.map((k) => (
                <Link key={k.label} className={`kpi${k.alert ? " kpi-alert" : ""}`} href={k.href}>
                  <span className="kpi-label">
                    <span className={`kpi-dot tone-${k.tone}`} aria-hidden="true" />
                    {k.label}
                  </span>
                  <span className="kpi-value">{k.count}</span>
                  <span className="kpi-sub">{k.sub}</span>
                </Link>
              ))}
            </nav>
          </section>
        </div>

        <div className="dash-grid">
          <Panel id="home-chart" title="הכנסה צפויה לפי חודש" index={2}>
            <p className="muted" style={{ margin: 0 }}>
              שכר דירה מכל החוזים, באלפי ₪
            </p>
            <ol className="income-chart" aria-label="הכנסה צפויה ב-12 החודשים האחרונים">
              {months.map((m) => (
                <li key={m.month} className={m.current ? "is-current" : undefined}>
                  <span className="income-value ltr" aria-hidden="true">{thousands(m.total)}</span>
                  <span className="income-bar" style={{ blockSize: `${Math.max(4, (m.total / peak) * 160)}px` }} />
                  <span className="income-month">{shortMonth(m.month)}</span>
                  <span className="visually-hidden">{formatShekels(m.total)}</span>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel id="home-ending" title="לקראת סיום חוזה" index={3} more={{ href: "/properties?reminders=1", label: "לכל התזכורות" }}>
            {reminders.length === 0 ? (
              <Empty>אין חוזים שמסתיימים בקרוב</Empty>
            ) : (
              <ul className="dash-list">
                {reminders.map(({ lease, reminder }: { lease: LeaseRow; reminder: Reminder }) => {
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
                              <span className="ltr">{formatShekels(rent)}</span>
                            </>
                          ) : null}
                        </span>
                      </div>
                      <span className={`status ${reminder.overdue ? "status-reminder-overdue" : "status-reminder"}`}>
                        {reminderLabel(reminder)}
                      </span>
                      {p ? (
                        <Link className="btn btn-primary btn-sm" href={`/properties/${p.id}`}>
                          לכרטיס הדירה
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel id="home-vacant" title="בחיפוש שוכרים" index={4} more={{ href: "/properties?status=vacant", label: "לכל הדירות הפנויות" }}>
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
                    <span className="muted">
                      {lastRent ? (
                        <>
                          שכר אחרון <span className="ltr">{formatShekels(lastRent)}</span>
                        </>
                      ) : (
                        "אין חוזה קודם"
                      )}
                    </span>
                    <Link className="btn btn-secondary btn-sm" href={`/properties/${p.id}`}>
                      לכרטיס הדירה
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel id="home-todo" title="לטפל היום" index={5} more={{ href: "/tickets", label: "לכל התקלות" }}>
            {todos.length === 0 ? (
              <Empty>אין תקלות פתוחות</Empty>
            ) : (
              <ul className="dash-list">
                {todos.map(({ t, why, tone }) => (
                  <li key={t.id}>
                    <div className="dash-item-main">
                      <b>{apartment(one(t.properties))}</b>
                      <span className="muted">
                        {t.category}
                        {t.description ? `: ${t.description}` : ""}
                      </span>
                    </div>
                    <span className={`status status-todo-${tone}`}>{why}</span>
                    <Link className="btn btn-primary btn-sm" href={`/tickets/${t.id}`}>
                      לתקלה
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
