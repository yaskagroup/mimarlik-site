import { enterFromPlan } from "./entrance";
import { roomsAt } from "./timeline";
import { houses, names, plans, source } from "./plans";
import { overview } from "./overview";
import {
  layout,
  apartmentRooms,
  roomPlayer,
  roomTake,
  roomTakes,
} from "./rooms";
import { floorFilm, itinerary, selection, wheelGesture } from "./navigation.js";
import { plate, section } from "./sections";
import "./style.css";
import "./residences.css";
import "./studio.css";
import "./daylight.css";
import {
  Info,
  Maximize,
  Minimize,
  RotateCcw,
  Route,
  X,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Map,
  ArrowUpRight,
  createElement,
} from "lucide";
const icons = {
  Info,
  Maximize,
  Minimize,
  RotateCcw,

  Route,
  X,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Map,
  ArrowUpRight,
};
const icon = (i, size = 19) =>
  createElement(icons[i], { width: size, height: size, "stroke-width": 1.7 })
    .outerHTML;
const $ = (s) => document.querySelector(s),
  stage = $("#stage"),
  dialog = $("dialog");
const btn = (go, i, label, cls = "circle glass") =>
  `<button class="${cls}" data-go="${go}" title="${label}" aria-label="${label}">${icon(i)}</button>`;
const levels = ["Erdgeschoss", "1. OG", "2. OG", "Dachgeschoss"];
const labels = {
  floor: "Etagenfilm",
  living: "Wohnbereich",
  kitchen: "Küche",
  dining: "Essbereich",
  bed: "Schlafzimmer",
  bed2: "Zimmer 2",
  bath: "Bad",
  hall: "Diele",
  balcony: "Balkon",
  deck: "Terrasse",
  garden: "Dachgarten",
  stairs: "Zugang",
};
let phase = "opening",
  progressBar,
  scrubber,
  playControl;
function home() {
  ui.innerHTML = `<div class="shade"></div>
    <div class="opening-title"><h1>Drei Häuser am Hang</h1>
    <span id="hover">Scrollen zum Erkunden</span></div>
    <div class="film-dock">
      <button data-go="explore"></button><div class="film-track"><div></div><input type="range" min="0" max="10000" value="0" aria-label="Position im Rundgang"></div>
      <button data-go="finish">Zur Auswahl ${icon("ArrowUpRight", 15)}</button>
    </div>
    <div class="house-index" hidden>${houses
      .map(
        (h, i) =>
          `<div class="house-column"><h2>${h.name}</h2><div class="levels">${Object.keys(
            h.floors,
          )
            .map(
              (_, j) =>
                `<button data-go="level-${i}-${j}" aria-label="${h.name} · ${levels[j]}">${["EG", "1. OG", "2. OG", "DG"][j]}</button>`,
            )
            .join("")}</div></div>`,
      )
      .join("")}</div>
     <button class="again" data-go="replay" hidden>${icon("RotateCcw", 14)} Rundgang wiederholen</button>`;
  progressBar = $(".film-track div");
  scrubber = $(".film-track input");
  scrubber.oninput = () => engine.scrub(scrubber.valueAsNumber / 10000);
  for (const button of ui.querySelectorAll(".levels button")) {
    const [, h, f] = button.dataset.go.split("-");
    button.onpointerenter = button.onfocus = () => engine.light(+h, +f);
    button.onpointerleave = button.onblur = () => engine.light();
  }
  playControl = $('[data-go="explore"]');
}
function setPhase(next) {
  phase = next;
  stage.dataset.phase = next;
  const done = next === "finish";
  $(".opening-title").hidden = done;
  if (done) history.replaceState(null, "", "?tour=finish");
  else if (location.search === "?tour=finish")
    history.replaceState(null, "", location.pathname);
  $(".house-index").hidden = !done;
  $(".again").hidden = !done;
  $(".film-dock").hidden = done;
  navState();
}
function progress(t, auto) {
  const step = Math.round(t * 1000) * 10;
  if (
    !scrubber.matches(":active") &&
    Math.abs(scrubber.valueAsNumber - step) >= 10
  )
    scrubber.value = step;
  progressBar.style.transform = "scaleX(" + t + ")";
  const state = auto ? "Anhalten" : "Automatisch erkunden";
  if (playControl.textContent !== state) playControl.textContent = state;
}
function select(key, options, value) {
  return `<details name="filters"><summary aria-label="${key} · ${options[value]}"><span>${options[value]}</span>${icon("ChevronDown", 15)}</summary><div class="options">${options.map((s, i) => `<button data-go="pick-${key}-${i}" aria-pressed="${i === value}">${s}${i === value ? icon("Check", 15) : ""}</button>`).join("")}</div></details>`;
}
document.addEventListener("pointerdown", (e) => {
  const open = $("details[open]");
  if (open && !open.contains(e.target)) open.open = false;
});
document.addEventListener("focusin", (e) => {
  const open = $("details[open]");
  if (open && !open.contains(e.target)) open.open = false;
});
const params = new URLSearchParams(location.search);
let house = 2,
  floor = 3,
  unit = 1,
  mode = "home",
  room = "living";
