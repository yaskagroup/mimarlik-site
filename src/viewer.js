import { zones, contains } from "./zones";
import { overview } from "./overview";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import * as T from "three";
import { route } from "./path";
import { apartment } from "./apartment";
const V = (...v) => new T.Vector3(...v);
const clamp = T.MathUtils.clamp;
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);
const exterior = (s) => s?.mode === "home";
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
// Video-only visits never allocate a WebGL context or compile the apartment.
export function viewer(el, events) {
  const reel = overview(el, events);
  let model;
  return {
    change(next) {
      if (!model && exterior(next)) return reel.show("home");
      if (!model) {
        try {
          model = interactive(el, events, reel);
        } catch (error) {
          console.error(error);
          events.unavailable();
          return;
        }
      }
      model.change(next);
    },
    zoom: (d) => model?.zoom(d),
    resume: () => model?.resume(),
    tour: reel.tour,
    visitFilm: reel.visitFilm,
    stepShot: reel.stepShot,
    advance: reel.advance,
    enter: reel.enter,
    exploring: reel.exploring,
  };
}
function interactive(el, events, reel) {
  const renderer = new T.WebGLRenderer({
    antialias: false,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  const canvas = renderer.domElement;
  // Three.js sets display:block inline on its canvas. Mount the canvas and
  // its hit regions together, only while presenting an interactive model.
  const modelLayer = document.createElement("div");
  modelLayer.className = "model-layer";
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFShadowMap;
  modelLayer.append(canvas);

  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 0.035, 360);
  const sun = new T.DirectionalLight(0xffe8c6, 3.2);
  const sky = new T.HemisphereLight(0xe0edff, 0xe0d9cb, 1.62);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.016;
  scene.add(sun, sun.target, sky);
  const dirty = () => {
    renderer.shadowMap.needsUpdate = true;
    request();
  };
  let horizon;
  const panorama = new T.Mesh(
    new T.SphereGeometry(180, 64, 32),
    new T.MeshBasicMaterial({
      side: T.BackSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  panorama.scale.x = -1;
  panorama.visible = false;
  panorama.renderOrder = -1;
  scene.add(panorama);
  let landscape;
  function loadScenery() {
    return (landscape ??= new T.TextureLoader()
      .loadAsync("media/landscape.webp")
      .then((tex) => {
        tex.colorSpace = T.SRGBColorSpace;
        tex.wrapS = T.RepeatWrapping;
        panorama.material.map = tex;
        panorama.material.needsUpdate = true;
        request();
      })
      .catch((error) => {
        landscape = null;
        console.error(error);
      }));
  }
  let lighting;
  function loadLighting() {
    return (lighting ??= new HDRLoader()
      .loadAsync("media/hills.hdr")
      .then((tex) => {
        tex.mapping = T.EquirectangularReflectionMapping;
        horizon = tex;
        if (scene.background) scene.background = tex;
        scene.backgroundBlurriness = 0.018;
        scene.backgroundIntensity = 0.62;
        scene.environment = tex;
        if (!flat) scene.environmentIntensity = 0.44;
        dirty();
      })
      .catch(console.error));
  }
  const inventory = new Map();
  function prepare(plan, room) {
    loadLighting();
    if (room) loadScenery();
    if (!inventory.has(plan)) {
      const flat = apartment(scene, plan, dirty);
      flat.model.visible = false;
      inventory.set(plan, flat);
    }
    return inventory.get(plan);
  }
  const origin = V(),
    end = V(),
    aim = V(),
    angle = new T.Euler(0, 0, 0, "YXZ");
  let unit,
    pendingReveal = false;
  let state = { mode: "home" },
    flat,
    regions = [],
    drag,
    frame = 0,
    flight,
    last = 0,
    paused = false;
  let yaw = 0.36,
    pitch = 0.56,
    scale = 1,
    offset = V(),
    idle = 0,
    w = 1,
    h = 1,
    panX = 0,
    panY = 0;
  let lastSample = 0,
    frames = 0,
    sampleStart = 0,
    fps = 0,
    ratio = 1,
    maxRatio = 1;
  function request() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function point(x, y, z) {
    return V(x, y, z).applyMatrix4(flat.model.matrixWorld);
  }
  function goal() {
    if (state.mode === "room") {
      const [x, z, q, ex, ez] = unit[state.room];
      end.copy(point(ex ?? x, 1.48, ez ?? z + 1.68));
      aim.copy(point(x, state.room === "garden" ? 0.38 : 0.98, z));
      if (state.plan === 29 && state.room === "living") {
        aim.copy(point(1.72, 1.04, 9.95));
        return w < h ? 77 : 67;
      }
      return w < h ? 76 : 61;
    }
    aim.copy(origin).add(offset);
    const distance =
      (flat.plan.span * Math.max(1.83, 1.87 / camera.aspect)) / scale;
    end.setFromSphericalCoords(distance, Math.PI / 2 - pitch, yaw).add(aim);
    return 41;
  }
  // Maintain the sun direction and exposure while the cut walls unfold.
  // Only show the ceiling once the eye is below it on the vertical approach.
  function interior(value, roof = value === 1) {
    const k = Number(value);
    const height = 0.543 + 0.457 * k;
    const changed =
      flat.ceiling.visible !== roof ||
      flat.upper.scale.y !== height ||
      flat.cut.visible !== (k === 0);
    flat.upper.visible = k > 0;
    flat.upper.scale.y = height;
    flat.cut.visible = k === 0;
    flat.ceiling.visible = roof;
    scene.background = roof ? horizon || new T.Color(0xe8ebec) : null;
    sky.intensity = 1.48 - 0.79 * k;
    sun.intensity = 2.92 + 1.85 * k;
    for (const light of flat.portals)
      light.intensity = k * light.userData.power;
    scene.environmentIntensity = 0.44 - 0.142 * k;
    renderer.toneMappingExposure = 1.08 + 0.14 * k;
    if (changed && (k === 0 || k === 1 || roof)) dirty();
  }
  function change(next) {
    const old = state;
    state = next;
    resetZone();
    regions = [];
    if (flat) flat.model.visible = false;
    const entering =
      exterior(old) && !exterior(next) && next.plan && !reduced.matches;
    pendingReveal = false;
    if (exterior(next) || !next.plan) modelLayer.remove();
    el.classList.toggle("arriving", !!entering);
    if (entering) reel.depart();
    else reel.show(next.mode);
    flight = null;
    if (drag && canvas.hasPointerCapture(drag.pointerId))
      canvas.releasePointerCapture(drag.pointerId);
    drag = null;
    touches.clear();
    clearTimeout(refine);
    paused = false;
    scale = 1;
    idle = panX = panY = 0;
    offset.setScalar(0);
    if (exterior(next) || !next.plan) return;
    flat = prepare(next.plan, next.mode === "room");
    flat.model.visible = true;
    unit = { ...flat.plan.units[state.unit - 1], stairs: flat.plan.stairs };
    yaw = state.plan === 29 ? 0.82 : 0.63;
    pitch = 1.015;
    const room = state.mode === "room",
      same =
        !exterior(old) && old?.plan === next.plan && old?.floor === next.floor;
    if (!room && same && old.unit !== state.unit) {
      const coords = Object.values(flat.plan.units[state.unit - 1]);
      for (const [x, z] of coords) offset.add(point(x, 0, z));
      offset.divideScalar(coords.length);
      scale = 1.56;
    }
    const from = camera.position.clone();
    const fov = goal();
    const stops =
      room && same && old.mode === "room" && flat.upper.visible
        ? route(
            flat,
            [from.x + flat.plan.center[0], from.z + flat.plan.center[1]],
            [end.x + flat.plan.center[0], end.z + flat.plan.center[1]],
          )
        : null;
    const walk = !!stops;
    const path = [
      from,
      ...(stops || []).map(([x, z]) => point(x, 1.5, z)),
      end.clone(),
    ];
    if (!same && room) path[0] = end.clone().lerp(aim, 0.11);
    if (!same && !room) {
      path[0] = end
        .clone()
        .applyAxisAngle(V(0, 1, 0), -0.29)
        .multiplyScalar(1.22);
      path[0].y *= 0.85;
    }
    if (!same && !room && next.plan === 29) {
      // Match the azimuth, elevation and focus of shot 05 in the project film.
      path[0].set(18.34, 22.98, -5.96);
    }
    const diving = same && old.mode !== next.mode;
    if (diving) {
      const eye = room ? end : from;
      path.splice(1, 0, eye.clone().add(V(0, 5.4, 0)));
    }
    const targetQ = new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().lookAt(end, aim, camera.up),
    );
    const curve = new T.CatmullRomCurve3(path, false, "catmullrom", 0.08);
    const instant = reduced.matches || (room && old?.mode === "room" && !walk);
    if (instant) {
      camera.position.copy(end);
      camera.quaternion.copy(targetQ);
      camera.fov = fov;
    }
    interior(diving && !instant ? (room ? 0 : 1) : Number(room));
    if (!same || diving) dirty();
    const span = state.plan === 29 ? 13 : 17;
    sun.position.set(-13, 14, 18);
    if (state.plan === 29) sun.position.set(19, 7.3, 6.4);
    Object.assign(sun.shadow.camera, {
      left: -span,
      right: span,
      top: span,
      bottom: -span,
      far: 60,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.radius = 3.1;
    sun.shadow.bias = -0.00008;
    sun.shadow.normalBias = 0.004;
    if (!room) regions = zones(next.plan);
    flight = {
      curve,
      startQ: !same
        ? new T.Quaternion().setFromRotationMatrix(
            new T.Matrix4().lookAt(path[0], aim, camera.up),
          )
        : camera.quaternion.clone(),
      targetQ,
      startFov: !same ? (next.plan === 29 && !room ? 48 : fov) : camera.fov,
      fov,
      duration: instant
        ? 0
        : walk
          ? clamp(curve.getLength() * 245, 860, 3500)
          : diving
            ? 1740
            : same
              ? 1080
              : 1280,
      at: null,
      diving,

      walk,
    };
    if (entering) {
      pendingReveal = true;
      const current = flight;
      Promise.all([
        loadLighting(),
        room ? loadScenery() : null,
        Promise.race([
          flat.ready,
          new Promise((resolve) => setTimeout(resolve, 3500)),
        ]),
      ]).then(async () => {
        if (flight !== current) return;
        panorama.visible = room && !!panorama.material.map;
        try {
          await renderer.compileAsync(scene, camera);
        } catch (error) {
          console.warn(error);
        }
        if (flight !== current) return;
        pendingReveal = false;
        request();
      });
    } else request();
  }
  const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  overlay.classList.add("zone-overlay");
  overlay.setAttribute("aria-hidden", "true");
  const tag = document.createElement("div");
  tag.className = "zone-name";
  modelLayer.append(overlay, tag);
  const ray = new T.Raycaster(),
    plane = new T.Plane(V(0, 1, 0), 0);
  let pointer, highlight;
  function resetZone() {
    pointer = null;
    highlight = null;
    overlay.replaceChildren();
    tag.hidden = true;
    canvas.style.cursor = "";
  }
  function pick(e) {
    if (!regions.length || flight || !e) return;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      {
        x: (2 * (e.clientX - r.left)) / r.width - 1,
        y: 1 - (2 * (e.clientY - r.top)) / r.height,
      },
      camera,
    );
    const hit = ray.ray.intersectPlane(plane, V());
    if (!hit) return;
    const { x, z } = flat.model.worldToLocal(hit);
    return regions.find((zone) => contains(zone.points, x, z));
  }
  function project() {
    const zone = pick(pointer);
    if (zone !== highlight) {
      highlight?.svg?.classList.remove("lit");
      highlight = zone;
      canvas.style.cursor = zone ? "pointer" : "";
      tag.hidden = !zone;
      if (zone) {
        let polygon = zone.svg;
        if (!polygon || !polygon.isConnected) {
          polygon = zone.svg = document.createElementNS(
            overlay.namespaceURI,
            "polygon",
          );
          overlay.append(polygon);
          polygon.getBoundingClientRect();
        }
        polygon.classList.add("lit");
        tag.textContent =
          (zone.unit && flat.plan.units.length > 1
            ? "Whg. " + zone.unit + " · "
            : "") + state.labels[zone.room];
      }
    }
    if (!zone) return;
    const r = canvas.getBoundingClientRect();
    tag.style.left = clamp(pointer.clientX - r.left, 100, w - 100) + "px";
    tag.style.top = Math.max(50, pointer.clientY - r.top - 16) + "px";
    const coords = [];
    for (let i = 0; i < zone.points.length; i += 2) {
      const p = point(zone.points[i], 0.05, zone.points[i + 1]).project(camera);
      coords.push(((p.x + 1) * w) / 2, ((1 - p.y) * h) / 2);
    }
    zone.svg.setAttribute("points", coords.join(" "));
  }
  canvas.onpointerleave = () => {
    pointer = null;
    project();
    if (regions.length) request();
  };
  function draw(now) {
    frame = 0;
    if (
      !state ||
      !state.plan ||
      exterior(state) ||
      pendingReveal ||
      document.hidden
    )
      return;
    if (flight || drag || performance.now() - lastInput < 105) {
      clearTimeout(refine);
      const motion = Math.min(maxRatio, 1.17, Math.sqrt(1120000 / (w * h)));
      if (ratio !== motion) {
        ratio = motion;
        resize();
      }
    }
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    const room = state.mode === "room";
    if (now - sampleStart > 2200 || now - lastSample > 350) {
      sampleStart = now;
      frames = 0;
    }
    lastSample = now;
    const drift =
      !pointer &&
      idle < 1.6 &&
      !paused &&
      !reduced.matches &&
      !drag &&
      !document.querySelector("dialog[open],details[open]");
    if (flight) {
      const f = flight,
        t = f.duration ? clamp((now - (f.at ?? now)) / f.duration, 0, 1) : 1,
        k = ease(t);
      f.curve.getPointAt(k, camera.position);
      camera.quaternion.slerpQuaternions(f.startQ, f.targetQ, k);

      if (f.diving) {
        const u = room ? t : 1 - t;
        const eye = room ? end : f.curve.points[0],
          wide = room ? f.curve.points[0] : end;
        const wideQ = room ? f.startQ : f.targetQ,
          eyeQ = room ? f.targetQ : f.startQ;
        const align = ease(clamp(u / 0.7, 0, 1));
        const settle = ease(clamp((u - 0.53) / 0.47, 0, 1));
        const above = eye.clone().add(V(0, 4.1, 0));
        camera.position.lerpVectors(wide, above, align).lerp(eye, settle);
        const top = new T.Quaternion().setFromRotationMatrix(
          new T.Matrix4().lookAt(
            above,
            eye,
            V(-Math.sin(yaw), 0, -Math.cos(yaw)),
          ),
        );
        camera.quaternion
          .slerpQuaternions(wideQ, top, ease(clamp(u / 0.67, 0, 1)))
          .slerp(eyeQ, ease(clamp((u - 0.67) / 0.33, 0, 1)));
        interior(
          ease(clamp((u - 0.24) / 0.46, 0, 1)),
          camera.position.y < 2.67,
        );
      }
      if (f.walk && f.curve.points.length > 3) {
        const tangent = f.curve.getTangentAt(Math.min(0.99, k + 0.04));
        const turn = new T.Quaternion().setFromRotationMatrix(
          new T.Matrix4().lookAt(V(), tangent, camera.up),
        );
        camera.quaternion.slerp(turn, 0.34 * Math.sin(Math.PI * k) ** 2);
      }
      camera.fov = T.MathUtils.lerp(f.startFov, f.fov, k);
      if (t === 1) {
        flight = null;
        interior(Number(room));
      }
    } else {
      camera.fov = goal() / (room ? scale : 1);
      if (drift) idle += dt;

      if (room) {
        const glide = paused ? 0 : Math.sin(idle * 0.32) * 0.038;
        camera.position.copy(end);
        camera.lookAt(aim);
        angle.setFromQuaternion(camera.quaternion, "YXZ");
        angle.y += panX + glide;
        angle.x = clamp(angle.x + panY, -1.41, 1.41);
        camera.quaternion.setFromEuler(angle);
        camera.translateX(glide * 1.2);
      } else {
        if (!paused && !reduced.matches) {
          const a = 0.062;
          end
            .setFromSphericalCoords(
              end.distanceTo(aim),
              Math.PI / 2 - pitch + 0.024 * Math.sin(idle * 0.33),
              yaw + a * Math.sin(idle * 0.21),
            )
            .add(aim);
        }
        camera.position.copy(end);
        camera.lookAt(aim);
      }
    }
    flat.reflect(
      flat.ceiling.visible &&
        state.room === "bath" &&
        renderer.extensions.has("EXT_color_buffer_float")
        ? state.unit - 1
        : -1,
    );
    panorama.visible = flat.ceiling.visible && !!panorama.material.map;
    panorama.rotation.y = 1.24;
    panorama.position.copy(camera.position);
    panorama.position.y -= state.floor * 3;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    // Switch surfaces in one paint, after a valid frame has been drawn.
    if (!modelLayer.isConnected) {
      reel.show(state.mode);
      el.append(modelLayer);
      el.classList.remove("arriving");
    }
    if (flight && flight.at === null) flight.at = performance.now();
    if (regions.length) project();
    if (now - sampleStart > 1200) {
      fps = Math.round((frames * 1000) / (now - sampleStart));
      if (location.search.includes("stats"))
        document.title = fps + " FPS · Drei Häuser am Hang";
      sampleStart = now;
      frames = 0;
    }
    frames++;
    if (flight || drift) request();
    else if (!drag && ratio < maxRatio) {
      clearTimeout(refine);
      refine = setTimeout(() => {
        if (!drag && !flight && !exterior(state)) {
          ratio = maxRatio;
          resize();
          request();
        }
      }, 180);
    }
  }
  let refine,
    lastInput = -Infinity;
  function manual() {
    lastInput = performance.now();
    pendingReveal = false;
    if (flight) {
      flight = null;
      interior(Number(state.mode === "room"));
    }
    if (!paused && state.mode !== "room") {
      const d = camera.position.clone().sub(aim);
      if (d.lengthSq() > 0.01) {
        yaw = Math.atan2(d.x, d.z);
        pitch = clamp(Math.asin(d.y / d.length()), 0.16, 1.52);
      }
    }
    paused = true;
    idle = 0;
    events.stop();
    request();
  }
  function zoom(d) {
    if (exterior(state)) return;
    if (!state.plan) return;
    if (!d) {
      events.stop();
      change(state);
      return;
    }
    manual();
    scale = clamp(
      scale * Math.exp(d * 0.13),
      0.68,
      state.mode === "room" ? 1.8 : 5,
    );
  }
  let wheelDistance = 0,
    wheelTime = 0;
  canvas.onwheel = (e) => {
    e.preventDefault();
    if (state.mode === "room" && !e.ctrlKey) {
      const now = performance.now();
      if (
        now - wheelTime > 200 ||
        Math.sign(wheelDistance) !== Math.sign(e.deltaY)
      )
        wheelDistance = 0;
      wheelTime = now;
      if (flight || pendingReveal) return;
      wheelDistance +=
        e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1);
      if (Math.abs(wheelDistance) >= 60) {
        events.step(wheelDistance > 0 ? "next" : "prev");
        wheelDistance = 0;
      }
      return;
    }
    zoom(clamp(-e.deltaY / 90, -1, 1));
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  const touches = new Map();
  const separation = () => {
    const [a, b] = touches.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  canvas.onpointerdown = (e) => {
    if (e.pointerType === "touch") touches.set(e.pointerId, e);
    drag = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: false,
      pan: e.button === 2 || e.shiftKey,
    };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (touches.has(e.pointerId)) {
      const dist = touches.size === 2 ? separation() : 0;
      touches.set(e.pointerId, e);
      if (dist && drag) {
        drag.moved = true;
        manual();
        scale = clamp(
          (scale * separation()) / dist,
          0.68,
          state.mode === "room" ? 1.8 : 5,
        );
        return;
      }
    }
    if (!drag) {
      if (regions.length) {
        pointer = e;
        project();
      }
      return;
    }
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.moved) {
      pointer = null;
      project();
      manual();
    }
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (state.mode === "room") {
      panX += dx * 0.005;
      panY += dy * 0.005;
    } else if (drag.pan) {
      const speed = (camera.position.distanceTo(aim) / h) * 0.68;
      offset.add(
        V(-dx * speed, 0, -dy * speed).applyAxisAngle(V(0, 1, 0), yaw),
      );
      offset.clampLength(0, 16);
    } else {
      yaw -= dx * 0.006;
      pitch = clamp(pitch + dy * 0.005, 0.16, 1.52);
    }
    request();
  };
  canvas.onpointerup = (e) => {
    const zone =
      drag &&
      !drag.moved &&
      !drag.pan &&
      e.button === 0 &&
      touches.size < 2 &&
      Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5
        ? pick(e)
        : null;
    touches.delete(e.pointerId);
    if (zone) events.visit(zone.unit ?? state.unit, zone.room);
    drag = null;
    request();
  };
  canvas.onpointercancel = () => {
    touches.clear();
    drag = null;
    request();
  };

  function resize() {
    renderer.setDrawingBufferSize(w, h, ratio);
  }
  const observer = new ResizeObserver(() => {
    w = el.clientWidth;
    h = el.clientHeight;
    if (!w || !h) return;
    ratio = maxRatio = Math.min(
      Math.max(1.5, devicePixelRatio),
      2,
      Math.max(1, Math.sqrt(3800000 / (w * h))),
    );
    resize();
    camera.aspect = w / h;
    request();
  });
  observer.observe(el);
  document.addEventListener("visibilitychange", request);
  return {
    change,
    zoom,
    resume: request,
  };
}
