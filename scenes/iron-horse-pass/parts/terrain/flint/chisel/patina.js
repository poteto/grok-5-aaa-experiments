//
//
import { rng, gn, tg, tfbm, fbm, blur, noiseTable } from './fnoise.js';
import { h3, sat, ss, mix } from './noise.js';
noiseTable();

//
export const KINDS = [
  { wear: 0.36, tone: 1.04, warm: -0.05, grain: 0.3, lich: 0.25, rust: 0.3, wet: 0.8 },
  { wear: 0.7, tone: 0.91, warm: 0.15, grain: 0.9, lich: 0.5, rust: 0.45, wet: 0.95 },
  { wear: 0.6, tone: 0.98, warm: 0.0, grain: 0.7, lich: 0.9, rust: 0.3, wet: 0.75 },
  { wear: 0.5, tone: 1.01, warm: 0.35, grain: 0.5, lich: 0.35, rust: 0.85, wet: 0.85 },
  { wear: 0.74, tone: 0.86, warm: -0.15, grain: 0.6, lich: 0.4, rust: 0.35, wet: 1.25 },
  { wear: 0.52, tone: 1.04, warm: 0.1, grain: 0.5, lich: 0.8, rust: 0.65, wet: 1.25 },
];
const KEYS = ['wear', 'tone', 'warm', 'grain', 'lich', 'rust', 'wet'];
const MEAN = {};
for (const k of KEYS) MEAN[k] = KINDS.reduce((a, q) => a + q[k], 0) / KINDS.length;

//
export function castFaces(charts) {
  const G = new Map();
  for (const C of charts) {
    if (C.hid || C.s.ground || C.s.cap) continue;
    let g = G.get(C.gid);
    if (!g) G.set(C.gid, (g = { id: C.gid, s: C.s, a: 0, c: [0, 0, 0] }));
    const a = C.area * (C.scale > 2 ? 0.05 : 1);
    g.a += a;
    for (let i = 0; i < 3; i++) g.c[i] += C.c[i] * a;
  }
  const L = [...G.values()].sort((p, q) => q.a - p.a || p.id - q.id);
  for (const g of L) for (let i = 0; i < 3; i++) g.c[i] /= g.a || 1;
  const done = [],
    used = KINDS.map(() => 0),
    out = new Map();
  for (const g of L) {
    const s = g.s;
    let best = 0,
      bs = -1e9;
    const pin = s.cast;
    for (let k = 0; k < KINDS.length; k++) {
      let sc = h3(g.id, k, 911) * 1.6 - used[k] * 0.12;
      if (s.chr === 1) sc += k === 4 || k === 1 ? 0.8 : 0;
      if (s.chr === 2 || s.iron > 0.1) sc += k === 3 ? 1.2 : 0;
      if (s.chr === 3 || s.chr === 4) sc += k === 0 ? 1.0 : 0;
      sc += (s.age - 0.55) * (KINDS[k].wear - 0.5) * 3;
      if (g.a > 40) sc += k === 5 ? 1.5 : k === 4 ? -0.6 : 0;
      for (const d of done) {
        const r = Math.hypot(d.c[0] - g.c[0], d.c[1] - g.c[1], d.c[2] - g.c[2]),
          near = ss(9, 2, r) * Math.min(1, d.a / 8);
        if (near <= 0) continue;
        if (d.k === k) sc -= 2.2 * near;
        else {
          const A = KINDS[k],
            B = KINDS[d.k],
            dt = Math.abs(A.tone - B.tone);
          //
          sc -=
            near *
            (1.5 * (0.4 - Math.abs(A.grain - B.grain)) +
              12 * Math.max(0, dt - 0.1) +
              2.5 * Math.max(0, Math.abs(A.rust - B.rust) + Math.abs(A.lich - B.lich) - 0.7));
        }
      }
      if (sc > bs) {
        bs = sc;
        best = k;
      }
    }
    if (pin !== undefined) best = ['fresh', 'rind', 'lichen', 'rust', 'wash', 'sheet'].indexOf(pin);
    else if (g.a < 5 && best === 0) best = 1;
    g.k = best;
    if (g.a > 3) {
      done.push(g);
      used[best] += Math.min(1, g.a / 15);
    }
    //
    const own = ss(1, 8, g.a),
      F = { k: best };
    for (const k of KEYS) F[k] = mix(MEAN[k], KINDS[best][k], 0.3 + 0.7 * own);
    out.set(g.id, F);
  }
  return out;
}

