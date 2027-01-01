import { clamp, sstep, mix, makeNoise } from './rand.js';

export const NX = 96,
  NY = 32,
  NZ = 96,
  CELL = 0.6,
  KEYDT = 0.2,
  VMAX = 24,
  DMAX = 14;
const f = (x) => (+x).toFixed(4);
const N = NX * NY * NZ,
  H = N / 8;
export const KEYW = N / 4,
  MOW = H * 2,
  TILES = 21;

export function episodes(bursts, dur) {
  const eps = [];
  for (const b of [...bursts.filter((b) => b.kind !== 'debris'), ...bursts.filter((b) => b.kind === 'debris')]) {
    if (b.kind === 'debris') {
      const e = eps.find(
        (e) => b.t >= e.t0 && b.t - e.end < 2.5 && Math.hypot(b.p[0] - e.c[0], b.p[1] - e.c[1], b.p[2] - e.c[2]) < 26,
      );
      if (e) {
        e.list.push(b);
        b.w = 0.02;
        e.w += 0.02;
      }
      continue;
    }
    let e = eps.find(
      (e) => b.t - e.end < 3.5 && b.t - e.t0 < 6 && Math.hypot(b.p[0] - e.c[0], b.p[1] - e.c[1], b.p[2] - e.c[2]) < 32,
    );
    if (!e) eps.push((e = { t0: b.t, end: b.t, c: b.p.slice(), list: [], w: 0 }));
    e.list.push(b);
    e.end = Math.max(e.end, b.t);
    const w = b.kind === 'stroke' ? 2 * b.s : b.kind === 'contact' ? 0.3 * b.s : 0.05;
    b.w = w;
    e.w += w;
  }
  return eps
    .filter((e) => e.w > 0.2)
    .sort((a, b) => b.w - a.w)
    .slice(0, 3)
    .sort((a, b) => a.t0 - b.t0)
    .map((e, i, all) => {
      const c = [0, 0, 0];
      for (const b of e.list) for (let k = 0; k < 3; k++) c[k] += (b.p[k] * b.w) / e.w;
      const feet = e.list.filter((b) => b.kind === 'contact');
      if (feet.length) c[1] = feet.reduce((s, b) => s + b.p[1], 0) / feet.length;
      e.c = c;
      e.t0 -= KEYDT * 0.5;
      const hard = hardOf(e.list),
        offs = e.list.filter((b) => b.what === 'pushoff');
      if (!hard.length && offs.length) {
        const l0 = Math.min(...offs.map((b) => b.t));
        e.list = e.list.filter((b) => b.t >= l0 - 0.05 || (b.kind === 'stroke' && b.t > l0 - 0.5));
        for (const b of e.list) if (b.kind === 'stroke') b.t = Math.max(b.t + CK.lauLate, l0 + CK.lauLate);
        for (const b of offs) b.t -= 0.1;
        e.t0 = l0 - 0.1 - KEYDT;
        e.end = Math.max(...e.list.filter((b) => b.kind !== 'debris').map((b) => b.t));
        e.w = e.list.reduce((s, b) => s + b.w, 0);
        for (let k = 0; k < 3; k++) e.c[k] = e.list.reduce((s, b) => s + (b.p[k] * b.w) / e.w, 0);
        e.c[1] = offs.reduce((s, b) => s + b.p[1], 0) / offs.length;
      }
      if (hard.length) {
        e.hit = Math.min(...hard.map((b) => b.t));
        e.t0 = e.hit - KEYDT * Math.max(1, Math.ceil((e.hit - e.t0) / KEYDT - 1e-6));
        let pre = 0;
        for (const b of e.list)
          if (b.kind === 'stroke' && !b.pre && e.hit - b.t < 2)
            pre = Math.max(pre, b.s * sstep(0.3, -0.15, b.t - e.hit));
        e.gap = 1 - 0.4 * pre;
      } else if (offs.length) {
        const l0 = Math.min(...offs.map((b) => b.t)),
          w0 = e.list.filter((b) => b.kind === 'stroke' && b.t >= l0 - 0.5 && b.t - l0 < 1.5).map((b) => b.t);
        e.off = w0.length ? Math.max(l0, Math.min(...w0)) : l0;
      }
      let span = Math.min(8, e.end - e.t0 + 2.6);
      if (e.off !== undefined) span = Math.min(span, e.off + CK.far2 + 0.2 - e.t0);
      if (all[i + 1]) span = Math.min(span, all[i + 1].t0 - KEYDT - e.t0);
      span = Math.min(span, dur + 0.4 - e.t0);
      e.keys = Math.max(4, Math.ceil(span / KEYDT) + 1);
      e.span = (e.keys - 1) * KEYDT;
      if (e.off !== undefined) e.clear = Math.min(CK.far2, Math.max(2.2, e.t0 + e.span - e.off));
      e.list = e.list.sort((a, b) => b.w - a.w).slice(0, 24);
      return e;
    });
}

const HEAD = /* wgsl */ `
const D = vec3i(${NX}, ${NY}, ${NZ}); const DF = vec3f(${NX}, ${NY}, ${NZ}); const HC = ${f(CELL)};
@in smp sLin; @in smp sRep;
struct Step { a: vec4f, w: vec4f, n: vec4f, b: vec4f, f: vec4f }; @in ro stp: Step;
struct Src { p: vec4f, v: vec4f, k: vec4f, m: vec4f }; @in ro src: array<Src, 24>;
@in tex G;
fn ix(c: vec3i) -> i32 { let q = clamp(c, vec3i(0), D - 1); return (q.z * D.y + q.y) * D.x + q.x; }
fn outside(c: vec3i) -> bool { return any(c >= D); }

fn gnd(c: vec3i) -> vec4f { return textureLoad(G, clamp(c.xz, vec2i(0), D.xz - 1), 0); }
fn solid(c: vec3i) -> bool {
  if any(c < vec3i(0)) { return c.y < 0; } if any(c >= D) { return false; } return (f32(c.y) + 0.5) * HC < gnd(c).x;
}
`;
const K =
  '@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid: vec3u) { let c = vec3i(gid); if outside(c) { return; } let x = vec3f(c) + 0.5;\n';
const VEL =
  '@in tex3 V; fn vel(q: vec3f) -> vec3f { return textureSampleLevel(V, sLin, q / DF, 0.0).xyz; }\nfn lv(c: vec3i) -> vec3f { return textureLoad(V, clamp(c, vec3i(0), D - 1), 0).xyz; }\n';

