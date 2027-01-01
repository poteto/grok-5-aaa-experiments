import { SWELL, LOOP } from './swell.js';
import { SHORE_LOOKUP } from './shore.js';
import { BANDS, GRID, WIND } from './seastate.js';
import { OPTICS } from '../../optics.js';
import { CYCLE_WGSL } from '../gale/cycle.js';
import { FOCUS_WGSL, focusCalls } from '../focus/group.js';

export const fl = (x) => {
  return (+x).toFixed(5);
};
export const LEVELS = [200, 600, 1800, 5760];
export const CLIP = 256;

export const SNAP = 80,
  AHEAD = 110;

const EXTRA = (() => {
  let s = 12345;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const wa = Math.atan2(0.34, 0.94),
    out = [];
  const groups = [
    [2, 6, 2.5],
    [3, 8, 1.8],
    [4, 6, 0.9],
    [5, 5, 0.6],
    [6, 4, 0.3],
    [8, 3, 0.18],
  ];
  for (const [n, cnt, a] of groups)
    for (let j = 0; j < cnt; j++) {
      const w = (2 * Math.PI * n) / LOOP,
        kk = ((w * w) / 9.81) * (0.88 + 0.24 * rnd());
      const ang = wa + ((j + rnd()) / cnt - 0.5) * (n < 4 ? 0.75 + 0.1 * n : 1.1 + 0.12 * n);
      const ea = ang + (rnd() - 0.5) * 3.0;
      out.push({
        dx: Math.cos(ang),
        dz: Math.sin(ang),
        k: kk,
        w,
        a: a * (0.7 + 0.6 * rnd()),
        q: 1.1,
        ex: Math.cos(ea),
        ez: Math.sin(ea),
        ek: kk / (n < 4 ? 3.4 : 2.2),
        ew: (2 * Math.PI) / LOOP,
        phase: rnd() * 6.283,
        ephase: rnd() * 6.283,
      });
    }
  return out;
})();
const ALL = [...SWELL, ...EXTRA],
  NA = ALL.length;
const KEEP0 = 0.85,
  KEEP1 = 0.7,
  ADD0 = 0.6,
  ADD1 = 0.85;
const varr = (L, f) => Math.sqrt(L.reduce((s, c) => s + 0.5 * (c.a * f(c)) ** 2 * (0.72 ** 2 + 0.36 ** 2 / 2), 0));
const W1 = (c) => c.k ** 0.75,
  W2 = (c) => (c.k > 0.1 ? c.k : 0);
const pair = (v) => `vec2f(${fl(v[0])}, ${fl(v[1])})`;

const weight = (c, i) => (i < 16 ? KEEP1 + 0.2 : ADD1) * c.a * W1(c);
const ranked = ALL.map((c, i) => [weight(c, i), i]).sort((a, b) => b[0] - a[0]);
const smallRanked = ALL.map((c, i) => [(i < 16 ? KEEP1 + 0.2 : ADD1) * c.a * W2(c), i]).sort((a, b) => b[0] - a[0]);
const H1 = new Set(ranked.slice(0, 26).map((r) => r[1])),
  H2 = new Set(smallRanked.slice(0, 12).map((r) => r[1]));
const hv_ = (set, f) => [
  varr(
    ALL.filter((c, i) => i < 16 && set.has(i)),
    f,
  ) ** 2,
  varr(
    ALL.filter((c, i) => i >= 16 && set.has(i)),
    f,
  ) ** 2,
];

const GUIDES = (OPTICS.guideAt || []).slice(0, 4);
const guideSrc = GUIDES.map(([x, z, t], i) => {
  const [a, o, r = 130] = OPTICS.guides[i];
  return `  g = guideAdd(g, p, t, coast, vec4f(${fl(x)}, ${fl(z)}, ${fl(t + 0.3)}, ${fl(i * 1.7)}), vec3f(${fl(a)}, ${fl(o)}, ${fl(r)}));`;
}).join('\n');
const SW = /* wgsl */ `
const NW = ${NA};
fn heightK(m: vec4f) -> f32 { return m.w; }
fn approach(p: vec2f) -> f32 { return 1.0 - smoothstep(90.0, 260.0, length(p - vec2f(-10.0, 50.0))); }
fn mixAt(p: vec2f, coast: f32) -> vec4f {
  let o = smoothstep(45.0, 260.0, length(p));
  let calm = approach(p) * smoothstep(4.0, 32.0, coast);
  let off = smoothstep(4.0, 80.0, coast);
  return vec4f(mix(${KEEP0}, ${KEEP1}, o), mix(${ADD0}, ${ADD1}, o), 0.0 * calm, mix(0.84, 0.99, off));
}
fn mixN(m: vec4f, vv: vec2f) -> f32 { return inverseSqrt(dot(m.xy * m.xy, vv)); }
const V0 = ${pair([varr(SWELL, () => 1) ** 2, varr(EXTRA, () => 1) ** 2])};
const V1 = ${pair(hv_(H1, W1))};
const V2 = ${pair(hv_(H2, W2))};
`;

