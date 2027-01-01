import { CARD, CARD_MIPS, MAXC } from './layout.js';

const f = (x) => (+x).toFixed(5);

export const TUNE = {
  sheen: 0.25,
  sky: 0.037,
  skyKnee: 4.5,
  skyLean: 0.6,
  skyBoard: 0.6,
  gloss: 0.46,
  graze: 0.35,
  wear: 2,
  gain: 0.76,
  anchor: 0.8,
  contrast: 0.6,
  detail: 2.0,
  keep: 1,
  grain: 1.2,
  tone: 0.7,
  relief: 1.2,
  grainD: 0.2,
  reliefD: 0.2,
  shift: 0.12,
  soft: 0.05,
  spread: 0.025,
  blurY: 4.5,
  blurX: 1.0,
  skyY: 5.5,
  skyX: 1.5,
  other: 0.15,
  worn: 1,
  topGloss: 0.45,
  topGain: 5,
  topSky: 3,
  topKeep: 0.7,
  direct: 1.35,
  bounce: 0.82,
  sunBounce: 0.7,
  curve: 0.14,
  form: 0.35,
  cast: 0.3,
  seat: 0.6,
  level: 0.81,
  key: 1.25,
  fillN: 0.65,
  fillS: 0.75,
  door: 0.7,
  fall: 0.25,
  warm: 1.0,
  spill: 0.3,
  spillFloor: 0.08,
  toe: 0.85,
  bars: 0.025,
  topC: 0.6,
  sat: 1.4, // colour of the reflected room
  bounceWarm: 0.5,
};
const NAMES = Object.keys(TUNE);
export const FIXED = 29;
const NT = Math.ceil(NAMES.length / 4);
export const NVEC = FIXED + NT;
export const UNIFORM = /* wgsl */ `
struct RFU {
  eye: vec4f,
  fwd: vec4f,
  right: vec4f,
  up: vec4f,
  grid: vec4f,
  wg: vec4f,
  tg: vec4f,
  cfg: vec4f,
  sky: vec4f,
  lobe: vec4f,
  mean: vec4f,
  on: vec4f,
  win: array<vec4f, 12>,
  src: array<vec4f, 4>,
  sun: vec4f,
  tune: array<vec4f, ${NT}>,
};
${NAMES.map((n, i) => `fn rf_${n}() -> f32 { return R.tune[${i >> 2}][${i & 3}]; }`).join('\n')}
`;

