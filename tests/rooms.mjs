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

const fps = (path) => (/\/rooms\/[12]/.test(path) ? 24 : 60);
const movies = new Map();
const previews = new Set();
for (const h of houses)
  for (const [floor, plan] of Object.values(h.floors).entries()) {
    const units = section(plan).units;
    assert.equal(units.length, plans[plan].units.length);
    if (plan === 29) {
      assert.deepEqual(apartmentRooms(plan, 1), []);
      assert.equal(roomTake(plan, 1, "living"), undefined);
      continue;
    }
    assert(existsSync(modelURL(plan).split("?")[0]));
    units.forEach((areas, i) => {
      const keys = apartmentRooms(plan, i + 1);
      assert.deepEqual(keys, Object.keys(areas));
      assert(keys.includes("living"));
      const movie = modelMovie(plan, i + 1);
      assert.match(movie, /^media\/source\/tour-[012]-[1-4]\.mp4$/);
      for (const k of keys) {
        const preview = thumbnail(plan, i + 1, k, floor).match(
          /src="([^"]+)"/,
        )?.[1];
        assert(preview && existsSync(preview.split("?")[0]), preview);
        previews.add(preview);
        assert.equal(roomTake(plan, i + 1, k, true), movie);
        const interior = interiorMovie(plan, i + 1, k, floor);
        assert.equal(roomTake(plan, i + 1, k, false, floor), interior);
        assert.match(
          interior,
          /^media\/source\/rooms\/[012][1-4]-[a-z0-9]+(-[0-2])?\.mp4$/,
        );
        assert.equal(
          preview.split("?")[0],
          interior.replace("/rooms/", "/previews/").replace(".mp4", ".webp"),
        );
        if (/-[012]\.mp4$/.test(interior))
          assert(interior.endsWith(`-${floor}.mp4`));
        movies.set(interior, roomSeconds(k, plan, i + 1) * fps(interior));
        assert(camera(plan, i + 1, k).every((v) => v > 0 && v < 500));
      }
      for (const k of ["stairs", "balcony", "deck", "garden", "bogus"])
        assert.equal(roomTake(plan, i + 1, k), undefined);
      movies.set(movie, keys.length * segment * 60);

      keys.forEach((key, index) => {
        const range = shotRange(keys, index, false, plan, i + 1);
        assert.equal(range.start, 0);
        assert.equal(shotRange(keys, index, true).start, index * segment);

        assert.equal(range.end, roomSeconds(key, plan, i + 1));
      });
    });
  }
assert.deepEqual(shotRange(apartmentRooms(128, 3), 5), {
  start: 0,
  seconds: 4,
  end: 4,
});
assert.equal(
  roomTake(128, 3, "dining", false, 1),
  "media/source/rooms/03-dining-1.mp4",
);
assert.deepEqual(apartmentRooms(128, 3).slice(0, 4), [
  "hall",
  "kitchen",
  "dining",
  "living",
]);
assert.equal(roomSeconds("dining", 128, 3), 5);
assert.equal(movies.size, 94);
assert.equal(previews.size, 85);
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
  assert.equal(meta, "1920,1080," + fps(movie) + "/1," + frames, movie);
}
assert.equal(roomTake(128, 3, "living"), "media/source/rooms/03-living-0.mp4");
console.log(
  "85 indoor videos and corresponding previews covering 49 rooms and 9 overhead tours verified",
);
