/** The hour (0-23) in Israel, whatever the server's time zone. */
function israelHour(now: Date): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hourCycle: "h23" }).format(now);
  return Number(h);
}

/** The top bar's greeting by the time of day in Israel: morning 05-12, afternoon 12-17, evening otherwise. */
export function greetingFor(now: Date = new Date()): "בוקר טוב" | "צהריים טובים" | "ערב טוב" {
  const h = israelHour(now);
  if (h >= 5 && h < 12) return "בוקר טוב";
  if (h >= 12 && h < 17) return "צהריים טובים";
  return "ערב טוב";
}
