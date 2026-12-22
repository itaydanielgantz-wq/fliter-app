import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { AddVendorForm } from "../add-vendor-form";

export const metadata = { title: "ספק חדש · פליטר" };

export default async function NewVendorPage() {
  const user = await requireAppUser();
  return (
    <AppShell current="/vendors" user={user}>
      <header className="page-header">
        <h1>ספק חדש</h1>
      </header>
      <AddVendorForm />
    </AppShell>
  );
}
