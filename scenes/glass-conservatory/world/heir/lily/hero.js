import { FLANK } from '../../gen/phys-fall.js';
import { cameraAt, DURATION } from '../../camera.js';

const NU = 36,
  NV = 60,
  W = NU + 1,
  MID = NU / 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function fallEdge(B, width = 1) {
  const hw = B.hw * width,
    lw = B.land * width;
  return (y) => {
    const drop = Math.max(0, B.from[1] - y),
      tt = Math.min(B.T, (B.v0[1] + Math.sqrt(B.v0[1] ** 2 + 19.62 * drop)) / 9.81),
      u = tt / B.T;
    const xl = -hw + 2 * (hw - lw) * (u * (1.25 - 0.25 * u)) * 0.4;
    return [B.from[0] + B.v0[0] * tt + B.ax[0] * xl, y, B.from[2] + B.v0[2] * tt + B.ax[1] * xl];
  };
}

export function clearHero(sim, B, { gap = 0.04, width = 1 } = {}) {
  const bi = sim?.bodies?.findIndex((b) => b.name === 'hero-leaf') ?? -1;
  if (bi < 0 || !B?.ax) return null;
  const g = sim.bodies[bi].geometry,
    U = g.uv;
  if (
    !U ||
    g.position.length < W * (NV + 1) * 3 ||
    Math.abs(U[MID * 2] - 0.5) > 1e-3 ||
    U[0] !== 0 ||
    Math.abs(U[NU * 2] - 1) > 1e-3
  )
    return null;
  const base = sim.deform.bind(sim),
    P = new Float32Array(g.position.length),
    edge = fallEdge(B, width);
  const e = cameraAt(2.7).position,
    c = edge(0.4);
  let vx = c[0] - e[0],
    vz = c[2] - e[2];
  const vl = Math.hypot(vx, vz);
  vx /= vl;
  vz /= vl;
  const rx = -vz,
    rz = vx,
    sgn = rx * B.ax[0] + rz * B.ax[1] < 0 ? -1 : 1;
  const clear = (x, y, z) => {
    const q = edge(y),
      a = (q[0] - x) * B.ax[0] + (q[2] - z) * B.ax[1];
    const d0 = (q[0] - e[0]) * vx + (q[2] - e[2]) * vz,
      d1 = (x - e[0]) * vx + (z - e[2]) * vz;
    const s0 = ((q[0] - e[0]) * rx + (q[2] - e[2]) * rz) / d0,
      s1 = ((x - e[0]) * rx + (z - e[2]) * rz) / d1;
    return Math.min(a, (s0 - s1) * sgn * d0);
  };
  base(bi, 2.7, P);
  const row = 28 * W,
    side =
      clear(P[row * 3], P[row * 3 + 1], P[row * 3 + 2]) <
      clear(P[(row + NU) * 3], P[(row + NU) * 3 + 1], P[(row + NU) * 3 + 2])
        ? -1
        : 1;
  const col = (k) => MID + side * k;
  const times = [];
  for (let t = 0; t <= Math.min(DURATION, 25); t += t < 6.5 ? 0.3 : 1.7) times.push(t);
  let hitK = 9,
    hitJ = 28;
  if (FLANK) {
    let far = 0,
      js = 0,
      n = 0;
    for (const t of times) {
      base(bi, t, P);
      let best = 1e9,
        bk = -1;
      for (let j = 0; j <= NV; j++)
        for (let k = 0; k <= MID; k++) {
          const o = (j * W + col(k)) * 3,
            tt = Math.sqrt(Math.max(0, (FLANK.from[1] - P[o + 1]) / 4.905));
          const d = Math.hypot(P[o] - FLANK.from[0] - FLANK.v0[0] * tt, P[o + 2] - FLANK.from[2] - FLANK.v0[2] * tt);
          if (d < best) {
            best = d;
            bk = j * 100 + k;
          }
        }
      if (best < 0.03) {
        far = Math.max(far, bk % 100);
        js += Math.floor(bk / 100);
        n++;
      }
    }
    if (n) {
      hitK = far;
      hitJ = js / n;
    }
  }
  const src = (j, f, out) => {
    const i = Math.min(MID - 1, Math.floor(f)),
      w = f - i,
      a = (j * W + col(i)) * 3,
      b = (j * W + col(i + 1)) * 3;
    for (let q = 0; q < 3; q++) out[q] = P[a + q] + (P[b + q] - P[a + q]) * w;
    return out;
  };
  const map = (k, s) => {
    const u = k / MID;
    return k * (1 - (1 - s) * (0.2 + 0.8 * u * u));
  };
  const S = new Float32Array(NV + 1).fill(1),
    tmp = [0, 0, 0];
  let before = 9;
  for (const t of times) {
    base(bi, t, P);
    for (let j = 0; j <= NV; j++)
      for (let k = 4; k <= MID; k += 2) {
        const o = (j * W + col(k)) * 3,
          d = clear(P[o], P[o + 1], P[o + 2]);
        before = Math.min(before, d);
        if (d >= gap) continue;
        while (S[j] > 0.64) {
          src(j, map(k, S[j]), tmp);
          if (clear(tmp[0], tmp[1], tmp[2]) >= gap) break;
          S[j] -= 0.02;
        }
      }
  }
  if (before >= gap) return { before, after: before, changed: false };
  const low = Math.min(...S),
    even = 1 - (1 - low) * 0.6,
    T = new Float32Array(NV + 1).fill(even);
  for (let j = 0; j <= NV; j++)
    for (let d = -24; d <= 24; d++) {
      const q = j + d;
      if (q >= 0 && q <= NV && S[q] < even) T[j] = Math.min(T[j], even - (even - S[q]) * (1 - ss(0, 24, Math.abs(d))));
    }
  const F = new Float32Array((NV + 1) * (MID + 1));
  for (let j = 0; j <= NV; j++) for (let k = 0; k <= MID; k++) F[j * (MID + 1) + k] = map(k, T[j]);
  const buf = new Float32Array((MID + 1) * 3);
  const apply = (A) => {
    for (let j = 0; j <= NV; j++) {
      if (T[j] >= 1) continue;
      for (let k = 0; k <= MID; k++) {
        const o = (j * W + col(k)) * 3;
        buf[k * 3] = A[o];
        buf[k * 3 + 1] = A[o + 1];
        buf[k * 3 + 2] = A[o + 2];
      }
      for (let k = 1; k <= MID; k++) {
        const f = F[j * (MID + 1) + k];
        if (f === k) continue;
        const i = Math.min(MID - 1, Math.floor(f)),
          w = f - i,
          o = (j * W + col(k)) * 3;
        for (let q = 0; q < 3; q++) A[o + q] = buf[i * 3 + q] + (buf[i * 3 + 3 + q] - buf[i * 3 + q]) * w;
      }
    }
  };
  let after = 9;
  for (const t of times) {
    base(bi, t, P);
    apply(P);
    for (let v = 0; v < W * (NV + 1); v++) after = Math.min(after, clear(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]));
  }
  const H = {
    on: true,
    changed: true,
    before: +before.toFixed(3),
    after: +after.toFixed(3),
    least: +low.toFixed(2),
    slip: +(hitK - map(hitK, T[Math.round(hitJ)])).toFixed(1),
  };
  sim.deform = (i, t, pos, nrm) => {
    const r = base(i, t, pos, nrm);
    if (i === bi && H.on) {
      apply(pos);
      if (nrm) apply(nrm);
    }
    return r;
  };
  return H;
}
