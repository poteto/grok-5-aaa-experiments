//
//
//
//
import { rng, clamp, sat, mix, ss, hsh, EW, pack4 } from '../fir/close/kit.js';
import { bakeConifer, CG } from '../fir/close/conifer-grow.js';
import { sliceModel, slicePlace } from '../fir/close/slices.js';
import { stockOnly, ascSettle } from './cap.js';
import { ascHeldCrown } from './crownpack.js';
import { ascPack } from './grade.js';

//
//
//
export const FIRS = [
  { id: 'F1', use: 'spire', share: 1.3, r: 0.095, env: 'spire', base: 0.1, rag: 0.8, fir: false, droop: 0.12, seed: 3 },
  {
    id: 'F3',
    use: 'mid',
    share: 1.2,
    r: 0.125,
    env: 'cone',
    base: 0.12,
    rag: 1.2,
    fir: false,
    droop: 0.15,
    lop: 0.12,
    seed: 7,
  },
  {
    id: 'F4',
    use: 'mid',
    share: 1.0,
    r: 0.11,
    env: 'column',
    base: 0.14,
    rag: 1.1,
    fir: true,
    bite: [
      [0.4, 0.06, -1],
      [0.75, 0.08, 1],
    ],
    seed: 11,
  },
  {
    id: 'F6',
    use: 'broad',
    share: 0.9,
    r: 0.175,
    env: 'ovoid',
    base: 0.1,
    rag: 1.3,
    fir: false,
    droop: 0.18,
    bite: [[0.6, 0.07, -1]],
    seed: 17,
  },
  {
    id: 'F8',
    use: 'edge',
    share: 1.0,
    r: 0.14,
    env: 'cone',
    base: 0.06,
    rag: 1.2,
    fir: false,
    lop: 0.6,
    lean: 0.03,
    seed: 23,
  },
  {
    id: 'F9',
    use: 'edge',
    share: 0.8,
    r: 0.13,
    env: 'ovoid',
    base: 0.1,
    rag: 1.3,
    fir: true,
    lop: -0.5,
    lean: -0.07,
    bend: 0.02,
    seed: 29,
  },
  {
    id: 'F10',
    use: 'worn',
    share: 0.7,
    r: 0.13,
    env: 'cone',
    base: 0.14,
    rag: 1.4,
    fir: false,
    waist: [0.5, 0.75],
    droop: 0.1,
    seed: 31,
  },
  { id: 'F11', use: 'worn', share: 0.6, r: 0.14, env: 'cone', base: 0.12, rag: 1.3, fir: true, cut: 0.2, seed: 37 },
  { id: 'F12', use: 'worn', share: 0.6, r: 0.12, env: 'spire', base: 0.14, rag: 1.4, fir: false, dead: 0.2, seed: 41 },
  { id: 'F15', use: 'young', share: 1.2, r: 0.17, env: 'cone', base: 0.03, rag: 0.7, fir: true, seed: 53 },
  { id: 'F16', use: 'young', share: 1.0, r: 0.13, env: 'spire', base: 0.04, rag: 0.9, fir: false, lop: 0.2, seed: 59 },
];

//
const ENV = {
  spire: (s) => 0.04 + Math.pow(s, 1.15) * 0.96,
  cone: (s) => 0.05 + 0.95 * Math.pow(sat(s / 0.92), 0.85) - 0.15 * ss(0.88, 1, s),
  column: (s) => (0.06 + 0.94 * Math.pow(sat(s / 0.45), 0.7)) * (1 - 0.2 * ss(0.8, 1, s)),
  skirt: (s) => 0.05 + 0.5 * Math.pow(sat(s / 0.6), 0.9) + 0.5 * ss(0.5, 0.85, s),
  ovoid: (s) => (0.08 + 0.92 * Math.pow(sat(s / 0.62), 0.62)) * (1 - 0.35 * ss(0.7, 1.02, s)),
  dome: (s) => (0.06 + 0.94 * Math.pow(sat(s / 0.55), 0.6)) * (1 - 0.3 * ss(0.75, 1.02, s)),
};

