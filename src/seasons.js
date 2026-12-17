import { openingTime } from "./motion.js";
import { duration } from "./timeline.js";
import {
  Sun,
  Moon,
  Leaf,
  Snowflake,
  Flower2,
  ChevronDown,
  Check,
  createElement,
} from "lucide";

const choices = [
  ["spring", "Frühling", Flower2],
  ["summer", "Sommer", Sun],
  ["autumn", "Herbst", Leaf],
  ["winter", "Winter", Snowflake],
];
const icon = (i) =>
  createElement(i, { width: 16, height: 16, "stroke-width": 1.65 }).outerHTML;
const params = new URLSearchParams(location.search);
let season = choices.findIndex(([s]) => s === params.get("season"));
if (season < 0) season = 1;
let night = params.get("time") === "night";
let refresh = () => {};

export function weatherMenu() {
  const [key, title, symbol] = choices[season];
  return (
    '<details class="weather"><summary title="Jahreszeit und Licht" aria-label="Jahreszeit und Licht · ' +
    title +
    (night ? " bei Nacht" : " am Tag") +
    '">' +
    icon(night ? Moon : symbol) +
    "<span>" +
    title +
    "</span>" +
    icon(ChevronDown) +
    '</summary><div class="weather-options"><div class="lighting">' +
    [
      ["Tag", Sun],
      ["Nacht", Moon],
    ]
      .map(
        ([s, i], k) =>
          '<button data-go="time-' +
          k +
          '" aria-pressed="' +
          (night === !!k) +
          '">' +
          icon(i) +
          s +
          "</button>",
      )
      .join("") +
    "</div>" +
    choices
      .map(
        ([value, name, image]) =>
          '<button data-go="season-' +
          value +
          '" aria-pressed="' +
          (key === value) +
          '">' +
          icon(image) +
          name +
          (key === value ? icon(Check) : "") +
          "</button>",
      )
      .join("") +
    "</div></details>"
  );
}

export function weatherURL(path) {
  const url = new URL(path, location.href);
  if (season !== 1) url.searchParams.set("season", choices[season][0]);
  else url.searchParams.delete("season");
  if (night) url.searchParams.set("time", "night");
  else url.searchParams.delete("time");
  return url.pathname + url.search + url.hash;
}

export function selectWeather(action) {
  const [type, k] = action.split("-");
  if (type === "time") night = k === "1";
  else season = choices.findIndex(([s]) => s === k);
  history.replaceState(null, "", weatherURL(location.href));
  const el = document.querySelector(".weather");
  el.outerHTML = weatherMenu();
  const menu = document.querySelector(".weather");
  menu.open = true;
  menu
    .querySelector('[data-go="' + action + '"]')
    .focus({ preventScroll: true });
  refresh();
}

