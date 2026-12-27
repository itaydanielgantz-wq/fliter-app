import "server-only";
// The automatic reel: photos + text + music -> 1080x1920 MP4, made on our own server with ffmpeg.
// Follows the 7 reel rules: hook in 1.5s, strongest shot first then a walk-through, short room
// labels, text inside the safe zone, 2s end card, clean cuts + gentle zoom, cover = brightest + price.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import type { ReelTexts } from "./reel";

const W = 1080;
const H = 1920;
const FPS = 30;
const HOOK_S = 1.5;
const SHOT_S = 1.8;
const END_S = 2;
const ASSETS = path.join(process.cwd(), "assets", "reel"); // Heebo.ttf, logo.png, music1.mp3
const MAX_TEXT_W = W - 120;
const GOLD = "#C9A25E";
const STRIP_Y = 1280; // about 1/3 up from the bottom, above the area IG covers
const LABEL_Y = 330; // below the top UI band

export type ReelShot = { image: Buffer; label: string };

export type ReelInput = ReelTexts & {
  hook: Buffer; // the strongest shot (balcony / view)
  cover: Buffer; // the brightest shot
  shots: ReelShot[]; // the walk: living room, kitchen, bedrooms, bathroom, balcony
};

export type ReelOutput = { video: Buffer; cover: Buffer; seconds: number };

let fontReady = false;
function ensureFont() {
  if (!fontReady) {
    GlobalFonts.registerFromPath(path.join(ASSETS, "Heebo.ttf"), "Heebo");
    fontReady = true;
  }
}

type Ctx = ReturnType<ReturnType<typeof createCanvas>["getContext"]>;

/** Sets the font, smaller when the text (a long street name) would run off the sides. */
function fit(x: Ctx, text: string, weight: number, size: number, maxW = MAX_TEXT_W) {
  x.font = `${weight} ${size}px Heebo`;
  const w = x.measureText(text).width;
  if (w > maxW) x.font = `${weight} ${Math.floor((size * maxW) / w)}px Heebo`;
}

function pill(x: Ctx, text: string, cx: number, cy: number, weight: number, size: number, bg: string, fg: string, padX: number, h: number) {
  fit(x, text, weight, size, MAX_TEXT_W - padX * 2);
  const w = x.measureText(text).width + padX * 2;
  x.fillStyle = bg;
  x.beginPath();
  x.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2);
  x.fill();
  x.fillStyle = fg;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text, cx, cy + 2);
}

function shadowText(x: Ctx, text: string, cx: number, cy: number, weight: number, size: number, color = "#fff") {
  fit(x, text, weight, size);
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.shadowColor = "rgba(0,0,0,0.55)";
  x.shadowBlur = 24;
  x.shadowOffsetY = 4;
  x.fillStyle = color;
  x.fillText(text, cx, cy);
  x.shadowColor = "transparent";
  x.shadowBlur = 0;
  x.shadowOffsetY = 0;
}

function canvas() {
  const c = createCanvas(W, H);
  const x = c.getContext("2d");
  x.direction = "rtl";
  return { c, x };
}

function hookOverlay(i: ReelInput) {
  const { c, x } = canvas();
  const g = x.createLinearGradient(0, 480, 0, 1120);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.5, "rgba(0,0,0,0.45)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 480, W, 640);
  pill(x, i.dealLabel, W / 2, 640, 700, 44, GOLD, "#1b1b1b", 34, 74);
  shadowText(x, i.priceText, W / 2, 790, 800, 170);
  shadowText(x, i.hookLine, W / 2, 950, 700, 76);
  return c.toBuffer("image/png");
}

function shotOverlay(i: ReelInput, label: string, withPhone: boolean) {
  const { c, x } = canvas();
  if (label) pill(x, label, W / 2, LABEL_Y, 700, 52, "rgba(255,255,255,0.92)", "#1b1b1b", 40, 88);
  pill(x, i.strip, W / 2, STRIP_Y, 600, 46, "rgba(20,20,20,0.72)", "#fff", 40, 84);
  if (withPhone) pill(x, i.phone, W / 2, STRIP_Y + 92, 700, 36, "rgba(20,20,20,0.6)", GOLD, 28, 60);
  return c.toBuffer("image/png");
}

async function endOverlay(i: ReelInput) {
  const { c, x } = canvas();
  x.fillStyle = "rgba(0,0,0,0.55)";
  x.fillRect(0, 0, W, H);
  const logo = await loadImage(await readFile(path.join(ASSETS, "logo.png")));
  const lw = 640;
  const lh = (logo.height / logo.width) * lw;
  x.drawImage(logo, (W - lw) / 2, 700 - lh / 2, lw, lh);
  shadowText(x, "לתיאום צפייה", W / 2, 960, 500, 54);
  shadowText(x, i.phone, W / 2, 1060, 800, 92, GOLD);
  return c.toBuffer("image/png");
}

