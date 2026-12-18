// The catalogue as a book: two pages per spread, turned like paper. The leaf
// that turns carries the page it leaves on its front and the page it reveals
// on its back. On narrow screens one page shows at a time and slides.
export function book(host, spreads, onChange) {
  host.innerHTML = `<div class="book">
    <div class="book-stage"><div class="book-spread"></div></div>
    <div class="book-bar">
      <button class="book-prev" aria-label="Vorherige Seite">‹</button>
      <span class="book-count" aria-live="polite"></span>
      <button class="book-next" aria-label="Nächste Seite">›</button>
    </div>
  </div>`;
  const root = host.firstChild,
    stage = root.querySelector(".book-stage"),
    spreadEl = root.querySelector(".book-spread"),
    count = root.querySelector(".book-count");
  const narrow = () => matchMedia("(max-width: 760px)").matches;
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // On narrow screens every page is a step of its own.
  const pages = () => (narrow() ? spreads.flat().map((p) => [p]) : spreads);
  let at = 0,
    turning = false;
  const page = (html, side) => `<div class="book-page ${side}">${html}</div>`;
  function draw() {
    const list = pages();
    at = Math.min(at, list.length - 1);
    const [l, r] = list[at];
    spreadEl.innerHTML =
      page(l, r === undefined ? "single" : "left") +
      (r === undefined ? "" : page(r, "right"));
    count.textContent = `${at + 1} / ${list.length}`;
    root.querySelector(".book-prev").disabled = at === 0;
    root.querySelector(".book-next").disabled = at === list.length - 1;
    for (const v of spreadEl.querySelectorAll("video"))
      v.play().catch(() => {});
    onChange?.(at);
  }
  function turn(dir) {
    const list = pages();
    const next = at + dir;
    if (turning || next < 0 || next >= list.length) return;
    if (reduced() || narrow()) {
      at = next;
      draw();
      if (narrow() && !reduced())
        spreadEl.animate(
          [
            { transform: `translateX(${dir * 40}px)`, opacity: 0.4 },
            { transform: "none", opacity: 1 },
          ],
          { duration: 320, easing: "cubic-bezier(.2,.7,.2,1)" },
        );
      return;
    }
    turning = true;
    const [l0, r0] = list[at],
      [l1, r1] = list[next];
    // Under the leaf: the pages that stay visible during the turn.
    spreadEl.innerHTML =
      dir > 0
        ? page(l0, "left") + page(r1, "right")
        : page(l1, "left") + page(r0, "right");
    const leaf = document.createElement("div");
    leaf.className = `book-leaf ${dir > 0 ? "from-right" : "from-left"}`;
    leaf.innerHTML =
      dir > 0
        ? `<div class="leaf-face front">${r0}</div><div class="leaf-face back">${l1}</div>`
        : `<div class="leaf-face front">${l0}</div><div class="leaf-face back">${r1}</div>`;
    spreadEl.append(leaf);
    const shade = document.createElement("div");
    shade.className = "book-shade " + (dir > 0 ? "on-left" : "on-right");
    spreadEl.append(shade);
    const timing = { duration: 900, easing: "cubic-bezier(.45,.05,.25,1)" };
    shade.animate(
      [{ opacity: 0 }, { opacity: 0.18, offset: 0.5 }, { opacity: 0 }],
      timing,
    );
    leaf
      .animate(
        dir > 0
          ? [{ transform: "rotateY(0deg)" }, { transform: "rotateY(-180deg)" }]
          : [{ transform: "rotateY(0deg)" }, { transform: "rotateY(180deg)" }],
        timing,
      )
      .finished.then(() => {
        at = next;
        turning = false;
        draw();
      });
  }
  root.querySelector(".book-prev").onclick = () => turn(-1);
  root.querySelector(".book-next").onclick = () => turn(1);
  // Clicking the outer half of a page turns it, as with paper.
  stage.addEventListener("click", (e) => {
    if (e.target.closest("button, a, [data-go], video")) return;
    const r = stage.getBoundingClientRect();
    turn(e.clientX > r.left + r.width / 2 ? 1 : -1);
  });
  let swipe = null;
  stage.addEventListener("pointerdown", (e) => (swipe = e.clientX));
  stage.addEventListener("pointerup", (e) => {
    if (swipe === null) return;
    const dx = e.clientX - swipe;
    swipe = null;
    if (Math.abs(dx) > 50) turn(dx < 0 ? 1 : -1);
  });
  const keys = (e) => {
    if (!root.isConnected) return removeEventListener("keydown", keys);
    if (e.key === "ArrowRight") turn(1);
    else if (e.key === "ArrowLeft") turn(-1);
  };
  addEventListener("keydown", keys);
  addEventListener("resize", () => root.isConnected && draw());
  draw();
  return {
    go(i) {
      at = i;
      draw();
    },
  };
}
