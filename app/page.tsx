import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";

// Minimal morning screen. Task 11 fills it with today's faults and reminders.
export default async function HomePage() {
  const user = await requireAppUser();
  return (
    <AppShell current="/" user={user}>
      <header className="page-header">
        <h1>בוקר טוב</h1>
      </header>
      <p>שלום {user.name}</p>
    </AppShell>
  );
}
