import { describe, expect, it } from "vitest";
import { isDue, listingText, nextSlot, publicArea, stageOf } from "./listing";

const apartment = {
  address: "דיזנגוף 120, כניסה ב", city: "תל אביב", floor: "3", rooms: "2.5", size_sqm: "60.00", has_elevator: true, has_safe_room: false,
  balcony: "כן", parking: "1", asking_price: "7200.00",
};

describe("listingText", () => {
  it("writes the post from the card, with the rent and Tal's phone", () => {
    expect(listingText(apartment)).toBe(
      ["להשכרה בתל אביב, דיזנגוף", "", "2.5 חדרים · 60 מ״ר · קומה 3", "מעלית · מרפסת · חניה", "", "שכר דירה: 7,200 ₪ בחודש", "", "לפרטים ולתיאום ביקור:", "טל פליטר, 054-660-4032"].join("\n"),
    );
  });
  it("leaves out what is not known", () => {
    const bare = { ...apartment, floor: null, rooms: null, size_sqm: null, has_elevator: null, balcony: "לא", parking: null };
    expect(listingText(bare)).toBe(
      ["להשכרה בתל אביב, דיזנגוף", "", "שכר דירה: 7,200 ₪ בחודש", "", "לפרטים ולתיאום ביקור:", "טל פליטר, 054-660-4032"].join("\n"),
    );
  });
  it("never gives out the house number", () => {
    expect(publicArea({ address: "איגר 14, חנות", city: "תל אביב" })).toBe("תל אביב, איגר");
    expect(publicArea({ address: "14 הנביאים", city: "חיפה" })).toBe("חיפה");
    expect(publicArea({ address: "חירות, שכונת הגפן", city: "רמת גן" })).toBe("רמת גן, חירות, שכונת הגפן");
  });
});

describe("stageOf", () => {
  const listing = { publish_on: "2026-12-27", publish_at: "10:00:00", posted_at: null };
  it("goes photos → price → scheduling → waiting → posted", () => {
    expect(stageOf({ photos: 0, asking_price: 7000 }, null)).toBe("photos");
    expect(stageOf({ photos: 3, asking_price: null }, null)).toBe("price");
    expect(stageOf({ photos: 3, asking_price: 2_600_000 }, null)).toBe("price"); // a sale price
    expect(stageOf({ photos: 3, asking_price: 7000 }, null)).toBe("schedule");
    expect(stageOf({ photos: 3, asking_price: 7000 }, listing)).toBe("waiting");
    expect(stageOf({ photos: 3, asking_price: 7000 }, { ...listing, posted_at: "2026-12-27T08:00:00Z" })).toBe("posted");
  });
  it("a scheduled apartment whose price was removed waits for the price", () => {
    expect(stageOf({ photos: 3, asking_price: null }, listing)).toBe("price");
  });
});

describe("nextSlot", () => {
  const sunday = new Date("2026-12-27T06:00:00Z"); // 08:00 in Israel
  it("takes the first free time, two a day", () => {
    expect(nextSlot(sunday, [])).toEqual({ publish_on: "2026-12-27", publish_at: "10:00" });
    expect(nextSlot(sunday, [{ publish_on: "2026-12-27", publish_at: "10:00:00" }])).toEqual({ publish_on: "2026-12-27", publish_at: "18:00" });
  });
  it("skips a time that has passed", () => {
    expect(nextSlot(new Date("2026-12-27T08:00:00Z"), [])).toEqual({ publish_on: "2026-12-27", publish_at: "18:00" });
  });
  it("skips Friday evening and Saturday", () => {
    const friday = new Date("2027-01-01T09:00:00Z");
    expect(nextSlot(friday, [])).toEqual({ publish_on: "2027-01-03", publish_at: "10:00" });
  });
});

it("isDue: today's and earlier ones, until they are posted", () => {
  const l = { publish_on: "2026-12-27", publish_at: "10:00:00", posted_at: null };
  expect(isDue(l, "2026-12-27")).toBe(true);
  expect(isDue(l, "2026-12-28")).toBe(true);
  expect(isDue(l, "2026-12-26")).toBe(false);
  expect(isDue({ ...l, posted_at: "2026-12-27T08:00:00Z" }, "2026-12-27")).toBe(false);
});
