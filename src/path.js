// Walk the floor footprint, leaving clearance at wall ends and door jambs.
export function route(flat, from, to) {
  const { plan } = flat;
  const step = 0.2,
    stride = 150;
  const key = ([x, z]) => Math.round(z / step) * stride + Math.round(x / step);
  const xy = (i) => [(i % stride) * step, Math.floor(i / stride) * step];
  const start = key(from),
    end = key(to);
  if (!flat.grid) {
    const barriers = [];
    for (const [axis, fixed, start, end, ...holes] of plan.walls) {
      let a = start;
      for (const hole of holes) {
        const [mid, width] = Array.isArray(hole) ? hole : [hole, 0.95];
        if (Array.isArray(hole) && width < 2.8) continue;
        barriers.push([axis === "x", fixed, a, mid - width / 2]);
        a = mid + width / 2;
      }
      barriers.push([axis === "x", fixed, a, end]);
    }
    const rects = [...plan.slabs, ...(plan.balconies || [])];
    if (plan.bevel) barriers.push(["diag", 6.6, 0, 6.6]);

    if (plan.units[0].deck)
      rects.push(
        [0, 12.8, 19, 15],
        [7.4, 7.55, 19, 15],
        [13.8, 0, 19, 7.55],
        [10, 0, 13.8, 3.45],
      );
    const diagonals = (plan.angles || []).map(([x, z, u, v, ...holes]) => {
      const d = Math.hypot(u - x, v - z);
      return (a, b) => {
        const t = ((a - x) * (u - x) + (b - z) * (v - z)) / d;
        return (
          t > -0.22 &&
          t < d + 0.22 &&
          Math.abs((a - x) * (v - z) - (b - z) * (u - x)) < 0.23 * d &&
          !holes.some((h) =>
            Array.isArray(h)
              ? h[1] >= 2.8 && Math.abs(t - h[0]) < h[1] / 2 - 0.22
              : Math.abs(t - h) < 0.25,
          )
        );
      };
    });
    flat.grid = Uint8Array.from({ length: stride * stride }, (_, i) => {
      const [x, z] = xy(i);
      if (plan.outline) {
        let inside = false;
        for (
          let i = 0, j = plan.outline.length - 1;
          i < plan.outline.length;
          j = i++
        ) {
          const [a, b] = plan.outline[i],
            [u, v] = plan.outline[j];
          if (b > z !== v > z && x < ((u - a) * (z - b)) / (v - b) + a)
            inside = !inside;
        }
        if (!inside || diagonals.some((block) => block(x, z))) return 0;
      } else if (
        !rects.some(([l, t, r, b]) => x >= l && x <= r && z >= t && z <= b)
      )
        return 0;
      return +!barriers.some(([along, k, l, r]) =>
        along === "diag"
          ? x + z < k + 0.36
          : Math.abs((along ? z : x) - k) < 0.25 &&
            (along ? x : z) > l - 0.23 &&
            (along ? x : z) < r + 0.23,
      );
    });
  }
  const queue = [start],
    prev = new Int32Array(flat.grid.length).fill(-1);
  prev[start] = start;
  for (let i = 0; i < queue.length && prev[end] < 0; i++) {
    const cur = queue[i];
    for (const d of [1, -1, stride, -stride]) {
      const n = cur + d;
      if (prev[n] >= 0 || (!flat.grid[n] && n !== end)) continue;
      prev[n] = cur;
      queue.push(n);
    }
  }
  if (prev[end] < 0) return null;
  const path = [];
  for (let i = end; i !== start; i = prev[i]) path.unshift(xy(i));
  path.unshift(from);
  const stops = [];
  for (let i = 0; i < path.length - 1;) {
    let j = path.length - 1;
    const [x, z] = path[i];
    for (; j > i + 1; j--) {
      const [a, b] = path[j],
        n = Math.ceil(Math.hypot(x - a, z - b) * 12);
      let clear = true;
      for (let k = 1; k < n; k++)
        if (!flat.grid[key([x + ((a - x) * k) / n, z + ((b - z) * k) / n])]) {
          clear = false;
          break;
        }
      if (clear) break;
    }
    i = j;
    if (i < path.length - 1) stops.push(path[i]);
  }
  return stops;
}
