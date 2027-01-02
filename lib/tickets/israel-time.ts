// Converting between a `datetime-local` value ("YYYY-MM-DDTHH:mm", wall-clock time in Israel) and an ISO
// instant. Fault arrival times are entered and shown in Israel time, whatever the server's time zone.

const TZ = "Asia/Jerusalem";
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function parts(ms: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return out;
}

/** Israel's offset from UTC (ms) at the instant `ms`. */
function offsetAt(ms: number): number {
  const p = parts(ms);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** "2030-01-15T10:30" in Israel → "2030-01-15T08:30:00.000Z". Null when the value is not that shape. */
export function israelLocalToIso(local: string): string | null {
  const m = LOCAL_RE.exec(local);
  if (!m || Number(m[4]) > 23 || Number(m[5]) > 59) return null;
  const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  if (Number.isNaN(wall)) return null;
  let utc = wall - offsetAt(wall);
  utc = wall - offsetAt(utc); // second pass: right across a DST change
  return new Date(utc).toISOString();
}

/** An ISO instant → "YYYY-MM-DDTHH:mm" in Israel, for a datetime-local input's value. */
export function isoToIsraelLocal(iso: string): string {
  const p = parts(Date.parse(iso));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** "יום שלישי, 15/01/2030, בשעה 10:30" (Israel time), for the tenant arrival message and the page. */
export function formatArrival(iso: string): string {
  const d = new Date(iso);
  const weekday = new Intl.DateTimeFormat("he-IL", { timeZone: TZ, weekday: "long" }).format(d);
  const local = isoToIsraelLocal(iso);
  const [date, time] = local.split("T");
  const [y, mo, da] = date.split("-");
  return `${weekday}, ${da}/${mo}/${y}, בשעה ${time}`;
}
