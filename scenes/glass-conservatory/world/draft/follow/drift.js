import * as field from '../field.js';
import * as table from '../wgsl.js';
import { toHalf } from '../../../engine/half.js';

const { DRAFT, FAM, RG, NODES } = field;

export const canShape = () => !!(RG?.n && NODES && table.BASE != null && DRAFT.data);

export function follow(src, n, dt, rise = 0.7, fall = 2.6) {
  const out = new Float32Array(n * 2);
  let x = 0,
    z = 0,
    a = 0,
    b = 0;
  const kr = 1 - Math.exp(-dt / rise),
    kf = 1 - Math.exp(-dt / fall),
    ks = 1 - Math.exp(-dt / 0.35);
  for (let i = 0; i < n; i++) {
    const tx = src[i * 2],
      tz = src[i * 2 + 1];
    const ex = tx - x,
      ez = tz - z,
      l = Math.hypot(x, z);
    const out_ = l > 1e-4 ? (ex * x + ez * z) / l : 1;
    const k = out_ > 0 ? kr : kf;
    x += ex * k;
    z += ez * k;
    a += (x - a) * ks;
    b += (z - b) * ks;
    out[i * 2] = a;
    out[i * 2 + 1] = b;
  }
  return out;
}

export function shapePads(device, r, box, spans) {
  if (!canShape()) return false;
  const buf = r.ext?.find((e) => e.binding === 38)?.resource?.buffer;
  if (!buf) return false;
  const [nx, ny, nz] = RG.n,
    NF = RG.frames,
    dt = 1 / RG.fps,
    A = DRAFT.data,
    base = FAM.pad * NODES * NF * 4;
  const nodes = [];
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = RG.o[0] + i * RG.d[0],
        z = RG.o[2] + k * RG.d[2];
      if (x < box[0] - RG.d[0] || x > box[2] + RG.d[0] || z < box[1] - RG.d[2] || z > box[3] + RG.d[2]) continue;
      const o = base + (i + nx * ny * k) * NF * 4,
        src = new Float32Array(NF * 2),
        act = new Float32Array(NF);
      let s = 0;
      for (let f = 0; f < NF; f++) {
        src[f * 2] = A[o + f * 4];
        src[f * 2 + 1] = A[o + f * 4 + 2];
        const e = A[o + f * 4 + 3];
        s += (e - s) * (1 - Math.exp(-dt / (e > s ? 0.5 : 1.8)));
        act[f] = s;
      }
      nodes.push({
        i,
        k,
        D: follow(src, NF, dt),
        act,
        m: 0,
        ma: 0,
        G: new Float32Array(NF),
        GA: new Float32Array(NF),
        Y: new Float32Array(NF),
      });
    }
  if (!nodes.length) return false;
  const mean = new Float32Array(NF * 2),
    meanA = new Float32Array(NF),
    lag = Math.round(0.5 / dt);
  for (const q of nodes)
    for (let f = 0; f < NF; f++) {
      mean[f * 2] += q.D[f * 2] / nodes.length;
      mean[f * 2 + 1] += q.D[f * 2 + 1] / nodes.length;
      meanA[f] += q.act[f] / nodes.length;
    }
  for (const q of nodes)
    for (let f = 0; f < NF; f++) {
      const g = Math.max(0, f - lag);
      q.D[f * 2] += 0.6 * mean[g * 2];
      q.D[f * 2 + 1] += 0.6 * mean[g * 2 + 1];
      q.act[f] += 0.6 * meanA[g];
      q.m = Math.max(q.m, Math.hypot(q.D[f * 2], q.D[f * 2 + 1]));
      q.ma = Math.max(q.ma, q.act[f]);
    }
  const pct = (a) => a.sort((p, q) => p - q)[Math.floor(a.length * 0.85)] || 0;
  const all = pct(nodes.map((q) => q.m)) || 1,
    aall = pct(nodes.map((q) => q.ma)) || 1;
  const fr = (t) => Math.min(NF, Math.max(0, Math.round((t - RG.t0) * RG.fps)));
  const S = spans?.length ? spans : [[RG.t0, RG.t0 + NF * dt]];
  S.forEach(([t0, t1], n) => {
    const f0 = fr(t0),
      f1 = fr(t1),
      w0 = n ? f0 : 0,
      w1 = n < S.length - 1 ? f1 : NF;
    const pk = nodes.map((q) => {
      let m = 0,
        a = 0;
      for (let f = f0; f < f1; f++) {
        m = Math.max(m, Math.hypot(q.D[f * 2], q.D[f * 2 + 1]));
        a = Math.max(a, q.act[f]);
      }
      return [m, a];
    });
    const ref = Math.max(pct(pk.map((p) => p[0])), all * 0.4),
      aref = Math.max(pct(pk.map((p) => p[1])), aall * 0.4);
    const axis = (xx, zz, xz) => {
      const a = 0.5 * Math.atan2(2 * xz, xx - zz);
      return [Math.cos(a), Math.sin(a)];
    };
    let sx = 0,
      sz = 0,
      sxz = 0;
    const ax = nodes.map((q) => {
      let xx = 0,
        zz = 0,
        xz = 0;
      for (let f = f0; f < f1; f++) {
        const x = q.D[f * 2],
          z = q.D[f * 2 + 1];
        xx += x * x;
        zz += z * z;
        xz += x * z;
      }
      sx += xx;
      sz += zz;
      sxz += xz;
      return axis(xx, zz, xz);
    });
    const [mx, mz] = axis(sx, sz, sxz);
    nodes.forEach((q, j) => {
      const g = 1 / Math.max(pk[j][0], ref * 0.35);
      q.G.fill(g, w0, w1);
      q.GA.fill(1 / Math.max(pk[j][1], aref * 0.35), w0, w1);
      let [ux, uz] = ax[j];
      const c = ux * mx + uz * mz;
      if (Math.abs(c) < 0.5 ? ux * -mz + uz * mx < 0 : c < 0) {
        ux = -ux;
        uz = -uz;
      }
      for (let f = w0; f < w1; f++) q.Y[f] = (q.D[f * 2] * ux + q.D[f * 2 + 1] * uz) * g;
    });
  });
  const H = new Uint16Array(NF * 4);
  for (const q of nodes) {
    for (let f = 0; f < NF; f++) {
      const a = Math.min(1.3, q.act[f] * q.GA[f]);
      H[f * 4] = toHalf(q.D[f * 2] * q.G[f]);
      H[f * 4 + 1] = toHalf(q.Y[f]);
      H[f * 4 + 2] = toHalf(q.D[f * 2 + 1] * q.G[f]);
      H[f * 4 + 3] = toHalf(a);
    }
    for (let j = 0; j < ny; j++)
      device.queue.writeBuffer(buf, (table.BASE + (FAM.pad * NODES + q.i + nx * (j + ny * q.k)) * NF) * 8, H);
  }
  return true;
}
