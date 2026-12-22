import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";

export const metadata = { title: "קידום העסק · פליטר" };

// Promoting the Fliter company itself, not an apartment. The posts come here once they exist.
export default async function PromotionPage() {
  const user = await requireAppUser();
  return (
    <AppShell current="/" user={user}>
      <header className="page-header">
        <h1>קידום העסק</h1>
      </header>
      <section className="card">
        <p style={{ margin: 0 }}>כאן יהיו הפוסטים של חברת פליטר לפייסבוק וללינקדין. עוד אין פוסטים.</p>
      </section>
    </AppShell>
  );
}
