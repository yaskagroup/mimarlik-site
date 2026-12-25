// Hit regions on the 500 × 500 projection of iç.max. They only select the
// camera framing. Wall, frame and furniture geometry lives in the render.
const rect = (x, y, r, b) => `${x},${y} ${r},${y} ${r},${b} ${x},${b}`;
const units = [
  [
    {
      living: rect(164, 114, 239, 177),
      dining: "115,157 147,116 164,127 164,177 115,177",
      kitchen: rect(222, 99, 279, 137),
      bed: "189,66 209,36 279,36 279,96 222,96",
      bath: rect(244, 142, 280, 177),
    },
    {
      living: rect(322, 144, 402, 227),
      dining: rect(251, 183, 320, 228),
      kitchen: rect(287, 144, 327, 181),
      bath: rect(369, 106, 402, 139),
      bed: rect(284, 36, 343, 102),
      bed2: rect(348, 36, 401, 102),
    },
    {
      hall: rect(185, 235, 203, 390),
      kitchen: rect(208, 319, 251, 358),
      dining: rect(117, 395, 174, 430),
      living: rect(175, 394, 251, 466),
      bath: rect(115, 365, 155, 389),
      bed: rect(116, 297, 180, 358),
      bed2: rect(116, 234, 180, 290),
    },
  ],
  [
    {
      living: rect(86, 156, 143, 226),
      dining: rect(143, 166, 185, 226),
      kitchen: rect(186, 188, 219, 226),
      bath: rect(189, 119, 221, 150),
      bed: rect(85, 54, 157, 114),
      bed2: rect(163, 54, 220, 114),
    },
    {
      living: rect(293, 54, 360, 116),
      dining: rect(310, 116, 360, 152),
      kitchen: rect(260, 118, 290, 165),
      bed: rect(229, 54, 285, 112),
    },
    {
      living: rect(205, 390, 274, 452),
      dining: rect(161, 391, 205, 452),
      kitchen: rect(160, 374, 221, 391),
      bed: rect(160, 319, 223, 370),
    },
    {
      kitchen: rect(284, 340, 336, 355),
      dining: rect(284, 355, 327, 391),
      living: rect(285, 391, 352, 439),
      bath: rect(372, 346, 405, 380),
      bed: rect(358, 390, 406, 446),
    },
  ],
  [
    {
      living: rect(130, 333, 199, 397),
      dining: rect(59, 334, 130, 397),
      kitchen: rect(79, 308, 150, 330),
      bath: rect(57, 257, 149, 303),
      bed: "57,179 164,174 181,246 57,250",
    },
    {
      living: "343,274 418,256 435,319 358,337",
      dining: "362,337 435,320 448,377 374,379",
      kitchen: rect(320, 327, 334, 392),
      bath: rect(244, 304, 294, 342),
      bed: rect(212, 347, 315, 397),
      bed2: "325,183 395,169 414,245 343,261",
      bed3: "282,121 379,100 393,157 292,181",
    },
  ],
  // Straßenhaus Dachgeschoss, on the projection of media/kat-29.jpg.
  [
    {
      terrace: "15,160 35,150 135,262 180,232 325,390 275,490",
      living: "40,148 98,108 140,168 98,222",
      kitchen: "112,102 128,92 160,160 145,172",
      bath: "128,92 150,78 185,120 165,135",
      bed: "148,65 192,30 240,88 200,128",
    },
  ],
];
export const modelIndex = (id) => ({ 28: 0, 27: 1, 30: 2, 29: 3 })[id % 100];
export function section(id) {
  return { units: units[modelIndex(id)] ?? [{}] };
}
export const modelURL = (id) =>
  `media/source/house-${modelIndex(id)}.webp?v=${modelIndex(id) === 2 ? 54 : 51}`;
export const modelMovie = (id, unit) =>
  `media/source/tour-${modelIndex(id)}-${unit}.mp4`;
export const segment = 2;
export function roomSeconds(key, plan, unit) {
  if (modelIndex(plan) === 0 && unit === 3 && key === "dining") return 5;
  return ["bath", "bed2", "bed3"].includes(key) ? 3 : 4;
}

