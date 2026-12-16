import { plans } from "./plans.js";

// Match the visible layout on each furnished plan. The eg/og variants
// share the plan family, but never infer the storey from a repeating plan.
// Each order describes the walk from the hall past the adjacent rooms.
const layouts = {
  28: [
    {
      living: "garten",
      bath: "passage",
      order: "kitchen living dining bath bed",
      detail: "Der Essplatz liegt an der schrägen Außenwand.",
    },
    {
      living: "garten",
      dining: "mitte",
      kitchen: "line",
      order: "kitchen dining living bed2 bed bath",
      detail: "Vom Flur gehen zwei Schlafzimmer und der offene Wohnbereich ab.",
    },
    {
      living: "garten",
      kitchen: "line",
      order: "kitchen dining living bath bed bed2",
      detail:
        "Ein langer Flur verbindet die beiden Schlafzimmer mit dem Wohnbereich.",
    },
  ],
  27: [
    {
      living: "mitte",
      kitchen: "line",
      order: "bed bed2 bath kitchen dining living",
      detail:
        "Die beiden Schlafzimmer liegen nebeneinander gegenüber dem Wohnbereich.",
    },
    {
      living: "mitte",
      compact: true,
      kitchen: "line",
      order: "bath kitchen living dining bed",
      detail: "Die Küche liegt am Flur, der Essplatz an der Gebäudeecke.",
    },
    {
      living: "strasse",
      compact: true,
      dining: "mitte",
      order: "bed bath kitchen dining living",
      detail: "Küche und Essplatz liegen nebeneinander am Wohnraum.",
    },
    {
      living: "garten",
      kitchen: "line",
      dining: "mitte",
      order: "bath bed kitchen dining living",
      detail: "Küche, Esstisch und Sofa folgen hintereinander.",
    },
  ],
  30: [
    {
      living: "strasse",
      dining: "mitte",
      kitchen: "line",
      bath: "passage",
      order: "bed bath kitchen dining living",
      detail:
        "Die Küchenzeile grenzt an das Bad. Der Essplatz liegt am Fenster.",
    },
    {
      living: "mitte",
      compact: true,
      kitchen: "line",
      order: "bed kitchen dining living bath",
      detail:
        "Das Schlafzimmer liegt hinter der Küche, das Bad neben dem Treppenhaus.",
    },
  ],
  29: [
    {
      detail:
        "Der Zugang führt über das Treppenhaus zur Wohnung mit Dachgarten und Terrasse.",
    },
  ],
};
export function layout(plan, unit) {
  return layouts[plan % 100]?.[unit - 1];
}

// An architectural plan can repeat across storeys. Always select the film by
// storey as well, including thumbnails, alternate angles and preloading.
const ground = {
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
  dining: ["dining-og1"],
  kitchen: ["kitchen-og1"],
  bed: ["main-og1"],
  bed2: ["bed-og1"],
  bath: ["vanity-og1"],
  hall: ["hall-og1"],
  balcony: ["room-balcony"],
};
const second = {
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
  const flat = layout(plan, unit);
  if (!flat) return [];
  if (floor !== 3) {
    const storey = ["eg", "og1", "og2"][floor];
    if (room === "bed" && flat.compact) return [...shots.bed2];
    if (room === "bath" && flat.compact) return ["passage-" + storey];
    if (["living", "dining", "kitchen", "bath"].includes(room) && flat[room])
      return [flat[room] + "-" + storey];
  }
  return [...(shots[room] ?? [])];
}

export function roomTake(plan, unit, room, floor) {
  return roomTakes(plan, unit, room, floor)[0];
}

export function indoorTour(plan, unit) {
  const available = apartmentRooms(plan, unit);
  const order =
    layout(plan, unit)?.order ?? "living dining kitchen bed bed2 bath";
  return ["hall", ...order.split(" ")].filter((id) => available.includes(id));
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
    // Keep one decoded frame on top, even when several clicks arrive
    // before the next video can play. Never retain an unready poster.
    if (active && !outgoing && active.readyState >= 2) {
      active.onplaying =
        active.onended =
        active.ontimeupdate =
        active.onerror =
          null;
      active.pause();
      outgoing = active;
    } else discard(active);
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
