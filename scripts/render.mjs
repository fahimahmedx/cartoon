// Turns a story page into stills, a text report, or a finished video.
//
//   node scripts/render.mjs story.html --stills 1,4.5,9 [--out folder]
//   node scripts/render.mjs story.html --check
//   node scripts/render.mjs story.html --out video.mp4
//
// Needs Google Chrome, plus ffmpeg for video. Set CHROME_PATH or FFMPEG if they
// are not in the usual place.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { soundtrack } from "./sound.mjs";

const FPS = 30;
const SECONDS_PER_WORD = 0.3; // comfortable reading speed for a caption

const { values: options, positionals: [story] } = parseArgs({
  allowPositionals: true,
  options: { stills: { type: "string" }, check: { type: "boolean" }, out: { type: "string" } },
});
if (!story || !(options.stills || options.check || options.out)) {
  console.error("Usage: render.mjs story.html (--stills 1,2,3 [--out folder] | --check | --out video.mp4)");
  process.exit(2);
}

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${pathToFileURL(resolve(story)).href}?render`);
  const info = await page.evaluate(() => window.cartoon && {
    duration: window.cartoon.duration, score: window.cartoon.score, captions: window.cartoon.captions,
  });
  if (!info) throw new Error(`The story did not start: ${errors.join("; ") || "Toon.play() was never called"}`);

  if (options.stills) await stills(page, info, options.stills.split(","), options.out ?? "stills");
  else if (options.check) process.exitCode = await check(page, info);
  else await video(page, info, options.out);
} finally {
  await browser.close();
}

async function stills(page, { duration }, times, folder) {
  const invalid = times.filter((t) => !t.trim() || !(Number(t) >= 0 && Number(t) < duration));
  if (invalid.length) throw new Error(`Not a time between 0 and ${duration} seconds: "${invalid.join('", "')}"`);
  await mkdir(folder, { recursive: true });
  for (const t of times.map(Number)) {
    await page.evaluate((t) => window.cartoon.render(t), t);
    const path = join(folder, `${t}.png`);
    await page.screenshot({ path });
    console.log(path);
  }
}

/** Lists every word on screen, and finds text that is cut off and captions that are too quick to read. */
async function check(page, { duration, captions }) {
  const { texts, cutOff } = await page.evaluate((duration) => {
    const texts = new Map(), cutOff = new Map();
    for (let t = 0; t < duration; t += 0.1) {
      window.cartoon.render(t);
      for (const w of window.cartoon.written()) {
        if (!texts.has(w.text)) texts.set(w.text, t);
        const edge = w.left < 0 ? "left" : w.right > 1920 ? "right" : w.top < 0 ? "top" : w.bottom > 1080 ? "bottom" : null;
        if (edge && !cutOff.has(w.text)) cutOff.set(w.text, { t, edge });
      }
    }
    return { texts: [...texts], cutOff: [...cutOff] };
  }, duration);

  console.log("All text in the video, by first appearance:");
  for (const [text, t] of texts) console.log(`  ${t.toFixed(1).padStart(5)}s  ${text}`);
  const problems = cutOff.map(([text, { t, edge }]) => `cut off at the ${edge} at ${t.toFixed(1)}s: ${text}`);
  for (const { text, from, to } of captions) {
    const needed = text.split(/\s+/).length * SECONDS_PER_WORD;
    if (to - from < needed) {
      problems.push(`too quick to read (${(to - from).toFixed(1)}s, needs ${needed.toFixed(1)}s): ${text}`);
    }
  }
  console.log(problems.length ? `\nProblems:\n  ${problems.join("\n  ")}` : "\nNo problems found.");
  return problems.length ? 1 : 0;
}

async function video(page, { duration, score }, out) {
  const folder = await mkdtemp(join(tmpdir(), "cartoon-"));
  try {
    const music = join(folder, "music.wav");
    await writeFile(music, soundtrack(score, duration));
    const encoder = spawn(process.env.FFMPEG ?? "ffmpeg", [
      "-v", "error", "-y",
      "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", "-i", music,
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
      "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out,
    ], { stdio: ["pipe", "inherit", "inherit"] });
    const finished = once(encoder, "close"); // also rejects if ffmpeg cannot start
    finished.catch(() => {});
    encoder.stdin.on("error", () => {}); // ffmpeg's own exit is reported below

    const frames = Math.round(duration * FPS);
    for (let i = 0; i < frames && encoder.exitCode === null && encoder.signalCode === null; i++) {
      await page.evaluate((t) => window.cartoon.render(t), i / FPS);
      const png = await page.screenshot();
      if (!encoder.stdin.write(png)) await Promise.race([once(encoder.stdin, "drain").catch(() => {}), finished]);
    }
    encoder.stdin.end();
    const [code, signal] = await finished;
    if (code !== 0) throw new Error(`ffmpeg failed (${signal ?? `exit code ${code}`})`);
    console.log(`${out} (${duration}s)`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
