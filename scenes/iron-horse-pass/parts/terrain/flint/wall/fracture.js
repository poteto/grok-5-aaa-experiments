import { rng, gn, fbm, blur } from './noise.js';
export { rng, gn, fbm, blur };
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
  ss = (a, b, v) => {
    const t = sat((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function fracture(o) {
  const { w, h, t } = o,
    S = o.scale || 1,
    N = w * h;
  let R = rng(o.seed || 1);
  const rr = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() + R() - 2) * 1.7;
  const hgt = new Float32Array(N),
    age = new Float32Array(N),
    tone = new Float32Array(N),
    iron = new Float32Array(N),
    crack = new Float32Array(N),
    jd = new Float32Array(N).fill(9),
    cid = new Int32Array(N),
    rough = new Float32Array(N);
  const sets0 = o.sets || [
    [1.5708 + 0.3, 1.0],
    [0.75, 0.4],
    [-0.35, 0.2],
  ];
  let sets = sets0;
  const amp = o.amp ?? 0.04,
    tilt = o.tilt ?? 0.025,
    minS = (o.min ?? 0.2) * S,
    ph0 = R() * 100,
    ampCap = (o.cap ?? 8) * S;
  const densAt = o.dens || ((x, y) => sat(0.5 + 0.8 * fbm((x / S) * 0.09 + ph0, (y / S) * 0.07, 2)));
  const GS = o.groups || [],
    grp = GS.map(() => new Int32Array(N));
  let gnext = 0;
  const glevel = [];
  const newG = (g) => {
    glevel.push(g);
    return gnext++;
  };
  let next = 0;
  function stats(L) {
    let cx = 0,
      cy = 0;
    const st = Math.max(1, L.length >> 8);
    let n = 0;
    for (let q = 0; q < L.length; q += st) {
      const k = L[q];
      cx += k % w;
      cy += (k / w) | 0;
      n++;
    }
    cx = (cx / n) * t;
    cy = (cy / n) * t;
    return [cx, cy, st];
  }
  function leaf(L, P) {
    const id = next++;
    for (let g = 0; g < GS.length; g++) if (P.g[g] < 0) P.g[g] = newG(g);
    for (let q = 0; q < L.length; q++) {
      const k = L[q];
      age[k] = P.age;
      tone[k] = P.tone;
      if (P.iron > iron[k]) iron[k] = P.iron;
      cid[k] = id;
      rough[k] = P.rough;
      for (let g = 0; g < GS.length; g++) grp[g][k] = P.g[g];
    }
  }
  function split(L, P, depth) {
    const size = Math.sqrt(L.length) * t;
    for (let g = 0; g < GS.length; g++) if (P.g[g] < 0 && size < GS[g]) P.g[g] = newG(g);
    if (L.length < 12) return leaf(L, P);
    const [cx, cy, st] = stats(L),
      d = densAt(cx, cy);
    const stop = mix((o.max ?? 2.6) * S, minS * 1.6, Math.pow(d, 0.8)) * (P.hard || 1);
    let quiet = P.quiet || 0;
    if (!quiet && (size < minS || (size < stop * Math.exp(gs() * 0.5) && depth > 1))) {
      if (size > minS * 1.5) hair(L, cx, cy, size);
      if (o.quietTo && size > o.quietTo) quiet = 1;
      else return leaf(L, P);
    }
    if (quiet && size < o.quietTo) return leaf(L, P);
    let best = null,
      bs = -1;
    for (const [a0, wt] of sets) {
      const a = a0 + (P.rot || 0) + gs() * (o.scatter ?? 0.12) * (size < S ? 1.6 : 1),
        nx = -Math.sin(a),
        ny = Math.cos(a);
      let lo = 1e9,
        hi = -1e9;
      for (let q = 0; q < L.length; q += st) {
        const k = L[q],
          u = (k % w) * t * nx + ((k / w) | 0) * t * ny;
        if (u < lo) lo = u;
        if (u > hi) hi = u;
      }
      const steep = Math.abs(Math.sin(a0)) > 0.9,
        early = o.steepFirst && size > o.steepFirst * S ? (steep ? 6 : 0.15) : 1;
      const sc = early * wt * Math.pow(hi - lo, o.elong ?? 1.0) * (0.4 + R());
      if (sc > bs) {
        bs = sc;
        best = { a, nx, ny, lo, hi };
      }
    }
    const { a, nx, ny, lo, hi } = best,
      span = hi - lo,
      dx = Math.cos(a),
      dy = Math.sin(a);
    if (span < t * 5) return leaf(L, P);
    const f = R() < 0.5 ? rr(0.1, 0.45) : rr(0.55, 0.9),
      c = lo + span * f,
      ph = R() * 200;
    const wob = Math.min(span * (o.wob ?? 0.04), 0.5 * S),
      jag = Math.min(0.015 * S, span * 0.012) * (o.jag ?? 1) + t * 0.25;
    const jogs = [],
      sc0 = cx * dx + cy * dy;
    if (size > 1.2 * S) {
      const nj = (R() * 4) | 0;
      for (let m = 0; m < nj; m++)
        jogs.push([sc0 + gs() * size * 0.6, gs() * Math.min(0.25 * S, span * 0.05), rr(0.1, 0.8) * S]);
    }
    const A = new Int32Array(L.length),
      B = new Int32Array(L.length);
    let na = 0,
      nb = 0;
    const big = sat(Math.log(size / minS) / Math.log(40));
    const cross = Math.abs(dy) < 0.8,
      longC = cross && o.crossMax && size > o.crossMax * S,
      longS = !cross && o.longMax && size > o.longMax * S,
      ck = (cross ? (o.crossK ?? 1) : 1) * (longC ? 0.15 : 1) * (longS ? 0.7 : 1) * (quiet ? 0.8 : 1);
    const open =
      size > (o.openMin ?? 1.5) * S && R() < (o.open ?? 0.35) * ck
        ? rr(0.01, 0.05) * S * (0.5 + big) * (o.openK ?? 1)
        : 0;
    const halo = R() < (o.halo ?? 0.25) && !quiet ? rr(0.3, 1) : 0,
      hw = Math.min(0.4 * S, size * 0.15);
    const reach = Math.min(2 * S, size * 0.5),
      relK = 1 / ((0.3 + big * 2) * (o.jdK ?? 1));
    const cv =
        rr(0.1, 0.95) *
        (R() < 0.25 ? 0.3 : 1) *
        (quiet ? (R() < 0.6 ? 0.9 : 0.2) : 1) *
        (longC ? 0.25 : cross && size > 2 * S ? 0.7 : 1),
      part = (depth > 2 && R() < (o.part ?? 0.5)) || !!longC || !!longS,
      s0 = sc0 + (longS ? gs() * size * 0.4 : 0),
      plen = size * (longC ? rr(0.2, 0.4) : longS ? rr(0.3, 0.6) : rr(0.5, 1.2)),
      psg = R() < 0.5 ? 1 : -1;
    const QA = child(1),
      QB = child(-1);
    let slo = 1e9,
      shi = -1e9;
    for (let q = 0; q < L.length; q += st) {
      const k = L[q],
        s = (k % w) * t * dx + ((k / w) | 0) * t * dy;
      if (s < slo) slo = s;
      if (s > shi) shi = s;
    }
    const mg = (shi - slo) * 0.1 + 2;
    slo -= mg;
    shi += mg;
    const ts = Math.max(t * 1.5, (shi - slo) / 2048),
      tn = Math.ceil((shi - slo) / ts) + 2,
      tab = new Float32Array(tn),
      gwT = new Float32Array(tn);
    for (let m = 0; m < tn; m++) {
      const s = slo + m * ts;
      let jg = 0;
      for (let e = 0; e < jogs.length; e++) {
        const J = jogs[e];
        jg += J[1] * sat((s - J[0]) / J[2]);
      }
      tab[m] =
        c +
        jg +
        wob * gn(s / (span * 1.3) + ph, ph) +
        wob * 0.3 * gn(s / (span * 0.3), ph + 7) +
        jag * gn(s / (0.12 * S), ph + 3) +
        jag * 0.5 * gn(s / (0.04 * S), ph + 5);
      gwT[m] = Math.max(t * 0.8, open ? open * (0.6 + 0.6 * gn(s / (0.5 * S), ph)) : 0);
    }
    const its = 1 / ts,
      lim2 = Math.min(reach, Math.max(halo ? hw : 0, t * 0.8, open * 1.3));
    for (let q = 0; q < L.length; q++) {
      const k = L[q],
        x = (k % w) * t,
        y = ((k / w) | 0) * t,
        s = x * dx + y * dy;
      let m = ((s - slo) * its) | 0;
      if (m < 0) m = 0;
      else if (m >= tn) m = tn - 1;
      const u = x * nx + y * ny - tab[m];
      const fm = part ? ss(-plen, plen * 0.3, (s - s0) * psg) : 1,
        D = u < 0 ? QA : QB;
      hgt[k] += fm * (D.o + D.gx * x + D.gy * y);
      if (u < 0) A[na++] = k;
      else B[nb++] = k;
      const ad = u < 0 ? -u : u;
      if (ad < lim2) {
        if (halo && ad < hw) {
          const v = halo * (1 - ad / hw);
          if (v > iron[k]) iron[k] = v;
        }
        const gw = gwT[m];
        if (ad < gw) {
          const g = (1 - ad / gw) * cv * (longC || longS ? fm : 0.35 + 0.65 * fm);
          if (g > crack[k]) crack[k] = g;
          if (open) hgt[k] -= open * 2.5 * Math.min(1, (1 - ad / gw) * 2) * (longS ? fm : 1);
        }
      }
    }
    if (na < 4 || nb < 4) return leaf(L, P);
    function child(sg) {
      const Q = { ...P, g: P.g.slice(), quiet };
      const sc = Math.min(size, ampCap) * amp * (0.5 + d * 0.8) * ck;
      const dz = (R() < 0.5 ? -1 : 1) * sc * Math.pow(R(), 1.7) * 1.6 * (sg > 0 ? 1 : 0.3);
      const tk =
        tilt *
        (longC ? 0.3 : 1) *
        (quiet ? 0.6 : 1) *
        (0.5 + d) *
        (R() < 0.25 ? 2.2 : 0.4) *
        Math.min(1, (3 * S) / size);
      const tx = gs() * tk,
        ty = gs() * tk * (o.tiltY ?? 1);
      Q.gx = tx;
      Q.gy = ty;
      Q.o = dz - tx * cx - ty * cy;
      Q.tone += gs() * (o.tone ?? 0.02) * (quiet ? 0.6 : 1);
      if (!quiet && ((dz < -sc * 0.8 && R() < 0.6) || R() < 0.06))
        Q.age = sat(mix(P.age, rr(o.young ?? 0.1, 0.7), rr(0.3, 0.9)));
      else Q.age = sat(P.age + gs() * (quiet ? 0.025 : 0.06));
      if (R() < (o.ironP ?? 0.08)) Q.iron = rr(0.3, 0.9);
      else Q.iron = P.iron * rr(0.7, 1.1);
      Q.rough = sat(P.rough + gs() * 0.15);
      Q.hard = (P.hard || 1) * Math.exp(gs() * 0.5);
      Q.rot = (P.rot || 0) * 0.7 + gs() * (o.drift ?? 0);
      return Q;
    }
    split(A.subarray(0, na), QA, depth + 1);
    split(B.subarray(0, nb), QB, depth + 1);
  }
  function hair(L, cx, cy, size) {
    const n = 2 + ((R() * 4) | 0);
    for (let m = 0; m < n; m++) {
      const a = sets[R() < 0.6 ? 0 : R() < 0.65 ? 1 : Math.min(2, sets.length - 1)][0] + gs() * 0.2,
        dx = Math.cos(a),
        dy = Math.sin(a),
        ox = cx + gs() * size * 0.25,
        oy = cy + gs() * size * 0.25,
        len = size * rr(0.3, 0.9),
        ph = R() * 100,
        dep = rr(0.004, 0.016) * S,
        wd = len * rr(0.15, 0.4);
      const kink = rr(-0.3, 0.3),
        ka = gs() * 0.15;
      for (let q = 0; q < L.length; q++) {
        const k = L[q],
          px = (k % w) * t - ox,
          py = ((k / w) | 0) * t - oy,
          s = (px * dx + py * dy) / len;
        if (s < -0.5 || s > 0.5) continue;
        const u = -px * dy + py * dx - (s > kink ? (s - kink) * len * ka : 0) - len * 0.01 * Math.sin(s * 5 + ph);
        if (u < -t || u > wd) continue;
        const e = Math.cos(s * 3.1416);
        if (Math.abs(u) < t * 0.8) {
          const g = Math.min(1, e * 1.3) * 0.7;
          if (g > crack[k]) crack[k] = g;
        }
        if (u > 0) hgt[k] -= dep * e * (1 - u / wd);
      }
    }
  }
  let roots = o.roots;
  if (!roots) {
    const all = new Int32Array(N);
    for (let k = 0; k < N; k++) all[k] = k;
    roots = [{ L: all, seed: (o.seed || 1) + 1 }];
  }
  for (const r of roots) {
    if (!r.L.length) continue;
    R = rng(r.seed);
    sets = r.sets || sets0;
    split(
      r.L,
      {
        o: 0,
        gx: 0,
        gy: 0,
        age: r.age ?? o.age ?? 0.8,
        tone: 0,
        iron: o.iron ?? 0.1,
        rough: 0.5,
        hard: 1,
        g: GS.map(() => -1),
      },
      0,
    );
  }
  R = rng((o.seed || 1) + 77);
  sets = sets0;
  const keep = o.keep ?? 0.5;
  if (keep < 1) {
    const b = blur(hgt, w, h, Math.max(4, (o.keepR ?? 5 * S) / t), 2);
    for (let k = 0; k < N; k++) hgt[k] -= b[k] * (1 - keep);
  }
  const nc = Math.round(((N * t * t) / (S * S)) * (o.chips ?? 1.2));
  if (nc > 0) {
    const b = blur(hgt, w, h, Math.max(2, (0.15 * S) / t), 1),
      cand = [];
    for (let k = 0; k < N; k += 3) if (hgt[k] - b[k] > 0.03 * S) cand.push(k);
    for (let n = 0; n < nc && cand.length; n++) {
      const k = cand[(R() * cand.length) | 0],
        i0 = k % w,
        j0 = (k / w) | 0,
        d = (0.02 + 0.1 * Math.pow(R(), 2.5)) * S,
        ra = (d * 4) / t,
        rb = (d * 2.2) / t,
        rot = sets[0][0] + gs() * 0.4,
        cr = Math.cos(rot),
        sr = Math.sin(rot),
        m = Math.ceil(ra),
        z0 = hgt[k],
        ag = rr(0.3, 0.6);
      for (let j = -m; j <= m; j++)
        for (let i = -m; i <= m; i++) {
          const ii = i0 + i,
            jj = j0 + j;
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
          const u = Math.abs(i * cr + j * sr) / ra,
            v = Math.abs(-i * sr + j * cr) / rb,
            qq = u + v;
          if (qq >= 1) continue;
          const kk = jj * w + ii,
            c = z0 - d * (1 - qq * 0.6);
          if (hgt[kk] > c) {
            hgt[kk] = Math.max(c, hgt[kk] - d);
            age[kk] = Math.min(age[kk], ag);
          }
        }
    }
  }
  {
    const b = blur(hgt, w, h, Math.max(1, Math.min(3, (0.08 * S) / t)), 1),
      wk = o.wear ?? 0.8;
    for (let k = 0; k < N; k++) {
      const e = hgt[k] - b[k];
      if (e > 0) hgt[k] -= e * wk * age[k];
    }
  }
  const wav = o.wav ?? 1.6;
  if (wav > 0)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        if (age[k] === 0 && o.roots) continue;
        const x = (i * t) / S,
          y = (j * t) / S,
          id = cid[k] % 97;
        let s = 0,
          a = 0.012,
          f = 0.8;
        for (let q = 0; q < (o.wavOct ?? 6) && (f * t) / S < 0.6; q++) {
          s += a * gn(x * f * 1.3 + id * 3.7 + q, y * f + q * 2.1);
          f *= 2.1;
          a *= 0.62;
        }
        const g = (0.4 + rough[k] * 1.2) * (0.5 + age[k] * 0.7);
        hgt[k] += (s + (hash(i, j, 5) - 0.5) * 0.0025) * S * g * wav;
      }
  return { w, h, t, S, hgt, age, tone, iron, crack, jd, cid, grp, ngroups: gnext, glevel, cells: next };
}
const clampI = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v);
export function fineNet(w, h, t, seed, o = {}) {
  const N = w * h,
    val = new Float32Array(N).fill(0.5),
    val2 = new Float32Array(N).fill(0.5),
    hgt = new Float32Array(N),
    crack = new Float32Array(N);
  const R = rng(seed),
    minS = o.min ?? 0.7,
    maxS = o.max ?? 3.5,
    dens = o.dens || (() => 0.5),
    amp = o.amp ?? 0.05;
  const sets = o.sets || [
    [1.71, 1.1],
    [0.55, 0.5],
    [-0.25, 0.35],
  ];
  const gs = () => (R() + R() + R() - 1.5) * 1.4;
  const TW = o.tile ?? 96;
  const rec = (L, base, dep, cx, cy) => {
    const size = Math.sqrt(L.length) * t;
    if (L.length < 16 || size < minS || (dep > 3 && size < mix(maxS, minS * 1.4, dens(cx, cy)) * (0.6 + 0.8 * R()))) {
      const v = sat(0.5 + base + (R() - 0.5) * 0.35),
        v2 = R(),
        o1 = (R() - 0.5) * amp,
        tx = (R() - 0.5) * amp * 0.8,
        ty = (R() - 0.5) * amp * 0.5;
      for (let q = 0; q < L.length; q++) {
        const k = L[q],
          x = (k % w) * t - cx,
          y = ((k / w) | 0) * t - cy;
        val[k] = v;
        val2[k] = v2;
        hgt[k] = o1 + tx * x + ty * y;
      }
      return;
    }
    const st = Math.max(1, L.length >> 6);
    let best = null,
      bs = -1;
    for (let e = 0; e < sets.length; e++) {
      const a = sets[e][0] + gs() * 0.24,
        nx = -Math.sin(a),
        ny = Math.cos(a);
      let lo = 1e9,
        hi = -1e9;
      for (let q = 0; q < L.length; q += st) {
        const k = L[q],
          u = (k % w) * t * nx + ((k / w) | 0) * t * ny;
        if (u < lo) lo = u;
        if (u > hi) hi = u;
      }
      const sc = sets[e][1] * (hi - lo) * (0.4 + R());
      if (sc > bs) {
        bs = sc;
        best = [nx, ny, lo, hi];
      }
    }
    const [nx, ny, lo, hi] = best,
      c = lo + (hi - lo) * (0.15 + 0.7 * R()),
      A = new Int32Array(L.length),
      B = new Int32Array(L.length);
    const cr = dep > 2 && R() < (o.cracks ?? 0.4) ? 0.35 + 0.5 * R() : 0,
      s0 = cx * ny - cy * nx,
      cl = size * (0.4 + 0.6 * R()),
      cw = t * 0.9;
    let na = 0,
      nb = 0,
      ax = 0,
      ay = 0,
      bx = 0,
      by = 0;
    for (let q = 0; q < L.length; q++) {
      const k = L[q],
        x = (k % w) * t,
        y = ((k / w) | 0) * t,
        u = x * nx + y * ny - c;
      if (u < 0) {
        A[na++] = k;
        ax += x;
        ay += y;
      } else {
        B[nb++] = k;
        bx += x;
        by += y;
      }
      if (cr && u > -cw && u < cw) {
        const s = (x * ny - y * nx - s0) / cl,
          g = cr * (1 - s * s) * (1 - (Math.abs(u) / cw) * 0.6);
        if (g > crack[k]) crack[k] = g;
      }
    }
    if (!na || !nb) {
      for (let q = 0; q < L.length; q++) val[L[q]] = sat(0.5 + base);
      return;
    }
    const dv = (R() - 0.5) * (dep > 2 ? 0.4 : 0.2);
    rec(A.subarray(0, na), base * 0.8 + dv, dep + 1, ax / na, ay / na);
    rec(B.subarray(0, nb), base * 0.8 - dv * 0.6, dep + 1, bx / nb, by / nb);
  };
  const sl = Math.tan(sets[0][0] - 1.5708),
    nt = Math.ceil((w + Math.abs(sl) * h) / TW) + 1,
    cnt = new Int32Array(nt),
    lists = [];
  const so = sl < 0 ? -sl * h : 0,
    tid = (i, j) => clampI(((i + sl * j + so) / TW) | 0, nt);
  const skip = o.skip || (() => false);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!skip(i, j)) cnt[tid(i, j)]++;
  for (let q = 0; q < nt; q++) lists.push(new Int32Array(cnt[q]));
  cnt.fill(0);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (skip(i, j)) continue;
      const q = tid(i, j);
      lists[q][cnt[q]++] = j * w + i;
    }
  for (const L of lists)
    if (L.length) {
      const k = L[L.length >> 1];
      rec(L, 0, 0, (k % w) * t, ((k / w) | 0) * t);
    }
  return { val, val2, hgt, crack };
}
