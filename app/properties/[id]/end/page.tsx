import Link from "next/link";
import { notFound } from "next/navigation";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { formatAddress, type AddressParts } from "@/lib/properties/address";
import { GUARANTEE_LABELS, type GuaranteeKind } from "@/lib/ai/schemas";
import { requireAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatShekels, toMoney } from "@/lib/tickets/format";
import { formatArrival } from "@/lib/tickets/israel-time";
import { MoveOutChecklist } from "./move-out";
import { RenewalForm, type CurrentLeaseValues } from "./renewal";

export const metadata = { title: "סיום חוזה / חידוש · פליטר" };

type Path = "continue" | "leave";

function formatDate(date: string | null): string | null {
  if (!date) return null;
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  return new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeZone: "UTC" }).format(d);
}

// End of contract: "ממשיכים" (renewal: upload the addendum, approve the new dates and rent) or
// "עוזבים" (move-out checklist, then "סיים חוזה").
export default async function EndOfContractPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const path: Path | null = sp.path === "continue" || sp.path === "leave" ? sp.path : null;

  // RLS client (signed-in app user).
  const supabase = await createClient();
  const [{ data: property }, { data: leaseRows }, { count: moveoutCount }, { data: faultRows, error: faultsError }] = await Promise.all([
    supabase.from("properties").select("id, address, city, unit, floor").eq("id", id).maybeSingle(),
    supabase
      .from("leases")
      .select("id, start_date, end_date, rent, option_months, option_notice_date, guarantees(id, kind, amount, notes, returned)")
      .eq("property_id", id)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(1),
    supabase.from("property_photos").select("id", { count: "exact", head: true }).eq("property_id", id).eq("kind", "moveout"),
    supabase
      .from("tickets")
      .select("id, category, description, scheduled_at")
      .eq("property_id", id)
      .neq("status", "closed")
      .order("created_at", { ascending: true }),
  ]);
  if (!property) notFound();
  const lease = (leaseRows ?? [])[0] as
    | {
        id: string;
        start_date: string | null;
        end_date: string | null;
        rent: number | string | null;
        option_months: number | null;
        option_notice_date: string | null;
        guarantees: { id: string; kind: GuaranteeKind; amount: number | string | null; notes: string | null; returned: boolean }[] | null;
      }
    | undefined;

  const title = formatAddress(property as AddressParts);
  const cardHref = `/properties/${id}`;

  const current: CurrentLeaseValues | null = lease
    ? {
        startDate: formatDate(lease.start_date),
        endDate: formatDate(lease.end_date),
        rent: toMoney(lease.rent) === null ? null : formatShekels(toMoney(lease.rent)!),
        optionMonths: lease.option_months === null ? null : `${lease.option_months} חודשים`,
        optionNoticeDate: formatDate(lease.option_notice_date),
      }
    : null;

  const guarantees = (lease?.guarantees ?? []).map((g) => {
    const amount = toMoney(g.amount);
    return {
      id: g.id,
      label: `${GUARANTEE_LABELS[g.kind] ?? g.kind}${amount === null ? "" : ` ${formatShekels(amount)}`}`,
      notes: g.notes,
      returned: g.returned,
    };
  });

  const now = new Date();
  const openFaults = faultsError
    ? null
    : (faultRows ?? []).map((t) => ({
        id: t.id as string,
        category: t.category as string,
        description: t.description as string | null,
        arrival: t.scheduled_at ? formatArrival(t.scheduled_at as string) : null,
        upcoming: Boolean(t.scheduled_at) && new Date(t.scheduled_at as string) > now,
      }));

  return (
    <AppShell current="/properties" user={user}>
      <header className="page-header">
        <h1>סיום חוזה / חידוש: {title}</h1>
        <div className="btn-row">
          <Link className="btn btn-secondary" href={cardHref}>
            <Glass kind="soft" />
            חזרה לכרטיס הדירה
          </Link>
        </div>
      </header>

      {!lease ? (
        <p className="muted">אין חוזה פעיל לדירה הזו.</p>
      ) : (
        <div className="stack">
          <nav className="chip-row" aria-label="מה קורה בסוף החוזה">
            <Link className="chip" href={`${cardHref}/end?path=continue`} aria-current={path === "continue" ? "true" : undefined}>
              ממשיכים
            </Link>
            <Link className="chip" href={`${cardHref}/end?path=leave`} aria-current={path === "leave" ? "true" : undefined}>
              עוזבים
            </Link>
          </nav>

          {path === null && <p className="muted">הדיירים ממשיכים בחוזה חדש או בנספח, או עוזבים את הדירה? בחרו למעלה.</p>}

          {path === "continue" && current && (
            <section className="card stack" aria-labelledby="renewal-title">
              <Glass />
              <h2 id="renewal-title" className="card-title">
                חידוש החוזה
              </h2>
              <p className="muted" style={{ margin: 0 }}>
                מעלים את הנספח או את החוזה החדש, בודקים את התאריכים ושכר הדירה, ולוחצים &quot;אשר ושמור&quot;. הדיירים,
                הבטוחות, המסמכים הקודמים והקישור לדייר נשארים כמו שהם.
              </p>
              <RenewalForm propertyId={id} leaseId={lease.id} current={current} />
            </section>
          )}

          {path === "leave" && (
            <section className="card stack" aria-labelledby="moveout-title">
              <Glass />
              <h2 id="moveout-title" className="card-title">
                רשימת עזיבה
              </h2>
              <MoveOutChecklist
                propertyId={id}
                leaseId={lease.id}
                moveoutCount={moveoutCount ?? 0}
                guarantees={guarantees}
                openFaults={openFaults}
              />
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