export const proxy = (g, b) => /* wgsl */ `
@group(${g}) @binding(${b}) var rfImpT: texture_2d<f32>;
@group(${g}) @binding(${b + 1}) var rfDepT: texture_2d<f32>;
@group(${g}) @binding(${b + 2}) var rfCardT: texture_2d_array<f32>;
@group(${g}) @binding(${b + 3}) var rfSmp: sampler;
struct RFBox { c: vec4f, h: vec4f, r: vec4f, v: array<vec4f, 6> };
@group(${g}) @binding(${b + 6}) var<storage, read> rfBox: array<RFBox>;
const RF_MAXC = ${f(MAXC)};

fn rfLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rfShell(o: vec3f, d: vec3f) -> vec4f {
  let s = select(d, vec3f(1e-5), abs(d) < vec3f(1e-5));
  let inv = 1.0 / s;
  let tx = (select(-3.65, 3.65, s.x > 0.0) - o.x) * inv.x;
  let tz = (select(-4.46, 4.46, s.z > 0.0) - o.z) * inv.z;
  var ty = (select(0.0, 3.4, s.y > 0.0) - o.y) * inv.y;
  var roof = s.y > 0.0;
  let a1 = s.y + 0.70732 * s.x;
  if (a1 > 1e-4) {
    let t = (4.5317 - o.y - 0.70732 * o.x) / a1; if (t < ty) { ty = t; roof = true; }
  }
  let a2 = s.y - 0.70732 * s.x;
  if (a2 > 1e-4) {
    let t = (4.5317 - o.y + 0.70732 * o.x) / a2; if (t < ty) { ty = t; roof = true; }
  }
  var t = tx; var face = select(4.0, 5.0, s.x > 0.0);
  if (tz < t) { t = tz; face = select(2.0, 3.0, s.z > 0.0); }
  if (ty < t) { t = ty; face = select(0.0, 1.0, roof); }
  return vec4f(o + d * max(t, 0.0), face);
}
fn rfCard(h: vec4f, foot: f32) -> vec4f {
  let face = i32(h.w);
  let u = h.x / 7.3 + 0.5; let w = h.z / 8.92 + 0.5; let y = h.y / 3.4;
  var uv = vec2f(u, w); var size = 8.0;
  if (face == 2 || face == 3) { uv = vec2f(u, y); size = 5.0; } else if (face >= 4) { uv = vec2f(w, y); size = 5.5; }
  let lod = clamp(log2(max(foot, 1e-3) * ${f(CARD)} / size), 0.0, ${f(CARD_MIPS - 1)});
  let c = textureSampleLevel(rfCardT, rfSmp, uv, max(face - 1, 0), lod);
  return vec4f(c.rgb * c.rgb * RF_MAXC, 1.0 - c.a);
}

fn rfLoc(i: u32, p: vec3f) -> vec3f {
  let c = rfBox[i].c.w; let s = rfBox[i].h.w; return vec3f(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}
fn rfAx(q: vec3f, a: i32) -> vec3f {
  if (a == 0) { return vec3f(q.y, q.z, 1.0 - q.x); }
  if (a == 1) { return vec3f(q.z, q.x, 1.0 - q.y); }
  return vec3f(q.x, q.y, 1.0 - q.z);
}
fn rfComp(q: vec3f, a: i32) -> f32 { return select(select(q.z, q.y, a == 1), q.x, a == 0); }
fn rfTexel(r: vec4f, uv: vec2f) -> vec2i { return vec2i(r.xy + clamp(floor(uv * r.zw), vec2f(0.0), r.zw - 1.0)); }
fn rfSpan(i: u32, q: vec3f, a: i32) -> f32 {
  let t = rfAx(q, a);
  let d0 = textureLoad(rfDepT, rfTexel(rfBox[i].v[a * 2], t.xy), 0).r;
  if (d0 > 0.999) { return -1.0; }
  let d1 = textureLoad(rfDepT, rfTexel(rfBox[i].v[a * 2 + 1], t.xy), 0).r;
  return min(t.z - d0, (1.0 - t.z) - d1);
}
fn rfLook(i: u32, q: vec3f, a: i32, side: i32) -> vec4f {
  let r = rfBox[i].v[a * 2 + side]; let t = rfAx(q, a);
  let c = textureSampleLevel(rfImpT, rfSmp, (r.xy + clamp(t.xy * r.zw, vec2f(0.5), r.zw - 0.5)) / vec2f(textureDimensions(rfImpT)), 0.0);
  return vec4f(c.rgb * c.rgb * RF_MAXC, c.a);
}

var<private> rfSkyHit: vec3f;
fn rfTrace(o: vec3f, d: vec3f, k: f32, steps: i32, fill: f32) -> vec4f {
  rfSkyHit = vec3f(0.0);
  let h = rfShell(o, d); let tEnd = distance(o, h.xyz);
  var best = tEnd; var bi = -1; var bq = vec3f(0.0); var bd = vec3f(0.0); var ba = 0;
  let n = arrayLength(&rfBox);
  for (var i = 0u; i < n; i++) {
    let C = rfBox[i].c; let H = rfBox[i].h; let rad = rfBox[i].r.x;
    let oc = C.xyz - o; let tc = dot(oc, d);
    if (tc - rad > best || tc + rad < 0.0) { continue; }
    if (dot(oc, oc) - tc * tc > rad * rad) { continue; }
    let lo = rfLoc(i, -oc); let ld = rfLoc(i, d);
    let inv = 1.0 / select(ld, vec3f(1e-6), abs(ld) < vec3f(1e-6));
    let ta = (-H.xyz - lo) * inv; let tb = (H.xyz - lo) * inv;
    let tn = min(ta, tb); let tf = max(ta, tb);
    let t0 = max(max(tn.x, tn.y), max(tn.z, 0.0)); let t1 = min(min(tf.x, tf.y), min(tf.z, best));
    if (t0 >= t1) { continue; }
    let sp = abs(ld) / H.xyz;
    var a = 0; if (sp.y > sp.x && sp.y > sp.z) { a = 1; } else if (sp.z > sp.x) { a = 2; }
    let b = select(select(0, 2, a == 0), select(0, 2, sp.z > sp.x), a == 1);
    let ext = 2.0 * rfComp(H.xyz, a); let extb = 2.0 * rfComp(H.xyz, b);
    let tolA = 0.03 / ext; let tolB = 0.04 / extb;
    let len = t1 - t0;
    let ns = clamp(i32(len / 0.03), 3, steps);
    let dt = len / f32(ns);
    let sc = 0.5 / H.xyz;
    for (var j = 0; j <= ns; j++) {
      let t = t0 + (f32(j) + 0.25) * dt * 0.96;
      let q = (lo + ld * t) * sc + 0.5;
      let m = rfSpan(i, q, a);
      if (m > -tolA && rfSpan(i, q, b) > -tolB) {
        var th = t;
        if (j > 0 && m > 0.0) { th = max(t - dt, t - m * ext / max(abs(rfComp(ld, a)), 0.2)); }
        best = th; bi = i32(i); bq = (lo + ld * th) * sc + 0.5; bd = ld; ba = a;
        break;
      }
    }
  }
  if (bi < 0) {
    let e = rfCard(h, max(0.03, k * tEnd));
    let face = i32(h.w); let wi = select(select(select(0, 3, face == 3), 1, face == 4), 2, face == 5);
    let sky = R.src[wi].rgb * (R.sky.x + R.sky.y * clamp(d.y, 0.0, 0.5)) * fill * select(1.0, 1.6, wi == 3);
    let open = 1.0 - rfCard(h, 0.06 + rf_bars() * tEnd).a;
    rfSkyHit = sky * open;
    return vec4f(mix(e.rgb, R.mean.rgb, 1.0 - e.a), tEnd);
  }
  // colour from the sides that see this point and face the ray
  let i = u32(bi); let H = rfBox[i].h.xyz;
  var acc = vec3f(0.0); var ws = 0.0;
  for (var a = 0; a < 3; a++) {
    let da = rfComp(bd, a); let side = select(0, 1, da > 0.0);
    let t = rfAx(bq, a);
    let dd = textureLoad(rfDepT, rfTexel(rfBox[i].v[a * 2 + side], t.xy), 0).r;
    let z = select(t.z, 1.0 - t.z, side == 1);
    let gap = abs(z - dd) * 2.0 * rfComp(H, a);
    let c = rfLook(i, bq, a, side);
    let w = (da * da * da * da + 0.01) * exp(-gap / 0.08) * (c.a + 0.05) + select(0.0, 1e-3, a == ba);
    acc += c.rgb * w; ws += w;
  }
  return vec4f(acc / max(ws, 1e-6), best);
}
`;
