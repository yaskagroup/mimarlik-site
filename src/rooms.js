import { plans } from "./plans.js";

// An architectural plan can repeat across storeys. Always select the film by
// storey as well, including thumbnails, alternate angles and preloading.
const ground = {
  living: ["living-eg"],
  dining: ["room-dining"],
  kitchen: ["room-kitchen"],
  bed: ["bed-ground"],
  bed2: ["room-bed2"],
  bath: ["room-bath"],
  hall: ["hall-eg"],
  // No verified ground-level patio shot.
  balcony: [],
};
const first = {
  living: ["room-living"],
  dining: ["dining-og1"],
  kitchen: ["kitchen-og1"],
  bed: ["main-og1"],
  bed2: ["bed-og1"],
  bath: ["room-bath", "project-bath"],
  hall: ["hall-og1"],
  balcony: ["room-balcony"],
};
const second = {
  living: ["living-og2"],
  dining: ["dining-og2"],
  kitchen: ["kitchen-og2"],
  bed: ["project-bed"],
  bed2: ["bed-og2"],
  bath: ["project-bath"],
  hall: ["project-hall"],
  balcony: ["balcony-og2"],
};
const roof = {
  living: ["tour-living", "project-living"],
  dining: ["dining-dg"],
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

const storeys = [ground, first, second, roof];

export function roomTakes(plan, unit, room, floor) {
  if (!apartmentRooms(plan, unit).includes(room)) return [];
  const shots = storeys[floor];
  if (
    !shots ||
    Boolean(plans[plan].ground) !== (floor === 0) ||
    (plan === 29) !== (floor === 3)
  )
    return [];
  return [...(shots[room] ?? [])];
}

export function roomTake(plan, unit, room, floor) {
  return roomTakes(plan, unit, room, floor)[0];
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
  let active, queued, outgoing, swipe;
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
    v.onended = v.onplaying = v.onerror = v.ontimeupdate = null;
    v.pause();
    v.remove();
    v.removeAttribute("src");
    v.load();
  }
  function releaseOutgoing() {
    discard(outgoing);
    outgoing = null;
  }
  function hide() {
    releaseOutgoing();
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
      if (v === active && v.paused) {
        releaseOutgoing();
        finished();
      }
    });
  }
  function show(key, next, progress) {
    const v = queued?.dataset.take === key ? queued : create(key);
    // Hold the last decoded frame over a preloaded successor until playback
    // starts. A manual jump or interrupted tour must release both layers.
    releaseOutgoing();
    if (v === queued && active?.ended) outgoing = active;
    else discard(active);
    if (queued !== v) discard(queued);
    queued = next ? create(next) : null;
    active = v;
    layer.hidden = false;
    layer.prepend(v);
    v.onplaying = releaseOutgoing;
    if (progress)
      v.ontimeupdate = () => {
        if (v.duration)
          progress.style.transform = `scaleX(${v.currentTime / v.duration})`;
      };
    v.onended = () => finished(true);
    v.onerror = () => {
      releaseOutgoing();
      finished(false);
    };
    play();
  }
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
