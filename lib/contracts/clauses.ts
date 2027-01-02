// Which clause of the contract stands behind a saved detail. The labels are those of lib/contracts/saved-facts.ts.
// A detail that is not from the contract (floor, management fee, the limit for repairs) has no topic.

export const CLAUSE_TOPICS = {
  landlord: { about: "מי המשכיר", labels: ["בעל הדירה (המשכיר)"] },
  tenants: { about: "מי השוכרים", labels: ["דייר (השוכר)"] },
  start: { about: "מתי מתחילה תקופת השכירות", labels: ["תחילת השכירות"] },
  end: { about: "מתי מסתיימת תקופת השכירות", labels: ["סוף השכירות"] },
  rent: { about: "כמה שכר הדירה החודשי", labels: ["שכר דירה חודשי"] },
  option: { about: "מהי תקופת האופציה להארכת השכירות ומה תנאיה", labels: ["אורך תקופת האופציה", "תנאי האופציה"] },
  optionNotice: { about: "עד מתי צריך להודיע על מימוש האופציה", labels: ["מועד אחרון להודעה על מימוש האופציה"] },
  guarantees: { about: "אילו בטוחות נותן השוכר", labels: ["בטוחה"] },
  bedek: { about: "מהי תקופת הבדק של הדירה", labels: ["תחילת תקופת הבדק", "סוף תקופת הבדק", "קבלן הבדק", "טלפון קבלן הבדק"] },
} as const satisfies Record<string, { about: string; labels: readonly string[] }>;

export type ClauseTopic = keyof typeof CLAUSE_TOPICS;
export const TOPICS = Object.keys(CLAUSE_TOPICS) as [ClauseTopic, ...ClauseTopic[]];

/** An answer rarely rests on more; each one not yet saved is a search in the contract. */
export const MAX_TOPICS = 3;

/** The topics of the saved lines an answer rests on, in their order. */
export function clauseTopics(facts: string[]): ClauseTopic[] {
  const found = facts.flatMap((f) => TOPICS.filter((t) => CLAUSE_TOPICS[t].labels.some((l) => f.startsWith(`${l}: `))));
  return [...new Set(found)].slice(0, MAX_TOPICS);
}

export const clauseQuestion = (topic: ClauseTopic) =>
  `באיזה סעיף בחוזה כתוב ${CLAUSE_TOPICS[topic].about}? ענה במשפט אחד שמתחיל במספר הסעיף, למשל "סעיף 4.2: …", ומצטט אותו. אם הסעיף לא ממוספר, התחל בשם הפרק או הפסקה, ואל תמציא מספר. אם נספח מעדכן את זה, ענה לפי הנספח.`;

/** ID numbers are never saved or shown (8 or 9 digits, also written 01234567-8). Phones (10 digits), dates and sums stay. */
export const hideIdNumbers = (text: string) => text.replace(/(?<![\d.,/-])(?:\d{8}-\d|\d{8,9})(?![\d/-]|[.,]\d)/g, "•••••••••");

/** Changes when a file is added to the lease or removed from it. */
export const docsKey = (docs: { id: string }[]) => docs.map((d) => d.id).sort().join(",");
