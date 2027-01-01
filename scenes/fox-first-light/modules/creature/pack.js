import { rootShare } from './fix/tailroot.js';
import { groomLocks, groomPack } from '../forge/groomk/hook.js';
import { followField, snowField, buildProxy, buildTufts } from './prep.js';
const F = new Float32Array(1),
  U = new Uint32Array(F.buffer);
function h16(v) {
  F[0] = v;
  const x = U[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | ((e << 10) + (((x & 0x7fffff) + 0x1000) >> 13));
}
const p2 = (a, b) => (h16(a) | (h16(b) << 16)) >>> 0;
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const c4 = (r, g, b, a) =>
  (q8(Math.sqrt(Math.max(r, 0))) |
    (q8(Math.sqrt(Math.max(g, 0))) << 8) |
    (q8(Math.sqrt(Math.max(b, 0))) << 16) |
    (q8(a) << 24)) >>>
  0;
function hash(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

export const MESH_V4 = 6;

function volume(lo, hi, cell, maxCells) {
  const ext = hi.map((h, i) => Math.max(h - lo[i], 0.02));
  while (ext.reduce((a, e) => (a * e) / cell, 1) > maxCells) cell *= 1.05;
  const dim = ext.map((e) => Math.max(4, Math.ceil(e / cell)));
  return { lo, hi: lo.map((l, i) => l + dim[i] * cell), cell, dim, d: new Float32Array(dim[0] * dim[1] * dim[2]) };
}
function splat(V, x, y, z, w) {
  const fx = (x - V.lo[0]) / V.cell - 0.5,
    fy = (y - V.lo[1]) / V.cell - 0.5,
    fz = (z - V.lo[2]) / V.cell - 0.5;
  const [nx, ny, nz] = V.dim;
  const ix = Math.floor(fx),
    iy = Math.floor(fy),
    iz = Math.floor(fz);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= nx - 1 || iy >= ny - 1 || iz >= nz - 1) return;
  const a = fx - ix,
    b = fy - iy,
    c = fz - iz,
    o = ix + nx * (iy + ny * iz),
    d = V.d,
    s = nx * ny;
  const c0 = (w * (1 - c)) / V.cell ** 3,
    c1 = (w * c) / V.cell ** 3;
  d[o] += c0 * (1 - a) * (1 - b);
  d[o + 1] += c0 * a * (1 - b);
  d[o + nx] += c0 * (1 - a) * b;
  d[o + nx + 1] += c0 * a * b;
  d[o + s] += c1 * (1 - a) * (1 - b);
  d[o + s + 1] += c1 * a * (1 - b);
  d[o + s + nx] += c1 * (1 - a) * b;
  d[o + s + nx + 1] += c1 * a * b;
}
function blur(V, k) {
  k = Math.min(0.3, k);
  const [nx, ny, nz] = V.dim,
    d = V.d,
    tmp = new Float32Array(d.length),
    st = [1, nx, nx * ny];
  for (let ax = 0; ax < 3; ax++) {
    const s = st[ax],
      n = V.dim[ax];
    for (let i = 0, z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++, i++) {
          const c = ax === 0 ? x : ax === 1 ? y : z,
            v = d[i];
          tmp[i] = v * (1 - 2 * k) + k * ((c > 0 ? d[i - s] : 0) + (c < n - 1 ? d[i + s] : 0));
        }
    d.set(tmp);
  }
}
function march(V, x, y, z, dx, dy, dz, steps, len) {
  const [nx, ny, nz] = V.dim,
    d = V.d;
  let t = 0,
    s = len / steps,
    px = (x - V.lo[0]) / V.cell,
    py = (y - V.lo[1]) / V.cell,
    pz = (z - V.lo[2]) / V.cell;
  const k = s / V.cell;
  for (let i = 0; i < steps; i++) {
    const o = i + 0.75,
      ix = Math.floor(px + dx * k * o),
      iy = Math.floor(py + dy * k * o),
      iz = Math.floor(pz + dz * k * o);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) break;
    t += d[ix + nx * (iy + ny * iz)];
  }
  return t * s;
}

