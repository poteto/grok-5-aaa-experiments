import { unpackAB } from '../engine/zstd.js';

import { CFG } from './cfg.js';
import { reshape } from './shape.js';
import { fill, FILL } from './fill.js';

const HEADS = {
  26: {
    at: 0.6,
    dir: 1,
    len: 0.8,
    drop: 0.18,
    step: 0.25,
    face: 0.1,
    fit: 0.6,
    cuts: [[-0.25, 0.13, 0.15]],
    lift: 0,
    tall: 0.25,
  },
  27: { at: -0.4, dir: -1, len: 0.9, drop: 0.22, step: 0.15, face: 0.15, fit: 0.6, cuts: [], lift: 0, tall: 0.25 },
  28: {
    at: 0.22,
    dir: 1,
    len: 0.85,
    drop: 0.16,
    step: 0.15,
    face: 0.12,
    fit: 0.8,
    cuts: [[-0.62, 0.1, 0.12]],
    lift: 0,
    tall: 0.25,
  },
  29: {
    at: 0.5,
    dir: 1,
    len: 1.0,
    drop: 0.2,
    step: 0.15,
    face: 0.15,
    fit: 0.6,
    cuts: [[-0.45, 0.12, 0.15]],
    lift: 0.06,
    tall: 0.25,
  },
  30: { at: 0.4, dir: 1, len: 0.9, drop: 0.2, step: 0.15, face: 0.15, cuts: [], lift: 0.05, tall: 0.3 },
  31: {
    at: -0.7,
    dir: -1,
    len: 1.0,
    drop: 0.2,
    step: 0.18,
    face: 0.1,
    fit: 0.6,
    cuts: [[0.32, 0.1, 0.15]],
    lift: 0.06,
    tall: 0.35,
  },
  32: {
    cam: 1,
    at: -0.25,
    dir: -1,
    len: 0.7,
    drop: 0.2,
    step: 0.15,
    face: 0.12,
    fit: 0.6,
    cuts: [[0.42, 0.12, 0.12]],
    lift: 0.05,
    tall: 0.25,
  },
  33: { cam: 1, at: 0.45, dir: 1, len: 0.9, drop: 0.2, step: 0.15, face: 0.15, cuts: [], lift: 0.08, tall: 0.4 },
  34: {
    cam: 1,
    at: 0.6,
    dir: 1,
    len: 1.1,
    drop: 0.1,
    step: 0,
    face: 0,
    fit: 0.5,
    cuts: [],
    lift: 0.06,
    tall: 0.45,
    keep: true,
  },
};

const CROWN = {
  34: {
    cam: 1,
    crown: true,
    at: 0.62,
    dir: 1,
    len: 1.1,
    drop: 0.08,
    step: 0,
    face: 0,
    fit: 0.4,
    cuts: [],
    lift: 0.06,
    tall: 0.4,
    keep: true,
  },
  32: {
    cam: 1,
    crown: true,
    at: -0.2,
    dir: -1,
    len: 0.5,
    drop: 0.15,
    step: 0.12,
    face: 0.12,
    fit: 0.5,
    cuts: [],
    lift: 0.04,
    tall: 0.25,
  },
  25: {
    crown: true,
    at: 0.3,
    dir: 1,
    len: 0.8,
    drop: 0.2,
    step: 0.08,
    face: 0.08,
    fit: 0.3,
    cuts: [],
    lift: 0,
    tall: 0.12,
    k: 0.6,
  },
};

const F_HOST = 21,
  F_OURS = 22,
  F_SKERRY = 23;

const LIVE = (globalThis.FAR = { stacks: 1, skerries: 1, strength: CFG.strength, wet: CFG.wet ?? 1 });
export const farWet = (engine) => (engine?.off?.has('fx-far-dry') ? 0 : LIVE.wet);

