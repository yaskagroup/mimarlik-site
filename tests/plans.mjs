import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { houses, plans, source } from "../src/plans.js";
import { route } from "../src/path.js";
assert.deepEqual(
  [
    [0, 1, 2],
    [0, 1, 2],
    [0, 1, 2, 3],
  ].map((levels, i) => levels.map((f) => source(i, f))),
  [
    [128, 28, 28],
    [127, 27, 27],
    [130, 30, 30, 29],
  ],
);
const { views } = JSON.parse(
  readFileSync(new URL("../data/floors.json", import.meta.url), "utf8"),
);
for (const { key, floors } of houses) {
  assert.deepEqual(Object.keys(floors), Object.keys(views[0].p[key]));
  for (const id of Object.values(floors))
    if (id !== null) assert.ok(plans[id]?.units.length);
}
assert.equal(source(0, 3), null);
const floors = houses.flatMap((h) => Object.values(h.floors));
const apartments = floors.flatMap((id) => plans[id].units);
const spaces = apartments.flatMap((unit) => Object.keys(unit));
assert.deepEqual(
  [floors.length, apartments.length, spaces.length],
  [10, 28, 188],
);
assert.equal(floors.filter((id) => plans[id].draft).length, 5);
console.log(
  floors.length +
    " floors, " +
    apartments.length +
    " apartments, " +
    spaces.length +
    " mapped areas (excluding shared stairs)",
);
let routes = 0;
for (const [id, plan] of Object.entries(plans)) {
  const flat = { plan };
  for (const [n, unit] of plan.units.entries()) {
    const shots = Object.entries({ ...unit, stairs: plan.stairs });
    for (const [room, [, , , x, z]] of shots) {
      assert.ok(Number.isFinite(x) && Number.isFinite(z));
      for (const [next, [, , , u, v]] of shots) {
        if (room === next) continue;
        assert.ok(
          route(flat, [x, z], [u, v]),
          [id, n + 1, room, next].join(" "),
        );
        assert.ok(
          flat.grid[Math.round(z * 5) * 150 + Math.round(x * 5)],
          "camera inside wall " + room,
        );
        routes++;
      }
    }
  }
}
console.log(routes + " directed routes checked");

// Some seat parts are mirrored in the MAX scene. Test the exported winding
// so single-sided upholstery does not disappear from the outside.
const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
const { Vector3 } = await import("three");
const asset = readFileSync(
  new URL("../media/models/interior-sofa.glb", import.meta.url),
);
const { scene } = await new GLTFLoader().parseAsync(
  asset.buffer.slice(asset.byteOffset, asset.byteOffset + asset.byteLength),
  "",
);
for (const name of [
  "seat018",
  "seat026",
  "back019",
  "back023",
  "pillow062",
  "pillow063",
]) {
  const geo = scene.getObjectByName(name).geometry;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const points = geo.attributes.position,
    indices = geo.index.array;
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    a.fromBufferAttribute(points, indices[i]);
    b.fromBufferAttribute(points, indices[i + 1]);
    c.fromBufferAttribute(points, indices[i + 2]);
    volume += a.dot(b.cross(c)) / 6;
  }
  assert.ok(volume > 0.01, name + " faces inward or has collapsed");
}

import { zones, contains } from "../src/zones.js";
for (const [id, plan] of Object.entries(plans)) {
  if (plan.section)
    assert.ok(readFileSync("media/schnitt-" + plan.section + ".svg").length);
  const areas = zones(id);
  for (const [i, unit] of plan.units.entries()) {
    for (const [room, [x, z]] of Object.entries({
      ...unit,
      stairs: plan.stairs,
    })) {
      const matches = areas.filter((a) => contains(a.points, x, z));
      assert.equal(matches.length, 1, id + " " + room + " " + i);
      assert.equal(matches[0].room, room);
      assert.equal(matches[0].unit ?? i + 1, i + 1);
    }
  }
}

import { filmZones } from "../src/film-zones.js";
import anchors from "../data/anchors.json" with { type: "json" };
import film from "../data/film.json" with { type: "json" };
const landmarks = {
  wohnen: "living",
  essen: "dining",
  kueche: "kitchen",
  bad: "bath",
  schlafen: "bed",
  terrasse: "deck",
  dachgarten: "garden",
};
const rooms = new Set([...Object.keys(plans[29].units[0]), "stairs"]);
for (let f = 732; f < 1134; f++) {
  const t = f / 60;
  const areas = filmZones(t);
  assert.deepEqual(new Set(areas.map((a) => a.id)), rooms);
  for (const { points } of areas) {
    assert.ok(points.flat().every(Number.isFinite));
    const area = points.reduce((sum, [x, y], i) => {
      const [u, v] = points[(i + 1) % points.length];
      return sum + x * v - y * u;
    }, 0);
    assert.ok(Math.abs(area) > 1);
  }
  const clip = film.clips.findLast((c) => c.start <= t);
  for (const [name, id] of Object.entries(landmarks)) {
    const [x, y] = anchors[clip.key][name][Math.round((t - clip.start) * 60)];
    // SVG hit-testing uses the last matching path in paint order.
    const hit = areas.findLast((a) =>
      contains(a.points.flat(), x * 960, y * 540),
    );
    assert.equal(hit?.id, id, "frame " + f + " " + name);
  }
}
console.log("402 frames checked against seven tracked room landmarks");
const chair = readFileSync("media/models/walnut-chair.glb");
const { scene: chairScene } = await new GLTFLoader().parseAsync(
  chair.buffer.slice(chair.byteOffset, chair.byteOffset + chair.byteLength),
  "",
);
const finishes = new Set();
chairScene.traverse((m) => {
  if (m.isMesh) finishes.add(m.material.name);
});
for (const name of ["Linen", "Walnut", "Brass"])
  assert.ok(finishes.has(name), name);
const { Box3 } = await import("three");
const height = new Box3().setFromObject(chairScene).getSize(new Vector3()).y;
assert.ok(height > 0.76 && height < 0.83, height);