export function packSpecimen(spec, opts = {}) {
  const m = spec.mesh,
    n = m.count || m.pos.length / 3,
    idx = m.index,
    nt = idx.length / 3,
    B = spec.bones,
    nb = B.length;
  const bones = {};
  B.forEach((b, i) => (bones[b.name] = i));
  const isHead = B.map((b) => /^(head|jaw|eye|ear)/.test(b.name));
  const dom = new Uint8Array(n);
  const mb = new ArrayBuffer(n * MESH_V4 * 16),
    mf = new Float32Array(mb),
    mu = new Uint32Array(mb);
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  const coatH = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    let best = 0,
      bw = -1,
      ws = 0;
    for (let j = 0; j < 4; j++) {
      const w = m.boneW[4 * v + j];
      ws += w;
      if (w > bw) {
        bw = w;
        best = m.boneIdx[4 * v + j];
      }
    }
    dom[v] = best;
    const o = v * MESH_V4 * 4,
      id = Math.round(m.mat[4 * v]);
    for (let k = 0; k < 3; k++) {
      const p = m.pos[3 * v + k];
      mf[o + k] = p;
      mf[o + 4 + k] = m.nrm[3 * v + k];
      mf[o + 8 + k] = m.blink ? m.blink[3 * v + k] : 0;
      lo[k] = Math.min(lo[k], p);
      hi[k] = Math.max(hi[k], p);
    }
    let side = m.pos[3 * v + 2] >= 0 ? 0 : 1;
    if (id === 3 && spec.eyes?.length > 1) {
      const e = spec.eyes.map((e) =>
        e.bone === best
          ? -1
          : Math.hypot(e.center[0] - m.pos[3 * v], e.center[1] - m.pos[3 * v + 1], e.center[2] - m.pos[3 * v + 2]),
      );
      side = e[0] <= e[1] ? 0 : 1;
    }
    mf[o + 3] = id + 16 * side;
    mf[o + 7] = m.breathe ? m.breathe[v] : 0;
    mf[o + 11] = m.mat[4 * v + 2];
    mu[o + 12] =
      (m.boneIdx[4 * v] | (m.boneIdx[4 * v + 1] << 8) | (m.boneIdx[4 * v + 2] << 16) | (m.boneIdx[4 * v + 3] << 24)) >>>
      0;
    mu[o + 13] = c4(m.color[3 * v], m.color[3 * v + 1], m.color[3 * v + 2], m.mat[4 * v + 1]);
    const cb = m.comb || m.nrm;
    mu[o + 14] =
      (q8(cb[3 * v] * 0.5 + 0.5) |
        (q8(cb[3 * v + 1] * 0.5 + 0.5) << 8) |
        (q8(cb[3 * v + 2] * 0.5 + 0.5) << 16) |
        (q8(m.mat[4 * v + 3]) << 24)) >>>
      0;
    mu[o + 15] = 0;
    ws = ws || 1;
    for (let j = 0; j < 4; j++) mf[o + 16 + j] = m.boneW[4 * v + j] / ws;
    coatH[v] = id === 0 ? m.mat[4 * v + 2] : 0;
  }
  const C = spec.coat,
    nc = C?.count || 0,
    K = C?.k || 5;
  const W = spec.whiskers,
    nw = W?.count || 0,
    KW = W?.k || 8;
  let clo = lo.slice(),
    chi = hi.slice();
  for (let i = 0; i < nc * K * 3; i += 3)
    for (let k = 0; k < 3; k++) {
      const p = C.pos[i + k];
      if (p < clo[k]) clo[k] = p;
      if (p > chi[k]) chi[k] = p;
    }
  const pad = 0.015;
  const vol = volume(
    clo.map((x) => x - pad),
    chi.map((x) => x + pad),
    0.0036,
    5e6,
  );
  const hc = spec.marks.head,
    hr = (spec.marks.headRadius || 0.11) * 1.25;
  const hvol = volume(
    hc.map((x) => x - hr),
    hc.map((x) => x + hr),
    0.0018,
    3e6,
  );
  const accH = new Float32Array(n),
    accN = new Float32Array(n),
    accA = new Float32Array(n),
    accO = new Float32Array(n),
    accL = new Float32Array(n);
  let area = 0,
    skinArea = 0;
  const triArea = new Float32Array(nt),
    triHas = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = 3 * idx[3 * t],
      b = 3 * idx[3 * t + 1],
      c = 3 * idx[3 * t + 2],
      P = m.pos;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    triArea[t] = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  const slen = new Float32Array(nc),
    sclu = new Uint16Array(nc);
  const taper = C?.taper ?? 0.3;
  const sector = (x, y, z) => {
    const ax = Math.abs(x),
      ay = Math.abs(y),
      az = Math.abs(z);
    return ax >= ay && ax >= az ? (x > 0 ? 0 : 1) : ay >= az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5;
  };
  const ccount = new Uint32Array(nb * 6),
    bcount = new Uint32Array(nb);
  for (let s = 0; s < nc; s++) {
    const t = C.tri[s],
      b = dom[idx[3 * t]];
    triHas[t] = 1;
    const key = b * 6 + sector(C.nrm[3 * s], C.nrm[3 * s + 1], C.nrm[3 * s + 2]);
    sclu[s] = key;
    ccount[key]++;
    bcount[b]++;
    let L = 0,
      r0 = 3 * K * s;
    const w = C.width[s] * (C.opacity ? C.opacity[s] : 1);
    const inHead =
      Math.max(Math.abs(C.pos[r0] - hc[0]), Math.abs(C.pos[r0 + 1] - hc[1]), Math.abs(C.pos[r0 + 2] - hc[2])) <
      hr + 0.03;
    for (let i = 1; i < K; i++) {
      const o = r0 + 3 * i,
        dx = C.pos[o] - C.pos[o - 3],
        dy = C.pos[o + 1] - C.pos[o - 2],
        dz = C.pos[o + 2] - C.pos[o - 1],
        l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const wf = w * (1 + ((taper - 1) * (i - 0.5)) / (K - 1));
      L += l;
      area += l * wf;
      const sub = Math.min(8, Math.max(1, Math.ceil(l / (inHead ? hvol.cell : vol.cell))));
      for (let q = 0; q < sub; q++) {
        const f = (q + 0.5) / sub,
          x = C.pos[o - 3] + dx * f,
          y = C.pos[o - 2] + dy * f,
          z = C.pos[o - 1] + dz * f,
          e = (l * wf) / sub;
        splat(vol, x, y, z, e);
        if (inHead) splat(hvol, x, y, z, e);
      }
    }
    slen[s] = L;
    const e = r0 + 3 * (K - 1),
      nx = C.nrm[3 * s],
      ny = C.nrm[3 * s + 1],
      nz = C.nrm[3 * s + 2];
    const hgt = Math.max(
      0,
      (C.pos[e] - C.pos[r0]) * nx + (C.pos[e + 1] - C.pos[r0 + 1]) * ny + (C.pos[e + 2] - C.pos[r0 + 2]) * nz,
    );
    for (let j = 0; j < 3; j++) {
      const v = idx[3 * t + j],
        bw = j === 0 ? 1 - C.bary[2 * s] - C.bary[2 * s + 1] : C.bary[2 * s + j - 1];
      accN[v] += bw;
      accL[v] += bw * L;
      accH[v] += bw * hgt;
      accA[v] += (bw * L * w * (1 + taper)) / 2;
      accO[v] += bw * C.ao[K * s];
    }
  }
  const vArea = new Float32Array(n);
  for (let t = 0; t < nt; t++) {
    if (triHas[t]) skinArea += triArea[t];
    for (let j = 0; j < 3; j++) vArea[idx[3 * t + j]] += triArea[t] / 3;
  }
  const cover = skinArea > 0 ? area / skinArea : 1;
  const scale = 0.64;
  const enc = (V) => {
    const out = new Uint8Array(V.d.length);
    for (let i = 0; i < out.length; i++) {
      V.d[i] *= scale;
      out[i] = q8(Math.sqrt(V.d[i] / VMAX));
    }
    return out;
  };
  {
    const add = Math.max(0, 0.15 * ((0.0038 / hvol.cell) ** 2 - 1));
    for (let i = 0; i < 2; i++) blur(hvol, add / 2);
  }
  const volB = enc(vol),
    hvolB = enc(hvol);
  for (let v = 0; v < n; v++) {
    const o = v * MESH_V4 * 4,
      a = accN[v];
    const mh = a > 0.05 ? accH[v] / a : coatH[v] * 0.5;
    const depth = vArea[v] > 0 ? Math.min(12, (accA[v] / vArea[v]) * scale) : 0;
    mf[o + 20] = mh;
    mf[o + 21] = depth;
    mf[o + 22] = a > 0.05 ? accO[v] / a : m.mat[4 * v + 1] * 0.6;
    mf[o + 23] = coatH[v];
  }
  const remap = new Int32Array(nb * 6).fill(-1),
    clusters = [];
  for (let b = 0; b < nb; b++) {
    if (!bcount[b]) continue;
    let big = b * 6;
    for (let q = 1; q < 6; q++) if (ccount[b * 6 + q] > ccount[big]) big = b * 6 + q;
    const mk = () => {
      clusters.push({ bone: b, list: [] });
      return clusters.length - 1;
    };
    remap[big] = mk();
    for (let q = 0; q < 6; q++) {
      const k = b * 6 + q;
      if (k === big) continue;
      remap[k] = ccount[k] >= 600 && bcount[b] > 2500 ? mk() : remap[big];
    }
  }
  const fine = new Map();
  for (let s = 0; s < nc; s++) {
    const ci = remap[sclu[s]],
      b = clusters[ci].bone;
    if (isHead[b] && !/^ear/.test(B[b].name) && slen[s] < 0.008) {
      if (!fine.has(ci)) {
        fine.set(ci, clusters.length);
        clusters.push({ bone: b, list: [], face: true });
      }
      clusters[fine.get(ci)].list.push(s);
    } else clusters[ci].list.push(s);
  }
  const total = nc + nw;
  const hb = new ArrayBuffer(Math.max(1, total) * 48),
    hf = new Float32Array(hb),
    hu = new Uint32Array(hb);
  const pts = new Uint32Array(Math.max(1, nc * K + nw * KW) * 4);
  let si = 0,
    pi = 0,
    cl2 = 0.5;
  const cups = [0, 1].map((sd) => {
    let sx = 0,
      sy = 0,
      sz = 0,
      lo = 1e9,
      hi = -1e9,
      n5 = 0;
    const ax = [0, 0, 0];
    for (let v = 0; v < n; v++) {
      if (Math.round(m.mat[4 * v]) !== 5 || !/^ear/.test(B[dom[v]].name) || m.pos[3 * v + 2] < 0 !== !!sd) continue;
      const y = m.pos[3 * v + 1];
      sx += m.pos[3 * v];
      sy += y;
      sz += m.pos[3 * v + 2];
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      n5++;
      for (let k = 0; k < 3; k++) ax[k] += m.nrm[3 * v + k];
    }
    if (!n5) return null;
    const l = Math.hypot(...ax) || 1;
    const c = [sx / n5, sy / n5, sz / n5],
      d = ax.map((q) => q / l);
    let front = -1e9,
      back = 1e9,
      rad = 0;
    for (let v = 0; v < n; v++) {
      if (Math.round(m.mat[4 * v]) !== 5 || m.pos[3 * v + 2] < 0 !== !!sd) continue;
      const p = [0, 1, 2].map((k) => m.pos[3 * v + k] - c[k]),
        f = p[0] * d[0] + p[1] * d[1] + p[2] * d[2];
      front = Math.max(front, f);
      back = Math.min(back, f);
      rad = Math.max(rad, Math.hypot(...p));
    }
    return { c, d, lo, hi, front, back, rad };
  });
  function cupAt(x, y, z) {
    const q = cups[z < 0 ? 1 : 0];
    if (!q) return 0;
    const h = Math.min(1, Math.max(0, (y - q.lo) / Math.max(q.hi - q.lo, 1e-3)));
    const f = (x - q.c[0]) * q.d[0] + (y - q.c[1]) * q.d[1] + (z - q.c[2]) * q.d[2],
      dp = Math.min(1, Math.max(0, (q.front - f) / Math.max(q.front - q.back, 1e-3)));
    return Math.min(1, Math.max(0, (1 - h) ** 1.3 * 0.75 + dp * 0.55 * (1 - h * 0.6)));
  }
  const ear = B.map((b) => /^ear/.test(b.name));
  const snowAt = snowField(spec);
  const formW = B.map((b) =>
    /^tail|^ear|^eye/.test(b.name)
      ? 0
      : /_mc|_mt|_toe|_rad|_tib/.test(b.name)
        ? 0.3
        : isHead[bones[b.name]]
          ? 0.2
          : /neck/.test(b.name)
            ? 0.6
            : 1,
  );
  const tailW = rootShare(B, m, formW);
  const noseUp = spec.marks.headUp || [0, 1, 0];
  for (let v = 0; v < n; v++) {
    const b = dom[v],
      x = m.pos[3 * v],
      y = m.pos[3 * v + 1],
      z = m.pos[3 * v + 2];
    const sn =
      (isHead[b] || /neck3/.test(B[b].name)) && !ear[b]
        ? snowAt(x, y, z, m.nrm[3 * v] * noseUp[0] + m.nrm[3 * v + 1] * noseUp[1])
        : 0;
    mu[v * MESH_V4 * 4 + 15] =
      ((ear[b] ? q8(cupAt(x, y, z)) : 0) |
        (q8(formW[b]) << 8) |
        (q8(sn) << 16) |
        ((/^tail/.test(B[b].name) ? 1 : 0) << 24)) >>>
      0;
    if (!ear[b]) {
      const tw = tailW(v, b);
      mu[v * MESH_V4 * 4 + 15] = ((mu[v * MESH_V4 * 4 + 15] & 0xff00ff) | (q8(tw[0]) << 8) | (tw[1] << 24)) >>> 0;
    }
  }
  const inHeadVol = (x, y, z) => [x, y, z].every((p, i) => p > hvol.lo[i] + 0.02 && p < hvol.hi[i] - 0.02);
  function clumpId(x, y, z) {
    x += 777;
    y += 777;
    z += 777;
    const ix = Math.floor(x - 0.5),
      iy = Math.floor(y - 0.5),
      iz = Math.floor(z - 0.5);
    let best = 9,
      id = 0;
    for (let c = 0; c < 8; c++) {
      const cx = ix + (c & 1),
        cy = iy + ((c >> 1) & 1),
        cz = iz + (c >> 2),
        h = (cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791);
      const d =
        (cx + 0.2 + 0.6 * hash(h) - x) ** 2 +
        (cy + 0.2 + 0.6 * hash(h + 1) - y) ** 2 +
        (cz + 0.2 + 0.6 * hash(h + 2) - z) ** 2;
      if (d < best) {
        best = d;
        id = h;
      }
    }
    cl2 = hash(id + 5);
    return hash(id + 9);
  }
  const lock = new Float32Array(nc * 3),
    lockK = new Float32Array(nc).fill(0.5);
  {
    const gid = new Int32Array(nc).fill(-1),
      G = new Map(),
      sum = [],
      hg = new Float32Array(nc),
      gh = [],
      fine = new Int32Array(nc),
      around = new Map(),
      meanC = new Map();
    const cellOf = (o) =>
        ((C.pos[o] / 0.022 + 128) | 0) * 65536 +
        ((C.pos[o + 1] / 0.022 + 128) | 0) * 256 +
        ((C.pos[o + 2] / 0.022 + 128) | 0),
      longK = (l) => Math.min(1, Math.max(0, (l - 0.01) / 0.018));
    for (let s = 0; s < nc; s++) {
      const b = dom[idx[3 * C.tri[s]]],
        r0 = 3 * K * s;
      if (ear[b] || /^eye/.test(B[b].name) || slen[s] < 0.01 || K < 3) continue;
      const ti = slen[s] < 0.03 ? 0 : slen[s] < 0.055 ? 1 : 2,
        cs = [0.008, 0.012, 0.02][ti],
        m = r0 + 3 * (K >> 1);
      const x = C.pos[m] / (cs * 1.25) + 300 * (ti + 1),
        y = C.pos[m + 1] / cs + 500,
        z = C.pos[m + 2] / cs + 500;
      const ix = Math.floor(x - 0.5),
        iy = Math.floor(y - 0.5),
        iz = Math.floor(z - 0.5);
      let best = 9,
        id = 0;
      for (let c = 0; c < 8; c++) {
        const cx = ix + (c & 1),
          cy = iy + ((c >> 1) & 1),
          cz = iz + (c >> 2),
          h = Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791);
        const d =
          (cx + 0.1 + 0.8 * hash(h + 31) - x) ** 2 +
          (cy + 0.1 + 0.8 * hash(h + 32) - y) ** 2 +
          (cz + 0.1 + 0.8 * hash(h + 33) - z) ** 2;
        if (d < best) {
          best = d;
          id = h;
        }
      }
      let g = G.get(id);
      if (g == null) {
        g = sum.length;
        G.set(id, g);
        sum.push([0, 0, 0, 0, id, 0, 0, 0]);
        gh.push(0);
      }
      const e = r0 + 3 * (K - 1),
        q = sum[g];
      for (let k = 0; k < 3; k++) {
        q[k] += C.pos[e + k];
        q[5 + k] += C.pos[r0 + k];
      }
      q[3]++;
      gid[s] = g;
    }
    for (let s = 0; s < nc; s++) {
      if (gid[s] < 0) continue;
      const q = sum[gid[s]],
        r0 = 3 * K * s,
        e = r0 + 3 * (K - 1),
        L = slen[s],
        w = longK(L);
      const dot = (p, r) => p[0] * r[0] + p[1] * r[1] + p[2] * r[2],
        nrm = (p) => {
          const l = Math.hypot(...p) || 1;
          return p.map((v) => v / l);
        },
        off = (p, r, k = 1) => p.map((v, i) => v - k * r[i]);
      const n = [0, 1, 2].map((k) => C.nrm[3 * s + k]),
        u = nrm([0, 1, 2].map((k) => C.pos[e + k] - C.pos[r0 + k]));
      const side = nrm([u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]]);
      const gu = nrm([0, 1, 2].map((k) => q[k] - q[5 + k]));
      let v = [0, 1, 2].map((k) => q[k] / q[3] - C.pos[e + k]);
      v = off(v, gu, dot(v, gu));
      v = off(v, n, 0.7 * dot(v, n));
      const h1 = hash(q[4] + 41),
        h2 = hash(q[4] + 43),
        h3 = hash(q[4] + 47);
      const gather =
        (0.3 + 0.4 * h3) * w * (0.6 + 0.4 * hash(s + 71)) * Math.min(1, (0.3 * L) / (Math.hypot(...v) || 1));
      const sw = (h1 - 0.5) * 0.2,
        up = (h2 - 0.3) * 0.12,
        cut = -0.5 * (sw * sw + up * up);
      for (let k = 0; k < 3; k++) lock[3 * s + k] = v[k] * gather + (side[k] * sw + n[k] * up + u[k] * cut) * L * w;
      hg[s] =
        dot(
          n,
          [0, 1, 2].map((k) => C.pos[e + k] - C.pos[r0 + k]),
        ) +
        0.25 * L;
      gh[gid[s]] += hg[s];
      const cid = cellOf(r0);
      fine[s] = cid;
      let A = around.get(cid);
      if (!A) around.set(cid, (A = [0, 0]));
      A[0] += hg[s];
      A[1]++;
    }
    for (let s = 0; s < nc; s++) {
      if (gid[s] < 0) continue;
      const id = fine[s];
      let m = meanC.get(id);
      if (m == null) {
        let t = 0,
          c = 0;
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++)
            for (let d = -1; d <= 1; d++) {
              const A = around.get(id + a * 65536 + b * 256 + d);
              if (A) {
                t += A[0];
                c += A[1];
              }
            }
        m = t / c;
        meanC.set(id, m);
      }
      const rel = ((0.4 * gh[gid[s]]) / sum[gid[s]][3] + 0.6 * hg[s]) / Math.max(m, 1e-4) - 1;
      lockK[s] = 0.5 + 0.5 * Math.tanh(1.8 * rel) * longK(slen[s]);
    }
  }
  const FG = groomLocks(C, lock, lockK);
  function put(S, s, len, flag) {
    if (FG && !flag && FG.on[s]) len = FG.len[s];
    const k = S.k,
      t = S.tri[s],
      a = idx[3 * t],
      b = idx[3 * t + 1],
      c = idx[3 * t + 2],
      b1 = S.bary[2 * s],
      b2 = S.bary[2 * s + 1],
      b0 = 1 - b1 - b2;
    const o = si * 12,
      an = [0, 1, 2].map((j) => b0 * m.pos[3 * a + j] + b1 * m.pos[3 * b + j] + b2 * m.pos[3 * c + j]);
    hu[o] = a;
    hu[o + 1] = b;
    hu[o + 2] = c;
    hu[o + 3] = (Math.min(1, Math.max(0, b1)) * 65535) | 0 | (((Math.min(1, Math.max(0, b2)) * 65535) | 0) << 16);
    for (let j = 0; j < 3; j++) hf[o + 4 + j] = an[j];
    hu[o + 7] = pi;
    hf[o + 8] = S.width[s];
    hf[o + 9] = len;
    hu[o + 10] =
      (q8(S.nrm[3 * s] * 0.5 + 0.5) |
        (q8(S.nrm[3 * s + 1] * 0.5 + 0.5) << 8) |
        (q8(S.nrm[3 * s + 2] * 0.5 + 0.5) << 16) |
        (q8(S.opacity ? S.opacity[s] : 1) << 24)) >>>
      0;
    hu[o + 11] =
      (dom[a] | (flag << 8) | (q8((S.gloss ? S.gloss[s] : 1) / 4) << 16) | (q8(hash(s * 7 + flag)) << 24)) >>> 0;
    const r0 = 3 * k * s;
    const nx = S.nrm[3 * s],
      ny = S.nrm[3 * s + 1],
      nz = S.nrm[3 * s + 2];
    const isEar = !flag && ear[dom[a]],
      inner = isEar && Math.round(m.mat[4 * a]) === 5;
    if (isEar) hu[o + 11] = (hu[o + 11] | ((inner ? 4 : 2) << 8)) >>> 0;
    const e3 = r0 + 3 * (k - 1),
      cs = 2 ** Math.round(Math.log2(Math.max(len, 0.006) * 0.48));
    let cl = clumpId(S.pos[e3] / cs, S.pos[e3 + 1] / cs, S.pos[e3 + 2] / cs);
    const longK = Math.min(1, Math.max(0, (len - 0.01) / 0.02));
    cl = 0.5 + (cl - 0.5) * longK;
    cl2 = 0.5 + (cl2 - 0.5) * longK;
    if (FG && !flag && FG.on[s]) {
      const fk = 1 - FG.hc * FG.w[s];
      cl = 0.5 + (cl - 0.5) * fk;
      cl2 = 0.5 + (cl2 - 0.5) * fk;
    }
    const V = inHeadVol(an[0], an[1], an[2]) ? hvol : vol;
    for (let i = 0; i < k; i++) {
      const q = r0 + 3 * i,
        x = S.pos[q],
        y = S.pos[q + 1],
        z = S.pos[q + 2];
      if (!flag) {
        const bur = march(V, x, y, z, nx, ny, nz, 4, Math.max(4 * V.cell, Math.min(0.03, len * 0.6)));
        pts[4 * pi + 3] =
          (q8(Math.exp(-bur * 1.5 * longK)) |
            (q8(cl) << 8) |
            (q8(cl2) << 16) |
            (q8(isEar ? cupAt(x, y, z) : lockK[s]) << 24)) >>>
          0;
      } else pts[4 * pi + 3] = 255 | (128 << 8) | (128 << 16);
      pts[4 * pi] = p2(x - an[0], y - an[1]);
      pts[4 * pi + 1] = (h16(z - an[2]) | (!flag && i < 3 ? h16(lock[3 * s + i]) << 16 : 0)) >>> 0;
      pts[4 * pi + 2] = c4(S.color[q], S.color[q + 1], S.color[q + 2], S.ao ? S.ao[k * s + i] : 1);
      pi++;
    }
    si++;
  }
  const out = [],
    order = [];
  const DIRS = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++)
        if (x || y || z) {
          const l = Math.hypot(x, y, z);
          DIRS.push([x / l, y / l, z / l]);
        }
  for (const cl of clusters) {
    if (!cl.list.length) continue;
    const keyed = cl.list
      .map((s) => [
        -Math.log(1 - hash(s + 17) * 0.999999) / Math.sqrt(Math.max(FG && FG.on[s] ? FG.len[s] : slen[s], 0.002)),
        s,
      ])
      .sort((p, q) => p[0] - q[0])
      .map((p) => p[1]);
    const start = si,
      c0 = [0, 0, 0],
      nn = [0, 0, 0];
    let L = 0,
      A = 0,
      wsum = 0;
    for (const s of keyed) {
      put(C, s, slen[s], 0);
      order.push(s);
      const r = 3 * K * s;
      for (let j = 0; j < 3; j++) {
        c0[j] += C.pos[r + j];
        nn[j] += C.nrm[3 * s + j];
      }
      L += FG && FG.on[s] ? FG.len[s] : slen[s];
      wsum += FG && FG.on[s] ? FG.width[s] : C.width[s];
      A += (slen[s] * C.width[s] * (C.opacity ? C.opacity[s] : 1) * (1 + taper)) / 2;
    }
    const cn = keyed.length;
    c0.forEach((v, j) => (c0[j] = v / cn));
    let rad = 0;
    for (const s of keyed) {
      const r = 3 * K * s;
      rad = Math.max(rad, Math.hypot(C.pos[r] - c0[0], C.pos[r + 1] - c0[1], C.pos[r + 2] - c0[2]) + slen[s]);
    }
    const vis = DIRS.map((d) => {
      let acc = 0,
        cnt = 0;
      const stp = Math.max(1, (cn / 24) | 0);
      for (let i = 0; i < cn; i += stp) {
        const s = keyed[i],
          e = 3 * (K * s + K - 1),
          ndl = d[0] * C.nrm[3 * s] + d[1] * C.nrm[3 * s + 1] + d[2] * C.nrm[3 * s + 2];
        acc +=
          ndl < -0.45
            ? 0
            : Math.exp(-march(vol, C.pos[e], C.pos[e + 1], C.pos[e + 2], d[0], d[1], d[2], 8, 0.08)) *
              Math.min(1, (ndl + 0.45) / 0.3);
        cnt++;
      }
      return acc / cnt;
    });
    const cum = new Float32Array(33);
    let acc = 0,
      j = 0;
    for (let i = 0; i <= 32; i++) {
      const lim = Math.round((cn * i) / 32);
      for (; j < lim; j++) {
        const s = keyed[j];
        acc += (slen[s] * C.width[s] * (C.opacity ? C.opacity[s] : 1) * (1 + taper)) / 2;
      }
      cum[i] = A > 0 ? acc / A : i / 32;
    }
    out.push({
      bone: cl.bone,
      start,
      count: cn,
      c: c0,
      r: rad,
      len: L / cn,
      width: wsum / cn,
      area: A,
      vis,
      cum,
      head: isHead[cl.bone],
      ear: ear[cl.bone],
      face: !!cl.face,
    });
  }
  const wStart = si;
  const TF = K >= 5 && nc ? buildTufts(C, K, idx, dom, B, order) : { tufts: [], of: [] };
  for (let s = 0; s < TF.of.length; s++) {
    const q = 4 * K * s;
    pts[q + 13] = (pts[q + 13] | (h16(TF.of[s] & 1023) << 16)) >>> 0;
    pts[q + 17] = (pts[q + 17] | (h16(TF.of[s] >> 10) << 16)) >>> 0;
  }
  for (let s = 0; s < nw; s++) {
    let L = 0;
    for (let i = 1; i < KW; i++) {
      const o = 3 * (KW * s + i);
      L += Math.hypot(W.pos[o] - W.pos[o - 3], W.pos[o + 1] - W.pos[o - 2], W.pos[o + 2] - W.pos[o - 1]);
    }
    put(W, s, L, 1);
  }
  const rest = new Float32Array(n * 20);
  const regOf = B.map((b) =>
    /^ear/.test(b.name)
      ? 2
      : /^(head|jaw)/.test(b.name)
        ? 1
        : /^eye/.test(b.name)
          ? 8
          : /^tail/.test(b.name)
            ? 4
            : /^[FH]/.test(b.name) && !/scap/.test(b.name)
              ? 3
              : 0,
  );
  const eyeX = spec.eyes?.length ? spec.eyes[0].center[0] : hc[0],
    muzX = spec.marks.nose[0];
  for (let v = 0; v < n; v++) {
    const o = 20 * v,
      id = Math.round(m.mat[4 * v]);
    for (let k = 0; k < 3; k++) {
      rest[o + k] = m.pos[3 * v + k];
      rest[o + 4 + k] = m.nrm[3 * v + k];
      rest[o + 8 + k] = (m.comb || m.nrm)[3 * v + k];
      rest[o + 12 + k] = m.color[3 * v + k];
      rest[o + 16 + k] = m.color[3 * v + k];
    }
    let reg = id === 3 || id === 6 ? 8 : id === 1 ? 7 : id === 4 ? 9 : id === 5 ? 10 : regOf[dom[v]];
    const cr = m.color[3 * v],
      cg = m.color[3 * v + 1],
      cb2 = m.color[3 * v + 2];
    if (reg === 1 && m.pos[3 * v] > eyeX + 0.3 * (muzX - eyeX)) reg = 6;
    else if (reg === 0 && cg > 0.4 && cb2 > 0.6 * cr && m.nrm[3 * v + 1] < 0.3) reg = 5;
    rest[o + 3] = id === 0 ? (accN[v] > 0.05 ? accL[v] / accN[v] : coatH[v]) : id === 5 ? 0.003 : 0;
    rest[o + 7] = rest[o + 3] > 0 ? 1 : 0;
    rest[o + 11] = 0.5;
    rest[o + 15] = reg;
    rest[o + 19] = 0.5;
  }
  const proxy = buildProxy(rest, m, dom, B);
  const hlo = [1e9, 1e9, 1e9],
    hhi = [-1e9, -1e9, -1e9];
  for (let v = 0; v < n; v++)
    if (isHead[dom[v]])
      for (let k = 0; k < 3; k++) {
        hlo[k] = Math.min(hlo[k], m.pos[3 * v + k]);
        hhi[k] = Math.max(hhi[k], m.pos[3 * v + k]);
      }
  if (hlo[0] > hhi[0])
    for (let k = 0; k < 3; k++) {
      hlo[k] = hc[k] - hr * 0.7;
      hhi[k] = hc[k] + hr * 0.7;
    }
  const formB = followField(
    spec,
    accL.map((l, v) => (accN[v] > 0.05 ? l / accN[v] : 0)),
    dom,
  );
  return {
    order: Uint32Array.from(order),
    n,
    formB,
    tufts: TF.tufts,
    mesh: mb,
    index: idx,
    proxy,
    head: hb,
    pts: groomPack(C, pts, order),
    nc,
    K,
    taper,
    nw,
    KW,
    wtaper: W?.taper ?? 0.2,
    wStart,
    clusters: out,
    dirs: DIRS,
    cover,
    scale,
    vol: { lo: vol.lo, hi: vol.hi, dim: vol.dim, cell: vol.cell, d: volB },
    hvol: { lo: hvol.lo, hi: hvol.hi, dim: hvol.dim, cell: hvol.cell, d: hvolB },
    bounds: { lo: clo, hi: chi },
    headBox: { lo: hlo, hi: hhi },
  };
}
export const VMAX = 2400;
