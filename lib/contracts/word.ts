import "server-only";
import WordExtractor from "word-extractor";

/** Far more than any lease (about 300 pages); more text than this is not a contract. */
const MAX_TEXT = 600_000;

/**
 * The text of a Word file (.docx or the older .doc), with its headers, footnotes and text boxes, or `null` when it
 * can't be read or has no text (for example a scan pasted into Word). Runs here, nothing is sent out. Never throws.
 */
export async function readWordText(bytes: Uint8Array): Promise<string | null> {
  try {
    const doc = await new WordExtractor().extract(Buffer.from(bytes));
    const text = [doc.getHeaders(), doc.getBody(), doc.getTextboxes(), doc.getFootnotes(), doc.getEndnotes()]
      .map((part) => part.trim())
      .filter(Boolean)
      .join("\n\n");
    return text && text.length <= MAX_TEXT ? text : null;
  } catch {
    return null;
  }
}
