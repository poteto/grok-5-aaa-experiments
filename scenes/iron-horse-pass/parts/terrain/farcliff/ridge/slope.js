import { clamp, sat, mix, sstep, rand, blur } from '../../range/rutil.js';
import { wrapChart } from './chart.js';
import { tiles, tb } from './tiles.js';
import { fracture } from './fracture.js';
const F32 = (n) => new Float32Array(n);
const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export function buildSlope(S, data, sunDir, P, keep = false) {
  const C = wrapChart(S, data),
    { nu, nv, NN, cell, cu, cv, cs, cc, CN, K } = C;
  const R = rand(S.seed || 3),
    rr = (a, b) => a + (b - a) * R(),
    T = tiles();
  const Hs = C.cblur(C.D, 6);
  const ord = Int32Array.from({ length: CN }, (_, i) => i).sort((a, b) => Hs[b] - Hs[a]);
  const fl = F32(CN).fill(1),
    nb = [-1, 1, -cu, cu, -cu - 1, -cu + 1, cu - 1, cu + 1];
  for (const k of ord) {
    const c = k % cu,
      r = (k / cu) | 0;
    if (!c || !r || c === cu - 1 || r === cv - 1) continue;
    let tot = 0;
    for (let d = 0; d < 8; d++) {
      const s = Hs[k] - Hs[k + nb[d]];
      if (s > 0) tot += s * s;
    }
    if (tot > 0)
      for (let d = 0; d < 8; d++) {
        const s = Hs[k] - Hs[k + nb[d]];
        if (s > 0) fl[k + nb[d]] += (fl[k] * s * s) / tot;
      }
  }
  for (let k = 0; k < CN; k++) fl[k] = sat((Math.log(fl[k]) - 1.5) / 3.5);
  const flow = C.cblur(fl, cc);
  const wide = C.cblur(Hs, 20),
    rib = F32(CN),
    stp = F32(CN),
    gx = F32(CN),
    gy = F32(CN);
  for (let r = 1; r < cv - 1; r++)
    for (let c = 1; c < cu - 1; c++) {
      const k = r * cu + c;
      gx[k] = (Hs[k + 1] - Hs[k - 1]) / (2 * cc);
      gy[k] = (Hs[k + cu] - Hs[k - cu]) / (2 * cc);
      stp[k] = Math.hypot(gx[k], gy[k]);
      rib[k] = clamp((Hs[k] - wide[k]) / 3, -1.5, 1.5);
    }
  const b0 = C.cblur(
      Float32Array.from(K.rock, (v, k) => sat(v + K.scree[k])),
      24,
    ),
    s0 = C.cblur(K.scree, 16);
  const base = F32(CN),
    wgt = F32(CN);
  let m0 = 0,
    m1 = 0,
    n = 0;
  for (let r = 0; r < cv; r++)
    for (let c = 0; c < cu; c++) {
      const k = r * cu + c,
        e = Math.min(c, r, cu - 1 - c, cv - 1 - r) * cc;
      wgt[k] = sstep(cc, 80, e) * K.seen[k] * (1 - sstep(0.3, 0.7, K.forest[k])) * sstep(0.5, 0.65, K.ny[k]);
      base[k] = 0.45 * b0[k] + 0.45 * sstep(0.6, 1.5, stp[k]) + 0.25 * rib[k] - 0.45 * flow[k];
      if (wgt[k] > 0.5) {
        m0 += b0[k];
        m1 += base[k];
        n++;
      }
    }
  const shift = n ? (m0 - m1) / n + (S.bias ?? 0.16) : 0;
  const B0 = C.up(base),
    W = C.up(C.cblur(wgt, 12)),
    H = C.up(Hs),
    FL = C.up(flow),
    ST = C.up(stp),
    SC = C.up(s0),
    GX = C.up(gx),
    GY = C.up(gy),
    RB = C.up(rib);
  const dmg = F32(NN).fill(0.5),
    mask = new Uint8Array(NN);
  for (let k = 0; k < NN; k++) mask[k] = W[k] > 0.01 ? 1 : 0;
  const F = fracture(nu, nv, cell, R, {
    sets: [
      { a: 1.2, w: 1.2, sp: 0.15, kind: 0 },
      { a: 0.1, w: 1, sp: 0.25, kind: 1 },
      { a: 2.2, w: 0.5, sp: 0.3, kind: 2 },
    ],
    dmg,
    mask,
    min: 6,
    calm: 22,
    broken: 10,
    bigSize: 50,
    amp: 0.06,
    tilt: 0.25,
    tone: 0.4,
    cap: 3,
    gain: () => 1,
    scale: 1.5,
  });
  const A = new Uint8Array(NN * 4),
    Bm = new Uint8Array(NN * 4);
  const lx = sunDir[0],
    ly = -sunDir[2];
  const cov = F32(NN),
    scr = F32(NN),
    wet = F32(NN);
  let sumE = 0,
    cnt = 0;
  const E = F32(NN);
  for (let j = 1; j < nv - 1; j++)
    for (let i = 1; i < nu - 1; i++) {
      const k = j * nu + i;
      if (!mask[k]) continue;
      const u = i * cell,
        v = j * cell,
        L = F.leaves[F.id[k]],
        g = F.bigs[F.big[k]];
      const gr = g ? g.r - 0.5 : 0;
      const ph = (H[k] + 0.25 * u + 0.1 * v + 10 * tb(T.a, u * 0.3, v * 0.3)) / 30,
        bf = ph - Math.floor(ph);
      const bench = sstep(0.0, 0.08, bf) * sstep(0.4, 0.25, bf) * sstep(-0.3, 0.5, tb(T.a, u * 0.5 + 90, v * 0.5));
      const ax = Math.abs(GX[k]),
        ay = Math.abs(GY[k]),
        wx = sstep(0.3, 0.7, ax / (ax + ay + 1e-3));
      const strip = mix(
        tb(T.s2, u * 1.1, v * 0.9) + 0.6 * tb(T.s, u * 0.6, v * 1.2),
        tb(T.s2, v * 1.1 + 70, u * 0.9) + 0.6 * tb(T.s, v * 0.6 + 50, u * 1.2),
        wx,
      );
      const riser =
        sstep(0.45, 0.55, bf) * sstep(0.8, 0.65, bf) * sstep(-0.4, 0.4, tb(T.a, u * 0.6 + 30, v * 0.6 + 60));
      let c = B0[k] + shift + 0.3 * gr + 0.25 * (L.r - 0.5) + 0.22 * strip - 0.4 * bench + 0.3 * riser;
      const chute =
        sstep(0.35, 0.7, FL[k]) *
        sstep(0.5, 0.8, ST[k]) *
        sstep(0.1, 0.4, SC[k] + 0.2 * tb(T.a, u * 0.4, v * 0.4 + 50));
      wet[k] = sat(0.45 + 0.8 * FL[k] - 0.35 * RB[k] + 0.2 * bench + 0.3 * strip + 0.3 * (L.r - 0.5));
      scr[k] = chute;
      cov[k] = Math.max(0.5 + (c - 0.5) * 1.6, chute);
      const fx = (F.off[k + 1] - F.off[k - 1]) / (2 * cell),
        fy = (F.off[k + nu] - F.off[k - nu]) / (2 * cell);
      E[k] = clamp(1 - 2.2 * (fx * lx + fy * ly) + 0.2 * RB[k], 0.3, 1.8);
      if (cov[k] > 0.5) {
        sumE += E[k];
        cnt++;
      }
    }
  const mE = cnt ? sumE / cnt : 1;
  for (let k = 0; k < NN; k++) {
    const o = k * 4;
    if (!mask[k] || F.id[k] < 0) {
      A[o] = 102;
      A[o + 1] = 170;
      A[o + 2] = 102;
      A[o + 3] = 128;
      Bm[o] = 128;
      continue;
    }
    const g = F.bigs[F.big[k]],
      ag = g ? g.age : 0.6;
    const al = mix(0.95 + 0.15 * F.tone[k] + 0.4 * (0.6 - ag) - 0.2 * F.line[k] - 0.2 * FL[k], 1.07, scr[k]);
    A[o] = e8(mix(E[k] / mE, 1, scr[k]) / 2.5);
    A[o + 1] = e8((1 - 0.25 * FL[k] - 0.2 * F.open[k]) / 1.5);
    A[o + 2] = e8(al / 2.5);
    A[o + 3] = e8(0.5 + 0.3 * (0.6 - ag));
    Bm[o] = e8(cov[k]);
    Bm[o + 1] = e8(scr[k]);
    Bm[o + 2] = e8(W[k]);
    Bm[o + 3] = e8(mix(wet[k], 0.6, sstep(0.4, 0.7, cov[k])));
  }
  const out = {
    A,
    Bm,
    geoC: F32(CN),
    covC: C.down(Float32Array.from(cov, sat)),
    talC: C.down(scr),
    wc: C.down(W),
    gc: C.down(W),
    key: [lx * 0.7, ly * 0.7, 0.7],
    mE,
    mA: 1,
    shade: 0,
    count: {},
  };
  if (keep) Object.assign(out, { C, G: { cuts: [] } });
  return out;
}
