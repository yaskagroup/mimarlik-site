import { seasonViewer } from "./seasons.js";
import { manualSpeed, playbackSpeed, travelTarget } from "./motion.js";
import { frames as outlines } from "../data/facade.json";
import times from "../media/timing.json";
import { houses, names } from "./plans";
import {
  duration as winterDuration,
  mainDuration,
  join,
  interiors,
  closing,
  streamAt,
  globalTime,
  localTime,
} from "./timeline";

const backwards = (delta) => delta < 0;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

const cue = (n) => times.findIndex((t) => t >= n) / 60;
const winterStops = {
  full: 0,
  terrace: cue(359),
  inside: cue(1030),
  outlook: cue(2065),
  floors: closing,
  entry: join,
  street: 76.4,
  kitchen: 57.4,
  exit: 65,
  rooms: interiors,
  finish: winterDuration,
};
// The project film visits only the Mittelhaus 2. OG (scripts/single-visit.py).
const mainStops = {
  full: 0,
  terrace: 0,
  entry: 44 / 24,
  inside: 241 / 24,
  rooms: 241 / 24,
  kitchen: 431 / 24,
  outlook: 613 / 24,
  exit: 613 / 24,
  floors: 811 / 24,
  street: 931 / 24,
  snow: 1038 / 24,
  finish: mainDuration,
};
export function overview(el, events) {
  let duration = mainDuration;
  const clamp = (t) => Math.min(duration, Math.max(0, t));
  const wrap = document.createElement("div");
  wrap.className = "overview";
  wrap.innerHTML = `<div class="reel"><svg class="facade" viewBox="0 0 1600 900"></svg></div><div class="level-tag"></div>`;
  el.append(wrap);
  const reel = wrap.querySelector(".reel"),
    svg = wrap.querySelector(".facade"),
    tag = wrap.querySelector(".level-tag");
  const stats = new URLSearchParams(location.search).has("stats");
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  let retry,
    reverseRequested = false;
  let active = false,
    still,
    drag = null,
    focus = null,
    auto = false;
  let position = 0,
    target = 0,
    tick = 0,
    waits = 0,
    lastStats = 0,
    visible,
    desired,
    lastPhase,
    failed = false;
  const players = new Map();
  let winter = false;
  let lastFrame = 0,
    rate = 1,
    idle = false;
  const preview = document.createElement("video");
  preview.muted =
    preview.defaultMuted =
    preview.playsInline =
    preview.loop =
      true;
  preview.hidden = true;
  preview.setAttribute("aria-hidden", "true");
  reel.insertBefore(preview, svg);
  let wasPlaying = false;
  const seasons = seasonViewer(
    reel,
    () => {
      wasPlaying = auto;
      auto = false;
      target = position;
      visible?.video.pause();
      preview.pause();
    },
    () => {
      if (idle) {
        events.progress(0, false);
        idlePlayback();
      } else if (wasPlaying) advance();
      sync();
    },
    events.progress,
  );
  function cancelPreview() {
    idle = false;
    preview.pause();
    preview.hidden = true;
  }
  function idlePlayback() {
    if (!idle || seasons.active) return;
    if (reduced.matches || document.hidden) {
      preview.pause();
      preview.hidden = true;
      sync();
      return;
    }
    preview.play().catch(() => {
      if (idle && !document.hidden && !reduced.matches) cancelPreview();
    });
  }
  preview.onplaying = () => {
    if (!idle || seasons.active) return;
    preview.hidden = false;
    sync();
  };
  preview.ontimeupdate = () => {
    if (idle && !preview.hidden) sync();
  };
  document.addEventListener("visibilitychange", idlePlayback);
  reduced.addEventListener("change", idlePlayback);
  function previewTime() {
    const t = preview.currentTime;
    return Math.min(t, Math.max(0, 28 / 24 - t));
  }
  function resumeFilm() {
    if (!idle || seasons.active) return;
    idle = false;
    preview.pause();
    if (preview.hidden) return;
    // Hold the exact preview frame until the matching master frame is decoded.
    target = previewTime();
    seek(target, 1);
  }
  // The whole route is a single stream in each direction.
  function prepare(part) {
    const url = winter
      ? "media/seasons/winter-" +
        (part.reverse ? "back" : "forward") +
        ".mp4?v=44"
      : part.reverse
        ? "media/film-back.mp4?v=53"
        : "media/film-forward.mp4?v=53";
    if (players.has(url)) return players.get(url);
    const video = document.createElement("video");
    const item = { video, part };
    video.dataset.direction = part.reverse ? "back" : "forward";
    players.set(url, item);
    video.playsInline = video.muted = video.defaultMuted = true;
    video.preload = "auto";
    video.style.visibility = "hidden";

    reel.prepend(video);
    video.onloadedmetadata =
      video.onprogress =
      video.onloadeddata =
      video.oncanplay =
      video.onseeked =
        () => {
          if (item === desired) schedule();
        };
    video.onwaiting = () => {
      if (item === visible && !video.seeking && video.currentTime > 0) waits++;
    };
    video.onerror = () => {
      players.delete(url);
      video.remove();
      const playing = visible === item;
      if (playing) visible = null;
      if (item === desired || (active && playing && !desired)) {
        auto = false;
        failed = true;
        desired = null;
        target = position;
        events.error();
      }
    };
    if (local) {
      // esbuild's local server may ignore range requests in WebKit.
      fetch(url)
        .then((r) => {
          if (!r.ok) throw Error(r.status);
          return r.blob();
        })
        .then((blob) => (video.src = URL.createObjectURL(blob)))
        .catch(() => (video.src = url));
    } else video.src = url;
    return item;
  }
  function schedule() {
    if (active && !tick) tick = requestAnimationFrame(update);
  }
  function present(item) {
    if (!idle) preview.hidden = true;
    if (visible !== item) {
      if (visible) {
        visible.video.pause();
        visible.video.style.visibility = "hidden";
      }
      visible = item;
      item.video.style.visibility = "visible";
    }
  }
  function stop() {
    clearTimeout(retry);
    if (visible) visible.video.pause();
    desired = null;
  }
  function seek(time, sign) {
    stop();
    failed = false;
    position = clamp(time);
    desired = prepare(streamAt(position, sign, duration));
    desired.requested = null;
    schedule();
  }
  function update(now) {
    tick = 0;
    if (
      !active ||
      failed ||
      (!desired && position === duration && target === duration)
    )
      return;
    if (desired) {
      const { video, part } = desired;
      clearTimeout(retry);
      retry = setTimeout(schedule, 120);
      if (video.readyState < 1 || video.seeking) return;
      const time = localTime(position, part);
      if (
        Math.abs(video.currentTime - time) > 0.019 &&
        desired.requested !== time
      ) {
        desired.requested = time;
        video.currentTime = time;
        return;
      }
      if (video.readyState < 2) return;
      clearTimeout(retry);
      present(desired);
      desired = null;
    }
    if (!visible) return;
    if (idle) {
      sync();
      return;
    }
    const { video, part } = visible;
    if (stats && now - lastStats > 350) {
      lastStats = now;
      const q = video.getVideoPlaybackQuality?.();
      document.title =
        (part.reverse ? "Rückwärts" : "Vorwärts") +
        " · " +
        (q?.totalVideoFrames ?? "–") +
        " Frames · " +
        (q?.droppedVideoFrames ?? "–") +
        " verworfen · " +
        waits +
        " Pufferpausen";
    }
    if (!video.paused || video.ended)
      position = Math.max(
        part.offset,
        Math.min(part.end, globalTime(video.currentTime, part)),
      );
    const diff = target - position;
    sync();
    if (
      Math.abs(diff) < 0.009 ||
      (!video.paused && part.reverse !== backwards(diff))
    ) {
      video.pause();
      lastFrame = 0;
      if (target === duration || target === 0) position = target;
      else target = position;
      auto = false;
      sync();

      return;
    }
    const sign = Math.sign(diff);
    if (sign > 0 && !navigator.connection?.saveData && !reverseRequested) {
      reverseRequested = true;
      prepare(streamAt(position, -1, duration));
    }
    if (reduced.matches && !auto) {
      seek(target, sign);
      return;
    }
    if (part.reverse !== backwards(sign)) {
      seek(position, sign);
      return;
    }
    {
      if (auto) rate = 1;
      else {
        if (!lastFrame || now - lastFrame > 130 || video.paused) rate = 1.2;
        const elapsed = lastFrame ? now - lastFrame : 16;
        rate = playbackSpeed(diff, rate, elapsed);
      }
      lastFrame = now;
      if (
        Math.abs(video.playbackRate - rate) > 0.035 ||
        (auto && video.playbackRate !== 1)
      )
        video.playbackRate = rate;
    }
    if (video.paused) {
      if (video.ended) {
        position = part.reverse ? part.offset : part.end;
        seek(position, sign);
        return;
      }
      video.play().catch((e) => {
        if (
          e.name !== "AbortError" &&
          active &&
          video === visible?.video &&
          video.paused
        ) {
          auto = false;
          target = position;
          sync();
        }
      });
    }
    schedule();
  }
  function moveTo(t) {
    const dir = Math.sign(t - position);
    target = clamp(t);
    if (desired && dir && desired.part.reverse !== backwards(dir)) {
      seek(position, dir);
      return;
    }
    if (visible && !desired && visible.part.reverse !== backwards(dir))
      visible.video.pause();
    schedule();
  }
  function takeControl() {
    if (!auto) return;
    auto = false;
    target = position;
  }
  function tour(start = "full") {
    seasons.close(false);
    cancelPreview();
    if (start === "finish") {
      stop();
      if (visible) {
        visible.video.style.visibility = "hidden";
        visible = null;
      }
      position = target = duration;
      auto = false;
      sync();
      return;
    }
    auto = !reduced.matches || start === "full";
    const at = (winter ? winterStops : mainStops)[start] ?? 0;
    target = auto ? duration : at;
    seek(at, 1);
    sync();
  }
  function advance() {
    if (seasons.active) return seasons.toggle();
    resumeFilm();
    if (failed) {
      seek(position, 1);
      auto = true;
      target = duration;
      return;
    }
    if (!desired && !visible) return tour();
    if (position >= duration - 0.01) return tour();
    if (auto) {
      takeControl();
      visible?.video.pause();

      sync();
      return;
    }
    auto = true;
    moveTo(duration);
    sync();
  }
  const paths = houses.flatMap(({ key, floors }, index) =>
    Object.keys(floors).map((level, floor) => {
      const path = document.createElementNS(svg.namespaceURI, "path");
      svg.append(path);
      // The moving façade may pass under a stationary pointer during playback.
      // Only intentional pointer motion should light a floor.
      path.onpointermove = (e) => {
        if (
          !active ||
          !still ||
          drag ||
          e.buttons ||
          e.pointerType === "touch" ||
          path.classList.contains("lit")
        )
          return;
        path.classList.add("lit");
        focus = path;
        const bounds = path.getBoundingClientRect();
        tag.textContent =
          names[index] +
          "  /  " +
          ["EG", "1. OG", "2. OG", "Dachgeschoss"][floor];
        tag.style.left =
          Math.max(
            115,
            Math.min(el.clientWidth - 115, bounds.x + bounds.width / 2),
          ) + "px";
        tag.style.top = Math.max(130, bounds.y - 44) + "px";
        tag.classList.add("visible");
        events.hover({ index, floor });
      };
      path.onpointerleave = () => {
        path.classList.remove("lit");
        if (focus !== path) return;
        tag.classList.remove("visible");
        if (still) events.hover(null);
      };
      path.onclick = () => {
        if (active && !drag?.moved && still) {
          focus = path;
          events.select({ index, floor });
        }
      };
      return { key, level, path, index, floor };
    }),
  );
  function sync() {
    if (!active) return;
    // Storey outlines are traced on the opening and arrival frames of the
    // project film, so floors can be picked while the camera rests there.
    const rest = winter
      ? null
      : position >= duration - 0.009
        ? "end"
        : position < 0.02 && !auto
          ? "start"
          : null;
    if (still !== rest) {
      still = rest;
      wrap.classList.toggle("guided", !rest);
      svg.querySelector(".lit")?.classList.remove("lit");
      focus = null;
      tag.classList.remove("visible");
      events.hover(null);
      if (rest)
        for (const { path, key, level } of paths)
          path.setAttribute("d", outlines[rest][key][level] ?? "");
    }
    const phase =
      position >= duration - 0.009
        ? "finish"
        : position < 0.65
          ? "opening"
          : "film";
    if (phase !== lastPhase) {
      lastPhase = phase;
      wrap.dataset.phase = phase;
      events.phase(phase);
    }
    if (!idle && !seasons.active) events.progress(position / duration, auto);
  }
  function scrub(fraction) {
    if (seasons.active) return seasons.scrub(fraction);
    if (!active) return;
    idle = false;
    preview.pause();
    auto = false;
    target = clamp(fraction * duration);
    seek(target, 1);
    events.progress(target / duration, false);
  }
  function nudge(d) {
    if (!active || !d) return;
    if (position === duration && !desired) {
      if (d > 0) return;
      seek(position, -1);
    }
    takeControl();
    if (idle && d < 0) return;
    resumeFilm();
    moveTo(travelTarget(position, target, d));
  }
  function wheel(e) {
    if (seasons.active) return;
    // Only the Projektfilm scrubs with the wheel. On the houses, and over
    // the pages and the side card, scrolling never moves the film.
    if (
      !active ||
      lastPhase === "finish" ||
      e.target.closest?.("#page, #side-card") ||
      e.defaultPrevented ||
      e.ctrlKey ||
      Math.abs(e.deltaY) <= Math.abs(e.deltaX) ||
      document.querySelector("dialog[open]") ||
      e.target.closest("dialog,details")
    )
      return;
    e.preventDefault();
    const d =
      e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(d) >= 1) nudge((d * manualSpeed) / 120);
  }
  document.addEventListener("wheel", wheel, { passive: false });
  wrap.onpointerdown = (e) => {
    if (seasons.active) return;
    if (!active || lastPhase === "finish" || e.target.closest("button")) return;
    if (auto || target !== position) {
      takeControl();
      target = position;
      visible?.video.pause();

      sync();
    }
    drag = { x: e.clientX, y: e.clientY, t: position, moved: false };
  };
  wrap.onpointermove = (e) => {
    if (!drag || !e.buttons) return;
    const x = drag.x - e.clientX,
      y = drag.y - e.clientY;
    if (!drag.moved && Math.hypot(x, y) > 5) {
      if (idle) {
        resumeFilm();
        drag.t = position;
      }
      drag.moved = true;
      wrap.setPointerCapture(e.pointerId);
    }
    if (drag.moved) {
      if (position === duration && !desired) seek(duration, -1);
      const distance = Math.abs(x) > Math.abs(y) ? x : y;
      moveTo(drag.t + (distance * manualSpeed) / 84);
    }
  };
  wrap.onpointercancel = () => {
    drag = null;
  };
  wrap.onpointerup = () => {
    drag = null;
  };
  document.addEventListener("keydown", (e) => {
    if (document.body.classList.contains("on-page")) return;
    if (seasons.active) {
      if (
        e.key === "Escape" &&
        !document.querySelector("dialog[open],details[open]")
      )
        seasons.close();
      return;
    }
    if (
      !active ||
      lastPhase === "finish" ||
      document.querySelector("dialog[open]") ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.target.closest?.("details,input")
    )
      return;
    if (e.key === " " && !e.target.closest("button")) {
      e.preventDefault();
      advance();
      return;
    }
    const step = {
      ArrowDown: 1,
      ArrowRight: 1,
      ArrowUp: -1,
      ArrowLeft: -1,
      PageDown: 4,
      PageUp: -4,
    }[e.key];
    if (step) {
      e.preventDefault();
      if (Math.abs(step) > 1) {
        takeControl();
        resumeFilm();
        moveTo(position + step);
      } else nudge(step);
    }
    if (e.key === "End" || e.key === "Home") {
      e.preventDefault();
      tour(e.key === "End" ? "finish" : "start");
      if (e.key === "Home") {
        auto = false;
        target = 0;
      }
    }
  });
  return {
    tour,
    scrub,
    // The houses open on the seasons as one running exterior film.
    exterior() {
      if (active) seasons.loop("spring");
    },
    light(h, f) {
      for (const p of paths)
        p.path.classList.toggle("lit", p.index === h && p.floor === f);
    },
    advance,
    show(mode, start, winterTour = false) {
      seasons.close(false);
      cancelPreview();

      stop();

      active = mode === "home";
      wrap.hidden = !active;
      auto = false;
      drag = focus = null;
      if (!active) return;
      if (winter !== winterTour) {
        winter = winterTour;
        duration = winter ? winterDuration : mainDuration;
        reverseRequested = false;
        preview.removeAttribute("src");
        preview.load();
      }
      still = undefined;
      lastPhase = null;
      position = target = 0;
      tag.classList.remove("visible");
      if (visible) {
        visible.video.style.visibility = "hidden";
        visible = null;
      }
      if (start) {
        tour(start);
        return;
      }
      const first = prepare(streamAt(0, 1, duration));
      if (!visible) present(first);
      // The opening holds on the first frame until the visitor starts the film.
      seek(0, 1);
      sync();
    },
  };
}
