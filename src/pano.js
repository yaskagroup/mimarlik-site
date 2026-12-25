// A small WebGL viewer for equirectangular room panoramas. Drag, swipe or use
// the arrow keys to look around; the wheel or a pinch changes the field of view.
const vertex = `attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}`;
const fragment = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 a;uniform float f,r;
void main(){
  vec3 d=normalize(vec3(v.x*r*f,v.y*f,-1.));
  float cp=cos(a.y),sp=sin(a.y),cy=cos(a.x),sy=sin(a.x);
  d=vec3(d.x,d.y*cp-d.z*sp,d.y*sp+d.z*cp);
  d=vec3(d.x*cy+d.z*sy,d.y,-d.x*sy+d.z*cy);
  float u=atan(d.x,-d.z)/6.2831853+.5,w=acos(clamp(d.y,-1.,1.))/3.1415927;
  gl_FragColor=texture2D(t,vec2(u,w));
}`;

// Colour 360° renders from iç.max (scripts/pano/, scripts/pano_colour.py).
export const panoramas = new Set([
  "01-bath",
  "01-bed",
  "01-dining",
  "01-kitchen",
  "01-living",
  "02-bath",
  "02-bed",
  "02-bed2",
  "02-dining",
  "02-kitchen",
  "02-living",
  "03-bath",
  "03-bed",
  "03-bed2",
  "03-dining",
  "03-hall",
  "03-kitchen",
  "03-living",
  "11-bath",
  "11-bed",
  "11-bed2",
  "11-dining",
  "11-kitchen",
  "11-living",
  "12-bed",
  "12-dining",
  "12-kitchen",
  "12-living",
  "13-bed",
  "13-dining",
  "13-kitchen",
  "13-living",
  "14-bath",
  "14-bed",
  "14-dining",
  "14-kitchen",
  "14-living",
  "21-bath",
  "21-bed",
  "21-dining",
  "21-kitchen",
  "21-living",
  "22-bath",
  "22-bed",
  "22-bed2",
  "22-bed3",
  "22-dining",
  "22-kitchen",
  "22-living",
]);
export const panoramaURL = (name) => `media/pano/${name}.webp?v=${name[0] === "2" ? 3 : 2}`;

export function panoramaViewer(host, { speed = 0.054, onPause, onError } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "pano";
  wrap.hidden = true;
  wrap.innerHTML = `<canvas tabindex="0" aria-label="360°-Ansicht · Ziehen zum Umsehen"></canvas><div class="pano-hint" aria-hidden="true">Ziehen zum Umsehen</div>`;
  host.append(wrap);
  const canvas = wrap.querySelector("canvas");
  const hint = wrap.querySelector(".pano-hint");
  const gl = canvas.getContext("webgl", { antialias: false });
  if (!gl) return { show() {}, hide() {}, supported: false };
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, vertex));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  const uA = gl.getUniformLocation(prog, "a"),
    uF = gl.getUniformLocation(prog, "f"),
    uR = gl.getUniformLocation(prog, "r");
  let yaw = 0,
    pitch = 0,
    fov = 75,
    frame = 0,
    spin = 0,
    current = "",
    drag = null;
  const pointers = new Map();
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function draw() {
    frame = 0;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(2, devicePixelRatio || 1);
    if (!w || !h || wrap.hidden) return;
    if (canvas.width !== Math.round(w * dpr))
      canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr))
      canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uA, yaw, pitch);
    gl.uniform1f(uF, Math.tan((fov * Math.PI) / 360));
    gl.uniform1f(uR, w / h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  const request = () => frame || (frame = requestAnimationFrame(draw));
  let auto = !reduced();
  function stop() {
    cancelAnimationFrame(spin);
    auto = false;
    onPause?.();
  }
  function idle() {
    cancelAnimationFrame(spin);
    if (wrap.hidden || !auto || !wrap.classList.contains("ready")) return;
    let last = performance.now();
    const step = (now) => {
      yaw += Math.min(0.06, Math.max(0, (now - last) / 1000)) * speed;
      last = now;
      draw();
      spin = requestAnimationFrame(step);
    };
    spin = requestAnimationFrame(step);
  }
  const clampPitch = () => (pitch = Math.max(-1.35, Math.min(1.35, pitch)));
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    stop();
    hint.classList.add("gone");
    drag = { x: e.clientX, y: e.clientY, yaw, pitch };
  };
  canvas.onpointermove = (e) => {
    if (!pointers.has(e.pointerId)) return;
    const before = [...pointers.values()];
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const after = [...pointers.values()];
      const dist = (p) => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
      fov = Math.max(40, Math.min(100, fov * (dist(before) / dist(after))));
      return request();
    }
    if (!drag) return;
    const k = (fov / canvas.clientHeight) * (Math.PI / 180);
    yaw = drag.yaw + (e.clientX - drag.x) * k;
    pitch = drag.pitch + (e.clientY - drag.y) * k;
    clampPitch();
    request();
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => {
    pointers.delete(e.pointerId);
    if (!pointers.size) drag = null;
    else if (pointers.size === 1) {
      const [x, y] = pointers.values().next().value;
      drag = { x, y, yaw, pitch };
    }
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    fov = Math.max(40, Math.min(100, fov + e.deltaY * 0.05));
    request();
  };
  canvas.onkeydown = (e) => {
    const step = {
      ArrowLeft: [0.08, 0],
      ArrowRight: [-0.08, 0],
      ArrowUp: [0, 0.06],
      ArrowDown: [0, -0.06],
    }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    stop();
    yaw += step[0];
    pitch += step[1];
    clampPitch();
    request();
  };
  const resize = () => {
    if (!wrap.hidden && wrap.classList.contains("ready")) request();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  return {
    supported: true,
    resize,
    spin(value) {
      auto = value;
      idle();
    },
    dispose() {
      this.hide();
      current = "";
      observer.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      wrap.remove();
    },
    show(name, rotate = !reduced()) {
      auto = rotate;
      cancelAnimationFrame(spin);
      pointers.clear();
      drag = null;
      wrap.hidden = false;
      hint.classList.remove("gone");
      if (current === name && wrap.classList.contains("ready"))
        return (idle(), request());
      current = name;
      const img = new Image();
      img.onload = () => {
        if (current !== name || wrap.hidden) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        yaw = 0;
        pitch = -0.05;
        fov = 75;
        wrap.classList.add("ready");
        draw();
        idle();
      };
      wrap.classList.remove("ready");
      img.onerror = () => {
        if (name === current && !wrap.hidden) onError?.();
      };
      img.src = panoramaURL(name);
    },
    hide() {
      wrap.hidden = true;
      cancelAnimationFrame(spin);
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