// Every indoor film plays once. Overhead chapters share one file.
export function shotRange(keys, index, overhead = false, plan, unit) {
  const seconds = overhead ? segment : roomSeconds(keys[index], plan, unit);
  const start = overhead ? index * segment : 0;
  return { start, seconds, end: start + seconds };
}
const withView = new Set([
  "01-living",
  "01-bed",
  "02-living",
  "02-bed",
  "02-bed2",
  "03-hall",
  "03-dining",
  "03-living",
  "03-bed",
  "03-bed2",
  "11-dining",
  "12-dining",
  "13-living",
  "14-bed",
  "21-bath",
  "22-bed",
  "22-bed2",
  "22-bed3",
]);
function shotName(id, unit, key, floor) {
  const name = `${modelIndex(id)}${unit}-${key}`;
  return withView.has(name) ? `${name}-${floor}` : name;
}
export function interiorMovie(id, unit, key, floor = 0) {
  return `media/source/rooms/${shotName(id, unit, key, floor)}.mp4`;
}
export function camera(id, unit, key) {
  const shape = section(id).units[unit - 1]?.[key];
  if (!shape) return [250, 250, 500];
  const pts = shape.split(" ").map((p) => p.split(",").map(Number));
  const [xs, ys] = [0, 1].map((i) => pts.map((p) => p[i]));
  const middle = (ns) => (Math.min(...ns) + Math.max(...ns)) / 2;
  return [
    middle(xs),
    middle(ys),
    Math.max(130, (Math.max(...ys) - Math.min(...ys)) * 1.33),
  ];
}
export function plate(id, key, content = "", box = "0 0 500 500") {
  return `<svg class="plate" preserveAspectRatio="${key === "thumbnail" ? "xMidYMid slice" : "xMidYMid meet"}" viewBox="${box}" ${content ? 'aria-label="Typengrundriss aus iç.max"' : 'aria-hidden="true"'}><image width="500" height="500" href="${modelURL(id)}"/>${content}</svg>`;
}
export function thumbnail(id, unit, key, floor = 0) {
  const name = shotName(id, unit, key, floor);
  const v = name === "12-living" ? 40 : ({ 2: 54, 3: 51 }[name[0]] ?? 35);
  return `<img alt="" src="media/source/previews/${name}.webp?v=${v}">`;
}

// Follow the exterior and party walls on the same 500-unit projection as the rooms.
// Include private balconies, leaving shared landings outside the lit boundary.
const outlines = [
  [
    "M111 179V158L151 107L136 96L169 54L185 65L209 33H281V180Z",
    "M281 33H322V11H386V33H405V230H395V268H328V230H245V179H281Z",
    "M112 230H255V470H94V432H112Z",
  ],
  [
    "M81 48H225V116H249V230H156V264H92V230H81Z",
    "M225 48H302V6H365L367 155H312V203H249V116H225Z",
    "M153 316H258V279H336V339H279V457H153V451H126V384H153Z",
    "M279 339H336V279H366V306H408V450H353V483H282V450H279Z",
  ],
  [
    "M46 166L174 164L183 206L196 271L205 320V408H190V441H110V407H46Z",
    "M235 125L387 89L461 419H359V410L205 408V320L194 270L247 258L246 192Z",
  ],
  ["M13 165L192 21L267 83L248 121L227 125L202 167L179 229L327 392L275 479Z"],
];
function corners(d) {
  const points = [];
  let x = 0,
    y = 0;
  for (const [, cmd, args] of d.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const n = args
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (cmd === "H") x = n[0];
    else if (cmd === "V") y = n[0];
    else if (cmd !== "Z") [x, y] = n;
    if (cmd !== "Z") points.push([x, y]);
  }
  return points;
}
function inside([x, y], pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      hit = !hit;
  }
  return hit;
}
// A label position well inside the flat, also for L-shaped outlines.
function labelPoint(d) {
  const pts = corners(d);
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  let best = [(x0 + x1) / 2, (y0 + y1) / 2],
    score = -1;
  for (let gx = x0; gx <= x1; gx += 4)
    for (let gy = y0; gy <= y1; gy += 4) {
      if (!inside([gx, gy], pts)) continue;
      let near = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i],
          [bx, by] = pts[(i + 1) % pts.length];
        const t = Math.max(
          0,
          Math.min(
            1,
            ((gx - ax) * (bx - ax) + (gy - ay) * (by - ay)) /
              ((bx - ax) ** 2 + (by - ay) ** 2 || 1),
          ),
        );
        near = Math.min(
          near,
          Math.hypot(gx - ax - t * (bx - ax), gy - ay - t * (by - ay)),
        );
      }
      if (near > score) [score, best] = [near, [gx, gy]];
    }
  return best;
}
export const unitCount = (id) => outlines[modelIndex(id)]?.length ?? 0;
// Each flat as one polygon, for picking flats on the bird's-eye plan.
export const unitPolygons = (id) =>
  (outlines[modelIndex(id)] ?? []).map((d) =>
    corners(d)
      .map((p) => p.join(","))
      .join(" "),
  );
// Every flat of the storey is outlined and labelled. The chosen flat glows.
export function floorOutline(id, unit) {
  const flats = outlines[modelIndex(id)] ?? [];
  const d = flats[unit - 1];
  if (!d) return "";
  const others = flats
    .map((path, j) =>
      j + 1 === unit
        ? ""
        : `<path class="unit-other" pathLength="1" style="--i:${j}" d="${path}"/>`,
    )
    .join("");
  const labels = flats
    .map((path, j) => {
      const [x, y] = labelPoint(path);
      const name = "Whg. " + String(j + 1).padStart(2, "0");
      return `<g class="unit-label${j + 1 === unit ? " current" : ""}" style="--i:${j}" data-go="pick-Wohnung-${j}" role="button" tabindex="0" aria-label="${name} auswählen" transform="translate(${x} ${y})"><rect x="-24" y="-10" width="48" height="20" rx="10"/><text text-anchor="middle" dy="3.6">${name}</text></g>`;
    })
    .join("");
  return {
    under: `<path class="plan-veil" fill-rule="evenodd" d="M0 0H500V500H0Z ${d}"/>${others}
    <path class="unit-glow" d="${d}"/><path class="unit-edge" pathLength="1" d="${d}"/>`,
    over: `<g class="unit-labels">${labels}</g>`,
  };
}