const fragment = `
precision highp float;
varying vec2 uv;
uniform sampler2D source, panes;
uniform vec2 crop;
uniform float season, night, exterior, t, hasPanes, snow;
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float flakes(float frequency,float speed){
 vec2 p=uv*vec2(1.78,1.)*frequency;
 p-=vec2(t*.23+sin(t*.63)*.17,t)*speed;
 vec2 cell=floor(p);
 float z=hash(cell);
 vec2 q=fract(p)-.16-.68*vec2(hash(cell.yx+31.7),z);
 return (1.-smoothstep(.002,.023+z*.025,length(q)))*smoothstep(.55,.98,z);
}
void main(){
 vec3 c=texture2D(source,(uv-.5)*crop+.5).rgb;
 float y=dot(c,vec3(.24,.68,.08));
 float chroma=max(c.g,c.r)-c.b;
 float green=c.g-c.r;
 float foliage=smoothstep(.017,.115,chroma)*smoothstep(-.046,.008,green)*smoothstep(.028,.18,y);
 float sky=smoothstep(.4,.89,y)*smoothstep(-.02,.08,c.b-c.r)*(1.-smoothstep(.2,.58,uv.y));
 float env=exterior+(1.-exterior)*.8;
 float leaves=foliage*env;
 if(season<.5){
   vec3 leaf=vec3(.80,1.17,.48)*y+vec3(.035,.082,.036);
   c=mix(c,leaf,leaves*.84);
   c+=vec3(.0,.015,.042)*sky;
 }else if(season>1.5 && season<2.5){
   float ochre=smoothstep(-.03,.04,green+.03-y*.1);
   vec3 leaf=mix(vec3(1.42,.93,.29),vec3(1.48,.60,.22),ochre)*y;
   c=mix(c,leaf+vec3(.038,.006,0.),leaves*.81);
   c*=mix(vec3(1.),vec3(1.055,.99,.93),exterior);
 }else if(season>2.5){
   float coat=smoothstep(.10,.52,y);
   vec3 frost=mix(vec3(.085,.115,.155),vec3(.94,.965,.99),coat);
   frost+=.20*(y-.3);
   c=mix(c,frost,leaves*.96);
   float neutral=1.-smoothstep(.025,.11,abs(c.r-c.b));
   float roof=neutral*smoothstep(.39,.67,y)*exterior;
   c=mix(c,vec3(.78,.82,.87)+.31*(y-.58),roof*.64);
   c=mix(c,c*vec3(.895,.973,1.055)+vec3(.031,.036,.048),exterior*.92);
 }
 if(night>.5){
   vec3 dusk=c*vec3(.166,.241,.365)+vec3(.009,.019,.039);
   dusk+=sky*vec3(.015,.025,.057);
   vec3 warm=c*vec3(.66,.48,.31)+vec3(.012,.009,.013);
   float bulb=smoothstep(.815,.99,y)*(1.-sky);
   warm+=bulb*vec3(.34,.27,.15);
   c=mix(warm,dusk,max(exterior,sky));
   if(hasPanes>.5){
     vec2 h=vec2(.003,.00533);
     float w=texture2D(panes,uv).r;
     float halo=texture2D(panes,uv+h).r+texture2D(panes,uv-h).r+texture2D(panes,uv+vec2(-h.x,h.y)).r+texture2D(panes,uv+vec2(h.x,-h.y)).r;
     c+=vec3(1.,.645,.29)*(.024*halo+w*(.48+.38*y));
   }
 }
 if(season>2.5&&snow>.0){
   float f=flakes(32.,1.8)*.4+flakes(17.,1.55)*.46+flakes(9.,1.24)*.29;
   c=mix(c,vec3(.93,.96,1.),f*snow*(night>.5?.56:1.));
 }
 gl_FragColor=vec4(clamp(c,0.,1.),1.);
}`;