export const GUIDE =
  /* wgsl */ `
struct Guide { h: f32, s: vec2f, vy: f32, env: f32, face: f32, lip: f32, back: f32, k: f32, rush: f32 };
fn guideProf(u: f32, wf: f32) -> f32 {
  let wb = 46.0;
  let w = select(wb, wf, u > 0.0);
  let q = u / w;
  let crest = exp(-q * q * select(1.0, 1.25, u > 0.0));
  let tq = (u - wf * 1.9) / (wf * 1.8);
  return crest - 0.42 * exp(-tq * tq) ;
}
fn guideAdd(g0: Guide, p: vec2f, t: f32, coast: f32, q: vec4f, amp: vec3f) -> Guide {
  var g = g0;
  var tau = t - q.z; tau = tau - 24.0 * floor((tau + 12.0) / 24.0);
  let life = smoothstep(-11.5, -7.0, tau) * (1.0 - smoothstep(1.0, 5.0, tau));
  if (life <= 0.0) { return g; }
  let r = p - q.xy;
  let al = dot(r, WIND); let ac = dot(r, ACROSS) - amp.y;
  if (abs(ac) > 260.0) { return g; }
  let c = 13.0;
  let bendA = 11.0 * sin(ac * 0.027 + q.w) + 5.0 * sin(ac * 0.061 + 2.0 * q.w + 1.0) + 0.0016 * ac * ac;
  let u = al + bendA - c * tau;
  if (u > 200.0 || u < -240.0) { return g; }
  let aq = ac / amp.z; let aq2 = aq * aq; let lat = exp(-aq2 * aq2);
  let spent = 1.0 - smoothstep(40.0, 150.0, al);
  let shoal = smoothstep(-130.0, -25.0, c * tau);
  let wf = mix(32.0, 22.0, shoal);
  let near = smoothstep(2.0, 55.0, coast);
  let K = life * lat * spent;
  let A = mix(6.0, 10.8, near) * mix(0.8, 1.1, shoal) * K * amp.x * (0.88 + 0.12 * sin(ac * 0.035 + q.w * 3.0));
  let f0 = guideProf(u, wf);
  let dh = A * (guideProf(u + 1.0, wf) - guideProf(u - 1.0, wf)) * 0.5;
  g.h += A * f0;
  g.s += WIND * dh;
  g.vy -= c * dh * 0.5;
  let eq = u / select(80.0, 70.0, u > 0.0);
  g.env = max(g.env, exp(-eq * eq * select(0.6, 1.0, u > 0.0)) * K);
  let vis = K * smoothstep(0.0, 30.0, coast);
  let face = select(0.0, 1.0 - smoothstep(wf * 0.9, wf * 2.2, u), u > -3.0) * smoothstep(-4.0, 1.0, u);
  let lq = (u - wf * 0.35) / (wf * 0.5);
  let lip = exp(-lq * lq) * mix(0.6, 1.0, shoal);
  let back = smoothstep(2.0, -4.0, u) * (1.0 - smoothstep(12.0, 60.0, -u)) * shoal;
  let kq = (u + 3.0 + 4.0 * sin(ac * 0.13 + q.w)) / (5.0 + 4.0 * (0.5 + 0.5 * sin(ac * 0.05 + q.w)));
  let part = 0.5 + 0.5 * sin(ac * 0.045 + q.w * 2.3 + 1.3 * sin(ac * 0.11 + q.w));
  let brkV = mix(0.25, 1.1, smoothstep(0.15, 0.8, part));
  let rq = (u + 12.0) / select(60.0, 26.0, u > -12.0);
  let arrive = smoothstep(-3.5, -1.0, tau) * (1.0 - smoothstep(1.0, 4.5, tau));
  let wrapR = 1.0 - smoothstep(10.0, 55.0, coast);
  let cq0 = ac / max(amp.z * 0.7, 1.0);
  g.rush = max(g.rush, arrive * K * wrapR * exp(-rq * rq) * exp(-cq0 * cq0));
  let cq1 = (u - 4.0) / 12.0;
  g.rush = max(g.rush, 0.6 * shoal * K * clamp(brkV - 0.25, 0.0, 1.0) * exp(-cq1 * cq1) * exp(-cq0 * cq0 * 2.5) * (1.0 - smoothstep(1.0, 3.0, tau)) * (1.0 - smoothstep(50.0, 110.0, coast)));
  g.face = max(g.face, face * vis * brkV);
  g.lip = max(g.lip, lip * vis * min(brkV, 1.0));
  g.back = max(g.back, back * vis);
  g.k = max(g.k, exp(-kq * kq) * vis * shoal * clamp(brkV - 0.2, 0.0, 1.0) * (1.0 - 0.6 * smoothstep(0.0, 2.0, tau)));
  return g;
}
fn guideAt(p: vec2f, t: f32, coast: f32) -> Guide {
  var g = Guide(0.0, vec2f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  if (max(abs(p.x), abs(p.y)) > 480.0) { return g; }
${guideSrc}
  return g;
}
` +
  FOCUS_WGSL +
  /* wgsl */ `
fn focusAt(p: vec2f, t: f32, coast: f32, S: vec4f, full: bool) -> Guide {
  var g = Guide(0.0, vec2f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  if (max(abs(p.x), abs(p.y)) > 480.0) { return g; }
${guideSrc
  .split('\n')
  .filter((_, i) => i !== 1)
  .join('\n')}
${focusCalls('S')}
  return g;
}
`;

