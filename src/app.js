import { seasonFilm } from "./seasons.js";
import { houses, names, plans, source } from "./plans";
import { overview } from "./overview";
import { apartmentRooms, roomPlayer, roomTake } from "./rooms";
import { floorFilm, itinerary, selection, wheelGesture } from "./navigation.js";
import {
  floorOutline,
  unitCount,
  unitPolygons,
  plate,
  section,
  camera,
  thumbnail,
  modelURL,
  modelIndex,
} from "./sections";
import dims from "../data/room-dims.json";
import { panoramaViewer, panoramas } from "./pano.js";
import { hasTurntable, turntable } from "./turntable.js";
import { book } from "./book.js";
import "./style.css";
import "./residences.css";
import "./studio.css";
import "./daylight.css";
import "./tour-ui.css";
import {
  Info,
  Maximize,
  Minimize,
  RotateCcw,
  Play,
  Pause,
  Route,
  X,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Map,
  ArrowUpRight,
  Rotate3d,
  Plus,
  Minus,
  Scan,
  createElement,
} from "lucide";
const icons = {
  Plus,
  Minus,
  Scan,
  Rotate3d,
  Info,
  Maximize,
  Minimize,
  RotateCcw,
  Play,
  Pause,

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
  bed3: "Zimmer 3",
  bath: "Bad",
  hall: "Diele",
  terrace: "Dachterrasse",
};
let phase = "opening",
  progressBar,
  scrubber,
  playControl;
function home() {
  ui.innerHTML = `<div class="shade"></div>
    <div class="opening-title"><span id="hover">Scrollen zum Erkunden</span></div>
    <div class="film-dock">
      <button data-go="explore" aria-label="Film abspielen" title="Film abspielen">${icon("Play", 18)}</button>
      <button data-go="finish">Zu den Häusern ${icon("ArrowUpRight", 16)}</button><div class="film-track"><div></div><input type="range" min="0" max="10000" value="0" aria-label="Position im Rundgang"></div>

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
     <div class="apartments" role="group" hidden></div>
`;
  progressBar = $(".film-track div");
  scrubber = $(".film-track input");
  scrubber.oninput = () => engine.scrub(scrubber.valueAsNumber / 10000);
  for (const button of ui.querySelectorAll(".levels button")) {
    const [, h, f] = button.dataset.go.split("-");
    button.onpointerenter = button.onfocus = () => engine.light(+h, +f);
    button.onpointerleave = button.onblur = () => engine.light(house, floor);
  }
  playControl = $('[data-go="explore"]');
}
// Storey and flat facts slide in from the right in their own panel; the
// page moves aside for it, so nothing is hidden underneath.
document.body.insertAdjacentHTML(
  "beforeend",
  '<div id="side-card" role="complementary" aria-live="polite" hidden></div>',
);
let cardTimer;
// On phones the side card is a bottom sheet; its head opens it fully.
document.addEventListener("click", (e) => {
  const head = e.target.closest("#side-card .card-head");
  if (head && !e.target.closest("button"))
    $("#side-card").classList.toggle("expanded");
});
function sideCard(html = "") {
  const panel = $("#side-card");
  const open = !panel.hidden && !panel.classList.contains("closing");
  clearTimeout(cardTimer);
  if (!html) {
    if (!open) return;
    // Slide out first, then give the page its width back.
    panel.classList.add("closing");
    cardTimer = setTimeout(() => {
      panel.hidden = true;
      panel.innerHTML = "";
      panel.classList.remove("closing");
      document.body.classList.remove("with-card");
      dispatchEvent(new Event("resize"));
    }, 260);
    return;
  }
  panel.classList.remove("closing");
  panel.innerHTML = html;
  // A new card slides in; a card that changes while open only refreshes.
  panel.firstElementChild?.classList.add(open ? "swap" : "arrive");
  if (!open) {
    panel.hidden = false;
    document.body.classList.add("with-card");
    dispatchEvent(new Event("resize"));
  }
}
const cardRow = (go, name, value, note) =>
  `<li><button data-go="${go}"><span class="card-name">${name}</span><span class="card-value">${value}${note ? `<em>${note}</em>` : ""}</span>${icon("ChevronRight", 14)}</button></li>`;
