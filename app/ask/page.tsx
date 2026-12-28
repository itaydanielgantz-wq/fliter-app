import { Glass } from "@/components/Glass";
import { AppShell } from "@/components/AppShell";
import { AskContract } from "@/components/AskContract";
import { requireAppUser } from "@/lib/auth";
import { loadApartmentOptions } from "@/lib/properties/apartment-options-server";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "שאלה על חוזה · פליטר" };

// Contract Q&A with an apartment picker (occupied apartments only). Tal uses it from his phone.
export default async function AskPage() {
  const user = await requireAppUser();
  const apartments = await loadApartmentOptions(await createClient(), { status: "occupied" });

  return (
    <AppShell current="/ask" user={user}>
      <header className="page-header">
        <h1>שאלה על חוזה</h1>
      </header>
      <section className="card stack">
        <Glass />
        {apartments.length ? (
          <AskContract apartments={apartments} />
        ) : (
          <p className="muted">אין דירות מושכרות.</p>
        )}
      </section>
    </AppShell>
  );
}
