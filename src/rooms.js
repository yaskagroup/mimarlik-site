import { camera, section, modelMovie, modelURL, segment } from "./sections.js";
export function apartmentRooms(plan, unit) {
  return Object.keys(section(plan).units[unit - 1] ?? {});
}
export function roomTake(plan, unit, room) {
  if (apartmentRooms(plan, unit).includes(room)) return modelMovie(plan, unit);
}
export function roomPlayer(scene, step, finished) {
  const layer = document.createElement("div");
  layer.className = "room-film";
  layer.hidden = true;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  let video = document.createElement("video");
  video.muted = video.playsInline = video.defaultMuted = true;
  video.preload = "auto";
  layer.append(canvas, video);
  scene.append(layer);
  let still,
    frame,
    task = 0,
    swipe,
    current,
    source,
    ready,
    preload;
  function cancel(continuous = false) {
    task++;
    cancelAnimationFrame(frame);
    video.onended = video.onerror = null;
    if (!continuous) video.pause();
  }
  function hide() {
    cancel();
    current = swipe = null;
    layer.hidden = true;
    video.removeAttribute("src");
    video.load();
    source = null;
    preload = null;
  }
  function load(url) {
    if (source === url) return;
    source = url;
    if (preload?.getAttribute("src") === url) {
      preload.hidden = video.hidden;
      video.replaceWith(preload);
      video = preload;
      preload = null;
    } else video.src = url;
  }
  function show(key, progress, next) {
    cancel();
    const id = task;
    current = null;
    layer.hidden = video.hidden = false;
    canvas.hidden = true;
    video.poster = "media/rooms/" + key + ".webp";
    load("media/rooms/" + key + ".mp4");
    video.currentTime = 0;
    if (next) {
      preload = document.createElement("video");
      preload.muted = preload.playsInline = preload.defaultMuted = true;
      preload.preload = "auto";
      preload.src = next;
    }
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
  // Use the identical source framing for native video and arbitrary jumps.
  // The canvas also holds a decoded frame while a new clip buffers.
  function draw(view) {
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
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(layer.clientWidth * ratio);
    canvas.height = Math.round(layer.clientHeight * ratio);
    ctx.imageSmoothingQuality = "high";
    if (current && still?.naturalWidth) draw(current);
  }
  new ResizeObserver(() => {
    if (!layer.hidden) fit();
  }).observe(layer);
  function focus(plan, unit, key, origin, progress) {
    const list = apartmentRooms(plan, unit);
    const index = list.indexOf(key),
      start = index * segment,
      end = start + segment;
    const movie = modelMovie(plan, unit);
    const continuous =
      source === movie &&
      !video.hidden &&
      Math.abs(video.currentTime - start) < 0.09;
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
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function glide() {
      video.hidden = true;
      canvas.hidden = false;
      video.pause();
      let then;
      function animate(now) {
        if (id !== task) return;
        then ??= now;
        const t = reduced ? 1 : Math.min(1, (now - then) / 1050);
        const k = t * t * t * (10 + t * (-15 + 6 * t));
        draw(from.map((v, i) => v + (target[i] - v) * k));
        if (t < 1) frame = requestAnimationFrame(animate);
        else if (progress) finished(true);
      }
      frame = requestAnimationFrame(animate);
    }
    function run() {
      if (id !== task) return;
      if (!continuous) {
        fit();
        draw(from);
        video.hidden = true;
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
      const previous = camera(plan, unit, list[index - 1]);
      const adjacent = from.every((v, i) => Math.abs(v - previous[i]) < 0.1);
      if (!continuous && !progress && (!adjacent || reduced)) return glide();
      video.removeAttribute("poster");
      load(movie);
      if (!continuous) video.currentTime = start;
      let failed = false;
      const fallback = () => {
        if (task !== id || failed) return;
        failed = true;
        cancelAnimationFrame(frame);
        video.onerror = video.onended = null;
        glide();
      };
      video.onerror = fallback;
      let lastTime = -1,
        lastChange = performance.now();
      function track(now) {
        if (task !== id) return;
        if (!video.seeking && video.readyState >= 2) {
          video.hidden = false;
          canvas.hidden = true;
          const time = video.currentTime;
          const t = Math.min(1, Math.max(0, ((time - start) * 60) / 88));
          const k = t * t * t * (10 + t * (-15 + 6 * t));
          current = from.map((v, i) => v + (target[i] - v) * k);
          if (progress)
            progress.style.transform = `scaleX(${Math.min(1, (time - start) / segment)})`;
          if (time !== lastTime) {
            lastTime = time;
            lastChange = now;
          }
          if (time >= end - 0.012 || video.ended) {
            current = target;
            if (!progress?.isConnected || index === list.length - 1)
              video.pause();
            finished(true);
            return;
          }
        }
        if (now - lastChange > 2500) return fallback();
        frame = requestAnimationFrame(track);
      }
      frame = requestAnimationFrame(track);
      if (video.paused) video.play().catch(fallback);
    }
    ready.then(run, () => {
      if (id === task) finished(false);
    });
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
  return { hide, show, focus };
}
