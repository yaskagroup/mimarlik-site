// The second half of the encoded shot is the same camera path in reverse.
export const duration = 1199 / 60;
export const closing = duration / 2;
export function streamAt(time, sign) {
  return { offset: 0, end: duration, reverse: sign < 0 };
}
export function localTime(time, part) {
  return part.reverse ? duration - time : time;
}
export const globalTime = localTime;
