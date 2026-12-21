import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { getAiClient, type AiClient } from "./client";
import { EXTRACT_MODEL, FALLBACK_BETA } from "./contract-extract";
import { TriageSchema, type Triage } from "./schemas";

export type TriageVendor = { id: string; name: string; trades: string[] };
export type TriageInput = { category: string; description: string; vendors: TriageVendor[]; inBedek: boolean };

/** The first words of the system prompt; the AI_MOCK client recognises a triage call by them. */
export const TRIAGE_PROMPT_START = "אתה ממיין תקלות בדירות שכורות";

const SYSTEM_PROMPT = `${TRIAGE_PROMPT_START} עבור חברת ניהול נכסים בישראל. המיון הוא הצעה בלבד: לי מאשרת או משנה אותו.

כללים:
- category: בחר תחום אחד מהרשימה, לפי מה שתואר. אם לא ברור, "אחר".
- urgency: urgent רק כשיש סכנה או נזק שמתפשט (נזילה פעילה, הצפה, ריח גז, ניצוצות, אין חשמל או מים בכל הדירה, דלת שלא ננעלת). low לתקלה קוסמטית או כזו שיכולה לחכות שבוע. כל השאר normal.
- vendorId: בחר מזהה של ספק מהרשימה שהתחום שלו מתאים לתקלה. אם אף ספק לא מתאים, null. אל תמציא מזהה.
- bedek: אם כתוב שהדירה בתקופת בדק ויכול להיות שזו תקלת בנייה (אינסטלציה בקירות או ברצפה, חשמל בקירות, סדקים, רטיבות, איטום, דלתות וחלונות), החזר true ו-vendorId null: התיקון עשוי להיות באחריות הקבלן. מזגן או מכשיר חשמלי של הדייר אינם תקלת בנייה. אם הדירה לא בתקופת בדק, תמיד false.
- vendorNote: משפט אחד בעברית שמסביר לספק מה הבעיה, בלי שמות ובלי טלפונים.
- reason: עד 15 מילים בעברית, למה התחום והדחיפות.
- הסתמך רק על מה שכתוב. אל תנחש פרטים שלא תוארו.`;

function logFailure(reason: string, error?: unknown) {
  let detail = "";
  if (error instanceof Anthropic.APIError) detail = `${error.constructor.name} status=${error.status ?? "none"}`;
  else if (error instanceof Error) detail = error.constructor.name;
  console.error(`[fault-triage] failed: ${reason}${detail ? ` (${detail})` : ""}`);
}

/**
 * Suggests a category, urgency, vendor and a line for the vendor message, or `null` on any failure.
 * Never throws and saves nothing. A vendor id that is not in the given list is dropped (null).
 */
export async function triageFault(input: TriageInput, client?: AiClient): Promise<Triage | null> {
  try {
    const ai = client ?? getAiClient();
    const vendorList = input.vendors.length
      ? input.vendors.map((v) => `- ${v.id}: ${v.name} (${v.trades.join(", ") || "בלי תחום"})`).join("\n")
      : "(אין ספקים)";
    const response = await ai.beta.messages.parse({
      model: EXTRACT_MODEL,
      max_tokens: 2000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(TriageSchema) },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `התחום שנבחר בפתיחה: ${input.category}\nתיאור התקלה: ${input.description || "(אין תיאור)"}\n${input.inBedek ? "הדירה בתקופת בדק." : "הדירה לא בתקופת בדק."}\n\nספקים:\n${vendorList}`,
        },
      ],
    });
    if (response.stop_reason !== "end_turn") {
      const category = response.stop_reason === "refusal" ? ` category=${response.stop_details?.category ?? "none"}` : "";
      logFailure(`stop_reason=${response.stop_reason}${category}`);
      return null;
    }
    const checked = TriageSchema.safeParse(response.parsed_output);
    if (!checked.success) {
      logFailure("output did not match the schema");
      return null;
    }
    const t = checked.data;
    const known = t.vendorId !== null && input.vendors.some((v) => v.id === t.vendorId);
    // Outside the bedek period a fault is never the builder's; inside it, a bedek fault gets no paid vendor.
    const bedek = input.inBedek && t.bedek;
    return { ...t, bedek, vendorId: known && !bedek ? t.vendorId : null };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) logFailure("rate limited", error);
    else if (error instanceof Anthropic.APIConnectionError) logFailure("connection error", error);
    else if (error instanceof Anthropic.APIError) logFailure("API error", error);
    else logFailure("unexpected error", error);
    return null;
  }
}
