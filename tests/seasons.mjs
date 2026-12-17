import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const unique = new Set();
const films = process.argv.slice(2);
if (!films.length)
  films.push("spring", "summer", "autumn", "winter", "evening");
for (const key of films) {
  const path = "media/seasons/" + key;
  const movie = path + ".mp4";
  const file = readFileSync(movie);
  assert(file.indexOf("moov") < file.indexOf("mdat"), movie + " must stream");
  const [stream] = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-of",
      "json",
      "-show_streams",
      movie,
    ]),
  ).streams;
  assert.equal(stream.codec_name, "h264");
  assert.equal(stream.pix_fmt, "yuv420p");
  assert.deepEqual([stream.width, stream.height], [1920, 1080]);
  assert(Math.abs(Number(stream.duration) - 10) < 0.1, movie);
  const args = ["-v", "error", "-threads", "2", "-filter_threads", "1"];
  const size = 96 * 54;
  function sample(input, vf) {
    return execFileSync("ffmpeg", [
      ...args,
      "-i",
      input,
      "-vf",
      vf + "scale=96:54:flags=area,format=gray",
      "-fps_mode",
      "passthrough",
      "-f",
      "rawvideo",
      "-",
    ]);
  }
  const poster = sample(path + ".webp", "");
  const frames = sample(movie, "select=not(mod(n\\,3)),");
  function difference(a, b) {
    let total = 0;
    for (let x = 0; x < size; x++) total += Math.abs(a[x] - b[x]);
    return total / size;
  }
  assert.equal(poster.length, size);
  assert(frames.length >= 79 * size);
  assert(difference(poster, frames) < 9, "Cover mismatch for " + key);
  let min = Infinity,
    max = 0;
  // Compare every eight-frame (one-second) window for a stuck scene.
  for (let i = 0; i + 9 * size <= frames.length; i += size) {
    min = Math.min(
      min,
      difference(frames.subarray(i), frames.subarray(i + 8 * size)),
    );
    max = Math.max(
      max,
      difference(frames.subarray(i), frames.subarray(i + size)),
    );
  }
  assert(min > 1, "Frozen video in " + key);
  unique.add(createHash("sha256").update(frames).digest("hex"));
  console.log(
    key,
    stream.nb_frames,
    "frames, minimum 1s change",
    min.toFixed(2),
    "peak 125ms change",
    max.toFixed(2),
  );
}
assert.equal(unique.size, films.length, "Repeated seasonal video");