const storeys = () => Object.values(houses[house].floors);
const plan = () => source(house, floor);
const rooms = () => apartmentRooms(plan(), unit);
const route = () => itinerary(house, floor, unit);
function selectLevel(index, level) {
  ({ house, floor, unit } = selection(
    index,
    level,
    index === house ? unit : 1,
  ));
  open("plan", "living");
}
let guided = false;
const take = (id) =>
  id === "floor" ? floorFilm(house, floor) : roomTake(plan(), unit, id, floor);
const pad = (n) => String(n).padStart(2, "0");
stage.innerHTML = '<div id="scene"></div><div id="ui"></div>';
const ui = $("#ui");
stage.style.setProperty(
  "--arrival",
  `url("${new URL("media/arrival.webp", document.baseURI).href}")`,
);
const engine = overview($("#scene"), {
  phase: setPhase,
  step,
  arrived: () => onRoomEnd(true),
  interrupted: () => onRoomEnd(false),
  progress,
  error() {
    if (mode === "room" && plan() === 29) return residence(1);
    playControl.textContent = "Erneut laden";
  },
  hover(hit) {
    const el = $("#hover");
    if (el)
      el.textContent = hit
        ? names[hit.index] + " · " + levels[hit.floor]
        : "Scrollen zum Erkunden";
  },
  select(hit) {
    selectLevel(hit.index, hit.floor);
  },
  inspect(id) {
    house = 2;
    floor = 3;
    unit = 1;
    open(id ? "room" : "plan", id || "living");
  },
});
const player = roomPlayer($("#scene"), step, onRoomEnd);
function onRoomEnd(ended) {
  if (mode !== "room" || !guided) return;
  const next = nextIndoor();
  if (ended && next) return open("room", next, true);
  stopGuide();
}
function nextIndoor() {
  const list = route();
  return list[list.indexOf(room) + 1];
}
function stopGuide() {
  guided = false;
  ui.querySelector(".take-progress")?.remove();
  const url = new URL(location.href);
  url.searchParams.delete("auto");
  history.replaceState(null, "", url);
  refreshToggle();
}
function startGuide() {
  open("room", "floor", true);
}

