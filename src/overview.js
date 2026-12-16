import {
  manualSpeed,
  openingTime,
  playbackSpeed,
  travelTarget,
} from "./motion.js";
import { views } from "../data/floors.json";
import times from "../media/timing.json";
import { filmZones } from "./film-zones";
import { houses, names } from "./plans";
import {
  join,
  roomsAt,
  duration,
  interiors,
  closing,
  streamAt,
  globalTime,
  localTime,
} from "./timeline";

const backwards = (delta) => delta < 0;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (t) => Math.min(duration, Math.max(0, t));
const cue = (n) => times.findIndex((t) => t >= n) / 60;
const stops = {
  full: 0,
  terrace: cue(359),
  inside: cue(1030),
  outlook: cue(2065),
  floors: closing,
  entry: join,
  exit: closing,
  rooms: interiors,
  finish: duration,
};
export function overview(el, events) {
  const wrap = document.createElement("div");
  wrap.className = "overview";
  wrap.innerHTML = `<div class="reel"><svg class="facade" viewBox="0 0 1600 900"></svg><svg class="film-rooms" viewBox="0 0 960 540" aria-label="Räume im Grundriss" hidden></svg></div><div class="level-tag"></div>`;
  el.append(wrap);
  const reel = wrap.querySelector(".reel"),
    svg = wrap.querySelector(".facade"),
    tag = wrap.querySelector(".level-tag");
  const stats = new URLSearchParams(location.search).has("stats");
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  let visiting = false;
  let active = false,
    frame = -1,
    chapter = -1,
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
  let lastFrame = 0,
    rate = 1,
    ceiling = 1,
    fastFrames = 0,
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
  function cancelPreview() {
    idle = false;
    preview.pause();
    preview.hidden = true;
  }
  function idlePlayback() {
    if (!idle) return;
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
    if (!idle) return;
    preview.hidden = false;
    sync();
  };
  preview.ontimeupdate = () => {
    if (idle && !preview.hidden) sync();
  };
  document.addEventListener("visibilitychange", idlePlayback);
  reduced.addEventListener("change", idlePlayback);
  function startPreview() {
    if (reduced.matches || navigator.connection?.saveData) return;
    idle = true;
    if (!preview.hasAttribute("src")) preview.src = "media/opening.mp4";
    else preview.currentTime = 0;
    idlePlayback();
  }
  function resumeFilm() {
    if (!idle) return;
    idle = false;
    preview.pause();
    if (preview.hidden) return;
    // Hold the exact preview frame until the matching master frame is decoded.
    target = openingTime(preview.currentTime);
    seek(target, 1);
  }
  // Keep the forward and reverse edits separate. A direction change is one
  // seek, never an endless series of seeks for every wheel event.
  function prepare(part) {
    const url =
      (part.second ? "media/sections/tour" : "media/walk-1080") +
      (part.reverse ? "-reverse" : "") +
      (part.second ? ".mp4?v=daylight20" : ".mp4?v=studio21");
    if (players.has(url)) return players.get(url);
    const video = document.createElement("video");
    const item = { video, part };
    players.set(url, item);
    video.playsInline = video.muted = video.defaultMuted = true;
    video.preload = "auto";
    video.style.visibility = "hidden";

    reel.prepend(video);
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
      if (visible === item) visible = null;
      if (item === desired) {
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
    if (visible) visible.video.pause();
    desired = null;
  }
  function seek(time, sign) {
    stop();
    failed = false;
    position = clamp(time);
    desired = prepare(streamAt(position, sign));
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
      if (video.readyState < 1 || video.seeking) return;
      const time = localTime(position, part);
      if (Math.abs(video.currentTime - time) > 0.019) {
        video.currentTime = time;
        return;
      }
      if (video.readyState < 2) return;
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
      if (visiting) events.arrived();
      return;
    }
    const sign = Math.sign(diff);
    if (reduced.matches && !auto) {
      seek(target, sign);
      return;
    }
    if (
      part.reverse !== backwards(sign) ||
      streamAt(position, sign).second !== part.second
    ) {
      seek(position, sign);
      return;
    }
    if (!part.second && position > join - 9) prepare(streamAt(join, 1));
    if (part.second && position < join + 5 && part.reverse)
      prepare(streamAt(join, -1));
    if (visiting) {
      // Preserve the full camera path and cap travel speed even between distant rooms.
      const speed = Math.min(2, 1 + Math.max(0, Math.abs(diff) - 1) * 0.17);
      if (Math.abs(speed - video.playbackRate) > 0.065)
        video.playbackRate = speed;
    } else {
      if (auto) rate = 1;
      else {
        if (!lastFrame || now - lastFrame > 130 || video.paused) rate = 0.84;
        // A 60 fps source at 1.35x needs 81 display frames per second.
        // Unlock that rate only after sustained high-refresh rendering.
        const elapsed = lastFrame ? now - lastFrame : 16;
        if (lastFrame && elapsed < 12.3) {
          if (++fastFrames >= 5) ceiling = manualSpeed;
        } else if (lastFrame && elapsed > 14) {
          fastFrames = 0;
          ceiling = 1;
        }
        rate = playbackSpeed(diff, rate, elapsed, ceiling);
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
          if (visiting) events.interrupted();
        }
      });
    }
    schedule();
  }
  function moveTo(t) {
    const dir = Math.sign(t - position);
    target = clamp(t);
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
    const at = stops[start] ?? 0;
    if (at <= join && at > join - 9) prepare(streamAt(join, 1));
    if (!at && visible?.part.second) {
      visible.video.pause();
      visible.video.style.visibility = "hidden";
      visible = null;
    }
    target = auto ? duration : at;
    seek(at, 1);
    sync();
  }
  function advance() {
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
  const roomLayer = wrap.querySelector(".film-rooms");
  let hotRoom = null,
    lastTime = -1;
  function highlight(path, e) {
    if (!active || roomLayer.hasAttribute("hidden")) return;
    if (hotRoom && hotRoom !== path) unhighlight(hotRoom);
    path.classList.add("lit");
    hotRoom = path;
    focus = path;
    const box = e.clientX == null ? path.getBoundingClientRect() : null;
    const x = e.clientX ?? box.x + box.width / 2,
      y = e.clientY ?? box.y;
    if (tag.textContent !== path.ariaLabel)
      tag.textContent = path.getAttribute("aria-label");
    tag.style.left = Math.max(90, Math.min(el.clientWidth - 90, x)) + "px";
    tag.style.top = Math.max(124, y - 60) + "px";
    tag.classList.add("visible");
  }
  function unhighlight(path) {
    if (hotRoom !== path) return;
    path.classList.remove("lit");
    hotRoom = focus = null;
    tag.classList.remove("visible");
  }
  const areas = filmZones(15).map(({ id, label }) => {
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("role", "button");
    path.setAttribute("aria-label", id === "stairs" ? "Zugang" : label);
    path.setAttribute("tabindex", "0");
    // Moving polygons beneath a still cursor must not light up the
    // next room in the middle of a camera move.
    path.onpointermove = (e) => {
      if (!drag && !e.buttons && e.pointerType !== "touch") highlight(path, e);
    };
    path.onfocus = (e) => {
      if (path.matches(":focus-visible")) highlight(path, e);
    };
    path.onpointerleave = path.onblur = () => unhighlight(path);
    function visit() {
      if (!active || roomLayer.hasAttribute("hidden") || drag?.moved) return;
      takeControl();
      events.inspect(id);
    }
    path.onclick = visit;
    path.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        visit();
      }
    };
    roomLayer.append(path);
    return path;
  });
  function updateRooms(time) {
    const visible = time >= 12.29 && time < 18.9;
    if (!visible && lastTime === -1) return;
    roomLayer.toggleAttribute("hidden", !visible);
    if (!visible) {
      if (hotRoom) unhighlight(hotRoom);
      lastTime = -1;
      return;
    }
    if (lastTime === time) return;
    lastTime = time;
    filmZones(time).forEach(({ points }, index) => {
      const path = areas[index];
      path.setAttribute(
        "d",
        "M" +
          points.map(([x, y]) => x.toFixed(2) + "," + y.toFixed(2)).join("L") +
          "Z",
      );
    });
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
          chapter > 0 ||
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
        if (chapter === 0) events.hover(null);
      };
      path.onclick = () => {
        if (active && !visiting && !drag?.moved && chapter === 0) {
          focus = path;
          events.select({ index, floor });
        }
      };
      return { key, level, path, index, floor };
    }),
  );
  function sync() {
    if (!active || visiting) return;
    const camera =
      idle && !preview.hidden ? openingTime(preview.currentTime) : position;
    const t =
      position >= duration - 0.009
        ? 0
        : times[Math.min(times.length - 1, Math.round(camera * 60))] / 60;
    const i = t < 1.06 ? 0 : 1;
    if (chapter !== i) {
      chapter = i;
      wrap.classList.toggle("guided", i !== 0);
      svg.querySelector(".lit")?.classList.remove("lit");
      focus = null;
      tag.classList.remove("visible");
      events.hover(null);
    }
    updateRooms(t);
    if (i === 0) {
      const index = Math.min(21, Math.round(t * 20));
      if (frame !== index) {
        for (const { path, key, level } of paths)
          path.setAttribute("d", views[index].p[key][level]);
        frame = index;
      }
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
    if (!idle) events.progress(position / duration, auto);
  }
  function scrub(fraction) {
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
    if (
      !active ||
      visiting ||
      lastPhase === "finish" ||
      e.defaultPrevented ||
      e.ctrlKey ||
      Math.abs(e.deltaY) <= Math.abs(e.deltaX) ||
      e.target.closest("dialog,details")
    )
      return;
    e.preventDefault();
    const d =
      e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
    if (Math.abs(d) >= 1) nudge((d * manualSpeed) / 145);
  }
  document.addEventListener("wheel", wheel, { passive: false });
  wrap.onpointerdown = (e) => {
    if (
      !active ||
      (!visiting && lastPhase === "finish") ||
      e.target.closest("button")
    )
      return;
    if (!visiting && (auto || target !== position)) {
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
    if (visiting) {
      drag.travel = Math.abs(x) > Math.abs(y) ? x : y;
      return;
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
    if (visiting && Math.abs(drag?.travel) > 35)
      events.step(Math.sign(drag.travel));

    drag = null;
  };
  document.addEventListener("keydown", (e) => {
    if (
      !active ||
      visiting ||
      lastPhase === "finish" ||
      document.querySelector("dialog[open]") ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.target.closest?.("details[open],input")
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
    light(h, f) {
      for (const p of paths)
        p.path.classList.toggle("lit", p.index === h && p.floor === f);
    },
    visit(room) {
      cancelPreview();
      const at = join + roomsAt[room];
      const continuous = visiting && !failed;
      visiting = active = true;
      auto = false;
      wrap.hidden = false;
      wrap.classList.add("guided");
      roomLayer.setAttribute("hidden", "");
      tag.classList.remove("visible");
      wrap.dataset.phase = "room";
      if (!continuous || Math.abs(position - at) < 0.2) {
        if (visible) {
          visible.video.style.visibility = "hidden";
          visible.video.pause();
          visible = null;
        }
        seek(at - Math.min(1.6, roomsAt[room]), 1);
      }
      moveTo(at);
    },
    advance,
    show(mode, start) {
      cancelPreview();
      visiting = false;
      stop();
      if (mode === "plan" && start === "rooms") prepare(streamAt(join, 1));
      active = mode === "home";
      wrap.hidden = !active;
      auto = false;
      drag = focus = null;
      if (!active) return;
      chapter = -1;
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
      const first = prepare(streamAt(0, 1));
      if (!visible) present(first);
      seek(0, 1);
      sync();
      startPreview();
    },
  };
}
