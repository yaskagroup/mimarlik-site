import { execFileSync } from "node:child_process";
import { roomsAt } from "../src/timeline.js";
for (const [key, seconds] of Object.entries(roomsAt)) {
  const input = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-ss",
    String(seconds),
    "-i",
    "media/sections/tour.mp4",
    "-frames:v",
    "1",
    "-vf",
    "scale=480:270:flags=lanczos",
    "-f",
    "image2pipe",
    "-c:v",
    "png",
    "-",
  ]);
  execFileSync(
    "magick",
    ["png:-", "-quality", "92", "media/sections/" + key + ".webp"],
    { input },
  );
}

// Keep the alternate entrance linked to the same railing and door.
const entry = "media/rooms/project-entry";
execFileSync("ffmpeg", [
  "-v",
  "error",
  "-y",
  "-ss",
  "3.8",
  "-i",
  "media/sections/tour.mp4",
  "-frames:v",
  "240",
  "-an",
  "-c:v",
  "libx264",
  "-crf",
  "16",
  "-preset",
  "veryfast",
  "-movflags",
  "faststart",
  entry + ".mp4",
]);
const poster = execFileSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-i",
    entry + ".mp4",
    "-frames:v",
    "1",
    "-f",
    "image2pipe",
    "-c:v",
    "png",
    "-",
  ],
  { maxBuffer: 12 * 1024 * 1024 },
);
execFileSync("magick", ["png:-", "-quality", "92", entry + ".webp"], {
  input: poster,
});
