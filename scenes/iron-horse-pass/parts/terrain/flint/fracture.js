export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
  ss = (a, b, v) => {
    const t = sat((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  mix = (a, b, t) => a + (b - a) * t;
function table(R, n = 4096) {
  const T = new Float32Array(n);
  for (let i = 0; i < n; i++) T[i] = R() * 2 - 1;
  return T;
}
export function pnoise(R, n, fx, fy = fx, out = new Float32Array(n * n), amp = 1) {
  const gx = new Float32Array(fx * fy),
    gy = new Float32Array(fx * fy);
  for (let i = 0; i < fx * fy; i++) {
    const a = R() * 6.2832;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const ix = new Int32Array(n),
    ix1 = new Int32Array(n),
    tx = new Float32Array(n),
    ux = new Float32Array(n);
  for (let x = 0; x < n; x++) {
    const p = (x * fx) / n,
      i = p | 0,
      t = p - i;
    ix[x] = i;
    ix1[x] = (i + 1) % fx;
    tx[x] = t;
    ux[x] = t * t * (3 - 2 * t);
  }
  for (let y = 0; y < n; y++) {
    const p = (y * fy) / n,
      j = p | 0,
      t = p - j,
      v = t * t * (3 - 2 * t),
      r0 = j * fx,
      r1 = ((j + 1) % fy) * fx,
      o = y * n;
    for (let x = 0; x < n; x++) {
      const a = r0 + ix[x],
        b = r0 + ix1[x],
        c = r1 + ix[x],
        d = r1 + ix1[x],
        s = tx[x],
        u = ux[x];
      const n0 = gx[a] * s + gy[a] * t,
        n1 = gx[b] * (s - 1) + gy[b] * t,
        n2 = gx[c] * s + gy[c] * (t - 1),
        n3 = gx[d] * (s - 1) + gy[d] * (t - 1);
      const m0 = n0 + (n1 - n0) * u,
        m1 = n2 + (n3 - n2) * u;
      out[o + x] += amp * 1.5 * (m0 + (m1 - m0) * v);
    }
  }
  return out;
}
export function pfbm(R, n, f, oct, fy = f, g = 0.55) {
  const o = new Float32Array(n * n);
  let a = 1,
    s = 0;
  for (let i = 0; i < oct && f << i <= n / 2 && fy << i <= n / 2; i++) {
    pnoise(R, n, f << i, fy << i, o, a);
    s += a;
    a *= g;
  }
  const k = 1.6 / s;
  for (let i = 0; i < o.length; i++) o[i] *= k;
  return o;
}
export function pup(A, n, f) {
  if (f === 1) return A;
  const N = n * f,
    O = new Float32Array(N * N),
    m = n - 1;
  for (let y = 0; y < N; y++) {
    const fy = y / f,
      j = fy | 0,
      v = fy - j,
      r0 = j * n,
      r1 = ((j + 1) & m) * n;
    for (let x = 0; x < N; x++) {
      const fx = x / f,
        i = fx | 0,
        u = fx - i,
        i1 = (i + 1) & m;
      const a = A[r0 + i] + (A[r0 + i1] - A[r0 + i]) * u,
        b = A[r1 + i] + (A[r1 + i1] - A[r1 + i]) * u;
      O[y * N + x] = a + (b - a) * v;
    }
  }
  return O;
}
export function pblur(A, n, r, it = 1) {
  r = Math.max(1, Math.min(n / 2 - 1, Math.round(r)));
  const m = n - 1,
    k = 1 / (2 * r + 1);
  let a = Float32Array.from(A);
  const b = new Float32Array(a.length),
    acc = new Float32Array(n);
  for (let q = 0; q < it; q++) {
    for (let y = 0; y < n; y++) {
      const o = y * n;
      let s = 0;
      for (let x = -r; x <= r; x++) s += a[o + (x & m)];
      for (let x = 0; x < n; x++) {
        b[o + x] = s * k;
        s += a[o + ((x + r + 1) & m)] - a[o + ((x - r) & m)];
      }
    }
    acc.fill(0);
    for (let y = -r; y <= r; y++) {
      const o = (y & m) * n;
      for (let x = 0; x < n; x++) acc[x] += b[o + x];
    }
    for (let y = 0; y < n; y++) {
      const o = y * n,
        p = ((y + r + 1) & m) * n,
        q = ((y - r) & m) * n;
      for (let x = 0; x < n; x++) {
        a[o + x] = acc[x] * k;
        acc[x] += b[p + x] - b[q + x];
      }
    }
  }
  return a;
}
export function fracture(o = {}) {
  const N = o.n || 1024,
    M = N - 1,
    SH = Math.log2(N) | 0,
    W = o.size || 20,
    t = W / N,
    NN = N * N;
  const R = rng(o.seed || 3),
    rr = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() + R() - 2) * 1.7;
  const hgt = new Float32Array(NN),
    age = new Float32Array(NN),
    tone = new Float32Array(NN),
    crack = new Float32Array(NN),
    cid = new Int32Array(NN),
    rough = new Float32Array(NN);
  const X = new Float32Array(NN),
    Y = new Float32Array(NN);
  const sets = o.sets || [
    [1.5708 + 0.3, 1.0],
    [0.75, 0.4],
    [-0.35, 0.2],
  ];
  const amp = o.amp ?? 0.04,
    tilt = o.tilt ?? 0.025,
    minS = o.min ?? 0.2,
    maxS = o.max ?? 2.6;
  const DN = 64,
    DF = pfbm(R, DN, 2, 3),
    d0 = o.dens ?? 0.5,
    dv = o.densVar ?? 0.8;
  const densAt = (x, y) => sat(d0 + dv * DF[((((y / W) * DN) | 0) & 63) * DN + ((((x / W) * DN) | 0) & 63)]);
  const NT = table(R),
    n1 = (x) => {
      const i = Math.floor(x),
        f = x - i,
        a = NT[i & 4095];
      return a + (NT[(i + 1) & 4095] - a) * f * f * (3 - 2 * f);
    };
  let next = 0;
  const bufA = [],
    bufB = [];
  const scratch = (B, d, n) => {
    if (!B[d] || B[d].length < n) B[d] = new Int32Array(n);
    return B[d];
  };
  function leaf(L, P) {
    const id = next++;
    for (let q = 0; q < L.length; q++) {
      const k = L[q];
      age[k] = P.age;
      tone[k] = P.tone;
      cid[k] = id;
      rough[k] = P.rough;
    }
  }
  function child(P, sg, size, d, cx, cy) {
    const sc = Math.min(size, 8) * amp * (0.5 + d * 0.8);
    const dz = (R() < 0.5 ? -1 : 1) * sc * Math.pow(R(), 1.7) * 1.6 * (sg > 0 ? 1 : 0.3);
    const tk = tilt * (0.5 + d) * (R() < 0.25 ? 2.2 : 0.4) * Math.min(1, 3 / size),
      gx = gs() * tk,
      gy = gs() * tk;
    const Q = { o: dz - gx * cx - gy * cy, gx, gy, tone: P.tone + gs() * 0.02, age: 0, rough: 0, hard: 1 };
    if ((dz < -sc * 0.8 && R() < 0.6) || R() < 0.06) Q.age = sat(mix(P.age, rr(0.1, 0.7), rr(0.3, 0.9)));
    else Q.age = sat(P.age + gs() * 0.06);
    R();
    R();
    Q.rough = sat(P.rough + gs() * 0.15);
    Q.hard = P.hard * Math.exp(gs() * 0.35);
    return Q;
  }
  const prof = new Float32Array(8192);
  function split(L, P, depth) {
    const n = L.length;
    if (n < 12) return leaf(L, P);
    const st = Math.max(1, n >> 8);
    let cx = 0,
      cy = 0,
      c0 = 0;
    for (let q = 0; q < n; q += st) {
      const k = L[q];
      cx += X[k];
      cy += Y[k];
      c0++;
    }
    cx /= c0;
    cy /= c0;
    const size = Math.sqrt(n) * t,
      d = densAt(cx + W * 4, cy + W * 4);
    const stop = mix(maxS, minS * 1.6, Math.pow(d, 0.8)) * P.hard;
    if (size < minS || (size < stop * Math.exp(gs() * 0.5) && depth > 1)) {
      if (size > minS * 1.5) hair(L, cx, cy, size);
      return leaf(L, P);
    }
    let bs = -1,
      A0 = 0,
      lo = 0,
      hi = 0;
    for (let s = 0; s < sets.length; s++) {
      const a = sets[s][0] + gs() * (o.scatter ?? 0.12) * (size < 1 ? 2 : 1),
        nx = -Math.sin(a),
        ny = Math.cos(a);
      let l = 1e9,
        h = -1e9;
      for (let q = 0; q < n; q += st) {
        const k = L[q],
          u = X[k] * nx + Y[k] * ny;
        if (u < l) l = u;
        if (u > h) h = u;
      }
      const sc = sets[s][1] * (h - l) * (0.4 + R());
      if (sc > bs) {
        bs = sc;
        A0 = a;
        lo = l;
        hi = h;
      }
    }
    const span = hi - lo,
      dx = Math.cos(A0),
      dy = Math.sin(A0),
      nx = -dy,
      ny = dx;
    if (span < t * 6) return leaf(L, P);
    const c = lo + span * (R() < 0.5 ? rr(0.18, 0.5) : rr(0.5, 0.82)),
      ph = R() * 2000;
    const wob = Math.min(span * (o.wob ?? 0.04), 0.5),
      jag = Math.min(0.015, span * 0.012) + t * 0.25,
      s0 = cx * dx + cy * dy;
    let smin = 1e9,
      smax = -1e9;
    for (let q = 0; q < n; q += st) {
      const k = L[q],
        s = X[k] * dx + Y[k] * dy;
      if (s < smin) smin = s;
      if (s > smax) smax = s;
    }
    const marg = (smax - smin) * 0.1 + t * 8;
    smin -= marg;
    smax += marg;
    const np = Math.min(8192, Math.ceil((smax - smin) / t) + 2),
      ps = (np - 1) / (smax - smin);
    const jogs = [];
    if (size > 1.2) {
      const nj = (R() * 3) | 0;
      for (let m = 0; m < nj; m++)
        jogs.push([s0 + gs() * size * 0.6, gs() * Math.min(0.25, span * 0.05), rr(0.1, 0.8)]);
    }
    for (let i = 0; i < np; i++) {
      const s = smin + i / ps;
      let jg = 0;
      for (const J of jogs) jg += J[1] * sat((s - J[0]) / J[2]);
      prof[i] =
        c +
        jg +
        wob * n1(s / (span * 0.65) + ph) +
        wob * 0.3 * n1(s / (span * 0.15) + ph + 700) +
        jag * n1(s / 0.06 + ph + 300) +
        jag * 0.5 * n1(s / 0.02 + ph + 500);
    }
    const A = scratch(bufA, depth, n),
      B = scratch(bufB, depth, n);
    let na = 0,
      nb = 0;
    const big = sat(Math.log(size / minS) / Math.log(40));
    const open = size > 1.5 && R() < (o.open ?? 0.35) ? rr(0.01, 0.05) * (0.5 + big) : 0;
    if (R() < 0.25) R();
    const cv = rr(0.2, 0.8),
      part = depth > 2 && R() < (o.part ?? 0.5),
      plen = size * rr(0.5, 1.2),
      psg = R() < 0.5 ? 1 : -1;
    const QA = child(P, 1, size, d, cx, cy),
      QB = child(P, -1, size, d, cx, cy);
    const gw0 = t * 0.75;
    for (let q = 0; q < n; q++) {
      const k = L[q],
        x = X[k],
        y = Y[k],
        s = x * dx + y * dy;
      let pi = ((s - smin) * ps) | 0;
      pi = pi < 0 ? 0 : pi >= np ? np - 1 : pi;
      const u = x * nx + y * ny - prof[pi];
      let fm = 1;
      if (part) {
        fm = sat(((s - s0) * psg + plen) / (plen * 1.3));
        fm = fm * fm * (3 - 2 * fm);
      }
      let ad;
      if (u < 0) {
        A[na++] = k;
        hgt[k] += fm * (QA.o + QA.gx * x + QA.gy * y);
        ad = -u;
      } else {
        B[nb++] = k;
        hgt[k] += fm * (QB.o + QB.gx * x + QB.gy * y);
        ad = u;
      }
      if (ad < gw0 || ad < open * 1.2) {
        const gw = open ? Math.max(gw0, open * (0.6 + 0.6 * n1(s * 3 + ph))) : gw0;
        if (ad < gw) {
          const e = 1 - ad / gw,
            g = e * cv * fm;
          if (g > crack[k]) crack[k] = g;
          if (open) hgt[k] -= open * 2.5 * Math.min(1, e * 2);
        }
      }
    }
    if (na < 4 || nb < 4) return leaf(L, P);
    const LA = A.slice(0, na);
    split(LA, QA, depth + 1);
    split(B.subarray(0, nb), QB, depth + 1);
  }
  function hair(L, cx, cy, size) {
    const cnt = Math.min(14, 2 + ((R() * 5 * (o.hair ?? 1) * Math.max(1, size)) | 0));
    for (let m = 0; m < cnt; m++) {
      const a = sets[R() < 0.65 ? 0 : 1][0] + gs() * 0.15,
        dx = Math.cos(a),
        dy = Math.sin(a),
        ox = cx + gs() * size * 0.3,
        oy = cy + gs() * size * 0.3,
        len = Math.min(size * rr(0.3, 0.9), 1.5),
        ph = R() * 2000,
        dep = rr(0.006, 0.025),
        wd = len * rr(0.15, 0.4),
        il = 1 / len;
      for (let q = 0; q < L.length; q++) {
        const k = L[q],
          px = X[k] - ox,
          py = Y[k] - oy,
          s = (px * dx + py * dy) * il;
        if (s < -0.5 || s > 0.5) continue;
        let u = -px * dy + py * dx;
        if (u < -len * 0.05 - t * 2 || u > wd + len * 0.05 + t) continue;
        u -= len * 0.04 * n1(s * 5 + ph) + t * n1(s * len * 20 + ph);
        const e = 1 - 4 * s * s;
        if (u < t && u > -t && e > crack[k]) crack[k] = e;
        if (u > 0 && u < wd) hgt[k] -= dep * e * (1 - u / wd);
      }
    }
  }
  const root = (base, lean) => {
    const T = new Float32Array(N),
      ph = R() * 3000,
      nj = 3 + ((R() * 3) | 0),
      J = [];
    let acc = 0;
    for (let i = 0; i < nj; i++) {
      const w = rr(0.3, 1.5);
      J.push([rr(0.05, 0.95) * W, w]);
      acc += w;
    }
    for (const j of J) j[1] *= (-lean * W) / acc;
    for (let i = 0; i < N; i++) {
      const s = i * t;
      let v = base + lean * s;
      for (const j of J) v += j[1] * sat((s - j[0]) / 0.5);
      const a = (s / W) * 6.2832;
      v +=
        0.25 * Math.sin(a * 2 + ph) +
        0.1 * Math.sin(a * 5 + ph * 2) +
        0.012 * n1(s * 15 + ph) * Math.min(1, Math.min(s, W - s) * 4);
      T[i] = v;
    }
    return T;
  };
  const P0 = { o: 0, gx: 0, gy: 0, age: o.age ?? 0.8, tone: 0, rough: 0.5, hard: 1 };
  const leanV = (Math.cos(sets[0][0]) / Math.sin(sets[0][0])) * 0.5;
  const v0 = root(R() * W, leanV),
    v1 = root(0, leanV),
    gap = W * rr(0.4, 0.6);
  for (let i = 0; i < N; i++) v1[i] += v0[0] + gap;
  const wrap = (v) => v - Math.floor(v / W) * W;
  const cols = [[], []];
  for (let j = 0; j < N; j++) {
    const a = v0[j],
      wdt = wrap(v1[j] - a);
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        r = wrap(i * t - a);
      X[k] = a + r;
      cols[r < wdt ? 0 : 1].push(k);
      const e = Math.min(r, W - r, Math.abs(r - wdt));
      if (e < t) crack[k] = 0.5 * (1 - e / t);
    }
  }
  for (const col of cols) {
    const leanH = Math.tan(sets[2][0]) * 0.4,
      h0 = root(R() * W, leanH),
      h1 = root(0, leanH),
      g2 = W * rr(0.4, 0.6);
    for (let i = 0; i < N; i++) h1[i] += h0[0] + g2;
    const cells = [[], []];
    for (const k of col) {
      const i = k & M,
        j = k >> SH,
        a = h0[i],
        wdt = wrap(h1[i] - a),
        r = wrap(j * t - a);
      Y[k] = a + r;
      cells[r < wdt ? 0 : 1].push(k);
      const e = Math.min(r, W - r, Math.abs(r - wdt));
      if (e < t) crack[k] = Math.max(crack[k], 0.5 * (1 - e / t));
    }
    for (const cell of cells) {
      const L = Int32Array.from(cell);
      let cx = 0,
        cy = 0;
      for (let q = 0; q < L.length; q += 64) {
        cx += X[L[q]];
        cy += Y[L[q]];
      }
      const m = Math.ceil(L.length / 64);
      cx /= m;
      cy /= m;
      const Q = child(P0, 1, 8, 0.5, cx, cy);
      Q.hard = 1;
      for (let q = 0; q < L.length; q++) {
        const k = L[q];
        hgt[k] += Q.o + Q.gx * X[k] + Q.gy * Y[k];
      }
      split(L, Q, 1);
    }
  }
  const keep = o.keep ?? 0.4;
  {
    const b = pblur(hgt, N, 4 / t, 2);
    for (let k = 0; k < NN; k++) hgt[k] -= b[k] * (1 - keep);
  }
  const at = (i, j) => ((j & M) << SH) | (i & M);
  {
    const b = pblur(hgt, N, 0.15 / t),
      cand = [];
    for (let k = 0; k < NN; k += 3) if (hgt[k] - b[k] > 0.03) cand.push(k);
    const nc = Math.round(W * W * (o.chips ?? 1.2));
    for (let n = 0; n < nc && cand.length; n++) {
      const k = cand[(R() * cand.length) | 0],
        i0 = k & M,
        j0 = k >> SH,
        d = 0.02 + 0.12 * Math.pow(R(), 2.5),
        ra = (d * 4) / t,
        rb = (d * 2.2) / t,
        rot = sets[0][0] + gs() * 0.6,
        cr = Math.cos(rot),
        sr = Math.sin(rot),
        m = Math.ceil(ra),
        z0 = hgt[k],
        ag = rr(0.1, 0.6),
        ph = R() * 900;
      for (let j = -m; j <= m; j++)
        for (let i = -m; i <= m; i++) {
          const u = (i * cr + j * sr) / ra,
            v = (-i * sr + j * cr) / rb;
          let qq = u * u + v * v;
          if (qq > 1.3) continue;
          qq += 0.3 * n1(Math.atan2(v, u) * 2 + ph);
          if (qq >= 1) continue;
          const kk = at(i0 + i, j0 + j),
            c = z0 - d * (1 - qq);
          if (hgt[kk] > c) {
            hgt[kk] = Math.max(c, hgt[kk] - d);
            age[kk] = Math.min(age[kk], ag);
          }
        }
    }
  }
  {
    const b = pblur(hgt, N, 0.08 / t);
    for (let k = 0; k < NN; k++) {
      const e = hgt[k] - b[k];
      if (e > 0) hgt[k] -= e * 0.8 * age[k];
    }
  }
  const wav = o.wav ?? 1.6;
  if (wav > 0) {
    const F = new Float32Array(NN);
    let a = 0.012,
      f = 20;
    for (let q = 0; q < 4 && f <= N / 2; q++) {
      pnoise(R, N, Math.round(f * 1.3), f, F, a);
      f = Math.round(f * 2.1);
      a *= 0.62;
    }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          id = cid[k] % 97,
          g = (0.4 + rough[k] * 1.2) * (0.5 + age[k] * 0.7);
        hgt[k] += (F[at(i + id * 131, j + id * 71)] + (R() - 0.5) * 0.0025) * g * wav;
      }
  }
  return { t, hgt, age, tone, crack, R };
}
