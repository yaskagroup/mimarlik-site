import { plans } from "../src/plans.js";
plans[30].units[1].living.splice(0, 3, 13.59, 12.32, 2);
plans[30].units[1].dining.splice(0, 3, 16.22, 11.5, 1);
import * as T from "three";
import { apartment } from "../src/apartment.js";
import fs from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
globalThis.self = globalThis;
T.TextureLoader.prototype.load = function (path, done) {
  const t = new T.Texture();
  t.name = path;
  queueMicrotask(() => done?.(t));
  return t;
};
GLTFLoader.prototype.loadAsync = async function (path) {
  let b = fs.readFileSync(path);
  return this.parseAsync(
    b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    "",
  );
};
(async () => {
  const a = apartment(new T.Scene(), Number(process.argv[2]), () => {});
  console.log(
    (await a.ready)
      .filter((r) => r.status === "rejected")
      .map((r) => String(r.reason)),
  );
  a.upper.visible = a.ceiling.visible = false;
  a.model.updateMatrixWorld(true);
  let entries = [],
    fd = fs.openSync("/tmp/yaska-film/mesh.bin", "w");
  a.model.traverseVisible((o) => {
    if (!o.isMesh || !o.material.color || o.material.opacity < 0.45) return;
    let m = o.material;
    for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
      let matrix = new T.Matrix4();
      if (o.isInstancedMesh) o.getMatrixAt(i, matrix);
      let g = o.geometry
        .clone()
        .applyMatrix4(matrix.premultiply(o.matrixWorld));
      let p = g.attributes.position,
        uv = g.attributes.uv;
      let idx = g.index
        ? new Uint32Array(g.index.array)
        : Uint32Array.from({ length: p.count }, (_, k) => k);
      let uvs = new Float32Array(p.count * 2),
        v = new Float32Array(p.count * 3);
      for (let j = 0; j < p.count; j++) {
        v.set([p.getX(j), -p.getZ(j), p.getY(j)], j * 3);
        if (uv) uvs.set([uv.getX(j), uv.getY(j)], j * 2);
      }
      for (const array of [v, uvs, idx]) fs.writeSync(fd, array);
      entries.push([
        p.count,
        idx.length,
        m.color.toArray(),
        m.map?.name || "",
        m.roughness ?? 0.65,
        m.metalness ?? 0,
      ]);
    }
  });
  fs.closeSync(fd);
  fs.writeFileSync("/tmp/yaska-film/mesh.json", JSON.stringify(entries));
  console.log(entries.length);
})();
