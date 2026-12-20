import { AppShell } from "@/components/AppShell";
import { AskContract } from "@/components/AskContract";
import { requireAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "שאלה על חוזה · פליטר" };

// Contract Q&A with an apartment picker (occupied apartments only). Tal uses it from his phone.
export default async function AskPage() {
  const user = await requireAppUser();
  const supabase = await createClient();
  const { data } = await supabase
    .from("properties")
    .select("id, address, city, unit")
    .eq("status", "occupied")
    .order("address", { ascending: true });
  const apartments = ((data ?? []) as { id: string; address: string; city: string; unit: string | null }[]).map((p) => ({
    id: p.id,
    label: `${p.address}, ${p.city}${p.unit ? `, דירה ${p.unit}` : ""}`,
  }));

  return (
    <AppShell current="/ask" user={user}>
      <header className="page-header">
        <h1>שאלה על חוזה</h1>
      </header>
      <section className="card stack">
        {apartments.length ? (
          <AskContract apartments={apartments} />
        ) : (
          <p className="muted">אין דירות מושכרות.</p>
        )}
      </section>
    </AppShell>
  );
}
