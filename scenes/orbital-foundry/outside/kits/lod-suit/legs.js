import * as __G from '../../../lib/l1gen.js';
import { print as __print } from '../../../lib/l1genh.js';
import * as __L1 from '../../../lib/l1snap.js';

import { trimPlan, trimField } from './x13fabric-trim.js';
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
const wrapC = (x, C) => x - C * Math.round(x / C);
const bell = (x) => Math.exp(-x * x);
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const noise = (x) => {
  const i = Math.floor(x),
    f = x - i,
    t = f * f * (3 - 2 * f);
  return (hash(i) * (1 - t) + hash(i + 1) * t) * 2 - 1;
};
const kink = (x) => {
  const i = Math.floor(x),
    f = x - i;
  return (hash(i) * (1 - f) + hash(i + 1) * f) * 2 - 1;
};
const h2 = (i, j, s) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function n2(x, y, per, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    a = fx * fx * (3 - 2 * fx),
    b = fy * fy * (3 - 2 * fy);
  const i0 = ((i % per) + per) % per,
    i1 = (i0 + 1) % per;
  return (
    ((h2(i0, j, s) * (1 - a) + h2(i1, j, s) * a) * (1 - b) + (h2(i0, j + 1, s) * (1 - a) + h2(i1, j + 1, s) * a) * b) *
      2 -
    1
  );
}
function rng(seed) {
  let s = (Math.imul(seed + 1, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const softLim = (x, m) => {
  const a = Math.abs(x),
    k = m * 0.6;
  if (a <= k) return x;
  const r = k + (m - k) * Math.tanh((a - k) / (m - k));
  return x < 0 ? -r : r;
};
function boxBlur(A, w, h, rx, ry = rx) {
  rx = Math.min(Math.round(rx), w - 1);
  ry = Math.min(Math.round(ry), h - 1);
  const a = Float32Array.from(A),
    b = new Float32Array(A.length),
    acc = new Float32Array(w);
  for (let p = 0; p < 2; p++) {
    if (rx > 0) {
      const inv = 1 / (2 * rx + 1);
      for (let o = 0; o < a.length; o += w) {
        let s = 0;
        for (let k = -rx; k <= rx; k++) s += a[o + (k < 0 ? k + w : k)];
        for (let k = 0, i = rx + 1, j = w - rx; k < w; k++) {
          b[o + k] = s * inv;
          s += a[o + i] - a[o + j];
          if (++i === w) i = 0;
          if (++j === w) j = 0;
        }
      }
    } else b.set(a);
    if (ry > 0) {
      const inv = 1 / (2 * ry + 1);
      acc.fill(0);
      for (let k = -ry; k <= ry; k++) {
        const o = (k < 0 ? 0 : k) * w;
        for (let x = 0; x < w; x++) acc[x] += b[o + x];
      }
      for (let y = 0; y < h; y++) {
        const o = y * w,
          i = Math.min(h - 1, y + ry + 1) * w,
          j = Math.max(0, y - ry) * w;
        for (let x = 0; x < w; x++) {
          a[o + x] = acc[x] * inv;
          acc[x] += b[i + x] - b[j + x];
        }
      }
    } else a.set(b);
  }
  return a;
}
/*                                                        */
function wideBlur(A, w, h, rx, ry) {
  const W = w >> 2,
    H = h >> 2,
    s = new Float32Array(W * H),
    o = new Float32Array(A.length);
  for (let y = 0; y < h; y++) {
    const r = (y >> 2) * W;
    for (let x = 0; x < w; x++) s[r + (x >> 2)] += A[y * w + x] * 0.0625;
  }
  const b = boxBlur(s, W, H, rx / 4, ry / 4);
  for (let y = 0; y < h; y++) {
    const fy = clamp((y - 1.5) / 4, 0, H - 1),
      y0 = fy | 0,
      ty = fy - y0,
      r0 = y0 * W,
      r1 = Math.min(H - 1, y0 + 1) * W;
    for (let x = 0; x < w; x++) {
      const fx = (x - 1.5) / 4 + W,
        x0 = fx | 0,
        tx = fx - x0,
        i0 = x0 % W,
        i1 = (x0 + 1) % W;
      o[y * w + x] =
        (b[r0 + i0] * (1 - tx) + b[r0 + i1] * tx) * (1 - ty) + (b[r1 + i0] * (1 - tx) + b[r1 + i1] * tx) * ty;
    }
  }
  return o;
}

export const LEGS = {
  shots: ['work', 'work-2', 'close'],
  budget: 170000,
  edges: [0.0045, 0.0055, 0.0068, 0.0085, 0.011],
  err: 0.33,
  far: 0.006,
  build: 0.0036,
  amp: 1.6,
  b: 1.2,
  hip: 1,
  knee: 1,
  cap: 1,
  shin: 1,
  ankle: 1,
  branch: 1,
  fine: 1,
  fineK: 1,
  steep: 1.7,
  grain: 0.4,
  lump: 0.003,
  mean: 0.7,
  cav: 1,
  seam: 1.5,
  tape: 0.0015,
  flap: 0.004,
  band: 0.003,
  hold: 0.45,
  geo: 0.8,
  shape: {},
  shade: {
    norm: 1.5,
    cav: 0.8,
    cast: 0.65,
    reach: 1.4,
    soft: 1.2,
    crease: 0.5,
    seam: 0.6,
    shade: 0.6,
    dir: 0.2,
    lift: 0.03,
    alb: 0.12,
    cap: 1.4,
  },
  gain: [1.25, 1.3, 1.6],
  light: {
    fnorm: 1.8,
    fcav: 1,
    fcast: 0.65,
    fdir: 0.5,
    freach: 1,
    fbias: 0.35,
    fcap: 1.0,
    flift: 0.04,
    froom: 0.5,
    fsoft: 1.5,
    fshadow: 'same',
    fsink: 0.003,
  },
  boots: ['work-2'],
};
/*                                                                                  */
export function legStrength(v) {
  const s = +(v ?? globalThis.__cfg?.formStrength ?? 1);
  return isFinite(s) ? clamp(s, 0, 2) : 1;
}
/*                                                                     */
const gainOf = (s) => (s <= 1 ? s : 1 + (s - 1) * 1.3);
export const legKey = (d, s) => `legs/${d.side ? 1 : 0}/${d.who ? 1 : 0}/${s}`;

function guardMark() {
  const Q = globalThis.GPUQueue?.prototype;
  if (!Q || Q.__legMark) return;
  const w0 = Q.writeBuffer;
  Q.__legMark = true;
  Q.writeBuffer = function (b, ...a) {
    if (a[1] instanceof ArrayBuffer && b.label === 'dense suit params') {
      const F = new Float32Array(a[1]);
      for (let o = 0; o + 45 <= F.length; o += 64)
        if (F[o + 30] === 2 && F[o + 40] === 0 && F[o + 44] >= 200 && F[o + 44] < 999) F[o + 40] = F[o + 44];
    }
    return w0.call(this, b, ...a);
  };
}
/*                                                                                                      */
function trimOf(shot) {
  const G = globalThis,
    q = G[Symbol.for('of.lod')]?.cfg?.shotError ?? G.__dense?.cfg?.shotError ?? G.__cfg?.lod?.shotError;
  const v = q && typeof q === 'object' ? +q[shot] : 0;
  return v > 0 ? v : 1;
}

const FADE =
  /&& f < 0\.006 && FAB_SHADE > 0\.0 && fab_form < 0\.5\) \{(\s*)let far = 1\.0 - smoothstep\(0\.003, 0\.006, f\);/;
export function fixFade(w) {
  if (typeof w !== 'string' || w.includes('lref') || !w.includes('let lon = ') || !FADE.test(w)) return w;
  return w
    .replace('let lon = lf > 0.5;', 'let lon = lf > 0.5; let lref = select(f, f * (OF.res.y / 1080.0), lon);')
    .replace(
      FADE,
      '&& lref < 0.006 && FAB_SHADE > 0.0 && fab_form < 0.5) {$1let far = 1.0 - smoothstep(0.003, 0.006, lref);',
    );
}
function hookFade() {
  const FS = globalThis.__forgeSurf;
  if (!FS?.fabricOn || FS.__legFade) return;
  const d = Object.getOwnPropertyDescriptor(FS, 'wgsl');
  if (!d?.get || !d.configurable) return;
  FS.__legFade = true;
  let last = null,
    out = null;
  Object.defineProperty(FS, 'wgsl', {
    configurable: true,
    enumerable: true,
    get: () => {
      const w = d.get.call(FS);
      if (w !== last) {
        last = w;
        out = fixFade(w);
      }
      return out;
    },
    set: (v) => d.set?.call(FS, typeof v === 'string' && out && out !== last ? v.replace(out, () => last) : v),
  });
}
export const wantsLegs = (shot, piece) => LEGS.shots.includes(shot) && /^leg/.test(piece);
/* 
                                                                                                           
                                                                                             
                                                                                                                  
 */
export function planLegs(list, o = {}) {
  const E = o.edges || LEGS.edges,
    err = o.err || LEGS.err,
    far = o.far || LEGS.far,
    budget = o.budget || LEGS.budget,
    last = E.length - 1;
  const tris = (it, l) => ((2 * (it.area || 0.72) * (it.fill ?? 0.85)) / (E[l] * E[l] * 1.1)) * 1.04;
  const pick = (px, k) => {
    let l = 0;
    while (l < last && E[l + 1] * err <= px * k) l++;
    return l;
  };
  const trim = (it) => (it.all ? 1 : (it.plan?.err ?? trimOf(it.shot)));
  for (const it of list) it.skip = !it.all && it.px / trim(it) > (o.build || LEGS.build);
  for (const shot of new Set(list.map((i) => i.shot))) {
    const S = list.filter((i) => i.shot === shot && !i.skip);
    let k = 1;
    for (let n = 0; n < 40 && S.reduce((s, it) => s + tris(it, pick(it.px, k)), 0) > budget; n++) k *= 1.06;
    for (const it of S) {
      const l = pick(it.px, k),
        top = o.zoomRung && it.px < 0.0022 && (it.zoom ?? 3) > 1 ? Math.max(0, l - 1) : l,
        rungs = [];
      for (let r = top; r <= last; r++) if (r === top || r === l || r === last) rungs.push(r);
      const fadeFrom = clamp(((it.farPx || 0) * 1.1) / far, 0.6, 0.8);
      it.first = top;
      it.want = l;
      it.tris = Math.round(tris(it, l));
      it.budget = budget;
      it.edges = rungs.map((r) => E[r]);
      const e = trim(it),
        lim = far * e;
      const hold = Math.min(it.px * 1.35, (it.farPx * e || it.px) * 1.05, lim * 0.6);
      it.errors = rungs.map((r, i) =>
        !i
          ? 0
          : Math.min(
              r > l ? Math.max((E[r] * err) / k, hold * (r > l + 2 ? 1.25 : 1)) : (E[r] * err) / k,
              lim * (0.6 + (0.3 * i) / rungs.length),
            ),
      );
      it.farError = lim;
      it.fadeFrom = fadeFrom;
      it.lowAt = lim * 1.3;
    }
  }
  return list;
}
/*                                                                           */
function packForm(H, CAV, w, h, dx, dy, kg = 1, kh = 1, kc = 1) {
  const o = new Uint8Array(w * h * 4),
    kx = (255 * 0.25 * kg) / (2 * dx),
    ky = (255 * 0.25 * kg) / dy,
    kz = (255 * kh) / 0.032,
    ka = 255 * kc;
  const q = (v) => (v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0);
  for (let y = 0; y < h; y++) {
    const r = y * w,
      rm = Math.max(0, y - 1) * w,
      rp = Math.min(h - 1, y + 1) * w,
      sy = (ky * w) / (rp - rm);
    for (let x = 0; x < w; x++) {
      const k = r + x,
        i = k * 4;
      o[i] = q(127.5 + (H[r + (x + 1 === w ? 0 : x + 1)] - H[r + (x ? x - 1 : w - 1)]) * kx);
      o[i + 1] = q(127.5 + (H[rp + x] - H[rm + x]) * sy);
      o[i + 2] = q(127.5 + H[k] * kz);
      o[i + 3] = q(CAV[k] * ka);
    }
  }
  return o;
}

function crispFold(d, a, b) {
  const W = d < 0 ? a : b,
    t = Math.abs(d) / W;
  if (t >= 1) return 0;
  const x = 1 - t;
  return -(x * x * (0.55 + 0.45 * x)) + 0.28 * Math.sin(Math.PI * t) * (d < 0 ? 1 : 0.5);
}
/*                                                                                               */
function lapFold(d, a, b, c) {
  if (d < 0) {
    const t = -d / a;
    if (t >= 1) return 0;
    const x = 1 - t;
    return 0.6 * x * (0.45 + 0.55 * x);
  }
  if (d < b) return 0.6 - 1.0 * (d / b);
  const t = (d - b) / c;
  if (t >= 1) return 0;
  const x = 1 - t;
  return -0.4 * x * (0.4 + 0.6 * x);
}
export function legForm(s, t) {
  const a = {
    C: s.C,
    crook: s.crook,
    joint: s.joint,
    seams: s.seams,
    side: s.side,
    who: s.who,
    strength: legStrength(s.strength),
    lay: { leg: { hem: s.lay?.leg?.hem } },
    given: { features: s.given?.features || [] },
  };
  const raw = !!globalThis.__fabricDense?.data?.[5]?.folds;
  if (!__G.active()) return legForm__0(s, t || {});
  const r = __G.take(
    'leg',
    __print([a, t || {}, raw]),
    () => [a, t || {}, raw],
    () => {
      const q = legForm__0(s, t || {});
      delete q.shape;
      return q;
    },
  );
  guardMark();
  try {
    hookFade();
  } catch {}
  r.shape = legShape({ ...LEGS, ...(t || {}) }.shape);
  return r;
}
export async function l1run([a, t, raw]) {
  if (raw) {
    const m = await import('../../astro/fabric/dense.js');
    await m.loadDense();
  }
  const q = legForm__0(a, t);
  delete q.shape;
  return q;
}
function legForm__0(spec, tune = {}) {
  const blur = boxBlur;
  guardMark();
  try {
    hookFade();
  } catch {}
  const T = { ...LEGS, ...tune };
  const C = spec.C || 0.75,
    R = C / TAU,
    v0 = -0.12,
    v1 = 0.88,
    J = spec.joint || 0.43;
  const w = 512,
    h = 512,
    dx = C / w,
    dy = (v1 - v0) / h,
    n = w * h;
  const side = spec.side ? 1 : 0,
    who = spec.who ? 1 : 0,
    sg = side ? -1 : 1;
  const strength = legStrength(spec.strength),
    G1 = gainOf(strength),
    more = clamp((strength - 1) * 2, -1, 1.5);
  const id = side + who * 2,
    rnd = rng(id * 17 + 3),
    jt = (k) => (rnd() * 2 - 1) * k,
    rr = (a, b) => a + (b - a) * rnd();
  const L = spec.lay?.leg || {},
    hem = L.hem ?? 0.795;
  const b0 = spec.seams?.[0] > 0 ? spec.seams[0] : 0.3,
    b1 = spec.seams?.[1] > 0 && spec.seams[1] < 2 ? spec.seams[1] : 0.58;
  const crook = ((spec.crook ?? Math.PI) / TAU) * C;
  const HI = new Float32Array(n),
    LO = new Float32Array(n),
    SUM = new Float32Array(n);
  let seed = 11 + id * 101,
    BD = new Float32Array(40000),
    BS = new Float32Array(40000);
  /*                                                                                               */
  function draw(pts0, depth, prof, reach, o = {}) {
    const { in0 = 0.3, out1 = 0.45, wob = 0.003, vary = 0.3 } = o;
    seed += 7.3;
    const pts = pts0.map(([x, v]) => [x * sg, v]);
    const flip = (pts0[pts0.length - 1][0] >= pts0[0][0] ? 1 : -1) * (o.flip || 1) * sg;
    const P = [],
      m = pts.length,
      at = (i) => pts[clamp(i, 0, m - 1)];
    for (let i = 0; i < m - 1; i++) {
      const p0 = at(i - 1),
        p1 = at(i),
        p2 = at(i + 1),
        p3 = at(i + 2),
        N = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.015));
      for (let k = 0; k < N; k++) {
        const t = k / N,
          t2 = t * t,
          t3 = t2 * t;
        P.push(
          [0, 1].map(
            (q) =>
              0.5 *
              (2 * p1[q] +
                (p2[q] - p0[q]) * t +
                (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * t2 +
                (3 * p1[q] - p0[q] - 3 * p2[q] + p3[q]) * t3),
          ),
        );
      }
    }
    P.push([...pts[m - 1]]);
    let len = 0;
    const acc = [0];
    for (let i = 1; i < P.length; i++) {
      len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      acc.push(len);
    }
    const N = P.length - 1,
      Q = new Float32Array((N + 1) * 3);
    let u0 = 1e9,
      u1 = -1e9,
      y0 = 1e9,
      y1 = -1e9;
    for (let i = 0; i <= N; i++) {
      const A = P[Math.max(0, i - 1)],
        B = P[Math.min(N, i + 1)],
        l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const q = wob * (0.6 * noise(acc[i] / 0.05 + seed) + 0.4 * kink(acc[i] / 0.025 + seed * 3));
      const x = P[i][0] - ((B[1] - A[1]) / l) * q,
        y = P[i][1] + ((B[0] - A[0]) / l) * q;
      Q[i * 3] = x;
      Q[i * 3 + 1] = y;
      Q[i * 3 + 2] = acc[i] / len;
      u0 = Math.min(u0, x);
      u1 = Math.max(u1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const j0 = Math.max(0, Math.floor((y0 - reach - v0) / dy)),
      j1 = Math.min(h - 1, Math.ceil((y1 + reach - v0) / dy));
    const i0 = Math.floor((u0 - reach) / dx),
      i1 = Math.min(i0 + w - 1, Math.ceil((u1 + reach) / dx));
    const bw = i1 - i0 + 1,
      bn = bw * (j1 - j0 + 1);
    if (bn <= 0) return;
    if (bn > BD.length) {
      BD = new Float32Array(bn * 2);
      BS = new Float32Array(bn * 2);
    }
    const R2 = reach * reach;
    BD.fill(R2, 0, bn);
    for (let k = 0; k < N * 3; k += 3) {
      const ax = Q[k],
        ay = Q[k + 1],
        ex = Q[k + 3] - ax,
        ey = Q[k + 4] - ay,
        il = 1 / (ex * ex + ey * ey || 1e-9),
        s0 = Q[k + 2],
        ds = Q[k + 5] - s0;
      const ja = Math.max(j0, Math.floor((Math.min(ay, ay + ey) - reach - v0) / dy)),
        jb = Math.min(j1, Math.ceil((Math.max(ay, ay + ey) + reach - v0) / dy));
      const ia = Math.max(i0, Math.floor((Math.min(ax, ax + ex) - reach) / dx)),
        ib = Math.min(i1, Math.ceil((Math.max(ax, ax + ex) + reach) / dx));
      const el = Math.sqrt(1 / il),
        ux = ex / el,
        uy = ey / el,
        sl = Math.abs(uy) > 0.2 ? ux / uy : 0,
        hw = Math.abs(uy) > 0.2 ? reach / Math.abs(uy) : 1e9;
      for (let j = ja; j <= jb; j++) {
        const ry = v0 + (j + 0.5) * dy - ay,
          cx = ax + ry * sl;
        const iA = Math.max(ia, Math.floor((cx - hw) / dx)),
          iB = Math.min(ib, Math.ceil((cx + hw) / dx));
        let q = (j - j0) * bw + iA - i0;
        for (let i = iA; i <= iB; i++, q++) {
          const rx = (i + 0.5) * dx - ax;
          let t = (rx * ex + ry * ey) * il;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const qx = rx - ex * t,
            qy = ry - ey * t,
            d2 = qx * qx + qy * qy;
          if (d2 < BD[q]) {
            BD[q] = d2;
            const s = s0 + ds * t + 1e-4;
            BS[q] = ex * qy - ey * qx < 0 ? -s : s;
          }
        }
      }
    }
    const NV = new Float32Array(34);
    for (let q = 0; q <= 33; q++) NV[q] = depth * (1 + vary * noise(((q / 32) * len) / 0.06 + seed * 5));
    for (let j = j0, q = 0; j <= j1; j++)
      for (let i = i0; i <= i1; i++, q++) {
        const d2 = BD[q];
        if (d2 >= R2) continue;
        const sg2 = BS[q],
          bs = Math.abs(sg2);
        const env = Math.min(1, bs / in0, (1 - bs) / out1);
        if (env <= 0) continue;
        const e = env * (2 - env);
        const val = prof(Math.sqrt(d2) * (sg2 < 0 ? -flip : flip), 0.45 + 0.55 * e) * NV[(bs * 32) | 0] * e;
        const k = j * w + (((i % w) + w) % w);
        if (val > 0) {
          if (val > HI[k]) HI[k] = val;
        } else if (val < LO[k]) LO[k] = val;
        SUM[k] += val;
      }
  }
  const valley = (pts, d, a, o = {}) => {
    const b = a * (o.asym ?? 0.6);
    draw(pts, d, (q, s) => crispFold(q, a * s, b * s), a, o);
  };
  const lap = (pts, d, a, o = {}) => {
    const b = Math.max(0.008, d * T.steep),
      c = a * 0.9;
    draw(pts, d, (q, s) => lapFold(q, a * s, b * (0.7 + 0.3 * s), c * s), Math.max(a, b + c), o);
  };
  /*                                                           */
  function branch(pts, t, len, turn, d, a = 0.012) {
    const f = t * (pts.length - 1),
      i = Math.min(pts.length - 2, Math.floor(f)),
      k = f - i,
      A = pts[i],
      B = pts[i + 1];
    const x = mix(A[0], B[0], k),
      y = mix(A[1], B[1], k),
      an = Math.atan2(B[1] - A[1], B[0] - A[0]) + turn,
      b2 = -turn * rr(0.2, 0.6);
    const q = [
      [x, y],
      [x + Math.cos(an) * len * 0.5, y + Math.sin(an) * len * 0.5],
      [x + Math.cos(an + b2) * len, y + Math.sin(an + b2) * len],
    ];
    valley(q, d * T.branch, a, { in0: 0.2, out1: 0.7, wob: 0.0015 });
    return q;
  }
  /*                                                            */
  const path = (x, v, len, an, bow = 0) => {
    const c = Math.cos(an),
      s = Math.sin(an),
      o = [];
    for (let i = 0; i <= 3; i++) {
      const t = i / 3 - 0.5,
        b = bow * (1 - 4 * t * t) + jt(0.002);
      o.push([x + c * t * len - s * b, v + s * t * len + c * b]);
    }
    return o;
  };
  const K = C / 2,
    S1 = C / 4;
  const spots = [];
  const D = 0.008 * (who ? T.b : 1);
  /*                                                                     */
  function group(x, v, count, pitch, len, an, d, o = {}) {
    const flip = o.flip ?? (rnd() < 0.5 ? 1 : -1),
      kind = o.kind || (rnd() < 0.65 ? lap : valley),
      bow = o.bow ?? jt(0.01);
    spots.push([x, v, len * 0.6, count * pitch * 0.6 + 0.015, an]);
    let off = (-(count - 1) / 2) * pitch;
    for (let i = 0; i < count; i++) {
      const mid = count > 2 ? 1 - 0.4 * Math.abs((i / (count - 1)) * 2 - 1) : 1 - 0.15 * i;
      const along = jt(len * 0.25),
        l = len * rr(0.6, 1.25) * (0.75 + 0.25 * mid),
        a2 = an + jt(0.13) + (o.fan || 0) * (i - (count - 1) / 2);
      const cx = x + Math.cos(an) * along - Math.sin(an) * off,
        cv = v + Math.sin(an) * along + Math.cos(an) * off;
      const p = path(cx, cv, l, a2, bow + jt(0.004)),
        dd = d * mid * rr(0.7, 1.2);
      (rnd() < 0.8 ? kind : kind === lap ? valley : lap)(p, dd, pitch * rr(0.75, 0.95), {
        flip,
        in0: rr(0.2, 0.35),
        out1: rr(0.35, 0.55),
        wob: 0.002,
      });
      if (rnd() < (o.fork ?? 0.4))
        branch(p, rr(0.3, 0.6), l * rr(0.35, 0.55), (rnd() < 0.5 ? 1 : -1) * rr(0.22, 0.38), dd * 0.6, pitch * 0.5);
      off += pitch * rr(0.7, 1.45);
    }
  }
  const vs = side ? -1 : 1;
  const knee = T.knee * (who ? 1.25 : 1),
    hip = T.hip * (who ? 1.3 : 1),
    cap = T.cap;
  for (const g of [-1, 1]) {
    const n0 = 3;
    spots.push([K - g * 0.1, J, 0.1, 0.08, 0]);
    for (let i = 0; i < n0; i++) {
      const o = (i / (n0 - 1)) * 2 - 1,
        core = 1 - 0.3 * o * o,
        v = J + o * 0.06 + jt(0.012),
        c0 = K + jt(0.03);
      const reach = rr(0.15, 0.27) * (0.8 + 0.2 * core) * (g === vs ? 1.2 : 1),
        fan = o * rr(0.05, 0.09) + jt(0.01);
      const p = [
        [c0 + g * 0.02, v],
        [c0 - g * reach * 0.35, v + fan * 0.25 + jt(0.004)],
        [c0 - g * reach * 0.7, v + fan * 0.65 + jt(0.005)],
        [c0 - g * reach, v + fan + jt(0.006)],
      ];
      const d = D * 1.15 * core * knee * rr(0.8, 1.15);
      (i === 1 || rnd() < 0.6 ? lap : valley)(p, d, rr(0.03, 0.04), {
        in0: 0.12,
        out1: 0.5,
        flip: o < 0 ? -1 : 1,
        wob: 0.002,
      });
      if (rnd() < 0.7) branch(p, rr(0.35, 0.6), rr(0.06, 0.1), (o < 0 ? 1 : -1) * g * rr(0.25, 0.42), d * 0.6, 0.018);
    }
  }
  group(vs * rr(0.03, 0.07), J - rr(0.065, 0.08), 2, 0.04, 0.19, -vs * 0.15 + jt(0.08), D * cap, {
    flip: -1,
    bow: 0.01,
    kind: lap,
  });
  group(vs * rr(0.08, 0.12), J + rr(0.07, 0.085), 2, 0.045, 0.16, vs * 0.3 + jt(0.08), D * cap, {
    flip: 1,
    bow: -0.01,
    kind: lap,
    fan: 0.12,
  });
  group(-vs * rr(0.1, 0.14), J + jt(0.05), 2, 0.04, 0.15, jt(0.25), D * 0.9 * cap);
  group(
    vs * rr(0.07, 0.11),
    J + jt(0.012),
    who ? 2 : 1,
    0.045,
    who ? 0.18 : 0.15,
    vs * 0.25 * (who ? 0.5 : 1) + jt(0.1),
    D * (who ? 1.1 : 0.95) * cap,
    { kind: lap, fork: 1 },
  );
  /*                                              */
  const one = (x, v, len, an, d, o = {}) => {
    const p = path(x, v, len, an, o.bow ?? 0.008);
    lap(p, d, o.a ?? 0.04, { flip: o.flip ?? 1, in0: 0.25, out1: 0.4, wob: 0.0015, vary: 0.2 });
    if (o.fork !== 0) branch(p, o.at ?? 0.45, len * 0.4, o.fork ?? 0.3, d * 0.6, 0.02);
    spots.push([x, v, len * 0.4, 0.03, an]);
  };
  if (who) {
    one(vs * 0.2, 0.085, 0.2, -0.12 * vs, D * hip, { fork: 0.28 * vs });
    one(vs * 0.23, 0.135, 0.24, -0.06 * vs, D * 1.1 * hip, { fork: -0.25 * vs, at: 0.35 });
    one(vs * 0.03, 0.12, 0.2, -0.2, D * hip, { fork: 0 });
    one(vs * 0.2, 0.278, 0.22, 0.08 * vs, D * 1.1 * hip, { fork: 0.3 * vs, bow: -0.006 });
    one(vs * 0.04, 0.315, 0.2, 0.1 * vs, D * 1.1 * hip, { fork: 0 });
    group(K + 0.04, 0.11, 2, 0.045, 0.2, 0.1, D * hip);
    group(-vs * 0.2, 0.12, 2, 0.045, 0.18, -0.15, D * hip);
    group(-vs * 0.16, 0.29, 2, 0.04, 0.18, 0.1, D * hip);
  } else {
    group(rr(-0.06, 0.0), rr(0.1, 0.12), 3, 0.04, 0.2, -rr(0.2, 0.3), D * 1.1 * hip, { flip: 1, fan: 0.08, kind: lap });
    group(vs * rr(0.12, 0.16), rr(0.19, 0.21), 2, 0.038, 0.16, -rr(0.1, 0.22), D * hip, { flip: 1, kind: lap });
    group(K + jt(0.06), rr(0.12, 0.17), 3, 0.04, 0.2, jt(0.2), D * hip);
    group(-vs * rr(0.18, 0.24), rr(0.19, 0.22), 2, 0.04, 0.16, -rr(0.1, 0.25), D * hip);
    group(vs * rr(-0.02, 0.05), b0 + 0.02, 2, 0.032, 0.16, jt(0.1), D * 0.9 * T.hip, { flip: 1, kind: lap });
    group(K - vs * rr(0.05, 0.15), b0 + 0.02, 2, 0.032, 0.16, jt(0.12), D * 0.9 * T.hip, { flip: 1, kind: lap });
  }
  const tw = id % 2 ? 1 : -1;
  group(vs * rr(0.1, 0.16), b1 + rr(0.04, 0.06), 2, 0.04, 0.14, 0.35 * tw, D * 0.9 * T.shin, { flip: 1, fan: 0.15 });
  group(K + rr(0.05, 0.2) * tw, b1 + rr(0.03, 0.05), 2, 0.04, 0.14, -0.3 * tw, D * 0.85 * T.shin);
  for (let i = 0; i < 3; i++)
    group(-K + ((i + rr(0.2, 0.8)) * C) / 3 + 0.1, hem - rr(0.05, 0.065), 2, 0.034, 0.14, jt(0.22), D * T.ankle, {
      flip: -1,
      kind: lap,
      fork: 0.3,
    });
  const fine = Math.round((who ? 30 : 50) * T.fine);
  for (let i = 0; i < fine; i++) {
    const [sx, sv, rx, rv, an] = spots[Math.floor(rnd() * spots.length)];
    const x = sx + (rnd() + rnd() - 1) * rx,
      v = sv + (rnd() + rnd() - 1) * rv;
    const len = rr(0.05, 0.1),
      d = rr(0.0018, 0.0032) * T.fineK,
      a = rr(0.011, 0.016);
    const p = path(x, v, len, an + jt(0.25), jt(0.006));
    (rnd() < 0.5 ? valley : lap)(p, d, a, { in0: 0.35, out1: 0.5, wob: 0.0015, flip: rnd() < 0.5 ? 1 : -1 });
  }
  const G = spec.given,
    feats = G?.features || [];
  const SEW = new Float32Array(n),
    HOLD = new Float32Array(n).fill(1),
    lines = { u: [], v: [] };
  const step = (d, e) => sm(-e / 2, e / 2, d);
  for (const f of feats) {
    if (f.kind === 'band' || f.kind === 'patch' || !f.path) continue;
    const P = f.path,
      W = f.width,
      dir = f.side || 1;
    if (f.closed) {
      const c = P[0][1],
        vel = f.kind === 'velcro',
        flap = f.kind === 'hem';
      const hh = vel ? T.band : flap ? T.flap * (f.name === 'ankle' ? 1.3 : 1) : f.height * T.seam;
      if (vel) lines.v.push(c - W / 2, c + W / 2);
      else lines.v.push(c);
      for (let j = 0; j < h; j++) {
        const v = v0 + (j + 0.5) * dy,
          d = (v - c) * dir;
        if (d < -0.04 || d > W + 0.04) continue;
        let y, hold;
        if (vel) {
          y = hh * step(W / 2 - Math.abs(d), 0.005);
          hold = 1 - 0.7 * (1 - sm(W / 2, W / 2 + 0.015, Math.abs(d)));
        } else if (flap) {
          y = hh * step(d, 0.006) * (1 - sm(0, W + 0.01, d)) - 0.3 * hh * bell((d + 0.008) / 0.008);
          hold = 1 - T.hold * 0.7 * sm(-0.012, 0, d) * (1 - sm(W * 0.6, W + 0.015, d));
        } else {
          y = hh * step(d, 0.005) * (1 - sm(W * 0.5, W * 1.3, d)) - 0.3 * hh * bell((d + 0.005) / 0.005);
          hold = 1 - T.hold * sm(-0.012, 0, d) * (1 - sm(W, W + 0.015, d));
        }
        for (let i = 0; i < w; i++) {
          const k = j * w + i;
          SEW[k] += y;
          if (hold < HOLD[k]) HOLD[k] = hold;
        }
      }
    } else {
      const tape = f.kind === 'tape',
        hh = tape ? T.tape : f.height * T.seam,
        va = P[0][1],
        vb = P[P.length - 1][1];
      if (tape) lines.u.push((((P[0][0] - W / 2) % C) + C) % C, (((P[0][0] + W / 2) % C) + C) % C);
      for (let j = 0; j < h; j++) {
        const v = v0 + (j + 0.5) * dy;
        if (v < va - 0.015 || v > vb + 0.015) continue;
        let q = 1;
        while (q < P.length - 1 && P[q][1] < v) q++;
        const t = clamp((v - P[q - 1][1]) / (P[q][1] - P[q - 1][1] || 1)),
          cu = P[q - 1][0] + (P[q][0] - P[q - 1][0]) * t;
        const mm = sm(va - 0.012, va + 0.012, v) * (1 - sm(vb - 0.012, vb + 0.012, v)),
          ci = Math.round(cu / dx),
          RR = Math.ceil(0.06 / dx);
        for (let ii = ci - RR; ii <= ci + RR; ii++) {
          const i = ((ii % w) + w) % w,
            k = j * w + i,
            d = wrapC((i + 0.5) * dx - cu, C) * dir;
          let hold;
          if (tape) {
            const ad = Math.abs(d);
            SEW[k] += mm * hh * step(W / 2 - ad, 0.005);
            hold = 1 - 0.25 * mm * (1 - sm(W / 2, W / 2 + 0.02, ad));
          } else {
            SEW[k] += mm * (hh * step(d, 0.005) * (1 - sm(W * 0.6, W * 1.4, d)) - 0.3 * hh * bell((d + 0.005) / 0.005));
            hold = 1 - T.hold * mm * sm(-0.01, 0, d) * (1 - sm(W, W + 0.012, d));
          }
          if (hold < HOLD[k]) HOLD[k] = hold;
        }
      }
    }
  }
  const raw = globalThis.__fabricDense?.data;
  const H = new Float32Array(n),
    off = rnd(),
    tilt = id % 2 ? -1 : 1,
    gk = T.grain * (who ? 0.6 : 1);
  const LW = 64,
    LH = 128,
    LUMP = new Float32Array(LW * (LH + 1));
  for (let j = 0; j <= LH; j++)
    for (let i = 0; i < LW; i++) {
      const un = i / LW,
        v = v0 + (j / LH) * (v1 - v0);
      LUMP[j * LW + i] = T.lump * (n2(un * 5, v / 0.09, 5, 1 + id) + 0.5 * n2(un * 9, v / 0.05, 9, 7 + id));
    }
  const KB = new Float32Array(h),
    KC = new Float32Array(h),
    UP = new Float32Array(h),
    WV = new Float32Array(h),
    jA = Math.ceil((-0.06 - v0) / dy),
    jB = Math.floor((hem + 0.03 - v0) / dy);
  for (let j = 0; j < h; j++) {
    const v = v0 + (j + 0.5) * dy;
    KB[j] = bell((v - J) / 0.07);
    KC[j] = 0.004 * T.cap * bell((v - J) / 0.06);
    UP[j] = 0.03 * (1 - sm(0.1, 0.3, v));
    WV[j] = 0.02 * bell((v - J) / 0.15) * Math.sign(v - J) * sm(0, 0.08, Math.abs(v - J));
  }
  const A5 = raw?.[5]?.folds,
    g0 = Math.floor(off * 512);
  for (let i = 0; i < w; i++) {
    const un = (i + 0.5) / w,
      u = un * C,
      front = Math.cos(((u - crook) / C) * TAU + Math.PI),
      kf = sm(0.3, 1, front),
      kc = sm(0.5, 1, front);
    const su = Math.sin(un * TAU * tilt),
      cu = Math.cos(un * TAU),
      li = i >> 3,
      lt = (i & 7) / 8,
      lj = (li + 1) % LW,
      gx = (i + g0) & 511;
    for (let j = jA; j <= jB; j++) {
      const v = v0 + (j + 0.5) * dy,
        k = j * w + i,
        kz = 1 - 0.4 * KB[j] * kf;
      let gr = 0;
      if (A5)
        gr = A5[(((((v + su * UP[j] + cu * WV[j]) / 0.6 + 0.37 * id + 2) * 512) | 0) % 512) * 512 + gx] * gk * 1.2 * kz;
      const ly = j >> 2,
        ty = (j & 3) / 4,
        r0 = ly * LW,
        r1 = r0 + LW;
      const lump =
        (LUMP[r0 + li] * (1 - lt) + LUMP[r0 + lj] * lt) * (1 - ty) +
        (LUMP[r1 + li] * (1 - lt) + LUMP[r1 + lj] * lt) * ty;
      H[k] = (0.6 * (HI[k] + LO[k]) + 0.4 * SUM[k] + gr) * HOLD[k] * T.amp + lump * kz + KC[j] * kc;
    }
  }
  const avg = wideBlur(H, w, h, 0.07 / dx, 0.06 / dy),
    lim = 0.011 + 0.005 * Math.max(0, more);
  for (let j = 0; j < h; j++) {
    const v = v0 + (j + 0.5) * dy,
      m0 = sm(-0.03, 0.05, v) * (1 - sm(hem - 0.03, hem, v)) * G1,
      m1 = sm(-0.03, 0.03, v) * (1 - sm(hem + 0.01, hem + 0.03, v));
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      H[k] = softLim((H[k] - avg[k] * T.mean) * m0, lim) + SEW[k] * m1;
    }
  }
  const XT = trimField(trimPlan('leg', side, who, C, { b0, b1, hem }), C, v0, v1, w, h);
  for (let k = 0; k < n; k++) H[k] *= 1 - 0.55 * XT.K[k];
  const near = blur(H, w, h, 0.006 / dx, 0.006 / dy),
    far = wideBlur(H, w, h, 0.02 / dx, 0.02 / dy),
    CAV = new Float32Array(n);
  for (let k = 0; k < n; k++)
    CAV[k] = clamp(((0.6 * (near[k] - H[k])) / 0.0025 + (0.4 * (far[k] - H[k])) / 0.0045) * T.cav, -0.5, 1);
  const du = new Float32Array(w),
    dv = new Float32Array(h);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const k = j * w + i,
        gx = H[k + 1] - H[k - 1],
        gy = H[k + w] - H[k - w];
      du[i] += gx * gx;
      dv[j] += gy * gy;
    }
  const sh = { ...LEGS.shade, ...tune.shade },
    li = { ...LEGS.light, ...tune.light };
  li.fcast = Math.min(0.9, li.fcast * (1 + 0.25 * more));
  li.fdir *= 1 + 0.4 * more;
  const up = Math.max(0, more),
    [gs, gh, gc] = T.gain;
  const HX = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    HX[k] = H[k] + XT.T[k] * 0.8;
    CAV[k] = XT.T[k] > 0.002 ? Math.min(CAV[k], 0) : Math.max(CAV[k], XT.S[k] * 0.45);
  }
  const tex = packForm(
    HX,
    CAV,
    w,
    h,
    dx,
    dy,
    gs * (who ? 1.3 : 1) * (1 + (who ? 0.35 : 0.2) * more),
    gh * (1 + 0.25 * up),
    gc * (who ? 1.5 : 1) * (1 + 0.3 * up),
  );
  const HG = blur(H, w, h, 2, 2);
  if (T.geo !== 1) for (let k = 0; k < n; k++) HG[k] *= T.geo;
  return {
    form: true,
    legs: true,
    strength,
    w,
    h,
    rect: [0, v0, C, v1],
    dx,
    dy,
    H: HG,
    B: CAV,
    du,
    dv,
    lines,
    tex,
    shade: sh,
    filter: 0.35,
    leave: 0.3,
    shape: legShape(T.shape),
    light: li,
  };
}

export const KNEE = {
  keep0: 0,
  keep1: 0,
  keep2: 0,
  girth: 0.002,
  wO: 0.05,
  wI: 0.085,
  out: 0.3,
  inn: 0.15,
  side: 0.02,
  swell: 0.3,
  on: 1,
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/*                                                                                  */
export function legShape(tune) {
  const E = { ...KNEE, ...tune };
  return (seg, pose, st, out, frameAt, F) => {
    const { rows, cols, S, off, L, gain } = seg,
      H = st.H,
      w1 = st.w1 ?? 0,
      w2 = st.w2 ?? 0,
      sw = seg.swell ?? 0.002;
    const th = H.bend,
      ct = Math.cos(th),
      sn = Math.sin(th),
      d1 = H.d1,
      d2 = H.d2,
      b = H.b;
    const n1 = norm([0, 1, 2].map((q) => d2[q] - d1[q] * ct)),
      n2v = norm([0, 1, 2].map((q) => -d1[q] + d2[q] * ct)),
      ax = norm(cross(d1, d2));
    const live = E.on * sm(0.25, 0.7, th),
      kb = Math.min(1.1, th / 1.3);
    let sgx = 0;
    const path = (s, W) => {
      if (s <= -W) return [s, 0, 0, 1];
      if (s >= W) return [s * ct, s * sn, -sn, ct];
      const u = (s + W) / (2 * W),
        v = 1 - u,
        t = (u * u * (3 - 2 * u) * 0.5 + u * 0.5) * th;
      return [-W * v * v + W * ct * u * u, W * sn * u * u, -Math.sin(t), Math.cos(t)];
    };
    for (let j = 0; j < rows; j++) {
      const v = S[j];
      frameAt(j, F);
      const gf = sm(-0.04, 0.03, v) * (1 - sm(0.8, 0.84, v)),
        gl = 1 - sm(0.805, 0.83, v);
      const g = sm(0.22, 0.3, v) * (1 - sm(0.6, 0.7, v)),
        s = v - H.l1;
      if (!sgx && v > 0.2) sgx = dot(F.x, ax) < 0 ? -1 : 1;
      const tw = s > 0.06 ? Math.atan2(dot([-F.z[0], -F.z[1], -F.z[2]], ax), -dot(F.z, n2v)) * sm(0.06, 0.09, s) : 0,
        cw = Math.cos(tw),
        sww = Math.sin(tw);
      const pO = path(s, E.wO),
        pI = path(s, E.wI),
        pM = path(s, (E.wO + E.wI) / 2),
        near = bell(s / 0.06),
        wgt = live * g;
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i,
          px = off[k * 3],
          pz = off[k * 3 + 1],
          r = Math.hypot(px, pz) || 1e-6,
          sd = Math.abs((px * F.dir[0] + pz * F.dir[1]) / r);
        const f0 = L[0][k] * F.amp + gain[k] * sw,
          f1 = L[1][k] * w1 * F.amp,
          f2 = L[2][k] * w2 * F.amp,
          lift = off[k * 3 + 2];
        const swl = F.bulge * (1 - sd) * r + F.stretch * sd * r;
        const rr = (r * F.scale + f0 + f1 + f2 + lift + swl) / r;
        const kept =
          (f0 * E.keep0 + f1 * E.keep1 + f2 * E.keep2 + E.girth) * gf +
          (f0 + f1 + f2) * (1 - gf) +
          lift * (1 - gl) +
          swl * mix(1, E.swell, g);
        const rad = r * F.scale + kept + E.side * r * near * (1 - sd) * g * kb;
        const qx = (px / r) * rad,
          qz = (pz / r) * rad,
          o = k * 4;
        let A = 0,
          B = 0,
          Xx = 0;
        if (wgt > 0) {
          const x0 = qx * sgx,
            z = -qz * cw - x0 * sww;
          Xx = x0 * cw - qz * sww;
          const inner = sm(-0.06, 0.06, z),
            P = inner < 0.5 ? pO : pI,
            mm = inner < 0.5 ? inner * 2 : 2 - inner * 2;
          const ca = P[0] + (pM[0] - P[0]) * mm,
            cb = P[1] + (pM[1] - P[1]) * mm;
          let na = P[2] + (pM[2] - P[2]) * mm,
            nb = P[3] + (pM[3] - P[3]) * mm;
          const nl = Math.hypot(na, nb);
          na /= nl;
          nb /= nl;
          const ang = Math.atan2(-na, nb),
            ext = 1 / Math.cos(clamp(Math.min(ang, th - ang), 0, 1.2)) - 1;
          const zz = z * (1 + ext * (z < 0 ? E.out : E.inn));
          A = ca + na * zz;
          B = cb + nb * zz;
        }
        for (let q = 0; q < 3; q++) {
          const O = F.c[q] + (F.x[q] * px + F.z[q] * pz) * rr;
          let Tt = F.c[q] + F.x[q] * qx + F.z[q] * qz;
          if (wgt > 0) Tt += (b[q] + d1[q] * A + n1[q] * B + ax[q] * Xx - Tt) * wgt;
          out[o + q] = O - Tt;
        }
        out[o + 3] = gf;
      }
    }
  };
}

export const SOLE = {
  y: -0.118,
  top: -0.106,
  face: -0.123,
  depth: 0.008,
  pitch: 0.034,
  groove: 0.013,
  err: [0, 0.0022, 0.004],
  far: 0.006,
  build: 0.003,
  mark: 72,
  uv: 60,
};
const PW = [
  [-0.112, 0.0],
  [-0.108, 0.03],
  [-0.095, 0.052],
  [-0.07, 0.064],
  [-0.02, 0.068],
  [0.04, 0.07],
  [0.1, 0.077],
  [0.15, 0.078],
  [0.19, 0.073],
  [0.215, 0.06],
  [0.228, 0.04],
  [0.233, 0.0],
];
function curve1(T, x) {
  if (x <= T[0][0]) return T[0][1];
  for (let i = 0; i < T.length - 1; i++)
    if (x <= T[i + 1][0]) {
      const a = T[Math.max(0, i - 1)],
        b = T[i],
        c = T[i + 1],
        d = T[Math.min(T.length - 1, i + 2)],
        h = c[0] - b[0],
        t = (x - b[0]) / h;
      const m0 = ((c[1] - a[1]) / (c[0] - a[0])) * h,
        m1 = ((d[1] - b[1]) / (d[0] - b[0])) * h,
        t2 = t * t,
        t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1;
    }
  return T[T.length - 1][1];
}
const Z0 = -0.112,
  Z1 = 0.233,
  ZC = (Z0 + Z1) / 2;
const wid = (z) => Math.max(0, curve1(PW, clamp(z, Z0, Z1)));
const spring = (z) => 0.012 * sm(0.15, 0.235, z);
/*                                                                                                            */
export function soleMesh(lv = 0, deep = 1) {
  const S = SOLE,
    P = [],
    N = [],
    U = [],
    E = [],
    A = [],
    I = [];
  const depth = S.depth * deep,
    floor = S.face + depth;
  const half = (z, g = 0.004) => {
    const w0 = wid(z);
    return w0 + g * Math.min(1, w0 / 0.03);
  };
  const zz = (z, g = 0.004) => ZC + (z - ZC) * (1 + g / 0.17);
  const vert = (p, n, cav) => {
    P.push(p[0], p[1], p[2]);
    N.push(...n);
    U.push(p[0] * S.uv + p[1] * S.uv * 0.5, (p[2] + p[1] * 0.7) * S.uv);
    A.push(1 - 0.6 * cav);
    E.push(S.mark + 6 * cav);
    return P.length / 3 - 1;
  };
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  const flat = (ps, out, cav) => {
    let n = norm(
      cross(
        [0, 1, 2].map((q) => ps[2][q] - ps[0][q]),
        [0, 1, 2].map((q) => ps[3][q] - ps[1][q]),
      ),
    );
    if (dot(n, out) < 0) n = n.map((v) => -v);
    quad(...ps.map((p, i) => vert(p, n, cav[i])));
  };
  const nU = [72, 40, 24][lv];
  const plan = (u, g) => {
    const a = u * TAU,
      z = mix(Z0, Z1, 0.5 - 0.5 * Math.cos(a)),
      s = Math.sin(a) >= 0 ? 1 : -1;
    return [s * half(z, g), zz(z, g), z];
  };
  const prof =
    lv < 2
      ? [
          [0.001, floor],
          [0.004, floor + 0.0025],
          [0.004, S.top - 0.002],
          [0.0015, S.top],
        ]
      : [
          [0.003, floor],
          [0.004, S.top],
        ];
  for (let r = 0; r < prof.length - 1; r++) {
    const base = P.length / 3;
    for (let i = 0; i <= nU; i++) {
      const u = (i % nU) / nU,
        a = plan(u - 0.004, 0.004),
        b = plan(u + 0.004, 0.004),
        o = norm([b[1] - a[1], 0, -(b[0] - a[0])]);
      const dg = prof[r + 1][0] - prof[r][0],
        dy = prof[r + 1][1] - prof[r][1],
        n = norm([o[0] * dy, -dg, o[2] * dy]);
      for (const [g, y] of [prof[r], prof[r + 1]]) {
        const [x, z, z0] = plan(u, g);
        vert([x, y + spring(z0), z], n, 0.1);
      }
    }
    for (let i = 0; i < nU; i++) {
      const a = base + i * 2;
      quad(a, a + 2, a + 3, a + 1);
    }
  }
  const nz = [24, 12, 8][lv],
    nx = [6, 4, 2][lv],
    fb = P.length / 3;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const z = mix(Z0, Z1, 0.5 - 0.5 * Math.cos((Math.PI * j) / nz)),
        x = mix(-1, 1, i / nx) * half(z, 0.001);
      const arch = sm(-0.03, -0.005, z) * (1 - sm(0.03, 0.055, z));
      vert([x, floor + spring(z), zz(z, 0.001)], [0, -1, 0], mix(0.75, 0.3, arch) * (i === 0 || i === nx ? 0.6 : 1));
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = fb + j * (nx + 1) + i;
      quad(a, a + 1, a + nx + 2, a + nx + 1);
    }
  const bev = lv === 0 ? 0.0018 : 0.0015,
    segs = [4, 2, 1][lv];
  function lug(x0, x1, zc, hw, toRim) {
    const g = 0.0025,
      lim = (z) => half(z, g);
    const st = [];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs,
        x = mix(x0, x1, t),
        c = zc(Math.abs(x));
      let za = clamp(c - hw, Z0 + 0.006, Z1 - 0.006),
        zb = clamp(c + hw, Z0 + 0.006, Z1 - 0.006);
      const s = x < 0 || (x === 0 && x1 < 0) ? -1 : 1;
      const clip = (z) => {
        const m = lim(z);
        return toRim && k === segs ? s * m : s * Math.min(Math.abs(x), m);
      };
      st.push([
        [clip(za), za],
        [clip(zb), zb],
      ]);
    }
    const at = (p, y) => [p[0], y + spring(p[1]), zz(p[1], g)];
    const top = S.face,
      mid = S.face + bev,
      s = x1 > x0 ? 1 : -1;
    const inset = (k, e) => {
      const p = st[k][e];
      return [p[0] - (k === 0 ? -s : k === segs ? s : 0) * bev, p[1] + (e ? -bev : bev)];
    };
    for (let k = 0; k < segs; k++) {
      const A0 = st[k][0],
        A1 = st[k][1],
        B0 = st[k + 1][0],
        B1 = st[k + 1][1];
      const a0 = inset(k, 0),
        a1 = inset(k, 1),
        b0 = inset(k + 1, 0),
        b1 = inset(k + 1, 1);
      flat([at(a0, top), at(b0, top), at(b1, top), at(a1, top)], [0, -1, 0], [0, 0, 0, 0]);
      for (const [P0, P1, p0, p1, o] of [
        [A0, B0, a0, b0, -1],
        [A1, B1, a1, b1, 1],
      ]) {
        if (lv < 2) flat([at(p0, top), at(p1, top), at(P1, mid), at(P0, mid)], [0, -1, o], [0, 0, 0.05, 0.05]);
        flat(
          [at(P0, lv < 2 ? mid : top), at(P1, lv < 2 ? mid : top), at(P1, floor), at(P0, floor)],
          [0, 0, o],
          [0.1, 0.1, 0.8, 0.8],
        );
      }
    }
    for (const [k, o] of [
      [0, -s],
      [segs, s],
    ]) {
      const P0 = st[k][0],
        P1 = st[k][1],
        c = toRim && k === segs ? 0.2 : 0.8;
      if (lv < 2)
        flat([at(inset(k, 0), top), at(inset(k, 1), top), at(P1, mid), at(P0, mid)], [o, -1, 0], [0, 0, 0.05, 0.05]);
      flat(
        [at(P0, lv < 2 ? mid : top), at(P1, lv < 2 ? mid : top), at(P1, floor), at(P0, floor)],
        [o, 0, 0],
        [0.1, 0.1, c, c],
      );
    }
  }
  const hw = (S.pitch - S.groove) / 2;
  for (let i = 0; i < 5; i++) {
    const z = 0.078 + i * S.pitch,
      zc = (x) => z - x * 0.4;
    for (const s of [-1, 1]) {
      if (i % 2 === 1 && i < 4 && lv < 2) {
        lug(s * 0.006, s * 0.034, zc, hw, false);
        lug(s * 0.044, s * 0.09, zc, hw, true);
      } else lug(s * 0.006, s * 0.09, zc, hw, true);
    }
  }
  for (let i = 0; i < 3; i++) {
    const z = -0.03 - i * 0.031,
      zc = (x) => z + x * 0.12;
    for (const s of [-1, 1]) lug(s * 0.006, s * 0.09, zc, 0.0095, true);
  }
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    const f = cross(
      [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]],
      [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]],
    );
    if (f[0] * N[a] + f[1] * N[a + 1] + f[2] * N[a + 2] < 0) {
      const s = I[t + 1];
      I[t + 1] = I[t + 2];
      I[t + 2] = s;
    }
  }
  return {
    positions: Float32Array.from(P),
    normals: Float32Array.from(N),
    uvs: Float32Array.from(U),
    edges: Float32Array.from(E),
    ao: Float32Array.from(A),
    indices: Uint32Array.from(I),
  };
}
let soles = null,
  solesFor = 0;
