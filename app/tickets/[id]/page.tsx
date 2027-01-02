import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { formatAddress } from "@/lib/properties/address";
import { requireAppUser } from "@/lib/auth";
import { DEFAULT_APPROVAL_LIMIT } from "@/lib/properties/form";
import { bedekContractorMessage } from "@/lib/messages/templates";
import { inBedek, todayInIsrael } from "@/lib/leases/reminders";
import { daysOpen, isRecurring, needsOwnerApproval, profit, RECURRING_WINDOW_DAYS } from "@/lib/tickets/flags";
import { formatShekels, OPENED_BY_LABELS, PAYER_LABELS, toMoney, type Payer } from "@/lib/tickets/format";
import { formatArrival, isoToIsraelLocal } from "@/lib/tickets/israel-time";
import { isNeglected } from "@/lib/tickets/stage";
import { isTicketStatus, TICKET_STATUS_LABELS, type TicketStatus } from "@/lib/tickets/status";
import { formatIsraelDate } from "@/lib/tenant/format";
import { createClient } from "@/lib/supabase/server";
import { TriageSchema, URGENCY_LABELS, type Urgency } from "@/lib/ai/schemas";
import { TriagePanel } from "./triage";
import { ArrivalStep, CloseStep, CostStep, LoggedWhatsApp, ResolveStep, VendorStep, type VendorOption } from "./steps";

export const metadata = { title: "תקלה · פליטר" };

const SIGNED_URL_SECONDS = 10 * 60;
const DAY_MS = 86_400_000;

type Owner = { name: string; phone: string | null };
type Property = {
  id: string;
  archived_at: string | null;
  address: string;
  city: string;
  unit: string | null;
  floor: string | null;
  bedek_start: string | null;
  bedek_end: string | null;
  bedek_contractor_name: string | null;
  bedek_contractor_phone: string | null;
  approval_limit: number | string;
  owners: Owner | Owner[] | null;
};
type Tenant = { name: string; phone: string | null };
type Lease = { id: string; lease_tenants: Tenant[] | null };
type Ticket = {
  id: string;
  property_id: string;
  category: string;
  description: string | null;
  status: string;
  vendor_id: string | null;
  estimated_cost: number | string | null;
  owner_approved_at: string | null;
  owner_approval_note: string | null;
  scheduled_at: string | null;
  vendor_cost: number | string | null;
  payer: Payer | null;
  owner_charge: number | string | null;
  commission: number | string | null;
  opened_by: "tenant" | "staff";
  photo_token: string;
  urgency: Urgency | null;
  triage: unknown;
  triage_confirmed_at: string | null;
  created_at: string;
  closed_at: string | null;
  properties: Property | Property[] | null;
  leases: Lease | Lease[] | null;
};
type Event = { id: string; kind: string; text: string | null; at: string; by_user: string | null };
type HistoryRow = { id: string; category: string; status: string; created_at: string; vendor_cost: number | string | null };

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("he-IL", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jerusalem" }).format(
    new Date(iso),
  );
}

