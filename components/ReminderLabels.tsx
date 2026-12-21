import { reminderLabel, type Reminder } from "@/lib/leases/reminders";

/** Lease reminders as status pills; the light turns red when the option notice date passed ("עבר"). */
export function ReminderLabels({ reminders }: { reminders: Reminder[] }) {
  return (
    <span className="status-row">
      {reminders.map((r) => (
        <span key={r.kind} className={`status ${r.overdue ? "status-reminder-overdue" : "status-reminder"}`}>
          {reminderLabel(r)}
        </span>
      ))}
    </span>
  );
}
