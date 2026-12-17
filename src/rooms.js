import { cameraTurn } from "./turn.js";
import {
  interiorMovie,
  shotRange,
  camera,
  section,
  modelMovie,
  modelURL,
} from "./sections.js";
export function apartmentRooms(plan, unit) {
  return Object.keys(section(plan).units[unit - 1] ?? {});
}
export function roomTake(plan, unit, room, overhead = false, floor = 0) {
  if (apartmentRooms(plan, unit).includes(room))
    return overhead
      ? modelMovie(plan, unit)
      : interiorMovie(plan, unit, room, floor);
}
export function roomPlayer(scene, step, finished, playback) {
  const layer = document.createElement("div");
  layer.className = "room-film";
  layer.hidden = true;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  let video = document.createElement("video");
  video.muted = video.playsInline = video.defaultMuted = true;
  video.preload = "auto";
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  layer.append(canvas, video);
  scene.append(layer);
  let still,
    heldFrame = false,
    frame,
    task = 0,
    swipe,
    current,
    source,
    ready,
    preload,
    cancelTurn,
    lastRoom,
    resumeTask;
  function resumeVisible() {
    if (document.hidden || resumeTask !== task) return;
    resumeTask = null;
    if (!layer.hidden && !video.ended && video.paused)
      video.play().catch(() => playback(true));
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !video.paused && !video.ended) resumeTask = task;
    else resumeVisible();
  });
  window.addEventListener("pageshow", resumeVisible);
  // Development servers may ignore Range and clamp all seeks to zero.
  // Keep only one seekable local movie. Pages streams HTTP ranges directly.
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  let cached;
  function releaseMovie() {
    cached?.request.abort();
    if (cached?.objectURL && cached.objectURL !== source)
      URL.revokeObjectURL(cached.objectURL);
    cached = null;
  }
  function movieURL(url) {
    if (!local) return Promise.resolve(url);
    if (cached?.url === url) return cached.ready;
    releaseMovie();
    const entry = { url, request: new AbortController() };
    cached = entry;
    entry.ready = fetch(url, { signal: entry.request.signal })
      .then((response) => {
        if (!response.ok) throw Error(response.status);
        return response.blob();
      })
      .then((blob) => {
        if (entry !== cached) return url;
        entry.objectURL = URL.createObjectURL(blob);
        return entry.objectURL;
      })
      .catch(() => url);
    return entry.ready;
  }
  function cancel(continuous = false) {
    resumeTask = null;
    task++;
    cancelTurn?.();
    cancelTurn = null;
    canvas.getAnimations().forEach((a) => a.cancel());
    cancelAnimationFrame(frame);
    video.onplay =
      video.onpause =
      video.onplaying =
      video.onended =
      video.onerror =
        null;
    if (!continuous) video.pause();
  }
  function hide() {
    cancel();
    heldFrame = false;
    canvas.hidden = true;
    lastRoom = current = swipe = null;
    layer.hidden = true;
    video.removeAttribute("src");
    video.load();
    releaseMovie();
    if (source?.startsWith("blob:")) URL.revokeObjectURL(source);
    source = null;
    preload = null;
  }
  function load(url) {
    if (source === url) return;
    if (source?.startsWith("blob:") && source !== cached?.objectURL)
      URL.revokeObjectURL(source);
    source = url;
    if (preload?.getAttribute("src") === url) {
      preload.hidden = video.hidden;
      video.replaceWith(preload);
      video = preload;
      preload = null;
    } else video.src = url;
  }
  // Preserve the visible frame before changing either the source or the time.
  // A seek can briefly display a black frame, particularly in WebKit.
  function holdFrame(show = true) {
    if (layer.hidden) return false;
    if (video.hidden || video.seeking || video.readyState < 2) return heldFrame;
    fit();
    const w = Math.min(canvas.width, (canvas.height * 16) / 9);
    const h = (w * 9) / 16;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    heldFrame = true;
    canvas.hidden = !show;
    return true;
  }
  function reveal(id, direction = 1) {
    if (id !== task) return;
    video.hidden = false;
    const complete = () => {
      if (id === task) {
        canvas.hidden = true;
        heldFrame = false;
        cancelTurn = null;
      }
    };
    if (canvas.hidden || !heldFrame || reducedMotion.matches) return complete();
    cancelTurn = cameraTurn(canvas, video, direction, complete);
  }
  function show(key, progress, next) {
    layer.dataset.mode = "floor";
    cancel();
    const id = task;
    lastRoom = null;
    const held = holdFrame();
    current = null;
    layer.hidden = video.hidden = false;
    canvas.hidden = !held;
    load("media/rooms/" + key + ".mp4?v=38");
    video.loop = false;
    if (held) video.onplaying = () => reveal(id);
    video.poster = "media/rooms/" + key + ".webp?v=38";
    video.currentTime = 0;
    prime(next);
    video.onended = () => finished(true);
    video.onerror = () => finished(false);
    video.play().catch(() => {
      if (id === task) finished(false);
    });
    function track() {
      if (task !== id || video.ended) return;
      if (video.duration)
        progress.style.transform = `scaleX(${video.currentTime / video.duration})`;
      frame = requestAnimationFrame(track);
    }
    if (progress) track();
  }
  function prime(next) {
    if (next && local) movieURL(next);
    if (next && !local) {
      if (preload?.getAttribute("src") === versioned(next)) return;
      if (preload) {
        preload.removeAttribute("src");
        preload.load();
      }
      preload = document.createElement("video");
      preload.muted = preload.playsInline = preload.defaultMuted = true;
      preload.preload = "auto";
      preload.src = versioned(next);
    }
  }
  // Use the identical source framing for native video and arbitrary jumps.
  // The canvas also holds a decoded frame while a new clip buffers.
  function draw(view) {
    heldFrame = false;
    current = view;
    const [x, y, h] = view;
    const scale = Math.min((canvas.width * 9) / 16, canvas.height) / h;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.beginPath();
    const w = Math.min(canvas.width, (canvas.height * 16) / 9);
    const height = (w * 9) / 16;
    ctx.rect((canvas.width - w) / 2, (canvas.height - height) / 2, w, height);
    ctx.clip();
    ctx.drawImage(
      still,
      canvas.width / 2 - x * scale,
      canvas.height / 2 - y * scale,
      500 * scale,
      500 * scale,
    );
    ctx.restore();
  }
  function fit() {
    // Keep the held surface at source resolution on large Retina displays.
    // Anything larger makes the decoder copy and rescale pixels twice.
    const ratio = Math.min(
      devicePixelRatio,
      2,
      Math.max(1920 / layer.clientWidth, 1080 / layer.clientHeight),
    );
    const w = Math.round(layer.clientWidth * ratio);
    const h = Math.round(layer.clientHeight * ratio);
    if (!w || !h || (canvas.width === w && canvas.height === h)) return;
    canvas.width = w;
    canvas.height = h;
    ctx.imageSmoothingQuality = "high";
    if (current && still?.naturalWidth) draw(current);
  }
  new ResizeObserver(() => {
    if (!layer.hidden && !heldFrame) fit();
  }).observe(layer);
  function versioned(url) {
    if (local || !url.includes("/source/rooms/")) return url;
    if (url.endsWith("/12-living.mp4")) return url + "?v=40";
    if (
      /\/(?:0[1-3]-living|1[1-4]-living|11-dining)(?:-[012])?\.mp4$/.test(url)
    )
      return url + "?v=35";
    if (/-[12]\.mp4$/.test(url)) return url + "?v=34";
    return url + (/\/rooms\/0/.test(url) ? "?v=33" : "?v=32");
  }
  function focus(
    plan,
    unit,
    key,
    origin,
    progress,
    overhead = false,
    floor = 0,
  ) {
    const list = apartmentRooms(plan, unit);
    layer.dataset.mode = overhead ? "plan" : "indoor";
    const index = list.indexOf(key);
    const { start, seconds, end } = shotRange(
      list,
      index,
      overhead,
      plan,
      unit,
    );
    const direction = index < list.indexOf(lastRoom) ? -1 : 1;
    lastRoom = key;
    const urlForRoom = versioned(roomTake(plan, unit, key, overhead, floor));
    let movie = cached?.url === urlForRoom ? cached.objectURL : urlForRoom;
    const continuous =
      overhead &&
      source === movie &&
      !video.hidden &&
      !!progress &&
      !video.paused &&
      Math.abs(video.currentTime - start) < 0.18;
    cancel(continuous);
    const id = task;
    const target = camera(plan, unit, key);
    const full = camera(plan, unit);
    const from =
      current ?? (progress ? camera(plan, unit, list[index - 1]) : full);
    layer.hidden = false;
    const url = modelURL(plan);
    if (still?.getAttribute("src") !== url) {
      still = new Image();
      still.src = url;
      ready = still.decode();
    }
    const reduced = reducedMotion.matches;
    const previous = camera(plan, unit, list[index - 1]);
    const adjacent = from.every((v, i) => Math.abs(v - previous[i]) < 0.1);
    const panOnly =
      overhead && !continuous && !progress && (!adjacent || reduced);
    function glide(done) {
      const fadeToPlan = heldFrame && !reduced && !video.hidden;
      video.hidden = !fadeToPlan;
      canvas.hidden = false;
      video.pause();
      if (fadeToPlan) {
        draw(from);
        const fade = canvas.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 260,
          easing: "ease-in-out",
        });
        fade.onfinish = () => {
          if (task === id) video.hidden = true;
        };
      }
      let then;
      function animate(now) {
        if (id !== task) return;
        then ??= now;
        const t = reduced ? 1 : Math.min(1, (now - then) / 1050);
        const k = t * t * t * (10 + t * (-15 + 6 * t));
        draw(from.map((v, i) => v + (target[i] - v) * k));
        if (t < 1) frame = requestAnimationFrame(animate);
        else if (done) done();
        else if (progress) finished(true);
      }
      frame = requestAnimationFrame(animate);
    }
    function run() {
      if (id !== task) return;
      if (!continuous) {
        if (origin || !holdFrame()) {
          fit();
          draw(from);
        }
        if (!panOnly) video.hidden = true;
        canvas.hidden = false;
        if (origin && !reduced) {
          const box = layer.getBoundingClientRect(),
            ratio =
              Math.min(origin.width, origin.height) /
              Math.min((box.width * 9) / 16, box.height);
          canvas.getAnimations().forEach((a) => a.cancel());
          canvas.animate(
            [
              {
                transform: `translate(${origin.x + origin.width / 2 - box.x - box.width / 2}px,${origin.y + origin.height / 2 - box.y - box.height / 2}px) scale(${ratio})`,
              },
              { transform: "none" },
            ],
            { duration: 560, easing: "cubic-bezier(.22,.61,.36,1)" },
          );
        }
      }
      if (panOnly) return glide();
      if (!overhead && !continuous && origin && !reduced) {
        load(movie);
        video.currentTime = start;
        return glide(playClip);
      }
      playClip();
    }
    function playClip() {
      if (task !== id) return;
      video.removeAttribute("poster");
      load(movie);
      if (!continuous && Math.abs(video.currentTime - start) > 0.001)
        video.currentTime = start;
      video.loop = false;
      if (!overhead) {
        video.onplay = video.onpause = () => {
          if (task === id) playback(video.paused);
        };
      }
      let failed = false;
      const fallback = () => {
        if (task !== id || failed) return;
        failed = true;
        cancelAnimationFrame(frame);
        video.onerror = video.onended = null;
        if (!overhead) {
          playback(true);
          finished(false);
          return;
        }
        glide();
      };
      video.onerror = fallback;
      if (!overhead)
        video.onended = () => {
          if (id !== task) return;
          playback(true);
          if (progress?.isConnected) finished(true);
        };
      let presented = continuous;
      let lastTime = -1,
        lastChange = performance.now();
      function track(now) {
        if (task !== id) return;
        if (
          !video.seeking &&
          video.readyState >= 2 &&
          video.currentTime >= start - 0.03
        ) {
          if (!presented) {
            presented = true;
            reveal(id, direction);
            if (!overhead && progress?.isConnected && index + 1 < list.length)
              prime(roomTake(plan, unit, list[index + 1], false, floor));
          }
          const time = video.currentTime;
          const t = Math.min(1, Math.max(0, ((time - start) * 60) / 88));
          const k = t * t * t * (10 + t * (-15 + 6 * t));
          current = overhead
            ? from.map((v, i) => v + (target[i] - v) * k)
            : target;
          // Let a single shot finish naturally when the visitor stops the tour.
          if (!overhead && !progress?.isConnected) return;
          if (progress)
            progress.style.transform = `scaleX(${Math.min(1, (time - start) / seconds)})`;
          if (time !== lastTime) {
            lastTime = time;
            lastChange = now;
          }
          // Only the shared overhead stream needs a chapter cutoff.
          // Native ended advances individual clips even when rAF is throttled.
          if (!overhead) {
            // Some decoders release their surface before dispatching ended.
            // Keep one late sample behind the video for those browsers.
            if (canvas.hidden && !heldFrame && time >= seconds - 0.16)
              holdFrame(false);
            if (!video.ended) frame = requestAnimationFrame(track);
            return;
          }
          const running = progress?.isConnected && index < list.length - 1;
          if (time >= end - (running ? 0.006 : 0.065) || video.ended) {
            current = target;
            if (!running) {
              video.pause();
              // A delayed rAF must never leave the next room on screen.
              if (time >= end && index < list.length - 1)
                video.currentTime = end - 0.06;
            }
            finished(true);
            return;
          }
        }
        if (document.hidden || video.paused) lastChange = now;
        if (now - lastChange > 8000) return fallback();
        frame = requestAnimationFrame(track);
      }
      frame = requestAnimationFrame(track);
      // Safari can suspend playback for a hidden element. The old shot
      // covers it until the requested frame is decoded.
      video.hidden = false;
      if (video.paused)
        video.play().catch((error) => {
          if (task !== id) return;
          if (!overhead && error.name === "NotAllowedError") {
            playback(true);
            finished(false);
          } else fallback();
        });
    }
    if (continuous) return run();
    if (origin) {
      video.hidden = true;
      canvas.hidden = false;
      ready.then(
        () => {
          if (id !== task) return;
          fit();
          draw(from);
        },
        () => {},
      );
    }
    Promise.all([ready, panOnly ? null : movieURL(urlForRoom)]).then(
      ([, url]) => {
        movie = url;
        run();
      },
      () => {
        if (id === task) finished(false);
      },
    );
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
  };
  function toggle() {
    resumeTask = null;
    if (video.error) return false;
    if (video.paused || video.ended) {
      if (video.ended) video.currentTime = 0;
      video.play().catch(() => playback(true));
    } else video.pause();
    return true;
  }
  function suspend() {
    const id = task;
    let restart = !video.paused;
    function hold() {
      restart = true;
      video.pause();
    }
    video.addEventListener("play", hold);
    video.pause();
    return () => {
      video.removeEventListener("play", hold);
      if (restart && id === task && !video.ended)
        video.play().catch(() => playback(true));
    };
  }
  return { hide, show, focus, toggle, suspend };
}