//
function lattice(w, h, st, n, fn) {
  const cw = Math.ceil(w / st) + 2,
    ch = Math.ceil(h / st) + 2,
    A = [];
  for (let c = 0; c < n; c++) A.push(new Float32Array(cw * ch));
  const v = new Float32Array(n);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      fn(Math.min(w - 1, i * st), Math.min(h - 1, j * st), v);
      for (let c = 0; c < n; c++) A[c][j * cw + i] = v[c];
    }
  return { A, cw, ch, st };
}
function expand(Lt, c, w, h) {
  const { cw, st } = Lt,
    A = Lt.A[c],
    O = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    const fj = j / st,
      j0 = fj | 0,
      v = fj - j0;
    for (let i = 0; i < w; i++) {
      const fi = i / st,
        i0 = fi | 0,
        u = fi - i0,
        k = j0 * cw + i0;
      O[j * w + i] = (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + cw] * (1 - u) + A[k + cw + 1] * u) * v;
    }
  }
  return O;
}

//
function runoff(C, X, wetK) {
  const { w, h, t, hgt } = C,
    { G, NA, mask } = X;
  const st = Math.max(1, Math.round(0.07 / t)),
    cw = Math.ceil(w / st) + 2,
    ch = Math.ceil(h / st) + 2,
    cs = st * t,
    M = cw * ch;
  const Z = new Float32Array(M),
    In = new Uint8Array(M),
    Q = new Float32Array(M);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const k = Math.min(h - 1, j * st) * w + Math.min(w - 1, i * st);
      Z[j * cw + i] = hgt[k];
      In[j * cw + i] = mask[k] ? 1 : 0;
    }
  const Zs = blur(Z, cw, ch, 2, 1);
  //
  const src = new Float32Array(cw),
    len = new Float32Array(cw),
    top = new Int32Array(cw).fill(-1);
  for (let i = 0; i < cw; i++)
    for (let j = ch - 1; j >= 0; j--)
      if (In[j * cw + i]) {
        top[i] = j;
        break;
      }
  for (let i = 0; i < cw; i++) {
    const j = top[i] < 0 ? ch >> 1 : top[i],
      q = (Math.min(h - 1, j * st) * w + Math.min(w - 1, i * st)) * NA;
    const a = G[q] * 0.8 - G[q + 2] * 0.6;
    const big = 0.7 * gn(a * 0.35 + 3.3, 1.7) + 0.7 * gn(a * 0.9 + 9.1, 4.2),
      fine = gn(a * 2.3, 8.8 + X.ph * 0.3);
    src[i] =
      ss(0.55 - 0.2 * (wetK - 0.8), 0.9, big + 0.4 * fine) *
      (0.4 + 0.5 * sat(0.5 + fine)) *
      (X.bold ? 0.4 : 1) *
      0.5 *
      (1 - 0.5 * X.shK);
    len[i] = 1.5 + 6 * sat(0.3 + gn(a * 0.5 + 20, 5.5) * 1.4 + 0.4 * src[i]);
  }
  const R = rng(X.seed + 5),
    seep = new Float32Array(M);
  //
  let i0 = cw,
    i1 = 0;
  for (let i = 0; i < cw; i++)
    if (top[i] >= 0) {
      i0 = Math.min(i0, i);
      i1 = i;
    }
  const span = (i1 - i0) * cs,
    nr = span > 2 && !X.bold ? Math.min(2, Math.floor((span / 6) * wetK * 0.5 + R() * 0.8)) : 0;
  for (let n = 0; n < nr; n++) {
    let c = -1,
      lo = 1e9;
    for (let m = 0; m < 5; m++) {
      const i = (i0 + (i1 - i0) * ((n + 0.15 + 0.7 * R()) / nr)) | 0;
      if (top[i] >= 0 && top[i] < lo && In[Math.max(0, top[i] - 30) * cw + i]) {
        lo = top[i];
        c = i;
      }
    }
    if (c < 0) continue;
    const wd = (0.1 + 0.35 * R() * R() + (n === 0 ? 0.12 : 0)) / cs,
      s0 = 0.8 + 0.4 * R(),
      L = 3 + 7 * R();
    for (let d = -Math.ceil(wd * 1.6); d <= wd * 1.6; d++) {
      const i = c + d;
      if (i < 0 || i >= cw) continue;
      const v = s0 * Math.exp(-1.5 * (d / wd) * (d / wd)) * (0.8 + 0.4 * tg(i * 0.7 + n * 9, 3));
      if (v > src[i]) {
        src[i] = v;
        len[i] = L * (0.6 + 0.5 * v);
      }
    }
  }
  //
  const ns = Math.floor((X.area / 16) * wetK * 0.9 * (1 - 0.4 * X.shK) + R());
  for (let n = 0, tries = 0; n < ns && tries < 30; tries++) {
    const i = (2 + R() * (cw - 4)) | 0,
      j = (ch * (0.3 + 0.6 * R())) | 0,
      k = j * cw + i;
    if (!In[k] || j + 3 >= ch || Zs[k + 3 * cw] - Zs[k] < 0.012) continue;
    const wd = (0.08 + 0.3 * R() * R()) / cs,
      s0 = 0.6 + 0.5 * R();
    for (let d = -Math.ceil(wd); d <= wd; d++)
      if (i + d >= 0 && i + d < cw) seep[k + d] = Math.max(seep[k + d], s0 * (1 - (d / (wd + 1)) ** 2));
    n++;
  }
  //
  const row = new Float32Array(cw);
  for (let j = ch - 2; j >= 0; j--) {
    for (let i = 0; i < cw; i++) row[i] = Q[(j + 1) * cw + i];
    const o = j * cw;
    for (let i = 1; i < cw - 1; i++) {
      const q = row[i] * Math.exp((-cs * (1.5 + 1.2 * tg(i * cs * 1.5 + X.ph, j * cs * 0.6))) / len[i]);
      if (q < 0.003) continue;
      const g = (Zs[o + i - 1] - Zs[o + i + 1]) / (2 * cs),
        m = Math.max(-0.15, Math.min(0.15, g * 0.5 + 0.06 * tg(i * cs * 0.8 + X.ph, j * cs * 0.5)));
      const sp = 0.02;
      Q[o + i] += q * (1 - Math.abs(m) - 2 * sp);
      Q[o + i + (m > 0 ? 1 : -1)] += q * Math.abs(m);
      Q[o + i - 1] += q * sp;
      Q[o + i + 1] += q * sp;
    }
    for (let i = 0; i < cw; i++) {
      const k = o + i;
      if (In[k] && !In[k + cw] && (j === top[i] || top[i] - j > 25)) Q[k] = Math.max(Q[k], src[i]);
      if (seep[k] > Q[k]) Q[k] = seep[k];
    }
  }
  for (let k = 0; k < M; k++) Q[k] = Math.min(1.2, Q[k]);
  return { A: [Q, blur(Q, cw, ch, Math.max(2, Math.round(0.35 / cs)), 2)], cw, ch, st };
}

