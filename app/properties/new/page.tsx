import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { APARTMENT_FORM_FIELDS, DEFAULT_APPROVAL_LIMIT, type ApartmentFormValues } from "@/lib/properties/form";
import { ownerOptions } from "@/lib/properties/form-server";
import { createClient } from "@/lib/supabase/server";
import { ApartmentForm } from "../apartment-form";

export const metadata = { title: "דירה חדשה · פליטר" };

// An apartment added by hand starts vacant. Its tenant and lease come in with a contract ("העלאת חוזה" on the card).
export default async function NewApartmentPage() {
  const user = await requireAppUser();
  const owners = await ownerOptions(await createClient());
  const empty = Object.fromEntries(APARTMENT_FORM_FIELDS.map((k) => [k, ""])) as ApartmentFormValues;
  return (
    <AppShell current="/properties" user={user}>
      <header className="page-header">
        <h1>דירה חדשה</h1>
      </header>
      <ApartmentForm
        propertyId={null}
        initial={{ ...empty, approvalLimit: String(DEFAULT_APPROVAL_LIMIT) }}
        owners={owners}
        rented={false}
        backHref="/properties"
      />
    </AppShell>
  );
}
