//
//
import * as V from '../../../world/geo/vast.js';

const mixc = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function blur(a, nx, nz, r, passes = 2) {
  let s = a;
  for (let p = 0; p < passes; p++) {
    const t = new Float32Array(a.length),
      o = new Float32Array(a.length);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        let v = 0;
        for (let k = -r; k <= r; k++) v += s[j * nx + Math.min(nx - 1, Math.max(0, i + k))];
        t[j * nx + i] = v / (2 * r + 1);
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        let v = 0;
        for (let k = -r; k <= r; k++) v += t[Math.min(nz - 1, Math.max(0, j + k)) * nx + i];
        o[j * nx + i] = v / (2 * r + 1);
      }
    s = o;
  }
  return s;
}

//
//
function layers(M, cam, o) {
  const { x0, z0, sx, sz, nx, nz } = M,
    cx = sx / nx,
    cz = sz / nz,
    L = new Float32Array(nx * nz);
  const [ox, , oz] = cam.o,
    reach = o.reach ?? 350,
    core = o.core ?? 0.0;
  for (const [ri, R] of (V.RIDGES || []).entries()) {
    const K = R.crest,
      w = (o.weights || [1, 1, 1, 1, 1])[ri] ?? 1;
    //
    const a0 = K[0],
      a1 = K[1],
      rl = Math.hypot(a0[0] - a1[0], a0[2] - a1[2]);
    const P = [[a0[0] + ((a0[0] - a1[0]) / rl) * 3000, 0, a0[2] + ((a0[2] - a1[2]) / rl) * 3000], ...K];
    const e0 = K[K.length - 1],
      e1 = K[K.length - 2],
      el = Math.hypot(e0[0] - e1[0], e0[2] - e1[2]);
    P.push([e0[0] + ((e0[0] - e1[0]) / el) * 4000, 0, e0[2] + ((e0[2] - e1[2]) / el) * 4000]);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = x0 + (i + 0.5) * cx,
          z = z0 + (j + 0.5) * cz,
          dx = x - ox,
          dz = z - oz;
        for (let s = 0; s < P.length - 1; s++) {
          const ax = P[s][0],
            az = P[s][2],
            ex = P[s + 1][0] - ax,
            ez = P[s + 1][2] - az;
          const den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-6) continue;
          const t = ((ax - ox) * ez - (az - oz) * ex) / den,
            u = ((ax - ox) * dz - (az - oz) * dx) / den;
          if (t <= 0 || t >= 1 || u < 0 || u > 1) continue;
          const behind = (1 - t) * Math.hypot(dx, dz);
          let k = sm(0, 200, behind) * (1 - 0.5 * sm(1500, 3500, behind));
          if (s === P.length - 2) k *= core + (1 - core) * (1 - sm(0, reach, u * 4000));
          L[j * nx + i] += k * w;
          break;
        }
      }
  }
  for (let i = 0; i < L.length; i++) L[i] = 2.5 * (1 - Math.exp(-L[i] / 2.5));
  return blur(L, nx, nz, 2, 2);
}

//
export function buildMist(G, M, cam, noise, o = {}) {
  const { x0, z0, sx, sz, nx, nz } = M,
    cx = sx / nx,
    cz = sz / nz,
    n = nx * nz;
  const start = o.start ?? 800,
    end = o.end ?? 5000,
    lift = o.lift ?? 40,
    depth = o.depth ?? 130,
    keep = o.keep || [];
  const gAt = (x, z) => {
    const fi = Math.min(nx - 1.001, Math.max(0, (x - x0) / cx - 0.5)),
      fj = Math.min(nz - 1.001, Math.max(0, (z - z0) / cz - 0.5)),
      i = fi | 0,
      j = fj | 0,
      a = fi - i,
      b = fj - j,
      k = j * nx + i;
    return (G[k] * (1 - a) + G[k + 1] * a) * (1 - b) + (G[k + nx] * (1 - a) + G[k + nx + 1] * a) * b;
  };
  const D = new Float32Array(n),
    T = new Float32Array(n),
    Wt = new Float32Array(n);
  const [ox, oy, oz] = cam.o,
    az0 = Math.atan2(cam.f[0], cam.f[2]);
  const NR = 900;
  for (let r = 0; r < NR; r++) {
    const a = az0 + (r / NR - 0.5) * 2.4,
      dx = Math.sin(a),
      dz = Math.cos(a);
    let best = -1e9,
      crestD = 0,
      last = 0;
    for (let d = 200; d < end; d += 12) {
      const x = ox + dx * d,
        z = oz + dz * d,
        g = gAt(x, z),
        s = (g - oy) / d;
      const i = Math.floor((x - x0) / cx),
        j = Math.floor((z - z0) / cz);
      if (i < 0 || j < 0 || i >= nx || j >= nz) break;
      const k = j * nx + i,
        fade = sm(start, start + 500, d) * (1 - sm(end - 1200, end, d));
      if (s > best) {
        //
        if (last > 0 && fade > 0) {
          const w = last * fade;
          D[k] = Math.max(D[k], w);
          T[k] += (g + lift * last) * w;
          Wt[k] += w;
        }
        last *= 0.9;
        best = s;
        crestD = d;
        continue;
      }
      const sight = oy + best * d,
        gap = sight - g,
        behind = d - crestD;
      if (gap < 20 || behind < 60) continue;
      const top = Math.min(sight + lift, g + depth * 1.5);
      last = Math.max(last, sm(20, 90, gap) * sm(60, 250, behind));
      const w = last * fade;
      if (w <= 0) continue;
      D[k] = Math.max(D[k], w);
      T[k] += top * w;
      Wt[k] += w;
    }
  }
  const Db = blur(D, nx, nz, 4, 3),
    Tb = blur(T, nx, nz, 8, 2),
    Wb = blur(Wt, nx, nz, 8, 2);
  const out = new Float32Array(n * 4),
    LY = layers(M, cam, o);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        x = x0 + (i + 0.5) * cx,
        z = z0 + (j + 0.5) * cz;
      const nzv = 0.6 * noise(x / 600 + 11, z / 420 + 5) + 0.4 * noise(x / 240, z / 190 + 3);
      const patch = sm(0.45, 0.65, nzv);
      const top = Wb[k] > 1e-3 ? Tb[k] / Wb[k] : G[k];
      let w = Math.min(1, Db[k] * 1.8) * ((o.floor ?? 0.0) + (1 - (o.floor ?? 0.0)) * patch);
      //
      const off = Math.abs(x - V.valleyX(z)) / V.valleyHalf(z);
      w *= mixc(o.centre ?? 0.3, 1, sm(0.2, 0.8, off));
      for (const q of keep) w *= sm(q[2] * 0.5, q[2], Math.hypot(x - q[0], z - q[1]));
      out[k * 4] = w;
      out[k * 4 + 1] = top + (nzv - 0.5) * 50;
      out[k * 4 + 2] = 0;
      out[k * 4 + 3] = LY[k];
    }
  return out;
}
