// A storey as a rendered dollhouse that turns under the pointer. The frames
// come from Blender (scripts/turntable.py); flats.json holds every flat's
// outline projected into each frame, so flats stay clickable while it turns.
// Models whose storey has been rendered; their outlines come with the frames.
const sets = {};
// Frame set versions: bump a house when its storey is rendered again.
const versions = { 0: 3, 1: 3, 2: 3 };
for (const model of [0, 1, 2])
  sets[model] = { path: `media/turn/${model}/`, v: versions[model] };
// The view keeps its angle while flats are picked and the plan redraws.
const angle = {};
export const hasTurntable = (model) => model in sets;

const flatsOf = {};
export function turntable(host, model, unit, label) {
  const set = sets[model];
  if (!set.flats)
    return (
      (flatsOf[model] ??= fetch(set.path + "flats.json?v=" + set.v)
        .then((r) => r.json())
        .then((f) => (set.flats = f))),
      flatsOf[model].then(() => turntable(host, model, unit, label))
    );
  const count = set.flats.length;
  const src = (k) => `${set.path}${String(k).padStart(2, "0")}.webp?v=${set.v}`;
  host.innerHTML = `<div class="solid-view" tabindex="0" role="img" aria-label="3D-Ansicht des Geschosses, zum Drehen ziehen"><img alt="" draggable="false" src="${src(0)}"><svg viewBox="0 0 100 100" preserveAspectRatio="none"></svg><span class="solid-hint">Ziehen zum Drehen</span></div>`;
  const box = host.firstChild,
    img = box.querySelector("img"),
    svg = box.querySelector("svg");
  const frames = [];
  for (let k = 0; k < count; k++) {
    const im = new Image();
    im.decoding = "async";
    im.src = src(k);
    frames.push(im);
  }
  let k = 0;
  function show(next) {
    k = ((Math.round(next) % count) + count) % count;
    angle[model] = k;
    img.src = frames[k].src;
    svg.innerHTML = set.flats[k]
      .map(
        (pts, j) =>
          `<g class="${j + 1 === unit ? "local" : "neighbor"}" role="button" tabindex="0" data-go="pick-Wohnung-${j}" data-unit="${j + 1}" aria-label="${label(j)}"><polygon points="${pts.map((p) => p.join(",")).join(" ")}"/></g>`,
      )
      .join("");
    box.dispatchEvent(new CustomEvent("turned"));
  }
  let drag = null;
  box.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    drag = { x: e.clientX, k, moved: false };
  });
  addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 4) drag.moved = true;
    // One full turn across about one and a half widths of the view.
    const step = (box.clientWidth * 1.5) / count;
    if (drag.moved) {
      box.classList.add("turning");
      show(drag.k - dx / step);
    }
  });
  addEventListener("pointerup", () => {
    if (drag?.moved) {
      // A drag never doubles as a click on the flat under the pointer.
      const stop = (e) => {
        e.stopPropagation();
        e.preventDefault();
      };
      box.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => box.removeEventListener("click", stop, true), 0);
    }
    drag = null;
    box.classList.remove("turning");
  });
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") show(k + 1);
    else if (e.key === "ArrowRight") show(k - 1);
    else return;
    e.preventDefault();
  });
  show(angle[model] ?? 0);
  return box;
}
