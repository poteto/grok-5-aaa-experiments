export const RIPPLE_LAMBDA = 0.36;
export const RIPPLE_ETA = 0.055;
export const WAVE = (() => {
  const x = 0.26,
    z = 1.0;
  const l = Math.hypot(x, z);
  return [x / l, z / l];
})();
export const CREST = 0.58;
export const PROFILE_MEAN = 0.4;
const TAU = Math.PI * 2;
const K = TAU / RIPPLE_LAMBDA;
const WX = WAVE[0],
  WZ = WAVE[1];

const WARP = [
  [0.85, 0.27, 0.08, 1.3],
  [0.95, 0.06, 0.36, 0.4],
  [0.4, 0.41, -0.37, 2.1],
  [0.34, -0.22, 0.83, 4.4],
  [0.13, 0.95, 1.6, 0.7],
  [0.06, -1.9, 2.9, 3.3],
];

const LU = 1.1,
  LV = 1.35;
const M00 = 1 / LU,
  M01 = 0.16,
  M10 = -0.13,
  M11 = 1 / LV;
const DET = M00 * M11 - M01 * M10;
const I00 = M11 / DET,
  I01 = -M01 / DET,
  I10 = -M10 / DET,
  I11 = M00 / DET;
const JIT = 5.0;
const KJIT = 0.6;
const ENV0 = 0.1,
  ENV1 = 0.75;
const G0 = 0.55,
  G1 = 1.1;

