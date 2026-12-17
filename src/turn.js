// Two adjacent rectilinear fields of view. Sweep the viewing direction rather
// than alpha-mixing two exposures. Project in vertical strips to keep jambs
// straight, and sample the incoming video at its current presentation time.
export function cameraTurn(canvas, video, direction, done) {
  const ctx = canvas.getContext("2d");
  const old = document.createElement("canvas");
  const width = Math.round(Math.min(canvas.width, (canvas.height * 16) / 9));
  const height = Math.round((width * 9) / 16);
  const x = Math.round((canvas.width - width) / 2);
  const y = Math.round((canvas.height - height) / 2);
  old.width = width;
  old.height = height;
  old.getContext("2d").drawImage(canvas, -x, -y);
  const half = (34 * Math.PI) / 180;
  const focal = width / (2 * Math.tan(half));
  const right = direction > 0;
  // Read the decoder only once per refresh, including on WebKit.
  const incoming = document.createElement("canvas");
  incoming.width = width;
  incoming.height = height;
  const live = incoming.getContext("2d");
  const first = right ? old : incoming;
  const second = right ? incoming : old;
  let start, animation;
  function draw(now) {
    start ??= now;
    const t = Math.min((now - start) / 620, 1);
    if (t >= 1) return done();
    if (video.readyState < 2) {
      animation = requestAnimationFrame(draw);
      return;
    }
    live.drawImage(video, 0, 0, width, height);
    const phase = t * t * t * (10 + t * (-15 + 6 * t));
    const angle = (right ? phase : 1 - phase) * 2 * half;
    const seam = Math.round(width / 2 + focal * Math.tan(half - angle));
    function paint(image, begin, end, bearing) {
      if (end <= begin) return;
      const w = image.width;
      const h = image.height;
      const project = (p) => {
        const theta = Math.atan((p - width / 2) / focal) + bearing;
        return w * (0.5 + (focal * Math.tan(theta)) / width);
      };
      let u = Math.max(0, project(begin));
      const stride = Math.max(6, Math.round(width / 160));
      for (let p = begin; p < end; p += stride) {
        const q = Math.min(end, p + stride);
        const v = Math.min(w, project(q));
        ctx.drawImage(image, u, 0, v - u, h, x + p, y, q - p, height);
        u = v;
      }
    }
    paint(first, 0, seam, angle);
    paint(second, seam, width, angle - 2 * half);
    animation = requestAnimationFrame(draw);
  }
  animation = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(animation);
}
