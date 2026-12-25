import { panoramaViewer, panoramas, panoramaURL } from "./pano.js";
import { interiorMovie, thumbnail, modelIndex } from "./sections.js";

// Two reusable views let the next room load while the outgoing sheet is still visible.
export function bookGallery(types, names, labels, icon) {
  const selected = new Map();
  let active = galleryView(types, names, labels, icon, selected);
  let spare = galleryView(types, names, labels, icon, selected);

  let warm;
  function prepare(key) {
    if (key === undefined || key === "models" || navigator.connection?.saveData)
      return;
    const t = types[key],
      room = t.keys[selected.get(key) ?? t.keys.indexOf("living")];
    const id = `${modelIndex(t.id)}${t.unit}-${room}`;
    if (!panoramas.has(id)) return;
    spare.prime();
    warm = new Image();
    warm.fetchPriority = "low";
    warm.src = panoramaURL(id);
    warm.decode().catch(() => {});
  }
  return {
    attach: (el) => active.attach(el),
    prepare,
    begin(el) {
      active.hold(true);
      spare.hold(true);
      spare.attach(el);
    },
    finish(commit) {
      if (commit) [active, spare] = [spare, active];
      spare.detach();
      active.hold(false);
    },
    dispose() {
      active.dispose();
      spare.dispose();
    },
  };
}
function galleryView(types, names, labels, icon, selected) {
  let held = false;
  const media = document.createElement("div"),
    zoom = document.createElement("dialog");
  zoom.className = "atlas-zoom";
  zoom.setAttribute("aria-label", "Ansicht vergrößert");
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  let slot,
    root,
    screen,
    viewer,
    play,
    expand,
    video,
    timer,
    spinning,
    kind,
    model,
    frame,
    images,
    room;
  function toggle(value) {
    spinning = value;
    clearInterval(timer);
    if (!root) return;
    play.innerHTML = icon(value ? "Pause" : "Play", 16);
    play.title = value
      ? "Anhalten"
      : kind === "video"
        ? "Abspielen"
        : "Automatisch drehen";
    play.setAttribute("aria-label", play.title);
    value = value && !held;
    if (kind === "sphere") viewer.spin(value);
    if (kind === "model" && value)
      timer = setInterval(() => rotate(frame + 1), 200);
    if (kind === "video") {
      if (!value) video.pause();
      else {
        const v = video;
        v.play().catch(() => {
          if (v === video) toggle(false);
        });
      }
    }
  }
  function rotate(i) {
    frame = ((i % 36) + 36) % 36;
    const img = images[frame];
    if (img.complete && img.naturalWidth) model.src = img.src;
    else
      img.onload = () => {
        if (images?.[frame] === img) model.src = img.src;
      };
  }
  function orbit() {
    let start;
    model = screen.querySelector("img");
    model.tabIndex = 0;
    model.draggable = false;
    model.alt = "3D-Geschoss · Ziehen oder Pfeiltasten zum Drehen";
    frame = 0;
    images = Array.from({ length: 36 }, (_, i) => {
      const im = new Image();
      im.src = model.src.replace(
        "00.webp",
        String(i).padStart(2, "0") + ".webp",
      );
      return im;
    });
    model.onpointerdown = (e) => {
      toggle(false);
      model.setPointerCapture(e.pointerId);
      start = { x: e.clientX, frame };
    };
    model.onpointermove = (e) => {
      if (start)
        rotate(
          start.frame -
            Math.round(((e.clientX - start.x) * 36) / model.clientWidth),
        );
    };
    model.onpointercancel = model.onpointerup = () => (start = null);
    model.onkeydown = (e) => {
      if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      toggle(false);
      rotate(frame + (e.key === "ArrowLeft" ? 1 : -1));
    };
  }
  function stop() {
    clearInterval(timer);
    viewer?.hide();
    media.remove();
    video?.pause();
    video = null;
    images = null;
    model = null;
  }
  function initViewer() {
    viewer = panoramaViewer(media, {
      speed: 0.19,
      onPause: () => toggle(false),
      onError: () => {
        if (root && kind === "sphere") show(room, true);
      },
    });
  }
  function show(i, fallback = false) {
    stop();
    const key = slot.dataset.gallery,
      house = key === "models",
      t = types[key];
    const list = house ? names : t.keys,
      k = list[i];
    room = i;
    selected.set(key, i);
    const id = house ? null : `${modelIndex(t.id)}${t.unit}-${k}`;
    if (!house && panoramas.has(id) && !viewer) initViewer();
    kind = house
      ? "model"
      : !fallback && viewer?.supported && panoramas.has(id)
        ? "sphere"
        : "video";
    root.dataset.kind = kind;
    const title = house ? names[i] : labels[k];
    root.querySelector(".atlas-caption").textContent = title;
    root.querySelector(".atlas-mode").textContent = house
      ? "3D · 360°"
      : kind === "sphere"
        ? "360°"
        : "Video";
    screen.innerHTML = house
      ? `<img src="media/turn/${i}/00.webp?v=${i === 2 ? 5 : 3}">`
      : thumbnail(t.id, t.unit, k, t.floors[0]);
    if (house) orbit();
    if (kind === "sphere") {
      screen.append(media);
      viewer.show(id, !held && !reduced());
    }
    if (kind === "video") {
      video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.src = interiorMovie(t.id, t.unit, k, t.floors[0]);
      video.poster = screen.firstChild.src;
      screen.append(video);
    }
    root
      .querySelectorAll("[data-shot]")
      .forEach((button, j) =>
        button.setAttribute("aria-pressed", String(i === j)),
      );
    toggle(!reduced());
  }
  function resize() {
    viewer?.resize?.();
    expand.innerHTML = icon(zoom.open ? "X" : "Maximize", 17);
    expand.title = zoom.open ? "Schließen" : "Vergrößern";
    expand.setAttribute("aria-label", expand.title);
  }
  function restore() {
    if (!root) return;
    zoom.onclose = null;
    zoom.close();
    slot.append(root);
    zoom.remove();
    if (video && spinning) toggle(true);
    resize();
    expand.focus({ preventScroll: true });
  }
  // Retain the current room and angle on the moving sheet, including cancelled turns.
  function follow(spread) {
    if (!root) return false;
    const next = spread.querySelector(
      '[data-gallery="' + slot.dataset.gallery + '"]',
    );
    if (!next) return false;
    slot = next;
    slot.replaceChildren(root);
    resize();
    if (video && spinning) toggle(true);
    return true;
  }
  function attach(spread) {
    if (follow(spread)) return;
    detach();
    slot = spread.querySelector(".atlas-slot");
    if (!slot) return;
    const key = slot.dataset.gallery,
      house = key === "models",
      t = types[key],
      list = house ? names : t.keys;
    root = document.createElement("div");
    root.className = "atlas";
    root.innerHTML = `<div class="atlas-pane">
    <div class="atlas-screen"></div>
    <span class="atlas-mode"></span><button class="atlas-expand"></button>
    <div class="atlas-strip"><button class="atlas-play"></button><span class="atlas-caption" aria-live="polite"></span><span class="atlas-hint">Ziehen zum Drehen</span></div>
   </div><div class="atlas-choices">${list.map((k, i) => `<button data-shot="${i}" title="${house ? k : labels[k]}" aria-label="${house ? k : labels[k]}">${house ? k : thumbnail(t.id, t.unit, k, t.floors[0])}</button>`).join("")}</div>`;
    slot.replaceChildren(root);
    screen = root.querySelector(".atlas-screen");
    expand = root.querySelector(".atlas-expand");
    play = root.querySelector(".atlas-play");
    root.onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b === play) return toggle(!spinning);
      if (b === expand) {
        if (zoom.open) return restore();
        document.querySelector("#page").append(zoom);
        zoom.append(root);
        zoom.onclose = restore;
        zoom.showModal();
        if (video && spinning) toggle(true);
        resize();
        expand.focus();
        return;
      }
      if (b.dataset.shot !== undefined) show(+b.dataset.shot);
    };
    resize();
    show(selected.get(key) ?? (house ? 0 : list.indexOf("living")));
  }
  function detach() {
    if (zoom.open) restore();
    stop();
    root = null;
  }
  return {
    attach,
    detach,
    prime() {
      if (!viewer) initViewer();
    },
    hold(value) {
      held = value;
      if (root && spinning) toggle(true);
    },
    dispose() {
      detach();
      zoom.remove();
      viewer?.dispose?.();
    },
  };
}
