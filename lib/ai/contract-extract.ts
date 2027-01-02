import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { isWord, type ContractMediaType, type WordMediaType } from "@/lib/contracts/drafts";
import { readWordText } from "@/lib/contracts/word";
import { optionNoticeDate } from "@/lib/leases/option-notice";
import { getAiClient, type AiClient } from "./client";
import { shrinkForReading } from "./image-resize";
import { bedekFields } from "@/lib/leases/bedek-period";
import { BedekReadSchema, ContractFieldsSchema, ContractReadSchema, type ContractFields } from "./schemas";

/** A Word file is read as text (lib/contracts/word.ts): Claude takes PDFs and pictures as they are, not Word. */
export type ContractFile = { bytes: Uint8Array; mediaType: ContractMediaType };
type ReadableFile = { bytes: Uint8Array; mediaType: Exclude<ContractMediaType, WordMediaType> } | { text: string };

export const EXTRACT_MODEL = "claude-opus-5-5";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

const SYSTEM_PROMPT = `אתה קורא חוזי שכירות של דירות מגורים בישראל עבור חברת ניהול נכסים, ומחלץ מהם שדות לטופס.

כללים:
- חלץ רק מה שכתוב במסמך במפורש. אל תנחש, אל תשלים ואל תסיק ערכים שאינם כתובים.
- שדה שלא מופיע במסמך, או שלא ניתן לקרוא אותו בוודאות (כתב יד לא ברור, צילום עקום), החזר כ-null. בטופס הוא יסומן "לא נמצא" והמשתמשת תמלא אותו בעצמה.
- נספח, תוספת או הארכה לחוזה שכירות נחשבים כאן כחוזה שכירות (isLease: true). חלץ מהם רק את מה שכתוב בהם: startDate ו-endDate הם של התקופה החדשה.
- אם המסמך אינו חוזה שכירות למגורים ואינו נספח לחוזה כזה, החזר isLease: false והשאר את שאר השדות ריקים (null או רשימה ריקה).
- תאריכים בפורמט ISO בלבד: YYYY-MM-DD. אם כתוב רק חודש ושנה, או שהתאריך לא ברור, החזר null.
- סכומים כמספר בלבד בשקלים, בלי סימן ₪ ובלי פסיקים. שכר הדירה הוא הסכום החודשי.
- address הוא רחוב ומספר בית בלבד, בלי העיר. city היא העיר. unit הוא מספר הדירה כפי שכתוב.
- ownerName הוא המשכיר. tenants הם כל השוכרים הרשומים בחוזה (שם וטלפון כפי שכתובים). אל תחזיר מספרי תעודת זהות באף שדה.
- optionMonths הוא אורך תקופת האופציה בחודשים, ו-optionNoticeDate הוא המועד האחרון להודעה על מימוש האופציה, רק אם כתוב בחוזה תאריך.
- אם במקום תאריך כתוב כמה זמן לפני תום השכירות צריך להודיע (למשל "60 יום לפני תום התקופה"), החזר optionNoticeDate: null ואת התקופה ב-optionNoticeBefore, כמו שהיא כתובה. אל תחשב את התאריך בעצמך. אם כתוב טווח ("בין 90 ל-60 יום לפני"), החזר את המספר הקטן, כי הוא המועד האחרון. אם התקופה בימי עסקים, או שהיא לא נספרת מתום השכירות, החזר null.
- אם אין סעיף אופציה, החזר null ב-optionMonths, ב-optionNoticeDate וב-optionNoticeBefore.
- guarantees הן כל הבטוחות בחוזה: cheque לשיק ביטחון, bank לערבות בנקאית, promissory לשטר חוב, deposit לפיקדון, other לכל בטוחה אחרת. שם ערב או פרט קצר נכנס ל-notes.
- bedek היא תקופת הבדק של הדירה: התקופה שבה הקבלן או היזם שבנה את הדירה אחראי לתקן ליקויים ("תקופת בדק", "שנת בדק", "אחריות הקבלן"). החזר את תאריכי ההתחלה והסיום אם הם כתובים. אם כתוב אורך התקופה ולא תאריך סיום, החזר אותו בחודשים ב-months ואל תחשב תאריך בעצמך. אם מוזכר רק שהדירה בתקופת בדק, בלי פרטים, החזר אובייקט עם ערכים ריקים. אם אין במסמך שום אזכור של בדק, החזר null. אחריות של המשכיר או השוכר לתיקונים אינה תקופת בדק.
- שמות, כתובות והערות בעברית, כפי שהם כתובים במסמך.`;