export const WAVES = new Float32Array([
  ...ALL.flatMap((c) => [c.dx, c.dz, c.k, c.w]),
  ...ALL.flatMap((c) => [c.a, c.q, c.phase, c.ephase]),
  ...ALL.flatMap((c) => [c.ex, c.ez, c.ek, c.ew]),
  ...ALL.flatMap((c, i) => [H1.has(i) ? W1(c) : 0, H2.has(i) ? W2(c) : 0, Math.cos(c.w * 0.42), Math.sin(c.w * 0.42)]),
]);
const BASE_WAVES = ALL;
export const WAVE_V4 = 4 * NA;
export const COMMON = /* wgsl */ `
const WIND = vec2f(${fl(WIND[0])}, ${fl(WIND[1])});
const ACROSS = vec2f(${fl(-WIND[1])}, ${fl(WIND[0])});
const HSD = 3.9;
var<private> LV: array<f32, 4> = array<f32, 4>(${LEVELS.map(fl)});
var<private> BL: array<f32, 4> = array<f32, 4>(${BANDS.map((b) => fl(b.size))});
var<private> BR: array<vec2f, 4> = array<vec2f, 4>(${BANDS.map((b) => `vec2f(${fl(Math.cos(b.turn))}, ${fl(Math.sin(b.turn))})`)});
fn toB(p: vec2f, i: i32) -> vec2f { let r = BR[i]; return vec2f(r.x * p.x + r.y * p.y, r.x * p.y - r.y * p.x); }
fn fromB(p: vec2f, i: i32) -> vec2f { let r = BR[i]; return vec2f(r.x * p.x - r.y * p.y, r.y * p.x + r.x * p.y); }
fn bUV(p: vec2f, i: i32) -> vec2f { return toB(p, i) / BL[i] + ${fl(0.5 / GRID)}; }
fn bLod(sp: f32, i: i32) -> f32 { return max(log2(sp * ${GRID}.0 / BL[i]), 0.0); }
fn pHash(c: vec2f, s: u32) -> vec3f {
  let q = vec3u(vec2u(vec2i(c) + vec2i(65536)), s);
  var v = q * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v) / 4294967295.0;
}
fn aNoise(p: vec2f, s: u32) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(pHash(i, s).x, pHash(i + vec2f(1, 0), s).x, u.x), mix(pHash(i + vec2f(0, 1), s).x, pHash(i + vec2f(1, 1), s).x, u.x), u.y);
}
//
fn stokes(h: f32) -> vec2f {
  let u = clamp(h / HSD, -2.5, 2.5);
  //
  let x = max(abs(h) - 1.9 * HSD, 0.0); let k = exp(-x / 4.0);
  let cut = sign(h) * (4.0 * (1.0 - k) - x);
  return vec2f(0.07 * HSD * (u * u - 1.0) + cut, (1.0 + 0.1 * u) * k);
}
`;

