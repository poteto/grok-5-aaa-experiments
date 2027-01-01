import { rng, gn, fbm, blur, coarse, tg, noiseTable } from './fnoise.js';
import { sat, ss, mix } from './noise.js';
noiseTable();
const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function fracture(o) {
  const { W, H, t } = o,
    S = o.scale || 1,
    w = Math.round(W / t),
    h = Math.round(H / t),
    N = w * h;
  const R = rng(o.seed),
    rr = (a, b) => a + (b - a) * R(),
    gs = () => (R() + R() + R() + R() - 2) * 1.7;
  const hgt = new Float32Array(N),
    age = new Float32Array(N),
    tone = new Float32Array(N),
    crack = new Float32Array(N),
    jd = new Float32Array(N).fill(9),
    cid = new Int32Array(N),
    rough = new Float32Array(N);
  const sets = o.sets;
  const amp = o.amp,
    tilt = o.tilt,
    minS = o.min * S,
    ph0 = R() * 100;
  const densAt = o.dens;
  let next = 0;
  const all = new Int32Array(N);
  for (let k = 0; k < N; k++) all[k] = k;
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
    for (let q = 0; q < L.length; q++) {
      const k = L[q],
        x = (k % w) * t,
        y = ((k / w) | 0) * t;
      hgt[k] += P.o + P.gx * x + P.gy * y;
      age[k] = P.age;
      tone[k] = P.tone;
      cid[k] = id;
      rough[k] = P.rough;
    }
  }
  function split(L, P, depth) {
    if (L.length < 12) return leaf(L, P);
    const [cx, cy, st] = stats(L),
      size = Math.sqrt(L.length) * t,
      d = densAt(cx, cy);
    const stop = mix(o.max * S, minS * 1.6, Math.pow(d, 0.8)) * (P.hard || 1);
    if (size < minS || (size < stop * Math.exp(gs() * 0.5) && depth > 1)) {
      if (size > minS * 1.5) hair(L, cx, cy, size);
      return leaf(L, P);
    }
    let best = null,
      bs = -1;
    for (let si = 0; si < sets.length; si++) {
      const [a0, wt] = sets[si];
      const a = a0 + gs() * 0.09 * (size < S ? 1.8 : 1) * (si > 0 ? 1.4 : 1),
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
      const sc = wt * Math.pow(hi - lo, o.elong) * (0.4 + R());
      if (sc > bs) {
        bs = sc;
        best = { a, nx, ny, lo, hi, si };
      }
    }
    const { a, nx, ny, lo, hi, si } = best,
      span = hi - lo,
      dx = Math.cos(a),
      dy = Math.sin(a);
    if (span < t * 6) return leaf(L, P);
    const f = R() < 0.5 ? rr(0.14, 0.5) : rr(0.5, 0.86),
      c = lo + span * f,
      ph = R() * 200;
    const wob = Math.min(span * 0.02, 0.5 * S),
      jag = Math.min(0.01 * S, span * 0.01) + t * 0.2;
    const jogs = [];
    if (size > 1.2 * S) {
      const nj = 1 + ((R() * 3.5) | 0),
        sc0 = cx * dx + cy * dy;
      for (let m = 0; m < nj; m++)
        jogs.push([sc0 + gs() * size * 0.6, gs() * Math.min(0.2 * S, span * 0.05), rr(0.12, 0.7) * S]);
    }
    const A = new Int32Array(L.length),
      B = new Int32Array(L.length);
    let na = 0,
      nb = 0;
    const big = sat(Math.log(size / minS) / Math.log(40));
    const open =
      size > 1.5 * S && R() < o.open
        ? rr(0.007, 0.022) * Math.min(S, 1.5) * (0.5 + big) * (si ? 0.7 : 1) * (o.openW || 1)
        : 0;
    const reach = Math.min(2 * S, size * 0.5);
    const cv = rr(0.2, 0.8) * (si > 0 ? 0.8 : 1),
      part = (si > 0 && (size > 2.5 || R() < 0.5)) || (depth > 2 && R() < 0.5) || (o.calm && R() < 0.65),
      s0 = cx * dx + cy * dy + (si || o.calm ? gs() * size * 0.3 : 0),
      plen = Math.min(size * rr(0.5, 1.2), si ? rr(1.4, 3.6) : o.calm ? rr(1.5, 3.5) : 1e9),
      psg = R() < 0.5 ? 1 : -1;
    const seg = o.calm && size > (si ? 1.4 : 2.2) ? (1.1 + (ph % 1) * 1.1) * Math.min(S, 1.5) : 0;
    const QA = child(1),
      QB = child(-1);
    const dA = { o: QA.o - P.o, gx: QA.gx - P.gx, gy: QA.gy - P.gy },
      dB = { o: QB.o - P.o, gx: QB.gx - P.gx, gy: QB.gy - P.gy };
    for (const Q of [QA, QB]) {
      Q.o = 0;
      Q.gx = 0;
      Q.gy = 0;
    }
    let smin = 1e9,
      smax = -1e9;
    for (let q = 0; q < L.length; q += st) {
      const k = L[q],
        s = (k % w) * t * dx + ((k / w) | 0) * t * dy;
      if (s < smin) smin = s;
      if (s > smax) smax = s;
    }
    const pad = t * (st > 1 ? 3 + st : 2),
      tb0 = s0 - (size * 3 + 1),
      tb = tb0 + Math.max(0, Math.floor((smin - pad - tb0) / t)) * t,
      tn = Math.ceil((smax + pad - tb) / t) + 2,
      TO = new Float32Array(tn),
      TW = new Float32Array(tn),
      TF = new Float32Array(tn),
      TC = new Float32Array(tn);
    const kl = Math.max(0.4 * S, Math.min(2.2 * S, size * 0.25)),
      ka = Math.min(span * 0.04, 0.22 * S) * (size > S ? 1 : 0.5),
      ks = (ph * 10) | 0;
    const ol = rr(1.0, 2.6) * S,
      oph = ph * 0.37,
      jl1 = Math.max(0.12 * S, t * 5);
    for (let m = 0; m < tn; m++) {
      const s = tb + m * t;
      let jg = 0;
      for (let n = 0; n < jogs.length; n++) {
        const J = jogs[n];
        jg += J[1] * sat((s - J[0]) / Math.max(J[2], Math.abs(J[1]) * 2.5));
      }
      const kq = s / kl + ph,
        ki = Math.floor(kq);
      TO[m] =
        c +
        jg +
        ka * (mix(hash(ki, ks, 77), hash(ki + 1, ks, 77), kq - ki) - 0.5) +
        wob * gn(s / (span * 1.3) + ph, ph) +
        jag * gn(s / jl1, ph + 3);
      TF[m] = part ? ss(-plen, plen * 0.3, (s - s0) * psg) : 1;
      TW[m] = open ? open * 1.3 * ss(seg ? 0.0 : -0.3, 0.55, gn(s / ol + oph, oph) + 0.3 * gn(s / (0.5 * S), ph)) : 0;
      TC[m] = cv * (0.4 + 0.8 * sat(0.5 + gn(s / (1.2 * S) + oph, 11.5)));
      if (seg) {
        const g = ss(-0.35, 0.3, gn(s / seg + ph, 3.3));
        TF[m] *= (0.55 + 0.4 * g) * (si ? 0.8 * ss(1.2, 0.4, Math.abs(s - (cx * dx + cy * dy) - (ph % 2) + 1)) : 1);
        TC[m] *= (si ? 0.1 : 0.3) + 0.8 * ss(0.2, 0.8, g);
      }
    }
    const ramp = t * 0.8;
    for (let q = 0; q < L.length; q++) {
      const k = L[q],
        x = (k % w) * t,
        y = ((k / w) | 0) * t,
        s = x * dx + y * dy;
      let m = ((s - tb) / t) | 0;
      m = m < 0 ? 0 : m >= tn ? tn - 1 : m;
      const u = x * nx + y * ny - TO[m];
      const fm = TF[m],
        D = u < 0 ? dA : dB;
      if (u > -ramp && u < ramp)
        hgt[k] += fm * mix(dA.o + dA.gx * x + dA.gy * y, dB.o + dB.gx * x + dB.gy * y, 0.5 + u / (2 * ramp));
      else hgt[k] += fm * (D.o + D.gx * x + D.gy * y);
      if (u < 0) A[na++] = k;
      else B[nb++] = k;
      const ad = Math.abs(u);
      if (ad < reach) {
        const rel = ad / (0.3 + big * 2);
        if (rel < jd[k]) jd[k] = rel;
        const ow = TW[m],
          gw = Math.max(t * 0.9, ow);
        if (ad < gw) {
          const g = (1 - ad / gw) * TC[m] * fm;
          if (g > crack[k]) crack[k] = g;
          if (ow > 0) hgt[k] -= ow * 2.0 * Math.min(1, (1 - ad / gw) * 2) * fm;
        }
      }
    }
    if (na < 4 || nb < 4) return leaf(L, P);
    function child(sg) {
      const Q = { ...P };
      const sc = Math.min(size, 8 * S) * amp * (0.5 + d * 0.8);
      let dz = (R() < 0.5 ? -1 : 1) * sc * Math.pow(R(), 1.5) * 1.6 * (sg > 0 ? 1 : 0.3) * (si ? 0.6 : 0.95);
      dz = o.cap * Math.tanh(dz / o.cap);
      const tk =
        tilt * (0.5 + d) * (R() < 0.25 ? 2.2 : 0.4) * Math.min(1, (3 * S) / size, o.tcap / (tilt * 1.5 * size * 0.6));
      let tx = gs() * tk,
        ty = gs() * tk;
      if (o.bias) {
        const bk = (R() < 0.65 ? 1 : -0.3) * (0.3 + R()) * Math.min(1, (4 * S) / size);
        tx += o.bias[0] * bk;
        ty += o.bias[1] * bk;
      }
      Q.gx += tx;
      Q.gy += ty;
      Q.o += dz - tx * cx - ty * cy;
      Q.tone += gs() * 0.028;
      if ((dz < -sc * 0.8 && R() < 0.6) || R() < 0.06) Q.age = sat(mix(P.age, rr(0.1, 0.7), rr(0.3, 0.9)));
      else Q.age = sat(P.age + gs() * 0.06);
      Q.rough = sat(P.rough + gs() * 0.15);
      Q.hard = Math.max(0.5, Math.min(2.5, (P.hard || 1) * Math.exp(gs() * 0.65)));
      return Q;
    }
    split(A.subarray(0, na), QA, depth + 1);
    split(B.subarray(0, nb), QB, depth + 1);
  }
  function hair(L, cx, cy, size) {
    const n = Math.round((2 + ((R() * 5) | 0)) * o.hair);
    for (let m = 0; m < n; m++) {
      const a = sets[R() < 0.7 ? 0 : 1][0] + gs() * 0.08,
        hs = (R() * 1000) | 0,
        hk = rr(0.4, 0.8) * S,
        hw = rr(0.6, 1.3),
        dx = Math.cos(a),
        dy = Math.sin(a),
        ox = cx + gs() * size * 0.25,
        oy = cy + gs() * size * 0.25,
        len = Math.min(size * rr(0.3, 0.9), (0.7 + (hs % 10) * 0.1) * S),
        ph = R() * 100,
        dep = rr(0.01, 0.026) * S,
        wd = len * rr(0.2, 0.4);
      for (let q = 0; q < L.length; q++) {
        const k = L[q],
          px = (k % w) * t - ox,
          py = ((k / w) | 0) * t - oy,
          s = (px * dx + py * dy) / len;
        if (s < -0.5 || s > 0.5) continue;
        const u0 = -px * dy + py * dx,
          lim_ = len * 0.1 + t * 5;
        if (u0 > wd + lim_ || u0 < -lim_) continue;
        const kq = (s * len) / hk + 50,
          ki = Math.floor(kq);
        const u =
          u0 -
          Math.min(len * 0.05, 0.06 * S) * (mix(hash(ki, hs, 9), hash(ki + 1, hs, 9), kq - ki) - 0.5) -
          t * 0.4 * tg((s * len) / (0.1 * S), ph);
        const e = Math.cos(s * 3.1416);
        const sw = hw * (0.3 + 1.4 * mix(hash(ki, hs, 4), hash(ki + 1, hs, 4), kq - ki));
        if (Math.abs(u) < t) crack[k] = Math.max(crack[k], Math.min(0.7, e * 0.8 * sw * (1 - Math.abs(u) / t)));
        if (u > 0 && u < wd) hgt[k] -= dep * (0.5 + 0.5 * sw) * e * (1 - u / wd) * sat(u / t);
      }
    }
  }
  split(all, { o: 0, gx: 0, gy: 0, age: o.age, tone: 0, rough: 0.5, hard: 1 }, 0);
  const keep = o.keep;
  {
    const b = blur(hgt, w, h, Math.max(4, (5 * S) / t), 2);
    for (let k = 0; k < N; k++) hgt[k] -= b[k] * (1 - keep);
  }
  {
    const b = blur(hgt, w, h, Math.max(2, (0.15 * S) / t), 1),
      cand = [];
    for (let k = 0; k < N; k += 3) if (hgt[k] - b[k] > 0.03 * S) cand.push(k);
    const nc = Math.round(((W * H) / (S * S)) * o.chips);
    for (let n = 0; n < nc && cand.length; n++) {
      const k = cand[(R() * cand.length) | 0],
        i0 = k % w,
        j0 = (k / w) | 0,
        d = (0.018 + 0.07 * Math.pow(R(), 2.5)) * S,
        ra = (d * 5.5) / t,
        rb = (d * 3.2) / t,
        rot = sets[0][0] + gs() * 0.6,
        cr = Math.cos(rot),
        sr = Math.sin(rot),
        m = Math.ceil(ra),
        z0 = hgt[k],
        ag = rr(0.1, 0.6),
        ph = R() * 50;
      for (let j = -m; j <= m; j++)
        for (let i = -m; i <= m; i++) {
          const ii = i0 + i,
            jj = j0 + j;
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
          const u = (i * cr + j * sr) / ra,
            v = (-i * sr + j * cr) / rb,
            qq =
              Math.max(Math.abs(u), Math.abs(v), (Math.abs(u) + Math.abs(v)) * 0.75) +
              0.2 * tg(ii * t * 5 + ph, jj * t * 5);
          if (qq >= 1) continue;
          const kk = jj * w + ii,
            c = z0 - d * Math.min(1, (1 - qq) * 2) * (0.6 + 0.4 * v);
          if (hgt[kk] > c) {
            hgt[kk] = Math.max(c, hgt[kk] - d);
            age[kk] = Math.min(age[kk], ag);
          }
        }
    }
  }
  {
    const b = blur(hgt, w, h, Math.max(1, (0.08 * S) / t), 1);
    for (let k = 0; k < N; k++) {
      const e = hgt[k] - b[k];
      if (e > 0) hgt[k] -= e * 0.12 * age[k];
    }
  }
  if (o.extra) o.extra({ w, h, t, W, H, hgt, age, tone, crack, jd });
  const wav = o.wav;
  let wv = null;
  if (wav) {
    const WV = new Float32Array(N);
    let a = 0.0095,
      f = 0.8;
    for (let q = 0; q < 6 && (f * t) / S < 0.6; q++) {
      const fx = f * 1.3,
        fy = f,
        st = Math.max(1, Math.min(8, Math.floor(0.25 / ((fx * t) / S))));
      if (st > 1) {
        const cw = Math.ceil(w / st) + 2,
          ch = Math.ceil(h / st) + 2,
          A = new Float32Array(cw * ch);
        for (let j = 0; j < ch; j++)
          for (let i = 0; i < cw; i++) {
            const id = cid[Math.min(h - 1, j * st) * w + Math.min(w - 1, i * st)] % 97;
            A[j * cw + i] = a * gn(((i * st * t) / S) * fx + id * 3.7 + q, ((j * st * t) / S) * fy + q * 2.1);
          }
        for (let j = 0; j < h; j++) {
          const fj = j / st,
            j0 = fj | 0,
            v = fj - j0;
          for (let i = 0; i < w; i++) {
            const fi = i / st,
              i0 = fi | 0,
              u = fi - i0,
              k = j0 * cw + i0;
            WV[j * w + i] += (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + cw] * (1 - u) + A[k + cw + 1] * u) * v;
          }
        }
      } else
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            const k = j * w + i,
              id = cid[k] % 97;
            WV[k] += a * tg(((i * t) / S) * fx + id * 3.7 + q, ((j * t) / S) * fy + q * 2.1);
          }
      f *= 2.1;
      a *= 0.67;
    }
    const wh = 0.0008;
    const WP = coarse(w, h, 8, (i, j) => ss(-0.35, 0.35, tg(i * t * 0.45 + ph0, j * t * 0.35 + 40)));
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        let g = (0.4 + rough[k] * 1.2) * 0.55 + age[k] * 0.6;
        g *= 0.55 + 0.75 * WP[k];
        rough[k] = sat(rough[k] * 0.6 + WP[k] * 0.6 - 0.1);
        const d = (WV[k] + (hash(i, j, 5) - 0.5) * wh) * S * g * wav;
        hgt[k] += d;
        WV[k] = d;
      }
    wv = WV;
  }
  return { w, h, t, W, H, S, hgt, age, tone, crack, jd, cid, rough, R, wv };
}
export function shade(C, o) {
  const { w, h, t, S, hgt, age, tone, crack, jd, R } = C,
    N = w * h;
  const nrm = new Float32Array(N * 3),
    GK = o.gk;
  let hn = hgt;
  if (GK && C.wv) {
    hn = new Float32Array(N);
    for (let k = 0; k < N; k++) hn[k] = hgt[k] + C.wv[k] * (GK[k] - 1) * 0.7;
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        c = hn[k],
        l = hn[i > 0 ? k - 1 : k],
        r = hn[i < w - 1 ? k + 1 : k],
        d = hn[j > 0 ? k - w : k],
        u = hn[j < h - 1 ? k + w : k];
      let gx = (r - l) / 2,
        gy = (u - d) / 2;
      if (Math.abs(r - l) > t * 3) gx = Math.abs(c - l) < Math.abs(r - c) ? c - l : r - c;
      if (Math.abs(u - d) > t * 3) gy = Math.abs(c - d) < Math.abs(u - c) ? c - d : u - c;
      const x = -gx / t,
        y = -gy / t,
        n = 1 / Math.hypot(x, y, 1);
      nrm[k * 3] = x * n;
      nrm[k * 3 + 1] = y * n;
      nrm[k * 3 + 2] = n;
    }
  const up = (A, cw, ch, st) => {
    if (st === 1) return A;
    const O = new Float32Array(N);
    for (let j = 0; j < h; j++) {
      const fj = Math.min(ch - 1.001, j / st),
        j0 = fj | 0,
        v = fj - j0;
      for (let i = 0; i < w; i++) {
        const fi = Math.min(cw - 1.001, i / st),
          i0 = fi | 0,
          u = fi - i0,
          k = j0 * cw + i0;
        O[j * w + i] = (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + cw] * (1 - u) + A[k + cw + 1] * u) * v;
      }
    }
    return O;
  };
  const horizon = (rad, dirs, steps, st, skyw) => {
    const cw = Math.ceil(w / st) + (st > 1),
      ch = Math.ceil(h / st) + (st > 1),
      out = new Float32Array(cw * ch),
      D = [];
    for (let a = 0; a < dirs; a++) {
      const an = ((a + 0.5) / dirs) * 6.2832,
        L = [];
      for (let s = 0; s < steps; s++) {
        const r = Math.max(1, (rad / t) * Math.pow((s + 1) / steps, 1.8));
        L.push([Math.round(Math.cos(an) * r), Math.round(Math.sin(an) * r), r * t]);
      }
      D.push([skyw ? Math.max(0, Math.sin(an)) * 1.5 + 0.25 : 1, L]);
    }
    const OFF = new Int32Array(dirs * steps),
      IR = new Float32Array(dirs * steps),
      WT = new Float32Array(dirs),
      DA = new Int32Array(dirs * steps),
      DB = new Int32Array(dirs * steps);
    let ws = 0;
    D.forEach(([wt, L], a) => {
      WT[a] = wt;
      ws += wt;
      L.forEach(([x, y, r], s) => {
        const e = a * steps + s;
        OFF[e] = y * w + x;
        IR[e] = 1 / r;
        DA[e] = x;
        DB[e] = y;
      });
    });
    for (let cj = 0; cj < ch; cj++)
      for (let ci = 0; ci < cw; ci++) {
        const i = Math.min(w - 1, ci * st),
          j = Math.min(h - 1, cj * st),
          k0 = j * w + i,
          z = hgt[k0] + t * 0.3;
        let v = 0;
        for (let a = 0; a < dirs; a++) {
          let m = 0;
          const e0 = a * steps,
            e1 = e0 + steps;
          for (let e = e0; e < e1; e++) {
            const ii = i + DA[e],
              jj = j + DB[e];
            if (ii < 0 || jj < 0 || ii >= w || jj >= h) break;
            const q = (hgt[k0 + OFF[e]] - z) * IR[e];
            if (q > m) m = q;
          }
          v += WT[a] * (1 - m / Math.sqrt(1 + m * m));
        }
        out[cj * cw + ci] = v / ws;
      }
    return up(out, cw, ch, st);
  };
  const cav = horizon(0.35 * S, 6, 5, 2, false),
    sky = horizon(2.5 * S, 8, 8, Math.max(2, Math.round((0.2 * S) / t)), true);
  const cav1 = o.deep ? horizon(1.1 * S, 6, 7, Math.max(3, Math.round((0.12 * S) / t)), false) : null;
  const hp = blur(hgt, w, h, Math.max(1, (0.1 * S) / t), 1);
  let bold = null;
  if (o.bold) {
    bold = new Float32Array(N);
    o.bold(bold);
  }
  const live = o.live;
  const fresh = o.fresh,
    alb = new Float32Array(N * 3);
  const hp2 = o.hp2 || blur(hgt, w, h, Math.max(2, (0.6 * S) / t), 1);
  const ph = o.ph ?? R() * 50,
    coatK = o.coat,
    ox = o.ox || 0,
    oy = o.oy || 0;
  const fld = (f, oct, fn) =>
    coarse(w, h, Math.max(1, Math.min(16, Math.floor(0.5 / ((f * Math.pow(2, oct - 1) * t) / S)))), (i, j) =>
      fn((i * t + ox) / S + ph, (j * t + oy) / S),
    );
  const FB = fld(0.12, 3, (x, y) => fbm(x * 0.12, y * 0.08, 3)),
    FM = fld(1.1, 3, (x, y) => fbm(x * 1.1 + 7, y * 0.8, 3));
  const FG = fld(1.1, 3, (x, y) => fbm(x * 0.9 + 120, y * 1.1, 3));
  const grK = o.grain,
    spK = o.speck,
    edK = o.edge,
    crK = o.crackK,
    spF = Math.min(18, 0.42 / t);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (live && !live[k]) continue;
      const x = (i * t + ox) / S + ph,
        y = (j * t + oy) / S,
        A = age[k];
      const broad = FB[k],
        mid = FM[k];
      const g1 = tg(x * 9, y * 9),
        g2 = tg(x * 22 + 5, y * 22),
        g3 = hash(i, j, 2) - 0.5;
      const fine = g1 * 0.4 + g2 * 0.7 + g3 * 0.3;
      const gk = GK ? GK[k] : 1;
      let g0 = o.tint[k] + tone[k] + 0.07 * broad + 0.08 * mid + grK * (g1 * 0.3 + g2 * 0.9 + g3 * 0.4) * gk;
      if (spK) {
        const m1 = tg(x * spF + 11.3, y * spF * 0.9 + 4.1) + g3 * 0.5,
          m2 = tg(x * spF * 0.8 + 50, y * spF * 0.8 + 20) - g3 * 0.5,
          sk = spK * sat(gk * 1.5 - 0.75);
        g0 *= 1 - sk * 0.5 * ss(0.32, 0.42, m1) + sk * 0.45 * ss(0.38, 0.48, m2);
      }
      const rind = ss(0.05, 0.4, A);
      let r = fresh[0] * g0 * mix(1, 0.93, rind),
        g = fresh[1] * g0 * mix(1, 0.92, rind),
        b = fresh[2] * g0 * mix(1, 0.91, rind);
      if (!GK) {
        const cm = mix(1, 0.45, ss(0.3, 0.85, A) * sat(coatK + 0.6 * broad + 0.6 * mid + 0.45 * fine));
        r *= cm;
        g *= cm;
        b *= cm;
      }
      const e = (hgt[k] - hp[k]) / S,
        e2 = (hgt[k] - hp2[k]) / S;
      const ed = 1 + edK * (0.15 * ss(0.005, 0.05, e) - 0.15 * ss(0.005, 0.05, -e));
      r *= ed;
      g *= ed;
      b *= ed;
      const vg =
        ss(0.35, 0.6, (-e2 * 4 + crack[k] * 0.3 + ss(0.08, 0, jd[k]) * 0.35) * (0.3 + FG[k] * 2.2) + fine * 0.25) *
        0.1 *
        ss(0.3, 0.6, A);
      if (vg > 0) {
        const q = 0.7 + 0.8 * (g2 + 0.5) + g3 * 0.5,
          dry = ss(-0.2, 0.4, mid);
        r = mix(r, mix(0.045, 0.09, dry) * q, vg);
        g = mix(g, mix(0.06, 0.085, dry) * q, vg);
        b = mix(b, 0.025 * q, vg);
      }
      const cr = 1 - crK * crack[k] * (1 - vg);
      alb[k * 3] = r * cr;
      alb[k * 3 + 1] = g * cr;
      alb[k * 3 + 2] = b * cr;
    }
  const soft = (L, maxH, st) => {
    const ll = Math.hypot(L[0], L[1]) || 1,
      sx = L[0] / ll,
      sy = L[1] / ll,
      rise = (L[2] / ll) * t,
      SS = [];
    let top = -1e9;
    for (let k = 0; k < N; k++) if (hgt[k] > top) top = hgt[k];
    for (let s = 1; s < maxH / t; s += s < 8 ? 1 : s * 0.15)
      SS.push([Math.floor(sx * s + 0.5), Math.floor(sy * s + 0.5), rise * s, 1 / (t * (1.0 + s * 0.15))]);
    const cw = Math.ceil(w / st) + 1,
      ch = Math.ceil(h / st) + 1,
      O = new Float32Array(cw * ch);
    for (let cj = 0; cj < ch; cj++)
      for (let ci = 0; ci < cw; ci++) {
        const i = Math.min(w - 1, ci * st),
          j = Math.min(h - 1, cj * st),
          z = hgt[j * w + i] + t * 0.4;
        let v = 1;
        for (let n = 0; n < SS.length; n++) {
          const q = SS[n],
            ii = i + q[0],
            jj = j + q[1];
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) break;
          const zz = z + q[2];
          if (zz > top) break;
          const d = 0.5 + (zz - hgt[jj * w + ii]) * q[3];
          if (d < v) {
            v = d;
            if (v <= 0) {
              v = 0;
              break;
            }
          }
        }
        O[cj * cw + ci] = v;
      }
    return up(O, cw, ch, st);
  };
  const shadow = (L, maxH) => {
    const V = new Float32Array(N);
    if (L[2] <= 0) return V.fill(1);
    const ll = Math.hypot(L[0], L[1]) || 1,
      sx = L[0] / ll,
      sy = L[1] / ll,
      rise = (L[2] / ll) * t,
      maxS = Math.min(maxH, 12 * S) / t;
    let top = -1e9;
    for (let k = 0; k < N; k++) if (hgt[k] > top) top = hgt[k];
    const SS = [];
    for (let s = 1; s < maxS; s += s < 8 ? 1 : s * 0.12)
      SS.push(Math.floor(sx * s + 0.5), Math.floor(sy * s + 0.5), rise * s, 1 / (t * (0.8 + s * 0.012)));
    const Q = Float64Array.from(SS);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        if (live && !live[j * w + i]) {
          V[j * w + i] = 1;
          continue;
        }
        const z = hgt[j * w + i] + t * 0.4;
        let v = 1;
        for (let e = 0; e < Q.length; e += 4) {
          const ii = i + Q[e],
            jj = j + Q[e + 1];
          if (ii < 0 || jj < 0 || ii >= w || jj >= h) break;
          const zz = z + Q[e + 2];
          if (zz > top) break;
          const d = (zz - hgt[jj * w + ii]) * Q[e + 3];
          if (d < v) {
            v = d;
            if (v <= 0) {
              v = 0;
              break;
            }
          }
        }
        V[j * w + i] = v;
      }
    return V;
  };
  return { nrm, cav, cav1, sky, alb, shadow, soft, bold };
}