function shaper(H) {
  const R = rng(H.seed * 613 + 7),
    r1 = () => R() * 2 - 1,
    E = ENV[H.env];
  const top = H.cut ? 1 - H.cut : H.dead ? 1 - H.dead : 1,
    base = H.base,
    len = top - base,
    lop = H.lop || 0;
  //
  const runs = [0, 1].map(() => {
    const a = [];
    let s = 0,
      sg = R() < 0.5 ? 1 : -1;
    while (s < 1.1) {
      const w = 0.07 + 0.13 * R();
      if (R() < 0.8) sg = -sg;
      a.push([s, s + w, 1 + sg * (0.1 + 0.22 * R()) * H.rag]);
      s += w;
    }
    return a;
  });
  const runAt = (f, s) => {
    for (const q of runs[f]) if (s < q[1]) return q[2];
    return 1;
  };
  //
  const sOf = (y) =>
    H.cut
      ? sat((1 - y) / (1 - base))
      : H.dead
        ? sat((1 - H.dead * 0.5 - y) / (1 - H.dead * 0.5 - base))
        : sat((top - y) / len);
  const reach = (y, a) => {
    const s = sOf(y),
      c = Math.cos(a),
      f = c > 0 ? 0 : 1;
    let k = E(s) * mix(1, runAt(f, s), ss(0.02, 0.25, s) * (0.4 + 0.6 * Math.abs(c)));
    k *= 1 + lop * c * (c * lop > 0 ? 0.45 : 1.1);
    for (const [bs, bw, sd] of H.bite || [])
      if (c * sd > 0) k *= 1 - 0.75 * (1 - ss(bw * 0.5, bw * 1.3, Math.abs(s - bs)));
    if (H.waist) k *= 1 - H.waist[1] * (1 - ss(0.03, 0.1, Math.abs(s - H.waist[0])));
    if (H.cut) k *= 0.55 + 0.45 * ss(0, 0.1, top - y);
    return Math.max(0.008, H.r * k);
  };
  const cx = (y) => (H.lean || 0) * y * (1.3 - 0.5 * y) + (H.bend || 0) * Math.sin(y * 6 + H.seed) * y;
  let A = 0;
  for (let i = 0; i < 30; i++) {
    const y = base + ((i + 0.5) / 30) * len;
    A += ((reach(y, 0) + reach(y, Math.PI)) * len) / 30;
  }
  return {
    limbs(B, O) {
      const t0 = O.top,
        l0 = O.len;
      for (let i = B.length - 1; i >= 0; i--) {
        const b = B[i];
        if (b.s > 1) {
          if (b.y > base) B.splice(i, 1);
          continue;
        }
        const y = top - ((t0 - b.y) / l0) * len,
          was = Math.max(0.01, O.reach(b.y, b.a)),
          now = reach(y, b.a),
          s = sOf(y);
        const rel = clamp(b.l / was, 0.6, 1.25),
          c = Math.cos(b.a);
        const gone =
          (H.waist && Math.abs(s - H.waist[0]) < 0.05) ||
          (H.bite || []).some(([bs, bw, sd]) => c * sd > 0.3 && Math.abs(s - bs) < bw * 0.7) ||
          (lop * c < -0.2 && R() < 0.45 * ss(0.3, 0.6, s));
        b.y = y;
        b.s = clamp(s, 0.04, 1);
        if (gone) {
          if (R() < 0.5) {
            b.bare = 1;
            b.l = H.r * (0.25 + 0.4 * R());
          } else B.splice(i, 1);
          continue;
        }
        b.l = clamp(now * (b.bare ? 0.6 : rel) * (1 + 0.12 * r1() * H.rag), 0.01, 0.24);
        if (!b.bare) b.gr = (b.gr || 0) - (H.droop || 0) * 4;
      }
      if (H.cut)
        for (let k = 0; k < 4; k++)
          B.push({ y: top - 0.02 + 0.04 * R(), a: R() * 6.28, l: 0.02 + 0.03 * R(), s: 0.1, bare: 1 });
      if (H.dead)
        for (let k = 0; k < 12; k++)
          B.push({ y: top + H.dead * 0.85 * R(), a: R() * 6.28, l: 0.02 + 0.035 * R(), s: 0, bare: 1 });
      for (let k = 0; k < base * 30; k++)
        B.push({ y: base * (0.4 + 0.6 * R()), a: R() * 6.28, l: H.r * (0.2 + 0.4 * R()), s: 1.05, bare: 1 });
      Object.assign(O, { top, base, len, A: A * 0.85, reach, cx });
    },
    strokes(S, O, ex) {
      const d = S.d,
        n = S.n;
      if (H.cut) {
        //
        for (let i = 0; i < n; i++) {
          const p = i * 12;
          if (
            !d[p + 8] &&
            Math.min(d[p + 1], d[p + 4]) > top - 0.16 &&
            Math.abs(d[p] - cx(d[p + 1])) < 0.004 &&
            Math.abs(d[p + 2]) < 0.006 &&
            d[p + 4] > d[p + 1]
          ) {
            d[p + 1] = d[p + 4] = top - 0.1;
            d[p + 6] = d[p + 7] = 0;
          }
        }
        const rad = O.rad;
        O.rad = (y) => (y > top + 0.06 ? -0.01 : rad(Math.min(y, top - 0.15)) * (y > top ? 0.6 : 1));
        for (let k = 0; k < 40; k++) {
          const a = R() * 6.28,
            y = top - 0.06 * R(),
            l = reach(y, a) * (0.5 + 0.5 * R());
          ex.push(0, 0, 0, 0.2);
          S.add(cx(y), y, 0, cx(y) + Math.cos(a) * l, y + 0.03 * R(), Math.sin(a) * l, 0.008, 0.003, 0, 0, 0.8, 1);
        }
      }
      if (H.twin) {
        //
        const fy = 1 - H.twin,
          sd = H.seed & 1 ? 1 : -1,
          off = H.r * 1.05,
          tl = H.twin * 0.8,
          D = S.d.slice(0, n * 12),
          X = ex.slice(0, n * 4);
        const at = (y) => cx(y) + sd * off * ss(fy - 0.02, fy + 0.15, y);
        for (let k = 0; k < 8; k++) {
          const y0 = fy + (tl * k) / 8,
            y1 = fy + (tl * (k + 1)) / 8;
          ex.push(0, 0, 0, 0);
          S.add(at(y0), y0, 0, at(y1), y1, 0, 0.005 * (1 - k / 9), 0.005 * (1 - (k + 1) / 9), 1, 0, 0, 1);
        }
        for (let i = 0; i < n; i++) {
          const p = i * 12;
          if (D[p + 8] || D[p + 1] < 1 - H.twin * 1.1 || i % 3 === 0) continue;
          const m = (x, y) => {
            const yy = fy + ((y - (1 - H.twin * 1.1)) / (H.twin * 1.1)) * tl;
            return [at(yy) + (x - cx(y)) * 0.55, yy];
          };
          const [x0, y0] = m(D[p], D[p + 1]),
            [x1, y1] = m(D[p + 3], D[p + 4]);
          ex.push(X[i * 4], X[i * 4 + 1], X[i * 4 + 2], X[i * 4 + 3]);
          S.add(
            x0,
            y0,
            D[p + 2] * 0.7,
            x1,
            y1,
            D[p + 5] * 0.7,
            D[p + 6],
            D[p + 7],
            0,
            D[p + 9] - 0.2,
            D[p + 10] - 0.2,
            D[p + 11],
          );
        }
        O.A *= 1.1;
      }
    },
  };
}