let filmPlaying = false;
function setPhase(next) {
  // When the film plays through to its end the visitor goes straight on to
  // the Grundrisse; picking "Häuser" in the navigation still stops here.
  const ended = next === "finish" && phase === "film" && filmPlaying;
  phase = next;
  if (ended)
    setTimeout(() => {
      if (phase === "finish" && mode === "home") open("plan");
    }, 900);
  stage.dataset.phase = next;
  const done = next === "finish";
  $(".opening-title").hidden = done;
  $(".apartments").hidden = !done;
  if (done) showApartments();
  else if (new URLSearchParams(location.search).get("tour") === "finish")
    setFilmUrl();
  $(".house-index").hidden = !done;
  for (const action of ui.querySelectorAll(".again")) action.hidden = !done;
  $(".film-dock").hidden = done;
  navState();
}
function progress(t, auto) {
  filmPlaying = !!auto;
  const step = Math.round(t * 1000) * 10;
  if (
    !scrubber.matches(":active") &&
    Math.abs(scrubber.valueAsNumber - step) >= 10
  )
    scrubber.value = step;
  progressBar.style.transform = "scaleX(" + t + ")";
  const state = auto ? "Film pausieren" : "Film abspielen";
  if (playControl.title !== state) {
    playControl.title = state;
    playControl.setAttribute("aria-label", state);
    playControl.innerHTML = icon(auto ? "Pause" : "Play", 18);
  }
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
let season = seasonFilm(
  params.get("time") === "night" ? "evening" : params.get("season"),
);
let house = 0,
  floor = 0,
  unit = 1,
  mode = "home",
  room = "living";
const winterTour = () => season?.key === "winter";
// Katalog and Kontakt are pages over the stage, with their own history step.
// Contact details shown on the Kontakt page; the form writes to the e-mail
// address (opening the visitor's mail program). Empty fields are left out.
const CONTACT = {
  company: "YASKA",
  address: "",
  phone: "",
  email: "",
  hours: "",
};
const CONTACT_EMAIL = CONTACT.email;
document.body.insertAdjacentHTML(
  "beforeend",
  '<div id="page" role="region" hidden></div>',
);
let page = null;
// One entry per flat type: each house uses one Typengrundriss for its floors.
function catalogEntries() {
  const list = [];
  houses.forEach((h, hi) => {
    const byModel = new globalThis.Map(); // "Map" is the lucide icon here
    Object.values(h.floors).forEach((id, fi) => {
      const m = modelIndex(id);
      if (!byModel.has(m)) byModel.set(m, { id, floors: [] });
      byModel.get(m).floors.push(fi);
    });
    for (const { id, floors } of byModel.values())
      plans[id].units.forEach((_, j) =>
        list.push({ house: hi, id, unit: j + 1, floors }),
      );
  });
  return list;
}
function flatCrop(id, n) {
  const pts = (unitPolygons(id)[n - 1] ?? "")
    .split(" ")
    .filter(Boolean)
    .map((p) => p.split(",").map(Number));
  if (!pts.length) return plate(id, "thumbnail");
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - 8,
    y0 = Math.min(...ys) - 8;
  return plate(
    id,
    "flat-crop",
    `<polygon class="crop-edge" points="${pts.map((p) => p.join(",")).join(" ")}"/>`,
    `${x0} ${y0} ${Math.max(...xs) - x0 + 8} ${Math.max(...ys) - y0 + 8}`,
  );
}
// The catalogue as a notebook: a cloth cover, then spreads of two pages
// (see src/book.js). Every page carries a running head and a folio; plan
// pages carry a title block as on a drawing sheet.
function catalogSpreads() {
  const entries = catalogEntries();
  const flatsBuilt = entries.reduce((n, e) => n + e.floors.length, 0);
  const areas = entries.map((e) => flatArea(e.id, e.unit)).filter(Boolean);
  const short = ["EG", "1. OG", "2. OG", "DG"];
  const films = ["gartenhaus", "mittelhaus", "strassenhaus"];
  const types = entries.map((e, i) => {
    const keys = apartmentRooms(e.id, e.unit);
    return {
      ...e,
      code: "ABCDEFGHIJKL"[i],
      keys,
      area: flatArea(e.id, e.unit),
      beds: keys.filter((k) => /^bed/.test(k)).length,
      baths: keys.filter((k) => /^bath/.test(k)).length,
    };
  });
  const mark = `<svg class="pg-mark" viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 35V14L21 4V40M10 39V18L21 12M28 37V10L40 17V32M34 34V14"/></svg>`;
  const film = (src, poster) =>
    `<video class="pg-film" src="${src}" poster="${poster}" muted loop playsinline autoplay preload="metadata"></video>`;
  let n = 0;
  // Running head on top, folio at the outer foot of every page.
  const sheet = (section, body, cls = "") => {
    n += 1;
    return `<div class="pg ${cls}"><div class="pg-run"><span>Drei Häuser am Hang</span><span>${section}</span></div>${body}<div class="pg-folio"><b>${String(n).padStart(2, "0")}</b><span>YASKA</span></div></div>`;
  };
  const bleed = (inner, caption = "") => {
    n += 1;
    return `<div class="pg pg-bleed">${inner}${caption ? `<span class="pg-caption">${caption}</span>` : ""}</div>`;
  };
  const spreads = [];
  // Closed book: the cloth cover alone.
  spreads.push([
    null,
    `<div class="pg pg-cloth">${mark}<span class="pg-cloth-name">YASKA</span><div class="pg-cloth-title">Drei Häuser<br>am Hang</div><span class="pg-cloth-foot">Katalog der Wohnungen · ${new Date().getFullYear()}</span></div>`,
  ]);
  spreads.push([
    bleed(
      film("media/seasons/summer.mp4", "media/seasons/summer.webp"),
      "Sommer am Hang",
    ),
    sheet(
      "Titel",
      `<div class="pg-mid"><span class="kicker">YASKA · Katalog</span><div class="pg-title">Drei Häuser<br>am Hang</div><p class="pg-lead">${flatsBuilt} Wohnungen in drei Häusern. Grundrisse, Flächen und Räume aller ${types.length} Wohnungstypen.</p></div>`,
    ),
  ]);
  spreads.push([
    sheet(
      "Einführung",
      `<span class="kicker">Das Projekt</span><div class="pg-h2">Wohnen am Hang</div>
      <p class="pg-text pg-drop">Drei Häuser stehen gestaffelt an einem Hang: das Gartenhaus oben am Waldrand, das Mittelhaus in der Mitte und das Straßenhaus zur Straße hin. Jedes Haus hat seinen eigenen Typengrundriss, der sich über die Geschosse wiederholt.</p>
      <p class="pg-text">Die Wohnungen haben zwischen ${metres(Math.min(...areas))} und ${metres(Math.max(...areas))} m² Wohnfläche. Alle Flächen sind aus dem 3D-Modell abgeleitet und gerundet; sie ersetzen keine verbindlichen Planmaße.</p>
      <dl class="pg-facts"><div><dt>Häuser</dt><dd>${houses.length}</dd></div><div><dt>Wohnungen</dt><dd>${flatsBuilt}</dd></div><div><dt>Typen</dt><dd>${types.length}</dd></div></dl>`,
    ),
    sheet(
      "Inhalt",
      `<span class="kicker">Inhalt</span><div class="pg-h2">Wohnungstypen</div>
      <ol class="pg-toc">${types
        .map(
          (t) =>
            `<li><span class="toc-code">${t.code}</span><span class="toc-name">${names[t.house]}<em>Wohnung ${pad(t.unit)} · ${t.keys.length} Räume</em></span><span class="toc-dots"></span><span class="toc-area">${t.area ? metres(t.area) + " m²" : "–"}</span></li>`,
        )
        .join("")}</ol>`,
    ),
  ]);
  houses.forEach((h, hi) => {
    const mine = types.filter((t) => t.house === hi);
    spreads.push([
      bleed(
        film(
          `media/inside/${films[hi]}.mp4?v=2`,
          `media/inside/${films[hi]}.webp?v=2`,
        ),
        `${h.name} · innen`,
      ),
      sheet(
        h.name,
        `<div class="pg-mid"><span class="pg-num">0${hi + 1}</span><div class="pg-h1">${h.name}</div>
        <p class="pg-text">${Object.keys(h.floors).length} Geschosse · ${mine.reduce((a, t) => a + t.floors.length, 0)} Wohnungen · ${mine.length} ${mine.length === 1 ? "Typ" : "Typen"}</p>
        <ul class="pg-types">${mine.map((t) => `<li><span>Typ ${t.code}</span><span>Wohnung ${pad(t.unit)}</span><span>${t.area ? metres(t.area) + " m²" : "–"}</span></li>`).join("")}</ul></div>`,
        "pg-house",
      ),
    ]);
    for (const t of mine) {
      const flat = dims[modelIndex(t.id)]?.[t.unit - 1] ?? {};
      const rooms = t.keys
        .map((k) => {
          const r = flat[k];
          return `<li><span>${labels[k]}</span><span class="toc-dots"></span><span>${r ? (r.open ? "offen" : metres(r.area) + " m²") : "–"}</span></li>`;
        })
        .join("");
      const pics = ["living", "bed"]
        .filter((k) => t.keys.includes(k))
        .map(
          (k, i) =>
            `<figure>${thumbnail(t.id, t.unit, k, t.floors[0])}<figcaption><b>${i + 1}</b>${labels[k]}</figcaption></figure>`,
        )
        .join("");
      const plate = n + 1;
      spreads.push([
        sheet(
          `${h.name} · Typ ${t.code}`,
          `<div class="pg-sheet">${flatCrop(t.id, t.unit)}</div>
          <table class="pg-titleblock"><tbody>
            <tr><th>Projekt</th><td>Drei Häuser am Hang</td><th>Typ</th><td>${t.code}</td></tr>
            <tr><th>Haus</th><td>${h.name} · Wohnung ${pad(t.unit)}</td><th>Blatt</th><td>${String(plate).padStart(2, "0")}</td></tr>
            <tr><th>Geschosse</th><td>${t.floors.map((f) => short[f]).join(", ")}</td><th>Maßstab</th><td>o. M.</td></tr>
          </tbody></table>`,
          "pg-plan",
        ),
        sheet(
          `${h.name} · Typ ${t.code}`,
          `<span class="kicker">Typ ${t.code} · ${h.name}</span>
          <div class="pg-h2 pg-area">${t.area ? metres(t.area) + "<small> m²</small>" : "–"}</div>
          <p class="pg-meta">${t.keys.length} Räume · ${t.beds || "–"} Schlafzimmer · ${t.baths || "–"} ${t.baths > 1 ? "Bäder" : "Bad"}</p>
          <ul class="pg-rooms">${rooms}</ul>
          <div class="pg-pics">${pics}</div>
          <div class="pg-actions"><button data-go="cat-open-${t.house}-${t.floors[0]}-${t.unit}">Wohnung ansehen</button><button class="ghost" data-go="cat-ask-${t.house}-${t.floors[0]}-${t.unit}">Anfragen</button></div>`,
        ),
      ]);
    }
  });
  spreads.push([
    sheet(
      "Kontakt",
      `<div class="pg-mid"><span class="kicker">Kontakt</span><div class="pg-h1">Interesse an einer Wohnung?</div><p class="pg-text">Schreiben Sie uns, wir melden uns zeitnah.</p><div class="pg-actions"><button data-go="contact">Kontakt aufnehmen</button><button class="ghost" data-go="print">PDF speichern</button></div></div>`,
    ),
    bleed(
      `<img src="media/main-arrival.webp?v=51" alt="">`,
      "Die drei Häuser im Winter",
    ),
  ]);
  return spreads;
}
function catalogPage() {
  return `<div class="catalog-book"></div><div class="catalog-print">${catalogSpreads()
    .flat()
    .filter((p) => p !== null)
    .map((p) => `<div class="print-page">${p}</div>`)
    .join("")}</div>`;
}
function contactPage(about = "") {
  const options = catalogEntries()
    .map((e) => {
      const v = `${names[e.house]} · Wohnung ${pad(e.unit)}`;
      return `<option${v === about ? " selected" : ""}>${v}</option>`;
    })
    .join("");
  return `<div class="page-inner contact">
    <div class="page-head"><span class="kicker">Drei Häuser am Hang</span><div class="ph1" role="heading" aria-level="1">Kontakt</div><p>Sie interessieren sich für eine Wohnung? Schreiben Sie uns, wir melden uns zeitnah.</p></div>
    <div class="contact-grid">
    <div class="contact-details">
      <div class="ph3" role="heading" aria-level="2">${CONTACT.company}</div>
      ${
        [
          ["Adresse", CONTACT.address.replace(/\n/g, "<br>")],
          [
            "Telefon",
            CONTACT.phone &&
              `<a href="tel:${CONTACT.phone.replace(/[^+\d]/g, "")}">${CONTACT.phone}</a>`,
          ],
          [
            "E-Mail",
            CONTACT.email &&
              `<a href="mailto:${CONTACT.email}">${CONTACT.email}</a>`,
          ],
          ["Sprechzeiten", CONTACT.hours],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => `<dl><dt>${k}</dt><dd>${v}</dd></dl>`)
          .join("") ||
        '<p class="contact-missing">Adresse, Telefon und E-Mail folgen.</p>'
      }
    </div>
    <form class="contact-form" novalidate>
      <label><span>Name</span><input name="name" autocomplete="name" required></label>
      <label><span>E-Mail</span><input name="email" type="email" autocomplete="email" required></label>
      <label><span>Telefon <em>optional</em></span><input name="phone" type="tel" autocomplete="tel"></label>
      <label><span>Interesse</span><select name="about"><option value="">Allgemeine Anfrage</option>${options}</select></label>
      <label class="wide"><span>Nachricht</span><textarea name="message" rows="5"></textarea></label>
      <label class="consent wide"><input type="checkbox" name="consent" required><span>Ich bin einverstanden, dass meine Angaben zur Bearbeitung der Anfrage verwendet werden.</span></label>
      <div class="wide form-foot"><button type="submit">Anfrage senden ${icon("ArrowUpRight", 15)}</button><p class="form-note" role="status"></p></div>
    </form>
    </div>
  </div>`;
}
function showPage(name, about) {
  const el = $("#page");
  page = name;
  sideCard();
  if (!name) {
    el.hidden = true;
    el.innerHTML = "";
    document.body.classList.remove("on-page");
    navState();
    return;
  }
  el.innerHTML = name === "catalog" ? catalogPage() : contactPage(about);
  el.hidden = false;
  const shelf = el.querySelector(".catalog-book");
  if (shelf) book(shelf, catalogSpreads());
  el.scrollTop = 0;
  document.body.classList.add("on-page");
  const query = new URLSearchParams({
    page: name === "catalog" ? "katalog" : "kontakt",
  });
  navigate("?" + query);
  navState();
  const form = el.querySelector(".contact-form");
  if (form)
    form.onsubmit = (e) => {
      e.preventDefault();
      const note = form.querySelector(".form-note");
      if (!form.reportValidity()) return;
      const d = new FormData(form);
      const body = `Name: ${d.get("name")}\nE-Mail: ${d.get("email")}\nTelefon: ${d.get("phone") || "–"}\nInteresse: ${d.get("about") || "Allgemeine Anfrage"}\n\n${d.get("message") || ""}`;
      if (!CONTACT_EMAIL) {
        note.textContent =
          "Das Kontaktformular ist noch nicht mit einer Adresse verbunden.";
        return;
      }
      location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Anfrage · " + (d.get("about") || "Drei Häuser am Hang"))}&body=${encodeURIComponent(body)}`;
      note.textContent = "Ihr E-Mail-Programm öffnet sich mit der Anfrage.";
    };
}
// Each screen (houses, storey, flat, room) is its own step in the browser
// history, so the back button returns to the previous one.
let restoring = false;
function navigate(url) {
  const current = location.search;
  const key = (q) => {
    const p = new URLSearchParams(q);
    p.delete("auto");
    return p.toString();
  };
  if (restoring || key(url) === key(current))
    history.replaceState(null, "", url);
  else history.pushState(null, "", url);
}
addEventListener("popstate", () => {
  const p = new URLSearchParams(location.search);
  restoring = true;
  if (p.has("page")) {
    showPage(p.get("page") === "kontakt" ? "contact" : "catalog");
    restoring = false;
    return;
  }
  if (page) showPage(null);
  const i = houses.findIndex(
    (h) =>
      h.name.toLowerCase().replace("ß", "ss") ===
      p.get("house")?.toLowerCase().replace("ß", "ss"),
  );
  if (i >= 0) house = i;
  if (p.has("floor"))
    floor = Math.min(storeys().length - 1, Math.max(0, +p.get("floor") || 0));
  if (p.has("unit"))
    unit = Math.min(
      plans[plan()].units.length,
      Math.max(1, +p.get("unit") || 1),
    );
  view360 = p.get("view") === "360";
  overhead = p.get("view") === "plan";
  if (p.has("room")) open("room", p.get("room"), false);
  else if (p.has("plan")) open("plan");
  else {
    open("home", room, false, "finish");
    outside();
  }
  restoring = false;
});
function setFilmUrl() {
  history.replaceState(
    null,
    "",
    winterTour() ? "?" + selectionParams() : location.pathname,
  );
}
function playSeason() {
  if (!season || winterTour()) open("home", room, false, "full");
  else startGuide();
}
const storeys = () => Object.values(houses[house].floors);
const plan = () => source(house, floor);
const rooms = () => apartmentRooms(plan(), unit);
const route = () => itinerary(house, floor, unit);
function selectionParams() {
  const query = new URLSearchParams({ house: names[house], floor, unit });
  if (season) query.set("season", season.key);
  return query;
}
function showApartments() {
  const query = selectionParams();
  query.set("tour", "finish");
  history.replaceState(null, "", "?" + query);
  const panel = $(".apartments");
  const where = names[house] + " · " + levels[floor];
  panel.setAttribute("aria-label", where);
  for (const button of ui.querySelectorAll(".levels button")) {
    button.setAttribute(
      "aria-pressed",
      button.dataset.go === "level-" + house + "-" + floor,
    );
  }
  engine.light(house, floor);
  panel.innerHTML =
    `<div class="selected-level">${where}</div>` +
    plans[plan()].units
      .map(
        (_, j) =>
          `<button data-go="flat-${j + 1}" aria-label="${where} · Wohnung ${j + 1} · Raumtour" aria-pressed="${j + 1 === unit}">${thumbnail(plan(), j + 1, "living", floor)}<span>Whg. ${pad(j + 1)}</span>${icon("ArrowUpRight", 14)}</button>`,
      )
      .join("") +
    `<button class="to-plan" data-go="plan" aria-label="Grundriss öffnen">${icon("Map", 16)}<span>Grundriss</span></button>`;
}
function enterApartment() {
  overhead = false;
  open("room", route()[1] ?? "floor", true);
}
function selectLevel(index, level) {
  ({ house, floor, unit } = selection(
    index,
    level,
    index === house ? unit : 1,
  ));
  if (mode === "room") return enterApartment();
  // From the houses a storey is first shown beside the film; its button
  // then opens the storey.
  if (mode === "home") return floorCard();
  open("plan", "living");
}
// Approximate living area of a flat: each room once, open plans once.
function flatArea(id, n) {
  const flat = dims[modelIndex(id)]?.[n - 1];
  if (!flat) return 0;
  const seen = new Set();
  let total = 0;
  for (const k of apartmentRooms(id, n)) {
    const r = flat[k];
    if (!r) continue;
    const key = r.open ? "open" : k;
    if (seen.has(key)) continue;
    seen.add(key);
    total += r.area;
  }
  return total;
}
function floorCard() {
  const id = plan(),
    flats = plans[id].units;
  const rows = flats
    .map((_, j) => {
      const area = flatArea(id, j + 1);
      return cardRow(
        `pick-Wohnung-${j}`,
        `Wohnung ${pad(j + 1)}`,
        area ? metres(area) + " m²" : "–",
        `${apartmentRooms(id, j + 1).length} Räume`,
      ).replace("<li>", `<li style="--i:${j}">`);
    })
    .join("");
  const total = flats.reduce((s, _, j) => s + flatArea(id, j + 1), 0);
  sideCard(
    `<div class="card" role="dialog" aria-label="${names[house]} · ${levels[floor]}">
      <div class="card-head"><small>${names[house]}</small><strong>${levels[floor]}</strong><button class="card-close" data-go="close-floor" aria-label="Schließen">${icon("X", 16)}</button></div>
      <div class="card-plan">${plate(id, "thumbnail")}</div>
      <div class="card-stat"><span>Wohnfläche ca.<em>${flats.length} ${flats.length === 1 ? "Wohnung" : "Wohnungen"}</em></span><b>${metres(total)}<small> m²</small></b></div>
      <ul class="card-list">${rows}</ul>
      <div class="card-foot"><button class="card-go" data-go="plan">Zu diesem Geschoss ${icon("ArrowUpRight", 16)}</button><p>Flächen aus dem 3D-Modell abgeleitet, gerundet.</p></div>
    </div>`,
  );
  engine.light(house, floor);
}
let guided = false,
  overhead = params.get("view") === "plan",
  view360 = params.get("view") === "360",
  view3d = params.get("view") !== "2d";
const take = (id) =>
  id === "floor"
    ? (season?.path ?? "media/rooms/" + floorFilm(house, floor))
    : roomTake(plan(), unit, id, overhead, floor);
const pad = (n) => String(n).padStart(2, "0");
stage.innerHTML = '<div id="scene"></div><div id="ui"></div>';
const ui = $("#ui");
const engine = overview($("#scene"), {
  phase: setPhase,
  progress,
  error() {
    if (mode !== "home") return;
    playControl.title = "Erneut laden";
    playControl.setAttribute("aria-label", playControl.title);
    playControl.innerHTML = icon("RotateCcw", 18);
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
});
const player = roomPlayer($("#scene"), step, onRoomEnd, showPlayback);
const pano = panoramaViewer($("#scene"));
const panoName = (id = room) => `${modelIndex(plan())}${unit}-${id}`;
const hasPano = () => pano.supported && panoramas.has(panoName());
function showPlayback(paused) {
  const button = $('[data-go="play-room"]');
  if (!button) return;
  button.disabled = false;
  const label = paused ? "Video abspielen" : "Video pausieren";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.innerHTML = icon(paused ? "Play" : "Pause", 15);
}
function onRoomEnd(ended) {
  if (mode !== "room" || !guided) return;
  // Keep the menu stable while a visitor is choosing a new floor or flat.
  const menu = ui.querySelector(".filters details[open]");
  if (ended && menu) {
    menu.addEventListener(
      "toggle",
      () => {
        if (menu.isConnected && !menu.open) onRoomEnd(true);
      },
      { once: true },
    );
    return;
  }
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
  url.searchParams.set("auto", "0");
  history.replaceState(null, "", url);
  refreshToggle();
}
function startGuide() {
  overhead = false;
  open("room", "floor", true);
}

function navState() {
  for (const b of document.querySelectorAll("nav button")) {
    const current =
      b.dataset.go ===
      (page
        ? page
        : mode === "home" && phase !== "finish"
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
    ["catalog", "Katalog"],
    ["contact", "Kontakt"],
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
function open(next, id = room, auto, start) {
  if (id === "floor") overhead = false;
  if (next === "room" && !take(id)) next = "plan";
  const advance =
    auto ??
    (!overhead && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  guided =
    next === "room" && advance && route().includes(id) && route().length > 1;
  const from = mode;
  const originBox =
    from === "plan" && next === "room"
      ? ui.querySelector(".cutaway .plate")?.getBoundingClientRect()
      : null;
  delete stage.dataset.phase;
  mode = next;
  if (page) showPage(null);
  sideCard();

  if (id === "floor" || rooms().includes(id)) room = id;
  else room = "living";

  stage.className = mode;
  if (mode !== "home") {
    const query = selectionParams();
    if (mode === "plan") query.set("plan", "1");
    else {
      query.set("room", room);
      if (overhead) query.set("view", "plan");
      else if (view360 && hasPano()) query.set("view", "360");
      if (guided || !overhead) query.set("auto", guided ? "1" : "0");
    }
    navigate("?" + query);
  } else setFilmUrl();
  if (mode !== "room") {
    player.hide();
    pano.hide();
  }
  if (mode === "home") {
    home();
    stage.style.setProperty(
      "--arrival",
      winterTour()
        ? 'url("' +
            new URL("media/seasons/winter-arrival.webp?v=44", document.baseURI)
              .href +
            '")'
        : 'url("' +
            new URL("media/main-arrival.webp?v=51", document.baseURI).href +
            '")',
    );
    stage.style.setProperty(
      "--opening",
      winterTour()
        ? "var(--arrival)"
        : 'url("' +
            new URL("media/main-start.webp?v=51", document.baseURI).href +
            '")',
    );
    engine.show(mode, start, winterTour());
  } else {
    engine.show(mode);
    residence(originBox);
  }
  navState();
}
function step(d) {
  if (mode !== "room") return;
  const list = route();
  const next = list[list.indexOf(room) + d];
  if (next) return open("room", next);
  if (d < 0) return open("plan");
  return finish();
}
function finish() {
  if (mode !== "home") open("home", room, false, "finish");
  else engine.tour("finish");
  outside();
}
// The houses show the outside (the seasons as one running film) or the
// inside: one flat of each house, entered from outside in a single shot.
const insideFilms = [
  ["gartenhaus", "Gartenhaus"],
  ["mittelhaus", "Mittelhaus"],
  ["strassenhaus", "Straßenhaus"],
];
function viewSwitch() {
  const reel = $(".overview .reel");
  if (!reel || reel.querySelector(".view-switch")) return;
  reel.insertAdjacentHTML(
    "beforeend",
    `<div class="view-switch" role="group" aria-label="Ansicht"><button data-go="outside" aria-pressed="true">Außen</button><button data-go="inside" aria-pressed="false">Innen</button></div>
    <div class="inside-screen" hidden><video muted playsinline preload="none"></video><div class="inside-tabs" role="group" aria-label="Häuser">${insideFilms.map(([key, name]) => `<button data-go="inside-${key}" aria-pressed="false">${name}</button>`).join("")}</div></div>`,
  );
}
function markView(inside, key) {
  for (const b of document.querySelectorAll(".view-switch button"))
    b.setAttribute(
      "aria-pressed",
      String((b.dataset.go === "inside") === inside),
    );
  for (const b of document.querySelectorAll(".inside-tabs button"))
    b.setAttribute("aria-pressed", String(b.dataset.go === "inside-" + key));
}
function outside() {
  viewSwitch();
  const screen = $(".inside-screen");
  if (screen) {
    screen.hidden = true;
    screen.querySelector("video").pause();
  }
  markView(false);
  engine.exterior();
}
function inside(key = "mittelhaus") {
  viewSwitch();
  engine.tour("finish");
  const screen = $(".inside-screen"),
    video = screen.querySelector("video");
  screen.hidden = false;
  video.poster = `media/inside/${key}.webp?v=2`;
  video.src = `media/inside/${key}.mp4?v=2`;
  video.play().catch(() => (video.controls = true));
  markView(true, key);
}
function popup(html) {
  dialog.innerHTML = btn("close", "X", "Schließen") + html;
  dialog.showModal();
}
dialog.onclose = () => dialog.replaceChildren();
document.onfullscreenchange = header;
function floorMap() {
  const view = section(plan());
  const outline = floorOutline(plan(), unit) || { under: "", over: "" };
  // The bird's-eye plan picks whole flats; rooms follow once inside.
  const surfaces = unitPolygons(plan())
    .map(
      (points, j) =>
        `<g class="${j + 1 === unit ? "local" : "neighbor"}" role="button" tabindex="0" data-go="pick-Wohnung-${j}" data-unit="${j + 1}" aria-label="Whg. ${pad(j + 1)} · ${apartmentRooms(plan(), j + 1).length} Räume"><polygon points="${points}"/></g>`,
    )
    .join("");
  // The side list names the flats of the chosen storey; storeys are picked
  // in the bar above.
  const layers = plans[plan()].units
    .map(
      (_, j) =>
        `<button data-go="pick-Wohnung-${j}" aria-label="Wohnung ${pad(j + 1)} auswählen" aria-pressed="${j + 1 === unit}"><span>Whg. ${pad(j + 1)}</span>${thumbnail(plan(), j + 1, "living", floor)}</button>`,
    )
    .join("");
  const count = plans[plan()].units.length;
  const solid = view3d && hasTurntable(modelIndex(plan()));
  return `<div class="cutaway${solid ? " solid" : ""}">${solid ? '<div class="solid-host"></div>' : plate(plan(), "selected-floor", outline.under + surfaces + outline.over)}</div><div class="stack flats" role="group" aria-label="Wohnungen · ${levels[floor]}"><small>${levels[floor]} · ${count} ${count === 1 ? "Wohnung" : "Wohnungen"}</small>${layers}</div>`;
}
let shownFloor;
function showFloor(filters, buttons) {
  const previous = shownFloor;
  shownFloor = { house, floor };
  ui.innerHTML =
    filters +
    floorMap() +
    `<div class="plan-caption"><div><small>${names[house]} · ${unitCount(plan()) === 1 ? "1 Wohnung · Grundriss" : unitCount(plan()) + " Wohnungen · Typengrundriss · Whg. " + pad(unit)}</small><h2>${levels[floor]}</h2></div>${hasTurntable(modelIndex(plan())) ? `<div class="plan-switch" role="group" aria-label="Ansicht"><button data-go="plan-2d" aria-pressed="${!view3d}">Grundriss</button><button data-go="plan-3d" aria-pressed="${view3d}">3D</button></div>` : ""}<button data-go="auto">${icon("Route", 16)} Raumtour</button></div><div class="plan-rooms">${buttons}</div><div class="room-tag" hidden></div>`;
  sideCard(flatFacts());
  const host = ui.querySelector(".solid-host");
  if (host)
    Promise.resolve(
      turntable(
        host,
        modelIndex(plan()),
        unit,
        (j) =>
          `Whg. ${pad(j + 1)} · ${apartmentRooms(plan(), j + 1).length} Räume`,
      ),
    ).then((box) => box.addEventListener("turned", () => bindZones()));
  // Changing storeys moves the plan like a stack, up or down.
  if (
    previous?.house === house &&
    previous.floor !== floor &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const up = floor > previous.floor;
    ui.querySelector(".cutaway .plate")?.animate(
      [
        {
          transform: `translateY(${up ? -48 : 48}px) scale(.97)`,
          opacity: 0,
        },
        { transform: "none", opacity: 1 },
      ],
      { duration: 560, easing: "cubic-bezier(.2,.75,.2,1)" },
    );
  }
  bindZones();
  planZoom();
}
// Zoom on the plan and the 3D storey: wheel or pinch around the pointer, or
// the buttons. The level is kept while flats are picked.
let zoomLevel = 0.86,
  zoomOrigin = "50% 50%";
function planZoom() {
  const box = ui.querySelector(".cutaway");
  if (!box) return;
  box.insertAdjacentHTML(
    "beforeend",
    `<div class="zoom-ctl" role="group" aria-label="Zoom"><button data-zoom="in" aria-label="Vergrößern" title="Vergrößern">${icon("Plus", 16)}</button><button data-zoom="out" aria-label="Verkleinern" title="Verkleinern">${icon("Minus", 16)}</button><button data-zoom="fit" aria-label="Ganzes Geschoss" title="Ganzes Geschoss">${icon("Scan", 15)}</button></div>`,
  );
  const target = () => box.querySelector(".solid-view, .plate");
  const apply = (animate) => {
    const t = target();
    if (!t) return;
    t.style.transition = animate
      ? "transform .35s cubic-bezier(.2,.7,.2,1)"
      : "none";
    t.style.transformOrigin = zoomOrigin;
    t.style.transform = `scale(${zoomLevel})`;
  };
  const set = (level, e, animate = true) => {
    zoomLevel = Math.min(3, Math.max(0.55, level));
    const t = target();
    if (e && t) {
      const r = t.getBoundingClientRect();
      // Keep the point under the pointer where it is.
      const ox = ((e.clientX - r.left) / r.width) * 100,
        oy = ((e.clientY - r.top) / r.height) * 100;
      zoomOrigin = `${Math.min(100, Math.max(0, ox))}% ${Math.min(100, Math.max(0, oy))}%`;
    }
    if (zoomLevel <= 0.9) zoomOrigin = "50% 50%";
    apply(animate);
  };
  apply(false);
  // The 3D view arrives a moment later than the plan.
  new MutationObserver(() => apply(false)).observe(box, {
    childList: true,
    subtree: true,
  });
  box.querySelector(".zoom-ctl").onclick = (e) => {
    const b = e.target.closest("[data-zoom]");
    if (!b) return;
    e.stopPropagation();
    const z = b.dataset.zoom;
    set(z === "fit" ? 0.86 : zoomLevel * (z === "in" ? 1.25 : 0.8));
  };
  box.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      set(zoomLevel * Math.exp(-e.deltaY * 0.0022), e, false);
    },
    { passive: false },
  );
  // Two fingers pinch.
  const touches = new globalThis.Map(); // "Map" is the lucide icon here
  let pinch = null;
  box.addEventListener("pointerdown", (e) => {
    touches.set(e.pointerId, e);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinch = {
        d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        z: zoomLevel,
      };
    }
  });
  box.addEventListener("pointermove", (e) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, e);
    if (pinch && touches.size === 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      set(
        (pinch.z * d) / pinch.d,
        {
          clientX: (a.clientX + b.clientX) / 2,
          clientY: (a.clientY + b.clientY) / 2,
        },
        false,
      );
    }
  });
  const end = (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
  };
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
}
// Hovering a flat on the plan or in 3D names it and lights its button.
function bindZones() {
  const tag = $(".room-tag");
  if (!tag) return;
  tag.hidden = true;
  const groups = [...ui.querySelectorAll(".cutaway g[data-unit]")];
  for (const g of groups) {
    const b = ui.querySelector('.room-choice[data-go="' + g.dataset.go + '"]');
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
  const content = view.units
    .map((flat, j) =>
      Object.entries(flat)
        .map(([key, points]) => {
          if (j + 1 !== unit)
            return `<g role="button" tabindex="0" data-go="visit-${key}" data-unit="${j + 1}" aria-label="Whg. ${j + 1} · ${labels[key]}"><title>Whg. ${j + 1} · ${labels[key]}</title><polygon class="other" points="${points}"/></g>`;
          const [x, y] = camera(id, unit, key);
          return `<g data-go="visit-${key}" role="button" tabindex="0" aria-label="${labels[key]}" aria-pressed="${key === room}">
      <title>${labels[key]}</title><polygon points="${points}"/>
      <circle cx="${x}" cy="${y}" r="8"/>
      </g>`;
        })
        .join(""),
    )
    .join("");
  return `<div class="locator">
    <div class="location-plate">${plate(id, "locator", content)}</div>
    <div class="location-text">
    <small>${levels[floor]} · Typengrundriss</small>
    <strong>Wohnung ${pad(unit)}</strong>
    <p>Etagenzuordnung unbestätigt</p><button class="back-to-plan" data-go="plan">${icon("Map", 16)} Grundriss öffnen</button>
    </div>
  </div>`;
}
const metres = (n) => n.toFixed(1).replace(".", ",");
// Approximate measures taken from the iç.max plan projection.
function roomFacts() {
  const flat = dims[modelIndex(plan())]?.[unit - 1];
  const room = flat?.[mode === "room" ? currentRoom() : ""];
  if (!flat || !room) return "";
  const seen = new Set();
  let total = 0;
  for (const r of Object.values(flat)) {
    const key = r.open ? "open" : r.w + "x" + r.d;
    if (seen.has(key)) continue;
    seen.add(key);
    total += r.area;
  }
  return `<div class="room-facts" role="note" aria-label="Raummaße">
    <small>Raummaße · ca.</small>
    <strong>${room.open ? "Wohnen · Essen · Kochen" : labels[currentRoom()]}</strong>
    <dl>
      <div><dt>Fläche</dt><dd>${metres(room.area)} m²</dd></div>
      <div><dt>Breite</dt><dd>${metres(room.w)} m</dd></div>
      <div><dt>Tiefe</dt><dd>${metres(room.d)} m</dd></div>
    </dl>
    ${room.open ? "<p>Offener Wohnraum mit Essplatz und Küche.</p>" : ""}
    <div class="facts-total"><span>Whg. ${pad(unit)} · gezeigte Räume</span><b>${metres(total)} m²</b></div>
    <p class="note">Aus dem 3D-Modell abgeleitet, gerundet. Keine verbindlichen Planmaße.</p>
  </div>`;
}
const currentRoom = () => room;
// The chosen flat's measures beside the plan, as in the rooms.
function flatFacts() {
  const id = plan();
  const flat = dims[modelIndex(id)]?.[unit - 1];
  if (!flat) return "";
  const keys = apartmentRooms(id, unit);
  // The flat cut out of the colour plan, with its outline drawn on top.
  const pts = (unitPolygons(id)[unit - 1] ?? "")
    .split(" ")
    .filter(Boolean)
    .map((p) => p.split(",").map(Number));
  let crop = "";
  if (pts.length) {
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    const pad = 8,
      x0 = Math.min(...xs) - pad,
      y0 = Math.min(...ys) - pad,
      w = Math.max(...xs) - x0 + pad,
      h = Math.max(...ys) - y0 + pad;
    crop = plate(
      id,
      "flat-crop",
      `<polygon class="crop-edge" points="${pts.map((p) => p.join(",")).join(" ")}"/>`,
      `${x0} ${y0} ${w} ${h}`,
    );
  }
  const seen = new Set();
  let total = 0,
    rows = "",
    i = 0;
  for (const k of keys) {
    const r = flat[k];
    if (r) {
      const key = r.open ? "open" : k;
      if (!seen.has(key)) {
        seen.add(key);
        total += r.area;
      }
    }
    const sphere = pano.supported && panoramas.has(panoName(k));
    rows += `<li style="--i:${i++}"><button data-go="visit-${k}"><span class="card-thumb">${thumbnail(id, unit, k, floor)}${sphere ? "<em>360°</em>" : ""}</span><span class="card-name">${labels[k]}<em>${r ? (r.open ? "Wohnen · Essen · Kochen" : `${metres(r.w)} × ${metres(r.d)} m`) : "–"}</em></span><span class="card-value">${r && !r.open ? metres(r.area) + " m²" : ""}</span>${icon("ChevronRight", 14)}</button></li>`;
  }
  const count = (re) => keys.filter((k) => re.test(k)).length;
  const figures = [
    [metres(total) + " m²", "Wohnfläche ca."],
    [String(keys.length), "Räume"],
    [
      String(count(/^bed/)),
      count(/^bed/) === 1 ? "Schlafzimmer" : "Schlafzimmer",
    ],
    [String(count(/^bath/) || "–"), count(/^bath/) > 1 ? "Bäder" : "Bad"],
  ];
  return `<div class="card flat-card" role="region" aria-label="Whg. ${pad(unit)} · Maße">
    <div class="card-head"><small>${names[house]} · ${levels[floor]}</small><strong>Wohnung ${pad(unit)}</strong></div>
    ${crop ? `<div class="card-crop">${crop}</div>` : ""}
    <dl class="card-figures">${figures.map(([v, l]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join("")}</dl>
    <ul class="card-list rooms">${rows}</ul>
    <div class="card-foot"><button class="card-go" data-go="enter-${unit}">Wohnung betreten ${icon("ArrowUpRight", 16)}</button><p>Maße aus dem 3D-Modell abgeleitet, gerundet. Keine verbindlichen Planmaße.</p></div>
  </div>`;
}
function residence(originBox) {
  const list = mode === "plan" ? ["floor", ...rooms()] : route(),
    i = list.indexOf(room),
    meta = plans[plan()];
  const here =
    mode === "room"
      ? `<span class="crumb-here">${room === "floor" ? (season ? season.title : "Etagenfilm") : labels[room]}</span>`
      : "";
  const filters = `<div class="filters glass"><button class="crumb-back" data-go="back" aria-label="${mode === "room" ? "Zurück zum Grundriss" : "Zurück zu den Häusern"}" title="${mode === "room" ? "Zurück zum Grundriss" : "Zurück zu den Häusern"}">${icon("ChevronLeft", 16)}<span>Zurück</span></button><button class="crumb" data-go="finish">Häuser</button>${select("Haus", names, house)}${select("Etage", levels.slice(0, storeys().length), floor)}${select(
    "Wohnung",
    meta.units.map((_, j) => "Whg. " + (j + 1)),
    unit - 1,
  )}${here}</div>`;
  const outside = season;
  const floorTitle = outside ? outside.title : levels[floor];
  if (mode === "plan")
    return showFloor(
      filters,
      meta.units
        .map(
          (_, j) =>
            `<button class="room-choice" data-go="pick-Wohnung-${j}" aria-pressed="${j + 1 === unit}">Whg. ${pad(j + 1)} · ${apartmentRooms(plan(), j + 1).length} Räume</button>`,
        )
        .join(""),
    );
  const buttons = list
    .map((id, j) => {
      const title = id === "floor" && outside ? outside.title : labels[id];
      const preview =
        id === "floor"
          ? `<img src="${take(id)}.webp?v=38" alt="">`
          : thumbnail(plan(), unit, id, floor);
      const sphere =
        id !== "floor" && pano.supported && panoramas.has(panoName(id))
          ? '<em class="pano-badge">360°</em>'
          : "";
      return `<button class="room-choice" data-go="visit-${id}" aria-label="${title}${sphere ? " · 360°" : ""}" aria-pressed="${id === room}">${preview}${sphere}<span>${pad(j + 1)}</span>${title}${icon("ArrowUpRight", 15)}</button>`;
    })
    .join("");
  if (mode === "plan") return showFloor(filters, buttons);
  const switcher =
    room === "floor"
      ? `<div class="room-switch"><button data-go="play-room" disabled aria-label="Video laden">${icon("Play", 15)}</button></div>`
      : `<div class="room-switch" role="group" aria-label="Raumansicht"><button data-go="top-view" aria-pressed="${overhead}">Draufsicht</button><button data-go="walk-view" aria-pressed="${!overhead && !(view360 && hasPano())}">3D-Video</button>${hasPano() ? `<button data-go="pano-view" aria-pressed="${view360}" title="360°-Ansicht: Ziehen zum Umsehen">360°</button>` : ""}${overhead || (view360 && hasPano()) ? "" : `<button data-go="play-room" disabled aria-label="Video laden">${icon("Play", 15)}</button>`}</div>`;
  ui.innerHTML =
    filters +
    `<div class="shade"></div>${locator()}${roomFacts()}${room !== "floor" && hasPano() ? (view360 ? `<button class="pano-cta active" data-go="walk-view">${icon("Play", 16)}<span>Zurück zum Video</span></button>` : `<button class="pano-cta" data-go="pano-view">${icon("Rotate3d", 18)}<span>360° umsehen</span></button>`) : ""}<div class="room-footer"><div class="room-info"><div><small>${pad(i + 1)} / ${pad(list.length)} &nbsp; · &nbsp; ${room === "floor" ? (outside ? "Umgebung" : names[house]) : overhead ? "Modellschnitt" : "3D · Typengrundriss"}</small><h2>${room === "floor" ? floorTitle : labels[room]}</h2></div>${switcher}<button data-go="auto"></button>${btn("prev", "ChevronLeft", "Voriger Raum", "turn")}${btn("next", "ChevronRight", "Nächster Raum", "turn")}</div><div class="contact-sheet">${buttons}</div></div>`;
  if (i === list.length - 1) {
    const last = $('[data-go="next"]');
    last.setAttribute("aria-label", "Zur Wohnungsauswahl");
    last.title = "Zur Wohnungsauswahl";
    last.innerHTML = icon("ArrowUpRight", 17);
  }
  if (!i) $('[data-go="prev"]').setAttribute("aria-label", "Zum Grundriss");
  refreshToggle();
  const chosen = $(".room-choice[aria-pressed=true]");
  const strip = chosen.parentElement;
  strip.scrollLeft =
    chosen.offsetLeft - (strip.clientWidth - chosen.offsetWidth) / 2;
  let progress;
  if (guided) {
    progress = document.createElement("div");
    progress.className = "take-progress";
    chosen.append(progress);
  }
  if (room === "floor")
    player.show(
      take(room),
      progress,
      guided && nextIndoor() ? take(nextIndoor()) : null,
    );
  else player.focus(plan(), unit, room, originBox, progress, overhead, floor);
  // The 360° view sits over the room film and keeps it paused.
  if (room !== "floor" && view360 && hasPano()) {
    if (guided) stopGuide();
    pano.show(panoName());
    requestAnimationFrame(() =>
      document.querySelectorAll(".room-film video").forEach((v) => v.pause()),
    );
  } else pano.hide();
}
// Phone menu: the navigation opens as a sheet under the header.
const menuButton = $(".menu-toggle");
function setMenu(open) {
  document.body.classList.toggle("menu-open", open);
  menuButton?.setAttribute("aria-expanded", String(open));
}
if (menuButton)
  menuButton.addEventListener("click", (e) => {
    e.stopPropagation();
    setMenu(!document.body.classList.contains("menu-open"));
  });
document.addEventListener("click", (e) => {
  if (e.target.closest("nav button")) setMenu(false);
});
document.onclick = (e) => {
  const b = e.target.closest("[data-go]"),
    a = b?.dataset.go;
  if (e.target === dialog || a === "close") return dialog.close();
  if (!a) return;
  if (page && ["finish", "plan", "room", "tour", "home"].includes(a))
    showPage(null);
  if (a === "catalog" || a === "contact") return showPage(a);
  if (a === "print") return print();
  if (a.startsWith("cat-jump-"))
    return $("#typ-" + a.slice(9))?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  if (a.startsWith("cat-open-") || a.startsWith("cat-ask-")) {
    const [h, f, n] = a.split("-").slice(2).map(Number);
    if (a.startsWith("cat-ask-"))
      return showPage("contact", `${names[h]} · Wohnung ${pad(n)}`);
    showPage(null);
    house = h;
    floor = f;
    unit = n;
    return open("plan");
  }
  if (a === "surroundings" || a === "outside") return outside();
  if (a === "inside") return inside();
  if (a.startsWith("inside-")) return inside(a.slice(7));
  if (a.startsWith("flat-")) {
    unit = Number(a.slice(5));
    return enterApartment();
  }

  if (a === "finish") return finish();
  if (a === "back") return mode === "room" ? open("plan") : finish();
  if (a === "close-floor") return sideCard();
  if (a.startsWith("level-")) {
    const [, h, f] = a.split("-");
    return selectLevel(+h, +f);
  }
  if (a === "info")
    return popup(
      `<article><h2>Drei Häuser am Hang</h2><p>Scrollen Sie durch den Projektfilm oder wählen Sie eine Etage an der Fassade.</p><p>Der Projektfilm führt vom Überflug direkt ins 2. OG des Mittelhauses (Beispielwohnung 02) und endet im Winter über den drei Häusern. Wählen Sie oben eine Jahreszeit oder den Abend. Im Winter zeigt der Projektfilm beide Wohnungsbesuche und die Rückkehr zur Straße. Die einzeln wählbaren Raumtouren zeigen die Wohnungen bei Tageslicht. Die Raumtour führt durch das 3D-Modell aus iç.max. Wechseln Sie zwischen Draufsicht und 3D-Video. Materialien, Licht und die Ausblicke ins Grüne sind beispielhafte Visualisierungen. Pro Haus steht ein Typengrundriss zur Verfügung. Die Zuordnung zu einzelnen Etagen und Wohnungsnummern ist nicht bestätigt. Für das Dachgeschoss liegt kein eigener Innenplan vor.</p><p>Der Etagenfilm zeigt die gewählte Etage von außen. Die Außenansichten sind Visualisierungen. Wählen Sie einen Raum im Plan oder wechseln Sie mit den Pfeiltasten.</p></article>`,
    );
  if (a === "full") {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (document.documentElement.requestFullscreen)
      return document.documentElement
        .requestFullscreen()
        .catch(() => document.body.classList.toggle("focus"));
    return document.body.classList.toggle("focus");
  }
  if (a === "reference")
    return popup(
      `<div class="references"><h2>${names[house]} · Typengrundriss</h2><img src="${modelURL(plan())}" alt="Modellschnitt aus iç.max"></div>`,
    );
  if (a.startsWith("pick-")) {
    const [, key, n] = a.split("-"),
      value = Number(n);
    if (key === "Wohnung") {
      unit = value + 1;
      if (mode === "room") enterApartment();
      else open("plan", "living");
    } else
      selectLevel(
        key === "Haus" ? value : house,
        key === "Etage" ? value : floor,
      );
    if (b.closest(".stack"))
      return $(".stack [aria-pressed=true]").focus({ preventScroll: true });
    ui.querySelectorAll(".filters summary")[
      ["Haus", "Etage", "Wohnung"].indexOf(key)
    ]?.focus({ preventScroll: true });
    return;
  }
  if (a === "play-room") {
    if (!player.toggle()) open("room", room);
    return;
  }
  if (a === "pano-view") {
    view360 = true;
    overhead = false;
    return open("room", room, false);
  }
  if (a === "top-view" || a === "walk-view") {
    view360 = false;
    overhead = a === "top-view";
    return open("room", room);
  }
  if (a === "plan-2d" || a === "plan-3d") {
    view3d = a === "plan-3d";
    return open("plan");
  }
  if (a.startsWith("enter-")) {
    unit = Number(a.slice(6));
    overhead = false;
    view360 = false;
    const inside = rooms();
    return open("room", inside.includes("living") ? "living" : inside[0]);
  }
  if (a.startsWith("visit-")) {
    if (mode === "plan") overhead = false;
    if (b.dataset.unit) unit = Number(b.dataset.unit);
    return open("room", a.slice(6));
  }
  if (a === "prev" || a === "next") return step(a === "prev" ? -1 : 1);
  if (a === "auto") return guided ? stopGuide() : startGuide();
  if (a === "room") return mode === "room" ? open("room", room) : startGuide();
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
      mode !== "room" ||
      page ||
      dialog.open ||
      e.ctrlKey ||
      e.target.closest(
        "header,details,.plan-rooms,.contact-sheet,#page,#side-card",
      ) ||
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
    (mode === "plan" || mode === "room") &&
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
if (params.has("house") || params.has("floor") || params.has("unit")) {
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
}
if (params.has("room") || params.has("plan")) {
  open(
    params.has("room") ? "room" : "plan",
    params.get("room"),
    params.has("auto") ? params.get("auto") === "1" : undefined,
  );
} else if (params.get("tour") === "finish" && params.has("house")) {
  open("home", room, false, "finish");
} else if (winterTour() && params.has("tour")) {
  open("home", room, false, params.get("tour"));
} else if (season) {
  playSeason();
} else if (params.has("house") || params.has("floor")) {
  open("plan");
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
      "street",
      "snow",
      "kitchen",
      "exit",
      "rooms",
      "finish",
    ].includes(start)
      ? start
      : "finish", // the site opens on the houses
  );
  if (!start) outside();
}
if (params.has("page"))
  showPage(params.get("page") === "kontakt" ? "contact" : "catalog");
