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
import { roomsAt } from "../src/timeline.js";
import { layout, roomTake } from "../src/rooms.js";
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
assert.equal(travelTarget(5, 5.6, 8), 6.08);
assert.ok(travelTarget(5, 5, 0.001) > 5);
const halfStep = playbackSpeed(1, 0.84, 1000 / 120);
assert.ok(
  Math.abs(
    playbackSpeed(1, halfStep, 1000 / 120) - playbackSpeed(1, 0.84, 1000 / 60),
  ) < 1e-9,
);
assert.ok(playbackSpeed(1, 0.84, 16, 1) < 1);
assert.ok(playbackSpeed(0.02, 1, 16) < 1);
const gesture = wheelGesture();
const wheel = (time, deltaY, extra = {}) =>
  gesture({ deltaY, deltaX: 0, deltaMode: 0, ...extra }, time, 740);
assert.equal(wheel(0, 30), 0);
assert.equal(wheel(10, 30), 1);
for (let i = 1; i < 20; i++)
  assert.equal(wheel(10 + i * 50, i === 18 ? -50 : 60), 0);
assert.equal(wheel(1200, -3, { deltaMode: 1 }), -1);
assert.equal(wheel(1500, -60, { deltaX: 130 }), 0);
assert.equal(wheel(1600, 100, { ctrlKey: true }), 0);
assert.equal(wheel(1800, 1, { deltaMode: 2 }), 1);
assert.equal(roomTake(128, 3, "bed", 0), "bed-ground");
assert.equal(roomTake(128, 3, "dining", 0), "room-dining");
assert.equal(roomTake(28, 3, "dining", 1), "dining-og1");
assert.equal(roomTake(28, 3, "dining", 2), "dining-og2");
assert.equal(roomTake(29, 1, "dining", 3), "dining-dg");
assert.equal(roomTake(28, 3, "dining", 0), undefined);
assert.equal(roomTake(128, 3, "dining", 2), undefined);
assert.equal(roomTake(29, 1, "dining", 2), undefined);
const set = new Set();
const walks = new Set();
const living = [new Set(), new Set(), new Set()];
let checked = 0;
for (const [h, house] of houses.entries()) {
  for (const [f, [key, plan]] of Object.entries(house.floors).entries()) {
    const film = floorFilm(h, f);
    assert.equal(film, `approach-${house.key}-${key}`);
    set.add(film);
    const base = "media/rooms/" + film;
    assert.ok(existsSync(base + ".webp"));
    const probe = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "stream=width,height,r_frame_rate,nb_frames",
        "-of",
        "csv=p=0",
        base + ".mp4",
      ],
      { encoding: "utf8" },
    );
    assert.equal(probe.trim(), "1920,1080,60/1,180");
    for (let u = 1; u <= plans[plan].units.length; u++) {
      checked++;
      assert.deepEqual(selection(h, f, u), { house: h, floor: f, unit: u });
      const [first, ...route] = itinerary(h, f, u);
      assert.equal(first, "floor");
      assert.ok(layout(plan, u).detail);
      if (f < 3 && u === 1) living[f].add(roomTake(plan, u, "living", f));
      walks.add(route.map((room) => roomTake(plan, u, room, f)).join("/"));
      for (const room of route) {
        const clip = roomTake(plan, u, room, f);
        assert.ok(clip);
        if (f === 2) assert.notEqual(clip, roomTake(plan, u, room, 1));
        if (f === 1 && room !== "balcony")
          assert.notEqual(clip, roomTake(house.floors.eg, u, room, 0));
        if (f > 0)
          assert.ok(
            ![
              "room-dining",
              "room-kitchen",
              "hall-eg",
              "living-eg",
              "bed-ground",
            ].includes(clip),
          );
      }
      if (plan === 29)
        assert.ok(
          route.every((r, i) => !i || roomsAt[r] > roomsAt[route[i - 1]]),
        );
      else {
        assert.equal(route[0], "hall");
        assert.equal(
          route.includes("balcony"),
          !!plans[plan].units[u - 1].balcony && f > 0,
        );
        assert.ok(!route.some((r) => ["stairs", "deck", "garden"].includes(r)));
      }
    }
  }
}
assert.equal(set.size, 10);
assert.deepEqual(
  living.map((s) => s.size),
  [3, 3, 3],
);
assert.equal(walks.size, 28);
assert.equal(checked, 28);
console.log(
  "10 distinct facade films, 28 apartment itineraries, wheel momentum and reversal passed",
);
