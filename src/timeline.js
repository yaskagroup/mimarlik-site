// The old orbit after frame 2340 is intentionally outside the playing range.
// Keep the original reverse master: it starts 664 frames before our first sample.
export const masterFrames = 2341,
  leadFrames = 471,
  walkFrames = 1389,
  tailFrames = 684;
export const followFrames = leadFrames + walkFrames + tailFrames + 1;
export const join = (masterFrames - 1) / 60;
export const duration = join + (followFrames - 1) / 60;
export const interiors = join + leadFrames / 60;
export const closing = interiors + walkFrames / 60;
export const roomsAt = {
  stairs: 6.4,
  living: 8.8,
  dining: 11,
  kitchen: 14.9,
  hall: 18.9,
  bed: 22.6,
  bath: 26.5,
  balcony: 35.8,
  deck: 35.8,
  garden: 37.7,
};
export function streamAt(time, sign) {
  const second = time > join || (time === join && sign > 0);
  return {
    second,
    offset: second ? join : 0,
    end: second ? duration : join,
    reverse: sign < 0,
    preroll: !second && sign < 0 ? 664 / 60 : 0,
  };
}
export function localTime(time, part) {
  return part.reverse ? part.end - time + part.preroll : time - part.offset;
}
export function globalTime(time, part) {
  return part.reverse ? part.end - time + part.preroll : part.offset + time;
}