function navState() {
  $("nav").hidden = mode === "home" && phase !== "finish";
  for (const b of document.querySelectorAll("nav button")) {
    const current =
      b.dataset.go ===
      (mode === "home" && phase !== "finish"
        ? "tour"
        : mode === "home"
          ? "finish"
          : mode);
    b.classList.toggle("active", current);
    if (current) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
}
function header() {
  $("nav").innerHTML = [
    ["finish", "Häuser"],
    ["plan", "Grundrisse"],
    ["room", "Räume"],
    ["tour", "Projektfilm"],
  ]
    .map(([id, name]) => '<button data-go="' + id + '">' + name + "</button>")
    .join("");
  $("#utilities").innerHTML =
    btn("info", "Info", "Projektinformationen") +
    btn(
      "full",
      document.fullscreenElement ? "Minimize" : "Maximize",
      "Vollbild",
    );
  navState();
}
function refreshToggle() {
  navState();
  const b = $('[data-go="auto"]');
  if (b)
    b.innerHTML = icon("Route", 15) + (guided ? " Tour beenden" : " Raumtour");
}
function open(next, id = room, auto = false, start) {
  if (next === "room" && !take(id)) next = "plan";
  guided = next === "room" && auto && route().includes(id);
  const from = mode;
  enterFromPlan(
    stage,
    from === "plan" && next === "room" && rooms().includes(id)
      ? ui.querySelector(
          `.cutaway g[data-unit="${unit}"][data-go="visit-${id}"]`,
        )
      : null,
  );
  delete stage.dataset.phase;
  mode = next;

  if (id === "floor" || rooms().includes(id)) room = id;
  else room = "living";
  labels.balcony = floor === 0 ? "Gartenterrasse" : "Balkon";

  stage.className = stage.classList.contains("entering")
    ? mode + " entering"
    : mode;
  if (mode !== "home") {
    const query = new URLSearchParams({ house: names[house], floor, unit });
    if (mode === "plan") query.set("plan", "1");
    else {
      query.set("room", room);
      if (guided) query.set("auto", "1");
    }
    history.replaceState(null, "", "?" + query);
  } else if (from !== "home") history.replaceState(null, "", location.pathname);
  if (mode !== "room") player.hide();
  if (mode === "home") {
    home();
    engine.show(mode, start);
  } else {
    if (mode === "plan") engine.show(mode, plan() === 29 ? "rooms" : null);
    residence();
  }
  navState();
}
function step(d) {
  if (mode !== "room") return;
  const list = route();
  const next = list[list.indexOf(room) + d];
  if (next) return open("room", next);
  if (d < 0) return open("plan");
  if (guided) stopGuide();
}
function finish() {
  if (mode !== "home") open("home", room, false, "finish");
  else engine.tour("finish");
}
function popup(html) {
  dialog.innerHTML = btn("close", "X", "Schließen") + html;
  dialog.showModal();
}
dialog.onclose = () => dialog.replaceChildren();
document.onfullscreenchange = header;
function floorMap() {
  const view = section(plan());
  const zone = (id, points, n) =>
    `<g class="${n === unit ? "local" : "neighbor"}" role="button" tabindex="0" data-go="visit-${id}" data-unit="${n}" aria-label="Whg. ${n} · ${labels[id]}"><polygon points="${points}"/></g>`;
  const surfaces =
    view.units
      .map((u, j) =>
        Object.entries(u)
          .map(([id, points]) => zone(id, points, j + 1))
          .join(""),
      )
      .join("") + (plan() === 29 ? zone("stairs", view.core, unit) : "");
  const layers = storeys()
    .map(
      (_, i) =>
        `<button data-go="pick-Etage-${i}" aria-label="${levels[i]}" aria-pressed="${i === floor}"><span>${["EG", "1. OG", "2. OG", "DG"][i]}</span><img alt="" src="media/rooms/${floorFilm(house, i)}.webp"></button>`,
    )
    .reverse()
    .join("");
  return `<div class="cutaway">${plate(plan(), "selected-floor", surfaces)}</div><div class="stack" role="group" aria-label="Etagen">${layers}</div>`;
}
function showFloor(filters, buttons, meta) {
  ui.innerHTML =
    filters +
    floorMap() +
    `<div class="plan-caption"><div><small>${names[house]} &nbsp; / &nbsp; Wohnung ${pad(unit)}${meta.draft ? " &nbsp; · &nbsp; Entwurf" : plan() === 29 ? "" : " &nbsp; · &nbsp; Typengrundriss"}</small><h2>${levels[floor]}</h2></div><button data-go="reference">${icon("Map", 16)}${meta.section ? "Modellschnitt" : "Originalplan"}</button><button data-go="auto">${icon("Route", 16)} Raumtour</button></div><div class="plan-rooms">${buttons}</div><div class="room-tag" hidden></div>`;
  const tag = $(".room-tag");
  if (rooms().includes(room) && !take(room)) {
    const region = $('.cutaway .local[data-go="visit-' + room + '"]');
    region?.classList.add("identified");
    const link = $('.plan-rooms [data-go="visit-' + room + '"]');
    link.classList.add("lit");
  }
  const groups = [...ui.querySelectorAll(".cutaway g")];
  for (const g of groups) {
    const b =
      g.classList.contains("local") &&
      ui.querySelector('.room-choice[data-go="' + g.dataset.go + '"]');
    function light() {
      if (g.classList.contains("lit")) return;
      g.classList.add("lit");
      if (b) b.classList.add("lit");
      tag.textContent = g.getAttribute("aria-label");
      const r = g.getBoundingClientRect();
      tag.style.left =
        Math.max(92, Math.min(innerWidth - 92, r.left + r.width / 2)) + "px";
      tag.style.top = Math.max(115, r.top - 36) + "px";
      tag.hidden = false;
    }
    function clear() {
      g.classList.remove("lit");
      if (b) b.classList.remove("lit");
      tag.hidden = true;
    }
    for (const el of [g, b].filter(Boolean)) {
      el.onpointermove = el.onfocus = light;
      el.onpointerleave = el.onblur = clear;
    }
  }
}
// Use the same room boundaries in the locator and in the full-size plan.
function locator() {
  const id = plan(),
    view = section(id);
  const floorView = room === "floor";
  const content =
    view.units
      .map((flat, j) =>
        Object.entries(flat)
          .map(([key, points]) => {
            const selected = unit === j + 1;
            const state = !selected
              ? "other"
              : floorView || room === key
                ? "here"
                : "nearby";
            return `<polygon class="${state}" points="${points}"/>`;
          })
          .join(""),
      )
      .join("") +
    (room === "stairs" ? `<polygon class="here" points="${view.core}"/>` : "");
  const flat = plans[id].units[unit - 1];
  const amenities = flat.garden
    ? "Dachgarten · Terrasse"
    : flat.balcony && floor > 0
      ? "Balkon"
      : "";
  const note = plans[id].draft
    ? "Entwurf"
    : id === 29
      ? "Dachgeschoss"
      : "Typengrundriss";
  return `<div class="locator">
    <button class="location-plate" data-go="plan" aria-label="Wohnung ${unit} im Grundriss öffnen">${plate(id, "locator", content)}</button>
    <div class="location-text">
    <small>${note}</small>
    <strong>Wohnung ${pad(unit)}</strong>
    <div>${flat.bed2 ? "3" : "2"} Zimmer${amenities ? " · " + amenities : ""}</div>
    <p>${layout(id, unit).detail}</p>
    </div>
  </div>`;
}
function residence(angle = 0) {
  const list = mode === "plan" ? ["floor", ...rooms()] : route(),
    i = list.indexOf(room),
    meta = plans[plan()];
  const filters = `<div class="filters glass">${select("Haus", names, house)}${select("Etage", levels.slice(0, storeys().length), floor)}${select(
    "Wohnung",
    meta.units.map((_, j) => "Whg. " + (j + 1)),
    unit - 1,
  )}</div>`;
  const buttons = list
    .map((id, j) =>
      mode === "plan"
        ? `<button class="room-choice" data-go="visit-${id}">${labels[id]}${take(id) ? "" : " · nur im Plan"}</button>`
        : `<button class="room-choice" data-go="visit-${id}" aria-label="${labels[id]}" aria-pressed="${mode === "room" && id === room}"><img src="${plan() === 29 && roomsAt[id] != null ? "media/sections/" + id : "media/rooms/" + take(id)}.webp" alt=""><span>${pad(j + 1)}</span>${labels[id]}${icon("ArrowUpRight", 15)}</button>`,
    )
    .join("");
  if (mode === "plan") return showFloor(filters, buttons, meta);
  const variants =
    room === "floor" ? [take(room)] : roomTakes(plan(), unit, room, floor);
  if (plan() === 29 && roomsAt[room] != null) variants.unshift(null);
  const angleControl =
    variants.length < 2
      ? ""
      : `<button class="angle" data-go="angle" title="Weitere Beispielaufnahme" aria-label="Weitere Beispielaufnahme">${icon("RotateCcw", 14)} Ansicht ${angle + 1}/${variants.length}</button>`;
  ui.innerHTML =
    filters +
    `<div class="shade"></div>${locator()}${angleControl}<div class="room-footer"><div class="room-info"><div><small>${pad(i + 1)} / ${pad(list.length)} &nbsp; · &nbsp; ${room === "floor" ? names[house] : room === "stairs" ? "Dachgeschoss" : "Beispielaufnahme"}</small><h2>${room === "floor" ? levels[floor] : labels[room]}</h2></div><button data-go="auto"></button>${btn("prev", "ChevronLeft", "Voriger Raum", "turn")}${btn("next", "ChevronRight", "Nächster Raum", "turn")}</div><div class="contact-sheet">${buttons}</div></div>`;
  $('[data-go="next"]').disabled = i === list.length - 1;
  if (!i) $('[data-go="prev"]').setAttribute("aria-label", "Zum Grundriss");
  const alternative = $(".angle");
  if (alternative)
    alternative.onclick = () => {
      if (guided) stopGuide();
      residence((angle + 1) % variants.length);
    };
  refreshToggle();
  const chosen = $(".room-choice[aria-pressed=true]");
  const strip = chosen.parentElement;
  strip.scrollLeft =
    chosen.offsetLeft - (strip.clientWidth - chosen.offsetWidth) / 2;
  if (variants[angle] === null) {
    player.hide();
    engine.visit(room);
  } else {
    engine.show("room");
    let progress;
    if (guided) {
      progress = document.createElement("div");
      progress.className = "take-progress";
      progress.setAttribute("aria-hidden", "true");
      chosen.append(progress);
    }
    player.show(
      variants[angle],
      guided && plan() !== 29 && nextIndoor() ? take(nextIndoor()) : null,
      progress,
    );
  }
}
document.onclick = (e) => {
  const b = e.target.closest("[data-go]"),
    a = b?.dataset.go;
  if (e.target === dialog || a === "close") return dialog.close();
  if (!a) return;

  if (a === "finish") return finish();
  if (a.startsWith("level-")) {
    const [, h, f] = a.split("-");
    return selectLevel(+h, +f);
  }
  if (a === "info")
    return popup(
      `<article><h2>Drei Häuser am Hang</h2><p>Wählen Sie unter Grundrisse das Haus, die Etage und die Wohnung. Bewegen Sie den Zeiger über den Plan oder öffnen Sie eine Aufnahme direkt aus der Raumliste.</p><p>Die Raumfilme zeigen beispielhafte Ausstattungen. Die Fensterausblicke veranschaulichen die Höhe der Etage. Sie zeigen nicht die genaue Aussicht jeder Wohnung. Projektaufnahmen und KI-generierte Szenen werden für ähnliche Wohnungen wiederverwendet. Der Etagenfilm markiert das gewählte Geschoss an der Fassade. Die möblierten Ansichten zeigen beispielhafte Grundrisse, die sich über mehrere Etagen wiederholen können. Entwürfe beruhen auf abgeleiteten Grundrissen.</p><p>Scrollen Sie durch den Rundgang oder wählen Sie „Automatisch erkunden“. Nach dem Rundgang wählen Sie die Etage an der Fassade oder unter dem Hausnamen. Der Projektfilm zeigt die Dachterrasse. Die Raumtour folgt der gewählten Wohnung. Die Markierung zeigt die aktuelle Position im Plan. Aufnahmen sind beispielhaft. Weitere Aufnahmen finden Sie unter „Ansicht“. In der Raumansicht wechseln Sie mit einer Wischbewegung oder den Pfeiltasten den Raum.</p></article>`,
    );
  if (a === "full") {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (document.documentElement.requestFullscreen)
      return document.documentElement
        .requestFullscreen()
        .catch(() => document.body.classList.toggle("focus"));
    return document.body.classList.toggle("focus");
  }
  if (a === "reference") {
    const meta = plans[plan()];
    const model = plans[storeys()[0]].section;
    const original = meta.section
      ? ""
      : `<figure><img src="media/kat-${plan()}.jpg" alt="Originalplan"><figcaption>${plan() === 29 ? "Dachgeschoss" : "Typengrundriss"}</figcaption></figure>`;
    const cut =
      plan() === 29
        ? ""
        : `<figure><img src="media/schnitt-${model}.svg" alt="Modellschnitt ${names[house]}"><figcaption>3ds Max · Gebäudeschnitt als Referenz</figcaption></figure>`;
    return popup(
      `<div class="references"><h2>${names[house]} · ${levels[floor]}</h2><div>${original}${cut}</div></div>`,
    );
  }
  if (a.startsWith("pick-")) {
    const [, key, n] = a.split("-"),
      value = Number(n);
    if (key === "Wohnung") {
      unit = value + 1;
      open("plan", "living");
    } else
      selectLevel(
        key === "Haus" ? value : house,
        key === "Etage" ? value : floor,
      );
    if (b.closest(".stack"))
      return $(".stack [aria-pressed=true]").focus({ preventScroll: true });
    ui.querySelectorAll(".filters summary")[
      ["Haus", "Etage", "Wohnung"].indexOf(key)
    ].focus({ preventScroll: true });
    return;
  }
  if (a.startsWith("visit-")) {
    if (b.dataset.unit) unit = Number(b.dataset.unit);
    return open("room", a.slice(6));
  }
  if (a === "prev" || a === "next") return step(a === "prev" ? -1 : 1);
  if (a === "auto") return guided ? stopGuide() : startGuide();
  if (a === "room") return open("room", mode === "room" ? room : "floor");
  if (a === "plan" && mode === "home" && phase !== "finish") {
    house = 2;
    floor = 3;
    unit = 1;
  }
  if (a === "home" || a === "plan") return open(a);
  if (a === "tour") {
    if (mode !== "home") return open("home", room, false, "full");
    return engine.tour();
  }
  if (a === "replay") return engine.tour("full");
  if (a === "explore") return engine.advance();
};
function fromPlan(direction) {
  if (direction > 0) open("room", "floor");
}
let origin;
stage.addEventListener("pointerdown", (e) => {
  origin =
    mode === "plan" &&
    e.isPrimary &&
    !e.target.closest("details,button,.plan-rooms")
      ? { x: e.clientX, y: e.clientY, id: e.pointerId }
      : null;
});
stage.addEventListener("pointermove", (e) => {
  if (
    origin?.id === e.pointerId &&
    e.buttons &&
    Math.abs(origin.y - e.clientY) > 12
  )
    stage.setPointerCapture(e.pointerId);
});
stage.addEventListener("pointercancel", () => (origin = null));
stage.addEventListener("pointerup", (e) => {
  const start = origin;
  origin = null;
  if (mode !== "plan" || !start || start.id !== e.pointerId) return;
  const dy = start.y - e.clientY;
  if (Math.abs(dy) > Math.max(45, Math.abs(start.x - e.clientX))) {
    fromPlan(dy);
  }
});
const gesture = wheelGesture();
document.addEventListener(
  "wheel",
  (e) => {
    if (
      e.defaultPrevented ||
      mode === "home" ||
      dialog.open ||
      e.ctrlKey ||
      e.target.closest("header,details,.plan-rooms,.contact-sheet") ||
      Math.abs(e.deltaX) >= Math.abs(e.deltaY)
    )
      return;
    e.preventDefault();
    const direction = gesture(e, performance.now(), innerHeight);
    if (direction) (mode === "plan" ? fromPlan : step)(direction);
  },
  { passive: false },
);
document.onkeydown = (e) => {
  if (dialog.open) return;
  const menu = e.target.closest("details");
  if (menu && ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
    e.preventDefault();
    menu.open = true;
    const items = [...menu.querySelectorAll("button")];
    let i = items.indexOf(e.target);
    if (e.key === "Home" || i < 0) i = 0;
    else if (e.key === "End") i = items.length - 1;
    else i = (i + items.length + (e.key === "ArrowUp" ? -1 : 1)) % items.length;
    items[i].focus();
    return;
  }
  if (mode === "plan" && !menu && ["ArrowDown", "ArrowUp"].includes(e.key)) {
    e.preventDefault();
    if (e.repeat) return;
    return fromPlan(e.key === "ArrowDown" ? 1 : -1);
  }
  if (e.key === "Escape") {
    const shown = $("details[open]");
    if (shown) {
      shown.open = false;
      shown.querySelector("summary").focus();
      return;
    }
    if (mode === "room") return open("plan");
    if (mode === "plan") return finish();
    return;
  }
  if (
    mode === "plan" &&
    e.target.matches("g[data-go]") &&
    ["Enter", " "].includes(e.key)
  ) {
    e.preventDefault();
    e.target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return;
  }
  if (
    mode === "room" &&
    !menu &&
    ["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown"].includes(e.key)
  ) {
    e.preventDefault();
    if (e.repeat) return;
    step(["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 1);
  }
};
header();
if (
  params.has("room") ||
  params.has("plan") ||
  params.has("house") ||
  params.has("floor")
) {
  const idx = houses.findIndex(
    (h) =>
      h.name.toLowerCase().replace("ß", "ss") ===
      params.get("house")?.toLowerCase().replace("ß", "ss"),
  );
  if (idx >= 0) house = idx;
  floor = Math.min(
    storeys().length - 1,
    Math.max(0, parseInt(params.get("floor")) || 0),
  );
  unit = Math.min(
    plans[plan()].units.length,
    Math.max(1, parseInt(params.get("unit")) || 1),
  );
  open(
    params.has("room") ? "room" : "plan",
    params.get("room"),
    params.has("room") && params.get("auto") === "1",
  );
} else {
  const start = params.get("tour");
  open(
    "home",
    room,
    false,
    [
      "full",
      "inside",
      "terrace",
      "outlook",
      "floors",
      "entry",
      "exit",
      "rooms",
      "finish",
    ].includes(start)
      ? start
      : null,
  );
}
