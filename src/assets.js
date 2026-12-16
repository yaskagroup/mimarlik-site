import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
// Keep one draw per finish across every chair on the floor.
function chairBatches(root) {
  const parts = new Map(),
    out = new T.Group();
  root.updateMatrixWorld();
  root.traverse((m) => {
    if (!m.isMesh) return;
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    const { position: p, normal: n } = g.attributes,
      uv = [];
    for (let i = 0; i < p.count; i++) {
      const side = Math.abs(n.getX(i)) > 0.7;
      uv.push(
        (side ? p.getZ(i) : p.getX(i)) * 2,
        (Math.abs(n.getY(i)) > 0.7 ? p.getZ(i) : p.getY(i)) * 2,
      );
    }
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    const name = m.material.name;
    if (!parts.has(name)) parts.set(name, { mat: m.material, list: [] });
    parts.get(name).list.push(g);
  });
  for (const { mat, list } of parts.values())
    out.add(new T.Mesh(mergeGeometries(list), mat));
  return out;
}
const assets = new Map(),
  loader = new GLTFLoader();
function load(name) {
  if (!assets.has(name))
    assets.set(
      name,
      loader
        .loadAsync("media/models/" + name + ".glb")
        .then((g) =>
          name === "walnut-chair" ? chairBatches(g.scene) : g.scene,
        ),
    );
  return assets.get(name);
}
export function furnish(model, refresh, pending) {
  // Collect placements synchronously. Each GLB primitive is drawn once per floor.
  const batches = new Map();
  return (name, x, z, height, angle = 0, y = 0, parent = model) => {
    const key = parent.uuid + name;
    if (!batches.has(key)) {
      const placements = [];
      batches.set(key, placements);
      pending.push(
        load(name)
          .then((source) => {
            const bounds = new T.Box3().setFromObject(source);
            const mid = bounds.getCenter(new T.Vector3());
            const shift = new T.Matrix4().makeTranslation(
              -mid.x,
              -bounds.min.y,
              -mid.z,
            );
            const transform = new T.Object3D();
            source.traverse((mesh) => {
              if (!mesh.isMesh) return;
              let material = mesh.material;
              if (name.startsWith("max-")) {
                const key = mesh.material.name.replace(/_\d+$/, "");
                const [color, metalness, roughness] = {
                  stone: [0xd5c6b2, 0.08, 0.29],
                  frame: [0x302a24, 0.62, 0.36],
                  trim: [0x967a55, 0.78, 0.35],
                  leaves: [0x5c6a3e, 0, 0.82],
                  stem: [0x51442b, 0, 0.72],
                  vase: [0x98917f, 0.15, 0.28],
                  opal: [0xffecd3, 0, 0.4],
                  book: [0x8b765a, 0, 0.83],
                }[key];
                material = new T.MeshStandardMaterial({
                  color,
                  metalness,
                  roughness,
                  side: T.DoubleSide,
                });
                if (key === "stone") {
                  if (
                    name === "max-coffee" &&
                    mesh.name === "stone" &&
                    !mesh.geometry.userData.metric
                  ) {
                    const { uv, position } = mesh.geometry.attributes;
                    for (let i = 0; i < uv.count; i++)
                      uv.setXY(i, position.getX(i), position.getZ(i));
                    mesh.geometry.userData.metric = true;
                  }
                  material.map = stone ??= new T.TextureLoader().load(
                    "media/textures/quartz.jpg",
                    refresh,
                  );
                  stone.wrapS = stone.wrapT = T.MirroredRepeatWrapping;
                  stone.colorSpace = T.SRGBColorSpace;
                  stone.anisotropy = 4;
                }
                if (key === "opal") material.emissive.setHex(0xffd8a2);
              }
              if (name === "interior-sofa") {
                material = finish(
                  "denim_fabric",
                  1,
                  1,
                  refresh,
                  mesh.material.name === "pillow" ? 0xa08b74 : 0xfff3e1,
                );
              }
              if (name === "walnut-chair") {
                if (material.name === "Walnut")
                  material = finish(
                    "american_walnut_veneer",
                    1,
                    1,
                    refresh,
                    0x91694b,
                  );
                if (material.name === "Linen")
                  material = finish("denim_fabric", 1, 1, refresh, 0xdcccb7);
              }
              if (name === "throw_pillows_01") {
                material = material.clone();
                material.map = null;
                material.color.setHex(0x827561);
              }
              if (material.map) material.map.anisotropy = 4;
              const inst = new T.InstancedMesh(
                mesh.geometry,
                material,
                placements.length,
              );
              inst.castShadow = inst.receiveShadow = true;
              placements.forEach(([x, y, z, height, angle], i) => {
                transform.position.set(x, y, z);
                transform.rotation.y = angle;
                transform.scale.setScalar(
                  height / (bounds.max.y - bounds.min.y),
                );
                transform.updateMatrix();
                inst.setMatrixAt(
                  i,
                  transform.matrix.multiply(shift).multiply(mesh.matrixWorld),
                );
              });
              parent.add(inst);
            });
            refresh();
          })
          .catch(console.error),
      );
    }
    batches.get(key).push([x, y, z, height, angle]);
  };
}
let stone;
const tiles = new Map(),
  images = new Map();
