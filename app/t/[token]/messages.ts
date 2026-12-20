// Hebrew messages for the tenant link (simple words: the reader may be anyone).
import type { UploadCheck } from "@/lib/tenant/limits";

export const LINK_INVALID = "הקישור לא תקין";
export const LINK_ENDED = "הקישור כבר לא פעיל, דברו עם טל ולי";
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
  ended: LINK_ENDED,
  rate: "שלחתם הרבה תקלות בשעה האחרונה, נסו שוב מאוחר יותר או התקשרו לטל ולי",
  form: "בחרו סוג תקלה וכתבו מה קרה",
  error: "משהו השתבש. נסו שוב או התקשרו לטל ולי",
} as const;
