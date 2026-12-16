import { contactShadows } from "./shade";
import { plans } from "./plans";
import { furnish, finish } from "./assets";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Reflector } from "three/addons/objects/Reflector.js";
let atlas, marble;
export function apartment(scene, id, refresh) {
  const mirrors = [];
  const model = new T.Group();
  scene.add(model);
  const { shade, build } = contactShadows(model);
  const ceiling = new T.Group();
  model.add(ceiling);
  const cut = new T.Group();
  model.add(cut);
  const upper = new T.Group();
  model.add(upper);
  const pending = [];
  const plan = plans[id],
    add = furnish(model, refresh, pending);
  const plaster = 0xfffbef,
    oak = 0xac7951,
    iron = 0x353935,
    linen = 0xe3d8c5;
  if (!atlas) {
    let done;
    const ready = new Promise((resolve) => (done = resolve));
    atlas = new T.TextureLoader().load(
      "media/textures/quartz.jpg",
      () => {
        done();
        refresh();
      },
      undefined,
      done,
    );
    atlas.userData.ready = ready;
    marble = new T.TextureLoader().load(
      "media/textures/calacatta.png",
      refresh,
    );
    marble.wrapS = marble.wrapT = T.MirroredRepeatWrapping;
    marble.colorSpace = T.SRGBColorSpace;
    marble.anisotropy = 4;
    atlas.colorSpace = T.SRGBColorSpace;
    atlas.anisotropy = 8;
    atlas.wrapS = atlas.wrapT = T.MirroredRepeatWrapping;
  }
  function box(x, z, w, d, h, color = plaster, y = 0, r = 0) {
    const mesh = new T.Mesh(
      r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color }),
    );
    const finishSpec =
      color === oak
        ? ["american_walnut_veneer", 1.45, 0xffeee0]
        : color === linen
          ? ["denim_fabric", 0.36, 0xe5d7c3]
          : color === 0xd4b18d
            ? ["herringbone_parquet", 3.15, 0xe3d4c9]
            : color === plaster && (h > 0.4 || w > 4)
              ? ["white_plaster_02", 2, 0xfffaf3]
              : null;
    if (finishSpec) {
      const [name, size, tint] = finishSpec;
      mesh.material = finish(name, 1, 1, refresh, tint);
      // World scale and continuous grain across adjacent panels, including cut walls.
      const { uv, position, normal } = mesh.geometry.attributes;
      for (let i = 0; i < uv.count; i++) {
        const X = x + position.getX(i),
          Y = y + h / 2 + position.getY(i),
          Z = z + position.getZ(i);
        const side = Math.abs(normal.getX(i)) > 0.707,
          horizontal = Math.abs(normal.getY(i)) > 0.707;
        uv.setXY(i, (side ? Z : X) / size, (horizontal ? -Z : Y) / size);
      }
    } else if (color === 0xc2bba9) {
      mesh.material = finish("concrete_pavers_02", 1, 1, refresh, 0xf7e5cb);
      const { uv, position } = mesh.geometry.attributes;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, (position.getX(i) + x) / 3.6, (position.getZ(i) + z) / 3.6);
    } else if ([0xb2a18d, 0x99978f].includes(color)) {
      const { position, normal, uv } = mesh.geometry.attributes;
      for (let i = 0; i < uv.count; i++) {
        const X = position.getX(i) + x,
          Y = position.getY(i) + y,
          Z = position.getZ(i) + z;
        uv.setXY(
          i,
          (Math.abs(normal.getX(i)) > 0.7 ? Z : X) / 1.55,
          (Math.abs(normal.getY(i)) > 0.7 ? Z : Y) / 2.07,
        );
      }
      mesh.material.map = color === 0x99978f ? marble : atlas;
      mesh.material.color.setHex(color === 0xb2a18d ? 0xffffff : 0xe3ddd4);
      mesh.material.roughness = 0.31;
    }
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    model.add(mesh);
    return mesh;
  }

  const slab = (x, z, u, v, c = 0xd4b18d, y = 0) =>
    box((x + u) / 2, (z + v) / 2, u - x, v - z, 0.23, c, y - 0.23);
  if (plan.outline) {
    const profile = new T.Shape(
      plan.outline.map(([x, z]) => new T.Vector2(x, -z)),
    );
    for (const roof of [false, true]) {
      const mesh = box(0, 0, 1, 1, 0.23, roof ? plaster : 0xd4b18d);
      mesh.geometry = new T.ExtrudeGeometry(profile, {
        depth: 0.23,
        bevelEnabled: false,
      });
      mesh.geometry.rotateX(-Math.PI / 2);
      mesh.position.y = roof ? 2.8 : -0.23;
      const { position, uv } = mesh.geometry.attributes;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, position.getX(i) / 3.15, -position.getZ(i) / 3.15);
      if (roof) ceiling.add(mesh);
    }
  }
  for (const [x, z, u, v] of plan.slabs) {
    if (plan.bevel && x === 0 && z === 0) {
      const path = new T.Shape(
        [
          [0, -6.6],
          [6.6, 0],
          [8, 0],
          [8, -8],
          [0, -8],
        ].map((p) => new T.Vector2(...p)),
      );
      for (const ceil of [false, true]) {
        const mesh = box(4, 4, 8, 8, 0.23, ceil ? plaster : 0xd4b18d);
        mesh.geometry = new T.ExtrudeGeometry(path, {
          depth: 0.23,
          bevelEnabled: false,
        });
        mesh.geometry.rotateX(-Math.PI / 2);
        mesh.position.set(0, ceil ? 2.8 : -0.23, 0);
        const { uv, position } = mesh.geometry.attributes;
        for (let i = 0; i < uv.count; i++)
          uv.setXY(i, position.getX(i) / 2.65, -position.getZ(i) / 2.65);
        if (ceil) ceiling.add(mesh);
      }
      continue;
    }
    slab(x, z, u, v);
    ceiling.add(slab(x, z, u, v, plaster, 3.03));
  }
  function run([axis, fixed, start, end, ...holes], diagonal = false) {
    const along = axis === "x";
    function piece(a, b, h, color = plaster, y = 0, d = 0.16, parent = model) {
      const t = (a + b) * 0.5,
        len = b - a;
      const mesh = diagonal
        ? box(
            diagonal.x + t * Math.cos(diagonal.angle),
            diagonal.z + t * Math.sin(diagonal.angle),
            len,
            d,
            h,
            color,
            y,
          )
        : box(
            along ? t : fixed,
            along ? fixed : t,
            along ? len : d,
            along ? d : len,
            h,
            color,
            y,
          );
      if (diagonal) mesh.rotation.y = -diagonal.angle;
      parent.add(mesh);
    }
    function solid(a, b) {
      if (b - a < 0.005) return;
      const t = (a + b) / 2;
      shade(
        diagonal
          ? diagonal.x + t * Math.cos(diagonal.angle)
          : along
            ? t
            : fixed,
        diagonal
          ? diagonal.z + t * Math.sin(diagonal.angle)
          : along
            ? fixed
            : t,
        b - a,
        0.13,
        diagonal ? diagonal.angle : along ? 0 : Math.PI / 2,
        0.24,
        0.34,
        0.009,
      );
      piece(a, b, 1.52, plaster, 0, 0.16, cut);
      piece(a, b, 2.8, plaster, 0, 0.16, upper);
      piece(a, b, 0.075, 0xc1b8ac, 0, 0.18);
    }
    let from = start;
    for (const hole of holes) {
      const glass = Array.isArray(hole),
        [mid, width] = glass ? hole : [hole, 0.95];
      const a = mid - width / 2,
        b = mid + width / 2,
        h = glass ? 2.46 : 2.18;
      solid(from, a);
      piece(a, b, 2.8 - h, plaster, h, 0.16, upper);
      const c = glass ? iron : 0xc3b5a3;
      for (const edge of [a + 0.03, b - 0.03]) {
        piece(edge - 0.03, edge + 0.03, 1.52, c, 0, 0.18, cut);
        piece(edge - 0.03, edge + 0.03, h, c, 0, 0.18, upper);
      }
      piece(a, b, 0.064, c, h - 0.064, 0.18, upper);
      if (glass) {
        piece(a, b, 0.045, iron, 0, 0.12);
        for (let j = 1; j < Math.ceil(width / 1.38); j++) {
          const m = a + (width * j) / Math.ceil(width / 1.38);
          piece(m - 0.022, m + 0.022, 1.52, iron, 0, 0.066, cut);
          piece(m - 0.022, m + 0.022, h, iron, 0, 0.066, upper);
        }
        piece(a, b, 0.038, iron, 1.48, 0.08, cut);
        const sheer = id === 29 && along && (fixed === 0 || fixed === 12.8);
        if ((width > 1.3 || sheer) && !diagonal) {
          const side = fixed > plan.center[along ? 1 : 0] ? -1 : 1;
          for (const sign of [-1, 1]) {
            const cloth = new T.PlaneGeometry(1, 1, 48, 6);
            const { position, uv } = cloth.attributes;
            for (let i = 0; i < position.count; i++) {
              const u = uv.getX(i),
                v = uv.getY(i);
              const wave = u * 9 * Math.PI + v * 0.36 + sign;
              const fold = 0.042 * Math.cos(wave) + 0.007 * Math.sin(wave * 2);
              const dx =
                (sign === 1 ? a : b) +
                sign *
                  (u *
                    ((sheer ? width * 0.56 : Math.min(0.44, width * 0.17)) +
                      0.055 * (1 - v)) -
                    0.05);
              const dz = fixed + side * (0.154 + fold);
              position.setXYZ(
                i,
                along ? dx : dz,
                0.024 + 2.67 * v + 0.009 * Math.sin(wave) * (1 - v),
                along ? dz : dx,
              );
            }
            cloth.computeVertexNormals();
            const drape = new T.Mesh(
              cloth,
              new T.MeshStandardMaterial({
                color: 0xf7f2eb,
                side: T.DoubleSide,
                roughness: 1,
              }),
            );
            if (sheer && fixed === 12.8) {
              drape.material.transparent = true;
              drape.material.opacity = 0.59;
              drape.material.depthWrite = false;
              drape.userData.individual = true;
            }
            drape.castShadow = !drape.material.transparent;
            drape.receiveShadow = true;
            upper.add(drape);
          }
        }
      }
      from = b;
    }
    solid(from, end);
  }
  for (const w of plan.walls) run(w);
  if (plan.bevel)
    run(["x", 0, 0, 6.6 * Math.SQRT2, [4.64, 3.68]], {
      x: 0,
      z: 6.6,
      angle: -Math.PI / 4,
    });
  for (const [x, z, u, v, ...holes] of plan.angles || [])
    run(["x", 0, 0, Math.hypot(u - x, v - z), ...holes], {
      x,
      z,
      angle: Math.atan2(v - z, u - x),
    });
  function rail(x, z, u, v) {
    const n = Math.ceil(Math.hypot(x - u, z - v) / 0.18);
    box(
      (x + u) / 2,
      (z + v) / 2,
      Math.abs(x - u) + 0.045,
      Math.abs(z - v) + 0.045,
      0.05,
      iron,
      1,
    );
    for (let i = 0; i <= n; i++)
      box(x + ((u - x) * i) / n, z + ((v - z) * i) / n, 0.024, 0.024, 1, iron);
  }
  for (const [x, z, u, v] of plan.balconies || []) {
    slab(x, z, u, v, 0xc2bba9);
    if (plan.ground) {
      add("potted_plant_01", u - 0.3, v - 0.29, 1.28, 1.2);
      continue;
    }
    rail(x, z, x, v);
    rail(x, v, u, v);
    rail(u, v, u, z);
  }
  if (id === 29) {
    for (const [x, z, u, v] of [
      [7.4, 7.55, 19, 11.3],
      [13.8, 3.45, 19, 7.55],
      [10, 0, 19, 3.45],
    ]) {
      const grass = slab(x, z, u, v, 0x8fa464);
      grass.material = finish("leafy_grass", 1, 1, refresh, 0xb9d292);
      grass.geometry.attributes.uv.array.forEach(
        (val, i, arr) => (arr[i] = (val * (i % 2 ? v - z : u - x)) / 2.6),
      );
    }
    add("outdoor_table_chair_set_01", 16.84, 13.29, 0.91, Math.PI * 0.5);
    for (const [x, z, h] of [
      [18.27, 1.12, 1.4],
      [17.32, 0.89, 0.68],
      [18.28, 9.9, 0.84],
      [18.2, 8.78, 0.61],
      [10.37, 8.1, 0.55],
      [16.15, 11.96, 0.67],
      [13.98, 8.03, 0.88],
      [7.9, 14.5, 0.79],
    ])
      add("potted_plant_04", x, z, h, x);
    slab(0, 12.8, 7.4, 15, 0xc2bba9);
    slab(7.4, 11.3, 19, 15, 0xc2bba9);
    for (const line of [
      [0, 12.8, 0, 15],
      [0, 15, 19, 15],
      [19, 15, 19, 0],
      [19, 0, 10, 0],
      [10, 0, 10, 3.45],
      [10, 3.45, 7.4, 3.45],
    ])
      rail(...line);
  }
  function fixture(type, [x, z, q]) {
    const a = (q * Math.PI) / 2,
      co = Math.cos(a),
      si = Math.sin(a);
    function pos(dx, dz) {
      return [x + dx * co - dz * si, z + dx * si + dz * co];
    }
    function item(dx, dz, w, d, h, col, y = 0, r = 0) {
      const b = box(...pos(dx, dz), w, d, h, col, y, r);
      b.rotation.y = -a;
      return b;
    }
    function prop(name, dx, dz, h, rot = 0, y = 0) {
      add(name, ...pos(dx, dz), h, rot - a, y);
    }
    function sculpt(geometry, dx, dz, y, material, group = model) {
      const [u, v] = pos(dx, dz);
      const mesh = new T.Mesh(geometry, material);
      mesh.position.set(u, y, v);
      mesh.rotation.y = -a;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.individual = true;
      group.add(mesh);
      return mesh;
    }
    function vessel(profile, dx, dz, y, material, stretch = 1) {
      const g = new T.LatheGeometry(
        profile.map(([r, h]) => new T.Vector2(r, h)),
        48,
      );
      g.scale(1, 1, stretch);
      return sculpt(g, dx, dz, y, material);
    }
    if (type === "living") {
      shade(...pos(0, 0), 2.54, 0.91, a, 0.45, 0.52);
      shade(...pos(-0.83, 0.6), 0.82, 1.2, a, 0.39, 0.45);
      shade(...pos(0.28, 1.02), 0.92, 0.47, a, 0.34, 0.35);
      shade(...pos(1.65, -0.48), 0.34, 0.34, a, 0.29, 0.42);
      {
        // Local axes and scale follow the two recovered seating modules in iç.max.
        prop("interior-sofa", 0, 0.37, 0.684, 0, 0.19);
        for (const [cx, cz, w, d] of [
          [-0.83, 0.37, 0.925, 1.72],
          [0.465, -0.023, 1.61, 0.906],
        ]) {
          item(cx, cz, w, d, 0.058, 0x40352d, 0.136, 0.017);
          for (const side of [-1, 1])
            item(
              cx,
              cz + side * (d / 2 - 0.1),
              w - 0.21,
              0.043,
              0.12,
              iron,
              0.023,
              0.007,
            );
        }
      }
      const rug = item(0, 0.67, 2.94, 2.52, 0.026, 0x4a423b);
      rug.material = finish(
        "quatrefoil_jacquard_fabric",
        6,
        5,
        refresh,
        0x867973,
      );
      prop("max-coffee", 0.28, 1.02, 0.46, Math.PI / 2, 0.029);
      prop("potted_plant_04", 1.65, -0.48, 1.06);
      if (id === 29) {
        // Low walnut media ledge between the two terrace openings.
        box(3.86, 12.515, 2.36, 0.393, 0.074, oak, 0.32, 0.008);
        box(3.86, 12.645, 1.555, 0.068, 0.898, 0x1b1c1c, 0.772, 0.012);
        const screen = box(3.86, 12.609, 1.52, 0.008, 0.856, 0x16191b, 0.793);
        screen.material.metalness = 0.48;
        screen.material.roughness = 0.2;
        screen.userData.individual = true;
        add("ceramic_vase_02", 4.76, 12.49, 0.25, 0, 0.394);
        for (let i = 0; i < 3; i++)
          box(
            3.14 + i * 0.015,
            12.474,
            0.33,
            0.2,
            0.031,
            [0x423831, 0xd3c3a9, 0x665542][i],
            0.394 + i * 0.033,
            0.004,
          );
        shade(3.86, 12.5, 2.33, 0.32, 0, 0.46, 0.33, 0.009);
        // Single opal globe over the seating area, as in the film.
        upper.add(box(2.03, 10.22, 0.009, 0.009, 0.54, 0x483d32, 2.26));
        const globe = new T.Mesh(
          new T.SphereGeometry(0.141, 32, 20),
          new T.MeshStandardMaterial({
            color: 0xffeee0,
            emissive: 0xffddb3,
            emissiveIntensity: 1.2,
          }),
        );
        globe.position.set(2.03, 2.14, 10.22);
        globe.userData.individual = true;
        upper.add(globe);

        prop("potted_plant_01", -1.96, 1.98, 1.36);
        add("modern_wooden_cabinet", 0.36, 2.38, 0.62, Math.PI / 2);
      }
    } else if (type === "dining") {
      shade(x, z, 1.86, 1.43, a, 0.75, 0.3, 0.009);
      prop("max-dining", 0, 0, 1.395);
      for (const sign of [-1, 1])
        for (const side of [-1, 1]) {
          const u = sign * 0.41,
            v = side * 0.715;
          prop("walnut-chair", u, v, 0.81, side === 1 ? Math.PI : 0);
          shade(...pos(u, v), 0.42, 0.41, a, 0.32, 0.23, 0.01);
          // Contact patches at the four brass feet, relative to the GLB bounds.
          for (const dx of [-0.211, 0.211])
            for (const dz of [-0.151, 0.232])
              shade(
                ...pos(u + dx, v - side * dz),
                0.026,
                0.026,
                a,
                0.058,
                0.64,
                0.002,
              );
        }
      add("max-pendant", x, z, 0.84, -a, 1.955, upper);
    } else if (type === "kitchen") {
      if (id === 29) {
        item(-1.68, 0, 0.69, 0.7, 2.795, 0xa69988);
        item(-1.68, 0.36, 0.68, 0.042, 0.52, 0xbfb3a2, 2.27, 0.005);
        for (const [y, h] of [
          [0.09, 0.79],
          [0.91, 1.34],
        ]) {
          const front = item(-1.68, 0.359, 0.679, 0.046, h, 0xb6b3aa, y, 0.012);
          front.material.metalness = 0.62;
          front.material.roughness = 0.3;
          front.userData.individual = true;
          item(-1.435, 0.414, 0.018, 0.05, 0.48, iron, y + 0.17);
        }
      }
      shade(x, z, 2.59, 0.645, a, 0.24, 0.38, 0.009);
      // Leave a continuous opening through the cabinet and worktop for the basin.
      item(0, 0, 2.59, 0.61, 0.72, oak);
      for (const [half, depth, y, height, finish] of [
        [1.295, 0.305, 0.72, 0.17, oak],
        [1.32, 0.335, 0.89, 0.059, 0xb2a18d],
      ]) {
        item((-half - 0.78) / 2, 0, half - 0.78, depth * 2, height, finish, y);
        item((half - 0.2) / 2, 0, half + 0.2, depth * 2, height, finish, y);
        for (const side of [-1, 1])
          item(
            -0.49,
            (side * (depth + 0.18)) / 2,
            0.58,
            depth - 0.18,
            height,
            finish,
            y,
          );
      }
      const steel = (...args) => {
        const part = item(...args);
        part.material.metalness = 0.78;
        part.material.roughness = 0.32;
        part.userData.individual = true;
      };
      steel(-0.49, 0, 0.58, 0.36, 0.015, 0x999a96, 0.745);
      for (const side of [-1, 1]) {
        steel(-0.49 + side * 0.285, 0, 0.01, 0.36, 0.2, 0xb9bbb9, 0.75);
        steel(-0.49, side * 0.175, 0.56, 0.01, 0.2, 0xb9bbb9, 0.75);
        steel(
          -0.49 + side * 0.29,
          0,
          0.022,
          0.382,
          0.006,
          0xc3c4c2,
          0.949,
          0.002,
        );
        steel(-0.49, side * 0.18, 0.56, 0.022, 0.006, 0xc3c4c2, 0.949, 0.002);
      }

      for (let i = -2; i <= 2; i++) {
        if (i === -2) {
          item(-1.04, 0.321, 0.512, 0.046, 0.765, 0x242325, 0.098);
          item(-1.04, 0.352, 0.496, 0.023, 0.085, iron, 0.762);
          item(-1.04, 0.375, 0.32, 0.05, 0.025, 0xccc8bd, 0.748);
        } else {
          for (const k of [0, 1])
            item(
              i * 0.52,
              0.318,
              0.513,
              0.032,
              0.361,
              0xc3b6a7,
              0.102 + k * 0.383,
              0.004,
            );
          item(i * 0.52, 0.31, 0.512, 0.018, 0.024, 0x4f443a, 0.463);
        }
        for (const [base, height] of [
          [1.54, 0.716],
          [2.266, 0.527],
        ])
          item(i * 0.52, -0.093, 0.512, 0.394, height, 0xc4b8a7, base, 0.005);
      }
      const led = item(0, 0.067, 2.5, 0.021, 0.011, 0xfce3c0, 1.529);
      led.material.emissive.setHex(0xffd39b);
      led.material.emissiveIntensity = 2;
      const backsplash = item(0, -0.237, 2.575, 0.004, 0.573, 0x99978f, 0.95);
      backsplash.userData.individual = true;
      backsplash.material.emissive.setHex(0xffdfb4);
      backsplash.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          `

          float strip=max(0.,.573-vMapUv.y*2.07);
          totalEmissiveRadiance*=.075+.42*exp(-strip*7.);
        `,
        );
      };
      item(0.47, 0.01, 0.58, 0.41, 0.017, iron, 0.95);
      for (const dx of [0.33, 0.61])
        for (const dz of [-0.085, 0.105]) {
          const ring = new T.Mesh(
            new T.RingGeometry(0.076, 0.078, 48),
            new T.MeshStandardMaterial({ color: 0x787876 }),
          );
          const [rx, rz] = pos(dx, dz);
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(rx, 0.968, rz);
          ring.userData.individual = true;
          model.add(ring);
        }
      const faucet = new T.Mesh(
        new T.TubeGeometry(
          new T.CatmullRomCurve3(
            [
              [0, 0, 0],
              [0, 0.245, 0],
              [0, 0.334, 0.09],
              [0, 0.296, 0.19],
              [0, 0.219, 0.19],
            ].map((coords) => new T.Vector3(...coords)),
          ),
          28,
          0.014,
          12,
          false,
        ),
        new T.MeshStandardMaterial({
          color: 0xd9d7d0,
          metalness: 0.92,
          roughness: 0.24,
        }),
      );
      const [fx, fz] = pos(-0.49, -0.226);
      faucet.position.set(fx, 0.955, fz);
      faucet.rotation.y = -a;
      faucet.userData.individual = true;
      faucet.castShadow = true;
      model.add(faucet);
      prop("vintage_electric_kettle", 1.04, 0, 0.29, 0, 0.95);
    } else if (type.startsWith("bed")) {
      const w = type === "bed" ? 1.76 : 1.29;
      shade(x, z, w, 2.05, a, 0.48, 0.54, 0.009);
      item(0, 0, w, 2.05, 0.39, 0x504944, 0.08, 0.045);
      item(0, -0.978, w + 0.14, 0.12, 1.06, oak, 0, 0.023);
      for (const side of [-1, 1]) {
        const u = side * (w * 0.5 + 0.26);
        item(
          side * w * 0.249,
          -0.874,
          w * 0.494,
          0.13,
          0.76,
          linen,
          0.26,
          0.048,
        );
        item(u, -0.73, 0.395, 0.43, 0.32, oak, 0.15, 0.024);
        item(u, -0.73, 0.4, 0.44, 0.031, 0xb2a18d, 0.47, 0.01);
        item(u, -0.505, 0.33, 0.013, 0.011, iron, 0.345);
        const bronze = new T.MeshStandardMaterial({
          color: 0xb2956e,
          metalness: 0.83,
          roughness: 0.32,
        });
        vessel(
          [
            [0, 0],
            [0.089, 0],
            [0.087, 0.014],
            [0.014, 0.02],
            [0.009, 0.174],
          ],
          u,
          -0.73,
          0.501,
          bronze,
        );
        vessel(
          [
            [0.134, 0],
            [0.101, 0.168],
            [0.092, 0.171],
            [0.125, 0],
          ],
          u,
          -0.73,
          0.63,
          new T.MeshStandardMaterial({
            color: 0xfff1d9,
            emissive: 0xffb863,
            emissiveIntensity: 0.65,
            side: T.DoubleSide,
          }),
        );
        const cushion = item(
          side * w * 0.235,
          -0.633,
          w * 0.437,
          0.462,
          0.195,
          linen,
          0.556,
          0.096,
        );
        cushion.rotateX(0.32).rotateZ(side * 0.038);
        const front = item(
          side * w * 0.222,
          -0.44,
          w * 0.405,
          0.34,
          0.154,
          0xc6b39c,
          0.606,
          0.076,
        );
        front.rotateX(0.56).rotateZ(-side * 0.045);
      }
      item(0, 0, w + 0.01, 2, 0.146, linen, 0.434, 0.07);
      // Rounded fall over both edges. Layer a narrower woven runner above the duvet.
      for (const top of [false, true]) {
        const g = new T.PlaneGeometry(w + 0.74, top ? 0.59 : 1.71, 96, 48);
        const { position: p, uv } = g.attributes;
        for (let i = 0; i < p.count; i++) {
          const u = p.getX(i),
            v = (top ? 0.547 : 0.519) - p.getY(i);
          const fall = Math.max(0, Math.abs(u) - w * 0.5 + 0.025),
            foot = Math.max(0, v - 0.98);
          const r = top ? 0.117 : 0.091;
          const drop = (t) =>
            Math.max(0, t - r * 1.57) +
            r * (1 - Math.cos(Math.min(t / r, 1.57)));
          const bend = (t) => r * Math.sin(Math.min(t / r, 1.57));
          const ripple =
            0.009 * Math.sin(33 * u + Math.sin(9 * v)) +
            0.008 * Math.cos(25 * v + 7 * u) +
            0.005 * Math.cos(52 * v + u * 11);
          const fold =
            0.042 *
            Math.exp(-Math.pow((v + 0.19 + 0.02 * Math.sin(u * 4)) / 0.075, 2));
          p.setXYZ(
            i,
            Math.sign(u) *
              (Math.min(w * 0.5 - 0.025, Math.abs(u)) +
                bend(fall) +
                fall * ripple * 2),
            (top ? 0.705 : 0.668) +
              ripple +
              fold -
              Math.hypot(drop(fall), drop(foot)),
            Math.min(v, 0.98) + bend(foot) + 0.014 * Math.sin(u * 4),
          );
          uv.setXY(i, u * 2, v * 2);
        }
        g.computeVertexNormals();
        const bedding = finish(
          "denim_fabric",
          1,
          1,
          refresh,
          top ? 0x6d6054 : 0xfffbf2,
        ).clone();
        bedding.side = T.DoubleSide;
        sculpt(g, 0, 0, 0, bedding);
      }
      if (id === 29) {
        add("potted_plant_01", 0.58, 3.88, 1.46, -0.3);
        add("ceramic_vase_02", 0.39, 2.16, 0.28, 0, 0.62);
        for (let i = 0; i < 33; i++)
          upper.add(
            box(0.108, 1.31 + i * 0.066, 0.043, 0.041, 2.78, oak, 0.01),
          );
      }
    } else if (type === "bath") {
      const ceramic = new T.MeshStandardMaterial({
        color: 0xfffcf5,
        roughness: 0.22,
        side: T.DoubleSide,
      });
      const metal = new T.MeshStandardMaterial({
        color: 0x88755b,
        roughness: 0.29,
        metalness: 0.9,
      });
      if (id === 29) {
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 2; j++)
            item(
              -1.46 + i * 0.98,
              -0.48 + j * 0.975,
              0.977,
              0.971,
              0.025,
              0x99978f,
            );
      } else item(0, 0, 1.68, 1.38, 0.026, 0x99978f);
      for (let i = 0; i < 3; i++)
        upper.add(item((i - 1) * 0.607, -0.743, 0.604, 0.061, 2.79, 0x99978f));
      item(-0.383, -0.46, 0.853, 0.48, 0.421, oak, 0.289, 0.013);
      item(-0.383, -0.46, 0.867, 0.507, 0.046, 0xb2a18d, 0.71, 0.009);
      for (let i = 0; i < 31; i++)
        item(
          -0.792 + i * 0.0273,
          -0.218,
          0.018,
          0.021,
          0.41,
          oak,
          0.295,
          0.004,
        );
      vessel(
        [
          [0.024, 0],
          [0.155, 0.003],
          [0.201, 0.026],
          [0.222, 0.11],
          [0.221, 0.125],
          [0.21, 0.13],
          [0.204, 0.123],
          [0.191, 0.059],
          [0.156, 0.027],
          [0.023, 0.019],
        ],
        -0.375,
        -0.443,
        0.757,
        ceramic,
        0.77,
      );
      vessel(
        [
          [0, 0],
          [0.026, 0],
          [0.025, 0.007],
          [0, 0.007],
        ],
        -0.375,
        -0.443,
        0.774,
        metal,
      );
      const spout = new T.CatmullRomCurve3(
        [
          [0, 0, 0],
          [0, 0.223, 0],
          [0, 0.275, 0.03],
          [0, 0.28, 0.14],
          [0, 0.258, 0.181],
          [0, 0.222, 0.183],
        ].map((p) => new T.Vector3(...p)),
      );
      sculpt(
        new T.TubeGeometry(spout, 32, 0.012, 16, false),
        -0.375,
        -0.651,
        0.755,
        metal,
      );
      prop("ceramic_vase_02", -0.68, -0.54, 0.168, 0, 0.756);
      const halo = new T.MeshStandardMaterial({
        color: 0xffedd8,
        emissive: 0xffd894,
        emissiveIntensity: 1.8,
      });
      for (const [radius, depth, mat] of [
        [0.384, -0.7, halo],
        [0.378, -0.689, metal],
        [
          0.367,
          -0.679,
          new T.MeshStandardMaterial({
            color: 0xc4c9c6,
            roughness: 0.13,
            metalness: 0.94,
          }),
        ],
      ]) {
        sculpt(
          new T.CircleGeometry(radius, 80),
          -0.38,
          depth,
          1.525,
          mat,
          upper,
        );
      }
      const [mx, mz] = pos(-0.38, -0.676);
      mirrors.push({ mx, mz, rotation: -a });
      item(0.425, -0.606, 0.65, 0.19, 1.082, 0x99978f, 0.025);
      item(0.425, -0.5, 0.21, 0.018, 0.131, iron, 0.784, 0.008);
      for (const [dx, r] of [
        [0.391, 0.038],
        [0.47, 0.024],
      ])
        sculpt(new T.CircleGeometry(r, 36), dx, -0.489, 0.851, metal);
      vessel(
        [
          [0.095, 0.018],
          [0.146, 0.044],
          [0.178, 0.156],
          [0.181, 0.25],
          [0.174, 0.265],
          [0.131, 0.255],
          [0.104, 0.129],
          [0, 0.083],
        ],
        0.425,
        -0.255,
        0.139,
        ceramic,
        1.44,
      );
      vessel(
        [
          [0.181, 0],
          [0.184, 0.024],
          [0.176, 0.033],
          [0, 0.034],
        ],
        0.425,
        -0.255,
        0.414,
        ceramic,
        1.44,
      );
      item(0.425, -0.464, 0.334, 0.139, 0.226, 0xeeeae4, 0.176, 0.047);
    } else if (type === "stairs") {
      for (let i = 0; i < 12; i++)
        item((i - 5.5) * 0.28, 0, 0.28, 1.21, 0.15 * (i + 1), 0x99978f);
      for (let i = 0; i < 13; i++)
        item((i - 6) * 0.28, 0.63, 0.033, 0.032, 0.96 + i * 0.15, iron);
      item(0, 0.63, 3.85, 0.06, 0.057, iron, 1.83).rotateZ(0.49);
    }
  }
  for (const unit of plan.units)
    for (const [key, data] of Object.entries(unit)) fixture(key, data);
  fixture("stairs", plan.stairs);
  // Two indirect sources for every layout keep the shader count stable.
  const portals = [];
  function bounce(x, z, y, color, power, range) {
    const light = new T.PointLight(color, 0, range, 2);
    light.position.set(x, y, z);
    light.userData.power = power;
    model.add(light);
    portals.push(light);
  }
  if (id === 29) {
    bounce(6.73, 10.68, 1.95, 0xffeee0, 5.9, 6.3);
    bounce(3.86, 1.04, 2.1, 0xfff3e7, 3.4, 4.8);
  } else
    for (const unit of [plan.units[0], plan.units.at(-1)])
      bounce(...unit.dining.slice(0, 2), 1.94, 0xffddba, 1.25, 3.6);
  // Merge fixed details by material so a full room uses a few dozen submissions.
  for (const group of [model, upper, cut, ceiling]) {
    const buckets = new Map();
    for (const child of [...group.children]) {
      if (!child.isMesh || child.isInstancedMesh || child.userData.individual)
        continue;
      const m = child.material;
      const key = [
        m.side,
        m.metalness,
        m.color.getHex(),
        m.emissive.getHex(),
        m.map?.uuid,
        m.roughness,
      ].join(".");
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(child);
    }
    for (const objects of buckets.values()) {
      if (objects.length < 2) continue;
      const geometries = objects.map((o) => {
        o.updateMatrix();
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
        g.applyMatrix4(o.matrix);
        group.remove(o);
        return g;
      });
      const mesh = new T.Mesh(mergeGeometries(geometries), objects[0].material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  build();
  model.position.set(-plan.center[0], 0, -plan.center[1]);
  model.updateMatrixWorld();
  const maps = new Set();
  model.traverse((m) => {
    if (m.isMesh)
      for (const map of [
        m.material.map,
        m.material.normalMap,
        m.material.roughnessMap,
      ])
        if (map?.userData.ready) maps.add(map.userData.ready);
  });
  return {
    model,
    reflect(unit) {
      // Only the current bathroom renders its reflection.
      for (const [index, spot] of mirrors.entries()) {
        const active = index === unit;
        if (active && !spot.mesh) {
          spot.mesh = new Reflector(new T.CircleGeometry(0.366, 80), {
            color: 0xb9b9b9,
            textureWidth: 640,
            textureHeight: 640,
            clipBias: 0.002,
            multisample: 0,
          });
          spot.mesh.position.set(spot.mx, 1.525, spot.mz);
          spot.mesh.rotation.y = spot.rotation;
          upper.add(spot.mesh);
        }
        if (spot.mesh) spot.mesh.visible = active;
      }
    },
    cut,
    ceiling,
    upper,
    portals,
    plan,
    ready: Promise.allSettled([...pending, ...maps]),
  };
}
