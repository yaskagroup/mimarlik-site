import {
  Sun,
  Moon,
  Leaf,
  Snowflake,
  Flower2,
  Trees,
  ChevronDown,
  Check,
  createElement,
} from "lucide";

const films = [
  ["spring", "Frühling", Flower2],
  ["summer", "Sommer", Sun],
  ["autumn", "Herbst", Leaf],
  ["winter", "Winter", Snowflake],
  ["evening", "Abend", Moon],
];
const icon = (i) =>
  createElement(i, { width: 16, height: 16, "stroke-width": 1.65 }).outerHTML;

export function seasonFilm(value) {
  const film = films.find(([key]) => key === value);
  if (!film) return null;
  const [key, title, symbol] = film;
  return { key, title, symbol, path: "media/seasons/" + key };
}

export function weatherMenu(current) {
  const title = current?.title ?? "Jahreszeit";
  const option = ([key, label, symbol]) => {
    const active = current?.key === key;
    return `<button data-go="season-${key}" aria-pressed="${active}">${icon(symbol)}${label}${active ? icon(Check) : ""}</button>`;
  };
  return `<details name="filters" class="weather"><summary aria-label="Jahreszeit und Licht · ${title}" title="Jahreszeit und Licht">${icon(current?.symbol ?? Trees)}<span>${title}</span>${icon(ChevronDown)}</summary><div class="weather-options">${films.map(option).join("")}${current ? '<button data-go="season-default">Ohne Jahreszeit</button>' : ""}</div></details>`;
}

export function seasonRail() {
  return `<div class="season-rail" role="group" aria-label="Jahreszeiten und Licht">
    ${films.map(([key, title]) => `<button type="button" data-preview="${key}" aria-label="${title}" aria-pressed="false"><img alt="" width="160" height="90" src="media/seasons/${key}.webp"><span>${title}</span></button>`).join("")}
    </div>`;
}

// The preview stays in the same frame as the project film. The main playhead
// is parked until the visitor closes the preview or chooses another page.
export function seasonViewer(reel, pauseTour, resumeTour, progress) {
  reel.insertAdjacentHTML(
    "beforeend",
    seasonRail() +
      `<div class="season-screen" hidden>
     <video muted playsinline preload="none"></video>
     <button class="close-season" aria-label="Zurück zum Projektfilm" title="Zurück zum Projektfilm">×</button>
   </div>`,
  );
  const rail = reel.querySelector(".season-rail");
  const screen = reel.querySelector(".season-screen");
  const video = screen.querySelector("video");
  let selected;
  function close(restore = true) {
    if (!selected) return;
    screen.hidden = true;
    video.pause();
    video.removeAttribute("src");
    video.load();
    selected.setAttribute("aria-pressed", "false");
    if (restore) selected.focus({ preventScroll: true });
    selected = null;
    if (restore) resumeTour();
  }
  function toggle() {
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }
  function sync() {
    if (selected && !video.controls)
      progress(video.currentTime / (video.duration || 1), !video.paused);
  }
  video.onplay = video.onpause = video.ontimeupdate = sync;
  screen.querySelector("button").onclick = () => close();
  rail.onclick = (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    if (button === selected) return close();
    if (!selected) pauseTour();
    selected?.setAttribute("aria-pressed", "false");
    selected = button;
    button.setAttribute("aria-pressed", "true");
    const film = seasonFilm(button.dataset.preview);
    video.controls = reel.parentElement.dataset.phase === "finish";
    video.setAttribute("aria-label", film.title);
    video.poster = film.path + ".webp";
    video.src = film.path + ".mp4";
    screen.hidden = false;
    screen.getAnimations().forEach((a) => a.cancel());
    const from = button.querySelector("img").getBoundingClientRect(),
      to = screen.getBoundingClientRect();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      screen.animate(
        [
          {
            transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width},${from.height / to.height})`,
          },
          { transform: "none" },
        ],
        { duration: 490, easing: "cubic-bezier(.22,.72,.16,1)" },
      );
    }
    video.play().catch(() => {
      if (selected === button && video.paused) video.controls = true;
    });
  };
  return {
    close,
    toggle,
    get active() {
      return !!selected;
    },
    scrub(fraction) {
      if (video.duration) video.currentTime = fraction * video.duration;
    },
  };
}