export const DUST_SIM_TUNE = {
  headLand: 2.4,
  headLaunch: 2.7,
  hitHead: 1.9,
  kickHead: 1.6,
  speed: 16,
  coast: 1.8,
  hitSpeed: 16,
  hitTau: 0.5,
  lift: 0.22,
  roll: 0.9,
  buoy: 0.35,
  jetH: 1.1,
  sheet: 0.8,
  gaps: 0.25,
  ceiling: 5.5,
  fade: 0.7,
  amountLand: 1.2,
  amountLaunch: 1.0,
  linger: 1.2,
  debris: 0.8,
};

Object.assign(DUST_SIM_TUNE, {
  headLand: 3.0,
  headLaunch: 3.2,
  hitHead: 2.6,
  kickHead: 2.2,
  speed: 19,
  hitSpeed: 20,
  hitTau: 0.55,
  lift: 0.32,
  roll: 1.15,
  buoy: 0.5,
  gaps: 0.35,
  ceiling: 7.5,
  fade: 0.7,
  amountLand: 1.6,
  amountLaunch: 1.5,
  linger: 1.2,
  sheet: 0.8,
  debris: 1.2,
});

Object.assign(DUST_SIM_TUNE, {
  headLand: 2.3,
  headLaunch: 2.9,
  hitHead: 1.5,
  kickHead: 1.9,
  speed: 17,
  coast: 1.6,
  hitSpeed: 17,
  hitTau: 0.5,
  lift: 0.18,
  roll: 1.5,
  buoy: 0.25,
  jetH: 0.8,
  gaps: 0.8,
  ceiling: 8,
  fade: 0.55,
  amountLand: 1.5,
  amountLaunch: 1.7,
  linger: 1.0,
  sheet: 0.3,
  debris: 1.0,
});
Object.assign(DUST_SIM_TUNE, {
  headLand: 2.2,
  headLaunch: 3.0,
  hitHead: 1.6,
  lift: 0.1,
  gaps: 0.7,
  amountLand: 1.5,
  amountLaunch: 1.9,
  sheet: 0.35,
});
Object.assign(DUST_SIM_TUNE, { hitHead: 1.9, hitSpeed: 19, kickHead: 2.3, headLaunch: 3.2, lift: 0.14 });
Object.assign(DUST_SIM_TUNE, { headLand: 2.0, hitHead: 1.7 });
Object.assign(DUST_SIM_TUNE, { roll: 1.8, headLand: 2.1 });
Object.assign(DUST_SIM_TUNE, {
  headLand: 2.0,
  hitHead: 2.0,
  hitSpeed: 22,
  hitTau: 0.45,
  speed: 19,
  sheet: 0.6,
  gaps: 0.85,
  roll: 2.0,
});
Object.assign(DUST_SIM_TUNE, { hitHead: 1.8, hitSpeed: 20 });
Object.assign(DUST_SIM_TUNE, { hitHead: 1.9, roll: 2.3, lift: 0.2 });
Object.assign(DUST_SIM_TUNE, { headLand: 1.8, lift: 0.12, hitHead: 1.7 });

Object.assign(DUST_SIM_TUNE, {
  headLand: 1.6,
  headLaunch: 2.2,
  hitHead: 1.5,
  kickHead: 1.7,
  lift: 0.06,
  buoy: 0.1,
  ceiling: 5.5,
});

Object.assign(DUST_SIM_TUNE, {
  amountLaunch: 1.5,
  headLaunch: 2.4,
  kickHead: 1.6,
  linger: 1.5,
  debris: 0.7,
  amountLand: 1.4,
});
const DT = DUST_SIM_TUNE;
const CK = {
  vort: 3.0,
  drag: 0.45,
  turb: 3.0,
  buoy: 0.35,
  emit: 8,
  fade: 0.8,
  erode: 0.07,
  roll: 0.9,
  carry: 0.45,
  pat: 3.0,
  hk: 2.6,
  ck: 1.0,
  U: 15,
  tau: 1.0,
  r0: 4.0,
  jet: 2.2,
  dens: 1.0,
  up: 0.22,
  bias: 0.2,
  kickA: 1.7,
  landA: 1.3,
  thin: 0.5,
  away: 0.95,
  down: 0.58,
  coast: 1.5,
  sheet: 0.8,
  gone: 2.2,
  hitU: 14,
  hitTau: 0.4,
  hitR: 2.2,
  hitH: 1.4,
  hitRate: 2.5,
  far1: 1.0,
  far2: 3.4,
  clearL: 0.0,
  lauTau: 0.9,
  lauH: 1.0,
};
Object.assign(CK, {
  U: DT.speed,
  coast: DT.coast,
  hitU: DT.hitSpeed,
  hitTau: DT.hitTau,
  hitH: DT.hitHead,
  up: DT.lift,
  roll: DT.roll,
  buoy: DT.buoy,
  sheet: DT.sheet,
  fade: DT.fade,
  away: DT.amountLaunch,
  down: DT.amountLand,
});
Object.assign(CK, {
  r0: 6.0,
  jet: 1.0,
  bias: 0.55,
  gone: 0.7,
  carry: 0.8,
  turb: 2.2,
  vort: 3.6,
  hitR: 1.8,
  landA: 1.1,
  kickA: 1.6,
  hitRate: 5,
  far2: 3.8,
  lauTau: 0.85,
});
Object.assign(CK, { r0: 6.5, landA: 1.2 });

const gapOf = (b) => clamp(((b.from?.[1] ?? b.p[1] + 5) - b.p[1]) / Math.max(6, b.radius || 12), 0.15, 2);
const squeeze = (b) => clamp(Math.pow(gapOf(b) / 0.4, -0.28), 0.85, 1.2);
const coreOf = (b) => clamp(Math.pow(gapOf(b) / 0.4, -0.14), 0.9, 1.12);
Object.assign(CK, { landA: 1.6, kickA: 2.0, hitRate: 8, bias: 0.45 });
Object.assign(CK, { gone: 1.1, hitRate: 12, hitR: 2.4 });
Object.assign(CK, { gone: 1.5, landA: 1.4 });
Object.assign(CK, { landA: 1.9, hitRate: 16, hitR: 2.2, bias: 0.6 });
Object.assign(CK, { landA: 1.6, hitRate: 10 });
Object.assign(CK, { landA: 1.8, hitRate: 14 });
Object.assign(CK, {
  landA: 1.6,
  kickA: 1.5,
  lauTau: 0.75,
  lauU: 0.85,
  lauR: 4.5,
  lauBias: 0.6,
  lauLate: 0.05,
  far2: 3.4,
});
const isFall = (b) => b.kind === 'contact' && b.what !== 'pushoff' && b.what !== 'drag';

