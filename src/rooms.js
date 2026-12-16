import { plans } from "./plans.js";

// Only the Dachgeschoss has a continuous camera path to the roof.
// Every alternate angle and cover has to respect the same restriction.
const interior = {
  living: ["room-living"],
  dining: ["room-dining"],
  kitchen: ["room-kitchen"],
  bed: ["project-bed"],
  bed2: ["room-bed2"],
  bath: ["room-bath", "project-bath"],
  hall: ["project-hall"],
  balcony: ["room-balcony"],
};
const roof = {
  living: ["tour-living", "project-living"],
  dining: ["room-dining"],
  kitchen: ["tour-kitchen", "project-kitchen"],
  bed: ["tour-bed", "project-bed"],
  bath: ["tour-bath", "project-bath"],
  hall: ["tour-hall", "project-hall"],
  garden: ["tour-garden"],
  stairs: ["project-entry"],
  deck: ["tour-deck"],
};

export function apartmentRooms(plan, unit) {
  const flat = plans[plan]?.units[unit - 1];
  if (!flat) return [];
  return [...(plan === 29 ? ["stairs"] : []), ...Object.keys(flat)];
}

export function roomTakes(plan, unit, room) {
  if (!apartmentRooms(plan, unit).includes(room)) return [];
  // There is no verified ground-level terrace shot in the archive.
  if (plans[plan].ground && room === "balcony") return [];
  if (plan !== 29 && room === "bed" && !plans[plan].units[unit - 1].bed2)
    return ["room-bed2"];
  return [...(plan === 29 ? roof : interior)[room]];
}

export function roomTake(plan, unit, room) {
  return roomTakes(plan, unit, room)[0];
}

export function indoorTour(plan, unit) {
  const available = apartmentRooms(plan, unit);
  return ["hall", "living", "dining", "kitchen", "bed", "bed2", "bath"].filter(
    (id) => available.includes(id),
  );
}

export function roomPlayer(scene, step, finished) {
  const layer = document.createElement("div");
  layer.className = "room-film";
  layer.hidden = true;
  scene.append(layer);
  let active,
    queued,
    swipe,
    stamp = -Infinity,
    delta = 0,
    previous = -Infinity;
  function create(key) {
    const video = document.createElement("video");
    video.playsInline = video.muted = video.defaultMuted = true;
    video.preload = "auto";
    video.poster = "media/rooms/" + key + ".webp";
    video.src = "media/rooms/" + key + ".mp4";
    video.dataset.take = key;
    return video;
  }
  function discard(v) {
    if (!v) return;
    v.onended = v.onplaying = v.onerror = null;
    v.pause();
    v.remove();
    v.removeAttribute("src");
    v.load();
  }
  function hide() {
    discard(active);
    discard(queued);
    active = queued = null;
    layer.hidden = true;
    swipe = null;
  }
  function play() {
    const v = active;
    if (!v) return;
    v.play().catch(() => {
      if (v === active && v.paused) finished();
    });
  }
  function show(key, next) {
    if (layer.hidden) {
      previous = stamp = performance.now();
      delta = Infinity;
    }
    const v = queued?.dataset.take === key ? queued : create(key);
    if (queued !== v) discard(queued);
    queued = next ? create(next) : null;
    discard(active);
    active = v;
    layer.hidden = false;
    layer.append(v);
    v.onended = () => finished(true);
    v.onerror = () => finished(false);
    play();
  }
  // A trackpad sends a long train of events for one swipe. Do not
  // accidentally skip several rooms while the gesture is coasting.
  layer.onwheel = (e) => {
    if (e.ctrlKey || !e.deltaY) return;
    e.preventDefault();
    const now = performance.now();
    const d =
      e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (now - previous > 160 || d * delta < 0) delta = 0;
    previous = now;
    if (now - stamp < 620 || !Number.isFinite(delta)) return;
    delta += d;
    if (Math.abs(delta) < 35) return;
    stamp = now;
    step(Math.sign(delta));
    delta = Math.sign(delta) * Infinity;
  };
  layer.onpointerdown = (e) => {
    swipe = [e.clientX, e.clientY];
    layer.setPointerCapture(e.pointerId);
  };
  layer.onpointercancel = () => (swipe = null);
  layer.onpointerup = (e) => {
    if (!swipe) return;
    const dx = swipe[0] - e.clientX,
      dy = swipe[1] - e.clientY;
    swipe = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 35)
      step(Math.sign(Math.abs(dx) > Math.abs(dy) ? dx : dy));
    else if (active?.paused) play();
  };
  return { hide, show };
}