/*                                                                                                      */
export function dressBoots(L, model, o = {}) {
  if (
    !LEGS.boots ||
    (Array.isArray(LEGS.boots) && o.shot && !LEGS.boots.includes(o.shot)) ||
    !L?.LOD?.halves?.core ||
    o.px / trimOf(o.shot) > SOLE.build
  )
    return 0;
  const k = legStrength(o.strength),
    deep = clamp(1 + (k - 1) * 0.6, 0.5, 1.4);
  let n = 0;
  for (const p of model?.parts || []) {
    if (p.dense || !/^foot/.test(p.group || '') || !(p.zone === 'sole' || /-sole$/.test(p.name || ''))) continue;
    p.dense = {
      team: 'owner',
      reach: SOLE.far,
      farError: SOLE.far * trimOf(o.shot),
      far: 'base',
      maxTriangles: 12000,
      reduce: 'levels',
      shadow: 'same',
      build: (info) => {
        const b = L.toMesh(info.base);
        if (!b?.positions?.length) return null;
        const bb = L.boundsOf(b.positions);
        if (Math.abs(bb.min[2] - (Z0 - 0.004)) > 0.01 || Math.abs(bb.max[0] - 0.082) > 0.01) return null;
        if (!soles || solesFor !== deep) {
          solesFor = deep;
          soles = SOLE.err.map((error, i) => ({ ...soleMesh(i, deep), error }));
        }
        return { levels: soles };
      },
    };
    n++;
  }
  return n;
}

export const SOLE_BODY = /* wgsl */ `
  if ((x.user.x >> 24u) == 90u && (x.user.x & 255u) == 4u && i.edge > 71.0 && i.edge < 79.0) {
    let dsl_c = unpack4x8unorm(x.user.y).rgb; let dsl_k = saturate((i.edge - 72.0) / 6.0);
    //                                           
    o.s.albedo = dsl_c * dsl_c * i.tint * (1.0 - 0.4 * dsl_k); o.s.n = i.ng; o.occl = i.ao;
    o.selfShadow = max(o.selfShadow, 0.45 * dsl_k);
  }
`;
