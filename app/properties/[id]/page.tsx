import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { AskContract } from "@/components/AskContract";
import { ReminderLabels } from "@/components/ReminderLabels";
import { formatAddress, type AddressParts } from "@/lib/properties/address";
import { GUARANTEE_LABELS, type GuaranteeKind } from "@/lib/ai/schemas";
import { requireAppUser } from "@/lib/auth";
import { inBedek, leaseReminders, todayInIsrael } from "@/lib/leases/reminders";
import { isRenewalStatus, RENEWAL_CHOICES, RENEWAL_LABELS, renewalAttention, type RenewalStatus } from "@/lib/leases/renewal";
import { renewalMessage, tenantGreetingMessage } from "@/lib/messages/templates";
import { toWaNumber, waLink } from "@/lib/whatsapp/link";
import { SendWhatsApp } from "@/components/SendWhatsApp";
import { dayText, instantDayText, slashDates } from "@/lib/dates";
import { monthlyFee } from "@/lib/properties/fee";
import { PROPERTY_DETAILS_COLUMNS, propertyFacts, type PropertyDetails } from "@/lib/properties/details";
import { PHOTO_KIND_LABELS, PROPERTY_STATUS_LABELS, type PhotoKind, type PropertyStatus } from "@/lib/properties/status";
import { createClient } from "@/lib/supabase/server";
import { phoneKey } from "@/lib/tenant/phone";
import { isTicketStatus, TICKET_STATUS_LABELS } from "@/lib/tickets/status";
import { RestoreButton } from "../archive/buttons";
import { PropertyPhotoUpload } from "./photos";
import { markRenewalAsked, setRenewalStatus } from "./renewal-actions";
import { TenantCodeReset } from "./tenant-code";
import { TenantLink } from "./tenant-link";
import { OwnerPhone, TenantPhone } from "./tenant-phone";

export const metadata = { title: "כרטיס דירה · פליטר" };

const SIGNED_URL_SECONDS = 10 * 60;
const DOC_KIND_LABELS = { contract: "חוזה", addendum: "נספח" } as const;

type Owner = { id: string; name: string; phone: string | null; notes: string | null };
type Lease = {
  id: string;
  start_date: string | null;
  end_date: string | null;
  rent: number | string | null;
  option_months: number | null;
  option_notice_date: string | null;
  option_terms: string | null;
  status: string;
  renewal_status: string | null;
  token: string;
  lease_tenants: { id: string; name: string; phone: string | null }[] | null;
  guarantees: { id: string; kind: GuaranteeKind; amount: number | string | null; notes: string | null; returned: boolean }[] | null;
  lease_documents: { id: string; kind: keyof typeof DOC_KIND_LABELS; uploaded_at: string }[] | null;
};

function formatDate(date: string | null): string {
  return dayText(date) || "לא ידוע";
}

function formatMoney(v: number | string | null): string | null {
  if (v === null || v === undefined || v === "") return null;
  return `${Number(v).toLocaleString("he-IL", { maximumFractionDigits: 2 })} ₪`;
}

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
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

