import {
  Sun,
  Moon,
  Leaf,
  Snowflake,
  Flower2,
  Trees,
  ChevronDown,
  Check,
  X,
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

const expandEase = "cubic-bezier(.16,1,.3,1)";
const glide = "cubic-bezier(.65,0,.35,1)";
const closeIcon = createElement(X, {
  width: 18,
  height: 18,
  "stroke-width": 1.8,
}).outerHTML;

// A preview grows out of its thumbnail inside the project film frame. Every
// season then plays once in rail order, starting with the chosen one, and the
// last film shrinks back into its thumbnail before the project film resumes.
export function seasonViewer(reel, pauseTour, resumeTour, progress) {
  const order = films.map(([key]) => key);
  reel.insertAdjacentHTML(
    "beforeend",
    seasonRail() +
      `<div class="season-screen" hidden>
     <div class="season-films"><video class="current" muted playsinline preload="none"></video><video muted playsinline preload="none" aria-hidden="true"></video></div>
     <div class="season-chrome"><p class="season-title"><span></span><small></small></p><div class="season-bars"></div></div>
     <button class="close-season" aria-label="Zurück zum Projektfilm" title="Zurück zum Projektfilm">${closeIcon}</button>
   </div>`,
  );
  const rail = reel.querySelector(".season-rail");
  const screen = reel.querySelector(".season-screen");
  const overlay = screen.querySelectorAll(".season-chrome, .close-season");
  const title = screen.querySelector(".season-title span");
  const count = screen.querySelector(".season-title small");
  const bars = screen.querySelector(".season-bars");
  let [video, spare] = screen.querySelectorAll("video");
  let selected = null,
    queue = [],
    index = 0,
    frame = 0,
    closing = null;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const thumb = (key) => rail.querySelector(`[data-preview="${key}"]`);

  // A filmed flight joins a season to the next one in rail order where the
  // two films meet near the houses; the others cut.
  const flights = new Set(["spring-summer", "autumn-winter", "winter-evening"]);
  const bridge = (from, to) =>
    flights.has(from + "-" + to) ? `media/seasons/${from}-${to}.mp4?v=1` : null;
  function load(target, key, eager = false) {
    if (target.dataset.key === key) return;
    target.dataset.key = key;
    target.preload = eager ? "auto" : "none";
    if (key.includes(">")) {
      const [from, to] = key.split(">");
      target.removeAttribute("poster");
      target.src = bridge(from, to);
      return;
    }
    const film = seasonFilm(key);
    target.poster = film.path + ".webp";
    target.src = film.path + ".mp4";
  }
  function unload(target) {
    target.pause();
    delete target.dataset.key;
    target.removeAttribute("src");
    target.removeAttribute("poster");
    target.load();
  }
  // Rectangle that maps the full preview frame onto a thumbnail.
  function shrinkTo(button) {
    const from = button.querySelector("img").getBoundingClientRect(),
      to = screen.getBoundingClientRect();
    return `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width},${from.height / to.height})`;
  }
  function mark() {
    const film = seasonFilm(queue[index]);
    selected?.setAttribute("aria-pressed", "false");
    selected = thumb(film.key);
    selected.setAttribute("aria-pressed", "true");
    video.setAttribute("aria-label", film.title);
    video.removeAttribute("aria-hidden");
    spare.removeAttribute("aria-label");
    spare.setAttribute("aria-hidden", "true");
    title.textContent = film.title;
    count.textContent = index + 1 + " / " + queue.length;
    [...bars.children].forEach((bar, i) => {
      bar.firstChild.style.transform = `scaleX(${i < index ? 1 : 0})`;
    });
  }
  function tick() {
    cancelAnimationFrame(frame);
    if (!selected || joining) return;
    const bar = bars.children[index]?.firstChild;
    if (bar && video.duration)
      bar.style.transform = `scaleX(${video.currentTime / video.duration})`;
    if (!video.paused) frame = requestAnimationFrame(tick);
  }
  function play() {
    video.controls = reel.parentElement.dataset.phase === "finish";
    video.play().catch(() => {
      if (selected && video.paused) video.controls = true;
    });
  }
  let joining = false,
    // On the houses the seasons run as one endless exterior film.
    looping = false;
  const after = (i) => (looping ? (i + 1) % queue.length : i + 1);
  // While a season film plays, the next clip waits in the hidden element: the
  // flight to the next season, or the next film itself after a flight.
  function upcoming() {
    if (joining) return queue[index];
    const from = queue[index],
      to = queue[after(index)];
    if (!to) return null;
    return bridge(from, to) ? from + ">" + to : to;
  }
  function preloadNext() {
    const key = upcoming();
    // Never reload the element that is still on screen.
    if (key && !spare.classList.contains("current")) load(spare, key, true);
  }
  // The outgoing clip holds its last frame until the next one plays, so the
  // hand-over between film and flight is invisible.
  function swap() {
    const outgoing = video,
      incoming = spare;
    [video, spare] = [incoming, outgoing];
    if (incoming.currentTime) incoming.currentTime = 0;
    const show = () => {
      if (video !== incoming) return;
      incoming.classList.add("current");
      outgoing.classList.remove("current");
      outgoing.pause();
      preloadNext();
    };
    if (incoming.readyState >= 2 && !incoming.seeking) show();
    else incoming.addEventListener("playing", show, { once: true });
    play();
  }
  function next() {
    if (joining) {
      joining = false;
      load(spare, queue[index], true);
      mark();
      return swap();
    }
    if (after(index) >= queue.length) return close();
    const from = queue[index],
      to = queue[after(index)];
    index = after(index);
    joining = !!bridge(from, to);
    load(spare, joining ? from + ">" + to : to, true);
    mark();
    swap();
  }
  // Picking another season cuts straight to its film.
  function go(i) {
    index = i;
    joining = false;
    load(spare, queue[i], true);
    swap();
    mark();
  }
  function revealOverlay(delay) {
    for (const el of overlay)
      el.animate(
        [
          { opacity: 0, transform: "translateY(-8px)" },
          { opacity: 1, transform: "none" },
        ],
        {
          duration: 420,
          delay,
          easing: "cubic-bezier(.2,.7,.2,1)",
          fill: "backwards",
        },
      );
  }
  function start(key, quiet = false) {
    const from = order.indexOf(key);
    queue = [...order.slice(from), ...order.slice(0, from)];
    bars.innerHTML = queue.map(() => "<i><b></b></i>").join("");
    if (selected) return go(0);
    pauseTour();
    index = 0;
    load(video, key);
    video.currentTime = 0;
    mark();
    screen.hidden = false;
    if (!reduced() && !quiet) {
      screen.animate(
        [
          { transform: shrinkTo(selected), boxShadow: "0 0 0 #0000" },
          { boxShadow: "0 40px 90px -30px #0b120e99", offset: 0.55 },
          { transform: "none", boxShadow: "0 0 0 #0000" },
        ],
        { duration: 820, easing: expandEase },
      );
      revealOverlay(460);
    }
    play();
  }
  function finish(restore) {
    cancelAnimationFrame(frame);
    joining = looping = false;
    for (const a of screen.getAnimations({ subtree: true })) a.cancel();
    closing = null;
    screen.hidden = true;
    for (const v of [video, spare]) {
      unload(v);
      v.classList.remove("leaving", "current");
    }
    video.classList.add("current");
    const last = selected;
    selected = null;
    queue = [];
    last?.setAttribute("aria-pressed", "false");
    if (restore) {
      last?.focus({ preventScroll: true });
      resumeTour();
    }
  }
  function close(restore = true) {
    if (!selected) return;
    if (!restore || reduced() || looping) return finish(restore);
    if (closing) return;
    video.pause();
    spare.pause();
    for (const el of overlay)
      el.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 180,
        fill: "forwards",
      });
    closing = screen.animate(
      [{ transform: "none" }, { transform: shrinkTo(selected) }],
      { duration: 640, easing: glide, fill: "forwards" },
    );
    closing.finished.then(
      () => finish(true),
      () => {},
    );
  }
  for (const v of [video, spare]) {
    v.addEventListener("play", tick);
    v.addEventListener("playing", () => v === video && preloadNext());
    for (const type of ["play", "pause", "timeupdate"])
      v.addEventListener(type, () => {
        if (v === video && selected && !video.controls)
          progress(video.currentTime / (video.duration || 1), !video.paused);
      });
    v.addEventListener("ended", () => v === video && selected && next());
    v.addEventListener(
      "error",
      () => v === video && selected && v.dataset.key && next(),
    );
  }
  screen.querySelector(".close-season").onclick = () => close();
  rail.onclick = (e) => {
    const button = e.target.closest("button[data-preview]");
    if (!button) return;
    if (closing) {
      if (button === selected) return;
      for (const a of screen.getAnimations({ subtree: true })) a.cancel();
      closing = null;
    } else if (button === selected) return close();
    start(button.dataset.preview);
  };
  return {
    close,
    loop(key) {
      if (selected) return;
      looping = true;
      start(key, true);
    },
    toggle() {
      if (closing || !selected) return;
      if (video.paused) play();
      else video.pause();
    },
    get active() {
      return !!selected;
    },
    scrub(fraction) {
      if (video.duration) video.currentTime = fraction * video.duration;
      tick();
    },
  };
}