export const FIR_MODELS = FIRS.map((h) => ({
  id: h.id,
  kind: 'conifer',
  w: h.r * 2,
  base: h.base,
  dens: 1,
  dead: 0,
  fir: h.fir,
  cls: 'mature',
  asc: h,
}));

export function growFir(H, sunEl) {
  const sp = {
    id: H.id,
    kind: 'conifer',
    w: 0.26,
    base: 0.1,
    dens: 1,
    lean: 0,
    bend: 0,
    limbs: [],
    gaps: [
      [0.5, 1, 0.001],
      [0.6, -1, 0.001],
      [0.7, 1, 0.001],
    ],
    trunk: 0.012,
    dead: H.dead || 0,
    L: [6, 14, 22, 30, 38, 44, 48, 40],
    R: [6, 15, 24, 28, 40, 42, 50, 44],
    cls: H.use === 'young' ? 'young' : H.use === 'worn' || H.use === 'broad' ? 'veteran' : 'mature',
    fir: H.fir,
    open: H.open || 0.5,
    irr: 1.2,
    tp: 0.9,
    side: 0,
    sd: 1,
    per: H.r > 0.15 ? 1.15 : 1.05,
    th: 1.05,
    wk: 1,
    clump: 1.1,
    sh0: 0.8,
    rise: 0,
    lift: 0,
    ascShape: shaper(H),
  };
  const K = bakeConifer(sp, H.seed, sunEl, { ...CG, fill: 1.0 });
  return K;
}

