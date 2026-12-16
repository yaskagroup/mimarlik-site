import camera from "../data/room-camera.json" with { type: "json" };
// Calibrated in the film's coordinates, in metres. The indoor selection
// plane sits between the furniture and the cut walls. The terrace stays low.
const areas = [
  [
    "deck",
    "Terrasse",
    9.18,
    [
      [26.33, -23.4],
      [43.27, -23.3],
      [42.23, -19.61],
      [32.53, -19.66],
      [32.62, -22.41],
      [26.41, -22.5],
    ],
  ],
  [
    "garden",
    "Dachgarten",
    9.2,
    [
      [32.53, -19.66],
      [42.23, -19.61],
      [39.48, -9.68],
      [33.2, -11.34],
      [33.55, -14.45],
      [35.66, -13.97],
      [36.37, -16.85],
      [32.08, -17.65],
    ],
  ],
  [
    "stairs",
    "Treppenhaus",
    10.27,
    [
      [32.02, -17.7],
      [36.37, -16.89],
      [35.62, -14.06],
      [31.42, -15.03],
    ],
  ],
  [
    "hall",
    "Diele",
    10.27,
    [
      [30.04, -18.07],
      [29.86, -16.83],
      [29.94, -13.52],
      [30.93, -13.64],
      [32.45, -19.16],
      [30.24, -19.36],
    ],
  ],
  [
    "bed",
    "Schlafzimmer",
    10.27,
    [
      [26.47, -16.98],
      [29.86, -16.83],
      [29.94, -13.52],
      [26.49, -13.94],
    ],
  ],
  [
    "bath",
    "Bad",
    10.27,
    [
      [26.58, -18.22],
      [30.04, -18.07],
      [29.86, -16.83],
      [26.47, -16.98],
    ],
  ],
  [
    "kitchen",
    "Küche",
    10.27,
    [
      [26.57, -19.51],
      [30.24, -19.36],
      [30.04, -18.07],
      [26.58, -18.22],
    ],
  ],
  [
    "dining",
    "Essbereich",
    10.27,
    [
      [30.24, -22.47],
      [32.64, -22.29],
      [32.45, -19.16],
      [30.24, -19.36],
    ],
  ],
  [
    "living",
    "Wohnbereich",
    10.27,
    [
      [26.52, -22.64],
      [30.24, -22.47],
      [30.24, -19.36],
      [26.57, -19.51],
    ],
  ],
];
export function filmZones(time) {
  const frame = (time * 60 - camera.start) / camera.step;
  if (frame < 0 || frame >= camera.frames.length - 1) return [];
  const i = Math.floor(frame),
    a = camera.frames[i],
    b = camera.frames[i + 1];
  const m = a.map((x, k) => x + (b[k] - x) * (frame - i));
  return areas.map(([id, label, z, corners]) => {
    const pts = corners.map(([x, y]) => {
      x -= camera.base[0];
      y -= camera.base[1];
      const h = z - camera.base[2];
      const row = (k) => x * m[k] + y * m[k + 1] + h * m[k + 2] + m[k + 3];
      const w = row(8);
      return [row(0) / w, row(4) / w];
    });
    return { id, label, points: pts };
  });
}
