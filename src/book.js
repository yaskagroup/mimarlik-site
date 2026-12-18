// The catalogue as a book: a closed cover, then spreads of two pages turned
// like paper. The leaf that turns carries the page it leaves on its front and
// the page it reveals on its back; light runs over it as it bends. A spread
// whose left page is null is the closed book, shown centred on its cover.
// On narrow screens one page shows at a time and slides.
export function book(host, spreads, onChange) {
  host.innerHTML = `<div class="book">
    <div class="book-stage"><div class="book-spread"></div></div>
    <div class="book-bar">
      <button class="book-prev" aria-label="Vorherige Seite"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M15 6l-6 6 6 6"/></svg></button>
      <div class="book-progress"><i></i></div>
      <span class="book-count" aria-live="polite"></span>
      <button class="book-next" aria-label="Nächste Seite"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M9 6l6 6-6 6"/></svg></button>
    </div>
  </div>`;
  const root = host.firstChild,
    stage = root.querySelector(".book-stage"),
    spreadEl = root.querySelector(".book-spread"),
    count = root.querySelector(".book-count"),
    bar = root.querySelector(".book-progress i");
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
  const page = (html, side) =>
    html === null
      ? `<div class="book-page ${side} blank"></div>`
      : `<div class="book-page ${side}">${html}</div>`;
  const closed = (s) => s[0] === null;
  function place(list) {
    spreadEl.classList.toggle("closed", closed(list[at]));
  }
  function draw() {
    const list = pages();
    at = Math.min(at, list.length - 1);
    const [l, r] = list[at];
    spreadEl.innerHTML =
      page(l, r === undefined ? "single" : "left") +
      (r === undefined ? "" : page(r, "right"));
    place(list);
    count.textContent = `${String(at + 1).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}`;
    bar.style.transform = `scaleX(${(at + 1) / list.length})`;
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
            { transform: `translateX(${dir * 36}px)`, opacity: 0.5 },
            { transform: "none", opacity: 1 },
          ],
          { duration: 340, easing: "cubic-bezier(.2,.7,.2,1)" },
        );
      return;
    }
    turning = true;
    const [l0, r0] = list[at],
      [l1, r1] = list[next];
    spreadEl.innerHTML =
      dir > 0
        ? page(l0, "left") + page(r1, "right")
        : page(l1, "left") + page(r0, "right");
    const leaf = document.createElement("div");
    leaf.className = `book-leaf ${dir > 0 ? "from-right" : "from-left"}`;
    const face = (html, side, which) =>
      `<div class="leaf-face ${which} ${side}">${html ?? ""}<i class="leaf-light"></i></div>`;
    leaf.innerHTML =
      dir > 0
        ? face(r0, "right", "front") + face(l1, "left", "back")
        : face(l0, "left", "front") + face(r1, "right", "back");
    spreadEl.append(leaf);
    const shade = document.createElement("div");
    shade.className = "book-shade " + (dir > 0 ? "on-left" : "on-right");
    spreadEl.append(shade);
    const timing = { duration: 1100, easing: "cubic-bezier(.45,.05,.2,1)" };
    shade.animate(
      [{ opacity: 0 }, { opacity: 0.16, offset: 0.55 }, { opacity: 0 }],
      timing,
    );
    const [front, back] = leaf.querySelectorAll(".leaf-light");
    front.animate(
      [{ opacity: 0 }, { opacity: 0.55, offset: 0.5 }, { opacity: 0.55 }],
      timing,
    );
    back.animate(
      [{ opacity: 0.55 }, { opacity: 0.55, offset: 0.5 }, { opacity: 0 }],
      timing,
    );
    // Opening or closing the book moves it so the cover sits in the middle.
    if (closed(list[at]) !== closed(list[next]))
      spreadEl.animate(
        closed(list[next])
          ? [{ transform: "translateX(0)" }, { transform: "translateX(-25%)" }]
          : [{ transform: "translateX(-25%)" }, { transform: "translateX(0)" }],
        timing,
      );
    spreadEl.classList.remove("closed");
    leaf
      .animate(
        dir > 0
          ? [
              { transform: "rotateY(0deg)" },
              { transform: "rotateY(-95deg) skewY(-1deg)", offset: 0.5 },
              { transform: "rotateY(-180deg)" },
            ]
          : [
              { transform: "rotateY(0deg)" },
              { transform: "rotateY(95deg) skewY(1deg)", offset: 0.5 },
              { transform: "rotateY(180deg)" },
            ],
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
  // Clicking the outer half of the book turns a page, as with paper.
  stage.addEventListener("click", (e) => {
    if (e.target.closest("button, a, [data-go], video")) return;
    const r = spreadEl.getBoundingClientRect();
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
  addEventListener("resize", () => root.isConnected && !turning && draw());
  draw();
  return {
    go(i) {
      at = i;
      draw();
    },
  };
}
