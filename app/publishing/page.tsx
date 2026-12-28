import Link from "next/link";
import { headers } from "next/headers";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { CopyPost } from "@/app/promotion/copy-post";
import { PropertyPhotoUpload } from "@/app/properties/[id]/photos";
import { requireAppUser } from "@/lib/auth";
import { todayInIsrael } from "@/lib/leases/reminders";
import { monthlyRent, vacancies } from "@/lib/dashboard/tiles";
import { listingText, stageOf, type Stage } from "@/lib/listings/listing";
import { vacantListings, type ListingRow } from "@/lib/listings/server";
import { reelSource } from "@/lib/reel/reel";
import { formatAddress } from "@/lib/properties/address";
import { createClient } from "@/lib/supabase/server";
import { formatShekels } from "@/lib/tickets/format";
import { formatIsraelDate } from "@/lib/tenant/format";
import { ReelBox } from "./reel";
import { ListingForm, PostedButton, RenewLink, RentForm, ScheduleButton } from "./controls";

export const metadata = { title: "פרסום דירות · פליטר" };

const SIGNED_URL_SECONDS = 10 * 60;
const STAGES: { stage: Stage; label: string; attention: boolean }[] = [
  { stage: "waiting", label: "מחכה לפרסום", attention: false },
  { stage: "schedule", label: "צריך לקבוע מועד", attention: true },
  { stage: "price", label: "חסר שכר מבוקש", attention: true },
  { stage: "photos", label: "צריך לצלם", attention: true },
  { stage: "posted", label: "פורסמה", attention: false },
];

/** What Tal pastes to Muse once. Muse then opens the link by itself every day. */
const museRequest = (link: string) =>
  `כל יום ב-9:30 תפתח את הקישור הזה: ${link}
בכל פעם תפתח אותו מחדש, כי התוכן משתנה.
לכל דירה שמופיעה שם: תכין פוסט עם הטקסט והתמונות, בלי לשנות פרטים, ותפרסם בקבוצות הפייסבוק שאני מפרסם בהן, בשעה שכתובה ליד הדירה.
פוסט של העסק תפרסם בעמוד העסקי.
לפני כל פרסום תבקש ממני אישור. אחרי שפורסם, תלחץ בקישור על "סימון שפורסם".
אם אין שם מה לפרסם, אל תעשה כלום.`;

