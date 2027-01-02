import Link from "next/link";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { formatAddress } from "@/lib/properties/address";
import { requireAppUser } from "@/lib/auth";
import { ReminderLabels } from "@/components/ReminderLabels";
import { leaseReminders, todayInIsrael, type Reminder } from "@/lib/leases/reminders";
import { fixHref, isApartmentGap, lacks, MISSING_LABELS, type GapApartment } from "@/lib/dashboard/missing";
import { DEFAULT_SORT, nextSort, parseSort, SORT_COLUMNS, sortApartments, streetText, type Sort } from "@/lib/properties/sort";
import { coverPath, type CoverPhoto } from "@/lib/properties/cover";
import { PROPERTY_STATUS_LABELS } from "@/lib/properties/status";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "דירות · פליטר" };

const SIGNED_URL_SECONDS = 10 * 60;

type StatusFilter = "all" | "occupied" | "vacant";

type Row = {
  id: string;
  address: string;
  city: string;
  unit: string | null;
  floor: string | null;
  status: "occupied" | "vacant";
  ownerName: string | null;
  tenants: string[];
  reminders: Reminder[];
  cover: string | null;
  gap: GapApartment;
};

type Owner = { name: string; phone: string | null };
type LeaseRow = {
  status: string;
  end_date: string | null;
  option_notice_date: string | null;
  lease_tenants: { name: string; phone: string | null }[] | null;
};

type View = "table" | "cards";

type ListState = { status: StatusFilter; reminders: boolean; view: View; sort: Sort };

function listHref({ status, reminders, view, sort }: ListState): string {
  const q = new URLSearchParams();
  if (view === "cards") q.set("view", "cards");
  if (status !== "all") q.set("status", status);
  if (reminders) q.set("reminders", "1");
  if (sort.key !== DEFAULT_SORT.key || sort.dir !== DEFAULT_SORT.dir) {
    q.set("sort", sort.key);
    if (sort.dir === "desc") q.set("dir", "desc");
  }
  const s = q.toString();
  return s ? `/properties?${s}` : "/properties";
}

