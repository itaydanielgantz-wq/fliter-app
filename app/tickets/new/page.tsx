import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NewTicketForm, type ApartmentOption } from "./new-ticket-form";

export const metadata = { title: "תקלה חדשה · פליטר" };

// Opening a fault for a tenant who called (Tal on his phone, or Li). Only occupied apartments.
export default async function NewTicketPage() {
  const user = await requireAppUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("properties")
    .select("id, address, city, unit")
    .eq("status", "occupied")
    .order("address");
  const apartments: ApartmentOption[] = ((data ?? []) as { id: string; address: string; city: string; unit: string | null }[]).map(
    (p) => ({ id: p.id, label: `${p.address}${p.unit ? `, דירה ${p.unit}` : ""}, ${p.city}` }),
  );

  return (
    <AppShell current="/tickets" user={user}>
      <header className="page-header">
        <h1>תקלה חדשה</h1>
        <div className="btn-row">
          <Link className="btn btn-secondary" href="/tickets">
            חזרה לתקלות
          </Link>
        </div>
      </header>
      <section className="card stack" aria-label="פרטי התקלה">
        <p className="muted" style={{ margin: 0 }}>
          דייר התקשר? בחרו את הדירה, את סוג התקלה וכתבו מה קרה.
        </p>
        <NewTicketForm apartments={apartments} />
      </section>
    </AppShell>
  );
}
