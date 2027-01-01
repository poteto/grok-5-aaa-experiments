import { makeRng, makeNoise } from '../../../engine/rng.js';
import { TAU, add, sub, mul, cross, norm, mix, sstep, clamp, DensityGrid, aoDirs, integrateCurve } from './util.js';

export function magnificaDims(size) {
  const k = size / 0.86;
  const L0 = 0.112 * Math.pow(k, 0.6);
  const Rd = size / 2 - 0.78 * L0;
  return { Rd, L0, H: 0.018 * Math.sqrt(k), Rc: 0.47 * Rd, tr: 0.0052 * Math.pow(k, 0.4) };
}

export const TIERS = [
  { count: 2200, trK: 1.06, lodBias: 2.7, casters: 0.28 },
  { count: 1300, trK: 1.3, lodBias: 2.6, casters: 0.25 },
  { count: 800, trK: 1.5, lodBias: 1.8, casters: 0 },
];

export const SLIST = [0, 0.22, 0.43, 0.62, 0.79, 0.92, 1.0];
export const NP = SLIST.length;

export const TS = 12;

const wrapA = (a) => a - TAU * Math.floor(a / TAU + 0.5);
const gauss = (d, w) => Math.exp(-(d * d) / (w * w));

export function discShape(seed, D) {
  const rng = makeRng(seed ^ 0x51ed27);
  const noise = makeNoise(seed ^ 0x77a1);
  const { Rd } = D;
  const R = (a, b) => a + (b - a) * rng.next();
  const hand = rng.next() < 0.5 ? -1 : 1;
  const A = (a) => a * hand;
  const yaw = rng.next() * TAU;
  const lobes = [
    { a: A(R(-0.5, -0.1)), w: R(0.7, 0.95), k: R(0.1, 0.15) },
    { a: A(R(1.5, 2.0)), w: R(0.45, 0.6), k: R(0.08, 0.13) },
    { a: A(R(-1.9, -1.5)), w: R(0.5, 0.7), k: R(0.06, 0.12) },
    { a: A(R(0.75, 1.05)), w: R(0.22, 0.3), k: -R(0.06, 0.09) },
    { a: A(R(2.6, 3.0)), w: R(0.5, 0.7), k: -R(0.06, 0.1) },
  ];
  const folds = [
    { a: A(R(2.2, 2.5)), q: R(0.45, 0.55), w: R(1.1, 1.25), l: 0.75, h: R(0.32, 0.37), tw: A(0.5) },
    { a: A(R(-2.3, -1.9)), q: R(0.62, 0.75), w: R(0.4, 0.55), l: 0.4, h: R(0.1, 0.13), tw: A(-0.6) },
    { a: A(R(0.9, 1.25)), q: R(0.72, 0.85), w: R(0.25, 0.35), l: 0.3, h: R(0.1, 0.14), tw: A(0.8) },
    { a: A(R(-1.15, -0.8)), q: R(0.6, 0.72), w: R(0.3, 0.4), l: 0.35, h: R(0.1, 0.14), tw: A(0.4) },
  ];
  for (let i = 0; i < 7; i++)
    folds.push({
      a: R(0, TAU),
      q: R(0.75, 0.98),
      w: R(0.08, 0.2),
      l: R(0.15, 0.3),
      h: R(0.03, 0.08) * (rng.next() < 0.3 ? -0.6 : 1),
      tw: R(-1, 1),
    });
  for (let i = 0; i < 6; i++) lobes.push({ a: R(0, TAU), w: R(0.1, 0.25), k: R(-0.05, 0.05) });
  const NA = 128,
    NR = 16,
    rt = new Float32Array(NA),
    ht = new Float32Array(NA * (NR + 1));
  let area = 0;
  for (let i = 0; i < NA; i++) {
    const th = (i / NA) * TAU;
    let r = 1;
    for (const L of lobes) r += L.k * gauss(wrapA(th - L.a), L.w);
    rt[i] = r;
    area += r * r;
    for (let j = 0; j <= NR; j++) {
      const q = j / NR;
      let h = 0.1 * (1 - q * q);
      for (const f of folds)
        h += f.h * gauss(wrapA(th - f.a - f.tw * (q - f.q)), (f.w / Math.max(q, 0.45)) * 0.7) * gauss(q - f.q, f.l);
      h += 0.04 * noise.noise3(Math.cos(th) * q * 2.2 + 5, Math.sin(th) * q * 2.2, 1.3);
      ht[i * (NR + 1) + j] =
        Math.max(h, -0.02) * sstep(0, 0.25, q) * (1 - 0.85 * sstep(0.78, 1.0, q)) + 0.1 * (1 - sstep(0, 0.25, q));
    }
  }
  const norm_ = 1 / Math.sqrt(area / NA);
  const look = (th) => {
    const f = ((((th / TAU) % 1) + 1) % 1) * NA,
      i = Math.floor(f);
    return [i % NA, (i + 1) % NA, f - i];
  };
  const discR = (th) => {
    const [a, b, u] = look(th);
    return Rd * norm_ * mix(rt[a], rt[b], u);
  };
  const relief = (q, th) => {
    const [a, b, u] = look(th),
      f = clamp(q, 0, 1) * NR,
      j = Math.min(Math.floor(f), NR - 1),
      v = f - j,
      W = NR + 1;
    return Rd * mix(mix(ht[a * W + j], ht[a * W + j + 1], v), mix(ht[b * W + j], ht[b * W + j + 1], v), u);
  };
  const fold = (th) => clamp((relief(0.65, th) / (0.3 * Rd)) * 2 - 1, -1, 1);
  return { discR, relief, fold, yaw, tall: folds[0].a };
}