const hardOf = (list) => {
  const L = list.filter((b) => isFall(b) && !b.gentle);
  if (!L.length) return [];
  const top = Math.max(...L.map((b) => b.s));
  const t = Math.min(...L.filter((b) => b.s >= 0.7 * top).map((b) => b.t));
  return L.filter((b) => (b.t - t < 0.6 && b.s >= 0.5 * top) || (b.s >= 0.7 * top && b.t - t < 1.2));
};
async function kernels(comp) {
  const C = CK;
  const k = (n, s) => comp('dust-' + n, HEAD + s);
  const adv = k(
    'adv',
    VEL +
      `@in tex3 S; @in tex3 nz; @out tex3 OV: rgba16float; @out tex3 OS: rgba16float;` +
      K +
      `
  if solid(c) {

    let up = c + vec3i(0, 1, 0); var s = vec4f(0);
    if !solid(up) { s = textureLoad(S, clamp(up, vec3i(0), D - 1), 0); }
    textureStore(OV, c, vec4f(0)); textureStore(OS, c, s); return;
  }
  let dt = stp.a.x; let v0 = lv(c); let mid = vel(x - 0.5 * dt * v0);
  let q = x - dt * mid;
  var v = vel(q);

  let d0 = textureLoad(S, c, 0).x; let qs = x - dt * (mid - vec3f(0, mix(0.15, 1.3, smoothstep(0.3, 1.1, d0)) / HC, 0));
  var f1 = textureSampleLevel(S, sLin, qs / DF, 0.0);

  let back = textureSampleLevel(S, sLin, (qs + dt * (mid - vec3f(0, 0.5 / HC, 0))) / DF, 0.0).x;
  let b0 = vec3i(floor(qs - 0.5)); var lo = 9.0; var hi = 0.0;
  for (var k = 0; k < 8; k++) {
    let s8 = textureLoad(S, clamp(b0 + vec3i(k & 1, (k >> 1) & 1, k >> 2), vec3i(0), D - 1), 0).x; lo = min(lo, s8);
    hi = max(hi, s8);
  }
  f1.x = clamp(f1.x + 0.5 * (d0 - back), lo, hi);
  textureStore(OV, c, vec4f(v, 0)); textureStore(OS, c, f1);
}`,
  );
  const force = k(
    'force',
    VEL +
      `@in tex3 S; @in tex3 nz; @out tex3 OV: rgba16float; @out tex3 OS: rgba16float;` +
      K +
      `
  if solid(c) { textureStore(OV, c, vec4f(0)); textureStore(OS, c, textureLoad(S, c, 0)); return; }
  let dt = stp.a.x; let t = stp.a.y; let m = x * HC; let g = gnd(c); let h = m.y - g.x;
  var v = lv(c) * HC; let S0 = textureLoad(S, c, 0); var d = S0.x; var dsp = S0.yzw;

  var nw = vec3f(0); var w0 = vec3f(0);
  { var mag = array<f32, 7>();
    for (var i = 0; i < 7; i++) { var o = c; if i < 6 { o[i >> 1] += 1 - 2 * (i & 1); }
      let a = lv(o + vec3i(1, 0, 0)) - lv(o - vec3i(1, 0, 0)); let b = lv(o + vec3i(0, 1, 0)) - lv(o - vec3i(0, 1, 0));
      let e = lv(o + vec3i(0, 0, 1)) - lv(o - vec3i(0, 0, 1));
      let w = 0.5 * vec3f(b.z - e.y, e.x - a.z, a.y - b.x) * HC; mag[i] = length(w); w0 = w; }
    nw = vec3f(mag[0] - mag[1], mag[2] - mag[3], mag[4] - mag[5]); }
  let sp = length(v);
  var f_ = ${f(C.vort * 0.6)} * cross(nw / (length(nw) + 0.5), clamp(w0, vec3f(-6), vec3f(6)));
  let n1 = textureSampleLevel(nz, sRep, (m + vec3f(0, -t * 1.2, t * 0.8)) / 40.0 + 0.3, 0.0) - 0.5;
  let n2 = textureSampleLevel(nz, sRep, (m.zxy + vec3f(t * 2.0, 0, 0)) / 18.0, 0.0) - 0.5;
  let live = sat(sp / 8.0);
  f_ += (vec3f(n1.z, n1.w, n1.x) * 2.2 + vec3f(n2.w, n2.z, n2.x) * 1.6) * ${f(C.turb)} * (0.45 + live) * vec3f(1, 0.45 - 0.3 * sat(stp.w.w), 1);

  f_.y += ${f(C.buoy)} * sat(d * 1.5) * (1.0 - smoothstep(1.5, 4.5, h)) * (0.3 + 0.7 * live);
  v += f_ * dt; v.y -= max(v.y, 0.0) * min(stp.w.w * 2.0 * dt, 1.0);

  let amb = vec3f(stp.w.x, 0.0, stp.w.z) * (0.45 + 0.55 * smoothstep(0.0, 6.0, h));
  v = amb + (v - amb) * exp(-dt * (${f(C.drag)} * (1.0 - 0.3 * sat(stp.w.w)) + 0.45 * (1.0 - smoothstep(0.0, 1.0, h))));
  var scour = 0.0; var clr = 0.0; var snap = 0.0;

  let lau = stp.n.y;
  let gone = mix(smoothstep(3.0, 10.0, stp.f.w - g.x), 2.6 * smoothstep(1.5, 6.0, stp.f.w - g.x), lau);
  let ns = i32(stp.n.x);
  for (var i = 0; i < 24; i++) { if i >= ns { break; }
    let s = src[i]; let a = t - s.p.w; let D_ = s.k.x;
    if a < 0.0 || a > D_ * 4.0 + 1.5 { continue; }
    let R = s.k.y; let U = s.v.w; let rel = m.xz - s.p.xz; let r = length(rel) + 1e-3; let e = rel / r;
    let drop = max(s.p.y - g.x, 0.0);

    let hh = m.y - (g.x + max(drop - 1.5 - 0.08 * r, 0.0) * 0.92);
    if s.k.w < 0.0 {

      let v2 = normalize(s.v.xz + vec2f(1e-3, 0.0)); let al = dot(rel, v2); let ac = dot(rel, vec2f(-v2.y, v2.x));
      let go = 1.5 + 6.0 * min(a, D_ * 0.6);
      let sh = exp(-(((al - go * 0.5) * (al - go * 0.5) / ((go * 0.6 + 1.0) * (go * 0.6 + 1.0)))) - ac * ac / (R * R * 0.7)) * (1.0 - smoothstep(1.0, 3.0, h));
      let on = smoothstep(0.0, 0.2, a) * (1.0 - smoothstep(D_ * 0.4, D_, a));
      if sh * on < 0.02 { continue; }
      v = mix(v, vec3f(v2.x * 4.0, -2.5, v2.y * 4.0) + n1.zwx * 2.0, sat(sh * on * dt * 6.0));
      scour = max(scour, s.v.y * sh * on * (1.0 - smoothstep(0.6, 1.8, h)) * (1.0 - smoothstep(3.0, 5.0, s.p.y - g.x)) * (0.4 + 1.2 * sat((g.z - 0.5) * 3.0 + 0.5)) * min(g.y * 1.5, 1.0));
      continue;
    }
    if r > R * 6.0 || m.y < s.p.y - 12.0 { continue; }
    let lobe = textureSampleLevel(nz, sRep, vec3f(e * 0.16 + s.m.xy, s.m.z + a * 0.03), 0.0);
    let lb = textureSampleLevel(nz, sRep, vec3f(e * 0.45 + s.m.yx, s.m.z + 0.5), 0.0).x - 0.5;
    let l1 = clamp((lobe.z - 0.5) * 3.5, -1.0, 1.0); let l2 = clamp((lobe.w - 0.5) * 3.5, -1.0, 1.0);
    let loose = g.y * (1.0 - smoothstep(1.5, 4.0, drop));
    let tau = s.k.z; let ex = exp(-a / tau);
    let push = 1.0 + dot(e, s.v.xz);
    if s.k.w > 0.5 {

      let ang = atan2(e.y, e.x + 1e-4);
      let ph = s.m.x * 6.28;

      let lob = 0.7 * sin(ang * 2.0 + ph + l1 * 1.2) + 0.35 * sin(ang * 3.0 - ph * 1.7 + l2 * 1.5) + 0.2 * sin(ang * 7.0 + s.m.y * 6.28 + lb * 3.0);
      let reach = U * tau * (1.0 + 0.2 * l1 + 0.2 * lb + 0.12 * lob) * push;
      let rf = R + reach * (1.0 - ex) + ${f(C.coast)} * a;
      let uf = reach / tau * ex + ${f(C.coast)};
      let grow = 1.0 - exp(-a / (tau * 1.4));
      let hr = s.m.w * (0.6 + 0.6 * grow) * clamp(1.0 + 0.4 * lob + 0.4 * l2 + 0.6 * lb, 0.65, 1.4);
      let env = smoothstep(0.0, 0.1, a) * (1.0 - smoothstep(D_ * 0.6, D_ * 1.6, a));
      let held = smoothstep(0.0, 0.08, a) * (1.0 - smoothstep(tau * 2.0, tau * 4.0, a));

      let jh = ${f(DT.jetH)} + 0.09 * r;
      let behind = 1.0 - smoothstep(rf - hr * 0.5, rf + hr * 0.5, r);
      let xi = max(hh, 0.05) / (0.23 * jh * 2.5); let wj = pow(xi, 0.35) * exp(0.35 * (1.0 - xi));
      let prof = max(exp(-max(hh, 0.0) / (jh * 1.4)), wj);
      let decay = pow(max(r / R, 1.0), -1.15);
      let uj = (uf * (0.9 + 0.5 * smoothstep(0.0, rf, r)) + U * 0.35 * env * decay) * smoothstep(0.5, R, r) * (0.6 + 0.5 * wj);

      let hc = vec2f((r - (rf - hr * 0.4)) / 2.0, hh - hr * 0.8) / hr;
      let q2 = dot(hc, hc);
      let head = exp(-q2 * 0.55);
      let spin = (uf * 0.9 + 2.6) * ${f(C.roll)} * (1.0 - 0.55 * smoothstep(tau, tau * 4.0, a));
      let lo = (1.0 - exp(-q2 * 1.6)) / max(q2, 0.05) * 0.9;
      let rad = mix(uj, uf * 1.02 - spin * lo * hc.y, sat(head * 1.4));
      let spill = min(max(drop - 3.0, 0.0) * 0.3, max(hh, 0.0) * 0.5);

      let sc2 = (hc - vec2f(1.25, -0.45)) / 0.55; let sec = exp(-dot(sc2, sc2)) * 0.3 * smoothstep(0.2, 0.8, a);
      let vert = spin * (lo * hc.x * 0.7 + ${f(C.up)}) * head - spill - spin * sec * sc2.x + spin * 0.12 * sec;
      var tv = vec3f(e.x * (rad + spin * sec * sc2.y), vert, e.y * (rad + spin * sec * sc2.y));
      let colm = (1.0 - smoothstep(0.3 * R, 0.9 * R, r)) * smoothstep(1.0, 4.0, hh) * env;
      tv = mix(tv, vec3f(e.x * 6.0, -U * 0.5, e.y * 6.0), colm);
      let wt = sat(max(behind * (prof * 1.4 + 0.5 * smoothstep(hr * 3.0, hr, hh) * smoothstep(R * 0.5, rf, r)), head * 2.0)) * held;
      v = mix(v, tv + amb * 0.4 + (n1.zwx * 2.0 + n2.wxz * 1.3), sat(max(wt, colm) * dt * 14.0));

      let lane = 0.5 + 0.3 * sin(ang * 11.0 + l1 * 2.5 + ph) + 0.2 * sin(ang * 17.0 + s.m.y * 6.28 + l2 * 2.0);
      let fingers = mix(0.8, smoothstep(0.45, 0.8, lane + lb * 0.8), ${f(DT.gaps)} * (1.0 - 0.5 * lau));
      let mass = mix(mix(0.45, 0.75, lau), 1.25 - 0.1 * lau, smoothstep(-0.5, 0.5, lob + 0.4 * l2 + 0.4 * lb));
      let clump = sat((g.z - 0.5) * ${f(C.pat)} + 0.6);
      let ring = smoothstep(R * (0.45 - 0.3 * lau), R * (0.95 - 0.25 * lau), r);

      let shell = exp(-(q2 - 0.45) * (q2 - 0.45) * 3.0) * (0.35 + 0.65 * smoothstep(-0.8, 0.3, hc.x + 0.8 * hc.y));
      let atHead = max(shell * 1.1, exp(-q2 * 1.2) * (0.6 + 0.35 * lau));
      let tailD = max(rf - hr * 0.4 - r, 0.0);
      let wedge = exp(-tailD / (hr * (3.0 + 2.0 * lau))) * (1.0 - smoothstep(hr * 0.2, hr * (0.4 + 0.9 * exp(-tailD / hr)), hh)) * step(r, rf);
      let hj = mix(h, hh, step(1.5, drop));
      let layer = 1.0 - smoothstep(jh * 0.6, jh * 1.6, hj);
      let face = 1.0 - smoothstep(rf - hr * 0.2, rf + hr * 0.6, r);
      let life = smoothstep(0.0, 0.08, a) * (1.0 - smoothstep(tau * 0.6, tau * 1.6, a));

      let fed = max(loose, 0.75 * (1.0 - lau) * (1.0 - smoothstep(4.0, 12.0, drop)) * smoothstep(0.1, 0.4, a));

      let ust = 0.07 * max(uj, 0.0); let flux = sat((ust * ust - 0.09) / 0.8);
      let sheet = ${f(C.sheet)} * max(env, 0.5 * held) * flux * fingers * layer * (1.0 - smoothstep(R * 1.5, R * 3.5, r)) * loose;
      let src_ = max(max(sheet, wedge * mix(0.3 + 0.35 * lau, 1.0, fingers) * mass * fed * 0.9), atHead * mass * fed * (1.4 - 0.2 * lau));
      scour = max(scour, s.v.y * mix(clamp(push, 0.5, 1.5), clamp(1.0 + 1.3 * (push - 1.0), 0.2, 1.6), lau) * (0.6 + 0.4 * clump) * ring * src_ * face * life);

      clr = max(clr, (1.0 - smoothstep(rf - hr * 5.0, rf - hr * 3.0, r)) * held * (1.0 - smoothstep(hr * 2.0, hr * 3.5, hh)) * (0.45 - 0.35 * lau));
      continue;
    }

    let hit = step(0.3, s.k.w);
    let reach = U * tau * (1.0 + 0.35 * l1 + 0.5 * hit * lb) * push;
    let rf = R * (0.8 + 0.6 * hit) + reach * (1.0 - ex); let uf = reach / tau * ex;
    let hr = s.m.w * (0.6 + 0.6 * (1.0 - exp(-a / (tau * 2.0)))) * (1.0 + 0.45 * l2 + 0.6 * hit * lb);
    let inside_ = 1.0 - smoothstep(rf - hr * 0.2, rf + hr * 0.8, r);
    let hc = vec2f((r - (rf - hr * 0.3)) / 1.5, hh - hr * 0.8) / hr;
    let head = exp(-dot(hc, hc));
    let spin = (uf * 0.8 + 1.2) * (1.0 - smoothstep(tau, tau * 4.0, a));
    let rad = uf * max(inside_, head) - spin * 0.9 * head * clamp(hc.y, -1.2, 1.2);
    let tv = vec3f(e.x * rad, spin * head * (clamp(hc.x, -1.2, 1.2) + ${f(DT.lift * 1.6)}), e.y * rad);
    let wt = sat(head * 1.6 + inside_ * exp(-max(hh, 0.0) / hr)) * smoothstep(0.0, 0.06 - 0.06 * hit + 0.01, a) * (1.0 - smoothstep(tau * 1.5, tau * 3.5, a));
    v = mix(v, tv + amb * 0.4, sat(wt * dt * 12.0));
    let lane = 0.5 + 0.5 * sin(atan2(e.y, e.x + 1e-4) * 7.0 + l1 * 2.0 + s.m.x * 6.28);
    let clump = sat((g.z - 0.5) * 1.5 + 0.8 + 0.2 * hit + l2 * 0.4) * mix(1.0, 0.15 + 0.85 * smoothstep(0.25, 0.7, lane + lb), ${f(DT.gaps * 0.8)});
    let curtain = max(head * 1.6, inside_ * (0.35 + 0.5 * hit * (1.0 - smoothstep(0.1, 0.4, a))) * (1.0 - smoothstep(hr * 0.3, hr * 1.1, hh)));
    let em = s.v.y * g.y * mix(1.0, loose, lau) * clump * curtain * smoothstep(R * 0.4, R * 1.0, r) * (0.4 + 0.5 * hit + 0.6 * smoothstep(0.0, 0.08, a)) * (1.0 - smoothstep(tau * 0.5, tau * 1.4, a));
    scour = max(scour, em); snap = max(snap, em * hit * sat((s.k.w - 0.31) / 0.1));
  }
  d = max(d, mix(d, ${f(C.dens)} * min(scour * 1.3, 1.4), sat((0.3 * step(0.02, scour) + scour + snap * ${f(C.hitRate)}) * dt * ${f(C.emit)} * 2.0)));
  let e2 = min(min(m.x, DF.x * HC - m.x), min(m.z, DF.z * HC - m.z));
  let edge = min(smoothstep(1.0, 7.0, e2), min(smoothstep(0.5, 4.0, DF.y * HC - m.y), smoothstep(0.5, 4.0, m.y)));
  let low_ = 1.0 - smoothstep(1.5, 4.0, m.y);

  let bq = m.xz - stp.b.xz; let ba = dot(bq, stp.f.xy) / 6.5; let bb = dot(bq, vec2f(-stp.f.y, stp.f.x)) / 4.5;
  let body = stp.b.w * (1.0 - smoothstep(0.6, 1.6, ba * ba + bb * bb)) * smoothstep(0.2, 1.4, m.y - stp.b.y);

  let brk = 0.7 + 0.9 * sat(n1.x * 2.5 + 0.5);
  let settle = stp.a.z * (0.6 + 0.8 * brk) + 1.3 * stp.w.w * smoothstep(2.5, 7.0, h + n1.w * 3.0) + 1.5 * smoothstep(${f(DT.ceiling)}, ${f(DT.ceiling + 3)}, m.y - (g.x + max(stp.f.w - g.x - 3.0, 0.0) * 0.9) + n1.w * 3.0);
  d = max(d - dt * ${f(C.erode)}, 0.0) * exp(-dt * (${f(C.fade)} * brk * (0.45 + 1.0 * stp.f.z) + (1.0 - edge) * 3.0 + settle + 1.2 * low_ + ${f(C.gone)} * gone + 4.0 * clr + ${f(C.thin * 4)} * body));

  dsp = clamp((dsp + (v - stp.w.xyz) * dt * ${f(C.carry)}) * exp(-dt / 1.3), vec3f(${f(-DMAX + 0.5)}), vec3f(${f(DMAX - 0.5)}));
  let l = length(v); if l > 22.0 { v *= 22.0 / l; }
  textureStore(OV, c, vec4f(v / HC, 0)); textureStore(OS, c, vec4f(d, dsp));
}`,
  );
  const div = k(
    'div',
    VEL +
      `@in rw dv: array<f32>; @in rw sol: array<f32>;` +
      K +
      `
  let i = ix(c); if solid(c) { sol[i] = 1.0; dv[i] = 0.0; return; } sol[i] = 0.0;
  var s = 0.0; for (var j = 0; j < 3; j++) { var o = vec3i(0); o[j] = 1; s += (lv(c + o)[j] - lv(c - o)[j]) * 0.5; } dv[i] = s; }`,
  );
  const PC = `fn nb(c: vec3i, c0: vec3i, p0: f32) -> f32 { if c.y < 0 { return p0; } if any(c < vec3i(0)) || any(c >= D) { return 0.0; } let i = ix(c); return select(pr[i], p0, sol[i] > 0.5); }\n`;
  const sor = (par) =>
    k(
      'sor' + par,
      `@in rw pr: array<f32>; @in ro dv: array<f32>; @in ro sol: array<f32>;` +
        PC +
        `
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let j = i32(gid.y); let z = i32(gid.z); let c = vec3i(i32(gid.x) * 2 + ((j + z + ${par}) & 1), j, z);
  if outside(c) { return; }
  let i = ix(c); if sol[i] > 0.5 { return; } let p = pr[i];
  let s = nb(c + vec3i(1, 0, 0), c, p) + nb(c - vec3i(1, 0, 0), c, p) + nb(c + vec3i(0, 1, 0), c, p) + nb(c - vec3i(0, 1, 0), c, p) + nb(c + vec3i(0, 0, 1), c, p) + nb(c - vec3i(0, 0, 1), c, p);
  pr[i] = mix(p, (s - dv[i]) / 6.0, 1.7); }`,
    );
  const proj = k(
    'proj',
    VEL +
      `@in ro pr: array<f32>; @in ro sol: array<f32>; @out tex3 OV: rgba16float;` +
      PC +
      K +
      `
  if sol[ix(c)] > 0.5 { textureStore(OV, c, vec4f(0)); return; } let p = pr[ix(c)]; var v = lv(c);
  for (var j = 0; j < 3; j++) { var o = vec3i(0); o[j] = 1; v[j] -= 0.5 * (nb(c + o, c, p) - nb(c - o, c, p)); }
  if solid(c - vec3i(0, 1, 0)) { v.y = max(v.y, 0.0); }
  textureStore(OV, c, vec4f(v, 0)); }`,
  );
  const clear = k(
    'clear',
    `@out tex3 OV: rgba16float; @out tex3 OS: rgba16float; @in rw pr: array<f32>;` +
      K +
      `
  pr[ix(c)] = 0.0; textureStore(OV, c, vec4f(stp.w.xyz / HC, 0) * select(1.0, 0.0, solid(c))); textureStore(OS, c, vec4f(0)); }`,
  );
  const save = comp(
    'dust-save',
    HEAD +
      `@in tex3 S; @in tex3 V; @in rw kd: array<u32>; @in rw km: array<u32>;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let key = u32(stp.a.w); let c = vec3i(gid);
  if all(c < vec3i(D.x / 4, D.y, D.z)) { var o = vec4f(0);
    for (var i = 0; i < 4; i++) { o[i] = textureLoad(S, vec3i(c.x * 4 + i, c.y, c.z), 0).x / 1.5; }
    kd[u32((c.z * D.y + c.y) * 64 + c.x)] = pack4x8unorm(sqrt(max(o, vec4f(0)))); }
  let E = D / 2;
  if all(c < E) { let q = (vec3f(c) + 0.5) / vec3f(E); let j = (key * ${H}u + u32((c.z * E.y + c.y) * E.x + c.x)) * 2u;

    var oc = 0.0;
    for (var i = 0; i < 27; i++) {
      let d3 = vec3f(f32(i % 3) - 1.0, f32((i / 3) % 3) - 1.0, f32(i / 9) - 1.0) * 3.5;
      oc = max(oc, textureSampleLevel(S, sLin, q + d3 / DF, 0.0).x);
    }
    km[j] = pack4x8unorm(vec4f(textureSampleLevel(V, sLin, q, 0.0).xyz * HC / ${f(VMAX)} * 0.5 + 0.5, select(0.0, 1.0, oc > 0.03)));
    km[j + 1u] = pack4x8unorm(vec4f(textureSampleLevel(S, sLin, q, 0.0).yzw / ${f(DMAX)} * 0.5 + 0.5, gnd(c * 2 + vec3i(1, 0, 1)).x / (DF.y * HC)));
    }
}`,
  );
  return Promise.all([adv, force, div, sor(0), sor(1), proj, clear, save]);
}

