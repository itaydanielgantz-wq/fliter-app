import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { Glass } from "@/components/Glass";
import { requireAppUser } from "@/lib/auth";
import { formatAddress, type AddressParts } from "@/lib/properties/address";
import { createClient } from "@/lib/supabase/server";
import { ArchiveForm, type ArchiveChoice } from "./archive-form";

export const metadata = { title: "סיום ניהול · פליטר" };

type Row = AddressParts & {
  id: string;
  leases: { status: string; lease_tenants: { name: string }[]; guarantees: { returned: boolean }[] }[];
  tickets: { id: string }[];
};

// An owner leaves Fliter: which of the owner's apartments go to the archive, and what is still open in each.
export default async function EndManagementPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: property } = await supabase.from("properties").select("id, owner_id, archived_at, owners(name)").eq("id", id).maybeSingle();
  if (!property) notFound();
  if (property.archived_at) redirect(`/properties/${id}`);

  const query = supabase
    .from("properties")
    .select("id, address, city, unit, floor, leases(status, lease_tenants(name), guarantees(returned)), tickets(id)")
    .is("archived_at", null)
    .eq("leases.status", "active")
    .neq("tickets.status", "closed")
    .order("address");
  const { data, error } = await (property.owner_id ? query.eq("owner_id", property.owner_id) : query.eq("id", id));
  const owner = (Array.isArray(property.owners) ? property.owners[0] : property.owners) as { name: string } | null;
  const choices: ArchiveChoice[] = ((data ?? []) as unknown as Row[]).map((p) => ({
    id: p.id,
    address: formatAddress(p),
    tenants: p.leases.flatMap((l) => l.lease_tenants.map((t) => t.name)),
    openFaults: p.tickets.length,
    guarantees: p.leases.flatMap((l) => l.guarantees).filter((g) => !g.returned).length,
  }));

  return (
    <AppShell current="/properties" user={user}>
      <header className="page-header">
        <h1>סיום ניהול{owner ? `: ${owner.name}` : ""}</h1>
        <div className="btn-row">
          <Link className="btn btn-secondary" href={`/properties/${id}`}>
            <Glass kind="soft" />
            חזרה לכרטיס הדירה
          </Link>
        </div>
      </header>
      {error ? (
        <p className="notice notice-error" role="alert">
          לא הצלחנו לטעון את הדירות. נסו לרענן את הדף.
        </p>
      ) : (
        <section className="card stack" aria-labelledby="archive-title">
          <Glass />
          <h2 id="archive-title" className="card-title">
            אילו דירות יוצאות מהניהול?
          </h2>
          <p className="muted" style={{ margin: 0 }}>
            הדירות יעברו לארכיון: הן יירדו מהרשימות, מלוח הבקרה, מהתזכורות ומהפרסום, והקישור לדייר ייסגר. ההכנסה שלהן תפסיק להיספר
            מהחודש הזה. החוזים, התמונות והתקלות נשמרים, ואפשר להחזיר כל דירה בלחיצה.
          </p>
          <ArchiveForm choices={choices} />
        </section>
      )}
    </AppShell>
  );
}