// The apartment card: owner, tenants, lease, guarantees, documents, photos, fault history, reminders, tenant link.
export default async function PropertyCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const { id } = await params;
  const { saved, renewed, ended, updated, restored } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  // RLS client (signed-in app user) for everything, including signed URLs from the private bucket.
  const supabase = await createClient();
  const [{ data: property }, { data: leaseRows }, { data: photoRows }, { data: ticketRows }] = await Promise.all([
    supabase
      .from("properties")
      .select(`id, address, city, unit, status, bedek_start, bedek_end, bedek_contractor_name, bedek_contractor_phone, archived_at, approval_limit, management_fee, management_percent, ${PROPERTY_DETAILS_COLUMNS}, owners(id, name, phone, notes)`)
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("leases")
      .select(
        "id, start_date, end_date, rent, option_months, option_notice_date, option_terms, status, renewal_status, token, lease_tenants(id, name, phone), guarantees(id, kind, amount, notes, returned), lease_documents(id, kind, uploaded_at)",
      )
      .eq("property_id", id)
      // An archived apartment shows the contract it had when its management ended.
      .in("status", ["active", "archived"])
      .order("created_at", { ascending: false })
      .limit(1),
    supabase.from("property_photos").select("id, path, kind, taken_at").eq("property_id", id).order("taken_at", { ascending: false }),
    supabase
      .from("tickets")
      .select("id, category, description, status, created_at")
      .eq("property_id", id)
      .order("created_at", { ascending: false }),
  ]);
  if (!property) notFound();

  const owner = one(property.owners as Owner | Owner[] | null);
  const lease = ((leaseRows ?? []) as Lease[])[0] ?? null;
  const today = todayInIsrael();
  const archivedAt = property.archived_at as string | null;
  const fee = monthlyFee(
    { management_fee: property.management_fee as number | null, management_percent: property.management_percent as number | null },
    lease?.rent ?? null,
  );
  const reminders = lease && !archivedAt ? leaseReminders(lease, today) : [];
  const bedek = inBedek(
    { bedek_start: property.bedek_start as string | null, bedek_end: property.bedek_end as string | null },
    today,
  );
  const status = property.status as PropertyStatus;
  const facts = propertyFacts(property as unknown as PropertyDetails);
  // Lease renewal (90/60 days before the end): shown while the end is near or a status was recorded.
  const endReminder = reminders.find((r) => r.kind === "end90" || r.kind === "end60") ?? null;
  const renewal: RenewalStatus | null = lease && isRenewalStatus(lease.renewal_status) ? lease.renewal_status : null;
  const showRenewal = Boolean(lease && !archivedAt && (endReminder || renewal));
  const renewalWhy = endReminder ? renewalAttention(endReminder.daysLeft, renewal) : null;
  const tenants = lease?.lease_tenants ?? [];
  // Who already chose a code for the tenant link, by phone. The code itself can't be read here (migration 0024).
  const { data: codes } = lease ? await supabase.from("tenant_codes").select("phone_key").eq("lease_id", lease.id) : { data: null };
  const codeKeys = new Set<string | null>((codes ?? []).map((c) => c.phone_key as string));
  const guarantees = lease?.guarantees ?? [];
  const documents = [...(lease?.lease_documents ?? [])].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
  const tickets = (ticketRows ?? []) as { id: string; category: string; description: string | null; status: string; created_at: string }[];

  const openTickets = tickets.filter((t) => t.status !== "closed");
  const faultsNeedAttention = openTickets.some((t) => t.status === "new" || t.status === "awaiting_owner");

  // Photos live in the private bucket: show them only through signed URLs that last 10 minutes.
  const photos = (photoRows ?? []) as { id: string; path: string; kind: PhotoKind; taken_at: string }[];
  const signed = photos.length
    ? (await supabase.storage.from("private").createSignedUrls(photos.map((p) => p.path), SIGNED_URL_SECONDS)).data ?? []
    : [];
  const urlByPath = new Map(signed.filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
  const origin = await siteOrigin();

  return (
    <AppShell current="/properties" user={user}>
      <header className="page-header">
        <h1>
          {formatAddress(property as AddressParts)}
        </h1>
        {archivedAt ? (
          <div className="btn-row">
            <RestoreButton propertyId={property.id as string} />
            <Link className="btn btn-secondary" href="/properties/archive">
              <Glass kind="soft" />
              חזרה לארכיון
            </Link>
          </div>
        ) : (
        <div className="btn-row">
          {!documents.some((d) => d.kind === "contract") && (
            <Link className="btn btn-primary" href={`/contracts/new?property=${property.id as string}`}>
              <Glass kind="action" />
              העלאת חוזה
            </Link>
          )}
          {lease && (
            <Link className="btn btn-secondary" href={`/properties/${property.id as string}/end`}>
              <Glass kind="soft" />
              סיום חוזה / חידוש
            </Link>
          )}
          <Link className="btn btn-primary" href={`/properties/${property.id as string}/edit`}>
            <Glass kind="action" />
            עריכת הדירה
          </Link>
          <Link className="btn btn-secondary" href="/properties">
            <Glass kind="soft" />
            חזרה לדירות
          </Link>
        </div>
        )}
      </header>

      <div className="stack">
        {archivedAt && (
          <p className="notice" role="note">
            <strong>הדירה בארכיון</strong> מאז <span className="ltr">{instantDayText(archivedAt)}</span>. הניהול הסתיים, והקישור
            לדייר לא פעיל. הפרטים כאן לצפייה בלבד.
          </p>
        )}
        {restored === "1" && (
          <p className="notice" role="status">
            הדירה חזרה לניהול, והקישור לדייר שוב פעיל אם יש חוזה.
          </p>
        )}
        {saved === "1" && (
          <p className="notice" role="status">
            החוזה נשמר בכרטיס הדירה, עם הדיירים והבטוחות.
          </p>
        )}
        {saved === "addendum" && (
          <p className="notice" role="status">
            הנספח נשמר במסמכים, ופרטי החוזה עודכנו.
          </p>
        )}
        {(updated === "1" || updated === "new") && (
          <p className="notice" role="status">
            {updated === "new" ? "הדירה נוספה. כשיש שוכר, מעלים כאן את החוזה." : "פרטי הדירה עודכנו."}
          </p>
        )}
        {renewed === "1" && (
          <p className="notice" role="status">
            החוזה חודש. התאריכים ושכר הדירה עודכנו, והנספח נוסף למסמכים.
          </p>
        )}
        {ended === "1" && (
          <p className="notice" role="status">
            החוזה הסתיים. הדירה מסומנת פנויה, והקישור לדייר כבר לא פעיל.
          </p>
        )}

        <p className="status-row">
          {archivedAt ? (
            <span className="status">בארכיון</span>
          ) : (
            <span className={`status status-${status}`}>{PROPERTY_STATUS_LABELS[status]}</span>
          )}
        </p>

        {bedek && (
          <aside className="notice notice-warning" role="note" aria-label="תקופת בדק">
            <strong>הדירה בתקופת בדק</strong> עד <span className="ltr">{formatDate(property.bedek_end as string)}</span>. תקלות
            בנייה עוברות לקבלן
            {property.bedek_contractor_name ? (
              <>
                : {property.bedek_contractor_name as string}
                {property.bedek_contractor_phone ? (
                  <>
                    , <span className="ltr">{property.bedek_contractor_phone as string}</span>
                  </>
                ) : null}
              </>
            ) : null}
            .
          </aside>
        )}

        {facts.length > 0 && (
          <Section id="details" title="פרטי הדירה">
            <dl className="facts">
              {facts.map((f) => (
                <div key={f.label} style={{ display: "contents" }}>
                  <dt>{f.label}</dt>
                  <dd>{f.ltr ? <span className="ltr">{f.value}</span> : f.value}</dd>
                </div>
              ))}
            </dl>
          </Section>
        )}

        <div className="card-tiles">
          <Section id="reminders" title="תזכורות">
            {reminders.length ? (
              <ReminderLabels reminders={reminders} />
            ) : (
              <p className="muted">אין תזכורות כרגע.</p>
            )}
          </Section>
          <a className="card faults-tile" href="#faults">
            <Glass />
            <h2 className="card-title">תקלות</h2>
            <span className="faults-tile-row">
              תקלות פתוחות{" "}
              <span className="faults-tile-count">
                {faultsNeedAttention ? <span className="pop-tile-light" aria-hidden="true" /> : null}
                {openTickets.length}
              </span>
            </span>{" "}
            <span className="faults-tile-row">
              סה״כ תקלות <span className="faults-tile-count">{tickets.length}</span>
            </span>
            <Icon name="chevron" className="kpi-go" />
          </a>
        </div>

        {lease && showRenewal && (
          <section id="renewal" className={`card stack${renewalWhy ? " dash-urgent" : ""}`} aria-labelledby="renewal-title">
            <Glass />
            <h2 id="renewal-title" className="card-title">
              חידוש חוזה
            </h2>
            <p className="status-row" style={{ margin: 0 }}>
              {endReminder ? (
                <span className="status status-reminder">
                  החוזה מסתיים בעוד {endReminder.daysLeft} ימים, ב-<span className="ltr">{formatDate(lease.end_date)}</span>
                </span>
              ) : null}
              <span className={renewal ? `status status-renewal-${renewal}` : "status status-attention"}>
                {renewal ? RENEWAL_LABELS[renewal] : "עוד לא פנו לשוכר"}
              </span>
            </p>
            {/* At 61-90 days with no contact the pill already says it; the notice adds only the 60-day warnings. */}
            {renewalWhy && endReminder && endReminder.daysLeft <= 60 ? (
              <p className="notice notice-warning" style={{ margin: 0 }}>
                נשארו {endReminder.daysLeft} ימים והחידוש לא סגור: {renewalWhy}.
              </p>
            ) : null}

            {renewal !== "signed" && renewal !== "not_renewing" ? (
              tenants.length ? (
                tenants.map((t) => (
                  <SendWhatsApp
                    key={t.id}
                    name={t.name}
                    phone={t.phone}
                    label={`הודעה ל${t.name}: האם מחדשים?`}
                    message={renewalMessage({
                      tenantName: t.name.split(" ")[0],
                      address: property.address as string,
                      unit: property.unit as string | null,
                      city: property.city as string,
                      endDate: formatDate(lease.end_date),
                    })}
                    onSend={markRenewalAsked.bind(null, lease.id)}
                  />
                ))
              ) : (
                <p className="muted">אין דיירים עם טלפון בחוזה הזה.</p>
              )
            ) : null}

            <form action={setRenewalStatus} className="stack" style={{ gap: "var(--space-2)" }}>
              <input type="hidden" name="lease_id" value={lease.id} />
              <p style={{ margin: 0, fontWeight: "var(--weight-bold)" }}>מה השוכר ענה?</p>
              <div className="btn-row">
                {RENEWAL_CHOICES.map((c) => (
                  <button
                    key={c}
                    type="submit"
                    name="status"
                    value={c}
                    className={`btn ${c === renewal ? "btn-primary" : "btn-secondary"}`}
                    aria-pressed={c === renewal}
                  >
                    <Glass kind={c === renewal ? "action" : "soft"} />
                    {RENEWAL_LABELS[c]}
                  </button>
                ))}
              </div>
            </form>

            {renewal === "signed" ? (
              <p className="notice" style={{ margin: 0 }}>
                מעולה. עכשיו מעלים את הנספח ומעדכנים את התאריכים החדשים.{" "}
                <Link href={`/properties/${property.id as string}/end`}>לעדכון החוזה</Link>
              </p>
            ) : null}
            {renewal === "not_renewing" ? (
              <p className="notice" style={{ margin: 0 }}>
                הדירה תצטרך שוכר חדש. כשהשוכר יוצא, מסיימים את החוזה.{" "}
                <Link href={`/properties/${property.id as string}/end`}>לסיום החוזה</Link>
              </p>
            ) : null}
          </section>
        )}

        <div className="grid-2">
          <Section id="owner" title="בעל הדירה">
            {owner ? (
              <dl className="facts">
                <dt>שם</dt>
                <dd>{owner.name}</dd>
                <dt>טלפון</dt>
                <dd>{owner.phone ? <span className="ltr">{owner.phone}</span> : <span className="muted">אין</span>}</dd>
                {owner.notes ? (
                  <>
                    <dt>הערות</dt>
                    <dd>{owner.notes}</dd>
                  </>
                ) : null}
              </dl>
            ) : (
              <p className="muted">לא ידוע.</p>
            )}
            {owner && !archivedAt && !toWaNumber(owner.phone ?? "") ? (
              <OwnerPhone ownerId={owner.id} name={owner.name} phone={owner.phone ?? ""} />
            ) : null}
            <dl className="facts">
              <dt>סף אישור לדירה</dt>
              <dd>
                <span className="ltr">{formatMoney(property.approval_limit as number | string)}</span>
              </dd>
              <dt>דמי ניהול</dt>
              <dd>
                {property.management_percent !== null && property.management_fee === null ? (
                  <>
                    <span className="ltr">{Number(property.management_percent)}%</span> משכר הדירה
                    {fee === null ? null : (
                      <>
                        {" · "}
                        <span className="ltr">{formatMoney(fee)}</span> לחודש
                      </>
                    )}
                  </>
                ) : fee !== null ? (
                  <>
                    <span className="ltr">{formatMoney(fee)}</span> לחודש
                  </>
                ) : (
                  <span className="muted">לא ידוע</span>
                )}
              </dd>
            </dl>
            {!archivedAt && (
              <div className="btn-row">
                <Link className="btn btn-secondary" href={`/properties/${property.id as string}/archive`}>
                  <Glass kind="soft" />
                  סיום ניהול
                </Link>
              </div>
            )}
          </Section>

          <Section id="tenants" title="דיירים">
            {tenants.length ? (
              <ul className="stack" style={{ margin: 0, paddingInlineStart: "var(--space-5)" }}>
                {tenants.map((t) => {
                  const wa = t.phone && !archivedAt ? waLink(t.phone, tenantGreetingMessage({ tenantName: t.name.split(" ")[0] })) : null;
                  return (
                    <li key={t.id}>
                      {t.name}
                      {t.phone ? (
                        <>
                          {" · "}
                          <span className="ltr">{t.phone}</span>
                        </>
                      ) : (
                        <span className="muted"> · חסר טלפון</span>
                      )}
                      {wa ? (
                        <>
                          {" "}
                          <a className="btn btn-whatsapp" href={wa} target="_blank" rel="noopener noreferrer">
                            <Glass kind="action" />
                            וואטסאפ ל{t.name}
                          </a>
                        </>
                      ) : null}
                      {archivedAt || phoneKey(t.phone) ? null : <TenantPhone tenantId={t.id} name={t.name} phone={t.phone ?? ""} />}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="muted">אין דיירים פעילים.</p>
            )}
          </Section>
        </div>

        <Section id="lease" title="החוזה">
          {lease ? (
            <dl className="facts">
              <dt>תחילה</dt>
              <dd>
                <span className="ltr">{formatDate(lease.start_date)}</span>
              </dd>
              <dt>סיום</dt>
              <dd>
                <span className="ltr">{formatDate(lease.end_date)}</span>
              </dd>
              <dt>שכר דירה</dt>
              <dd>{formatMoney(lease.rent) ? <span className="ltr">{formatMoney(lease.rent)}</span> : "לא ידוע"}</dd>
              <dt>אופציה</dt>
              <dd>
                {lease.option_months ? `${lease.option_months} חודשים` : lease.option_terms ? "" : "אין"}
                {lease.option_terms ? `${lease.option_months ? " · " : ""}${slashDates(lease.option_terms)}` : null}
              </dd>
              {lease.option_notice_date && (
                <>
                  <dt>מועד הודעה על אופציה</dt>
                  <dd>
                    <span className="ltr">{formatDate(lease.option_notice_date)}</span>
                  </dd>
                </>
              )}
            </dl>
          ) : (
            <p className="muted">אין חוזה פעיל לדירה הזו.</p>
          )}
        </Section>

        {lease && (
          <Section id="guarantees" title="בטוחות">
            {guarantees.length ? (
              <div className="table-wrap">
                <table className="table table-stack">
                  <thead>
                    <tr>
                      <th scope="col">סוג</th>
                      <th scope="col">סכום</th>
                      <th scope="col">הערות</th>
                      <th scope="col">הוחזרה</th>
                    </tr>
                  </thead>
                  <tbody>
                    {guarantees.map((g) => (
                      <tr key={g.id}>
                        <td data-label="סוג">{GUARANTEE_LABELS[g.kind] ?? g.kind}</td>
                        <td data-label="סכום">
                          {formatMoney(g.amount) ? <span className="ltr">{formatMoney(g.amount)}</span> : "לא ידוע"}
                        </td>
                        <td data-label="הערות">{g.notes ?? ""}</td>
                        <td data-label="הוחזרה">{g.returned ? "כן" : "לא"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">אין בטוחות בחוזה.</p>
            )}
          </Section>
        )}

        {lease && (
          <Section id="documents" title="מסמכים">
            {documents.length ? (
              <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
                {documents.map((d) => (
                  <li key={d.id} className="btn-row" style={{ alignItems: "center" }}>
                    <span>
                      {DOC_KIND_LABELS[d.kind] ?? "מסמך"} · הועלה <span className="ltr">{instantDayText(d.uploaded_at)}</span>
                    </span>
                    <a className="btn btn-primary" href={`/api/contract-file/${d.id}`} target="_blank" rel="noopener noreferrer">
                      <Glass kind="action" />
                      פתח
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">אין מסמכים.</p>
            )}
          </Section>
        )}

        {lease && !archivedAt && (
          <Section id="ask" title="שאלה על חוזה">
            <AskContract propertyId={property.id as string} />
          </Section>
        )}

        {lease && !archivedAt && (
          <Section id="tenant-link" title="קישור לדייר">
            <p className="muted" style={{ margin: 0 }}>
              בקישור הזה הדייר פותח תקלות ורואה את התקלות שלו. בכניסה הראשונה הוא מקליד את מספר הטלפון שלו ובוחר קוד
              קבוע, ובכל כניסה אחר כך הוא מקליד את המספר ואת הקוד. רק מספר של דייר בדירה הזו פותח את הקישור.
            </p>
            <TenantLink
              leaseId={lease.id}
              origin={origin}
              token={lease.token}
              address={property.address as string}
              unit={(property.unit as string | null) ?? null}
              city={property.city as string}
              tenants={tenants.map((t) => ({ name: t.name, phone: t.phone }))}
            />
            {tenants
              .filter((t) => codeKeys.has(phoneKey(t.phone)))
              .map((t) => (
                <TenantCodeReset key={t.id} tenantId={t.id} name={t.name} />
              ))}
          </Section>
        )}

        <Section id="photos" title="תמונות">
          {photos.length ? (
            <ul className="photo-grid">
              {photos.map((p) => {
                const url = urlByPath.get(p.path);
                const alt = `תמונת ${PHOTO_KIND_LABELS[p.kind] ?? ""} מ-${instantDayText(p.taken_at)}`;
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
          ) : (
            <p className="muted">עדיין אין תמונות.</p>
          )}
          {!archivedAt && <PropertyPhotoUpload propertyId={property.id as string} />}
        </Section>

        <Section id="faults" title="היסטוריית תקלות">
          {tickets.length ? (
            <div className="table-wrap">
              <table className="table table-stack">
                <thead>
                  <tr>
                    <th scope="col">נפתחה</th>
                    <th scope="col">תחום</th>
                    <th scope="col">תיאור</th>
                    <th scope="col">מצב</th>
                    <th scope="col">פעולות</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((t) => (
                    <tr key={t.id}>
                      <td data-label="נפתחה">
                        <span className="ltr">{instantDayText(t.created_at)}</span>
                      </td>
                      <td data-label="תחום">{t.category}</td>
                      <td data-label="תיאור">{t.description ?? ""}</td>
                      <td data-label="מצב">
                        {isTicketStatus(t.status) ? (
                          <span className={`status status-${t.status}`}>{TICKET_STATUS_LABELS[t.status]}</span>
                        ) : (
                          t.status
                        )}
                      </td>
                      <td data-label="פעולות">
                        <Link className="btn btn-primary" href={`/tickets/${t.id}`}>
                          <Glass kind="action" />
                          פתח תקלה
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">אין תקלות בדירה הזו.</p>
          )}
        </Section>

        <a className="btn btn-secondary to-top" href="#page-top">
          <Glass kind="soft" />
          חזרה לתחילת העמוד
        </a>
      </div>
    </AppShell>
  );
}