export function farSwitch(engine) {
  const off = engine?.off,
    has = (k) => !!off && off.has(k);
  if (has('fx-far') || has('fx-all')) return 0;
  return (
    (LIVE.stacks && !has('fx-nostacks') && !has('fx-nofar') ? 1 : 0) + (LIVE.skerries && !has('fx-noskerries') ? 2 : 0)
  );
}
export const FAR_CULL = `{ let fm = u32(cu.k.w + 0.5); let fs_ = (fm & 1u) != 0u; let fk_ = (fm & 2u) != 0u;
    if ((c.r.w == ${F_HOST}u && fs_) || (c.r.w == ${F_OURS}u && !fs_) || (c.r.w == ${F_SKERRY}u && !fk_)) { on = false; } }`;

async function load(name) {
  const url = new URL('../../assets/invert-far/' + name, import.meta.url);
  let b;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    b = await r.arrayBuffer();
  } catch (e) {
    return null;
  }
  const u = new Uint8Array(b);
  b = await unpackAB(u);
  return b;
}
function meshes(b) {
  const out = [];
  if (!b) return out;
  const dv = new DataView(b),
    n = dv.getInt32(0, true);
  let o = 4;
  for (let i = 0; i < n; i++) {
    const nv = dv.getInt32(o, true),
      ni = dv.getInt32(o + 4, true);
    o += 8;
    const vb = b.slice(o, o + nv * 24);
    o += nv * 24;
    const I = new Uint32Array(b.slice(o, o + ni * 4));
    o += ni * 4;
    const m = {
      u: new Uint8Array(vb),
      s: new Int8Array(vb),
      f: new Float32Array(vb),
      I,
      nv,
      nt: ni / 3,
      lo: [1e9, 1e9, 1e9],
      hi: [-1e9, -1e9, -1e9],
    };
    for (let v = 0; v < nv; v++)
      if (m.f[v * 6 + 1] > -0.5)
        for (let e = 0; e < 3; e++) {
          const x = m.f[v * 6 + e];
          if (x < m.lo[e]) m.lo[e] = x;
          if (x > m.hi[e]) m.hi[e] = x;
        }
    m.cx = (m.lo[0] + m.hi[0]) / 2;
    m.cz = (m.lo[2] + m.hi[2]) / 2;
    out.push(m);
  }
  return out;
}
function scale(m, kx, ky) {
  for (let v = 0; v < m.nv; v++) {
    const o = v * 6;
    m.f[o] = m.cx + (m.f[o] - m.cx) * kx;
    m.f[o + 2] = m.cz + (m.f[o + 2] - m.cz) * kx;
    if (m.f[o + 1] > 0) m.f[o + 1] *= ky;
  }
  m.hi[1] *= ky;
}

function move(m, dx, dz) {
  for (let v = 0; v < m.nv; v++) {
    m.f[v * 6] += dx;
    m.f[v * 6 + 2] += dz;
  }
  m.cx += dx;
  m.cz += dz;
  m.lo[0] += dx;
  m.hi[0] += dx;
  m.lo[2] += dz;
  m.hi[2] += dz;
}

const ALT = [[-130, 110, -12], [-205, -90, -113], null];
function turn(m, deg) {
  const a = (deg * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a),
    lo = [1e9, 1e9],
    hi = [-1e9, -1e9];
  for (let v = 0; v < m.nv; v++) {
    const o = v * 6,
      b = v * 24,
      x = m.f[o] - m.cx,
      z = m.f[o + 2] - m.cz;
    m.f[o] = m.cx + x * c - z * s;
    m.f[o + 2] = m.cz + x * s + z * c;
    const nx = m.s[b + 12],
      nz = m.s[b + 14];
    m.s[b + 12] = Math.round(nx * c - nz * s);
    m.s[b + 14] = Math.round(nx * s + nz * c);
    const bx = m.u[b + 19] - 127.5,
      bz = m.u[b + 22] - 127.5;
    m.u[b + 19] = Math.round(127.5 + bx * c - bz * s);
    m.u[b + 22] = Math.round(127.5 + bx * s + bz * c);
    if (m.f[o + 1] > -0.5) {
      lo[0] = Math.min(lo[0], m.f[o]);
      hi[0] = Math.max(hi[0], m.f[o]);
      lo[1] = Math.min(lo[1], m.f[o + 2]);
      hi[1] = Math.max(hi[1], m.f[o + 2]);
    }
  }
  m.lo[0] = lo[0];
  m.hi[0] = hi[0];
  m.lo[2] = lo[1];
  m.hi[2] = hi[1];
}

