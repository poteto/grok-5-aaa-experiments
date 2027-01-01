import { loadTrack } from './wing-track.js';
import { BONES, BI } from './rig.js';
import { loadAsset } from '../engine/util.js';

const NB = BONES.length;

const SHARE = [0, 0.15, 0.45, 1];

const rot = (qx, qy, qz, qw, x, y, z, o) => {
  const tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  o[0] = x + qw * tx + (qy * tz - qz * ty);
  o[1] = y + qw * ty + (qz * tx - qx * tz);
  o[2] = z + qw * tz + (qx * ty - qy * tx);
  return o;
};
const FING = ['L', 'R'].map((s) => [1, 2, 3, 4].map((f) => ['a', 'b', 'c'].map((c) => BI[`f${f}${c}${s}`])));

function swing(X, si, rx, ry, rz) {
  const ang = Math.hypot(rx, ry, rz);
  if (ang < 1e-6) return;
  const ax = rot(X[0], X[1], X[2], X[3], rx / ang, ry / ang, rz / ang, [0, 0, 0]);
  const b0 = FING[si][3][0],
    h = BONES[b0].head,
    s = NB * 8 + b0 * 12,
    j0 = b0 * 8;
  const piv = rot(
    X[j0],
    X[j0 + 1],
    X[j0 + 2],
    X[j0 + 3],
    X[s] * h[0] + X[s + 1] * h[1] + X[s + 2] * h[2] + X[s + 3],
    X[s + 4] * h[0] + X[s + 5] * h[1] + X[s + 6] * h[2] + X[s + 7],
    X[s + 8] * h[0] + X[s + 9] * h[1] + X[s + 10] * h[2] + X[s + 11],
    [0, 0, 0],
  );
  piv[0] += X[j0 + 4];
  piv[1] += X[j0 + 5];
  piv[2] += X[j0 + 6];
  const o = [0, 0, 0];
  for (let f = 0; f < 4; f++) {
    if (!SHARE[f]) continue;
    const a = 0.5 * ang * SHARE[f],
      sn = Math.sin(a),
      qx = ax[0] * sn,
      qy = ax[1] * sn,
      qz = ax[2] * sn,
      qw = Math.cos(a);
    for (const b of FING[si][f]) {
      const j = b * 8,
        x = X[j],
        y = X[j + 1],
        z = X[j + 2],
        w = X[j + 3];
      X[j] = qw * x + qx * w + qy * z - qz * y;
      X[j + 1] = qw * y - qx * z + qy * w + qz * x;
      X[j + 2] = qw * z + qx * y - qy * x + qz * w;
      X[j + 3] = qw * w - qx * x - qy * y - qz * z;
      rot(qx, qy, qz, qw, X[j + 4] - piv[0], X[j + 5] - piv[1], X[j + 6] - piv[2], o);
      X[j + 4] = piv[0] + o[0];
      X[j + 5] = piv[1] + o[1];
      X[j + 6] = piv[2] + o[2];
    }
  }
}

function gridN(out, p, i, j, o) {
  const W1 = p.nu + 1,
    jj = p.kind === 1 ? j : Math.max(j, 1),
    r0 = (p.base + jj * W1) * 8;
  const a = r0 + Math.max(0, i - 1) * 8,
    b = r0 + Math.min(p.nu, i + 1) * 8,
    c = (p.base + Math.max(0, jj - 1) * W1 + i) * 8,
    d = (p.base + Math.min(p.nv, jj + 1) * W1 + i) * 8;
  const ux = out[b] - out[a],
    uy = out[b + 1] - out[a + 1],
    uz = out[b + 2] - out[a + 2],
    vx = out[d] - out[c],
    vy = out[d + 1] - out[c + 1],
    vz = out[d + 2] - out[c + 2];
  const nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx,
    l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  o[0] = nx / l;
  o[1] = ny / l;
  o[2] = nz / l;
}

