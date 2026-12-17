// 264 exterior frames, 960 interior frames, 264 frames returning to the facade.
export const duration = 1487 / 60;
export const closing = (264 + 960) / 60;
export function streamAt(time, sign) {
  return { offset: 0, end: duration, reverse: sign < 0 };
}
export function localTime(time, part) {
  return part.reverse ? duration - time : time;
}
export const globalTime = localTime;
