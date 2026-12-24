import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatIsraelDate } from "@/lib/tenant/format";
import { isTicketStatus, tenantStatus } from "@/lib/tickets/status";
import { TENANT_TABS } from "@/lib/nav/menu";
import { SectionTabs } from "@/components/SectionTabs";
import { isVerified } from "./access";
import { findLeaseByToken } from "./lease";
import { LINK_ENDED, LINK_INVALID } from "./messages";
import { PhoneForm } from "./phone-form";
import { TenantTicketForm } from "./ticket-form";
import { BrandMark } from "@/components/BrandMark";

// Every visit reads the lease fresh (a regenerated or ended link stops working at once).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "פליטר",
  robots: { index: false, follow: false },
  // Saved to a home screen, the link must open this page, not the staff app.
  manifest: null,
  appleWebApp: null,
};

function Message({ text }: { text: string }) {
  return (
    <main className="auth-page">
      <section className="card auth-card stack">
        <BrandMark />
        <p className="notice notice-error" role="alert">
          {text}
        </p>
      </section>
    </main>
  );
}

/**
 * The public tenant link. First screen: the tenant's phone number (./access.ts). After it matches: the apartment's address, "פתיחת תקלה" and "התקלות שלי".
 * The only public surface. It reads with the service role (the tenant has no session), always scoped
 * by the token's lease, and selects nothing the tenant doesn't need.
 */
export default async function TenantPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();
  const lease = await findLeaseByToken(admin, token);
  if (!lease) return <Message text={LINK_INVALID} />;
  if (lease.status !== "active") return <Message text={LINK_ENDED} />;

  if (!(await isVerified(admin, lease, token))) {
    return (
      <main className="auth-page">
        <section className="card auth-card stack">
          <BrandMark />
          <h1>כניסה לדיירים</h1>
          <PhoneForm token={token} />
        </section>
      </main>
    );
  }

  // Only this lease's faults: an earlier tenant's faults on the same apartment stay out.
  const { data } = await admin
    .from("tickets")
    .select("category, description, status, created_at")
    .eq("lease_id", lease.id)
    .order("created_at", { ascending: false })
    .limit(50);
  const tickets = data ?? [];

  return (
    <div className="phone-page">
      <header className="phone-header">
        <BrandMark />
      </header>
      <main className="phone-main">
        <div className="stack">
          <header className="card reveal" style={{ "--i": 0 } as CSSProperties}>
            <h1>{lease.address}</h1>
            <p className="muted">
              {lease.unit ? `דירה ${lease.unit}, ` : ""}
              {lease.city}
            </p>
          </header>

          <section id="open-fault" className="card stack reveal" style={{ "--i": 1 } as CSSProperties} aria-labelledby="open-fault-title">
            <h2 id="open-fault-title" className="card-title">
              פתיחת תקלה
            </h2>
            <TenantTicketForm token={token} />
          </section>

          <section id="my-faults" className="card stack reveal" style={{ "--i": 2 } as CSSProperties} aria-labelledby="my-faults-title">
            <h2 id="my-faults-title" className="card-title">
              התקלות שלי
            </h2>
            {tickets.length === 0 ? (
              <p className="muted">עוד לא פתחתם תקלות.</p>
            ) : (
              <ul className="tenant-tickets">
                {tickets.map((t, i) => (
                  <li key={i}>
                    <div className="tenant-ticket-head">
                      <strong>{t.category as string}</strong>
                      {isTicketStatus(t.status) && (
                        <span className={`status ${tenantStatus(t.status).className}`}>{tenantStatus(t.status).label}</span>
                      )}
                    </div>
                    {t.description ? <p>{t.description as string}</p> : null}
                    <p className="muted">
                      נפתחה ב-<span className="ltr">{formatIsraelDate(t.created_at as string)}</span>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
      <SectionTabs tabs={TENANT_TABS} label="ניווט בדף" />
    </div>
  );
}
