import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { expect, it } from "vitest";
import { readPhoto, renderReel } from "./render";

const photo = (color: string) => sharp({ create: { width: 90, height: 160, channels: 3, background: color } }).jpeg().toBuffer();

it("readPhoto turns a sideways phone photo upright, and gives null for a file it can't read", async () => {
  const sideways = await sharp({ create: { width: 160, height: 90, channels: 3, background: "#888" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const meta = await sharp((await readPhoto(sideways))!).metadata();
  expect([meta.width, meta.height]).toEqual([90, 160]);
  expect(await readPhoto(Buffer.from("not a photo"))).toBeNull();
});

it("renders a vertical video with sound, and a cover", async () => {
  const [a, b] = await Promise.all([photo("#336699"), photo("#996633")]);
  const out = await renderReel({
    hook: a, cover: b, shots: [{ image: b, label: "סלון" }],
    dealLabel: "להשכרה", priceText: "6,500 ₪", hookLine: "3 חדרים · תל אביב", strip: "6,500 ₪", phone: "054-660-4032",
  });
  const cover = await sharp(out.cover).metadata();
  expect([cover.width, cover.height]).toEqual([1080, 1920]);

  const dir = mkdtempSync(path.join(tmpdir(), "reel-test-"));
  try {
    writeFileSync(path.join(dir, "r.mp4"), out.video);
    // ffmpeg prints the streams on stderr; decoding to null fails on a broken file.
    const info = execFileSync("sh", ["-c", `"$0" -hide_banner -i "$1" -f null - 2>&1`, ffmpegPath as unknown as string, path.join(dir, "r.mp4")]).toString();
    expect(info).toMatch(/Video: h264.*1080x1920/);
    expect(info).toMatch(/Audio: aac/);
    expect(info).toMatch(/Duration: 00:00:05\.3/);
  } finally {
    rmSync(dir, { recursive: true });
  }
}, 60_000);
