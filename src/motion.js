// The 384-frame muted opening follows 34 frame intervals of the master.
// The playhead and the hit polygons can therefore use the same camera time.
export function openingTime(seconds) {
  return (17 / 60) * (1 - Math.cos((2 * Math.PI * seconds) / 6.4));
}

export const manualSpeed = 1.35;
export function travelTarget(position, target, amount) {
  const sign = Math.sign(amount);
  const queued = Math.max(0, (target - position) * sign);
  // Small trackpad events accumulate without repeatedly adding a minimum
  // step. A reversal immediately discards momentum in the other direction.
  const travel = Math.max(0.055, queued + Math.abs(amount));
  return position + sign * Math.min(1.08, travel);
}

export function playbackSpeed(
  distance,
  previous,
  elapsedMs,
  ceiling = manualSpeed,
) {
  // Limit acceleration by wall time, independent of display refresh rate.
  // Brake over the last few frames without crawling towards a stop.
  const t = Math.min(1, Math.abs(distance) / 0.24);
  const goal = 0.52 + (ceiling - 0.52) * t * t * (3 - 2 * t);
  const change = 1 - Math.exp(-Math.min(60, elapsedMs) / 62);
  return previous + (goal - previous) * change;
}
