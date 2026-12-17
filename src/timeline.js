// The final displayed frame is indexed from zero, in both directions.
export const duration = 5430 / 60;
export const join = 2370 / 60;
export const interiors = join + 600 / 60;
export const closing = 4200 / 60;
export function streamAt(time, sign) {
  return { offset: 0, end: duration, reverse: sign < 0 };
}
export function localTime(time, part) {
  return part.reverse ? duration - time : time;
}
export const globalTime = localTime;