//
function inset(mask, w, h, t) {
  const st = Math.max(1, Math.round(0.1 / t)),
    cw = Math.ceil(w / st) + 2,
    ch = Math.ceil(h / st) + 2,
    cs = st * t,
    D = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) D[j * cw + i] = mask[Math.min(h - 1, j * st) * w + Math.min(w - 1, i * st)] ? 9 : 0;
  const dg = cs * 1.41;
  for (let j = 1; j < ch; j++)
    for (let i = 1; i < cw - 1; i++) {
      const k = j * cw + i;
      if (D[k]) D[k] = Math.min(D[k], D[k - 1] + cs, D[k - cw] + cs, D[k - cw - 1] + dg, D[k - cw + 1] + dg);
    }
  for (let j = ch - 2; j >= 0; j--)
    for (let i = cw - 2; i > 0; i--) {
      const k = j * cw + i;
      if (D[k]) D[k] = Math.min(D[k], D[k + 1] + cs, D[k + cw] + cs, D[k + cw + 1] + dg, D[k + cw - 1] + dg);
    }
  return expand({ A: [D], cw, ch, st }, 0, w, h);
}

//
export function prepare(C, X) {
  const { w, h, t, age, tone, jd, hgt } = C,
    N = w * h,
    { G, NA, F, shK } = X;
  const ox = X.ox + X.ph,
    oy = X.oy;
  //
  let ma = 0,
    mt = 0,
    n = 0;
  for (let k = 0; k < N; k += 7) {
    ma += age[k];
    mt += tone[k];
    n++;
  }
  ma /= n;
  mt /= n;
  const st = Math.max(2, Math.round(0.15 / t));
  const span = 1.2 * (F.k === 5 ? 1.3 : 1);
  const Lt = lattice(w, h, st, 6, (i, j, v) => {
    const x = i * t + ox,
      y = j * t + oy,
      q = (j * w + i) * NA;
    //
    const a = G[q] * 0.8 - G[q + 2] * 0.6 + (G[q] * 0.6 + G[q + 2] * 0.8) * 0.35,
      b = G[q + 1];
    v[0] = 0.9 * fbm(a * 0.36 + 31, b * 0.22, 3) + 0.3 * gn(x * 0.55, y * 0.35);
    v[1] = fbm(a * 0.4 + 50, b * 0.36, 3) + 0.15 * gn(x * 0.7 + 50, y * 0.6);
    v[2] = fbm(a * 0.65 + 90, b * 0.16 + 20, 3) + 0.12 * gn(x * 1.0 + 90, y * 0.3 + 20);
    v[3] = fbm(a * 0.15 + 7, b * 0.12, 2) + 0.15 * gn(x * 0.2 + 130, y * 0.16);
    v[4] = gn(a * 0.25 + 170, b * 0.25);
    v[5] = tfbm(a * 1.8 + 210, b * 1.1, 2);
  });
  const [A0, A1, A2, A3, A4, A5] = [0, 1, 2, 3, 4, 5].map((c) => expand(Lt, c, w, h));
  const wear = new Float32Array(N),
    grain = new Float32Array(N);
  const hb = X.hb,
    own = inset(X.mask, w, h, t),
    reach = 0.9;
  for (let k = 0; k < N; k++) {
    const q = k * NA,
      da = age[k] - ma,
      e = hgt[k] - hb[k];
    //
    const o = (own[k] = 0.3 + 0.7 * ss(0, reach, own[k] + A5[k] * 0.5));
    //
    const rim = ss(0.5, 0, G[q + 12]) * 0.12 + ss(0.01, 0.06, e) * 0.12,
      nook = ss(0.8, 0, G[q + 13]) * 0.15 + ss(0.01, 0.06, -e) * 0.1;
    const v = mix(MEAN.wear, F.wear, o) + span * (A0[k] * 1.1 + da * 0.6 + A5[k] * 0.22) + nook * 0.6 - rim * 0.6;
    wear[k] = ss(0.3, 0.75, v);
    grain[k] = ss(
      0.35,
      0.75,
      mix(mix(MEAN.grain, F.grain, o * 0.5), wear[k], 0.3) +
        (tone[k] - mt) * 2 * span +
        A5[k] * 0.3 +
        A1[k] * 0.4 +
        (C.rough[k] - 0.5) * 1.0,
    );
  }
  //
  let RT = new Float32Array(N);
  const dy = Math.max(2, Math.round(0.08 / t)) * w,
    dec = Math.exp(-t / 2);
  if (!X.isTop)
    for (let i = 0; i < w; i++) {
      const x = i * t + ox,
        gate = ss(-0.15, 0.25, tg(x * 1.3 + 77, 3.3)) * (0.7 + 0.4 * sat(0.5 + tg(x * 6, 8.1)));
      if (!gate) continue;
      let v = 0;
      for (let j = h - 1 - dy / w; j >= 0; j--) {
        const k = j * w + i;
        v *= dec;
        const s = hgt[k + dy] - hgt[k];
        if (s > 0.025) v = Math.max(v, gate * sat(s * 15));
        else if (!X.mask[k + dy] && X.mask[k]) v = Math.max(v, gate * 0.8);
        RT[k] = v;
      }
    }
  RT = blur(RT, w, h, 2, 1);
  let W1 = null,
    W2 = null;
  if (!X.isTop && X.falls) {
    const R = runoff(C, X, F.wet);
    W1 = expand(R, 0, w, h);
    W2 = expand(R, 1, w, h);
  }
  return { RT, own, wear, grain, A1, A2, A3, A4, A5, W1, W2, ox, oy };
}

