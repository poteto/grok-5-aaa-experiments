import { WL } from './read.js';

export const ARC = { period: 1.28, steps: 512, r0: 0.02, dr: 0.005 };
export const FAR = 0.2;
const TAU = Math.PI * 2,
  NB = 96;

export const AWAY = [-0.94, -0.34];

export function packArc(x, z, r) {
  const q = (v) => ((Math.round((v / ARC.period) * ARC.steps) % ARC.steps) + ARC.steps) % ARC.steps;
  const k = Math.max(1, Math.min(63, Math.round((r - ARC.r0) / ARC.dr)));
  return q(x) + q(z) * 512 + k * 262144;
}
export function arcDist(code, x, z) {
  if (!code) return 0;
  const P = ARC.period,
    s = P / ARC.steps;
  let ox = (code % 512) * s - x,
    oz = (Math.floor(code / 512) % 512) * s - z;
  ox -= P * Math.round(ox / P);
  oz -= P * Math.round(oz / P);
  return Math.hypot(ox, oz) - (ARC.r0 + ARC.dr * Math.floor(code / 262144));
}

function outline(d, p) {
  const R = p.rim,
    n = R.length;
  let cx = 0,
    cz = 0,
    m = 0;
  for (let i = 0; i < n; i++) {
    const o = R[i] * 20;
    if (Math.hypot(d[o + 6], d[o + 7]) > 0.99) {
      cx += d[o];
      cz += d[o + 2];
      m++;
    }
  }
  cx /= m;
  cz /= m;
  const rad = new Float32Array(NB).fill(-1),
    hgt = new Float32Array(NB);
  for (let i = 0; i < n; i++) {
    const o = R[i] * 20;
    if (Math.hypot(d[o + 6], d[o + 7]) < 0.99) continue;
    const dx = d[o] - cx,
      dz = d[o + 2] - cz,
      b = Math.floor((Math.atan2(dz, dx) / TAU + 1) * NB) % NB;
    rad[b] = Math.max(rad[b], Math.hypot(dx, dz));
    hgt[b] = d[o + 1] - WL;
  }
  const known = [];
  for (let i = 0; i < NB; i++) if (rad[i] >= 0) known.push(i);
  for (let k = 0; k < known.length; k++) {
    const a = known[k],
      b = known[(k + 1) % known.length],
      gap = (b - a + NB) % NB || NB;
    for (let s = 1; s < gap; s++) {
      const i = (a + s) % NB,
        t = s / gap;
      rad[i] = rad[a] + (rad[b] - rad[a]) * t;
      hgt[i] = hgt[a] + (hgt[b] - hgt[a]) * t;
    }
  }
  let max = 0,
    mean = 0,
    top = 0;
  for (let i = 0; i < NB; i++) {
    max = Math.max(max, rad[i]);
    mean += rad[i] / NB;
    top = Math.max(top, hgt[i]);
  }
  const at = (A, dx, dz) => {
    const f = (Math.atan2(dz, dx) / TAU + 1) * NB - 0.5,
      i = Math.floor(f),
      t = f - i;
    return A[(i + NB) % NB] * (1 - t) + A[(i + 1 + NB) % NB] * t;
  };
  return {
    cx,
    cz,
    rad,
    hgt,
    max,
    mean,
    top,
    dist: (x, z) => {
      const dx = x - cx,
        dz = z - cz;
      return Math.hypot(dx, dz) - at(rad, dx, dz);
    },
    h: (x, z) => at(hgt, x - cx, z - cz),
  };
}

function fit(O, U, sx, sz, grow) {
  let mx = 0,
    mz = 0;
  const pts = [];
  for (let i = 0; i < NB; i++) {
    const a = ((i + 0.5) / NB) * TAU,
      r = O.rad[i] + grow,
      x = O.cx + sx + Math.cos(a) * r,
      z = O.cz + sz + Math.sin(a) * r;
    if (U.dist(x, z) < 0.06) {
      pts.push([x, z]);
      mx += x;
      mz += z;
    }
  }
  const whole = [O.cx + sx, O.cz + sz, O.mean + grow];
  if (pts.length < 8) return whole;
  mx /= pts.length;
  mz /= pts.length;
  let uu = 0,
    uv = 0,
    vv = 0,
    uuu = 0,
    vvv = 0,
    uvv = 0,
    vuu = 0;
  for (const [x, z] of pts) {
    const u = x - mx,
      v = z - mz;
    uu += u * u;
    uv += u * v;
    vv += v * v;
    uuu += u * u * u;
    vvv += v * v * v;
    uvv += u * v * v;
    vuu += v * u * u;
  }
  const det = uu * vv - uv * uv;
  if (det < 1e-12) return whole;
  const A = 0.5 * (uuu + uvv),
    B = 0.5 * (vvv + vuu),
    uc = (A * vv - B * uv) / det,
    vc = (B * uu - A * uv) / det;
  const r = Math.sqrt(uc * uc + vc * vc + (uu + vv) / pts.length);
  return r > whole[2] * 0.6 && r < whole[2] * 1.6 && r < 0.33 ? [mx + uc, mz + vc, r] : whole;
}

