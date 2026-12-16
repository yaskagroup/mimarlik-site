import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  globalTime,
  localTime,
  streamAt,
  masterFrames,
  followFrames,
  join,
  leadFrames,
  roomsAt,
  walkFrames,
  duration,
} from "../src/timeline.js";
const base = "media/sections/";
const forward = base + "tour.mp4",
  reverse = base + "tour-reverse.mp4";
for (const file of [forward, reverse]) {
  const fields = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height,r_frame_rate,nb_frames",
      "-of",
      "json",
      file,
    ]),
  ).streams[0];
  assert.deepEqual(
    fields,
    {
      width: 1920,
      height: 1080,
      r_frame_rate: "60/1",
      nb_frames: String(followFrames),
    },
    file,
  );
}
assert.equal(duration, 81.4);
assert.equal(join, 39);
for (let i = 0; i < masterFrames + followFrames - 1; i++) {
  const t = i / 60;
  for (const dir of [-1, 1]) {
    const part = streamAt(t, dir);
    assert.equal(part.second, t === join ? dir === 1 : t > join);
    const local = localTime(t, part);
    assert(
      local >= part.preroll &&
        local - part.preroll < (part.second ? followFrames : masterFrames) / 60,
    );
    assert(Math.abs(globalTime(local, part) - t) < 1e-8);
  }
}
function frame(file, n) {
  return execFileSync("ffmpeg", [
    "-v",
    "error",
    ...(n ? ["-ss", (n / 60).toFixed(6)] : []),
    "-i",
    file,
    "-frames:v",
    "1",
    "-vf",
    "scale=96:54,format=gray",
    "-f",
    "rawvideo",
    "-",
  ]);
}
function match(a, b, where) {
  assert.equal(a.length, 96 * 54, where);
  assert.equal(b.length, a.length, where);
  const delta = a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  assert(delta < 4, where + " mean difference " + delta);
}
match(
  frame("media/walk-1080.mp4", masterFrames - 1),
  frame(forward, 0),
  "opening seam",
);
match(
  frame(forward, followFrames - 1),
  frame("media/arrival.webp", 0),
  "final menu",
);
for (const n of [
  0,
  70,
  170,
  288,
  2075,
  2091,
  2104,
  ...Object.values(roomsAt).map((t) => Math.round(t * 60)),
  leadFrames + walkFrames,
  followFrames - 100,
  followFrames - 1,
]) {
  match(
    frame(forward, n),
    frame(reverse, followFrames - 1 - n),
    "reverse frame " + n,
  );
}
match(
  frame("media/walk-1080-reverse.mp4", 664),
  frame(forward, 0),
  "reverse window",
);
for (const seam of [leadFrames, leadFrames + walkFrames]) {
  for (const n of [seam - 1, seam + 1]) {
    const a = frame(forward, seam),
      b = frame(forward, n);
    const d = a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
    console.log("seam", n, d);
    assert(d < 11, "camera jump " + n);
  }
}
console.log(
  "1080p60 forward and reverse, window, doorway, room cues, terrace and facade verified.",
);

// Sample the horizon above the railing. The old vacant strip averaged
// under 1 luma step horizontally. The new trees and roofs average over 10.
for (const file of [forward, reverse]) {
  for (const time of [35.8, 36.2, 36.8, 37.3, 37.8]) {
    const n = Math.round(time * 60);
    const pixels = frame(file, file === forward ? n : followFrames - 1 - n);
    let detail = 0;
    for (let y = 18; y < 24; y++)
      for (let x = 22; x < 74; x++) {
        const i = y * 96 + x;
        detail += Math.abs(pixels[i + 1] - pixels[i]);
      }
    assert(detail / (6 * 52) > 5, "Empty horizon at " + time + " in " + file);
  }
}
