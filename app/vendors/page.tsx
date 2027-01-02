import Link from "next/link";
import { Glass } from "@/components/Glass";
import { Icon } from "@/components/Icon";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PasteList } from "./paste-list";
import { VendorRow, type VendorRowData } from "./vendor-row";

export const metadata = { title: "ספקים · פליטר" };

// The vendor book: a table with a filter by trade, edit, a pasted list, and "שלח הודעה" per row.
export default async function VendorsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireAppUser();
  const { trade: tradeParam, added } = await searchParams;
  const trade = typeof tradeParam === "string" && tradeParam.trim() ? tradeParam.trim() : null;

  // RLS client (signed-in user). A vendor book is a few hundred rows at most, so one query feeds
  // both the trade list and the filtered table.
  const supabase = await createClient();
  const { data, error } = await supabase.from("vendors").select("id, name, phone, trades, commission_percent").order("name");
  const vendors: VendorRowData[] = (data ?? []).map((v) => ({
    id: v.id as string,
    name: v.name as string,
    phone: (v.phone as string | null) ?? null,
    trades: (v.trades as string[] | null) ?? [],
    commission: v.commission_percent === null ? null : Number(v.commission_percent),
  }));
  const trades = [...new Set(vendors.flatMap((v) => v.trades))].sort((a, b) => a.localeCompare(b, "he"));
  const shown = trade ? vendors.filter((v) => v.trades.includes(trade)) : vendors;

  return (
    <AppShell current="/vendors" user={user}>
      <header className="page-header">
        <h1>ספקים</h1>
        <div className="btn-row">
          {/* The top bar's "+ חדש" is hidden on a phone: here it opens the same menu (AppShell's #new-menu). */}
          <button type="button" className="btn btn-primary phone-only" popoverTarget="new-menu" aria-haspopup="menu">
            <Glass kind="action" />
            <Icon name="plus" />
            חדש
          </button>
          <Link className="btn btn-primary" href="/vendors/new">
            <Glass kind="action" />
            ספק חדש
          </Link>
        </div>
      </header>

      <div className="stack">
        {added === "1" && (
          <p className="notice" role="status">
            הספק נשמר.
          </p>
        )}
        <nav aria-label="סינון לפי תחום" className="chip-row">
          <span className="label">סינון לפי תחום:</span>
          <Link className="chip" href="/vendors" aria-current={trade === null ? "true" : undefined}>
            הכל
          </Link>
          {trades.map((t) => (
            <Link
              key={t}
              className="chip"
              href={`/vendors?trade=${encodeURIComponent(t)}`}
              aria-current={t === trade ? "true" : undefined}
            >
              {t}
            </Link>
          ))}
        </nav>

        {error ? (
          <p className="notice notice-error" role="alert">
            לא הצלחנו לטעון את רשימת הספקים. נסו לרענן את הדף.
          </p>
        ) : shown.length === 0 ? (
          <p className="muted">{trade ? `אין ספקים בתחום ${trade}.` : "עדיין אין ספקים. אפשר להוסיף ספק דרך ״ספק חדש״ או להדביק רשימה."}</p>
        ) : (
          <div className="table-wrap">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th scope="col">שם</th>
                  <th scope="col">תחומים</th>
                  <th scope="col">טלפון</th>
                  <th scope="col">עמלה</th>
                  <th scope="col">פעולות</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((v) => (
                  <VendorRow key={v.id} vendor={v} />
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PasteList />
      </div>
    </AppShell>
  );
}