function shiftPanel(out, p, X, off, tmp) {
  const W1 = p.nu + 1,
    n = p.n,
    qx = X[0],
    qy = X[1],
    qz = X[2],
    qw = X[3];
  let any = false;
  for (let q = 0; q < n; q++) {
    const on = off[q * 3] !== 0 || off[q * 3 + 1] !== 0 || off[q * 3 + 2] !== 0;
    tmp.mark[q] = on ? 1 : 0;
    if (on) any = true;
  }
  if (!any) return;
  const N0 = tmp.n0,
    v = tmp.v;
  for (let j = 0; j <= p.nv; j++)
    for (let i = 0; i <= p.nu; i++) {
      const q = j * W1 + i,
        m = tmp.mark;
      const t =
        m[q] || (i > 0 && m[q - 1]) || (i < p.nu && m[q + 1]) || (j > 0 && m[q - W1]) || (j < p.nv && m[q + W1]);
      tmp.touch[q] = t ? 1 : 0;
      if (t) {
        gridN(out, p, i, j, v);
        N0[q * 3] = v[0];
        N0[q * 3 + 1] = v[1];
        N0[q * 3 + 2] = v[2];
      }
    }
  for (let q = 0; q < n; q++) {
    if (!tmp.mark[q]) continue;
    rot(qx, qy, qz, qw, off[q * 3], off[q * 3 + 1], off[q * 3 + 2], v);
    const o = (p.base + q) * 8;
    out[o] += v[0];
    out[o + 1] += v[1];
    out[o + 2] += v[2];
    if (p.hem >= 0 && q >= p.nv * W1)
      for (let e = 0; e < 3; e++) {
        const h = (p.hem + (q - p.nv * W1) * 3 + e) * 8;
        out[h] += v[0];
        out[h + 1] += v[1];
        out[h + 2] += v[2];
      }
  }
  for (let j = 0; j <= p.nv; j++)
    for (let i = 0; i <= p.nu; i++) {
      const q = j * W1 + i;
      if (!tmp.touch[q]) continue;
      gridN(out, p, i, j, v);
      const o = (p.base + q) * 8,
        sg = N0[q * 3] * out[o + 4] + N0[q * 3 + 1] * out[o + 5] + N0[q * 3 + 2] * out[o + 6] < 0 ? -1 : 1;
      const x = out[o + 4] + sg * (v[0] - N0[q * 3]),
        y = out[o + 5] + sg * (v[1] - N0[q * 3 + 1]),
        z = out[o + 6] + sg * (v[2] - N0[q * 3 + 2]),
        l = Math.sqrt(x * x + y * y + z * z) || 1;
      out[o + 4] = x / l;
      out[o + 5] = y / l;
      out[o + 6] = z / l;
    }
}
const scratchFor = (n) => ({
  mark: new Uint8Array(n),
  touch: new Uint8Array(n),
  n0: new Float32Array(n * 3),
  v: [0, 0, 0],
});

function createWingClear(bytes, mem) {
  const track = loadTrack(bytes);
  const take = (id, n) => {
    if (track.length(id) !== n) throw new Error('wing track does not fit');
    return { id, v: new Float32Array(n) };
  };
  const sw = [0, 1].map((si) => ({ si, ...take('swing' + si, 3) }));
  const panels = [3, 8].map((k) => {
    const p = mem.panels[k];
    return { p, ...take('panel' + k, p.n * 3) };
  });
  const tmp = scratchFor(Math.max(...panels.map((s) => s.p.n)));
  const api = {
    on: true,
    pose(t, X) {
      if (!api.on) return;
      for (const s of sw) {
        track.sample(t, s.id, s.v);
        swing(X, s.si, s.v[0], s.v[1], s.v[2]);
      }
    },
    sheet(t, X, out) {
      if (!api.on) return;
      for (const s of panels) {
        track.sample(t, s.id, s.v);
        shiftPanel(out, s.p, X, s.v, tmp);
      }
    },
  };
  return api;
}

export const fetchWingClear = () => loadAsset(new URL('./assets/wing-clear.bin', import.meta.url)).catch(() => null);

export function wingClear(bytes, mem) {
  try {
    return bytes ? createWingClear(bytes, mem) : null;
  } catch {
    return null;
  }
}
