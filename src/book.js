// A sheet folds about an oblique line. Its reverse is the reflection of the
// lifted portion, so both faces meet at the crease even while dragging.
export function book(host, spreads, gallery) {
  host.innerHTML = `<div class="book">
    <div class="book-tools"><div class="book-tabs"><button data-spread="0">Umschlag</button><button data-spread="1"><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor"><path d="M1 3h2m2 0h10M1 8h2m2 0h10M1 13h2m2 0h10"/></svg>Inhalt</button></div><button data-go="print"><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 1v11m-4-4 4 4 4-4M3 12v5h14v-5"/></svg>PDF</button></div>
    <div class="book-stage"><div class="book-spread"></div></div>
    <div class="book-bar">
      <button class="book-prev" aria-label="Vorherige Seite"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M15 6l-6 6 6 6"/></svg></button>
      <div class="book-progress"><i></i><input type="range" min="1" aria-label="Seite auswählen"></div>
      <span class="book-count" aria-live="polite"></span>
      <button class="book-next" aria-label="Nächste Seite"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 6l6 6-6 6"/></svg></button>
    </div>
  </div>`;
  const root = host.firstChild,
    stage = root.querySelector(".book-stage"),
    spreadEl = root.querySelector(".book-spread"),
    count = root.querySelector(".book-count"),
    bar = root.querySelector(".book-progress i");
  const range = bar.nextElementSibling;
  range.oninput = () => {
    bar.style.transform = "scaleX(" + (range.value - 1) / (range.max - 1) + ")";
    count.textContent = range.value.padStart(2, "0") + " / " + range.max;
  };
  range.onchange = () => {
    const n = Number(range.value) - 1;
    turn(Math.sign(n - at), n);
  };
  const narrow = () => matchMedia("(max-width: 760px)").matches;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pages = () =>
    narrow()
      ? spreads
          .flat()
          .filter((p) => p !== null)
          .map((p) => [p])
      : spreads;
  let at = 0,
    turning = false;
  // Keep the actual page elements through the fold. In particular, never
  // rebuild a WebGL canvas or restart a video when a drag is cancelled.
  function makePages(list, index) {
    return list[index].map((html, i) => {
      const node = document.createElement("div");
      node.className =
        "book-page " +
        (list[index].length === 1 ? "single" : i ? "right" : "left") +
        (html === null ? " blank" : "");
      node.innerHTML = html ?? "";
      return node;
    });
  }
  let sheets = [],
    queued = null,
    destination = 0,
    preload;
  function draw(rebuild = true) {
    const list = pages();
    at = Math.min(at, list.length - 1);
    if (rebuild) {
      sheets = makePages(list, at);
      spreadEl.replaceChildren(...sheets);
      gallery.attach(spreadEl);
    }
    spreadEl.classList.toggle("closed", list[at][0] === null);
    clearTimeout(preload);
    preload = setTimeout(() => {
      const upcoming = list[at + 1]?.[0];
      gallery.prepare(upcoming?.match(/data-gallery="([^"]+)"/)?.[1]);
    }, 100);
    range.max = list.length;
    range.value = at + 1;
    count.textContent = `${String(at + 1).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}`;
    bar.style.transform = `scaleX(${at / (list.length - 1)})`;
    root.querySelector(".book-prev").disabled = at === 0;
    root.querySelector(".book-next").disabled = at === list.length - 1;

    root
      .querySelector(".book-next")
      .setAttribute("aria-label", at ? "Nächste Seite" : "Katalog öffnen");
    for (const b of root.querySelectorAll(".book-tools [data-spread]"))
      b.setAttribute(
        "aria-pressed",
        String(+b.dataset.spread === (narrow() ? Math.ceil(at / 2) : at)),
      );
  }
  let frame,
    finish,
    drag,
    suppressClick = false;
  const clamp = (x) => Math.max(0, Math.min(1, x));
  function prepare(dir, next = at + dir) {
    const list = pages();
    if (turning || at === next || !list[next]) return;
    turning = true;
    const single = narrow(),
      from = at;
    destination = next;
    clearTimeout(preload);
    const w = spreadEl.getBoundingClientRect().width / (single ? 1 : 2),
      h = spreadEl.offsetHeight;
    const incoming = makePages(list, next);
    const [early, late] = dir > 0 ? [sheets, incoming] : [incoming, sheets];
    const cover = !single && early[0].classList.contains("blank");
    const cast = document.createElement("div");
    cast.className = "cast";
    const board = document.createElement("div");
    board.className = "cover-turn";
    const frontEl = early[single ? 0 : 1],
      back = single ? document.createElement("div") : late[0];
    const faces = [frontEl, back];
    const lights = faces.map((el, i) => {
      el.className = "leaf-face " + (i ? "back left" : "front right");
      const light = document.createElement("i");
      light.className = "leaf-light";
      el.append(light);
      return light;
    });
    spreadEl.classList.remove("closed");
    spreadEl.classList.add("turning");
    spreadEl.inert = true;
    spreadEl.append(...incoming, cast);
    if (single) spreadEl.append(back);
    if (cover) {
      board.append(...faces);
      spreadEl.append(board);
    }
    gallery.begin(incoming[0]);
    const [frontLight, backLight] = lights;
    function paint(progress) {
      const t = dir > 0 ? progress : 1 - progress;
      const lift = Math.sin(Math.PI * t);
      if (cover) {
        spreadEl.style.transform = `translateX(${-25 * (1 - t)}%)`;
        board.style.transform = `rotateY(${-180 * t}deg)`;
        frontLight.style.opacity = backLight.style.opacity = lift;
        cast.style.opacity = lift * 0.32;
        return;
      }
      const slope = 0.066 * lift,
        angle = Math.atan(slope);
      // Local coordinates start at the spine. The fold is x + slope*y = d.
      const d = w * (1 - t) + slope * h * 0.5,
        baseX = single ? 0 : w;
      const clip = (a, b) => `polygon(0 0,${a}px 0,${b}px 100%,0 100%)`;
      frontEl.style.clipPath = clip(d, d - slope * h);
      back.style.clipPath = clip(w - d, w - d + slope * h);
      const offset = (2 * d) / (1 + slope * slope);
      back.style.transform = `translate3d(${offset}px,${offset * slope}px,0) rotate(${2 * angle}rad)`;
      // The crease is a fixed gradient on a moving layer. Moving it avoids
      // rasterising the page and a changing blur for every frame.
      backLight.style.transform = `translate3d(${w - d}px,0,0) rotate(${-angle}rad)`;
      backLight.style.opacity = lift;
      cast.style.transform = `translateX(${baseX + d}px) rotate(${angle}rad)`;
      cast.style.opacity = lift;
    }
    finish = (commit) => {
      cancelAnimationFrame(frame);
      spreadEl.inert = false;
      spreadEl.classList.remove("turning");
      spreadEl.style.transform = "";
      const keep = commit ? incoming : sheets;
      for (const el of commit ? sheets : incoming) el.remove();
      if (single) back.remove();
      lights.forEach((light) => light.remove());
      keep.forEach((el, i) => {
        if (!el.classList.contains("leaf-face")) return;
        el.removeAttribute("style");
        el.className =
          "book-page " + (single ? "single" : i ? "right" : "left");
        if (cover) spreadEl.append(el);
      });
      board.remove();
      cast.remove();
      gallery.finish(commit);
      sheets = keep;
      at = commit ? next : from;
      if (single !== narrow())
        at = single ? Math.ceil(at / 2) : Math.max(0, at * 2 - 1);
      turning = false;
      finish = null;
      drag = null;
      draw(single !== narrow());
      const requested = queued;
      queued = null;
      if (requested !== null && single === narrow())
        turn(Math.sign(requested - at), requested);
    };
    paint(0);
    return {
      paint,
      settle(start = 0, to = 1) {
        const duration =
          (cover ? 690 : single ? 405 : 515) * Math.sqrt(Math.abs(to - start));
        let began;
        const tick = (now) => {
          began ??= now;
          const u = duration ? clamp((now - began) / duration) : 1;
          if (u === 1) return finish(to === 1);
          const eased = start === 0 ? u * u * (3 - 2 * u) : 1 - (1 - u) ** 3;
          paint(start + (to - start) * eased);
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
    };
  }
  function turn(dir, next = (turning ? (queued ?? destination) : at) + dir) {
    if (!pages()[next]) return;
    if (turning) {
      if (!drag) queued = next;
      return;
    }
    if (at === next) return;
    if (reduced()) {
      at = next;
      draw();
      return;
    }
    prepare(dir, next)?.settle();
  }
  root.querySelector(".book-prev").onclick = () => turn(-1);
  root.querySelector(".book-next").onclick = () => turn(1);
  root.onclick = (e) => {
    const button = e.target.closest("[data-spread]");
    if (button) {
      const i = +button.dataset.spread;
      const target = narrow() && i ? 2 * i - (i === 1 ? 0 : 1) : i;
      return turn(Math.sign(target - at), target);
    }
    if (
      e.target.closest("button,a,[data-go],.atlas") ||
      !e.target.closest(".book-page")
    )
      return;
    const box = spreadEl.getBoundingClientRect();
    turn(!at || e.clientX > box.left + box.width / 2 ? 1 : -1);
  };
  stage.addEventListener("dragstart", (e) => e.preventDefault());
  stage.addEventListener(
    "click",
    (e) => {
      if (suppressClick && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
      suppressClick = false;
    },
    true,
  );
  stage.onpointerdown = (e) => {
    suppressClick = false;
    if (
      turning ||
      !e.isPrimary ||
      e.button ||
      e.target.closest(".atlas") ||
      !e.target.closest(".book-page")
    )
      return;
    drag = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      width: spreadEl.clientWidth,
      progress: 0,
    };
  };
  stage.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = drag.x - e.clientX;
    if (!drag.dir) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - drag.y))
        return;
      const dir = Math.sign(dx);
      if (!pages()[at + dir]) return;
      drag.dir = dir;
      suppressClick = true;
      stage.setPointerCapture(e.pointerId);
      if (!reduced()) drag.leaf = prepare(dir);
    }
    drag.progress = clamp((dx * drag.dir) / (drag.width * 0.82));
    drag.leaf?.paint(drag.progress);
  };
  stage.onpointerup = stage.onpointercancel = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const { dir, leaf, progress } = drag;
    drag = null;
    const commit = e.type === "pointerup" && progress > 0.17;
    if (leaf) leaf.settle(progress, commit ? 1 : 0);
    else if (dir && commit) turn(dir);
  };
  const keys = (e) => {
    if (
      e.target === range ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      document.querySelector("dialog[open]")
    )
      return;
    if (e.key === "ArrowRight") turn(1);
    else if (e.key === "ArrowLeft") turn(-1);
  };
  const mq = matchMedia("(max-width: 760px)");
  const resize = () => {
    if (turning) return;
    at = mq.matches ? Math.max(0, at * 2 - 1) : Math.ceil(at / 2);
    draw();
  };
  mq.addEventListener("change", resize);
  addEventListener("keydown", keys);
  host.dispose = () => {
    clearTimeout(preload);
    gallery.dispose();
    cancelAnimationFrame(frame);
    mq.removeEventListener("change", resize);
    removeEventListener("keydown", keys);
  };
  draw();
}