function setup(canvas) {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;
  const p = gl.createProgram();
  for (const [type, src] of [
    [
      gl.VERTEX_SHADER,
      "attribute vec2 pos;varying vec2 uv; void main(){uv=pos*vec2(.5,-.5)+.5;gl_Position=vec4(pos,0.,1.);}",
    ],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const pos = gl.getAttribLocation(p, "pos");
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
  const uniform = {};
  for (const name of [
    "season",
    "night",
    "exterior",
    "t",
    "snow",
    "hasPanes",
    "crop",
  ])
    uniform[name] = gl.getUniformLocation(p, name);
  const mask = document.createElement("canvas");
  mask.width = 960;
  mask.height = 540;
  const ctx = mask.getContext("2d");
  ctx.scale(0.5, 0.5);
  ctx.fillStyle = "white";
  for (const [i, name] of ["source", "panes"].entries()) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.uniform1i(gl.getUniformLocation(p, name), i);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
  }
  return (v, frame, outside, precipitation, clock) => {
    if (gl.isContextLost()) return false;
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
    if (frame) {
      ctx.clearRect(0, 0, 1920, 1080);
      for (let i = 0; i < frame.length; i += 9) {
        ctx.beginPath();
        ctx.moveTo(frame[i], frame[i + 1]);
        for (let j = 2; j < 8; j += 2)
          ctx.lineTo(frame[i + j], frame[i + j + 1]);
        ctx.globalAlpha = frame[i + 8] / 255;
        ctx.fill();
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    }
    // The turn surface includes the white margins of its container.
    const ratio =
      v instanceof HTMLCanvasElement ? (v.width * 9) / (v.height * 16) : 1;
    gl.uniform2f(uniform.crop, Math.min(1, 1 / ratio), Math.min(1, ratio));
    gl.uniform1f(uniform.season, season);
    gl.uniform1f(uniform.night, +night);
    gl.uniform1f(uniform.exterior, outside);
    gl.uniform1f(uniform.snow, precipitation);
    gl.uniform1f(uniform.t, clock);
    gl.uniform1f(uniform.hasPanes, frame ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };
}

function band(t, a, b, ramp) {
  const x = Math.max(0, Math.min(1, (t - a) / ramp, (b - t) / ramp));
  return x * x * (3 - 2 * x);
}
export function installWeather(stage) {
  const reel = stage.querySelector(".reel"),
    room = stage.querySelector(".room-film");
  const layer = document.createElement("canvas");
  layer.width = 1920;
  layer.height = 1080;
  layer.className = "weather-layer";
  layer.hidden = true;
  let render,
    loadPanes,
    previous,
    stamp = -1,
    tick = 0,
    active = false;
  const panes = [];
  const arrival = new Image();
  arrival.src = "media/arrival.webp?v=38";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function draw(now) {
    tick = 0;
    if (!active || document.hidden) return;
    tick = requestAnimationFrame(draw);
    const home = stage.classList.contains("home");
    const parent = home ? reel : room;
    if (
      !home &&
      (!stage.classList.contains("room") ||
        room.hidden ||
        room.dataset.mode === "plan")
    ) {
      layer.hidden = true;
      return;
    }
    let v = home
      ? [...reel.querySelectorAll("video")].find(
          (v) => !v.hidden && v.style.visibility !== "hidden",
        )
      : room.querySelector("video");
    if (home && !v && arrival.naturalWidth) v = arrival;
    if (!v || v.hidden || v.readyState < 2 || v.seeking) {
      if (parent !== layer.parentNode || !v || v.hidden) layer.hidden = true;
      return;
    }
    const idle = home && v.loop;
    const t =
      v === arrival
        ? 0
        : idle
          ? openingTime(v.currentTime)
          : v.dataset.direction === "back"
            ? duration - v.currentTime
            : v.currentTime;
    const outside = home
      ? Math.max(
          band(t, -1, 11.9, 0.8),
          band(t, 38.4, 49.35, 1.45),
          band(t, 69.6, 93, 2),
        )
      : Number(room.dataset.mode === "floor");
    const snow = home
      ? Math.max(
          band(t, -1, 11.5, 0.9),
          band(t, 39.7, 48.25, 1.5),
          band(t, 72.6, 93, 1.4),
        )
      : outside;
    const flakes = season === 3 && snow > 0 && !reduced.matches;
    const idx = Math.round(t * 60);
    const frame =
      night && home
        ? idx >= 4725 && idx < 5223
          ? panes[686 + idx - 4623]
          : idx >= 5223 || idx < 686
            ? panes[Math.min(idx, 5430 - idx)]
            : null
        : null;
    const turn =
      !home && room.querySelector("canvas:not(.weather-layer):not([hidden])");
    if (turn && turn.width && turn.height) v = turn;
    const current = turn
      ? now
      : flakes
        ? Math.floor(now / 33)
        : Math.round(t * 60);
    if (v === previous && current === stamp && !layer.hidden) return;
    previous = v;
    stamp = current;
    if (parent !== layer.parentNode)
      parent.insertBefore(
        layer,
        home ? reel.querySelector("svg") : room.firstChild,
      );
    try {
      render ??= setup(layer);
      if (!render) throw Error("WebGL unavailable");
      layer.hidden = !render(v, frame, outside, snow, flakes ? now / 1000 : 0);
    } catch (err) {
      console.warn("Season rendering unavailable", err);
      active = false;
      layer.hidden = true;
      stage.classList.add("weather-fallback");
    }
  }
  refresh = () => {
    cancelAnimationFrame(tick);
    previous = null;
    stage.dataset.season = choices[season][0];
    stage.dataset.time = night ? "night" : "day";
    stage.classList.remove("weather-fallback");
    active = night || season !== 1;
    if (!active) {
      layer.hidden = true;
      layer.remove();
      return;
    }
    if (night && !loadPanes) {
      loadPanes = fetch("data/panes.bin?v=38")
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((buffer) => {
          const a = new Int16Array(buffer);
          for (let i = 0; i < a.length;) {
            const n = a[i++] * 9;
            panes.push(a.subarray(i, i + n));
            i += n;
          }
          previous = null;
        })
        .catch(() => {
          loadPanes = null;
        });
    }
    tick = requestAnimationFrame(draw);
  };
  document.addEventListener("visibilitychange", refresh);
  layer.addEventListener("webglcontextrestored", () => {
    render = null;
    refresh();
  });
  refresh();
}