// Li's apartment list: one row per apartment, filters by status and "עם תזכורת", sorted by a press on a column title. Each row opens the card.
export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const sp = await searchParams;
  const status: StatusFilter = sp.status === "occupied" || sp.status === "vacant" ? sp.status : "all";
  const withReminders = sp.reminders === "1";
  // "מה חסר" on the dashboard opens the apartments that lack one thing, each with a button to fill it in.
  const missing = isApartmentGap(sp.missing) ? sp.missing : null;
  const view: View = sp.view === "cards" ? "cards" : "table";
  const sort = parseSort(sp);
  const list: ListState = { status, reminders: withReminders, view, sort };

  // RLS client (signed-in app user). 100+ apartments: one query with the owner and the leases embedded.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("properties")
    .select("id, address, city, unit, floor, status, management_fee, management_percent, asking_price, vacant_since, bedek_end, owners(name, phone), leases(status, end_date, option_notice_date, lease_tenants(name, phone)), property_photos(path, kind, taken_at, is_cover)")
    .is("archived_at", null);

  const today = todayInIsrael();
  const rows: Row[] = (data ?? []).map((p) => {
    const leases = ((p.leases ?? []) as LeaseRow[]).filter((l) => l.status === "active");
    const owners = p.owners as Owner | Owner[] | null;
    const owner = Array.isArray(owners) ? (owners[0] ?? null) : owners;
    return {
      id: p.id as string,
      address: p.address as string,
      city: p.city as string,
      unit: (p.unit as string | null) ?? null,
      floor: (p.floor as string | null) ?? null,
      status: p.status as Row["status"],
      ownerName: owner?.name ?? null,
      tenants: leases.flatMap((l) => (l.lease_tenants ?? []).map((t) => t.name)),
      reminders: leases.flatMap((l) => leaseReminders(l, today)),
      cover: coverPath((p.property_photos ?? []) as CoverPhoto[]),
      gap: {
        id: p.id,
        status: p.status,
        management_fee: p.management_fee,
        management_percent: p.management_percent,
        asking_price: p.asking_price,
        vacant_since: p.vacant_since,
        bedek_end: p.bedek_end,
        owner,
        tenants: leases.flatMap((l) => l.lease_tenants ?? []),
      },
    };
  });
  const shown = sortApartments(
    rows.filter(
      (r) => (status === "all" || r.status === status) && (!withReminders || r.reminders.length > 0) && (!missing || lacks(missing, r.gap)),
    ),
    sort,
  );

  // Photos live in the private bucket: the cards show them only through signed URLs that last 10 minutes.
  const covers = view === "cards" && !missing ? shown.flatMap((r) => r.cover ?? []) : [];
  const { data: signed } = covers.length
    ? await supabase.storage.from("private").createSignedUrls(covers, SIGNED_URL_SECONDS)
    : { data: null };
  const coverUrls = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));

  return (
    <AppShell current="/properties" user={user}>
      <header className="page-header">
        <h1>דירות</h1>
        <div className="btn-row">
          <a className="btn btn-secondary export-link" href="/api/export" download>
            <Glass kind="soft" />
            ייצוא כל הנתונים
          </a>
          <Link className="btn btn-secondary" href="/properties/archive">
            <Glass kind="soft" />
            ארכיון
          </Link>
          <Link className="btn btn-secondary" href="/contracts/new">
            <Glass kind="soft" />
            חוזה שכירות חדש
          </Link>
          <Link className="btn btn-primary" href="/properties/new">
            <Glass kind="action" />
            דירה חדשה
          </Link>
        </div>
      </header>

      <div className="stack">
        <div className="toolbar">
          <nav aria-label="תצוגה" className="segmented">
            <Link href={listHref({ ...list, view: "table" })} aria-current={view === "table" ? "true" : undefined}>
              <Icon name="table" />
              טבלה
            </Link>
            <Link href={listHref({ ...list, view: "cards" })} aria-current={view === "cards" ? "true" : undefined}>
              <Icon name="grid" />
              כרטיסים
            </Link>
          </nav>
        </div>
        <nav aria-label="סינון דירות" className="chip-row">
          <span className="label">סינון:</span>
          <Link className="chip" href={listHref({ ...list, status: "all" })} aria-current={status === "all" ? "true" : undefined}>
            הכל
          </Link>
          <Link
            className="chip"
            href={listHref({ ...list, status: "occupied" })}
            aria-current={status === "occupied" ? "true" : undefined}
          >
            מושכרת
          </Link>
          <Link
            className="chip"
            href={listHref({ ...list, status: "vacant" })}
            aria-current={status === "vacant" ? "true" : undefined}
          >
            פנויה
          </Link>
          <Link className="chip" href={listHref({ ...list, reminders: !withReminders })} aria-current={withReminders ? "true" : undefined}>
            עם תזכורת
          </Link>
        </nav>

        {error ? (
          <p className="notice notice-error" role="alert">
            לא הצלחנו לטעון את רשימת הדירות. נסו לרענן את הדף.
          </p>
        ) : shown.length === 0 ? (
          <p className="muted">{rows.length === 0 ? "עדיין אין דירות. אפשר להוסיף דירה דרך חוזה שכירות חדש." : missing ? "הכול הושלם. אין דירות שחסר בהן הפרט הזה." : "אין דירות שמתאימות לסינון."}</p>
        ) : missing ? (
          <section className="card dash-panel" aria-labelledby="missing-title">
            <Glass />
            <div className="dash-panel-head">
              <h2 id="missing-title" className="card-title">
                חסר: {MISSING_LABELS[missing]}
              </h2>
              <Link href="/properties">לכל הדירות</Link>
            </div>
            <ul className="dash-list">
              {shown.map((r) => (
                <li key={r.id}>
                  <div className="dash-item-main">
                    <b>
                      <Link href={`/properties/${r.id}`}>
                        {formatAddress(r)}
                      </Link>
                    </b>
                    <span className="muted">
                      {missing === "tenant_phones"
                        ? r.tenants.join(", ")
                        : missing === "owner_phones"
                          ? (r.ownerName ?? "בעל הדירה לא ידוע")
                          : ""}
                    </span>
                  </div>
                  <Link className="btn btn-primary btn-sm" href={fixHref(missing, r.gap)}>
                    <Glass kind="action" />
                    להשלמה
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : view === "cards" ? (
          <ul className="property-cards">
            {shown.map((r) => (
              <li key={r.id}>
                <Link className="property-card" href={`/properties/${r.id}`}>
                  <span className="property-photo" aria-hidden="true">
                    {/* Stays under the photo: seen when there is none, or when it doesn't load. */}
                    <Icon name="building" />
                    {r.cover && coverUrls.has(r.cover) ? (
                      // eslint-disable-next-line @next/next/no-img-element -- signed URL from the private bucket
                      <img src={coverUrls.get(r.cover) ?? undefined} alt="" loading="lazy" />
                    ) : null}
                  </span>
                  <span className="property-card-body">
                    <span className="status-row">
                      <span className={`status status-${r.status}`}>{PROPERTY_STATUS_LABELS[r.status]}</span>
                    </span>
                    <b>{formatAddress(r)}</b>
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
            <table className="table table-stack table-sort">
              <thead>
                <tr>
                  {SORT_COLUMNS.map(({ key, label }) => {
                    const dir = sort.key === key ? sort.dir : null;
                    return (
                      <th key={key} scope="col" aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : undefined}>
                        <Link className="sort-link" href={listHref({ ...list, sort: nextSort(sort, key) })} scroll={false}>
                          {label}
                          <Icon name={dir ? `sort-${dir}` : "sort"} />
                        </Link>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id}>
                    <td data-label="עיר">{r.city}</td>
                    <td data-label="רחוב">
                      <Link href={`/properties/${r.id}`}>{streetText(r)}</Link>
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
