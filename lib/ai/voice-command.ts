import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { getAiClient, type AiClient } from "./client";
import { EXTRACT_MODEL, FALLBACK_BETA } from "./contract-extract";
import { VoiceCommandSchema, type VoiceCommand } from "./schemas";

/** `label` is the address, apartment and city. Nothing about tenants or owners is sent. */
export type CommandApartment = { id: string; label: string };

/** The first words of the system prompt; the AI_MOCK client recognises the call by them. */
export const COMMAND_PROMPT_START = "אתה מבין פקודות קצרות";

const SYSTEM_PROMPT = `${COMMAND_PROMPT_START} שטל ולי אומרים או כותבים בטלפון, במערכת לניהול דירות בישראל. אתה רק מציע: דבר לא נשמר עד שהם מאשרים על המסך.

כללים:
- action: update_price לשינוי שכר דירה או מחיר של דירה קיימת. open_fault לתקלה בדירה. add_apartment להוספת דירה חדשה. set_reminder לתזכורת. בכל מקרה אחר unknown.
- propertyIds: המזהים מהרשימה של כל הדירות שמתאימות למה שנאמר. אם נאמרה כתובת בלי מספר דירה ויש בה כמה דירות, החזר את כולן. אם אין התאמה, רשימה ריקה. אל תמציא מזהה. בהוספת דירה חדשה תמיד רשימה ריקה.
- הטקסט הגיע מזיהוי דיבור, אז שם רחוב יכול להיות משובש מעט. התאם לשם הקרוב ביותר ברשימה רק אם מספר הבית זהה.
- price: הסכום החדש בשקלים לחודש. "חמש וחצי אלף" הוא 5500. אם נאמר רק שינוי ("עלה ב-200") ולא סכום סופי, null.
- category ו-description: רק בתקלה. description הוא תיאור קצר של מה שקרה, בלי הכתובת.
- address, city, unit: רק בדירה חדשה, כמו שנאמרו. מה שלא נאמר הוא null.
- reminderText: מה להזכיר, בלי מילות התאריך. dueDate: התאריך YYYY-MM-DD, מחושב מהתאריך של היום. אם לא נאמר מתי, null.
- הסתמך רק על מה שנאמר. אל תנחש פרטים.`;

function logFailure(reason: string, error?: unknown) {
  let detail = "";
  if (error instanceof Anthropic.APIError) detail = `${error.constructor.name} status=${error.status ?? "none"}`;
  else if (error instanceof Error) detail = error.constructor.name;
  console.error(`[voice-command] failed: ${reason}${detail ? ` (${detail})` : ""}`);
}

/**
 * Turns one spoken or typed sentence into a suggested action, or `null` on any failure. Never throws and saves
 * nothing. Apartment ids that are not in the given list are dropped. `today` is "2026-12-22 (יום שלישי)".
 */
export async function readCommand(
  input: { text: string; today: string; apartments: CommandApartment[] },
  client?: AiClient,
): Promise<VoiceCommand | null> {
  try {
    const ai = client ?? getAiClient();
    const list = input.apartments.length ? input.apartments.map((a) => `- ${a.id}: ${a.label}`).join("\n") : "(אין דירות)";
    const response = await ai.beta.messages.parse({
      model: EXTRACT_MODEL,
      max_tokens: 2000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(VoiceCommandSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: `היום: ${input.today}\nנאמר: ${input.text}\n\nדירות:\n${list}` }],
    });
    if (response.stop_reason !== "end_turn") {
      logFailure(`stop_reason=${response.stop_reason}`);
      return null;
    }
    const checked = VoiceCommandSchema.safeParse(response.parsed_output);
    if (!checked.success) {
      logFailure("output did not match the schema");
      return null;
    }
    const known = new Set(input.apartments.map((a) => a.id));
    return { ...checked.data, propertyIds: [...new Set(checked.data.propertyIds)].filter((id) => known.has(id)) };
  } catch (error) {
    if (error instanceof Anthropic.APIError) logFailure("API error", error);
    else logFailure("unexpected error", error);
    return null;
  }
}
