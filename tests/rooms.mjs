import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { houses, plans } from "../src/plans.js";
import { section } from "../src/sections.js";
import { zones } from "../src/zones.js";
import {
  apartmentRooms,
  indoorTour,
  roomTake,
  roomTakes,
} from "../src/rooms.js";
import { build } from "esbuild";
const result = await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  write: false,
  metafile: true,
  outfile: "assets/tour.js",
  loader: { ".woff2": "file" },
});
const models = Object.keys(result.metafile.inputs).filter((name) =>
  /three\/|src\/(apartment|viewer)\.js/.test(name),
);
assert.deepEqual(
  models,
  [],
  "Do not reintroduce the WebGL viewer in the film app",
);
let units = 0,
  buttons = 0;
const keys = new Set();
for (const h of houses)
  for (const [floor, id] of Object.values(h.floors).entries()) {
    for (const [idx, unit] of plans[id].units.entries()) {
      units++;
      const list = [...Object.keys(unit), ...(id === 29 ? ["stairs"] : [])];
      const number = idx + 1;
      assert.deepEqual(
        apartmentRooms(id, number),
        id === 29 ? ["stairs", ...Object.keys(unit)] : Object.keys(unit),
      );
      const tour = indoorTour(id, number);
      assert.deepEqual(
        tour.slice().sort(),
        Object.keys(unit)
          .filter((k) => !["balcony", "deck", "garden"].includes(k))
          .sort(),
      );
      for (const exterior of ["stairs", "deck", "garden", "balcony"]) {
        if (
          !list.includes(exterior) ||
          (exterior === "balcony" && plans[id].ground)
        )
          assert.deepEqual(roomTakes(id, number, exterior, floor), []);
      }
      const view = section(id);
      assert.equal(view.units.length, plans[id].units.length);
      assert.deepEqual(
        Object.keys(view.units[idx]).sort(),
        Object.keys(unit).sort(),
      );
      assert.ok(
        existsSync(
          "media/kat-" + (id % 100) + (id % 100 === 30 ? ".webp" : ".jpg"),
        ),
      );
      for (const region of Object.values(view.units[idx])) {
        const coords = region.split(/[ ,]/).map(Number);
        assert.ok(
          coords.length >= 6 &&
            !(coords.length % 2) &&
            coords.every((v) => Number.isFinite(v) && v >= 0 && v <= 600),
        );
      }
      const shots = list.map((room) => {
        const takes = roomTakes(id, number, room, floor);
        if (plans[id].ground && room === "balcony") assert.deepEqual(takes, []);
        else assert.ok(takes.length, room);
        if (id !== 29) {
          if (room === "balcony" && !plans[id].ground)
            assert.deepEqual(takes, [
              floor === 1 ? "room-balcony" : "balcony-og2",
            ]);
          else
            for (const clip of takes) {
              assert.match(
                clip,
                /^(room-(dining|bed2|kitchen|bath)|project-(bed|hall|bath)|bed-ground|(garten|mitte|strasse|line|passage|vanity|dining|kitchen|bed|main|hall)-(eg|og1|og2))$/,
              );
              const suffix = clip.match(/-(eg|og1|og2)$/);
              if (suffix) assert.equal(suffix[1], ["eg", "og1", "og2"][floor]);
              else assert.equal(floor, clip.startsWith("project-") ? 2 : 0);
            }
        }
        return roomTake(id, number, room, floor);
      });
      assert.equal(
        new Set(shots).size,
        list.length,
        "Repeated room shot in " + id + " unit " + (idx + 1),
      );
      assert.deepEqual(
        zones(id)
          .filter((z) => (!z.unit && id === 29) || z.unit === idx + 1)
          .map((z) => z.room)
          .sort(),
        list.sort(),
      );
      list.forEach((room) =>
        roomTakes(id, idx + 1, room, floor).forEach((key) => keys.add(key)),
      );
      buttons += list.length;
    }
  }
assert.equal(units, 28);
assert.deepEqual(roomTakes(28, 1, "balcony", 1), []);
assert.deepEqual(roomTakes(28, 2, "balcony", 1), ["room-balcony"]);
assert.deepEqual(roomTakes(28, 3, "balcony", 1), []);
assert.deepEqual(roomTakes(28, 99, "living", 1), []);
for (const key of keys) {
  const base = "media/rooms/" + key;
  assert.ok(existsSync(base + ".webp"), key + " still missing");
  const {
    streams: [v],
  } = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-of",
      "json",
      "-show_entries",
      "stream=width,height,nb_frames,r_frame_rate",
      base + ".mp4",
    ]),
  );
  assert.deepEqual(
    v,
    { width: 1920, height: 1080, r_frame_rate: "60/1", nb_frames: "240" },
    key,
  );
}
console.log(
  units,
  "apartments,",
  buttons,
  "room and stair buttons,",
  keys.size,
  "individual clips, no WebGL imports",
);
