import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  floorFilm,
  itinerary,
  selection,
  wheelGesture,
} from "../src/navigation.js";
import { houses, plans } from "../src/plans.js";

import { apartmentRooms } from "../src/rooms.js";
import { openingTime, travelTarget, playbackSpeed } from "../src/motion.js";
assert.equal(
  execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "stream=width,height,r_frame_rate,nb_frames",
      "-of",
      "csv=p=0",
      "media/opening.mp4",
    ],
    { encoding: "utf8" },
  ).trim(),
  "1920,1080,60/1,384",
);
assert.equal(openingTime(0), 0);
assert.equal(openingTime(3.2), 34 / 60);
assert.equal(openingTime(6.4), 0);
assert.ok(Math.abs(openingTime(1.6) - openingTime(4.8)) < 1e-9);
assert.equal(travelTarget(5, 6, -0.3), 4.7);
assert.equal(travelTarget(5, 5.6, 8), 8.2);
assert.ok(travelTarget(5, 5, 0.001) > 5);
const halfStep = playbackSpeed(1, 0.84, 1000 / 120);
assert.ok(
  Math.abs(
    playbackSpeed(1, halfStep, 1000 / 120) - playbackSpeed(1, 0.84, 1000 / 60),
  ) < 1e-9,
);
assert.ok(playbackSpeed(1, 0.84, 16, 1) < 1);
assert.ok(playbackSpeed(0.02, 1, 16) < 1);
let rate = 1.2;
for (let i = 0; i < 10; i++) rate = playbackSpeed(2, rate, 1000 / 60);
assert.ok(rate > 3.5 && rate <= 3.8);
assert.ok(playbackSpeed(0.1, rate, 16) < rate);
assert.equal(travelTarget(8, 10, -1), 7);
const gesture = wheelGesture();
const wheel = (time, deltaY, extra = {}) =>
  gesture({ deltaY, deltaX: 0, deltaMode: 0, ...extra }, time, 740);
assert.equal(wheel(0, 30), 0);
assert.equal(wheel(10, 30), 1);

for (let i = 1; i < 11; i++) assert.equal(wheel(10 + i * 50, 60), 0);
assert.equal(wheel(560, 60), 1);
assert.equal(wheel(590, -48), 0);
assert.equal(wheel(700, -48), -1);
assert.equal(wheel(1200, -3, { deltaMode: 1 }), -1);
assert.equal(wheel(1500, -60, { deltaX: 130 }), 0);
assert.equal(wheel(1600, 100, { ctrlKey: true }), 0);
assert.equal(wheel(1800, 1, { deltaMode: 2 }), 1);
const seen = new Set();
let checked = 0;
houses.forEach((h, i) =>
  Object.values(h.floors).forEach((plan, j) => {
    const shot = floorFilm(i, j);
    for (const ext of ["mp4", "webp"])
      assert.ok(existsSync("media/rooms/" + shot + "." + ext));
    const dimensions = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "stream=width,height,r_frame_rate,nb_frames",
        "-of",
        "csv=p=0",
        "media/rooms/" + shot + ".mp4",
      ],
      { encoding: "utf8" },
    ).trim();
    assert.equal(dimensions, "1920,1080,30/1,90", shot);
    seen.add(shot);
    plans[plan].units.forEach((_, k) => {
      const unit = k + 1;
      assert.deepEqual(selection(i, j, unit), { house: i, floor: j, unit });
      const rooms = apartmentRooms(plan, unit);
      assert.deepEqual(itinerary(i, j, unit), ["floor", ...rooms]);
      assert.equal(rooms.length === 0, plan === 29);
      checked++;
    });
  }),
);
assert.equal(seen.size, 10);
assert.equal(checked, 28);
console.log(
  "10 exterior films and 28 selections, trackpad momentum and reversal passed",
);
