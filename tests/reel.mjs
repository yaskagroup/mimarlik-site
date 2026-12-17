import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, openSync, closeSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import times from "../media/timing.json" with { type: "json" };
import { filmZones } from "../src/film-zones.js";

// The superseded reverse master is too large to include in Pages.
let reversePath = "media/walk-1080-reverse.mp4";
if (!existsSync(reversePath)) {
  const dir = mkdtempSync(join(tmpdir(), "reel-test-"));
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  const archived = "74c313e:" + reversePath;
  reversePath = join(dir, "reverse.mp4");
  const fd = openSync(reversePath, "wx");
  try {
    execFileSync("git", ["show", archived], {
      stdio: ["ignore", fd, "inherit"],
    });
  } finally {
    closeSync(fd);
  }
}
assert.equal(times[0], 0);
assert.equal(times.at(-1), 2682);
let tracked = 0;
times.forEach((f, i) => {
  if (i > 0) assert.ok(f > times[i - 1], "Time reversal at frame " + i);
  if (f >= 12.29 * 60 && f < 1134) {
    const zones = filmZones(f / 60);
    assert.equal(zones.length, 9);
    for (const zone of zones)
      assert.ok(zone.points.flat().every(Number.isFinite));
    tracked++;
  }
});
console.log(tracked + " output frames with room tracking");
for (const file of ["media/walk-1080.mp4", reversePath]) {
  const {
    streams: [stream],
  } = JSON.parse(
    execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,r_frame_rate,nb_frames",
        "-of",
        "json",
        file,
      ],
      { encoding: "utf8" },
    ),
  );
  assert.deepEqual(stream, {
    width: 1920,
    height: 1080,
    r_frame_rate: "60/1",
    nb_frames: String(times.length),
  });
  console.log(file, stream);
}
// A single mismatched endpoint can produce a flash even at the correct fps.
// Check both sides of the Higgsfield moves in display order.
const joins = [
  [372, 358.4216],
  [636, 555.3402],
  [876, 736.9034],
  [1248, 1143.6677],
  [1488, 1216.7745],
  [2770, 2490],
];
assert.equal(times.length, 3005);
for (const [frame, source] of joins) assert.equal(times[frame], source);
function checkJoin(file, frame) {
  const bytes = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-ss",
    ((frame - 4) / 60).toFixed(6),
    "-i",
    file,
    "-frames:v",
    "9",
    "-vf",
    "scale=320:180:flags=area,format=gray",
    "-f",
    "rawvideo",
    "pipe:1",
  ]);
  const size = 320 * 180;
  assert.equal(bytes.length, 9 * size);
  let peak = 0;
  for (let i = size; i < bytes.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j++)
      sum += Math.abs(bytes[j] - bytes[j - size]);
    peak = Math.max(peak, sum / size);
  }
  console.log(file, frame, "peak luminance change", peak.toFixed(2));
  assert.ok(peak < 8, "Abrupt cut at " + frame + " in " + file);
}
for (const [frame] of joins) {
  checkJoin("media/walk-1080.mp4", frame);
  checkJoin(reversePath, times.length - 1 - frame);
}

// Detect short freezes between camera moves even when the file clock reads 60 fps.
function checkCadence(file, reverse) {
  const n = 160 * 90;
  const frames = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-ss",
      reverse ? "39.483333" : "6.216667",
      "-i",
      file,
      "-frames:v",
      "262",
      "-vf",
      "scale=160:90:flags=area,format=gray",
      "-f",
      "rawvideo",
      "pipe:1",
    ],
    { maxBuffer: n * 265 },
  );
  assert.equal(frames.length, n * 262);
  const motion = [];
  for (let i = n; i < frames.length; i += n) {
    let sum = 0;
    for (let j = i; j < i + n; j++) sum += Math.abs(frames[j] - frames[j - n]);
    motion.push(sum / n);
  }
  for (let i = 5; i < motion.length - 5; i++) {
    const median = motion.slice(i - 4, i + 5).sort((a, b) => a - b)[4];
    assert.ok(
      motion[i] > 0.38 * median,
      "Terrace hold at " + i + " in " + file,
    );
  }
  console.log(file, "terrace cadence passed");
}
checkCadence("media/walk-1080.mp4", false);
checkCadence(reversePath, true);

