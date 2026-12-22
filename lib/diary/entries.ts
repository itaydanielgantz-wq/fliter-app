// The diary in "לטפל היום": tasks, meetings and conferences Tal and Li write for themselves. Pure, so it is unit-tested.
import { z } from "zod";

export const ENTRY_KINDS = ["task", "meeting", "conference"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
export const ENTRY_KIND_LABELS: Record<EntryKind, string> = { task: "משימה", meeting: "פגישה", conference: "כנס" };

export const ASSIGNEES = ["li", "tal"] as const;
export type Assignee = (typeof ASSIGNEES)[number];
export const ASSIGNEE_LABELS: Record<Assignee, string> = { li: "לי", tal: "טל" };

export const MAX_ENTRY = 300;

export type EntryInput = { text: string; kind: string; date: string; time: string; assignee: string };
export type NewEntry = {
  text: string;
  kind: EntryKind;
  due_date: string | null;
  due_time: string | null;
  assignee: Assignee | null;
};

const EntrySchema = z
  .object({
    text: z.string().trim().min(1, "כתבו מה לרשום.").max(MAX_ENTRY, "הטקסט ארוך מדי."),
    kind: z.enum(ENTRY_KINDS, { message: "בחרו משימה, פגישה או כנס." }),
    date: z.string().refine((d) => d === "" || z.iso.date().safeParse(d).success, "התאריך לא תקין."),
    time: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "השעה לא תקינה."),
    assignee: z.enum(["", ...ASSIGNEES], { message: "בחרו למי זה שייך." }),
  })
  .refine((e) => e.kind === "task" || e.date !== "", "לפגישה ולכנס צריך תאריך.")
  .refine((e) => e.time === "" || e.date !== "", "כדי לרשום שעה צריך גם תאריך.");

/** What the form sends → a row to save, or what is wrong. A new entry can't be for a day that has passed. */
export function readEntry(input: unknown, today: string): { ok: true; entry: NewEntry } | { ok: false; message: string } {
  const read = EntrySchema.safeParse(input);
  if (!read.success) return { ok: false, message: read.error.issues[0].message };
  const { text, kind, date, time, assignee } = read.data;
  if (date && date < today) return { ok: false, message: "התאריך כבר עבר." };
  return { ok: true, entry: { text, kind, due_date: date || null, due_time: time || null, assignee: assignee || null } };
}

export type DiaryEntry = { kind: EntryKind; due_date: string | null; due_time: string | null };

/**
 * The open entries by when they matter:
 * - overdue: tasks whose day has passed. A meeting or a conference that has passed is over, so it is left out.
 * - today: with an hour first, by the hour.
 * - later: by date, then the tasks without one.
 */
export function groupEntries<E extends DiaryEntry>(entries: E[], today: string): { overdue: E[]; today: E[]; later: E[] } {
  const key = (e: E) => `${e.due_date ?? "9999-12-31"} ${e.due_time ?? "99:99"}`;
  const sorted = [...entries].sort((a, b) => key(a).localeCompare(key(b)));
  return {
    overdue: sorted.filter((e) => e.kind === "task" && e.due_date !== null && e.due_date < today),
    today: sorted.filter((e) => e.due_date === today),
    later: sorted.filter((e) => e.due_date === null || e.due_date > today),
  };
}