export function seams(m, pads, flowers) {
  const O = pads.map((p) => outline(m.d, p));
  let split = 0;
  pads.forEach((p, pi) => {
    const U = O[pi],
      over = [];
    pads.forEach((q, qi) => {
      if (q.id <= p.id) return;
      const Q = O[qi];
      if (Math.hypot(Q.cx - U.cx, Q.cz - U.cz) > Q.max + U.max + 0.1) return;
      const lift = Math.max(0, Math.min(0.08, (q.yc || 0) - 0.008)),
        s = lift * 0.5,
        g = lift * 0.15;
      const sx = AWAY[0] * s,
        sz = AWAY[1] * s;
      const dist =
        s > 0.002
          ? (x, z) => {
              const a = Q.dist(x, z),
                b = Q.dist(x - sx, z - sz) - g + 0.004,
                h = Math.max(0.012 - Math.abs(a - b), 0) / 0.012;
              return Math.min(a, b) - h * h * 0.003;
            }
          : Q.dist;
      const [x, z, r] = fit(Q, U, sx * 0.6, sz * 0.6, g);
      over.push({ dist, code: packArc(x, z, r), x, z });
    });
    const fl = flowers.filter((f) => Math.hypot(f.x - U.cx, f.z - U.cz) < U.max + f.reach + 0.1);
    let d = m.d;
    if (fl.length)
      for (let v = p.v0; v < p.e1; v++) {
        const o = v * 20;
        let k = 1;
        for (const f of fl) {
          const rr = f.bloom ? f.ext : 0.035,
            t = Math.min(1, Math.max(0, (Math.hypot(d[o] - f.x, d[o + 2] - f.z) / rr - 0.35) / 0.95));
          k = Math.min(k, (f.bloom ? 0.55 : 0.7) + (f.bloom ? 0.45 : 0.3) * t * t * (3 - 2 * t));
        }
        d[o + 8] *= k;
        d[o + 9] *= k;
        d[o + 10] *= k;
      }
    for (let v = p.v0; v < p.e1; v++) {
      d[v * 20 + 18] = 0;
      d[v * 20 + 19] = FAR;
    }
    if (!over.length) return;
    const nv = p.v1 - p.v0,
      D = over.map((c) => {
        const A = new Float32Array(nv);
        for (let i = 0; i < nv; i++) {
          const o = (p.v0 + i) * 20;
          A[i] = c.dist(d[o], d[o + 2]);
        }
        return A;
      });
    const T = new Float32Array(nv);
    for (let i = 0; i < nv; i++) {
      let b = 9;
      for (const A of D) b = Math.min(b, A[i]);
      T[i] = Math.max(-0.1, Math.min(FAR, b));
    }
    const own = new Int16Array(nv).fill(-2),
      copies = new Map();
    for (let t = p.i0; t < p.i1; t += 3) {
      const I = m.idx,
        a = I[t] - p.v0,
        b = I[t + 1] - p.v0,
        c = I[t + 2] - p.v0;
      let best = -1,
        bd = 0.12;
      for (let k = 0; k < over.length; k++) {
        const A = D[k],
          s = Math.min(A[a], A[b], A[c]) * 0.5 + (A[a] + A[b] + A[c]) / 6;
        if (s < bd) {
          bd = s;
          best = k;
        }
      }
      if (best < 0) continue;
      const code = over[best].code;
      for (let j = 0; j < 3; j++) {
        const i = m.idx[t + j] - p.v0;
        let v = p.v0 + i;
        if (own[i] === -2) own[i] = best;
        else if (own[i] !== best) {
          const key = i * 64 + best;
          let w = copies.get(key);
          if (w === undefined) {
            w = m.v(0, 0, 0, 0, 1, 0);
            d = m.d;
            d.copyWithin(w * 20, v * 20, v * 20 + 20);
            copies.set(key, w);
            split++;
          }
          v = w;
          m.idx[t + j] = v;
        }
        const o = v * 20;
        d[o + 18] = code;
        d[o + 19] = Math.round((T[i] - arcDist(code, d[o], d[o + 2])) * 2000) / 2000;
      }
    }
    for (let t = p.i0; t < p.i1; t += 3) {
      const I = m.idx;
      let plain = true;
      for (let j = 0; j < 3; j++) if (I[t + j] >= p.v1) plain = false;
      if (!plain) continue;
      const a = I[t] - p.v0,
        b = I[t + 1] - p.v0,
        c = I[t + 2] - p.v0;
      let any = false;
      for (const A of D)
        if (Math.min(A[a], A[b], A[c]) * 0.5 + (A[a] + A[b] + A[c]) / 6 < 0.12) {
          any = true;
          break;
        }
      if (any) continue;
      for (let j = 0; j < 3; j++) {
        const i = m.idx[t + j] - p.v0;
        let v = p.v0 + i;
        if (own[i] >= 0) {
          const key = i * 64 + 63;
          let w = copies.get(key);
          if (w === undefined) {
            w = m.v(0, 0, 0, 0, 1, 0);
            d = m.d;
            d.copyWithin(w * 20, v * 20, v * 20 + 20);
            copies.set(key, w);
            split++;
          }
          v = w;
          m.idx[t + j] = v;
        }
        d[v * 20 + 18] = 0;
        d[v * 20 + 19] = Math.round(T[i] * 500) / 500;
      }
    }
  });
  return split;
}
