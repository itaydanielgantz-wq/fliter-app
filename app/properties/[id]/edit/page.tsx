import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { apartmentForEdit, ownerOptions } from "@/lib/properties/form-server";
import { createClient } from "@/lib/supabase/server";
import { ApartmentForm } from "../../apartment-form";

export const metadata = { title: "עריכת דירה · פליטר" };

export default async function EditApartmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireAppUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [apartment, owners] = await Promise.all([apartmentForEdit(supabase, id), ownerOptions(supabase)]);
  if (!apartment) notFound();
  const { values, rented } = apartment;
  return (
    <AppShell current="/properties" user={user}>
      <header className="page-header">
        <div>
          <h1>עריכת דירה</h1>
          <p className="muted" style={{ margin: 0 }}>
            {values.address}, {values.city}
            {values.unit ? `, דירה ${values.unit}` : ""}
          </p>
        </div>
      </header>
      <ApartmentForm propertyId={id} initial={values} owners={owners} rented={rented} backHref={`/properties/${id}`} />
    </AppShell>
  );
}
