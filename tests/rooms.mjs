import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { houses, plans } from "../src/plans.js";
import {
  section,
  camera,
  modelMovie,
  modelURL,
  segment,
  roomSeconds,
  shotRange,
  interiorMovie,
  thumbnail,
} from "../src/sections.js";

import { apartmentRooms, roomTake } from "../src/rooms.js";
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

const movies = new Map();
const previews = new Set();
for (const h of houses)
  for (const plan of Object.values(h.floors)) {
    const units = section(plan).units;
    assert.equal(units.length, plans[plan].units.length);
    if (plan === 29) {
      assert.deepEqual(apartmentRooms(plan, 1), []);
      assert.equal(roomTake(plan, 1, "living"), undefined);
      continue;
    }
    assert(existsSync(modelURL(plan)));
    units.forEach((areas, i) => {
      const keys = apartmentRooms(plan, i + 1);
      assert.deepEqual(keys, Object.keys(areas));
      assert(keys.includes("living"));
      const movie = modelMovie(plan, i + 1),
        interior = interiorMovie(plan, i + 1);
      assert.equal(interior, movie.replace("tour-", "interior-"));
      assert.match(movie, /^media\/source\/tour-[012]-[1-4]\.mp4$/);
      for (const k of keys) {
        const preview = thumbnail(plan, i + 1, k).match(/src="([^"]+)"/)?.[1];
        assert(preview && existsSync(preview.split("?")[0]), preview);
        previews.add(preview);
        assert.equal(roomTake(plan, i + 1, k, true), movie);
        assert.equal(roomTake(plan, i + 1, k), interior);
        assert(camera(plan, i + 1, k).every((v) => v > 0 && v < 500));
      }
      for (const k of ["stairs", "balcony", "deck", "garden", "bogus"])
        assert.equal(roomTake(plan, i + 1, k), undefined);
      movies.set(movie, keys.length * segment * 60);
      let cursor = 0;
      keys.forEach((key, index) => {
        const range = shotRange(keys, index);
        assert.equal(range.start, cursor);
        assert.equal(shotRange(keys, index, true).start, index * segment);
        cursor += roomSeconds(key);
        assert.equal(range.end, cursor);
      });
      movies.set(interior, cursor * 24);
    });
  }
assert.deepEqual(shotRange(apartmentRooms(128, 3), 5), {
  start: 19, seconds: 4, end: 23,
});
assert.equal(movies.size, 18);
assert.equal(previews.size, 49);
for (const [movie, frames] of movies) {
  const meta = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height,r_frame_rate,nb_frames",
      "-of",
      "csv=p=0",
      movie,
    ],
    { encoding: "utf8" },
  ).trim();
  assert.equal(
    meta,
    "1920,1080," + (movie.includes("interior-") ? 24 : 60) + "/1," + frames,
    movie,
  );
}
assert.equal(roomTake(128, 3, "living"), "media/source/interior-0-3.mp4");
console.log(
  "9 interior and 9 overhead tours verified, no substitute views or missing room stops",
);