// The old master flashed a band of sunlight across a stationary wall.
// Sample the same patch of plaster, away from both moving door frames.
function checkLighting(file, reverse) {
  function sample(frame) {
    const i = reverse ? times.length - 1 - frame : frame;
    const pixels = execFileSync("ffmpeg", [
      "-v",
      "error",
      "-ss",
      (i / 60).toFixed(6),
      "-i",
      file,
      "-frames:v",
      "1",
      "-vf",
      "scale=512:288:flags=area,format=gray",
      "-f",
      "rawvideo",
      "pipe:1",
    ]);
    assert.equal(pixels.length, 512 * 288);
    return (x, y, w, h) => {
      let sum = 0;
      for (let row = y; row < y + h; row++)
        for (let col = x; col < x + w; col++) sum += pixels[row * 512 + col];
      return sum / (w * h);
    };
  }
  const cabinet = sample(1500);
  const contrast = cabinet(350, 183, 20, 7) - cabinet(387, 183, 20, 7);
  const before = sample(1818)(140, 200, 55, 52);
  const after = sample(1866)(140, 200, 55, 52);
  console.log(
    file,
    "cabinet contrast",
    contrast.toFixed(1),
    "wall change",
    (after - before).toFixed(1),
  );
  assert.ok(Math.abs(contrast) < 55, "Kitchen glare in " + file);
  assert.ok(Math.abs(after - before) < 40, "Hallway flash in " + file);
}
checkLighting("media/walk-1080.mp4", false);
checkLighting(reversePath, true);

// The previous master eased to an almost complete stop on BOTH sides of
// the aerial join. Check motion through it, not just the absence of a cut.
function checkOrbit(file, frame) {
  const n = 320 * 180;
  const bytes = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-ss",
      ((frame - 30) / 60).toFixed(6),
      "-i",
      file,
      "-frames:v",
      "61",
      "-vf",
      "scale=320:180:flags=area,format=gray",
      "-f",
      "rawvideo",
      "pipe:1",
    ],
    { maxBuffer: 62 * n },
  );
  assert.equal(bytes.length, 61 * n);
  const d = [];
  for (let i = n; i < bytes.length; i += n) {
    let s = 0;
    for (let k = i; k < i + n; k++) s += Math.abs(bytes[k] - bytes[k - n]);
    d.push(s / n);
  }
  const sorted = d.toSorted((a, b) => a - b);
  const middle = d.slice(26, 34).reduce((a, b) => a + b) / 8;
  console.log(
    file,
    "orbit motion at join / median",
    (middle / sorted[30]).toFixed(2),
  );
  assert.ok(
    middle > 0.66 * sorted[30] && sorted[0] > 0.45 * sorted[30],
    "Unexpected hold at the aerial join",
  );
}
checkOrbit("media/walk-1080.mp4", 2770);
checkOrbit(reversePath, times.length - 1 - 2770);

// The orbit must retain its original studio backdrop in both directions.
// Inspect the upper left throughout the rotating plan, including the return.
for (const [file, reverse] of [
  ["media/walk-1080.mp4", false],
  [reversePath, true],
]) {
  const first = 876,
    last = 1162,
    count = last - first + 1;
  const strip = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-ss",
    String((reverse ? times.length - 1 - last : first) / 60),
    "-i",
    file,
    "-frames:v",
    String(count),
    "-vf",
    "crop=80:80:0:0,scale=1:1:flags=area,format=gray",
    "-f",
    "rawvideo",
    "-",
  ]);
  assert.equal(strip.length, count);
  assert(
    strip.every((v) => v > 75 && v < 102),
    "Missing studio background in " + file,
  );
}