const INSTRUCTION = "חלץ את פרטי החוזה מהמסמך המצורף לפי הכללים.";

function fileBlock(file: ReadableFile): Anthropic.Beta.BetaContentBlockParam {
  if ("text" in file) return { type: "document", source: { type: "text", media_type: "text/plain", data: file.text } };
  const data = Buffer.from(file.bytes).toString("base64");
  if (file.mediaType === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  }
  return { type: "image", source: { type: "base64", media_type: file.mediaType, data } };
}

/** Server-side log line for a failed extraction. Never includes the file or any extracted text. */
function logFailure(reason: string, error?: unknown) {
  let detail = "";
  if (error instanceof Anthropic.APIError) detail = `${error.constructor.name} status=${error.status ?? "none"}`;
  else if (error instanceof Error) detail = error.constructor.name;
  console.error(`[contract-extract] failed: ${reason}${detail ? ` (${detail})` : ""}`);
}

/** What the model may answer: `bedek` comes beside the fields, and is turned into the flat ones. */
const AnswerSchema = ContractFieldsSchema.extend({ bedek: BedekReadSchema.nullable().optional() });

/** Works out the option notice date when the contract gives a period; a date written in the contract wins. */
function withNoticeDate({ optionNoticeBefore, ...fields }: ContractFields): ContractFields {
  if (fields.optionNoticeDate) return fields;
  const date = optionNoticeDate(fields.endDate, optionNoticeBefore);
  return date ? { ...fields, optionNoticeDate: date, optionNoticeBefore } : fields;
}

/**
 * Reads a contract (PDF, photo or Word file) with Claude and returns the fields it found, or `null` on any failure.
 * Never throws. Saves nothing: the result only prefills the review form Li approves.
 */
export async function extractContract(file: ContractFile, client?: AiClient): Promise<ContractFields | null> {
  try {
    const ai = client ?? getAiClient();
    // Phone photos are read from a reduced copy (the API caps images at ~5 MB); the original stays in storage.
    let readable: ReadableFile;
    if (isWord(file.mediaType)) {
      const text = await readWordText(file.bytes);
      if (!text) {
        logFailure("no text in the Word file");
        return null;
      }
      readable = { text };
    } else {
      readable = await shrinkForReading({ bytes: file.bytes, mediaType: file.mediaType });
    }
    const response = await ai.beta.messages.parse({
      model: EXTRACT_MODEL,
      max_tokens: 16000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(ContractReadSchema) },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: [fileBlock(readable), { type: "text", text: INSTRUCTION }] }],
    });

    // Check why the model stopped before reading any output.
    if (response.stop_reason !== "end_turn") {
      const category = response.stop_reason === "refusal" ? ` category=${response.stop_details?.category ?? "none"}` : "";
      logFailure(`stop_reason=${response.stop_reason}${category}`);
      return null;
    }
    const parsed = response.parsed_output;
    if (!parsed) {
      logFailure("no parsed output");
      return null;
    }
    // Belt and braces: the SDK validated it already, but a mock or a future SDK might not.
    const checked = AnswerSchema.safeParse(parsed);
    if (!checked.success) {
      logFailure("output did not match the schema");
      return null;
    }
    const { bedek, ...fields } = checked.data;
    return { ...withNoticeDate(fields), ...bedekFields(bedek) };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) logFailure("rate limited", error);
    else if (error instanceof Anthropic.APIConnectionError) logFailure("connection error", error);
    else if (error instanceof Anthropic.APIError) logFailure("API error", error);
    else logFailure("unexpected error", error);
    return null;
  }
}
