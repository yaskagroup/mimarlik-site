// Keep the live floor plate behind the incoming camera until the first
// decoded frame. No screenshot, video seek, cross-fade or forced timeout cut.
let closeEntrance;
export function enterFromPlan(stage, target) {
  closeEntrance?.();
  if (!target || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const plate = target.closest(".cutaway");
  const bounds = target.getBoundingClientRect();
  const x = bounds.left + bounds.width / 2;
  const y = bounds.top + bounds.height / 2;
  const scene = stage.querySelector("#scene");
  const floor = document.createElement("div");
  floor.className = "passage plan";
  floor.inert = true;
  floor.setAttribute("aria-hidden", "true");
  plate.querySelectorAll(".lit").forEach((g) => g.classList.remove("lit"));
  target.classList.add("identified");
  floor.append(plate);
  stage.prepend(floor);
  stage.classList.add("entering");
  scene.style.clipPath = "inset(50%)";
  const driftX = (innerWidth / 2 - x) * 0.52;
  const driftY = (innerHeight / 2 - y) * 0.52;
  const origin = x + "px " + y + "px";
  floor.style.transformOrigin = origin;
  const flight = floor.animate(
    [
      { transform: "translate(0,0) scale(1)" },
      { transform: "translate(" + driftX + "px," + driftY + "px) scale(1.48)" },
    ],
    { duration: 900, easing: "cubic-bezier(.45,0,.16,1)", fill: "forwards" },
  );
  let raf, reveal, advance;
  function clear() {
    cancelAnimationFrame(raf);
    for (const motion of [flight, reveal, advance]) motion?.cancel();
    floor.remove();
    stage.classList.remove("entering");
    scene.style.clipPath = "";
    closeEntrance = null;
  }
  closeEntrance = clear;
  const start = performance.now();
  function ready() {
    const elapsed = performance.now() - start;
    const v = [...scene.querySelectorAll("video")].find(
      (v) => v.offsetWidth && v.style.visibility !== "hidden",
    );
    if (
      elapsed < 225 ||
      (elapsed < 2600 && (!v || v.seeking || v.readyState < 2))
    ) {
      raf = requestAnimationFrame(ready);
      return;
    }
    const box = target.getBoundingClientRect();
    const cx = box.left + box.width / 2,
      cy = box.top + box.height / 2;
    const portal = (w, h) =>
      "inset(" +
      (cy - h) +
      "px " +
      (innerWidth - cx - w) +
      "px " +
      (innerHeight - cy - h) +
      "px " +
      (cx - w) +
      "px)";
    const timing = {
      duration: 760,
      easing: "cubic-bezier(.28,.05,.16,1)",
      fill: "both",
    };
    reveal = scene.animate(
      [
        { clipPath: portal(0, 0) },
        { clipPath: portal(box.width * 0.39, box.height * 0.46), offset: 0.12 },
        { clipPath: "inset(0px 0px 0px 0px)" },
      ],
      timing,
    );
    const camera = v?.closest(".reel") || v;
    if (camera)
      advance = camera.animate(
        [
          {
            scale: ".93",
            translate:
              (cx - innerWidth / 2) * 0.24 +
              "px " +
              (cy - innerHeight / 2) * 0.24 +
              "px",
          },
          { scale: "1", translate: "0px 0px" },
        ],
        timing,
      );
    reveal.onfinish = clear;
  }
  raf = requestAnimationFrame(ready);
}
