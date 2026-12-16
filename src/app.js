import { enterFromPlan } from "./entrance";
import { roomsAt } from "./timeline";
import { houses, names, plans, source } from "./plans";
import { overview } from "./overview";
import {
  apartmentRooms,
  indoorTour,
  roomPlayer,
  roomTake,
  roomTakes,
} from "./rooms";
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
  $(".opening-title").setAttribute("aria-hidden", next !== "opening");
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
const filmed = () =>
  plan() === 29
    ? rooms()
    : [...route(), ...(take("balcony") ? ["balcony"] : [])];
const route = () => indoorTour(plan(), unit);
let guided = false;
const take = (id) => roomTake(plan(), unit, id);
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
    house = hit.index;
    floor = hit.floor;
    unit = 1;
    open("plan", "living");
  },
  inspect(id) {
    house = 2;
    floor = 3;
    unit = 1;
    open(id ? "room" : "plan", id || "living");
  },
});
const player = roomPlayer($("#scene"), step, (ended) => {
  if (mode !== "room" || !guided) return;
  const next = nextIndoor();
  if (ended && next) return open("room", next, true);
  if (ended) return open("plan");
  stopGuide();
});
function nextIndoor() {
  const list = route();
  return list[list.indexOf(room) + 1];
}
function stopGuide() {
  guided = false;
  const url = new URL(location.href);
  url.searchParams.delete("auto");
  history.replaceState(null, "", url);
  refreshToggle();
}
function startGuide() {
  open("room", plan() === 29 ? "stairs" : route()[0], true);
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
  if (next === "room" && auto && plan() === 29)
    return open("home", id, false, "rooms");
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

  if (rooms().includes(id)) room = id;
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
  const list = plan() === 29 || room === "balcony" ? filmed() : route(),
    i = list.indexOf(room);
  if (i + d < 0 || i + d >= list.length) {
    lastWheel = performance.now();
    accumulated = Math.sign(d) * Infinity;
    return open("plan");
  }
  open("room", list[i + d]);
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
      (id, i) =>
        `<button data-go="pick-Etage-${i}" aria-label="${levels[i]}" aria-pressed="${i === floor}"><span>${["EG", "1. OG", "2. OG", "DG"][i]}</span><img alt="" src="media/sections/${id % 100}.webp"></button>`,
    )
    .reverse()
    .join("");
  return `<div class="cutaway">${plate(plan(), "selected-floor", surfaces)}</div><div class="stack" role="group" aria-label="Etagen">${layers}</div>`;
}
function showFloor(filters, buttons, meta) {
  ui.innerHTML =
    filters +
    floorMap() +
    `<div class="plan-caption"><div><small>${names[house]} &nbsp; / &nbsp; Wohnung ${pad(unit)}${meta.draft ? " &nbsp; · &nbsp; Entwurf" : ""}</small><h2>${levels[floor]}</h2></div><button data-go="reference">${icon("Map", 16)}${meta.section ? "Modellschnitt" : "Originalplan"}</button><button data-go="auto">${icon("Route", 16)} Raumtour</button></div><div class="plan-rooms">${buttons}</div><div class="room-tag" hidden></div>`;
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
function residence(angle = 0) {
  const list = mode === "plan" ? rooms() : filmed(),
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
  const variants = roomTakes(plan(), unit, room);
  if (plan() === 29 && roomsAt[room] != null) variants.unshift(null);
  const angleControl =
    variants.length < 2
      ? ""
      : `<button class="angle" data-go="angle" title="Weitere Beispielaufnahme" aria-label="Weitere Beispielaufnahme">${icon("RotateCcw", 14)} Ansicht ${angle + 1}/${variants.length}</button>`;
  ui.innerHTML =
    filters +
    `<div class="shade"></div>${angleControl}<div class="room-footer"><div class="room-info"><div><small>${pad(i + 1)} / ${pad(list.length)} &nbsp; · &nbsp; ${room === "stairs" ? "Dachgeschoss" : "Beispielaufnahme"}</small><h2>${labels[room]}</h2></div><button data-go="auto"></button>${btn("prev", "ChevronLeft", "Voriger Raum", "turn")}${btn("next", "ChevronRight", "Nächster Raum", "turn")}</div><div class="contact-sheet">${buttons}</div></div>`;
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
    player.show(
      variants[angle],
      guided && nextIndoor() ? take(nextIndoor()) : null,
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
    house = Number(h);
    floor = Number(f);
    unit = 1;
    return open("plan", "living");
  }
  if (a === "info")
    return popup(
      `<article><h2>Drei Häuser am Hang</h2><p>Wählen Sie unter Grundrisse das Haus, die Etage und die Wohnung. Bewegen Sie den Zeiger über den Plan oder öffnen Sie eine Aufnahme direkt aus der Raumliste.</p><p>Die Raumfilme zeigen beispielhafte Ausstattungen. Projektaufnahmen und KI-generierte Szenen werden für ähnliche Wohnungen wiederverwendet. Die möblierten Etagenansichten sind nicht maßstäblich. Entwürfe beruhen auf abgeleiteten Grundrissen.</p><p>Scrollen Sie durch den Rundgang oder wählen Sie „Automatisch erkunden“. Nach dem Rundgang wählen Sie die Etage an der Fassade oder unter dem Hausnamen. Der Projektfilm zeigt die Dachterrasse. Die Raumtour folgt der gewählten Wohnung. Aufnahmen sind beispielhaft. Weitere Aufnahmen finden Sie unter „Ansicht“. In der Raumansicht wechseln Sie mit einer Wischbewegung oder den Pfeiltasten den Raum.</p></article>`,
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
    const key = plans[plan()].section;
    return popup(
      `<img src="media/${key ? "schnitt-" + key + ".svg" : "kat-" + plan() + ".jpg"}" alt="Projektplan">`,
    );
  }
  if (a.startsWith("pick-")) {
    const [, key, n] = a.split("-"),
      value = Number(n);
    const oldFloor = floor;
    if (key === "Haus") {
      house = value;
      floor = Math.min(floor, storeys().length - 1);
      unit = 1;
    }
    if (key === "Etage") {
      floor = value;
      if (oldFloor !== floor) unit = 1;
    }
    if (key === "Wohnung") unit = value + 1;
    open("plan", "living");
    if (key === "Wohnung") {
      for (const el of ui.querySelectorAll(".cutaway .local polygon"))
        el.animate([{ fillOpacity: 0.34 }, { fillOpacity: 0 }], {
          duration: 900,
        });
    }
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
  if (a === "room") return open("room", mode === "room" ? room : "living");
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
let lastWheel = -Infinity,
  accumulated = 0;
function fromPlan(direction) {
  if (direction < 0) return finish();
  startGuide();
}
if (window.PointerEvent) {
  let origin;
  stage.addEventListener("pointerdown", (e) => {
    origin =
      mode === "plan" && !e.target.closest("details,button") ? e.clientY : null;
  });
  stage.addEventListener("pointerup", (e) => {
    if (mode === "plan" && origin != null && Math.abs(e.clientY - origin) > 45)
      fromPlan(origin - e.clientY);
    origin = null;
  });
}
document.addEventListener(
  "wheel",
  (e) => {
    if (
      e.defaultPrevented ||
      mode !== "plan" ||
      dialog.open ||
      e.ctrlKey ||
      e.target.closest("details,.plan-rooms")
    )
      return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheel > 150 || e.deltaY * accumulated < 0) accumulated = 0;
    lastWheel = now;
    accumulated += e.deltaY * (e.deltaMode ? 16 : 1);
    if (Number.isFinite(accumulated) && Math.abs(accumulated) > 45) {
      engine.blockGesture();
      fromPlan(accumulated);
      accumulated = 0;
    }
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
    return fromPlan(e.key === "ArrowDown" ? 1 : -1);
  }
  if (e.key === "Escape") {
    const shown = $("details[open]");
    if (shown) {
      shown.open = false;
      shown.querySelector("summary").focus();
      return;
    }
    return open(mode === "room" ? "plan" : "home");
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
    step(["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 1);
  }
};
header();
if (params.has("room") || params.has("plan")) {
  const idx = houses.findIndex(
    (h) => h.name.toLowerCase() === params.get("house")?.toLowerCase(),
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
