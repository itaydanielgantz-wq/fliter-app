import { reminderLabel, type Reminder } from "@/lib/leases/reminders";

/** Lease reminders as colored labels with text: orange when coming up, red when the option date passed ("עבר"). */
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
