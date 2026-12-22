// Shows which seconds differ between two versions of a video, to confirm that an
// edit changed only what was asked for.
//
//   node scripts/compare.mjs old.mp4 new.mp4
import { spawnSync } from "node:child_process";

const FPS = 30;
const SAME = 40; // frames above this similarity (PSNR, in dB) differ only by compression

const [before, after] = process.argv.slice(2);
if (!before || !after) {
  console.error("Usage: compare.mjs old.mp4 new.mp4");
  process.exit(2);
}
const result = spawnSync(process.env.FFMPEG ?? "ffmpeg", [
  "-v", "error", "-i", before, "-i", after,
  "-lavfi", "[0:v][1:v]psnr=stats_file=-:shortest=1", "-f", "null", "-",
], { encoding: "utf8", maxBuffer: 1 << 28 });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(result.stderr);

const ranges = [];
let frames = 0;
for (const [, n, psnr] of result.stdout.matchAll(/n:(\d+).*?psnr_avg:(\S+)/g)) {
  frames++;
  if (psnr === "inf" || Number(psnr) >= SAME) continue;
  const t = (Number(n) - 1) / FPS, last = ranges.at(-1);
  if (last && t - last[1] < 0.5) last[1] = t;
  else ranges.push([t, t]);
}
if (!frames) throw new Error("No frames were compared.");
console.log(`Compared ${frames} frames.`);
console.log(ranges.length
  ? `Changed: ${ranges.map(([a, b]) => `${a.toFixed(1)}s to ${b.toFixed(1)}s`).join(", ")}`
  : "No visible changes.");
