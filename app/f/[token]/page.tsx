import type { Metadata } from "next";
import { cache } from "react";
import { BrandMark } from "@/components/BrandMark";
import { createAdminClient } from "@/lib/supabase/admin";

// Every visit reads the fault fresh: when it closes, the link stops working.
export const dynamic = "force-dynamic";

const SIGNED_URL_SECONDS = 10 * 60;

/** The open fault's photos, as signed URLs. Only photos: whoever has the link learns nothing about the tenant. */
const loadPhotos = cache(async (token: string): Promise<string[]> => {
  if (!/^[0-9a-f]{48}$/.test(token)) return [];
  const admin = createAdminClient();
  const { data } = await admin
    .from("tickets")
    .select("ticket_photos(path), properties!inner(archived_at)")
    .is("properties.archived_at", null)
    .eq("photo_token", token)
    .neq("status", "closed")
    .maybeSingle();
  const paths = ((data?.ticket_photos ?? []) as { path: string }[]).map((p) => p.path);
  if (!paths.length) return [];
  const { data: signed } = await admin.storage.from("private").createSignedUrls(paths, SIGNED_URL_SECONDS);
  return (signed ?? []).flatMap((s) => (s.signedUrl ? [s.signedUrl] : []));
});

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const photos = await loadPhotos((await params).token);
  const title = "תמונות של התקלה · פליטר";
  return {
    title,
    description: null,
    robots: { index: false, follow: false },
    manifest: null,
    appleWebApp: null,
    // WhatsApp shows this as the link's preview.
    openGraph: { title, images: photos.slice(0, 1) },
  };
}

/** The page a vendor opens from the WhatsApp message: the fault's photos. No sign-in, only the token. */
export default async function FaultPhotosPage({ params }: Props) {
  const photos = await loadPhotos((await params).token);
  if (!photos.length) {
    return (
      <main className="auth-page">
        <section className="card auth-card stack">
          <BrandMark />
          <p className="notice notice-error" role="alert">
            התמונות כבר לא זמינות. אם צריך אותן, בקשו מטל או מלי.
          </p>
        </section>
      </main>
    );
  }
  return (
    <div className="phone-page">
      <header className="phone-header">
        <BrandMark />
      </header>
      <main className="phone-main">
        <section className="card stack" aria-labelledby="photos-title">
          <h1 id="photos-title">תמונות של התקלה</h1>
          <p className="muted" style={{ margin: 0 }}>
            לחיצה על תמונה פותחת אותה בגדול. אם תמונה לא נפתחת, רעננו את הדף.
          </p>
          <ul className="photo-grid">
            {photos.map((url, i) => (
              <li key={i}>
                <a href={url}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a signed URL that lasts 10 minutes */}
                  <img src={url} alt={`תמונה ${i + 1} של התקלה`} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
