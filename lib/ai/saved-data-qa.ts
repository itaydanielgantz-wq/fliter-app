import "server-only";
import type { AiClient } from "./client";
import { NOT_FOUND, askCited } from "./cited-answer";

/** `facts`: the saved lines the answer rests on, as they were given. */
export type SavedAnswer = { answer: string; facts: string[] } | { notFound: true } | null;

const SYSTEM_PROMPT = `אתה עונה לחברת ניהול נכסים על שאלות לגבי דירה מושכרת, רק מתוך רשימת הנתונים ששמורים עליה במערכת.

כללים:
- ענה רק ממה שכתוב ברשימה. אל תשתמש בידע כללי, בחוק או בניחוש.
- ענה בעברית, בקצרה: משפט אחד או שניים. כל תשובה חייבת להישען על ציטוט מהרשימה.
- תאריכים כתוב כמו ברשימה: יום/חודש/שנה.
- מותר חישוב פשוט מהנתונים, למשל כמה ימים נשארו עד תאריך שכתוב ברשימה.
- פרט שלא מופיע ברשימה אינו ידוע. אל תסיק ממנו שהתשובה היא "אין" או "לא".
- אם הרשימה לא עונה על כל השאלה, אם השאלה היא על תנאי, איסור, זכות או אחריות שלא כתובים ברשימה במפורש, או שאינך בטוח, השב בדיוק ${NOT_FOUND} ושום דבר אחר. במקרה כזה המערכת תחפש בחוזה עצמו.`;

/**
 * Answers a question from the details saved about the apartment and its lease, without opening the contract.
 * `{notFound: true}`: the saved details don't hold the answer. `null`: the question could not be asked. Never throws.
 */
export async function askSavedData(facts: string[], question: string, today: string, client?: AiClient): Promise<SavedAnswer> {
  if (facts.length === 0) return { notFound: true };
  const result = await askCited(
    {
      tag: "saved-data-qa",
      system: SYSTEM_PROMPT,
      // One block per line, so a citation is always a whole line.
      documents: [
        {
          type: "document",
          source: { type: "content", content: facts.map((text) => ({ type: "text" as const, text })) },
          title: "הנתונים השמורים במערכת",
          citations: { enabled: true },
        },
      ],
      question: `התאריך היום: ${today}\n\nהשאלה: ${question}`,
    },
    client,
  );
  if (!result || "notFound" in result) return result;
  return { answer: result.answer, facts: [...new Set(result.citations.map((c) => c.quote))] };
}