function hbits(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const b8 = (h, s) => ((h >>> s) & 255) / 255;

function warp(u, v) {
  let w = 0;
  for (let i = 0; i < WARP.length; i++) {
    const t = WARP[i];
    w += t[0] * Math.sin(t[1] * u + t[2] * v + t[3]);
  }
  return w;
}

function disorder(u, v, amp) {
  const r = 0.5 + 0.5 * Math.sin(u * 0.33 - v * 0.21 + 1.1) * Math.sin(v * 0.29 + u * 0.12 + 2.7);
  return 0.9 + 0.6 * r + 0.8 * (1 - Math.min(1, Math.max(0, amp)));
}

export function profile(ph) {
  let s = ph / TAU;
  s -= Math.floor(s);
  const tri = s < CREST ? s / CREST : (1 - s) / (1 - CREST);
  return tri * Math.sqrt(tri);
}

const R = { ph: 0, env: 0, gu: 0, gv: 0 };
function evalRipple(x, z, bend, amp) {
  const u = x * WX + z * WZ,
    v = -x * WZ + z * WX;
  const base = K * (u + warp(u, v) + bend);
  const dis = disorder(u, v, amp);
  const la = M00 * u + M01 * v,
    lb = M10 * u + M11 * v;
  const ia = Math.floor(la),
    ib = Math.floor(lb);
  let fa = la - ia,
    fb = lb - ib;
  const sa = fa * fa * (3 - 2 * fa),
    sb = fb * fb * (3 - 2 * fb);
  let re = 0,
    im = 0,
    gs = 0,
    ku = 0,
    kv = 0;
  for (let n = 0; n < 4; n++) {
    const i = n & 1,
      j = n >> 1;
    const w = (i ? sa : 1 - sa) * (j ? sb : 1 - sb);
    const h = hbits(ia + i, ib + j, 7);
    const ea = fa - i,
      eb = fb - j;
    const du = I00 * ea + I01 * eb,
      dv = I10 * ea + I11 * eb;
    const ju = (b8(h, 8) - 0.5) * KJIT * dis * K,
      jv = (b8(h, 16) - 0.5) * KJIT * dis * K;
    const ph = base + (b8(h, 0) - 0.5) * JIT * dis + ju * du + jv * dv;
    const g = w * (G0 + G1 * b8(h, 24));
    re += g * Math.cos(ph);
    im += g * Math.sin(ph);
    gs += g;
    ku += g * ju;
    kv += g * jv;
  }
  const e = Math.sqrt(re * re + im * im) / gs;
  let t = (e - ENV0) / (ENV1 - ENV0);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  R.ph = Math.atan2(im, re);
  R.env = t * t * (3 - 2 * t) * gs;
  R.gu = K + ku / gs;
  R.gv = kv / gs;
  return R;
}

export function rippleHeight(x, z, bend, amp = 1) {
  const r = evalRipple(x, z, bend, amp);
  return RIPPLE_ETA * (profile(r.ph) - PROFILE_MEAN) * r.env * amp;
}

const G = { ph: 0, env: 0, gx: 0, gz: 0 };
export function rippleInfo(x, z, bend, amp = 1) {
  const r = evalRipple(x, z, bend, amp);
  G.ph = r.ph;
  G.env = r.env;
  G.gx = r.gu * WX - r.gv * WZ;
  G.gz = r.gu * WZ + r.gv * WX;
  return G;
}

const MC = 0.95;
const MCX = 0.8253,
  MCZ = 0.5646;
export function moundHeight(x, z) {
  const a = (x * MCX - z * MCZ) / MC,
    b = (x * MCZ + z * MCX) / MC;
  const ia = Math.floor(a),
    ib = Math.floor(b),
    fa = a - ia,
    fb = b - ib;
  let sum = 0;
  for (let n = 0; n < 4; n++) {
    const i = n & 1,
      j = n >> 1;
    const h = hbits(ia + i, ib + j, 19);
    const sel = b8(h, 0);
    if (sel > 0.72) continue;
    const h2 = Math.imul(h ^ (h >>> 11), 0x2c1b3c6d) >>> 0;
    const s = b8(h, 24);
    const rad = 0.32 + 0.38 * s;
    const sk = (b8(h2, 24) - 0.5) * 0.8;
    const ex = ((1 + 0.6 * b8(h2, 8)) * (1 + Math.abs(sk))) / rad,
      ey = (1 + 0.6 * b8(h2, 16)) / rad;
    const da = fa - i - (b8(h, 8) - 0.5) * 0.6,
      db = fb - j - (b8(h, 16) - 0.5) * 0.6;
    const px = (da + sk * db) * ex,
      py = db * ey;
    const r2 = px * px + py * py;
    if (r2 >= 1) continue;
    const c = 1 - r2,
      c2 = c * c;
    const A = (rad * MC * (0.6 + 0.5 * b8(h2, 0))) / Math.sqrt(ex * ey * rad * rad);
    if (sel < 0.42) {
      const q = r2 < 0.05 ? 1 - r2 / 0.05 : 0;
      sum += A * (0.42 * c2 * (0.6 + 0.4 * c) - 0.1 * q * q);
    } else {
      sum += A * (-0.34 * c2 * c + 0.6 * c * c2 * r2);
    }
  }
  return sum;
}

const f = (v) => {
  const s = String(+(+v).toPrecision(7));
  return /[.e]/.test(s) ? s : s + '.0';
};

export const RIPPLE_WGSL = `
const RP_ETA = ${f(RIPPLE_ETA)};
const RP_K = ${f(K)};
const RP_WAVE = vec2f(${f(WX)}, ${f(WZ)});
const RP_CREST = ${f(CREST)};
const RP_MEAN = ${f(PROFILE_MEAN)};

fn rpBits(c: vec2i, s: u32) -> u32 {
  var h = (bitcast<u32>(c.x) * 0x27d4eb2du) ^ (bitcast<u32>(c.y) * 0x165667b1u) ^ (s * 0x9e3779b1u);
  h = (h ^ (h >> 15u)) * 0x85ebca6bu;
  h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
  return h ^ (h >> 16u);
}
fn rpUnpack(h: u32) -> vec4f { return vec4f((vec4u(h) >> vec4u(0u, 8u, 16u, 24u)) & vec4u(255u)) / 255.0; }
//
fn rpWarp(q: vec2f) -> vec3f {
  var r = vec3f(0.0);
${WARP.map(([a, fu, fv, p]) => `  { let t = dot(q, vec2f(${f(fu)}, ${f(fv)})) + ${f(p)}; r += ${f(a)} * vec3f(sin(t), vec2f(${f(fu)}, ${f(fv)}) * cos(t)); }`).join('\n')}
  return r;
}
//
fn rpProfile(ph: f32, w: f32) -> vec2f {
  let s = fract(ph / TAU);
  let up = s < RP_CREST;
  let tri = clamp(select((1.0 - s) / (1.0 - RP_CREST), s / RP_CREST, up), 0.0, 1.0);
  let dtri = select(-1.0 / (1.0 - RP_CREST), 1.0 / RP_CREST, up);
  let sq = sqrt(tri);
  let soft = smoothstep(0.0, max(w, 1e-4) * 1.5, abs(s - RP_CREST));
  return vec2f(tri * sq, 1.5 * sq * dtri * mix(0.35, 1.0, soft) / TAU);
}
struct RpField { ph: f32, env: f32, g: vec2f };   //
fn rpField(p: vec2f, bend: f32, bendG: vec2f, amp: f32) -> RpField {
  let tv = vec2f(-RP_WAVE.y, RP_WAVE.x);
  let q = vec2f(dot(p, RP_WAVE), dot(p, tv));
  let wp = rpWarp(q);
  let base = RP_K * (q.x + wp.x + bend);
  let reg = 0.5 + 0.5 * sin(q.x * 0.33 - q.y * 0.21 + 1.1) * sin(q.y * 0.29 + q.x * 0.12 + 2.7);
  let dis = 0.9 + 0.6 * reg + 0.8 * (1.0 - clamp(amp, 0.0, 1.0));
  let m0 = vec2f(${f(M00)}, ${f(M01)}); let m1 = vec2f(${f(M10)}, ${f(M11)});
  let l = vec2f(dot(m0, q), dot(m1, q));
  let fl = floor(l); let fr = l - fl; let c = vec2i(fl);
  let s = fr * fr * (3.0 - 2.0 * fr);
  let ds = 6.0 * fr * (1.0 - fr);
  let ga = ds.x * m0; let gb = ds.y * m1;
  var S = vec2f(0.0); var dRe = vec2f(0.0); var dIm = vec2f(0.0); var gs = 0.0;
  for (var n = 0; n < 4; n++) {
    let o = vec2i(n & 1, n >> 1); let off = vec2f(o);
    let wa = select(1.0 - s.x, s.x, o.x == 1); let wb = select(1.0 - s.y, s.y, o.y == 1);
    let hb = rpUnpack(rpBits(c + o, 7u));
    let e = fr - off;
    let d = vec2f(dot(vec2f(${f(I00)}, ${f(I01)}), e), dot(vec2f(${f(I10)}, ${f(I11)}), e));
    let jk = (hb.yz - 0.5) * (${f(KJIT)} * dis * RP_K);
    let ph = base + (hb.x - 0.5) * ${f(JIT)} * dis + dot(jk, d);
    let gain = ${f(G0)} + ${f(G1)} * hb.w;
    let g = wa * wb * gain;
    let dg = ((off.x * 2.0 - 1.0) * ga * wb + (off.y * 2.0 - 1.0) * gb * wa) * gain;
    let z = vec2f(cos(ph), sin(ph));
    S += g * z; gs += g;
    dRe += dg * z.x - g * z.y * jk;
    dIm += dg * z.y + g * z.x * jk;
  }
  let s2 = dot(S, S);
  var o: RpField;
  o.ph = select(0.0, atan2(S.y, S.x + 1e-20), s2 > 1e-12);
  o.env = smoothstep(${f(ENV0)}, ${f(ENV1)}, sqrt(s2) / gs) * gs;
  let dj = clamp((S.x * dIm - S.y * dRe) / max(s2, 1e-4), vec2f(-RP_K), vec2f(RP_K));
  let gq = vec2f(RP_K * (1.0 + wp.y), RP_K * wp.z) + dj;
  o.g = gq.x * RP_WAVE + gq.y * tv + RP_K * bendG;
  return o;
}
fn rpHeight(p: vec2f, bend: f32, amp: f32) -> f32 {
  let r = rpField(p, bend, vec2f(0.0), amp);
  return RP_ETA * (rpProfile(r.ph, 0.0).x - RP_MEAN) * r.env * amp;
}

//
fn rpMound(p: vec2f) -> vec4f {
  let ax = vec2f(${f(MCX)}, ${f(-MCZ)}); let bx = vec2f(${f(MCZ)}, ${f(MCX)});
  let l = vec2f(dot(p, ax), dot(p, bx)) / ${f(MC)};
  let fl = floor(l); let fr = l - fl; let c = vec2i(fl);
  var h = 0.0; var g = vec2f(0.0); var cov = 0.0;
  for (var n = 0; n < 4; n++) {
    let o = vec2i(n & 1, n >> 1);
    let bits = rpBits(c + o, 19u);
    let hb = rpUnpack(bits);
    if (hb.x > 0.72) { continue; }
    let hc = rpUnpack((bits ^ (bits >> 11u)) * 0x2c1b3c6du);
    let rad = 0.32 + 0.38 * hb.w;
    let sk = (hc.w - 0.5) * 0.8; let st = (1.0 + 0.6 * hc.yz) * vec2f(1.0 + abs(sk), 1.0); let el = st / rad;
    let d0 = fr - vec2f(o) - (hb.yz - 0.5) * 0.6;
    let d = vec2f(d0.x + sk * d0.y, d0.y) * el;
    let r2 = dot(d, d);
    if (r2 >= 1.0) { continue; }
    let cc = 1.0 - r2; let c2 = cc * cc;
    let A = rad * ${f(MC)} * (0.6 + 0.5 * hc.x) / sqrt(st.x * st.y);
    var dh: f32;
    if (hb.x < 0.42) {
      let q = max(1.0 - r2 / 0.05, 0.0);
      h += A * (0.42 * c2 * (0.6 + 0.4 * cc) - 0.1 * q * q);
      dh = A * (-0.504 * (cc + c2) + 4.0 * q);
      cov += c2;
    } else {
      h += A * (-0.34 * c2 * cc + 0.6 * cc * c2 * r2);
      dh = A * (1.02 * c2 + 0.6 * (cc * c2 - 3.0 * c2 * r2));
      cov -= c2;
    }
    let gd = dh * 2.0 * d * el / ${f(MC)};
    g += vec2f(gd.x, gd.y + sk * gd.x);
  }
  return vec4f(h, g.x * ax + g.y * bx, cov);
}
`;
