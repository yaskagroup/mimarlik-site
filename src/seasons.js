import {
  Sun,
  Moon,
  Leaf,
  Snowflake,
  Flower2,
  Trees,
  Play,
  Pause,
  RotateCcw,
  Maximize,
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
  createElement(i, { width: 17, height: 17, "stroke-width": 1.65 }).outerHTML;

export function surroundingsButton() {
  return `<button data-go="surroundings" aria-haspopup="dialog" title="Umgebung und Jahreszeiten" aria-label="Umgebung und Jahreszeiten">${icon(Trees)}<span>Umgebung</span></button>`;
}

export function surroundings(dialog, suspend) {
  const params = new URLSearchParams(location.search);
  const initial =
    params.get("time") === "night" ? "evening" : params.get("season");
  let current = "summer";

  function setUrl(key) {
    const url = new URL(location.href);
    url.searchParams.delete("time");
    if (key) url.searchParams.set("season", key);
    else url.searchParams.delete("season");
    history.replaceState(null, "", url);
  }

  function open(key = current) {
    if (!films.some(([id]) => id === key)) return;
    const resume = suspend();
    dialog.classList.add("surroundings");
    dialog.setAttribute("aria-labelledby", "landscape-title");
    dialog.innerHTML = `
      <div class="landscape-header">
        <h2 id="landscape-title">Umgebung</h2>
        <button class="landscape-play" aria-label="Film abspielen">${icon(Play)}</button>
        <button class="landscape-full" aria-label="Vollbild" title="Vollbild">${icon(Maximize)}</button>
        <button data-go="close" aria-label="Schließen" autofocus>${icon(X)}</button>
      </div>
      <div class="landscape-screen">
        <video playsinline muted></video>
        <input type="range" min="0" max="1000" value="0" aria-label="Filmposition">
        <p role="status" hidden>Film nicht verfügbar. <button>Erneut laden</button></p>
      </div>
      <div class="landscape-films" role="group" aria-label="Film auswählen">
        ${films
          .map(
            ([id, label, image]) =>
              `<button data-film="${id}">${icon(image)}${label}</button>`,
          )
          .join("")}
      </div>
      <p class="landscape-note">Die Umgebung ist eine beispielhafte Visualisierung.</p>`;
    const video = dialog.querySelector("video");
    const message = dialog.querySelector('[role="status"]');
    const buttons = dialog.querySelectorAll("[data-film]");
    const toggle = dialog.querySelector(".landscape-play");
    const full = dialog.querySelector(".landscape-full");
    const range = dialog.querySelector("input");
    function state() {
      const [label, symbol] = video.ended
        ? ["Film wiederholen", RotateCcw]
        : video.paused
          ? ["Film abspielen", Play]
          : ["Film pausieren", Pause];
      toggle.title = label;
      toggle.setAttribute("aria-label", label);
      toggle.innerHTML = icon(symbol);
    }
    function progress() {
      const fraction = video.duration ? video.currentTime / video.duration : 0;
      range.value = Math.round(fraction * 1000);
      range.setAttribute("aria-valuetext", Math.round(fraction * 100) + " %");
      range.style.setProperty("--progress", fraction * 100 + "%");
    }
    video.onplay = video.onpause = video.onended = state;
    video.ontimeupdate = progress;
    range.oninput = () => {
      if (video.duration)
        video.currentTime = (video.duration * range.valueAsNumber) / 1000;
    };
    toggle.onclick = video.onclick = () => {
      if (!video.paused) return video.pause();
      if (video.ended) video.currentTime = 0;
      video.play().catch(state);
    };
    video.onfullscreenchange = () => {
      video.controls = document.fullscreenElement === video;
    };
    full.hidden = !document.fullscreenEnabled && !video.webkitEnterFullscreen;
    full.onclick = () => {
      if (document.fullscreenEnabled) video.requestFullscreen().catch(() => {});
      else video.webkitEnterFullscreen?.();
    };
    function play(id) {
      current = id;
      message.hidden = true;
      for (const button of buttons) {
        const selected = button.dataset.film === id;
        button.setAttribute("aria-pressed", String(selected));
        if (selected)
          video.setAttribute("aria-label", "Umgebung · " + button.textContent);
      }
      setUrl(id);
      video.muted = true;
      video.poster = "media/seasons/" + id + ".webp";
      video.src = "media/seasons/" + id + ".mp4";
      progress();
      video.play().catch(state);
    }
    video.onerror = () => {
      message.hidden = false;
    };
    message.querySelector("button").onclick = () => play(current);
    for (const button of buttons)
      button.onclick = () => play(button.dataset.film);
    dialog.addEventListener(
      "close",
      () => {
        video.onerror = null;
        video.pause();
        video.removeAttribute("src");
        video.load();
        dialog.classList.remove("surroundings");
        dialog.removeAttribute("aria-labelledby");
        setUrl(null);
        resume();
      },
      { once: true },
    );
    dialog.showModal();
    play(key);
  }
  return {
    open,
    start: () => {
      if (initial) open(initial);
    },
  };
}