function StatusLabel({ status }: { status: string }) {
  return isTicketStatus(status) ? <span className={`status status-${status}`}>{TICKET_STATUS_LABELS[status]}</span> : <>{status}</>;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="card stack" aria-labelledby={id}>
      <Glass />
      <h2 id={id} className="card-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

// One fault, top to bottom: bedek, recurring, description and photos, "פתרתי בשיחה", vendor, cost and owner
// approval, arrival, close, and the timeline. Only Tal and Li see this page (RLS client throughout).
export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: row } = await supabase
    .from("tickets")
    .select(
      "id, property_id, category, description, status, vendor_id, estimated_cost, owner_approved_at, owner_approval_note, scheduled_at, vendor_cost, payer, owner_charge, commission, opened_by, photo_token, urgency, triage, triage_confirmed_at, created_at, closed_at, properties(id, archived_at, address, city, unit, floor, bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone, approval_limit, owners(name, phone)), leases(id, lease_tenants(name, phone))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!row) notFound();
  const ticket = row as unknown as Ticket;
  const property = one(ticket.properties);
  if (!property) notFound();

  const [{ data: photoRows }, { data: eventRows }, { data: userRows }, { data: vendorRows }, { data: historyRows }] =
    await Promise.all([
      supabase.from("ticket_photos").select("id, path").eq("ticket_id", id),
      supabase.from("ticket_events").select("id, kind, text, at, by_user").eq("ticket_id", id).order("at", { ascending: true }),
      supabase.from("app_users").select("user_id, name"),
      supabase.from("vendors").select("id, name, phone, trades, commission_percent").order("name"),
      supabase
        .from("tickets")
        .select("id, category, status, created_at, vendor_cost")
        .eq("property_id", ticket.property_id)
        .order("created_at", { ascending: false }),
    ]);

  const owner = one(property.owners);
  const lease = one(ticket.leases);
  const tenant = lease?.lease_tenants?.[0] ?? null; // the lease's first tenant
  const status = ticket.status as TicketStatus;
  const closed = status === "closed";
  const archived = property.archived_at !== null;
  const now = new Date().toISOString();
  const today = todayInIsrael();
  const createdOn = todayInIsrael(new Date(ticket.created_at));
  const address = formatAddress(property);
  const description = ticket.description ?? "";
  const vendors = (vendorRows ?? []) as (VendorOption & { commission_percent: number | string | null })[];
  const vendor = vendors.find((v) => v.id === ticket.vendor_id) ?? null;
  // AI triage: a stored suggestion (only applied once Li confirms it).
  const parsedTriage = TriageSchema.safeParse(ticket.triage);
  const triage = parsedTriage.success ? parsedTriage.data : null;
  const triageConfirmed = Boolean(triage && ticket.triage_confirmed_at);
  const triageVendor = triage?.vendorId ? (vendors.find((v) => v.id === triage.vendorId) ?? null) : null;
  const names = new Map(((userRows ?? []) as { user_id: string; name: string }[]).map((u) => [u.user_id, u.name]));
  const events = (eventRows ?? []) as Event[];

  const neglected = isNeglected(ticket, events.at(-1)?.at ?? null, new Date());

  // 1. Bedek: on the day the fault was opened.
  const bedek = inBedek(property, createdOn);

  // 2. Recurring: the same category on this property in the 90 days before this fault.
  const history = (historyRows ?? []) as HistoryRow[];
  const recurring = isRecurring(ticket, history);
  const windowStart = Date.parse(ticket.created_at) - RECURRING_WINDOW_DAYS * DAY_MS;
  const earlier = history.filter(
    (h) =>
      h.id !== ticket.id &&
      h.category === ticket.category &&
      Date.parse(h.created_at) >= windowStart &&
      Date.parse(h.created_at) <= Date.parse(ticket.created_at),
  );
  const earlierTotal = earlier.reduce((sum, h) => sum + (toMoney(h.vendor_cost) ?? 0), 0);

  // 3. Photos: the private bucket, signed URLs for 10 minutes.
  const photos = (photoRows ?? []) as { id: string; path: string }[];
  const signed = photos.length
    ? ((await supabase.storage.from("private").createSignedUrls(photos.map((p) => p.path), SIGNED_URL_SECONDS)).data ?? [])
    : [];
  const urlByPath = new Map(signed.filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));

  // The vendor and the bedek contractor get the photos as a link in the message.
  const head = await headers();
  const host = head.get("x-forwarded-host") ?? head.get("host") ?? "";
  const proto = head.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const photosUrl = photos.length ? `${proto}://${host}/f/${ticket.photo_token}` : null;

  const estimate = toMoney(ticket.estimated_cost);
  const limit = toMoney(property.approval_limit) ?? DEFAULT_APPROVAL_LIMIT;
  const vendorCost = toMoney(ticket.vendor_cost);
  const ownerCharge = toMoney(ticket.owner_charge);
  const commission = toMoney(ticket.commission);
  const finalProfit = profit(ownerCharge, vendorCost, commission, ticket.payer);

  return (
    <AppShell current="/tickets" user={user}>
      <header className="page-header">
        <div className="stack" style={{ gap: "var(--space-2)" }}>
          <h1>
            {ticket.category} · {address}
          </h1>
          <p className="status-row" style={{ margin: 0 }}>
            <StatusLabel status={status} />
            {!closed && <span className="muted">פתוחה {daysOpen(ticket.created_at, now)} ימים</span>}
            {neglected && <span className="status status-attention">לא טופלה שבוע</span>}
            {recurring && <span className="status status-attention">תקלה חוזרת</span>}
            {ticket.urgency && <span className={`status status-urgency-${ticket.urgency}`}>{URGENCY_LABELS[ticket.urgency]}</span>}
          </p>
        </div>
        <div className="btn-row">
          <Link className="btn btn-secondary" href="/tickets">
            <Glass kind="soft" />
            חזרה לתקלות
          </Link>
          <Link className="btn btn-secondary" href={`/properties/${property.id}`}>
            <Glass kind="soft" />
            כרטיס הדירה
          </Link>
        </div>
      </header>

      <div className="stack">
        {archived && (
          <p className="notice" role="note">
            הדירה בארכיון, ולכן התקלה לצפייה בלבד.
          </p>
        )}
        {bedek && !archived && (
          <aside className="notice notice-warning stack" role="note" aria-label="תקופת בדק">
            <p style={{ margin: 0 }}>
              <strong>הדירה בתקופת בדק.</strong> תקלות בנייה עוברות לקבלן
              {property.bedek_contractor_name ? `: ${property.bedek_contractor_name}` : ""}
              {property.bedek_contractor_phone ? (
                <>
                  , <span className="ltr">{property.bedek_contractor_phone}</span>
                </>
              ) : null}
              .
            </p>
            <LoggedWhatsApp
              ticketId={ticket.id}
              to="bedek"
              name="קבלן הבדק"
              phone={property.bedek_contractor_phone}
              message={bedekContractorMessage({
                contractorName: property.bedek_contractor_name ?? "",
                address,
                description,
                photosUrl,
              })}
            />
          </aside>
        )}

        {recurring && (
          <aside className="notice notice-warning stack" role="note" aria-label="תקלה חוזרת">
            <p style={{ margin: 0 }}>
              <strong>תקלה חוזרת:</strong> {earlier.length} תקלות קודמות בתחום הזה בדירה ב-{RECURRING_WINDOW_DAYS} הימים
              שלפני התקלה הזו. עלות כוללת: <span className="ltr">{formatShekels(earlierTotal)}</span>.
            </p>
            <ul style={{ margin: 0, paddingInlineStart: "var(--space-5)" }}>
              {earlier.map((h) => (
                <li key={h.id}>
                  <Link href={`/tickets/${h.id}`}>
                    <span className="ltr">{formatIsraelDate(h.created_at)}</span> · {h.category}
                  </Link>{" "}
                  <StatusLabel status={h.status} />
                </li>
              ))}
            </ul>
          </aside>
        )}

        <Section id="description" title="תיאור התקלה">
          <dl className="facts">
            <dt>נפתחה</dt>
            <dd>
              <span className="ltr">{formatDateTime(ticket.created_at)}</span> על ידי {OPENED_BY_LABELS[ticket.opened_by]}
            </dd>
            <dt>דייר</dt>
            <dd>
              {tenant ? (
                <>
                  {tenant.name}
                  {tenant.phone ? (
                    <>
                      {" · "}
                      <span className="ltr">{tenant.phone}</span>
                    </>
                  ) : null}
                </>
              ) : (
                <span className="muted">לא ידוע</span>
              )}
            </dd>
          </dl>
          <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{description || <span className="muted">אין תיאור.</span>}</p>
          {photos.length > 0 && (
            <ul className="photo-grid">
              {photos.map((p, i) => {
                const url = urlByPath.get(p.path);
                const alt = `תמונה ${i + 1} של התקלה`;
                return (
                  <li key={p.id}>
                    {url ? (
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element -- signed URL from the private bucket */}
                        <img src={url} alt={alt} loading="lazy" />
                      </a>
                    ) : (
                      <span className="muted">{alt}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        {/* The management ended with the fault open: there is nothing left to do with it here. */}
        {archived && !closed ? null : (
        <>
        {!closed && (
          <Section id="resolve" title="פתרתי בשיחה">
            <p className="muted" style={{ margin: 0 }}>
              אם התקלה נפתרה בטלפון, כתבו מה סוכם והתקלה תיסגר.
            </p>
            <ResolveStep ticketId={ticket.id} />
          </Section>
        )}

        {!closed && (
          <Section id="triage" title="הצעת מיון">
            <TriagePanel ticketId={ticket.id} triage={triage} confirmed={triageConfirmed} vendorName={triageVendor?.name ?? null}
              bedekContractor={bedek ? property.bedek_contractor_name : null}
            />
          </Section>
        )}

        <Section id="vendor" title="שליחה לספק">
          {closed ? (
            <p style={{ margin: 0 }}>{vendor ? `הספק: ${vendor.name}` : <span className="muted">לא נשלחה לספק.</span>}</p>
          ) : (
            <>
              {vendor && <p style={{ margin: 0 }}>הספק עכשיו: {vendor.name}</p>}
              <VendorStep
                key={triageConfirmed ? `triage-${ticket.triage_confirmed_at}` : "manual"}
                ticketId={ticket.id}
                vendors={vendors}
                currentVendorId={ticket.vendor_id ?? (triageConfirmed ? (triageVendor?.id ?? null) : null)}
                address={address}
                description={triageConfirmed && triage ? triage.vendorNote : description}
                tenantName={tenant?.name ?? "לא ידוע"}
                tenantPhone={tenant?.phone ?? "לא ידוע"}
                photosUrl={photosUrl}
              />
            </>
          )}
        </Section>

        <Section id="cost" title="הערכת עלות">
          {closed ? (
            <p style={{ margin: 0 }}>
              {estimate !== null ? (
                <>
                  הערכה: <span className="ltr">{formatShekels(estimate)}</span>
                </>
              ) : (
                <span className="muted">לא נרשמה הערכה.</span>
              )}
              {ticket.owner_approved_at ? (
                <>
                  {" · "}בעל הדירה אישר ב-<span className="ltr">{formatIsraelDate(ticket.owner_approved_at)}</span>
                  {ticket.owner_approval_note ? `: ${ticket.owner_approval_note}` : ""}
                </>
              ) : null}
            </p>
          ) : (
            <CostStep
              ticketId={ticket.id}
              estimatedCost={estimate}
              approvalLimit={limit}
              needsApproval={needsOwnerApproval(estimate, limit)}
              approvedOn={ticket.owner_approved_at ? formatIsraelDate(ticket.owner_approved_at) : null}
              approvalNote={ticket.owner_approval_note}
              owner={owner ? { name: owner.name, phone: owner.phone } : null}
              address={address}
              description={description}
              today={today}
            />
          )}
        </Section>

        <Section id="arrival" title="מועד הגעה">
          {closed ? (
            <p style={{ margin: 0 }}>
              {ticket.scheduled_at ? formatArrival(ticket.scheduled_at) : <span className="muted">לא נקבע מועד.</span>}
            </p>
          ) : (
            <ArrivalStep
              ticketId={ticket.id}
              scheduledLocal={ticket.scheduled_at ? isoToIsraelLocal(ticket.scheduled_at) : null}
              arrivalText={ticket.scheduled_at ? formatArrival(ticket.scheduled_at) : null}
              tenant={tenant}
              vendorName={vendor?.name ?? "איש המקצוע"}
            />
          )}
        </Section>

        <Section id="close" title="סגירת התקלה">
          {closed ? (
            <dl className="facts">
              <dt>נסגרה</dt>
              <dd>
                <span className="ltr">{ticket.closed_at ? formatDateTime(ticket.closed_at) : ""}</span>
              </dd>
              <dt>עלות הספק</dt>
              <dd>{vendorCost !== null ? <span className="ltr">{formatShekels(vendorCost)}</span> : "לא נרשמה"}</dd>
              <dt>מי משלם</dt>
              <dd>{ticket.payer ? PAYER_LABELS[ticket.payer] : "לא נרשם"}</dd>
              <dt>חיוב בעל הדירה</dt>
              <dd>{ownerCharge !== null ? <span className="ltr">{formatShekels(ownerCharge)}</span> : "לא נרשם"}</dd>
              <dt>עמלה מהספק</dt>
              <dd>{commission !== null ? <span className="ltr">{formatShekels(commission)}</span> : "לא נרשמה"}</dd>
              <dt>רווח</dt>
              <dd>{finalProfit !== null ? <strong>רווח: {formatShekels(finalProfit)}</strong> : "לא ידוע"}</dd>
            </dl>
          ) : (
            <CloseStep
              key={vendor?.id ?? "none"}
              ticketId={ticket.id}
              commissionPercent={toMoney(vendor?.commission_percent)}
              approvalLimit={limit}
              estimatedCost={estimate}
              approved={ticket.owner_approved_at !== null}
            />
          )}
        </Section>
        </>
        )}

        <Section id="timeline" title="ציר זמן">
          {events.length ? (
            <ol className="stack" style={{ margin: 0, paddingInlineStart: "var(--space-5)" }}>
              {events.map((e) => (
                <li key={e.id}>
                  <span className="ltr">{formatDateTime(e.at)}</span> · {e.text ?? e.kind} ·{" "}
                  <span className="muted">{e.by_user ? (names.get(e.by_user) ?? "צוות") : "הדייר"}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">אין עדיין פעולות.</p>
          )}
        </Section>
      </div>
    </AppShell>
  );
}