//
export function apply(C, X, E, D) {
  const { w, h, t, jd, hgt, crack } = C,
    { G, NA, F, shK, live, fresh } = X;
  const { own, wear, grain, A1, A2, A3, A4, A5, W1, W2, ox, oy } = E;
  const K = 1 - 0.2 * shK,
    alb = D.alb;
  const gain = mix(X.calm ? 0.88 : 0.93, 1.05, shK);
  const toneF = (F.tone - 1) * K * mix(1, 1.3, shK),
    warmF = F.warm * K * 0.6;
  const coatD = 0.56,
    wetD = 0.42,
    rustK = K * (1.05 - 0.35 * shK);
  const fl = (fresh[0] + fresh[1] + fresh[2]) / 3,
    f0 = fresh[0],
    f1 = fresh[1],
    f2 = fresh[2];
  const warmS = 0.005 + 0.035 * shK;
  //
  const L1 = [0.86, 0.88, 0.68],
    L1b = [0.74, 0.79, 0.68],
    L2 = [1.06, 1.1, 1.03],
    L3 = [1.04, 0.88, 0.68],
    L4 = [0.55, 0.55, 0.53];
  const col2 = X.col2,
    bold = D.bold,
    hb = X.hb,
    lf = 2.0,
    darkK = mix(0.25, 0.1, shK),
    lichA = mix(0.68, 0.45, shK),
    crK = 0.22;
  const rind = [1.01, 0.995, 0.97],
    grime = 0.25,
    trace = 0.6;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (!live[k]) continue;
      const q = k * NA,
        x = i * t + ox,
        y = j * t + oy,
        wr = wear[k],
        o = own[k];
      let r = alb[k * 3],
        g = alb[k * 3 + 1],
        b = alb[k * 3 + 2];
      const lum = (r + g + b) / 3 / fl;
      const n1 = tg(x * 3.1 + 5, y * 2.6),
        n2 = tg(x * 8.3 + 31, y * 7.7),
        n3 = tg(x * 1.3 + 60, y * 0.45),
        n4 = tg(x * 17 + 13, y * 16);
      //
      const tn = gain * (1 + toneF * o) * (1 + (0.28 + 0.1 * shK) * K * A3[k]);
      const wm = warmF * 0.1 * o + A3[k] * 0.08 * K + warmS - 0.015 * (1 - wr) * (1 - shK);
      r *= tn * (1 + wm);
      g *= tn;
      b *= tn * (1 - wm * 1.2);
      //
      const ct =
          ss(
            0.18,
            0.76,
            wr * 0.95 + (0.3 * n3 + 0.3 * A5[k] + 0.28 * n1 + 0.17 * n2 + 0.09 * n4) * (0.45 + 0.55 * wr),
          ) * K,
        cm = mix(1, coatD, ct);
      r *= cm * mix(1, rind[0], ct);
      g *= cm * mix(1, rind[1], ct);
      b *= cm * mix(1, rind[2], ct);
      {
        //
        const gm =
          1 -
          grime *
            sat((1 - D.cav[k]) * 2.2 + ss(0.01, 0.08, hb[k] - hgt[k]) * 0.5 + ss(0.7, 0, G[q + 13]) * 0.5) *
            (0.75 + 0.4 * n1);
        r *= gm;
        g *= gm * (0.99 + 0.01 * gm);
        b *= gm * (0.97 + 0.03 * gm);
      }
      //
      let wt = 0,
        halo = 0;
      if (W1 && W2[k] > 0.005) {
        const th = tg(x * 7 + 11, y * 0.8) * 0.4 + n1 * 0.2 + n2 * 0.2 + n4 * 0.12;
        wt = sat((W1[k] * 1.7 + th * 0.6 * sat(W1[k] * 4 + W2[k] * 1.5)) * (0.75 + 0.3 * F.wet)) * K;
        wt = ss(0.24, 0.54, wt) * (0.75 + 0.25 * wr);
        halo = sat(W2[k] * 1.6);
      }
      if (G[q + 9] > 0.04) {
        const wa = G[q] * 0.8 - G[q + 2] * 0.6,
          th = tg(wa * 6 + 3, G[q + 1] * 0.8) * 0.35 + A5[k] * 0.3 + n1 * 0.15 + n2 * 0.18 + n4 * 0.12;
        wt = Math.max(wt, ss(0.36, 0.64, G[q + 9] * 1.2 + th) * trace * (0.7 + 0.3 * wr));
        halo = Math.max(halo, G[q + 9]);
      }
      if (bold && bold[k] > 0) {
        const th = tg(x * 8 + 21, y * 1.0) * 0.3 + n1 * 0.2 + n2 * 0.2 + n4 * 0.12 + A5[k] * 0.3;
        wt = Math.max(wt, ss(0.32, 0.58, bold[k] + th * 0.7) * 0.85 * (0.65 + 0.35 * wr));
        halo = Math.max(halo, bold[k]);
      }
      //
      const e = hgt[k] - hb[k];
      const rv =
        0.03 +
        A2[k] * 1.1 +
        A5[k] * 0.15 +
        (mix(MEAN.rust, F.rust, o) - 0.5) * 0.25 +
        ss(0.6, 0, jd[k]) * 0.15 +
        halo * 0.35 +
        E.RT[k] * 0.55 +
        n3 * 0.4 +
        tg(x * 4 + 140, y * 0.6) * 0.28 +
        n1 * 0.1 +
        n2 * 0.15 +
        n4 * 0.12 +
        ss(0.01, 0.06, -e) * 0.1;
      const ru = Math.min(1, (0.6 * ss(0.17, 0.41, rv) + 0.4 * ss(0.05, 0.55, rv)) * rustK) * (1 - 0.5 * wt);
      if (ru > 0) {
        r *= mix(1, 1.11, ru);
        g *= mix(1, 0.87, ru);
        b *= mix(1, 0.64, ru);
      }
      if (wt > 0) {
        const m = mix(1, wetD, wt);
        r *= m * mix(1, 0.97, wt);
        g *= m;
        b *= m * mix(1, 1.02, wt);
      }
      //
      const cc = col2 ? col2[k] : 0;
      const dr =
        Math.max(
          mix(MEAN.lich, F.lich, o * 0.5) * 0.9 +
            0.12 +
            A1[k] * 1.4 +
            (G[q + 10] - 0.15) * 0.2 +
            ss(0.2, 0.6, G[q + 4]) * 0.2,
          cc * 1.15,
        ) *
        (0.6 + 0.4 * wr) *
        (1 - ss(0.15, 0.7, wt)) *
        (1 - 0.25 * ru) *
        K;
      if (dr > 0.35) {
        const wa = G[q] * 0.8 - G[q + 2] * 0.6 + (G[q] * 0.6 + G[q + 2] * 0.8) * 0.35,
          wb = G[q + 1];
        const l1 = tfbm(wa * lf + 40, wb * lf, 3, 0.6) + A5[k] * 0.6 + n2 * 0.22,
          th = 0.85 - Math.min(dr, 1.15) * 0.8;
        const m1 = ss(th - 0.02, th + 0.12, l1) * (0.78 + 0.22 * sat(0.5 + n4 * 1.2));
        if (m1 > 0) {
          const sel = A4[k],
            pale = ss(0.1, 0.35, sel),
            sage = ss(-0.05, -0.3, sel),
            och = ss(0.1, 0.5, rv) * 0.8;
          const core = 0.95 + 0.1 * sat(0.5 + n1),
            base = (0.15 + 0.85 * Math.min(1.4, lum)) * gain * core * mix(1, 0.85, ct * 0.5);
          let c0 = mix(mix(L1[0], L1b[0], sage), L2[0], pale),
            c1 = mix(mix(L1[1], L1b[1], sage), L2[1], pale),
            c2 = mix(mix(L1[2], L1b[2], sage), L2[2], pale);
          c0 = mix(c0, L3[0], och);
          c1 = mix(c1, L3[1], och);
          c2 = mix(c2, L3[2], och);
          const a = m1 * lichA * mix(1, 0.85, pale);
          r = mix(r, f0 * c0 * base * (1 + warmS), a);
          g = mix(g, f1 * c1 * base, a);
          b = mix(b, f2 * c2 * base * (1 - warmS), a);
          grain[k] = Math.max(grain[k], 0.55 * m1);
        }
        //
        const l2 = tg(wa * 3 + 90, wb * 2.8) * 0.8 + n2 * 0.25 + A5[k] * 0.6,
          m2 = ss(th + 0.45, th + 0.75, -l2) * darkK * (1 - m1);
        if (m2 > 0) {
          const base = gain * (0.6 + 0.4 * Math.min(1.3, lum));
          r = mix(r, f0 * L4[0] * base, m2);
          g = mix(g, f1 * L4[1] * base, m2);
          b = mix(b, f2 * L4[2] * base, m2);
        }
      }
      //
      if (crack[k] > 0) {
        const c = 1 - crK * Math.min(1, crack[k] * 1.4) * (1 - 0.7 * ct);
        r *= c;
        g *= c;
        b *= c;
      }
      grain[k] *= 1 - 0.1 * wt;
      alb[k * 3] = r;
      alb[k * 3 + 1] = g;
      alb[k * 3 + 2] = b;
    }
}
