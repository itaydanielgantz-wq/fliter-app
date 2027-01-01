import { AppShell } from "@/components/AppShell";
import { requireAppUser } from "@/lib/auth";
import { targetFor, TARGET_LINES, type TargetFormValues, type TargetRow } from "@/lib/dashboard/target";
import { yearTargetFor, type YearTargetRow } from "@/lib/dashboard/year-target";
import { todayInIsrael } from "@/lib/leases/reminders";
import { createClient } from "@/lib/supabase/server";
import { toMoney } from "@/lib/tickets/format";
import { TargetForm } from "./target-form";
import { YearTargetForm } from "./year-target-form";

export const metadata = { title: "יעדים · פליטר" };

export default async function TargetPage() {
  const user = await requireAppUser();
  const supabase = await createClient();
  const [{ data }, { data: yearRows }] = await Promise.all([
    supabase.from("monthly_targets").select("month, rent, management, commission"),
    supabase.from("yearly_targets").select("year, rent"),
  ]);
  const year = Number(todayInIsrael().slice(0, 4));
  const yearTarget = yearTargetFor((yearRows ?? []) as YearTargetRow[], year);
  const target = targetFor((data ?? []) as TargetRow[], todayInIsrael());
  const initial = Object.fromEntries(
    TARGET_LINES.map(({ key }) => [key, target ? String(toMoney(target.row[key]) ?? "") : ""]),
  ) as TargetFormValues;
  return (
    <AppShell current="/" user={user}>
      <header className="page-header">
        <div>
          <h1>יעדים</h1>
          <p className="muted">יעד נשאר בתוקף עד שמעדכנים אותו.</p>
        </div>
      </header>
      <div className="stack">
        <YearTargetForm year={year} initial={yearTarget ? String(toMoney(yearTarget.rent) ?? "") : ""} />
        <TargetForm initial={initial} />
      </div>
    </AppShell>
  );
}
