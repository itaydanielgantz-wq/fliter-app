import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { requireAppUser } from "@/lib/auth";
import { ReminderLabels } from "@/components/ReminderLabels";
import { leaseReminders, todayInIsrael, type Reminder } from "@/lib/leases/reminders";
import { PROPERTY_STATUS_LABELS } from "@/lib/properties/status";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "דירות · פליטר" };

type StatusFilter = "all" | "occupied" | "vacant";

type Row = {
  id: string;
  address: string;
  city: string;
  unit: string | null;
  status: "occupied" | "vacant";
  ownerName: string | null;
  tenants: string[];
  reminders: Reminder[];
};

type LeaseRow = {
  status: string;
  end_date: string | null;
  option_notice_date: string | null;
  lease_tenants: { name: string }[] | null;
};

type View = "table" | "cards";

function filterHref(status: StatusFilter, reminders: boolean, view: View = "table"): string {
  const q = new URLSearchParams();
  if (view === "cards") q.set("view", "cards");
  if (status !== "all") q.set("status", status);
  if (reminders) q.set("reminders", "1");
  const s = q.toString();
  return s ? `/properties?${s}` : "/properties";
}

// Li's apartment list: one row per apartment, filters by status and "עם תזכורת". Each row opens the card.
export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const sp = await searchParams;
  const status: StatusFilter = sp.status === "occupied" || sp.status === "vacant" ? sp.status : "all";
  const withReminders = sp.reminders === "1";
  const view: View = sp.view === "cards" ? "cards" : "table";

  // RLS client (signed-in app user). 100+ apartments: one query with the owner and the leases embedded.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select("id, address, city, unit, status, owners(name), leases(status, end_date, option_notice_date, lease_tenants(name))")
    .order("city")
    .order("address");

  const today = todayInIsrael();
  const rows: Row[] = (data ?? []).map((p) => {
    const leases = ((p.leases ?? []) as LeaseRow[]).filter((l) => l.status === "active");
    const owner = p.owners as { name: string } | { name: string }[] | null;
    return {
      id: p.id as string,
      address: p.address as string,
      city: p.city as string,
      unit: (p.unit as string | null) ?? null,
      status: p.status as Row["status"],
      ownerName: (Array.isArray(owner) ? owner[0]?.name : owner?.name) ?? null,
      tenants: leases.flatMap((l) => (l.lease_tenants ?? []).map((t) => t.name)),
      reminders: leases.flatMap((l) => leaseReminders(l, today)),
    };
  });
  const shown = rows.filter(
    (r) => (status === "all" || r.status === status) && (!withReminders || r.reminders.length > 0),
  );

  return (
    <AppShell current="/properties" user={user}>
      <header className="page-header">
        <h1>דירות</h1>
        <div className="btn-row">
          <a className="btn btn-secondary export-link" href="/api/export" download>
            ייצוא כל הנתונים
          </a>
          <Link className="btn btn-secondary" href="/contracts/new">
            חוזה שכירות חדש
          </Link>
          <Link className="btn btn-primary" href="/properties/new">
            דירה חדשה
          </Link>
        </div>
      </header>

      <div className="stack">
        <div className="toolbar">
          <nav aria-label="תצוגה" className="segmented">
            <Link href={filterHref(status, withReminders, "table")} aria-current={view === "table" ? "true" : undefined}>
              <Icon name="table" />
              טבלה
            </Link>
            <Link href={filterHref(status, withReminders, "cards")} aria-current={view === "cards" ? "true" : undefined}>
              <Icon name="grid" />
              כרטיסים
            </Link>
          </nav>
        </div>
        <nav aria-label="סינון דירות" className="chip-row">
          <span className="label">סינון:</span>
          <Link className="chip" href={filterHref("all", withReminders, view)} aria-current={status === "all" ? "true" : undefined}>
            הכל
          </Link>
          <Link
            className="chip"
            href={filterHref("occupied", withReminders, view)}
            aria-current={status === "occupied" ? "true" : undefined}
          >
            מושכרת
          </Link>
          <Link
            className="chip"
            href={filterHref("vacant", withReminders, view)}
            aria-current={status === "vacant" ? "true" : undefined}
          >
            פנויה
          </Link>
          <Link className="chip" href={filterHref(status, !withReminders, view)} aria-current={withReminders ? "true" : undefined}>
            עם תזכורת
          </Link>
        </nav>

        {error ? (
          <p className="notice notice-error" role="alert">
            לא הצלחנו לטעון את רשימת הדירות. נסו לרענן את הדף.
          </p>
        ) : shown.length === 0 ? (
          <p className="muted">{rows.length === 0 ? "עדיין אין דירות. אפשר להוסיף דירה דרך חוזה שכירות חדש." : "אין דירות שמתאימות לסינון."}</p>
        ) : view === "cards" ? (
          <ul className="property-cards">
            {shown.map((r) => (
              <li key={r.id}>
                <Link className="property-card" href={`/properties/${r.id}`}>
                  <span className="property-photo" aria-hidden="true">
                    <Icon name="building" />
                  </span>
                  <span className="property-card-body">
                    <span className="status-row">
                      <span className={`status status-${r.status}`}>{PROPERTY_STATUS_LABELS[r.status]}</span>
                    </span>
                    <b>{r.address}</b>
                    <span className="muted">
                      {r.city}
                      {r.unit ? `, דירה ${r.unit}` : ""}
                    </span>
                    <span>
                      <span className="muted">בעל הדירה: </span>
                      {r.ownerName ?? "לא ידוע"}
                    </span>
                    <span>
                      <span className="muted">דיירים: </span>
                      {r.tenants.length ? r.tenants.join(", ") : "אין"}
                    </span>
                    {r.reminders.length ? <ReminderLabels reminders={r.reminders} /> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="table-wrap">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">כתובת</th>
                  <th scope="col">עיר ודירה</th>
                  <th scope="col">בעל הדירה</th>
                  <th scope="col">דיירים</th>
                  <th scope="col">מצב</th>
                  <th scope="col">תזכורות</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td data-label="כתובת">
                      <Link href={`/properties/${r.id}`}>{r.address}</Link>
                    </td>
                    <td data-label="עיר ודירה">
                      {r.city}
                      {r.unit ? `, דירה ${r.unit}` : ""}
                    </td>
                    <td data-label="בעל הדירה">{r.ownerName ?? <span className="muted">לא ידוע</span>}</td>
                    <td data-label="דיירים">{r.tenants.length ? r.tenants.join(", ") : <span className="muted">אין</span>}</td>
                    <td data-label="מצב">
                      <span className={`status status-${r.status}`}>{PROPERTY_STATUS_LABELS[r.status]}</span>
                    </td>
                    <td data-label="תזכורות">
                      {r.reminders.length ? <ReminderLabels reminders={r.reminders} /> : <span className="muted">אין</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