export const BREAK =
  SW +
  /* wgsl */ `
fn siteGate(p: vec2f, t: f32) -> f32 {
  let q = vec2f(dot(p, WIND), dot(p, ACROSS));
  let a = t / ${LOOP}.0 * 6.2831853;
  let o = vec2f(cos(a), sin(a));
  let q2 = vec2f(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8);
  let n1 = aNoise(q / vec2f(55.0, 34.0) + o * 0.9, 11u);
  let n2 = aNoise(q2 / vec2f(230.0, 190.0) - o.yx * 0.6, 12u);
  let n3 = aNoise(q2.yx / vec2f(13.0, 17.0) + o.yx * 1.3, 13u);
  return (n1 - 0.5) * 2.4 + (n2 - 0.5) * 2.8 + (n3 - 0.5) * 0.7;
}
fn comb(p: vec2f, sp: f32) -> f32 {
  let q = vec2f(dot(p, WIND), dot(p, ACROSS));
  let w = (aNoise(q / 40.0, 31u) - 0.5) * 14.0;
  let a = aNoise(vec2f(q.x / 26.0, (q.y + w) / 9.0), 32u);
  let b = aNoise(vec2f(q.x / 60.0, (q.y + w) / 28.0) + 7.0, 33u);
  return mix(0.55 * a + 0.45 * b, b, smoothstep(4.0, 12.0, sp));
}
fn bend(p: vec2f) -> vec2f {
  return vec2f(sin(p.y * 0.043 + 1.7 * sin(p.x * 0.029)) + 0.6 * sin(dot(p, vec2f(0.071, -0.052))), cos(p.x * 0.039 + 1.5 * sin(p.y * 0.033)) + 0.6 * cos(dot(p, vec2f(-0.058, -0.067)))) * (1.5 + 3.5 * smoothstep(40.0, 200.0, length(p)));
}
const BRK0 = 1.9;
fn surfPocket(p: vec2f, t: f32) -> f32 {
  let an = t / 24.0 * 6.2831853; let orb = vec2f(cos(an), sin(an));
  let wq = vec2f(dot(p, WIND), dot(p, ACROSS));
  let n = aNoise(wq / vec2f(30.0, 19.0) + orb * 0.35, 21u) * 0.5 + aNoise(wq.yx / vec2f(11.0, 14.0) - orb.yx * 0.8, 22u) * 0.28 + aNoise(p / 95.0, 23u) * 0.22;
  return smoothstep(0.45, 0.6, n);
}
fn shoreBoost(sh: vec4f, pocket: f32) -> f32 { return (1.0 - smoothstep(0.0, 22.0, max(sh.x, 0.0))) * (0.2 + sh.w * sh.w) * (1.3 * pocket - 0.15); }
`;

const ACC = [0, 1, 2, 3]
  .map(
    (g) =>
      `{ ${[0, 1, 2, 3].map((j) => `let c${j} = q.x; q = vec2f(q.x * hh.z - q.y * hh.w, q.y * hh.z + q.x * hh.w);`).join(' ')} let c4 = vec4f(c0, c1, c2, c3); G[${g}] += c4 * w1; if (w2 > 0.0) { G[${g + 4}] += c4 * w2; } }`,
  )
  .join('\n');