export function finish(name, x, y, refresh, tint = 0xffffff) {
  const key = [name, x, y, tint].join();
  if (tiles.has(key)) return tiles.get(key);
  const archive = {
    herringbone_parquet: {
      Diffuse: "parquet-color",
      nor_gl: "parquet-normal",
      rough: "parquet-rough",
    },
    white_plaster_02: { Diffuse: "plaster", nor_gl: "plaster-normal" },
    denim_fabric: { Diffuse: "upholstery" },
  }[name];
  function get(kind) {
    const url = "media/textures/" + (archive?.[kind] ?? name + kind) + ".jpg";
    const key = url + ":" + x + ":" + y;
    if (images.has(key)) return images.get(key);
    let loaded;
    const ready = new Promise((resolve) => (loaded = resolve));
    const t = new T.TextureLoader().load(
      url,
      () => {
        loaded();
        refresh();
      },
      undefined,
      loaded,
    );
    images.set(key, t);
    t.userData.ready = ready;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(x, y);
    t.anisotropy = 4;
    if (kind === "Diffuse") t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  const m = new T.MeshStandardMaterial({
    map: get("Diffuse"),
    normalMap: get("nor_gl"),
    roughnessMap: archive?.rough ? get("rough") : null,
    normalScale: new T.Vector2(0.26, 0.26),
    color: tint,
  });
  if (name === "denim_fabric") {
    m.normalScale.setScalar(0.33);
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        "diffuseColor.rgb *= mix(vec3(.24),vec3(1.22),texture2D(map,vMapUv).rrr);",
      );
    };
  }
  if (name === "herringbone_parquet" || name === "american_walnut_veneer") {
    m.roughness = archive?.rough ? 0.78 : 0.49;
    m.normalScale.setScalar(0.22);
  }
  if (name === "quatrefoil_jacquard_fabric" || name === "white_plaster_02") {
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
 vec3 texel=texture2D(map,vMapUv).rgb;
 diffuseColor.rgb*=mix(vec3(.65,.56,.43),vec3(.93,.9,.84),min(1.,dot(texel,vec3(.5,1.,.5))));`,
      );
    };
  }
  if (name === "white_plaster_02") {
    const original = m.onBeforeCompile;
    // Soft reflected light falloff along the floor and ceiling junctions.
    m.onBeforeCompile = (shader) => {
      original(shader);
      shader.vertexShader =
        "varying float heightM;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nheightM=(modelMatrix*vec4(position,1.)).y;",
        );
      shader.fragmentShader =
        "varying float heightM;\n" +
        shader.fragmentShader.replace(
          "#include <roughnessmap_fragment>",
          `
      float edgeDist=min(abs(heightM),abs(heightM-2.8));
      diffuseColor.rgb*=mix(vec3(.64,.58,.54),vec3(1.),smoothstep(0.,.36,edgeDist));
      #include <roughnessmap_fragment>`,
        );
    };
  }
  tiles.set(key, m);
  return m;
}