function tuck(m) {
  const N = 32,
    R = new Float32Array(N),
    sec = (x, z) => Math.min(N - 1, Math.floor((Math.atan2(z - m.cz, x - m.cx) / (2 * Math.PI) + 0.5) * N));
  for (let v = 0; v < m.nv; v++) {
    const x = m.f[v * 6],
      y = m.f[v * 6 + 1],
      z = m.f[v * 6 + 2];
    if (y > 0.5 && y < 3) {
      const k = sec(x, z);
      R[k] = Math.max(R[k], Math.hypot(x - m.cx, z - m.cz));
    }
  }
  for (let v = 0; v < m.nv; v++) {
    const o = v * 6,
      y = m.f[o + 1];
    if (y > 0.5) continue;
    const dx = m.f[o] - m.cx,
      dz = m.f[o + 2] - m.cz,
      r = Math.hypot(dx, dz) || 1,
      k = sec(m.f[o], m.f[o + 2]);
    const lim = Math.max(R[k], R[(k + 1) % N], R[(k + N - 1) % N]);
    if (!lim || r <= lim) continue;
    const r2 = lim + (r - lim) * 0.3;
    m.f[o] = m.cx + (dx / r) * r2;
    m.f[o + 2] = m.cz + (dz / r) * r2;
  }
}

function foreign(D, h) {
  const S = new Int8Array(D.vb.buffer, D.vb.byteOffset, D.vb.length);
  for (let i = 0; i < h.nv; i += Math.max(1, h.nv >> 4)) if (S[(h.v0 + i) * 24 + 15] < -32) return true;
  return D.CU[h.c0 * 12 + 11] !== 0;
}

const isCrown = (D, h) =>
  D.CU[h.c0 * 12 + 11] === 0 && new Int8Array(D.vb.buffer, D.vb.byteOffset, D.vb.length)[h.v0 * 24 + 15] < -64;

function place(sk, S) {
  const grow = S < 1 ? 0.5 + 0.5 * S : 1;
  return meshes(sk).map((m, i) => {
    if (FILL[i]) {
      fill(m, FILL[i]);
      m.far = true;
    }
    const alt = CFG.cut === 'alt' ? ALT[i] : null;
    if (alt) {
      if (alt[2]) turn(m, alt[2]);
      move(m, alt[0] - m.cx, alt[1] - m.cz);
    }
    tuck(m);
    if (grow !== 1) scale(m, Math.min(1 + (grow - 1) * 0.6, 1.12), grow);
    m.flag = F_SKERRY;
    return m;
  });
}