export async function bakeDust(E, eps, { ground, noise, phys, comp, seed }) {
  const g = E.g,
    Q = E.device.queue,
    W = E.W;
  let total = 0;
  for (const e of eps) {
    e.k0 = total;
    total += e.keys;
  }
  const rows = Math.max(1, Math.ceil(total / TILES)),
    cache = g.tex(NX * rows, NY, 'r8unorm', {
      d3: NZ * Math.max(2, Math.min(TILES, total)),
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    }),
    kd = g.sbo(64 * NY * NZ * 4),
    km = g.sbo(Math.max(1, total) * MOW * 4);
  if (!eps.length) {
    kd.destroy();
    return { cache, km };
  }
  const P = kernels(comp);
  const wl = Math.hypot(...(W.wind || [0.8, 0.6])) || 1,
    wind = [(W.wind?.[0] ?? 0.8) / wl, (W.wind?.[1] ?? 0.6) / wl];
  const SX = NX * CELL,
    SY = NY * CELL;
  for (const e of eps) {
    let wv = [wind[0] * 4, wind[1] * 4];
    const dr = phys?.drift?.([e.c[0], e.c[1] + 5, e.c[2]], Math.max(0, e.t0 - 6), Math.max(1, e.t0 - 2));
    if (dr && Math.hypot(dr[0], dr[2]) > 0.4) wv = [dr[0] / 4, dr[2] / 4];
    else if (phys?.wind) {
      let a = 0,
        b = 0;
      for (let i = 0; i < 6; i++) {
        const w = phys.wind([e.c[0], e.c[1] + 5, e.c[2]], e.t0 - 3 - i);
        a += w[0] / 6;
        b += w[2] / 6;
      }
      if (Math.hypot(a, b) > 0.1) wv = [a, b];
    }
    const ws = Math.hypot(...wv) || 1,
      amb = Math.min(2.0, ws * 0.4);
    e.wind = [(wv[0] / ws) * amb, 0, (wv[1] / ws) * amb];
    e.o = [e.c[0] - SX / 2, e.c[1] - 10, e.c[2] - SX / 2];
    const C = CK;
    const N2 = makeNoise(seed + e.k0 * 31 + 5),
      Gd = new Float32Array(NX * NZ * 4);
    const lift = Math.max(0, e.c[1] - ground(e.c[0], e.c[2]));
    e.snow = 0;
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const x = e.o[0] + (i + 0.5) * CELL,
          z = e.o[2] + (j + 0.5) * CELL,
          rx = x - e.c[0],
          rz = z - e.c[2],
          r = Math.hypot(rx, rz) || 1;
        let y = ground(x, z);
        if (lift > 4) y = Math.max(y, mix(y, e.c[1], sstep(16, 7, r)));
        const lava = W.sample ? W.sample('lava', x, z) : 0;
        Gd.set(
          [y - e.o[1], lava > 0.4 ? 0 : 1, clamp(0.5 + 0.7 * N2(x / 6, z / 6) + 0.4 * N2(x / 2.5 + 9, z / 2.5)), 0],
          (j * NX + i) * 4,
        );
      }
    for (const b of e.list)
      e.snow = Math.max(
        e.snow,
        b.snow || 0,
        W.sample && b.snow === undefined ? sstep(0.3, 0.65, W.sample('snow', b.p[0], b.p[2]) || 0) : 0,
      );
    e.G = Gd;
    const S = new Float32Array(24 * 16),
      kicks = e.list.filter((b) => b.what === 'pushoff');
    const landed = hardOf(e.list);
    const stance = landed.length ? landed : kicks.length ? [] : e.list.filter((b) => b.what === 'drag');
    if (stance.length) {
      const c = [0, 1, 2].map((k) => stance.reduce((q, b) => q + b.p[k], 0) / stance.length);
      let fw = e.list.find((b) => b.fwd)?.fwd;
      if (!fw) {
        const q = E.film?.path?.(e.t0)?.forward,
          l = q && Math.hypot(q[0], q[2]);
        fw = l ? [q[0] / l, q[2] / l] : [1, 0];
      }
      e.stance = { c, fw, t: Math.min(...stance.map((b) => b.t)) };
    }
    let main = null;
    e.rings = [];
    const anchor = landed.length ? landed : kicks;
    const ac = anchor.length ? [0, 1, 2].map((k) => anchor.reduce((q, b) => q + b.p[k], 0) / anchor.length) : null;
    e.list.forEach((b, i) => {
      const big = b.kind === 'stroke',
        kick = b.what === 'pushoff',
        deb = b.kind === 'debris';
      let [x, y, z] = b.p;
      if (big) {
        if (ac && Math.hypot(ac[0] - x, ac[2] - z) < 16 && Math.abs(ac[1] - y) < 5) {
          const k = b.pre ? 0.5 : 0.6;
          x = mix(x, ac[0], k);
          z = mix(z, ac[2], k);
          y = mix(y, ac[1], 0.7);
        }
        let top = y;
        for (let k = 0; k < 8; k++) {
          const yy = ground(x + Math.cos(k * 0.785) * 4, z + Math.sin(k * 0.785) * 4);
          if (yy < (b.from?.[1] ?? y + 8)) top = Math.max(top, yy);
        }
        top = Math.min(top, y + 2);
        y = Math.max(y, Math.min(top, e.c[1] + 0.5));
        if (!main || b.s > main.s) main = { b, s: b.s, p: [x, y, z] };
      }
      const sc = b.radius ? b.radius / 12 : 1,
        z_ = Math.sqrt(b.scale || 1);
      const launch = kicks.some((k) => b.t > k.t - 0.5 && b.t - k.t < 3),
        hit = landed.includes(b),
        soft = isFall(b) && !hit;
      const U = big
        ? (clamp((b.speed || 14) * 0.85, 11, 17) / 16) * C.U * squeeze(b) * (launch ? C.lauU : b.pre ? 0.75 : 1)
        : (deb ? 3 : kick ? 14 : hit ? mix(10, C.hitU, e.gap) : 6) * z_ * (0.6 + 0.5 * b.s);
      const R = big ? (launch ? C.lauR : C.r0) * sc * (b.pre ? 0.6 : 1) : (hit ? mix(1.6, C.hitR, e.gap) : 1.6) * z_,
        tau = big ? C.tau * (launch ? C.lauTau : 0.75) : kick ? 0.55 : hit ? C.hitTau : 0.4,
        D_ = big ? clamp(b.dur || 0.8, 0.5, 1.2) : deb ? clamp(b.dur || 0.6, 0.3, 1.5) : 0.3;
      const late =
        e.off !== undefined && big
          ? 1 - 0.6 * sstep(0.4, 1.4, b.t - e.off)
          : e.hit !== undefined && big
            ? 1 - 0.35 * sstep(0.8, 2.0, b.t - e.hit)
            : 1;
      const amt =
        (big
          ? (launch ? C.away : mix(DT.amountLand * 1.05, C.down, e.gap ?? 0)) *
            (0.5 + 0.5 * b.s) *
            late *
            (b.pre ? 0.8 : 1)
          : deb
            ? (b.slide ? 0.4 : 0.4) * DT.debris * b.s
            : (kick ? C.kickA : soft ? 0.6 : C.landA) * b.s) *
        mix(1, b.yield || 1, 0.5) *
        (0.8 + 0.2 * (b.share ?? 1));
      const slide = deb && b.slide && b.dir;
      let pu = slide ? 1 : (b.push || 0) * (big ? C.bias : 0.6),
        dir = b.dir;
      if (big && launch && b.fwd) {
        const dx = -b.fwd[0] * 0.75 + (b.dir?.[0] || 0) * 0.25,
          dz = -b.fwd[1] * 0.75 + (b.dir?.[1] || 0) * 0.25,
          dl = Math.hypot(dx, dz) || 1;
        dir = [dx / dl, dz / dl];
        pu = C.lauBias;
      }
      const hd = big
        ? (launch ? DT.headLaunch : DT.headLand) * sc * coreOf(b) * (0.75 + 0.25 * b.s)
        : C.ck * (kick ? DT.kickHead : deb ? 0.9 : hit ? C.hitH : 1.1) * z_;
      S.set(
        [
          x - e.o[0],
          y - e.o[1],
          z - e.o[2],
          b.t - e.t0,
          (dir?.[0] || 0) * pu,
          amt * (deb && e.off !== undefined ? 0.4 : 1),
          (dir?.[1] || 0) * pu,
          U,
          D_,
          R,
          tau,
          big ? 1 : slide ? -1 : hit ? 0.31 + 0.15 * e.gap : 0,
          (i * 0.37 + b.t) % 1,
          (i * 0.61) % 1,
          (b.t * 0.13) % 1,
          hd,
        ],
        i * 16,
      );
      if (big)
        e.rings.push({
          t: b.t,
          p: [x - e.o[0], y - e.o[1], z - e.o[2]],
          R,
          reach: U * tau,
          tau,
          coast: C.coast,
          hr: hd,
          roll: C.roll,
          s: b.s,
        });
    });
    e.rings.sort((a, b) => a.t - b.t);
    e.main = main && { p: main.p, t: e.hit !== undefined ? Math.min(e.hit, main.b.t) : main.b.t };
    if (e.off !== undefined) e.clearAt = e.off - e.t0;
    e.S = S;
  }
  const [adv, force, div, s0, s1, proj, clear, save] = await P;
  const T = () => g.tex(NX, NY, 'rgba16float', { d3: NZ });
  const V = [T(), T()],
    S = [T(), T()],
    dv = g.sbo(N * 4),
    pr = g.sbo(N * 4),
    sol = g.sbo(N * 4);
  const SUB = 3,
    dt = KEYDT / SUB,
    STEPS = Math.max(...eps.map((e) => e.keys - 1)) * SUB + 1,
    STR = 256;
  const sb = g.sbo(STEPS * STR),
    Gt = g.tex(NX, NZ, 'rgba32float'),
    src = g.sbo(24 * 64);
  const steps = Array.from({ length: STEPS }, (_, i) => ({ buffer: sb, offset: i * STR, size: 80 }));
  const base = { G: Gt, src, nz: noise, dv, pr, sol, kd, km };
  const run = (p, pi, b, a = NX / 4, bb = NY / 4, c = NZ / 4) => {
    p.setPipeline(pi.pipe);
    p.setBindGroup(0, b);
    p.dispatchWorkgroups(a, bb, c);
  };
  const adB = adv.bind({ ...base, stp: steps[0], V: V[0], S: S[0], OV: V[1], OS: S[1] });
  const dvB = div.bind({ ...base, V: V[0] }),
    a0 = s0.bind(base),
    a1 = s1.bind(base),
    pjB = proj.bind({ ...base, V: V[0], OV: V[1] });
  for (const e of eps) {
    const data = new Float32Array((STEPS * STR) / 4),
      n = (e.keys - 1) * SUB;
    for (let i = 0; i <= n; i++) {
      const t = i * dt;
      const st = e.stance,
        since = e.main ? t - (e.main.t - e.t0) : 1;
      data.set(
        [
          dt,
          t,
          2.0 * sstep(e.span - 1.4, e.span, t) +
            (e.clearAt !== undefined ? CK.clearL * sstep(CK.far1 - 0.2, CK.far1 + 0.5, t - e.clearAt) : 0),
          e.k0 + Math.floor(i / SUB),
          ...e.wind,
          e.clearAt !== undefined ? 0.15 * sstep(0.6, 1.6, t - e.clearAt) : 0,
          e.list.length,
          e.clearAt !== undefined ? 1 : 0,
          0,
          0,
          ...(st
            ? [st.c[0] - e.o[0], st.c[1] - e.o[1], st.c[2] - e.o[2], sstep(0.1, 0.5, t + e.t0 - st.t), ...st.fw]
            : [0, 0, 0, 0, 1, 0]),
          e.clearAt !== undefined
            ? 0.7 * sstep(1.2, 3.0, since)
            : sstep(0.6 + 0.3 * (e.gap ?? 0), 2.2 + 0.3 * (e.gap ?? 0), since) * (st ? DT.linger : 1),
          e.c[1] - e.o[1],
        ],
        (i * STR) / 4,
      );
    }
    Q.writeBuffer(sb, 0, data);
    Q.writeBuffer(src, 0, e.S);
    Q.writeTexture({ texture: Gt.t }, e.G, { bytesPerRow: NX * 16 }, [NX, NZ]);
    g.run((enc) => {
      const p = enc.beginComputePass();
      run(p, clear, clear.bind({ ...base, stp: steps[0], OV: V[0], OS: S[0] }));
      p.end();
    });
    for (let k = 0; k < e.keys; k++) {
      g.run((enc) => {
        for (let s = 0; s < SUB && k > 0; s++) {
          const i = (k - 1) * SUB + s,
            p = enc.beginComputePass();
          run(p, adv, adB);
          run(p, force, force.bind({ ...base, stp: steps[i], V: V[1], S: S[1], OV: V[0], OS: S[0] }));
          run(p, div, dvB);
          for (let it = 0; it < 8; it++) {
            run(p, s0, a0, NX / 8);
            run(p, s1, a1, NX / 8);
          }
          run(p, proj, pjB);
          p.end();
          enc.copyTextureToTexture({ texture: V[1].t }, { texture: V[0].t }, [NX, NY, NZ]);
        }
        const p = enc.beginComputePass();
        run(p, save, save.bind({ ...base, stp: steps[k * SUB], V: V[0], S: S[0] }), NX / 8, NY / 4, NZ / 4);
        p.end();
        const kk = e.k0 + k;
        enc.copyBufferToTexture(
          { buffer: kd, bytesPerRow: 256, rowsPerImage: NY },
          { texture: cache.t, origin: [Math.floor(kk / TILES) * NX, 0, (kk % TILES) * NZ] },
          [NX, NY, NZ],
        );
      });
      if (k % 6 === 5) await Q.onSubmittedWorkDone();
    }
    await Q.onSubmittedWorkDone();
    delete e.G;
    delete e.S;
  }
  for (const b of [...V, ...S, dv, pr, sol, sb, Gt, src, kd]) b.destroy();
  return { cache, km };
}
