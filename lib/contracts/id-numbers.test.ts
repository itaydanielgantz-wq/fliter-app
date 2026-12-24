import { describe, expect, it } from "vitest";
import { removeIdNumbers } from "./id-numbers";

const clean = (s: string) => removeIdNumbers(s).text;

describe("removeIdNumbers", () => {
  it("removes an ID number however it is written", () => {
    expect(removeIdNumbers('דוגמה שוכרת, ת.ז. 123456782, להלן "השוכר"')).toEqual({ text: 'דוגמה שוכרת, ת.ז. [הוסר], להלן "השוכר"', removed: 1 });
    expect(clean("מספר זהות: 12345678-2.")).toBe("מספר זהות: [הוסר].");
    expect(clean("ת״ז 1 2345678 2")).toBe("ת״ז [הוסר]");
    expect(clean("נושאת 12345678-2 ונושא 000000018")).toBe("נושאת [הוסר] ונושא [הוסר]");
    expect(clean("ת.ז 12345674")).toBe("ת.ז [הוסר]"); // the leading zero left out
  });

  it("removes a mistyped one when it is called an ID number, and any bare run of 8 or 9 digits", () => {
    expect(clean("ת.ז. 12345678-9")).toBe("ת.ז. [הוסר]");
    expect(clean("123456789")).toBe("[הוסר]");
  });

  it("counts every one", () => {
    expect(removeIdNumbers("ת.ז. 123456782 ות.ז. 000000018").removed).toBe(2);
  });

  it("leaves phones, sums, dates and addresses alone", () => {
    for (const s of [
      "טלפון 050-1234567 או 0501234567",
      "משרד 03-1234567",
      "+972-50-1234567",
      "ת.ז. לא נמסרה, טלפון 052-8882222",
      '5,400 ש"ח ושטר חוב על 1,250,000',
      "מיום 1.2.2027 ועד 31/01/2028",
      "הודעה 90-60 ימים, דירה 7, רחוב הבדיקה 99",
    ]) {
      expect(removeIdNumbers(s)).toEqual({ text: s, removed: 0 });
    }
  });
});
