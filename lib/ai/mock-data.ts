import { addDays } from "@/lib/leases/reminders";
import type { ContractFields, Triage, VoiceCommand } from "./schemas";

// Fixed answers of the AI_MOCK=1 client (see lib/ai/client.ts). e2e tests import these too.

/** A file whose bytes contain this makes the mock extraction fail. */
export const MOCK_FAIL_MARKER = "FLITER-MOCK-FAIL";
/** A file whose bytes contain this fails the first time it is read and reads fine after (e2e "נסו לקרוא שוב"). */
export const MOCK_FAIL_ONCE_MARKER = "FLITER-MOCK-FLAKY";
/** A file whose bytes contain this is answered as "not a lease". */
export const MOCK_NOT_LEASE_MARKER = "FLITER-MOCK-NOT-LEASE";

/** What the mock "reads" from e2e/fixtures/contract.pdf. The option fields are not found (null). */
export const MOCK_CONTRACT_FIELDS: ContractFields & { bedekStart: string; bedekEnd: string } = {
  isLease: true,
  address: "המייסדים 7",
  city: "חיפה",
  unit: "2",
  ownerName: "אורי בן דוד",
  ownerPhone: "050-7771111",
  tenants: [
    { name: "נועה כץ", phone: "052-8882222" },
    { name: "עמית כץ", phone: null },
  ],
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  rent: 5200,
  optionMonths: null,
  optionNoticeDate: null,
  guarantees: [
    { kind: "cheque", amount: 15600, notes: null },
    { kind: "promissory", amount: 30000, notes: "ערב: דוד כץ" },
  ],
  bedekStart: "2026-06-01",
  bedekEnd: "2027-05-31",
  bedekMonths: 12,
  bedekContractorName: "אלון בנייה",
  bedekContractorPhone: "04-8001234",
};

/** What the mock answers in the `bedek` object; lib/ai/contract-extract.ts turns it into the fields above. */
export const MOCK_BEDEK = { start: "2026-06-01", end: "", months: 12, contractorName: "אלון בנייה", contractorPhone: "04-8001234" };

/** AI_MOCK=1 Q&A over the saved details: how the answer starts. The line it cites follows. */
export const MOCK_SAVED_ANSWER = "לפי הנתונים במערכת:";

/** AI_MOCK=1 contract Q&A: a question containing this gets a refusal (askContract returns null). */
export const MOCK_QA_FAIL_MARKER = "בדיקת-כשל";
/** AI_MOCK=1 contract Q&A: the answer and the cited text for a rent / apartment question (page 1 of the first document). */
export const MOCK_QA_ANSWER = "שכר הדירה הוא 5,200 ₪ לחודש.";
export const MOCK_QA_QUOTE = "שכר הדירה החודשי יהיה 5,200 ₪, שישולם בכל 1 לחודש.";

/** AI_MOCK=1 fault triage: a description containing this gets a refusal (triageFault returns null). */
export const MOCK_TRIAGE_FAIL_MARKER = "בדיקת-כשל-מיון";

/**
 * AI_MOCK=1 fault triage, from keywords in the request text (category line + description + vendor list):
 * a leak is plumbing and urgent, sparks or no power is electric and urgent, the AC is normal, anything else low.
 * The vendor is the first listed vendor whose trade matches.
 */
export function mockTriage(text: string): Triage {
  const vendors = [...text.matchAll(/^- ([0-9a-f-]{36}): .*\((.*)\)$/gm)].map((m) => ({ id: m[1], trades: m[2] }));
  const pick = (trade: string) => vendors.find((v) => v.trades.includes(trade))?.id ?? null;
  const fault = text.split("\n\nספקים:")[0]; // read the keywords from the fault, not from the vendor list
  const bedek = fault.includes("הדירה בתקופת בדק.");
  if (/נזיל|הצפ|כיור|ברז/.test(fault)) {
    return { category: "מים ואינסטלציה", urgency: "urgent", bedek, vendorId: bedek ? null : pick("אינסטלציה"), vendorNote: "יש נזילת מים פעילה מתחת לכיור במטבח.", reason: "נזילה פעילה עלולה להתפשט ולגרום נזק" };
  }
  if (/חשמל|ניצוץ|שקע|קצר/.test(fault)) {
    return { category: "חשמל", urgency: "urgent", bedek, vendorId: bedek ? null : pick("חשמל"), vendorNote: "שקע בסלון לא עובד, צריך לבדוק את החיווט.", reason: "תקלת חשמל עלולה להיות מסוכנת" };
  }
  if (/מזגן/.test(fault)) {
    return { category: "מזגן", urgency: "normal", bedek: false, vendorId: pick("מזגנים"), vendorNote: "המזגן בחדר השינה מטפטף מים.", reason: "המזגן עובד אבל צריך טיפול בקרוב" };
  }
  return { category: "אחר", urgency: "low", bedek: false, vendorId: null, vendorNote: "יש תקלה קטנה בדירה שצריך לבדוק.", reason: "לא תוארה סכנה או נזק" };
}

/** AI_MOCK=1 voice commands: a sentence containing this gets a refusal (readCommand returns null). */
export const MOCK_COMMAND_FAIL_MARKER = "בדיקת-כשל-קול";

/** AI_MOCK=1 voice commands, from keywords. An apartment fits when its "street number" is in the sentence. */
export function mockCommand(text: string): VoiceCommand {
  const said = /^נאמר: (.*)$/m.exec(text)?.[1] ?? "";
  const today = /^היום: (\S+)/m.exec(text)?.[1] ?? "2026-01-01";
  const propertyIds = [...text.matchAll(/^- ([0-9a-f-]{36}): ([^,\n]+)/gm)].filter((m) => said.includes(m[2])).map((m) => m[1]);
  const amounts = [...said.matchAll(/\d[\d,]*/g)].map((m) => Number(m[0].replace(/,/g, ""))).filter((n) => n >= 1000);
  const none: VoiceCommand = {
    action: "unknown", propertyIds, price: null, category: null, description: null,
    address: null, city: null, unit: null, reminderText: null, dueDate: null,
  };
  if (/תזכיר|תזכורת/.test(said)) {
    const days = said.includes("מחרתיים") ? 2 : said.includes("מחר") ? 1 : said.includes("היום") ? 0 : null;
    const reminderText = said.replace(/תזכיר(ו|י)? לי|תזכורת|מחרתיים|מחר|היום/g, " ").replace(/\s+/g, " ").trim();
    return { ...none, action: "set_reminder", reminderText, dueDate: days === null ? null : addDays(today, days) };
  }
  if (/תוסיף|תוסיפי|דירה חדשה/.test(said)) {
    const place = /דירה (?:חדשה )?ב(.+? \d+)(?: ב([^\d]+?))?(?= במחיר|$)/.exec(said);
    return { ...none, action: "add_apartment", propertyIds: [], address: place?.[1] ?? null, city: place?.[2] ?? null, price: amounts.at(-1) ?? null };
  }
  if (/מחיר|שכר/.test(said)) return { ...none, action: "update_price", price: amounts.at(-1) ?? null };
  if (/תקלה|נזיל|מזגן|חשמל|שקע|תקוע|לא עובד/.test(said)) {
    const category = /נזיל|ברז/.test(said) ? "מים ואינסטלציה" : /חשמל|שקע/.test(said) ? "חשמל" : /מזגן/.test(said) ? "מזגן" : "אחר";
    return { ...none, action: "open_fault", category, description: said };
  }
  return none;
}