// Empty apartments on their way to a post. The app publishes nothing: Tal's Muse reads the link and asks him first.
export default async function PublishingPage() {
  const user = await requireAppUser();
  const supabase = await createClient();
  const [rows, { data: linkRow }, head] = await Promise.all([
    vacantListings(supabase),
    supabase.from("posting_link").select("token").maybeSingle(),
    headers(),
  ]);
  const host = head.get("x-forwarded-host") ?? head.get("host") ?? "";
  const proto = head.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const link = linkRow ? `${proto}://${host}/muse/${linkRow.token as string}` : null;

  const paths = rows.flatMap((r) => [...r.property_photos.map((p) => p.path), ...(r.reels ? [r.reels.path, r.reels.cover_path] : [])]);
  const { data: signed } = paths.length
    ? await supabase.storage.from("private").createSignedUrls(paths, SIGNED_URL_SECONDS)
    : { data: [] };
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const today = todayInIsrael();
  const { data: past } = rows.length
    ? await supabase.from("leases").select("property_id, rent, end_date").in("property_id", rows.map((r) => r.id))
    : { data: [] };
  /** The asked rent, or the last lease's. */
  const rents = new Map(vacancies(rows, past ?? [], today).rows.map((v) => [v.property.id, v.rent]));
  const order = (r: ListingRow) => `${r.listings?.publish_on ?? "9"} ${r.listings?.publish_at ?? ""} ${r.vacant_since ?? "9"}`;
  const groups = STAGES.map((s) => ({
    ...s,
    rows: rows
      .filter((r) => stageOf({ photos: r.property_photos.length, asking_price: r.asking_price }, r.listings) === s.stage)
      .sort((a, b) => order(a).localeCompare(order(b))),
  })).filter((g) => g.rows.length > 0);

  return (
    <AppShell current="/publishing" user={user}>
      <header className="page-header">
        <h1>פרסום דירות</h1>
      </header>
      <div className="stack listing-page">
        {groups.length === 0 ? <p className="muted">אין דירות פנויות.</p> : null}
        {groups.map((g) => (
          <section key={g.stage} className="stack" aria-labelledby={`stage-${g.stage}`}>
            <h2 id={`stage-${g.stage}`} className="promo-week">
              {g.label} ({g.rows.length})
            </h2>
            <div className="grid-2">
              {g.rows.map((r) => {
                const address = formatAddress(r);
                const auto = listingText(r);
                const l = r.listings;
                const text = l?.body ?? auto;
                return (
                  <article key={r.id} className="card stack" aria-label={address}>
                    <Glass />
                    <div className="promo-head">
                      <h3 className="card-title">
                        <Link href={`/properties/${r.id}`}>{address}</Link>
                      </h3>
                      <span className={`status${g.attention ? " status-attention" : g.stage === "posted" ? " status-closed" : ""}`}>
                        {g.stage === "waiting" && l
                          ? `${l.publish_on <= today ? "היום" : formatIsraelDate(l.publish_on)}, ${l.publish_at.slice(0, 5)}`
                          : g.stage === "posted" && l?.posted_at
                            ? `פורסמה ב-${formatIsraelDate(l.posted_at)}`
                            : g.label}
                      </span>
                    </div>
                    {r.property_photos.length > 0 ? (
                      <ul className="photo-grid" aria-label="תמונות לפרסום">
                        {r.property_photos.map((p, i) => (
                          <li key={p.path}>
                            {/* eslint-disable-next-line @next/next/no-img-element -- a signed URL that lasts 10 minutes */}
                            <img src={urls.get(p.path) ?? ""} alt={`תמונה ${i + 1}`} loading="lazy" />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {g.stage !== "photos" && g.stage !== "price" ? (
                      <ReelBox
                        id={r.id}
                        name={address}
                        photos={r.property_photos.length}
                        reel={
                          r.reels && {
                            path: r.reels.path,
                            url: urls.get(r.reels.path),
                            cover: urls.get(r.reels.cover_path),
                            current: r.reels.made_from === reelSource(r, r.property_photos.map((p) => p.path)),
                          }
                        }
                      />
                    ) : null}
                    {g.stage === "photos" ? <PropertyPhotoUpload propertyId={r.id} kind="listing" /> : null}
                    {g.stage === "price" && r.asking_price === null ? <RentForm id={r.id} last={rents.get(r.id) ?? null} /> : null}
                    {g.stage === "price" && r.asking_price !== null ? (
                      <div className="btn-row">
                        <Link className="btn btn-primary" href={`/properties/${r.id}/edit`}>
                          <Glass kind="action" />
                          השלמת שכר מבוקש
                        </Link>
                      </div>
                    ) : null}
                    {g.stage === "schedule" ? (
                      <>
                        <p className="promo-text">{text}</p>
                        <ScheduleButton id={r.id} />
                      </>
                    ) : null}
                    {l?.body && g.stage === "waiting" && !l.body.includes(formatShekels(monthlyRent(r.asking_price)!)) ? (
                      <p className="notice notice-warning">השכר בנוסח לא תואם לכרטיס הדירה. בדקו לפני הפרסום.</p>
                    ) : null}
                    {g.stage === "waiting" && l ? (
                      <ListingForm id={r.id} auto={auto} body={text} date={l.publish_on} time={l.publish_at.slice(0, 5)} />
                    ) : null}
                    {g.stage === "waiting" || g.stage === "posted" ? <PostedButton id={r.id} posted={g.stage === "posted"} /> : null}
                  </article>
                );
              })}
            </div>
          </section>
        ))}

        <section className="card stack" aria-labelledby="muse-title">
          <Glass />
          <h2 id="muse-title" className="card-title">
            החיבור ל-Muse
          </h2>
          <p style={{ margin: 0 }}>
            דירה פנויה עם תמונות ושכר מבוקש מקבלת לבד נוסח ומועד. Muse פותח את הקישור הקבוע, רואה מה לפרסם היום ומבקש מטל
            אישור.
          </p>
          {link ? (
            <>
              <details>
                <summary>ההודעה שטל שולח ל-Muse פעם אחת</summary>
                <p className="promo-text listing-request">{museRequest(link)}</p>
              </details>
              <CopyPost text={museRequest(link)} title="ל-Muse" label="העתקת ההודעה" />
              <div className="btn-row">
                <a className="btn btn-secondary" href={link} target="_blank" rel="noopener noreferrer">
                  <Glass kind="soft" />
                  מה Muse רואה היום
                </a>
                <RenewLink />
              </div>
            </>
          ) : (
            <p className="notice notice-error">הקישור ל-Muse לא נמצא.</p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
