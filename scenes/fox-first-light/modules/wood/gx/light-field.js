import { sunDirection } from '../../../world/sun.js';

const D = sunDirection(),
  HL = Math.hypot(D[0], D[2]);
export const UX = D[0] / HL,
  UZ = D[2] / HL,
  RISE = D[1] / HL,
  OX = -1,
  OZ = 0;
export const toSun = (x, z) => [(x - OX) * UX + (z - OZ) * UZ, -(x - OX) * UZ + (z - OZ) * UX];
export const fromSun = (a, c) => [OX + UX * a - UZ * c, OZ + UZ * a + UX * c];

export const POOLS = [
  [-2.0, -4.3, 3.2, 0.8, 0.8],
  [2.0, 0.4, 30.0, 2.5, 1.0],
  [5.5, 5.2, 4.0, 1.7, 1.0],
  [0.0, 6.6, 3.0, 1.5, 0.9],
  [12.0, 11.0, 6.0, 2.3, 1.0],
  [4.5, 13.2, 3.5, 2.2, 0.95],
  [21.0, 16.5, 5.0, 2.3, 0.9],
  [13.0, 21.0, 8.0, 3.4, 0.85],
  [26.0, 26.0, 9.0, 4.0, 0.8],
  [20.0, 34.0, 12.0, 5.0, 0.7],
];

const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const f = (v) => (+v).toFixed(4);

export const wander = (a, c) => 0.55 * Math.sin(a * 0.37 + c * 0.21 + 1.3) + 0.3 * Math.sin(a * 0.83 - c * 0.5 + 4.1);
export function pool(a, c, soft = 0.25) {
  const cc = c + wander(a, c);
  let m = 0;
  for (const [pa, pc, la, lc, k] of POOLS) {
    const e = Math.hypot((a - pa) / la, (cc - pc) / lc);
    m = Math.max(m, k * (1 - ss(1 - soft, 1 + soft, e)));
  }
  return m;
}

export const FIELD_WGSL = /* wgsl */ `
fn ltAC(p: vec3f) -> vec3f {
  let q = p.xz - vec2f(${f(OX)}, ${f(OZ)}); let u = vec2f(${f(UX)}, ${f(UZ)});
  let a = dot(q, u);
  return vec3f(a, dot(q, vec2f(-u.y, u.x)), p.y - a * ${f(RISE)});
}
fn ltE(q: vec2f, o: vec2f, r: vec2f, s: f32) -> f32 { return 1.0 - smoothstep(1.0 - s, 1.0 + s, length((q - o) / r)); }
// 0 in the shade of a grove .. 1 inside an opening
fn ltPool(p: vec3f, s: f32) -> f32 {
  let k = ltAC(p);
  let n = textureSampleLevel(noiseTex, repeatSmp, vec2f(k.x * 0.05, k.y * 0.11 + k.z * 0.35) + 0.37, 0.0).rg - 0.5;
  let q = vec2f(k.x + n.y * 8.0, k.y + 0.55 * sin(k.x * 0.37 + k.y * 0.21 + 1.3) + 0.3 * sin(k.x * 0.83 - k.y * 0.5 + 4.1) + n.x * 3.0);
  var m = 0.0;
${POOLS.map(([a, c, la, lc, w]) => `  m = max(m, ${f(w)} * ltE(q, vec2f(${f(a)}, ${f(c)}), vec2f(${f(la)}, ${f(lc)}), s));`).join('\n')}
  return m;
}
// how far the plan applies: nothing in the fox's lane, fading out far from the glade
fn ltZone(p: vec3f) -> f32 {
  let k = ltAC(p);
  let lane = smoothstep(2.0, 3.2, abs(k.y - 0.3));
  // the ground the fox walks over keeps its own light
  let r = length((p.xz - vec2f(0.2, -0.3)) / vec2f(4.6, 1.5));
  return lane * smoothstep(0.9, 1.5, r) * (1.0 - smoothstep(40.0, 60.0, length(k.xy)));
}
// light that crosses one trunk: slanted windows of varied height
fn ltWin(p: vec3f) -> f32 {
  let k = ltAC(p);
  let n = textureSampleLevel(noiseTex, repeatSmp, vec2f(k.y * 0.09 + k.x * 0.031, k.z * 0.16 + k.x * 0.017) + 0.61, 0.0).rg;
  return smoothstep(0.45, 0.56, n.x * 0.75 + n.y * 0.25);
}
// depth layers behind the subject: x middle, y far
fn ltLayer(p: vec3f) -> vec2f {
  let d = distance(p.xz, frame.camPos.xz) + 1.5 * sin(p.x * 0.45 + 0.7);
  return vec2f(smoothstep(21.5, 25.5, d) * (1.0 - smoothstep(29.0, 34.0, d)), smoothstep(29.0, 42.0, d));
}
// air between the layers: lifts the far wood a little and draws its tones together
fn ltAir(c: vec3f, p: vec3f, k: f32) -> vec3f {
  if (k <= 0.0) { return c; }
  let L = ltLayer(p);
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  let sky = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let sunL = dot(frame.sunColor.rgb, lw);
  let air = mix(vec3f(dot(sky, lw)), sky, 0.45) * 0.62 + sunL * vec3f(1.1, 1.0, 0.9) * 0.012;
  var o = c * mix(vec3f(1.0), vec3f(0.80, 0.82, 0.88), saturate(L.x * k));
  let t = saturate(0.26 * L.y * k);
  o = mix(o, air + o * 0.25, t);
  return o;
}
`;
