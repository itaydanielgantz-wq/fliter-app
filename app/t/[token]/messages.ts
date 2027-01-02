// Hebrew messages for the tenant link (simple words: the reader may be anyone).
import type { UploadCheck } from "@/lib/tenant/limits";

export const LINK_INVALID = "הקישור לא תקין";
export const LINK_ENDED = "הקישור כבר לא פעיל, דברו עם טל ולי";
export const ENTRY_MESSAGES = {
  mismatch: "המספר לא מתאים לקישור הזה. בדקו אותו, או דברו עם טל ולי",
  wrongCode: "הקוד לא נכון. נסו שוב, או דברו עם טל ולי כדי לאפס אותו",
  exists: "כבר נבחר קוד למספר הזה. הקלידו אותו, או דברו עם טל ולי כדי לאפס אותו",
  shape: "הקוד צריך להיות 6 ספרות",
  weak: "הקוד הזה קל מדי לניחוש. בחרו קוד אחר, בלי רצף ובלי חלק ממספר הטלפון",
  differs: "שני הקודים לא זהים. הקלידו את אותו קוד פעמיים",
  rate: "יותר מדי ניסיונות. נסו שוב בעוד שעה או התקשרו לטל ולי",
  ended: LINK_ENDED,
  error: "משהו השתבש. נסו שוב או התקשרו לטל ולי",
} as const;
export const SENT = "התקלה נשלחה לטל ולי";

export const FILE_MESSAGES: Record<Exclude<UploadCheck, "ok">, string> = {
  count: "אפשר לצרף עד 5 תמונות",
  type: "אפשר לצרף רק תמונות",
  size: "תמונה גדולה מדי. כל תמונה עד 10 מגה",
};

/** The photos are still too big to send together after shrinking (the request limit). */
export const PHOTOS_TOO_BIG_TOGETHER = "התמונות כבדות מדי לשליחה יחד. שלחו פחות תמונות או צלמו שוב";

export const SUBMIT_MESSAGES = {
  token: LINK_INVALID,
  phone: "צריך להיכנס שוב עם הטלפון והקוד. רעננו את הדף",
  ended: LINK_ENDED,
  rate: "שלחתם הרבה תקלות בשעה האחרונה, נסו שוב מאוחר יותר או התקשרו לטל ולי",
  form: "בחרו סוג תקלה וכתבו מה קרה",
  error: "משהו השתבש. נסו שוב או התקשרו לטל ולי",
} as const;
