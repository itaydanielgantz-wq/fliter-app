import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { targetFor, TARGET_LINES, type TargetFormValues, type TargetRow } from "@/lib/dashboard/target";
import { todayInIsrael } from "@/lib/leases/reminders";
import { createClient } from "@/lib/supabase/server";
import { toMoney } from "@/lib/tickets/format";
import { TargetForm } from "./target-form";

export const metadata = { title: "יעד חודשי · פליטר" };

export default async function TargetPage() {
  const user = await requireAppUser();
  const supabase = await createClient();
  const { data } = await supabase.from("monthly_targets").select("month, rent, management, commission");
  const target = targetFor((data ?? []) as TargetRow[], todayInIsrael());
  const initial = Object.fromEntries(
    TARGET_LINES.map(({ key }) => [key, target ? String(toMoney(target.row[key]) ?? "") : ""]),
  ) as TargetFormValues;
  return (
    <AppShell current="/" user={user}>
      <header className="page-header">
        <div>
          <h1>יעד חודשי</h1>
          <p className="muted">היעד נשאר גם לחודשים הבאים, עד שמעדכנים אותו. שורה ריקה: בלי יעד.</p>
        </div>
      </header>
      <TargetForm initial={initial} />
    </AppShell>
  );
}