export const CLIP_CODE =
  COMMON +
  GUIDE +
  BREAK +
  SHORE_LOOKUP +
  CYCLE_WGSL +
  /* wgsl */ `
fn cycLift(c: Cyc, y: f32, n: f32) -> f32 { return c.h * 1.4 + c.lift * clamp(c.level + n - y, 0.0, 11.0); }
@group(0) @binding(7) var<uniform> WV: array<vec4f, ${WAVE_V4}>;
struct CU { c: vec4f, tune: vec4f, fg: vec4f }; //
@group(0) @binding(0) var<uniform> cu: CU;
@group(0) @binding(1) var shoreT: texture_2d<f32>;
@group(0) @binding(2) var clp: sampler;
@group(0) @binding(3) var oA: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var oB: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(5) var oC: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(6) var oD: texture_storage_2d_array<rgba16float, write>;

const NLAG = 16;
fn lagAt(k: i32) -> f32 { return 0.42 * f32(k); }

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let l = i32(g.z);
  let t = cu.c.z;
  let half_ = LV[l];
  let sp = 2.0 * half_ / ${CLIP}.0;
  let p = cu.c.xy + ((vec2f(g.xy) + 0.5) / ${CLIP}.0 * 2.0 - 1.0) * half_;
  var d = vec3f(0.0); var v = vec3f(0.0); var sl = vec2f(0.0); var jac = vec3f(0.0);
  var G: array<vec4f, 8>;
  let pb = p + bend(p);
  let sh = shoreAt(p);
  let mx = mixAt(p, sh.x); let n1 = mixN(mx, V1); let n2 = mixN(mx, V2);
  var gd: Guide;
  //
  let fOn = select(0.0, 1.0, cu.c.w > 5.0);
  if (fOn > 0.0) { if (l < 3) { gd = focusAt(p, t, sh.x, cu.fg, true); } else { gd = Guide(0.0, vec2f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0); } } else { gd = guideAt(p, t, sh.x); gd.h *= cu.c.w; gd.s *= cu.c.w; gd.vy *= cu.c.w; }
  let share = 1.0 - mix(0.35, 0.6, fOn) * gd.env;
  let hn = HSD * heightK(mx) * mixN(mx, V0) * share;
  let chopK = mix(0.5, 0.6, smoothstep(6.0, 70.0, sh.x)) * (1.0 - 0.5 * gd.env);
  for (var i = 0; i < NW; i++) {
    let a = WV[i]; var b = WV[i + NW]; let c = WV[i + 2 * NW]; let hh = WV[i + 3 * NW];
    b.y *= chopK;
    let env = (0.72 + 0.36 * cos(c.z * dot(c.xy, p) - c.w * t + b.w)) * select(mx.y, mx.x, i < 16) * hn;
    let th = a.z * dot(a.xy, pb) - a.w * t + b.z;
    let co = cos(th); let si = sin(th);
    if (hh.x + hh.y > 0.0) {
      let e_ = b.x * env / hn * share;
      let w1 = e_ * hh.x * n1; let w2 = e_ * hh.y * n2;
      //
      var q = vec2f(co, si);
      ${ACC}
    }
    let A = b.x * env * (1.0 - smoothstep(1.0, 2.6, sp * a.z));
    let h = -a.xy * (b.y * A * si);
    d += vec3f(h.x, A * co, h.y);
    let vh = a.xy * (b.y * A * co * a.w);
    v += vec3f(vh.x, A * si * a.w, vh.y);
    sl -= a.xy * (A * a.z * si);
    jac += vec3f(a.x * a.x, a.y * a.y, a.x * a.y) * (-b.y * A * a.z * co);
  }
  let gpost = 0.7 * fOn;
  d.y += gd.h * (1.0 - gpost); v.y += gd.vy; sl += gd.s;
  let gpl = WIND * (0.8 * gd.h);
  v += vec3f(gpl.x * 0.5, 0.0, gpl.y * 0.5);
  //
  let leanK = mix(0.15, 0.3, smoothstep(4.0, 70.0, sh.x));
  let lh = 0.5 * (d.y + sqrt(d.y * d.y + 9.0)) - 1.5;
  let dl = leanK * 0.5 * (1.0 + d.y / sqrt(d.y * d.y + 9.0));
  d += vec3f(WIND.x, 0.0, WIND.y) * (leanK * lh);
  let sd_ = dot(sl, WIND) * dl;
  jac += vec3f(WIND.x * WIND.x, WIND.y * WIND.y, WIND.x * WIND.y) * sd_;
  var GU = 0.0 * gd.env;
  let dist = max(sh.x, 0.0);
  let near = exp(-dist / 16.0);
  let hold = mix(0.4, 1.0, smoothstep(-6.0, 14.0, sh.x));
  let gain = 1.0 + 0.15 * near * sh.w - 0.25 * near * (1.0 - sh.w);
  let st = stokes(d.y);
  //
  let lift = smoothstep(8.0, -4.0, sh.x) * (0.3 + 0.7 * sh.w) * (0.2 + 0.2 * max(d.y + 1.0, 0.0));
  var y = (d.y + st.x + gd.h * gpost) * gain + lift;
  // right at the masonry the crest tops out just over the parapet
  var wallK = 1.0 - smoothstep(2.0, 40.0, sh.x);
  if (fOn > 0.0) { wallK *= mix(1.0, 1.0 - smoothstep(60.0, 110.0, length(p - vec2f(0.0, 5.0))), gd.env); }
  if (y > 5.5) { let e5 = y - 5.5; y = 5.5 + mix(e5, e5 / (1.0 + e5 / 3.5), wallK); }
  //
  if (cu.tune.z > 0.0 && l < 2 && y < 2.5) {
    let mk = 1.0 - smoothstep(18.0, 55.0, length(p - vec2f(-28.0, 48.0)));
    let e6 = 2.5 - y; y = mix(y, 2.5 - e6 / (1.0 + e6 / 4.0), mk);
  }
  //
  var cy0 = Cyc(0.0, 0.0, 0.0, 0.0, 0.0); var cys = vec2f(0.0); var cyh = 0.0;
  if (cu.tune.z > 0.0 && l < 2) {
    cy0 = cycleAt(p, t, sh.x);
    if (cy0.lift > 0.0 || cy0.h != 0.0) {
      let n = (aNoise(p / 22.0, 61u) - 0.5) * 4.0 + 0.3 * y;
      cyh = cycLift(cy0, y, n) * cu.tune.z;
      let e = 3.0;
      let hx = cycLift(cycleAt(p + vec2f(e, 0.0), t, sh.x), y, n); let hz = cycLift(cycleAt(p + vec2f(0.0, e), t, sh.x), y, n);
      cys = (vec2f(hx, hz) * cu.tune.z - cyh) / e;
      y += cyh;
    }
  }

  let jxx = 1.0 + jac.x * hold; let jzz = 1.0 + jac.y * hold; let jxz = jac.z * hold;
  let J = jxx * jzz - jxz * jxz;
  var s = mix(vec2f(jzz * sl.x - jxz * sl.y, jxx * sl.y - jxz * sl.x) / max(J, 0.7), sl * 1.1, 0.6) * st.y * gain;
  let lim = min(length(sl) * 1.8 + 0.05, 1.0);
  if (length(s) > lim) { s *= lim / length(s); }
  s += cys;

  //
  var pocket = 0.0;
  if (dist < 90.0) { pocket = mix(surfPocket(p, t), mix(smoothstep(0.42, 0.6, 0.6 * aNoise(p / 60.0, 24u) + 0.4 * aNoise(p / 150.0, 25u)), 0.5, smoothstep(20.0, 45.0, sp)), smoothstep(4.0, 12.0, sp)); }
  let boost = shoreBoost(sh, pocket) - 0.25 * mx.z;
  let cb = comb(p, sp);
  let gate = siteGate(p, t) * cu.tune.y + cu.tune.x;
  var fresh = 0.0; var resid = 0.0; var plume = 0.0;
  let smallK = (0.2 + 0.6 * smoothstep(0.0, 0.9, gate)) * (1.0 - smoothstep(8.0, 30.0, sp));
  let smallG = (aNoise(vec2f(dot(p, WIND) / 30.0, dot(p, ACROSS) / 22.0), 41u) - 0.5) * 1.6 + cu.tune.x * 0.5;
  for (var k = 0; k < NLAG; k++) {
    let lag = lagAt(k);
    var gv = G[k / 4]; var gv2 = G[k / 4 + 4];
    let z = gv[k % 4] + GU * exp(-lag / 1.2); let z2 = gv2[k % 4];
    let o_ = 0.03 * lag;
    let small = smallK * smoothstep(2.1 - o_, 2.8 + 0.15 * lag - o_, z2 + 0.45 * z + smallG + 0.5 * gate);
    let b = max(smoothstep(BRK0 - o_, BRK0 - o_ + 0.9 + 0.1 * lag, z + gate + boost), small);
    let bt = b * (1.0 - smoothstep(8.0, 15.0, f32(k)));
    fresh = max(fresh, b * exp(-lag / 1.25));
    resid = max(resid, bt * exp(-lag / (2.8 + 5.5 * cb * cb)));
    plume = max(plume, bt * exp(-lag / 2.8) * smoothstep(0.0, 0.6, lag + 0.3));
  }
  //
  fresh = max(fresh, 0.65 * smoothstep(1.75, 2.7, G[0].x + GU * 0.7 + 0.6 * gate + 0.3 * (cb - 0.5)) * (1.0 - smoothstep(10.0, 30.0, sp)) * (1.0 - 0.5 * mx.z));
  //
  let clr = gd.env * smoothstep(2.0, 18.0, sh.x);
  let capN = smoothstep(0.3, 0.6, aNoise(vec2f(dot(p - WIND * 13.0 * t, ACROSS) / 16.0, t * 0.15), 51u));
  fresh = max(fresh * (1.0 - 0.6 * clr), max(gd.k * (0.35 + 0.7 * capN) + gd.back * 0.6 * capN, gd.rush * (0.4 + 0.6 * capN)));
  resid = max(resid * (1.0 - 0.6 * clr) * (1.0 - 0.8 * gd.face), max(gd.back * 0.9, gd.rush * 0.9));
  plume = max(plume, gd.rush * 0.7);
  plume *= 1.0 - 0.9 * clr;
  fresh = min(fresh, 1.0);
  //
  if (dist < 90.0) {
    let grow = 1.0 + 1.1 * smoothstep(3.0, 14.0, sp);
    let reach = (5.0 + 14.0 * sh.w) * grow * (0.45 + 0.9 * pocket);
    //
    let surge = smoothstep(-0.6, 1.2, max(G[0].z, G[1].z));
    let rally = exp(-max(dist - sp, 0.0) / reach) * pocket * (0.5 + 0.6 * sh.w) * (0.6 + 0.4 * cb + 0.35 * surge);
    let edge = max(dist - 0.7 * sp + 5.0 * (cb - 0.5), 0.0);
    fresh = max(fresh, 0.9 * (1.0 - smoothstep(1.0, (5.0 + 10.0 * sh.w) * grow, edge)) * smoothstep(0.3, 0.85, pocket) * smoothstep(0.25, 0.7, sh.w + 0.2 * d.y / HSD) * (0.6 + 0.5 * surge));
    resid = max(resid, clamp(rally, 0.0, 0.85) * smoothstep(0.12, 0.3, rally));
    plume = max(plume, clamp(rally * 0.7, 0.0, 0.6));
  }
  //
  if (fOn > 0.0) { cy0.foam = max(cy0.foam, gd.k * 1.3); cy0.cap = max(cy0.cap, gd.k * 1.3); }
  let cyf = saturate(cy0.foam * (0.55 + 0.9 * cb)) * cu.tune.w;
  fresh = max(fresh, min(cy0.cap * (0.4 + 0.8 * capN) * cu.tune.w, 1.0));
  resid = max(resid, cyf); plume = max(plume, cyf * 0.6);
  textureStore(oA, g.xy, l, vec4f(d.x * hold, y, d.z * hold, max(fresh, resid * 0.8)));
  textureStore(oB, g.xy, l, vec4f(s, J, d.y + gd.h * gpost * 0.7 + cyh * 0.6));
  textureStore(oC, g.xy, l, vec4f(v, gd.env));
  textureStore(oD, g.xy, l, vec4f(fresh, resid, plume, cyf));
}
`;