export function firBuild(sp, sunEl) {
  if (typeof sp === 'number') sp = FIR_MODELS[sp];
  const held = ascHeldCrown(sp, sunEl);
  if (held) return held;
  const K = growFir(sp.asc, sunEl);
  K.hard = 1;
  const B = sliceModel(K, K.O),
    f = new Float32Array(B.buf),
    u = new Uint32Array(B.buf);
  for (let j = 0; j < B.n; j++) {
    const v = u[j * EW + 12];
    u[j * EW + 12] = pack4((v & 255) / 255, ((v >> 8) & 255) / 255, ((v >> 16) & 255) / 255, 0.3);
  }
  //
  for (let j = 0; j < B.nFar; j++) {
    f[j * EW] *= 1.1;
    f[j * EW + 2] *= 1.1;
  }
  for (const m of B.mips) {
    const n = m.length / 10;
    for (let o = 6 * n; o < 7 * n; o += 4) m[o] = Math.min(255, m[o] * 1.7);
  }
  return B;
}

//
const FULL = new Set(['F3', 'F4', 'F6', 'F8', 'F15']);
//
const ODD = new Set(['F9', 'F10']);

//
export function firPrepare(prepare, MODELS, ctx, trees, sites) {
  const at = stockOnly(prepare, ctx, trees, sites, MODELS, FIR_MODELS);
  if (at < 0) return false;
  const mine = [],
    ms = [];
  trees.forEach((t, i) => {
    if (t.asc) {
      mine.push(t);
      ms.push(sites[i]);
    }
  });
  ascSettle(mine, ms);
  const got = new Map();
  trees.forEach((t, i) => {
    if (!t.asc) return;
    const s = sites[i],
      id = s.id,
      nb = [];
    s.near(t.x, t.z, 12, (o) => {
      if (got.has(o)) nb.push(got.get(o));
    });
    let best = 0,
      bc = 1e9;
    FIRS.forEach((h, k) => {
      let c = -Math.log(Math.max(1e-3, hsh(id * 31 + k * 7))) / h.share;
      const young = t.height < 8.5;
      if (t.ascFull && !FULL.has(h.id) && !(t.ascFull < 1 && ODD.has(h.id))) return;
      if ((h.use === 'young') !== young) c += young ? 2.5 : 4;
      if (h.use === 'edge') c += t.asc === 2 || s.openK > 0.7 ? -0.6 : 0.5;
      if (h.use === 'worn') c += t.asc === 2 ? -0.6 : 0.3;
      if (h.use === 'broad') c += s.crowd > 0.7 ? 1 : -0.2;
      if (h.use === 'spire') c += t.ascR > 0 ? -1.2 : t.height > 16 ? -0.4 : 0.3;
      if (h.use === 'broad' && t.ascR < 0) c -= 0.8;
      for (const q of nb) c += q === k ? 4 : FIRS[q].use === h.use ? 0.4 : 0;
      if (c < bc) {
        bc = c;
        best = k;
      }
    });
    got.set(t, best);
    s.pick = at + best;
  });
  return true;
}

export function firPlace(t, site, sp, R) {
  const id = (t.id ?? 0) | 0;
  slicePlace(t, site, R, 1);
  const c = R.col,
    l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2],
    m = [0.72, 1.12, 0.62],
    v = 0.88 + 0.24 * hsh(id + 61);
  R.col = c.map((q, k) => (q + (m[k] * l - q) * 0.3) * v);
  R.w = (t.ascW || 1) * (0.9 + 0.2 * hsh(id + 5)) * (t.ascR > 0 ? 0.93 : t.ascR < 0 ? 1.06 : 1);
  R.shape = ascPack(1, 0, t.ascDim || 0);
  if (t.lean > 0.14) {
    const a = t.leanYaw || 0;
    R.lean = [Math.cos(a) * t.lean, Math.sin(a) * t.lean];
  }
  if (t.ascFace !== undefined) R.Y = [Math.cos(t.ascFace), Math.sin(t.ascFace), 0, 0];
}