export async function farLoad(D) {
  try {
    const S = CFG.strength;
    if (!(S > 0)) return D;
    const sk = CFG.skerries ? await load('skerries.bin') : null;
    if (CFG.skerries && !sk && typeof WorkerGlobalScope !== 'undefined') throw new Error('no skerries');
    const add = [];
    if (CFG.stacks)
      for (const k of new Set([...Object.keys(HEADS), ...Object.keys(CROWN)])) {
        const h = D.heads[+k];
        if (!h || h.kind === 0) continue;
        const other = foreign(D, h),
          cfg = other ? (CFG.crown !== false && isCrown(D, h) ? CROWN[k] : null) : HEADS[k];
        if (!cfg) continue;
        const m = reshape(D, h, +k, cfg, S);
        m.flag = F_OURS;
        add.push(m);
        for (let c = 0; c < h.nc; c++) D.CU[(h.c0 + c) * 12 + 11] = F_HOST;
      }
    for (const m of place(sk, S)) add.push(m);
    let NV = D.NV,
      NT = D.NT,
      NC = D.NC;
    for (const m of add) {
      m.v0 = NV;
      m.t0 = NT;
      m.c0 = NC;
      m.nc = Math.ceil(m.nt / 128);
      NV += m.nv;
      NT += m.nt;
      NC += m.nc;
    }
    const vb = new ArrayBuffer(NV * 24),
      B = new Uint8Array(vb),
      F = new Float32Array(vb),
      I = new Uint32Array(NT * 3),
      CL = new Float32Array(NC * 12),
      CU = new Uint32Array(CL.buffer);
    B.set(D.vb);
    I.set(D.I);
    CU.set(D.CU);
    const at = (x, z) => {
      const i = Math.floor((x + 1536) / 6),
        j = Math.floor((z + 1536) / 6);
      return i >= 0 && j >= 0 && i < 512 && j < 512 ? j * 512 + i : -1;
    };
    for (const m of add) {
      const top = Math.max(m.hi[1], 2),
        sk_ = m.flag === F_SKERRY;
      if (!m.crown)
        for (let v = 0; v < m.nv; v++) {
          const b = v * 24,
            y = m.f[v * 6 + 1];
          if (m.s[b + 15] < 0) m.s[b + 15] = 0;
          m.u[b + 21] = sk_ ? (m.far ? 160 : 128) : 255;
          if (!sk_) m.u[b + 22] = Math.round(255 * Math.min(1, Math.max(0, y / top)));
          m.u[b + 23] = Math.round(Math.min(255, top * 2));
        }
      B.set(m.u, m.v0 * 24);
      for (let i = 0; i < m.I.length; i++) I[m.t0 * 3 + i] = m.I[i] + m.v0;
      for (let c = 0; c < m.nc; c++) {
        const lo = [1e9, 1e9, 1e9],
          hi = [-1e9, -1e9, -1e9],
          n = Math.min(128, m.nt - c * 128) * 3;
        for (let i = 0; i < n; i++) {
          const v = m.I[c * 384 + i] * 6;
          for (let e = 0; e < 3; e++) {
            const x = m.f[v + e];
            if (x < lo[e]) lo[e] = x;
            if (x > hi[e]) hi[e] = x;
          }
        }
        const d = (m.c0 + c) * 12;
        CL.set(
          [
            (lo[0] + hi[0]) / 2,
            (lo[1] + hi[1]) / 2,
            (lo[2] + hi[2]) / 2,
            Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.5,
            0,
            1,
            0,
            2,
          ],
          d,
        );
        CU[d + 8] = (m.t0 + c * 128) * 3;
        CU[d + 9] = n;
        CU[d + 10] = 1;
        CU[d + 11] = m.flag;
      }
      D.heads.push({ kind: 1, nv: m.nv, nt: m.nt, nc: m.nc, v0: m.v0, t0: m.t0, c0: m.c0 });
      if (!sk_) {
        for (let z = m.lo[2]; z <= m.hi[2]; z += 6)
          for (let x = m.lo[0]; x <= m.hi[0]; x += 6) {
            const q = at(x, z);
            if (q >= 0 && D.top[q] > 0) D.top[q] = m.mapY(x, D.top[q], z);
          }
        const A = D.coastInst;
        for (let i = 0; i < A.length; i += 12)
          if (A[i] > m.lo[0] && A[i] < m.hi[0] && A[i + 2] > m.lo[2] && A[i + 2] < m.hi[2] && A[i + 1] > 0)
            A[i + 1] = m.mapY(A[i], A[i + 1], A[i + 2]);
      }
    }
    Object.assign(D, { vb: B, F, I, CL, CU, NC, NV, NT });
    LIVE.count = add.length;
  } catch (e) {
    console.error('invert-far: ' + e);
  }
  return D;
}
