import type { Metadata } from "next";
import { BrandMark } from "@/components/BrandMark";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatIsraelDate } from "@/lib/tenant/format";
import { markPosted } from "./actions";
import { dueToday, isPostingToken } from "./data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "מה לפרסם היום · פליטר",
  robots: { index: false, follow: false },
  manifest: null,
  appleWebApp: null,
};

const SIGNED_URL_SECONDS = 10 * 60;

function Posted({ token, kind, id, name }: { token: string; kind: "apartment" | "post"; id: string; name: string }) {
  return (
    <form action={markPosted.bind(null, token, kind, id)}>
      <button type="submit" className="btn btn-primary" aria-label={`סימון שפורסם: ${name}`}>
        סימון שפורסם
      </button>
    </form>
  );
}

/** The one fixed page Tal's Muse opens every day: what to post today, as text and photos. No sign-in, only the token. */
export default async function MusePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();
  if (!(await isPostingToken(admin, token))) {
    return (
      <main className="auth-page">
        <section className="card auth-card stack">
          <BrandMark />
          <p className="notice notice-error" role="alert">
            הקישור לא תקין או שהוחלף. בקשו מטל את הקישור החדש.
          </p>
        </section>
      </main>
    );
  }
  const { today, apartments, posts } = await dueToday(admin);
  const paths = apartments.flatMap((a) => (a.video ? [...a.photos, a.video] : a.photos));
  const { data: signed } = paths.length
    ? await admin.storage.from("private").createSignedUrls(paths, SIGNED_URL_SECONDS)
    : { data: [] };
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  return (
    <div className="phone-page">
      <header className="phone-header">
        <BrandMark />
      </header>
      <main className="phone-main">
        <div className="stack">
          <header className="card stack">
            <h1>מה לפרסם היום, {formatIsraelDate(today)}</h1>
            <p style={{ margin: 0 }}>
              {apartments.length + posts.length === 0
                ? "אין מה לפרסם היום."
                : "לפני כל פרסום מבקשים אישור מטל. מפרסמים את הטקסט כמו שהוא, עם כל התמונות. אחרי שפורסם לוחצים על סימון שפורסם. הקישורים לתמונות ולסרטון תקפים ל-10 דקות, ורענון הדף מחדש אותם."}
            </p>
          </header>

          {apartments.map((a) => (
            <article key={a.id} className="card stack" aria-label={`דירה: ${a.area}`}>
              <h2 className="card-title">דירה להשכרה: {a.area}</h2>
              <p style={{ margin: 0 }}>
                לפרסם בקבוצות הפייסבוק בשעה <span className="ltr">{a.at}</span>
              </p>
              <p className="promo-text">{a.text}</p>
              <ul className="photo-grid" aria-label="תמונות">
                {a.photos.map((path, i) => (
                  <li key={path}>
                    <a href={urls.get(path) ?? undefined}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- a signed URL that lasts 10 minutes */}
                      <img src={urls.get(path) ?? undefined} alt={`תמונה ${i + 1}: ${a.area}`} />
                    </a>
                  </li>
                ))}
              </ul>
              {a.video ? (
                <p style={{ margin: 0 }}>
                  <a href={urls.get(a.video) ?? undefined}>סרטון של הדירה (MP4)</a>. אם אפשר לצרף סרטון לפוסט, מצרפים גם אותו.
                </p>
              ) : null}
              <Posted token={token} kind="apartment" id={a.id} name={a.area} />
            </article>
          ))}

          {posts.map((p) => (
            <article key={p.key} className="card stack" aria-label={`פוסט של העסק: ${p.post.title}`}>
              <h2 className="card-title">פוסט של העסק: {p.post.title}</h2>
              <p style={{ margin: 0 }}>לפרסם בעמוד העסקי בפייסבוק. תמונה: {p.post.image}</p>
              <p className="promo-text">{p.post.text}</p>
              <Posted token={token} kind="post" id={p.key} name={p.post.title} />
            </article>
          ))}
        </div>
      </main>
    </div>
  );
}