export const SAMPLE_INCLUDE = /* wgsl */ `
// #include shared
fn pcLvl(xz: vec2f) -> i32 {
  let r = abs(xz - oceanShared.extra.xy); let m = max(r.x, r.y);
  if (m < oceanShared.size.x - 3.0) { return 0; }
  if (m < oceanShared.size.y - 8.0) { return 1; }
  if (m < oceanShared.size.z - 20.0) { return 2; }
  return 3;
}
fn pcUV(xz: vec2f, l: i32) -> vec2f { var s = oceanShared.size; return (xz - oceanShared.extra.xy) / (2.0 * s[l]) + 0.5; }
fn oceanDisplaceAt(xz: vec2f) -> vec4f { let l = pcLvl(xz); return textureSampleLevel(oceanDisp, sampClamp, pcUV(xz, l), l, 0.0); }
fn oceanDerivAt(xz: vec2f) -> vec4f { let l = pcLvl(xz); return textureSampleLevel(oceanDeriv, sampClamp, pcUV(xz, l), l, 0.0); }
fn oceanHeightAt(xz: vec2f) -> f32 {
  let l = pcLvl(xz); var q = xz;
  for (var i = 0; i < 2; i++) { q = xz - textureSampleLevel(oceanDisp, sampClamp, pcUV(q, l), l, 0.0).xz; }
  return textureSampleLevel(oceanDisp, sampClamp, pcUV(q, l), l, 0.0).y;
}
fn oceanNormalAt(xz: vec2f) -> vec3f { let d = oceanDerivAt(xz); return normalize(vec3f(-d.x, 1.0, -d.y)); }
fn oceanFoamAt(xz: vec2f) -> f32 { return oceanDisplaceAt(xz).w; }
fn oceanVelocityAt(xz: vec2f) -> vec3f {
  let l = pcLvl(xz) + 4;
  return textureSampleLevel(oceanDisp, sampClamp, pcUV(xz, l - 4), l, 0.0).xyz;
}
`;

