import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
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
