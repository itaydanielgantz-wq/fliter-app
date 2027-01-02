import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { googleSignInOn } from "@/lib/google-sign-in";
import { PasswordForm } from "./password-form";

export const metadata = { title: "החלפת סיסמה · פליטר" };

export default async function AccountPage() {
  const user = await requireAppUser();
  if (await googleSignInOn()) redirect("/"); // no passwords then
  return (
    <AppShell current={null} user={user}>
      <header className="page-header">
        <h1>החלפת סיסמה</h1>
      </header>
      <PasswordForm />
    </AppShell>
  );
}