async function coverImage(i: ReelInput) {
  const { c, x } = canvas();
  const img = await loadImage(i.cover);
  const s = Math.max(W / img.width, H / img.height);
  const w = img.width * s;
  const h = img.height * s;
  x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  const hook = await loadImage(hookOverlay(i));
  x.drawImage(hook, 0, 0);
  return c.toBuffer("image/jpeg", 90);
}

function run(args: string[]) {
  return new Promise<void>((resolve, reject) => {
    execFile(ffmpegPath!, args, { maxBuffer: 1 << 26 }, (err, _o, stderr) => {
      if (err) reject(new Error(`ffmpeg failed: ${String(stderr).slice(-1500)}`));
      else resolve();
    });
  });
}

// Gentle zoom (1.00 -> 1.06) by scaling a larger frame and centre-cropping each frame.
function zoomChain(inLabel: string, seconds: number, out: string, zoomIn: boolean) {
  const frames = Math.round(seconds * FPS);
  const z = zoomIn ? `(1+0.06*on/${frames})` : `(1.06-0.06*on/${frames})`;
  return (
    `[${inLabel}]scale=${W * 1.5}:${H * 1.5}:force_original_aspect_ratio=increase,crop=${W * 1.5}:${H * 1.5},` +
    `zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${FPS},setsar=1[${out}]`
  );
}

export async function renderReel(i: ReelInput): Promise<ReelOutput> {
  ensureFont();
  const dir = await mkdtemp(path.join(tmpdir(), "reel-"));
  try {
    return await renderIn(dir, i);
  } finally {
    await rm(dir, { recursive: true, force: true }); // the server's disk is small and is reused
  }
}

async function renderIn(dir: string, i: ReelInput): Promise<ReelOutput> {
  const f = (n: string) => path.join(dir, n);

  const half = Math.floor(i.shots.length / 2);
  await writeFile(f("hook.jpg"), i.hook);
  await writeFile(f("o_hook.png"), hookOverlay(i));
  for (let k = 0; k < i.shots.length; k++) {
    await writeFile(f(`s${k}.jpg`), i.shots[k].image);
    await writeFile(f(`o${k}.png`), shotOverlay(i, i.shots[k].label, k >= half));
  }
  await writeFile(f("o_end.png"), await endOverlay(i));

  const args: string[] = ["-y", "-v", "error"];
  const filters: string[] = [];
  const segs: string[] = [];
  let n = 0;
  // A still for zoompan is read once (zoompan makes the frames); the end card loops for its length.
  const addImage = (file: string, loopSeconds?: number) => {
    if (loopSeconds) args.push("-loop", "1", "-framerate", String(FPS), "-t", String(loopSeconds));
    args.push("-i", f(file));
    return n++;
  };
  const addPng = (file: string) => {
    args.push("-i", f(file));
    return n++;
  };

  // 1) Hook: strongest shot + price / rooms / neighbourhood.
  const hImg = addImage("hook.jpg");
  const hOv = addPng("o_hook.png");
  filters.push(zoomChain(`${hImg}:v`, HOOK_S, "hz", true));
  filters.push(`[hz][${hOv}:v]overlay=0:0[seg0]`);
  segs.push("[seg0]");

  // 2) Walk-through, clean cuts, alternating gentle zoom in / out.
  for (let k = 0; k < i.shots.length; k++) {
    const img = addImage(`s${k}.jpg`);
    const ov = addPng(`o${k}.png`);
    filters.push(zoomChain(`${img}:v`, SHOT_S, `z${k}`, k % 2 === 0));
    filters.push(`[z${k}][${ov}:v]overlay=0:0[seg${k + 1}]`);
    segs.push(`[seg${k + 1}]`);
  }

  // 3) End card: last shot blurred and darkened, logo + phone.
  const last = addImage(`s${i.shots.length - 1}.jpg`, END_S);
  const eOv = addPng("o_end.png");
  filters.push(
    `[${last}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=30:2,fps=${FPS},setsar=1[eb]`,
  );
  filters.push(`[eb][${eOv}:v]overlay=0:0[segE]`);
  segs.push("[segE]");

  const total = HOOK_S + SHOT_S * i.shots.length + END_S;
  filters.push(`${segs.join("")}concat=n=${segs.length}:v=1:a=0,format=yuv420p[v]`);
  const music = n++;
  args.push("-stream_loop", "-1", "-i", path.join(ASSETS, "music1.mp3"));
  filters.push(`[${music}:a]atrim=0:${total},afade=t=in:d=0.3,afade=t=out:st=${total - 1}:d=1[a]`);

  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "6M", "-bufsize", "12M", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-t", String(total),
    f("reel.mp4"),
  );
  await run(args);

  return { video: await readFile(f("reel.mp4")), cover: await coverImage(i), seconds: total };
}

/** An upright JPEG, long side at most `side` px. Null for a file that can't be read (an iPhone HEIC, a broken upload). */
export async function readPhoto(bytes: Buffer, side = 2160): Promise<Buffer | null> {
  try {
    return await sharp(bytes)
      .autoOrient()
      .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch {
    return null;
  }
}