export function stageWaves(sites) {
  const ALL = BASE_WAVES.map((c) => ({ ...c }));
  const A = ALL.map((c, i) => c.a * (i < 16 ? KEEP0 : ADD0));
  const sd = Math.sqrt(A.reduce((s, a) => s + 0.5 * a * a * 0.58, 0)),
    norm = 0.9 / sd;
  const bendAt = (x, z) => [
    1.5 * (Math.sin(z * 0.043 + 1.7 * Math.sin(x * 0.029)) + 0.6 * Math.sin(x * 0.071 - z * 0.052)),
    1.5 * (Math.cos(x * 0.039 + 1.5 * Math.sin(z * 0.033)) + 0.6 * Math.cos(-x * 0.058 - z * 0.067)),
  ];
  const Q = [];
  for (const [x, z, t, lo = t - 3] of sites)
    for (const tt of [t, t - 0.8, t - 3.2, t + 3.0]) Q.push({ x, z, t: tt, b: bendAt(x, z) });
  for (const [x, z, t] of sites)
    for (const dt of [2.5, 4.5]) {
      const gx = x - WIND[0] * 14 * dt,
        gz = z - WIND[1] * 14 * dt;
      Q.push({ x: gx, z: gz, t: t - dt, b: bendAt(gx, gz) });
    }
  const val = (i, q, sh) => {
    const c = ALL[i];
    return (
      norm *
      A[i] *
      (0.72 + 0.36 * Math.cos(c.ek * (c.ex * q.x + c.ez * q.z) - c.ew * q.t + c.ephase)) *
      Math.cos(c.k * (c.dx * (q.x + q.b[0]) + c.dz * (q.z + q.b[1])) - c.w * q.t + c.phase + sh)
    );
  };
  const merit = (h) => {
    let s = 0;
    for (let j = 0; j < sites.length; j++) {
      const a = h[4 * j],
        m = h[4 * j + 1],
        b = h[4 * j + 2],
        c = h[4 * j + 3];
      s +=
        2.2 * Math.min(a, 1.6) -
        1.5 * Math.max(a - 2.0, 0) +
        0.5 * Math.min(m, 1.4) -
        0.7 * Math.max(b + 0.9, 0) -
        0.8 * Math.max(-1.7 - b, 0) -
        0.5 * Math.max(c - 0.4, 0);
    }
    for (let j = 4 * sites.length; j < h.length; j++) s += 0.4 * Math.min(h[j], 1.3);
    return s;
  };
  const h = Q.map((q) => ALL.reduce((s, c, i) => s + val(i, q, 0), 0));
  const order = A.map((a, i) => i)
    .sort((a, b) => A[b] - A[a])
    .slice(0, 36);
  for (let pass = 0; pass < 10; pass++)
    for (const i of order) {
      const base = Q.map((q, j) => h[j] - val(i, q, 0));
      let best = merit(h),
        bs = 0;
      for (let k = 1; k < 16; k++) {
        const sh = (k / 16) * 6.2832;
        const s = merit(Q.map((q, j) => base[j] + val(i, q, sh)));
        if (s > best + 1e-3) {
          best = s;
          bs = sh;
        }
      }
      if (bs) {
        Q.forEach((q, j) => {
          h[j] = base[j] + val(i, q, bs);
        });
        ALL[i].phase = (ALL[i].phase + bs) % 6.283185;
      }
    }
  const out = new Float32Array(WAVES);
  ALL.forEach((c, i) => {
    out[(NA + i) * 4 + 2] = c.phase;
  });
  return out;
}