export function discNormal(P, q, th, e = 0.03) {
  const a = P(Math.max(q - e, 0), th),
    b = P(Math.min(q + e, 1), th);
  const c = P(q, th - e / Math.max(q, 0.2)),
    d = P(q, th + e / Math.max(q, 0.2));
  const n = norm(cross(sub(d, c), sub(b, a)));
  return n[1] < 0 ? mul(n, -1) : n;
}

export function genCrown(spec) {
  const D = magnificaDims(spec.size),
    T = TIERS[spec.tier];
  const { Rd, L0 } = D,
    tr = D.tr * T.trK;
  const rng = makeRng(spec.seed),
    noise = makeNoise(spec.seed ^ 0x2f6b);
  const S = discShape(spec.seed, D);
  const P = (q, th) => {
    const r = q * S.discR(th);
    return [Math.cos(th) * r, S.relief(q, th), Math.sin(th) * r];
  };
  const R = (a, b) => a + (b - a) * rng.next();
  const G3 = () => (rng.next() + rng.next() + rng.next() - 1.5) * 1.15;
  const count = Math.round(T.count * Math.pow(Rd / D.tr / (0.352 / 0.0052), 1.7));
  const q0 = 0.07,
    pitch = Math.sqrt((Math.PI * Rd * Rd) / count);
  const tents = [];
  const nf = Math.round(count * 0.13);
  for (let i = 0; i < count; i++) {
    const fringe = i >= count - nf;
    let th = fringe ? R(0, TAU) : (i * 2.39996) % TAU;
    let q = fringe ? R(0.97, 1.0) : Math.sqrt(mix(q0 * q0, 1, (i + rng.next()) / (count - nf)));
    const r0 = q * Rd;
    th = (th + (G3() * pitch * 0.8) / r0 + TAU) % TAU;
    q = clamp(q + (G3() * pitch * 0.8) / Rd, q0, 1);
    const c = Math.cos(th),
      s = Math.sin(th),
      out = [c, 0, s];
    const base = P(q, th);
    const n = discNormal(P, q, th, 0.05);
    const up = norm(add(mul(n, 0.45), [0, 0.55, 0]));
    const margin = sstep(0.7, 1.0, q);
    const bx = base[0] / Rd,
      bz = base[2] / Rd;
    const fx = noise.noise3(bx * 1.3, 0.5, bz * 1.3),
      fz = noise.noise3(bx * 1.3, 4.5, bz * 1.3);
    const cl = noise.noise3(bx * 3.1, 2.5, bz * 3.1),
      cl2 = noise.noise3(bx * 5.3, 7.5, bz * 5.3);
    const crest = S.relief(q, th) / (0.3 * Rd);
    const clump = noise.noise3(bx * 2.2, 11.5, bz * 2.2);
    let Lk = clamp(1 + 0.2 * G3() + 0.26 * cl + 0.16 * clump + 0.1 * crest, 0.78, 1.25) * mix(1.1, 0.95, q);
    const style = rng.next() + 0.5 * clump;
    const own = R(0, TAU),
      ownK = R(0.1, 0.5);
    const ok_ = 0.05 + 2.2 * sstep(0.35, 1.0, q);
    let dx = c * ok_ + fx * 1.8 + Math.cos(own) * ownK,
      dz = s * ok_ + fz * 1.8 + Math.sin(own) * ownK;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    let lean = clamp(mix(0.15, 0.65, q * q) + margin * 0.35 + (fringe ? 0.3 : 0) + 0.25 * G3() + 0.25 * cl2, 0, 1.5);
    let curl = mix(0.6, 0.8, q) + margin * 0.8 + (fringe ? 0.4 : 0) + 0.5 * G3() + 0.5 * cl;
    let lat = 0.6 * G3() + 0.7 * cl2;
    let cp = R(0.6, 1.8);
    let w1 = R(0.35, 1.3) * (rng.next() < 0.5 ? -1 : 1),
      w2 = R(-1.2, 1.2),
      wf = R(1.2, 2.2);
    const wp = R(0, TAU);
    let thick = 1;
    if (style < 0.2) {
      Lk *= 0.92;
      thick = 1.1;
      curl *= 0.75;
      lat *= 0.7;
      w1 *= 0.6;
      w2 *= 0.6;
      lean *= 0.85;
    } else if (style < 0.45) {
      Lk *= 1.06;
      thick = 0.95;
      w1 = R(1.3, 1.9) * (rng.next() < 0.5 ? -1 : 1);
      w2 = R(-1.5, 1.5);
      wf = R(1.6, 2.1);
    } else if (style > 0.8) {
      Lk *= 1.04;
      thick = 0.97;
      curl = Math.max(curl, 0.4) + R(0.3, 0.6);
      cp = R(1.6, 2.3);
      lat += R(-0.5, 0.5);
    } else if (style > 0.68) {
      lean = Math.min(1.5, lean + R(0.12, 0.28));
      curl += R(0.15, 0.4);
      cp = R(0.4, 0.8);
    }
    const L = L0 * Math.min(Lk, 1.28);
    const d0 = norm([
      up[0] * Math.cos(lean) + dx * Math.sin(lean),
      up[1] * Math.cos(lean),
      up[2] * Math.cos(lean) + dz * Math.sin(lean),
    ]);
    const ax = dz,
      az = -dx;
    const pts = integrateCurve(base, d0, L, SLIST, (sv, Tg, w) => {
      let k = curl * (cp + 1) * Math.pow(sv, cp) + w1 * Math.sin(sv * Math.PI * wf + wp);
      const l = lat + w2 * Math.cos(sv * Math.PI * wf * 0.8 + wp * 1.7);
      if (k > 0 && Tg[1] < -0.2) k *= mix(0.2, 1, margin);
      const lx = Tg[1] * az,
        ly = Tg[2] * ax - Tg[0] * az,
        lz = -Tg[1] * ax;
      const ll = Math.hypot(lx, ly, lz) || 1;
      w[0] = ax * k + (lx / ll) * l;
      w[1] = (ly / ll) * l;
      w[2] = az * k + (lz / ll) * l;
    });
    const rr = tr * clamp((1.0 + 0.2 * G3() + 0.12 * cl2) * thick * Math.pow(L / L0, -0.25), 0.82, 1.28);
    const taper = R(0.88, 1.0),
      swell = R(0.04, 0.18);
    const rad = SLIST.map((sv) => rr * mix(1.08, taper, sstep(0, 0.6, sv)) * (1 + swell * sstep(0.65, 0.95, sv)));
    tents.push({ th, q, pts, rad, n, cl, cl2, rnd: [rng.next(), rng.next(), rng.next(), rng.next(), rng.next()] });
  }
  const big = Math.sqrt(Rd / 0.33),
    cell = 0.03 * big;
  const mn = [1e9, 1e9, 1e9],
    mx = [-1e9, -1e9, -1e9];
  for (const t of tents)
    for (const p of t.pts)
      for (let k = 0; k < 3; k++) {
        if (p[k] < mn[k]) mn[k] = p[k];
        if (p[k] > mx[k]) mx[k] = p[k];
      }
  const Gd = new DensityGrid(
    mn.map((v) => v - cell * 2),
    mx.map((v) => v + cell * 2),
    cell,
  );
  for (const t of tents)
    for (let i = 1; i < NP; i++) Gd.segment(t.pts[i - 1], t.pts[i], (t.rad[i - 1] + t.rad[i]) * 0.5, 0.55);
  const dirs = aoDirs(10);
  const cache = new Float32Array(Gd.d.length).fill(-1);
  const [n0, n1, n2] = Gd.n;
  const at = (i, j, k) => {
    const id = (k * n1 + j) * n0 + i;
    if (cache[id] < 0) {
      const p = [Gd.min[0] + i * cell, Gd.min[1] + j * cell, Gd.min[2] + k * cell];
      const th = Math.atan2(p[2], p[0]),
        q = Math.hypot(p[0], p[2]) / S.discR(th);
      cache[id] = Gd.visibilityFast(p, dirs, 0.22 * big, q < 1 ? S.relief(q, th) - 0.015 : -0.04);
    }
    return cache[id];
  };
  const vis = (p) => {
    const f = [0, 1, 2].map((k) => clamp((p[k] - Gd.min[k]) / cell, 0, [n0, n1, n2][k] - 1.001));
    const i = Math.floor(f[0]),
      j = Math.floor(f[1]),
      k = Math.floor(f[2]),
      u = f[0] - i,
      v = f[1] - j,
      w = f[2] - k;
    const sl = (kk) => mix(mix(at(i, j, kk), at(i + 1, j, kk), u), mix(at(i, j + 1, kk), at(i + 1, j + 1, kk), u), v);
    return mix(sl(k), sl(k + 1), w);
  };
  const n = tents.length;
  const pts = new Float32Array(n * NP * 3),
    rad = new Float32Array(n * NP),
    ao = new Float32Array(n * NP),
    sc = new Float32Array(n * TS);
  let tipSum = 0;
  tents.forEach((t, i) => {
    const b = t.pts[0];
    for (let k = 0; k < NP; k++) {
      const o = i * NP + k;
      pts[o * 3] = t.pts[k][0] - b[0];
      pts[o * 3 + 1] = t.pts[k][1] - b[1];
      pts[o * 3 + 2] = t.pts[k][2] - b[2];
      rad[o] = t.rad[k];
      ao[o] = vis(t.pts[k]);
      if (k === NP - 1) tipSum += ao[o];
    }
    sc.set([t.th, t.q, t.n[0], t.n[1], t.n[2], t.cl, t.cl2, ...t.rnd], i * TS);
  });
  const ex = Math.log(0.8) / Math.log(clamp(tipSum / n, 0.2, 0.95));
  for (let o = 0; o < ao.length; o++)
    ao[o] = clamp(Math.pow(ao[o], ex) * mix(0.8, 1.0, sstep(0, 0.5, SLIST[o % NP])), 0.15, 1);
  return { key: crownKey(spec), n, pts, rad, ao, sc };
}

export const crownKey = (s) => `${s.seed}:${s.size.toFixed(3)}:${s.tier}`;
