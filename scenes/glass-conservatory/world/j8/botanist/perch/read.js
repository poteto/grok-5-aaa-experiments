import { add, sub, mul, mad, dot, cross, len, nrm, mix3, clamp, perp, P3, P4, resample, smooth, plen } from './core.js';

export const modeOf = (e) => Math.floor(e + 0.005);
export const clsOf = (z) => Math.floor(z + 1e-4) >> 5;
export const tagOf = (y) => (y >= 127.5 ? Math.floor((y - 128 + 0.25) / 2) : -1);
export const ageOf = (y) => (y >= 127.5 ? y - 128 - 2 * tagOf(y) : y);

export function comps(g) {
  const P = g.position,
    I = g.index,
    out = [];
  let t = 0;
  while (t < I.length) {
    const t0 = t;
    let lo = I[t],
      hi = lo,
      area = 0;
    for (; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        l = a < b ? (a < c ? a : c) : b < c ? b : c,
        h = a > b ? (a > c ? a : c) : b > c ? b : c;
      if (t > t0 && (l > hi || h < lo)) break;
      if (l < lo) lo = l;
      if (h > hi) hi = h;
      const A = a * 3,
        B = b * 3,
        D = c * 3,
        ux = P[B] - P[A],
        uy = P[B + 1] - P[A + 1],
        uz = P[B + 2] - P[A + 2],
        vx = P[D] - P[A],
        vy = P[D + 1] - P[A + 1],
        vz = P[D + 2] - P[A + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      area += 0.5 * Math.sqrt(x * x + y * y + z * z);
    }
    out.push({ t0, t1: t, lo, hi, area, i: out.length, used: 0 });
  }
  return out;
}

export function stats(g, t0, t1, most = 450) {
  const P = g.position,
    N = g.normal,
    C = g.color,
    E = g.extra,
    I = g.index,
    G = g.gain,
    U = g.uv;
  const st = 3 * Math.max(1, ((t1 - t0) / most) | 0);
  let area = 0,
    cx = 0,
    cy = 0,
    cz = 0,
    nx = 0,
    ny = 0,
    nz = 0,
    r = 0,
    gg = 0,
    bb = 0,
    gain = 0,
    tr = 0,
    gx = 0,
    gy = 0,
    gz = 0,
    v0 = 9,
    v1 = -9,
    u = 0;
  for (let t = t0; t < t1; t += st) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      A = a * 3,
      B = b * 3,
      D = c * 3;
    const ux = P[B] - P[A],
      uy = P[B + 1] - P[A + 1],
      uz = P[B + 2] - P[A + 2],
      vx = P[D] - P[A],
      vy = P[D + 1] - P[A + 1],
      vz = P[D + 2] - P[A + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      w = 0.5 * Math.sqrt(x * x + y * y + z * z);
    if (!(w > 0)) continue;
    area += w;
    gx += x;
    gy += y;
    gz += z;
    const k = w / 3;
    for (let j = 0; j < 3; j++) {
      const v = I[t + j],
        p = v * 3,
        q = v * 4;
      cx += P[p] * k;
      cy += P[p + 1] * k;
      cz += P[p + 2] * k;
      nx += N[p] * k;
      ny += N[p + 1] * k;
      nz += N[p + 2] * k;
      r += C[q] * k;
      gg += C[q + 1] * k;
      bb += C[q + 2] * k;
      gain += G[v] * k;
      tr += E[q + 3] * k;
      const vv = U[v * 2 + 1];
      u += Math.abs(U[v * 2] - 0.5) * k;
      if (vv < v0) v0 = vv;
      if (vv > v1) v1 = vv;
    }
  }
  const k = 1 / (area || 1);
  return {
    area: (area * st) / 3,
    c: [cx * k, cy * k, cz * k],
    n: nrm([nx, ny, nz]),
    col: [r * k, gg * k, bb * k],
    gain: gain * k,
    tr: tr * k,
    gn: nrm([gx, gy, gz]),
    v0,
    v1,
    u: u * k,
  };
}

function spineOf(g, c) {
  const P = g.position,
    I = g.index,
    n = (c.t1 - c.t0) / 3,
    C = [];
  for (let t = c.t0; t < c.t1; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      d = I[t + 2] * 3;
    C.push([(P[a] + P[b] + P[d]) / 3, (P[a + 1] + P[b + 1] + P[d + 1]) / 3, (P[a + 2] + P[b + 2] + P[d + 2]) / 3]);
  }
  let w = 2;
  {
    let m = 0;
    for (let i = 1; i < Math.min(n, 16); i++) {
      const d = len(sub(C[i], C[0]));
      if (i === 1) m = d;
      if (d > m * 2.2 + 1e-4) {
        w = i;
        break;
      }
      w = i + 1;
    }
    w = clamp(w + (w & 1), 2, 16);
  }
  const S = [],
    V = [];
  for (let i = 0; i < n; i += w) {
    let q = [0, 0, 0],
      k = 0;
    for (let j = i; j < Math.min(n, i + w); j++) {
      q = add(q, C[j]);
      k++;
    }
    q = mul(q, 1 / k);
    if (!S.length || len(sub(q, S[S.length - 1])) > 1e-4) {
      S.push(q);
      V.push(I[c.t0 + i * 3]);
    }
  }
  if (S.length < 2) return { S, V, rad: 0.002 };
  const end = (t, from, dir) => {
    let best = 0,
      bp = from;
    for (let k = t; k < t + w * 3 && k < c.t1; k++) {
      const p = P3(P, I[k]),
        d = dot(sub(p, from), dir);
      if (d > best) {
        best = d;
      }
    }
    return mad(from, dir, best);
  };
  const d0 = nrm(sub(S[0], S[1])),
    m = S.length - 1,
    d1 = nrm(sub(S[m], S[m - 1]));
  let rad = 0;
  for (let k = c.t0; k < Math.min(c.t1, c.t0 + w * 3); k++) {
    const d = sub(P3(P, I[k]), S[0]);
    rad = Math.max(rad, len(mad(d, d0, -dot(d, d0))));
  }
  S[0] = end(c.t0, S[0], d0);
  S[m] = end(Math.max(c.t0, c.t1 - w * 3), S[m], d1);
  return { S, V, rad };
}

export function onSpine(o, p) {
  const K = o.length - 1;
  let best = 1e9,
    bu = 0,
    bx = o[0][0],
    by = o[0][1],
    bz = o[0][2];
  for (let i = 0; i < K; i++) {
    const a = o[i],
      b = o[i + 1],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const t = clamp(
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy + (p[2] - a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1),
    );
    const x = a[0] + dx * t,
      y = a[1] + dy * t,
      z = a[2] + dz * t,
      ex = p[0] - x,
      ey = p[1] - y,
      ez = p[2] - z,
      d = ex * ex + ey * ey + ez * ez;
    if (d < best) {
      best = d;
      bu = (i + t) / K;
      bx = x;
      by = y;
      bz = z;
    }
  }
  return [bu, Math.sqrt(best), [bx, by, bz]];
}

const NB = 6;

function fitPinna(g, F, t0, t1, lo, hi, nc, c0, c1) {
  const P = g.position,
    N = g.normal,
    I = g.index,
    C = g.color,
    W = g.wind,
    G = g.gain,
    E = g.extra;
  const rough = F.rough,
    s = stats(g, t0, t1, rough ? 120 : 450);
  if (s.area < 1e-7) return null;
  const nv = hi - lo + 1,
    step = Math.max(1, (nv / (rough ? 30 : 80)) | 0),
    tstep = 3 * Math.max(1, ((t1 - t0) / (rough ? 60 : 200)) | 0);
  let base = null,
    bd = 1e9,
    bu = 0,
    bv = lo;
  const coarse = F.coarse;
  for (let v = lo; v <= Math.min(hi, lo + Math.max(12, nv >> 1)); v += v - lo < 12 ? 1 : step) {
    const r = onSpine(coarse, P3(P, v));
    if (r[1] < bd) {
      bd = r[1];
      bu = r[0];
      base = r[2];
      bv = v;
    }
  }
  [bu, bd, base] = onSpine(F.o, P3(P, bv));
  let tip = base,
    far = 0,
    tv = bv;
  for (let v = lo; v <= hi; v += Math.max(1, step >> 1)) {
    const x = P[v * 3] - base[0],
      y = P[v * 3 + 1] - base[1],
      z = P[v * 3 + 2] - base[2],
      d = x * x + y * y + z * z;
    if (d > far) {
      far = d;
      tv = v;
    }
  }
  tip = P3(P, tv);
  far = Math.sqrt(far);
  if (far < 0.004) return null;
  const ax = nrm(sub(tip, base));
  const acc = new Float64Array((NB + 1) * 4),
    nacc = new Float64Array((NB + 1) * 3),
    wacc = new Float64Array((NB + 1) * 2),
    rep = new Int32Array(NB + 1).fill(-1);
  const bin = (v) =>
    Math.min(
      NB,
      Math.max(
        0,
        Math.round(
          (((P[v * 3] - base[0]) * ax[0] + (P[v * 3 + 1] - base[1]) * ax[1] + (P[v * 3 + 2] - base[2]) * ax[2]) / far) *
            NB,
        ),
      ),
    );
  for (let t = t0; t < t1; t += tstep) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const ux = P[b * 3] - P[a * 3],
      uy = P[b * 3 + 1] - P[a * 3 + 1],
      uz = P[b * 3 + 2] - P[a * 3 + 2],
      vx = P[c * 3] - P[a * 3],
      vy = P[c * 3 + 1] - P[a * 3 + 1],
      vz = P[c * 3 + 2] - P[a * 3 + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      w = Math.sqrt(x * x + y * y + z * z) / 6 + 1e-12;
    for (let j = 0; j < 3; j++) {
      const v = I[t + j],
        k = bin(v);
      for (let q = 0; q < 3; q++) {
        acc[k * 4 + q] += P[v * 3 + q] * w;
        nacc[k * 3 + q] += N[v * 3 + q] * w;
      }
      acc[k * 4 + 3] += w;
      wacc[k * 2] += W[v * 4] * w;
      wacc[k * 2 + 1] += W[v * 4 + 2] * w;
      if (rep[k] < 0) rep[k] = v;
    }
  }
  const pts = [base],
    nrms = [],
    winds = [],
    reps = [];
  let last = bv;
  for (let k = 0; k <= NB; k++) {
    const w = acc[k * 4 + 3];
    if (rep[k] >= 0) last = rep[k];
    reps.push(last);
    if (k > 0 && k < NB)
      pts.push(w > 0 ? [acc[k * 4] / w, acc[k * 4 + 1] / w, acc[k * 4 + 2] / w] : mix3(base, tip, k / NB));
    nrms.push(w > 0 ? nrm([nacc[k * 3], nacc[k * 3 + 1], nacc[k * 3 + 2]]) : s.n);
    const ww = P4(W, last);
    if (w > 0) {
      ww[0] = wacc[k * 2] / w;
      ww[2] = wacc[k * 2 + 1] / w;
    }
    winds.push(ww);
  }
  pts.push(tip);
  if (rough) {
    for (let k = 1; k < NB; k++) pts[k] = mix3(pts[k], mix3(base, tip, k / NB), 0.5);
    const mv = I[t0 + (((t1 - t0) / 6) | 0) * 3];
    return {
      ...s,
      G: null,
      t0,
      t1,
      lo,
      hi,
      nc,
      u: bu,
      off: bd,
      base,
      tip,
      pts,
      nrms,
      winds,
      reps,
      L: plen(pts),
      chord: far,
      hw: 0,
      hang: 0.2,
      asym: 0,
      costa: false,
      ex: P4(E, mv),
      ex0: P4(E, I[t0]),
      mv,
      uv: s.u,
      v0: s.v0,
      v1: s.v1,
    };
  }
  let costa = null,
    V = [];
  if (nc > 1 && nc < 6 && c1)
    for (let v = c1.lo; v <= c1.hi; v++)
      if (Math.abs(g.uv[v * 2] - 0.5) < 0.01) {
        const q = P3(P, v);
        V.push([dot(sub(q, base), ax), q]);
      }
  if (V.length < 3) {
    V = [];
    if (nc > 1 && c0 && c0.area < s.area * 0.35)
      for (let v = c0.lo; v <= c0.hi; v++) {
        const q = P3(P, v);
        V.push([dot(sub(q, base), ax), q]);
      }
  }
  if (V.length > 1) {
    V.sort((a, b) => a[0] - b[0]);
    const span = V[V.length - 1][0] - V[0][0];
    if (span > far * 0.6) {
      costa = [];
      for (const [d, q] of V) {
        const l = costa[costa.length - 1];
        if (l && d - l.d < span * 0.06) {
          l.q = add(l.q, q);
          l.n++;
        } else costa.push({ d, q, n: 1 });
      }
      costa = costa.map((l) => ({ d: l.d, q: mul(l.q, 1 / l.n) }));
      if (costa.length < 2) costa = null;
    }
  }
  if (costa) {
    const lastc = costa[costa.length - 1];
    for (let k = 1; k < NB; k++) {
      const d = (far * k) / NB;
      let i = 0;
      while (i < costa.length - 2 && costa[i + 1].d < d) i++;
      const a = costa[i],
        b = costa[i + 1];
      pts[k] =
        d > lastc.d
          ? mix3(lastc.q, tip, clamp((d - lastc.d) / (far - lastc.d || 1)))
          : mix3(a.q, b.q, clamp((d - a.d) / (b.d - a.d || 1)));
    }
  }
  for (let it = 0; it < (costa ? (costa.length < 4 ? 1 : 0) : 2); it++) {
    const q = pts.slice();
    for (let k = 1; k < NB; k++) pts[k] = mix3(q[k], mix3(q[k - 1], q[k + 1], 0.5), 0.6);
  }
  const T = pts.map((_, k) => nrm(sub(pts[Math.min(NB, k + 1)], pts[Math.max(0, k - 1)])));
  const A = T.map((t, k) => perp(cross(nrms[k], t), t)),
    Nf = T.map((t, k) => cross(t, A[k]));
  const wl = new Float32Array(NB + 1),
    wr = new Float32Array(NB + 1),
    hl = new Float32Array(NB + 1),
    hr = new Float32Array(NB + 1);
  for (let v = lo; v <= hi; v += step) {
    const px = P[v * 3],
      py = P[v * 3 + 1],
      pz = P[v * 3 + 2],
      f = clamp(((px - base[0]) * ax[0] + (py - base[1]) * ax[1] + (pz - base[2]) * ax[2]) / far) * NB,
      k = Math.min(NB - 1, f | 0),
      w = f - k,
      a = pts[k],
      b = pts[k + 1];
    const dx = px - a[0] - (b[0] - a[0]) * w,
      dy = py - a[1] - (b[1] - a[1]) * w,
      dz = pz - a[2] - (b[2] - a[2]) * w,
      kk = Math.round(f),
      Q = A[kk],
      M = Nf[kk],
      x = dx * Q[0] + dy * Q[1] + dz * Q[2];
    if (x > wr[kk]) {
      wr[kk] = x;
      hr[kk] = dx * M[0] + dy * M[1] + dz * M[2];
    }
    if (-x > wl[kk]) {
      wl[kk] = -x;
      hl[kk] = dx * M[0] + dy * M[1] + dz * M[2];
    }
  }
  let hw = 0,
    hang = 0,
    hn = 0,
    wl2 = 0,
    wr2 = 0;
  for (let k = 0; k < NB; k++) {
    const m = (wl[k] + wr[k]) / 2;
    if (m > hw) hw = m;
    wl2 = Math.max(wl2, wl[k]);
    wr2 = Math.max(wr2, wr[k]);
    if (k && wl[k] > 0.002 && wr[k] > 0.002) {
      hang += -(hl[k] + hr[k]) / (wl[k] + wr[k]);
      hn++;
    }
  }
  let mv = last;
  {
    const t = t0 + (((t1 - t0) / 6) | 0) * 3;
    if (t < t1) mv = I[t];
  }
  return {
    ...s,
    G: null,
    t0,
    t1,
    lo,
    hi,
    nc,
    u: bu,
    off: bd,
    base,
    tip,
    pts,
    nrms,
    winds,
    reps,
    L: plen(pts),
    chord: far,
    hw,
    hang: hn ? hang / hn : 0,
    asym: clamp((wr2 - wl2) / (wr2 + wl2 || 1), -0.3, 0.3),
    costa: !!costa,
    ex: P4(E, mv),
    ex0: P4(E, I[t0]),
    mv,
    uv: s.u,
    v0: s.v0,
    v1: s.v1,
  };
}

export function readPlant(g) {
  const E = g.extra,
    C = comps(g),
    fronds = [],
    leaves = [];
  let F = null;
  const close = () => {
    if (F && F.groups.length >= 6) {
      const f = finish(g, F);
      if (f) fronds.push(f);
    }
    F = null;
  };
  for (const c of C) {
    const o = c.lo * 4,
      e0 = E[o],
      m = modeOf(e0),
      cls = clsOf(E[o + 2]),
      tr = E[o + 3],
      dmg = e0 - m;
    const fern = cls >= 8 && cls <= 10;
    if (!fern) {
      close();
      if ((m === 1 || m === 0 || m === 2) && dmg < 0.9 && c.t1 - c.t0 >= 12) {
        const l = fitLeaf(g, c);
        if (l) {
          leaves.push(l);
          c.used = 1;
        }
      }
      continue;
    }
    const stem = (m === 3 && tr < 0.46) || (m === 0 && tr <= 0.25);
    if (stem) {
      close();
      if (c.hi - c.lo >= 6 && Math.abs(ageOf(E[o + 1]) - 0.1) > 0.01)
        F = { stem: c, groups: [], cs: [c], hi: c.hi, t1: c.t1 };
      continue;
    }
    if (!F) continue;
    if (m > 2 || dmg > 0.9 || c.lo - F.hi > 16) {
      close();
      continue;
    }
    F.cs.push(c);
    F.hi = Math.max(F.hi, c.hi);
    F.t1 = c.t1;
    const z = E[o + 2],
      G = F.groups[F.groups.length - 1];
    const p0 = P3(g.position, g.index[c.t0]);
    if (G && G.z === z && c.t0 === G.t1 && len(sub(p0, G.p)) < G.reach) {
      G.t1 = c.t1;
      G.hi = Math.max(G.hi, c.hi);
      G.lo = Math.min(G.lo, c.lo);
      G.n++;
      if (!G.c1) G.c1 = c;
    } else {
      let r = 0;
      for (let v = c.lo; v <= c.hi; v++) r = Math.max(r, len(sub(P3(g.position, v), p0)));
      F.groups.push({ z, t0: c.t0, t1: c.t1, lo: c.lo, hi: c.hi, n: 1, p: p0, reach: r * 1.3 + 0.01, c0: c });
    }
  }
  close();
  return { C, fronds, leaves };
}

function finish(g, F) {
  const sp = spineOf(g, F.stem);
  if (sp.S.length < 3) return null;
  {
    const m = sp.S.length - 1,
      e = sp.S[m],
      d = nrm(sub(e, sp.S[m - 1]));
    let far = 0,
      q = null;
    for (const G of F.groups) {
      const x = dot(sub(G.p, e), d);
      if (x > far && x < 0.15 && len(mad(sub(G.p, e), d, -x)) < 0.03 + x * 0.5) {
        far = x;
        q = G.p;
      }
    }
    if (q && far > 0.004) {
      sp.S.push(q);
      sp.V.push(sp.V[m]);
    }
  }
  const R = resample(smooth(sp.S, 3), 24);
  F.o = R.o;
  F.L = R.L;
  F.coarse = resample(R.o, 8).o;
  F.rad = sp.rad;
  F.sv = sp.V;
  F.S = sp.S;
  if (F.L < 0.08) return null;
  F.g = g;
  const s = stats(g, F.groups[0].t0, F.t1);
  Object.assign(F, {
    area: s.area,
    c: s.c,
    n: s.n,
    col: s.col,
    gain: s.gain,
    tr: s.tr,
    t0: F.stem.t0,
    tris: (F.t1 - F.stem.t0) / 3,
  });
  const G = F.groups[F.groups.length >> 1];
  F.ex = P4(g.extra, g.index[G.t0 + (((G.t1 - G.t0) / 6) | 0) * 3]);
  F.sex = P4(g.extra, F.stem.lo);
  F.scol = [g.color[F.stem.lo * 4], g.color[F.stem.lo * 4 + 1], g.color[F.stem.lo * 4 + 2]];
  for (const c of F.cs) c.used = 1;
  return F;
}

export function pinnae(F) {
  if (F.pin) return F.pin;
  F.pin = [];
  for (const G of F.groups) {
    const p = fitPinna(F.g, F, G.t0, G.t1, G.lo, G.hi, G.n, G.c0, G.c1);
    if (p) {
      p.G = G;
      F.pin.push(p);
    }
  }
  return F.pin;
}

function fitLeaf(g, c) {
  const P = g.position,
    U = g.uv,
    mid = [],
    L = [],
    R = [];
  for (let v = c.lo; v <= c.hi; v++) {
    const u = U[v * 2],
      w = U[v * 2 + 1];
    const e = { v, t: w, p: P3(P, v), u };
    if (Math.abs(u - 0.5) < 0.04) mid.push(e);
    else if (u > 0.5) R.push(e);
    else L.push(e);
  }
  if (mid.length < 2 || L.length < 2 || R.length < 2) return null;
  const by = (a, b) => a.t - b.t;
  mid.sort(by);
  L.sort(by);
  R.sort(by);
  const base = mid[0].p,
    tip = mid[mid.length - 1].p,
    Ln = len(sub(tip, base));
  if (Ln < 0.01 || Ln > 0.6) return null;
  const s = stats(g, c.t0, c.t1);
  const outer = (S) => {
    const o = [];
    for (const e of S) {
      const q = o[o.length - 1];
      if (q && Math.abs(q.t - e.t) < 0.02) {
        if (Math.abs(e.u - 0.5) > Math.abs(q.u - 0.5)) o[o.length - 1] = e;
      } else o.push(e);
    }
    return o;
  };
  return {
    ...c,
    ...s,
    mid,
    L: outer(L),
    R: outer(R),
    base,
    tip,
    len: Ln,
    ex: P4(g.extra, mid[0].v),
    v0: mid[0].t,
    v1: mid[mid.length - 1].t,
  };
}
