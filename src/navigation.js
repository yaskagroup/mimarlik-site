import { houses, source, plans } from "./plans.js";
import { apartmentRooms } from "./rooms.js";

// Unlike the example plans, each tracked facade has a unique building + level.
export function floorFilm(house, floor) {
  const building = houses[house];
  const level = Object.keys(building?.floors ?? {})[floor];
  return level && `approach-${building.key}-${level}`;
}

export function selection(house, floor, unit) {
  const highest = Object.keys(houses[house].floors).length - 1;
  floor = Math.max(0, Math.min(floor, highest));
  const count = plans[source(house, floor)].units.length;
  return { house, floor, unit: unit >= 1 && unit <= count ? unit : 1 };
}

export function itinerary(house, floor, unit) {
  const plan = source(house, floor);
  return ["floor", ...apartmentRooms(plan, unit)];
}

// Momentum must not trigger the next screen, but a sustained gesture or
// intentional reversal must still work without a second wheel gesture.
export function wheelGesture() {
  let last = -Infinity,
    sum = 0,
    consumed = false,
    advanced = -Infinity,
    direction = 0;
  return (event, now, height) => {
    const { deltaX, deltaY, deltaMode } = event;
    if (event.ctrlKey || Math.abs(deltaX) >= Math.abs(deltaY)) return 0;
    if (now - last > 180) {
      sum = 0;
      consumed = false;
    }
    last = now;
    const reversing = direction !== Math.sign(deltaY);
    if (
      consumed &&
      (now - advanced < (reversing ? 120 : 540) ||
        (deltaMode === 0 && Math.abs(deltaY) < 4))
    )
      return 0;
    if (sum * deltaY < 0) sum = 0;
    sum += deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? height : 1);
    if (Math.abs(sum) < 42) return 0;
    consumed = true;
    advanced = now;
    direction = Math.sign(sum);
    sum = 0;
    return direction;
  };
}
