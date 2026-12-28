import Link from "next/link";
import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { loadApartmentOptions } from "@/lib/properties/apartment-options-server";
import { createClient } from "@/lib/supabase/server";
import { NewTicketForm } from "./new-ticket-form";

export const metadata = { title: "תקלה חדשה · פליטר" };

// Opening a fault for a tenant who called (Tal on his phone, or Li). Only occupied apartments.
export default async function NewTicketPage() {
  const user = await requireAppUser();
  const apartments = await loadApartmentOptions(await createClient(), { status: "occupied" });

  return (
    <AppShell current="/tickets" user={user}>
      <header className="page-header">
        <h1>תקלה חדשה</h1>
        <div className="btn-row">
          <Link className="btn btn-secondary" href="/tickets">
            <Glass kind="soft" />
            חזרה לתקלות
          </Link>
        </div>
      </header>
      <section className="card stack" aria-label="פרטי התקלה">
        <Glass />
        <p className="muted" style={{ margin: 0 }}>
          דייר התקשר? בחרו את הדירה, את סוג התקלה וכתבו מה קרה.
        </p>
        <NewTicketForm apartments={apartments} />
      </section>
    </AppShell>
  );
}
