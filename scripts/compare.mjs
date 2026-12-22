// Shows which seconds look different between two versions of a video, to confirm
// that an edit changed only what was asked for. It doesn't compare
// sound, and can miss very slight color changes.
//
//   node scripts/compare.mjs old.mp4 new.mp4
import { spawnSync } from "node:child_process";

const FPS = 30;
// Each frame is compared in 16x16 pixel blocks, so a single changed digit counts.
// Blocks that differ by this much or less (out of 255) are only compression noise.
const NOISE = 12;

const [before, after] = process.argv.slice(2);
if (!before || !after) {
  console.error("Usage: compare.mjs old.mp4 new.mp4");
  process.exit(2);
}
function ffmpeg(...args) {
  const result = spawnSync(process.env.FFMPEG ?? "ffmpeg", ["-v", "error", ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout;
}
const countFrames = (file) =>
  ffmpeg("-i", file, "-map", "0:v:0", "-c", "copy", "-f", "framecrc", "-").match(/^\d/gm)?.length ?? 0;

const lengths = [countFrames(before), countFrames(after)];
const stats = ffmpeg("-i", before, "-i", after, "-lavfi",
  "[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]blend=all_mode=difference:shortest=1," +
  "scale=iw/16:ih/16:flags=area,format=gray,signalstats,metadata=print:key=lavfi.signalstats.YMAX:file=-",
  "-f", "null", "-");

const ranges = [];
const differences = [...stats.matchAll(/YMAX=(\d+)/g)].map((match) => Number(match[1]));
if (!differences.length) throw new Error("No frames were compared.");
differences.forEach((difference, frame) => {
  if (difference <= NOISE) return;
  const t = frame / FPS, last = ranges.at(-1);
  if (last && t - last[1] < 0.5) last[1] = t;
  else ranges.push([t, t]);
});
console.log(`Compared ${differences.length} frames.`);
if (lengths[0] !== lengths[1]) {
  console.log(`Length changed: ${lengths.map((n) => `${(n / FPS).toFixed(1)}s`).join(" to ")}`);
}
console.log(ranges.length
  ? `Changed: ${ranges.map(([a, b]) => `${a.toFixed(1)}s to ${b.toFixed(1)}s`).join(", ")}`
  : "No visible changes in the frames compared.");
