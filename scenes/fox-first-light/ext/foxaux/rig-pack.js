import { rootShare } from '../../modules/creature/fix/tailroot.js';
import { groomLocks, groomPack } from '../../modules/forge/groomk/hook.js';
import { followField, snowField, buildProxy } from '../../modules/creature/prep.js';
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

const g8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (Math.sqrt(v) * 255 + 0.5) | 0);
const k4 = (r, g, b, a) => g8(r) | (g8(g) << 8) | (g8(b) << 16) | (q8(a) << 24);
function hash(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

const MESH_V4 = 6;
const VMAX = 2400;

function hyp(a, b, c) {
  a = a < 0 ? -a : a;
  b = b < 0 ? -b : b;
  c = c < 0 ? -c : c;
  let m = a;
  if (b > m) m = b;
  if (c > m) m = c;
  if (m === 0) return 0;
  let n = a / m,
    sum = n * n,
    comp = 0;
  n = b / m;
  let x = n * n - comp,
    p = sum + x;
  comp = p - sum - x;
  sum = p;
  n = c / m;
  x = n * n - comp;
  sum = sum + x;
  return Math.sqrt(sum) * m;
}

function intMap(cap) {
  let size = 1024;
  while (size < cap * 2) size *= 2;
  let keys = new Int32Array(size),
    vals = new Int32Array(size).fill(-1),
    mask = size - 1,
    count = 0;
  const slot = (k) => {
    let i = (Math.imul(k, 0x9e3779b1) >>> 9) & mask;
    while (vals[i] >= 0 && keys[i] !== k) i = (i + 1) & mask;
    return i;
  };
  const M = {
    count: 0,
    added: false,
    get(k) {
      let i = slot(k);
      const v = vals[i];
      if (v >= 0) {
        M.added = false;
        return v;
      }
      if (2 * count >= size) {
        const K0 = keys,
          V0 = vals;
        size *= 2;
        mask = size - 1;
        keys = new Int32Array(size);
        vals = new Int32Array(size).fill(-1);
        for (let j = 0; j < V0.length; j++)
          if (V0[j] >= 0) {
            const q = slot(K0[j]);
            keys[q] = K0[j];
            vals[q] = V0[j];
          }
        i = slot(k);
      }
      keys[i] = k;
      vals[i] = count;
      M.added = true;
      M.count = ++count;
      return count - 1;
    },
    find(k) {
      return vals[slot(k)];
    },
  };
  return M;
}

function sortBy(list, key) {
  const n = list.length,
    out = new Uint32Array(n);
  if (n > 65536) {
    out.set(list);
    return out.sort((p, q) => key[p] - key[q] || p - q);
  }
  let hi = 0;
  for (let i = 0; i < n; i++) {
    const k = key[list[i]];
    if (!(k >= 0)) {
      out.set(list);
      return out.sort((p, q) => key[p] - key[q] || p - q);
    }
    if (k > hi) hi = k;
  }
  const T = new Float64Array(n),
    sc = hi > 0 ? 68719476735 / hi : 0;
  for (let i = 0; i < n; i++) T[i] = Math.floor(key[list[i]] * sc) * 65536 + i;
  T.sort();
  for (let i = 0; i < n; i++) out[i] = list[T[i] % 65536];
  for (let i = 1; i < n; i++) {
    const v = out[i],
      k = key[v];
    let j = i - 1;
    while (j >= 0 && (key[out[j]] > k || (key[out[j]] === k && out[j] > v))) {
      out[j + 1] = out[j];
      j--;
    }
    out[j + 1] = v;
  }
  return out;
}

function volume(lo, hi, cell, maxCells) {
  const ext = hi.map((h, i) => Math.max(h - lo[i], 0.02));
  while (ext.reduce((a, e) => (a * e) / cell, 1) > maxCells) cell *= 1.05;
  const dim = ext.map((e) => Math.max(4, Math.ceil(e / cell)));
  return {
    lo,
    hi: lo.map((l, i) => l + dim[i] * cell),
    cell,
    dim,
    d: new Float32Array(dim[0] * dim[1] * dim[2]),
    lx: lo[0],
    ly: lo[1],
    lz: lo[2],
    nx: dim[0],
    ny: dim[1],
    nz: dim[2],
    c3: cell ** 3,
  };
}
function splat(V, x, y, z, w) {
  const cell = V.cell,
    fx = (x - V.lx) / cell - 0.5,
    fy = (y - V.ly) / cell - 0.5,
    fz = (z - V.lz) / cell - 0.5;
  const nx = V.nx,
    ny = V.ny;
  const ix = Math.floor(fx),
    iy = Math.floor(fy),
    iz = Math.floor(fz);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= nx - 1 || iy >= ny - 1 || iz >= V.nz - 1) return;
  const a = fx - ix,
    b = fy - iy,
    c = fz - iz,
    o = ix + nx * (iy + ny * iz),
    d = V.d,
    s = nx * ny;
  const c0 = (w * (1 - c)) / V.c3,
    c1 = (w * c) / V.c3,
    na = 1 - a,
    nb = 1 - b;
  d[o] += c0 * na * nb;
  d[o + 1] += c0 * a * nb;
  d[o + nx] += c0 * na * b;
  d[o + nx + 1] += c0 * a * b;
  const t = o + s;
  d[t] += c1 * na * nb;
  d[t + 1] += c1 * a * nb;
  d[t + nx] += c1 * na * b;
  d[t + nx + 1] += c1 * a * b;
}
function blur(V, k) {
  k = Math.min(0.3, k);
  const [nx, ny, nz] = V.dim,
    d = V.d,
    tmp = (V.tmp ||= new Float32Array(d.length)),
    st = [1, nx, nx * ny],
    mid = 1 - 2 * k;
  for (let ax = 0; ax < 3; ax++) {
    const s = st[ax],
      n = V.dim[ax];
    for (let i = 0, z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++) {
        if (ax === 0) {
          tmp[i] = d[i] * mid + k * (0 + d[i + 1]);
          i++;
          for (let x = 1; x < nx - 1; x++, i++) tmp[i] = d[i] * mid + k * (d[i - 1] + d[i + 1]);
          tmp[i] = d[i] * mid + k * (d[i - 1] + 0);
          i++;
        } else {
          const c = ax === 1 ? y : z;
          if (c > 0 && c < n - 1) for (let x = 0; x < nx; x++, i++) tmp[i] = d[i] * mid + k * (d[i - s] + d[i + s]);
          else if (c > 0) for (let x = 0; x < nx; x++, i++) tmp[i] = d[i] * mid + k * (d[i - s] + 0);
          else for (let x = 0; x < nx; x++, i++) tmp[i] = d[i] * mid + k * (0 + d[i + s]);
        }
      }
    d.set(tmp);
  }
}
function march(V, x, y, z, dx, dy, dz, steps, len) {
  const nx = V.nx,
    ny = V.ny,
    nz = V.nz,
    d = V.d,
    cell = V.cell;
  let t = 0;
  const s = len / steps,
    px = (x - V.lx) / cell,
    py = (y - V.ly) / cell,
    pz = (z - V.lz) / cell;
  const k = s / cell,
    ex = dx * k,
    ey = dy * k,
    ez = dz * k;
  for (let i = 0; i < steps; i++) {
    const o = i + 0.75,
      ix = Math.floor(px + ex * o),
      iy = Math.floor(py + ey * o),
      iz = Math.floor(pz + ez * o);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= nx || iy >= ny || iz >= nz) break;
    t += d[ix + nx * (iy + ny * iz)];
  }
  return t * s;
}

export function packSpecimen(spec, opts = {}, skip = null) {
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
  const CP = C.pos,
    CN = C.nrm,
    CT = C.tri,
    CB = C.bary,
    CW = C.width,
    CO = C.opacity,
    CA = C.ao;
  {
    let x0 = clo[0],
      y0 = clo[1],
      z0 = clo[2],
      x1 = chi[0],
      y1 = chi[1],
      z1 = chi[2];
    for (let i = 0, e = nc * K * 3; i < e; i += 3) {
      const x = CP[i],
        y = CP[i + 1],
        z = CP[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    clo = [x0, y0, z0];
    chi = [x1, y1, z1];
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
  const wfK = new Float64Array(K);
  for (let i = 1; i < K; i++) wfK[i] = 1 + ((taper - 1) * (i - 0.5)) / (K - 1);
  const hx = hc[0],
    hy = hc[1],
    hz = hc[2],
    hlim = hr + 0.03,
    half = 1 + taper;
  for (let s = 0; s < nc; s++) {
    const t = CT[s],
      b = dom[idx[3 * t]];
    triHas[t] = 1;
    const nx = CN[3 * s],
      ny = CN[3 * s + 1],
      nz = CN[3 * s + 2];
    const key = b * 6 + sector(nx, ny, nz);
    sclu[s] = key;
    ccount[key]++;
    bcount[b]++;
    let L = 0;
    const r0 = 3 * K * s;
    const w = CW[s] * (CO ? CO[s] : 1);
    const rx = CP[r0],
      ry = CP[r0 + 1],
      rz = CP[r0 + 2];
    const inHead = Math.max(Math.abs(rx - hx), Math.abs(ry - hy), Math.abs(rz - hz)) < hlim,
      cell = inHead ? hvol.cell : vol.cell;
    let px = rx,
      py = ry,
      pz = rz;
    for (let i = 1, o = r0 + 3; i < K; i++, o += 3) {
      const qx = CP[o],
        qy = CP[o + 1],
        qz = CP[o + 2],
        dx = qx - px,
        dy = qy - py,
        dz = qz - pz,
        l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const wf = w * wfK[i];
      L += l;
      area += l * wf;
      if (wf !== 0) {
        const sub = Math.min(8, Math.max(1, Math.ceil(l / cell))),
          e = (l * wf) / sub;
        for (let q = 0; q < sub; q++) {
          const f = (q + 0.5) / sub,
            x = px + dx * f,
            y = py + dy * f,
            z = pz + dz * f;
          splat(vol, x, y, z, e);
          if (inHead) splat(hvol, x, y, z, e);
        }
      }
      px = qx;
      py = qy;
      pz = qz;
    }
    slen[s] = L;
    const hgt = Math.max(0, (px - rx) * nx + (py - ry) * ny + (pz - rz) * nz),
      ao = CA[K * s],
      b1 = CB[2 * s],
      b2 = CB[2 * s + 1];
    for (let j = 0; j < 3; j++) {
      const v = idx[3 * t + j],
        bw = j === 0 ? 1 - b1 - b2 : j === 1 ? b1 : b2;
      accN[v] += bw;
      accL[v] += bw * L;
      accH[v] += bw * hgt;
      accA[v] += (bw * L * w * half) / 2;
      accO[v] += bw * ao;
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
    const d = V.d,
      out = new Uint8Array(d.length);
    for (let i = 0; i < out.length; i++) {
      const v = d[i];
      if (v === 0) continue;
      d[i] = v * scale;
      out[i] = q8(Math.sqrt(d[i] / VMAX));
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
  {
    const fine = new Int32Array(clusters.length).fill(-1),
      short = clusters.map((c) => isHead[c.bone] && !/^ear/.test(B[c.bone].name));
    for (let s = 0; s < nc; s++) {
      const ci = remap[sclu[s]];
      if (short[ci] && slen[s] < 0.008) {
        if (fine[ci] < 0) {
          fine[ci] = clusters.length;
          clusters.push({ bone: clusters[ci].bone, list: [], face: true });
        }
        clusters[fine[ci]].list.push(s);
      } else clusters[ci].list.push(s);
    }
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
  const hl = hvol.lo.map((v) => v + 0.02),
    hh = hvol.hi.map((v) => v - 0.02);
  const inHeadVol = (x, y, z) => x > hl[0] && x < hh[0] && y > hl[1] && y < hh[1] && z > hl[2] && z < hh[2];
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
      const dx = cx + 0.2 + 0.6 * hash(h) - x,
        dy = cy + 0.2 + 0.6 * hash(h + 1) - y,
        dz = cz + 0.2 + 0.6 * hash(h + 2) - z;
      const d = dx * dx + dy * dy + dz * dz;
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
  if (K >= 3) locks(C, K, idx, dom, B, ear, slen, lock, lockK, skip);
  const FG = groomLocks(C, lock, lockK);
  const MP = m.pos;
  function put(S, s, len, flag) {
    const fg = FG && !flag && FG.on[s];
    if (fg) len = FG.len[s];
    const k = S.k,
      t = 3 * S.tri[s],
      a = idx[t],
      b = idx[t + 1],
      c = idx[t + 2],
      b1 = S.bary[2 * s],
      b2 = S.bary[2 * s + 1],
      b0 = 1 - b1 - b2;
    const o = si * 12,
      A3 = 3 * a,
      B3 = 3 * b,
      C3 = 3 * c;
    const ax = b0 * MP[A3] + b1 * MP[B3] + b2 * MP[C3],
      ay = b0 * MP[A3 + 1] + b1 * MP[B3 + 1] + b2 * MP[C3 + 1],
      az = b0 * MP[A3 + 2] + b1 * MP[B3 + 2] + b2 * MP[C3 + 2];
    const P = S.pos,
      Q = S.color,
      AO = S.ao,
      nx = S.nrm[3 * s],
      ny = S.nrm[3 * s + 1],
      nz = S.nrm[3 * s + 2],
      da = dom[a];
    hu[o] = a;
    hu[o + 1] = b;
    hu[o + 2] = c;
    hu[o + 3] = (Math.min(1, Math.max(0, b1)) * 65535) | 0 | (((Math.min(1, Math.max(0, b2)) * 65535) | 0) << 16);
    hf[o + 4] = ax;
    hf[o + 5] = ay;
    hf[o + 6] = az;
    hu[o + 7] = pi;
    hf[o + 8] = S.width[s];
    hf[o + 9] = len;
    hu[o + 10] =
      q8(nx * 0.5 + 0.5) |
      (q8(ny * 0.5 + 0.5) << 8) |
      (q8(nz * 0.5 + 0.5) << 16) |
      (q8(S.opacity ? S.opacity[s] : 1) << 24);
    const isEar = !flag && ear[da];
    let fl = flag;
    if (isEar) fl |= Math.round(m.mat[4 * a]) === 5 ? 4 : 2;
    hu[o + 11] = da | (fl << 8) | (q8((S.gloss ? S.gloss[s] : 1) / 4) << 16) | (q8(hash(s * 7 + flag)) << 24);
    const r0 = 3 * k * s;
    let q4 = 4 * pi;
    if (flag || (skip && skip[s])) {
      const w3 = flag ? 255 | (128 << 8) | (128 << 16) : 255 | (128 << 8) | (128 << 16) | (128 << 24);
      for (let i = 0, q = r0; i < k; i++, q += 3, q4 += 4) {
        pts[q4] = h16(P[q] - ax) | (h16(P[q + 1] - ay) << 16);
        pts[q4 + 1] = h16(P[q + 2] - az);
        pts[q4 + 2] = k4(Q[q], Q[q + 1], Q[q + 2], AO ? AO[k * s + i] : 1);
        pts[q4 + 3] = w3;
      }
      pi += k;
      si++;
      return;
    }
    const e3 = r0 + 3 * (k - 1),
      cs = Math.pow(2, Math.round(Math.log2(Math.max(len, 0.006) * 0.48)));
    let cl = clumpId(P[e3] / cs, P[e3 + 1] / cs, P[e3 + 2] / cs);
    const longK = Math.min(1, Math.max(0, (len - 0.01) / 0.02));
    cl = 0.5 + (cl - 0.5) * longK;
    cl2 = 0.5 + (cl2 - 0.5) * longK;
    if (fg) {
      const fk = 1 - FG.hc * FG.w[s];
      cl = 0.5 + (cl - 0.5) * fk;
      cl2 = 0.5 + (cl2 - 0.5) * fk;
    }
    const V = inHeadVol(ax, ay, az) ? hvol : vol;
    const reach = Math.max(4 * V.cell, Math.min(0.03, len * 0.6)),
      kb = 1.5 * longK;
    const mid = (q8(cl) << 8) | (q8(cl2) << 16),
      top = q8(lockK[s]) << 24;
    for (let i = 0, q = r0; i < k; i++, q += 3, q4 += 4) {
      const x = P[q],
        y = P[q + 1],
        z = P[q + 2];
      const bur = kb > 0 ? q8(Math.exp(-march(V, x, y, z, nx, ny, nz, 4, reach) * 1.5 * longK)) : 255;
      pts[q4 + 3] = bur | mid | (isEar ? q8(cupAt(x, y, z)) << 24 : top);
      pts[q4] = h16(x - ax) | (h16(y - ay) << 16);
      pts[q4 + 1] = h16(z - az) | (i < 3 ? h16(lock[3 * s + i]) << 16 : 0);
      pts[q4 + 2] = k4(Q[q], Q[q + 1], Q[q + 2], AO ? AO[k * s + i] : 1);
    }
    pi += k;
    si++;
  }
  const out = [],
    order = new Uint32Array(nc);
  const DIRS = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++)
        if (x || y || z) {
          const l = Math.hypot(x, y, z);
          DIRS.push([x / l, y / l, z / l]);
        }
  const keyOf = new Float64Array(nc),
    areaOf = new Float64Array(nc);
  for (let s = 0; s < nc; s++) {
    keyOf[s] =
      -Math.log(1 - hash(s + 17) * 0.999999) / Math.sqrt(Math.max(FG && FG.on[s] ? FG.len[s] : slen[s], 0.002));
    areaOf[s] = (slen[s] * CW[s] * (CO ? CO[s] : 1) * (1 + taper)) / 2;
  }
  for (const cl of clusters) {
    if (!cl.list.length) continue;
    const keyed = sortBy(cl.list, keyOf);
    const start = si;
    let c0x = 0,
      c0y = 0,
      c0z = 0,
      L = 0,
      A = 0,
      wsum = 0;
    const cn = keyed.length;
    for (let i = 0; i < cn; i++) {
      const s = keyed[i];
      order[si] = s;
      put(C, s, slen[s], 0);
      const r = 3 * K * s;
      c0x += CP[r];
      c0y += CP[r + 1];
      c0z += CP[r + 2];
      const fg = FG && FG.on[s];
      L += fg ? FG.len[s] : slen[s];
      wsum += fg ? FG.width[s] : CW[s];
      A += areaOf[s];
    }
    c0x /= cn;
    c0y /= cn;
    c0z /= cn;
    const c0 = [c0x, c0y, c0z];
    let rad = 0;
    for (let i = 0; i < cn; i++) {
      const s = keyed[i],
        r = 3 * K * s;
      rad = Math.max(rad, hyp(CP[r] - c0x, CP[r + 1] - c0y, CP[r + 2] - c0z) + slen[s]);
    }
    const vis = DIRS.map((d) => {
      let acc = 0,
        cnt = 0;
      const stp = Math.max(1, (cn / 24) | 0);
      for (let i = 0; i < cn; i += stp) {
        const s = keyed[i],
          e = 3 * (K * s + K - 1),
          ndl = d[0] * CN[3 * s] + d[1] * CN[3 * s + 1] + d[2] * CN[3 * s + 2];
        acc +=
          ndl < -0.45
            ? 0
            : Math.exp(-march(vol, CP[e], CP[e + 1], CP[e + 2], d[0], d[1], d[2], 8, 0.08)) *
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
      for (; j < lim; j++) acc += areaOf[keyed[j]];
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
  {
    const T16 = new Int32Array(1024);
    for (let i = 0; i < 1024; i++) T16[i] = h16(i) << 16;
    const of = TF.of;
    for (let s = 0, q = 0; s < of.length; s++, q += 4 * K) {
      const t = of[s];
      pts[q + 13] |= T16[t & 1023];
      pts[q + 17] |= h16(t >> 10) << 16;
    }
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
    order,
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

function locks(C, K, idx, dom, B, ear, slen, lock, lockK, skip) {
  const nc = C.count,
    P = C.pos,
    N = C.nrm,
    T = C.tri;
  const gid = new Int32Array(nc).fill(-1),
    G = intMap(nc >> 1),
    sum = new Float64Array(7 * nc),
    ids = new Int32Array(nc),
    hg = new Float32Array(nc),
    gh = new Float64Array(nc),
    fine = new Int32Array(nc);
  const around = intMap(nc >> 2),
    aSum = new Float64Array(nc),
    aN = new Uint32Array(nc),
    meanC = new Float64Array(nc),
    aKey = new Int32Array(nc),
    done = new Uint8Array(nc);
  const longK = (l) => Math.min(1, Math.max(0, (l - 0.01) / 0.018)),
    none = B.map((b, i) => ear[i] || /^eye/.test(b.name));
  const mid = 3 * (K >> 1),
    end = 3 * (K - 1);
  for (let s = 0; s < nc; s++) {
    const L = slen[s];
    if (none[dom[idx[3 * T[s]]]] || L < 0.01) continue;
    const r0 = 3 * K * s,
      ti = L < 0.03 ? 0 : L < 0.055 ? 1 : 2,
      cs = ti === 0 ? 0.008 : ti === 1 ? 0.012 : 0.02,
      m = r0 + mid;
    const x = P[m] / (cs * 1.25) + 300 * (ti + 1),
      y = P[m + 1] / cs + 500,
      z = P[m + 2] / cs + 500;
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
      const dx = cx + 0.1 + 0.8 * hash(h + 31) - x,
        dy = cy + 0.1 + 0.8 * hash(h + 32) - y,
        dz = cz + 0.1 + 0.8 * hash(h + 33) - z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) {
        best = d;
        id = h;
      }
    }
    const g = G.get(id),
      q = 7 * g,
      e = r0 + end;
    ids[g] = id;
    sum[q] += P[e];
    sum[q + 1] += P[e + 1];
    sum[q + 2] += P[e + 2];
    sum[q + 4] += P[r0];
    sum[q + 5] += P[r0 + 1];
    sum[q + 6] += P[r0 + 2];
    sum[q + 3]++;
    gid[s] = g;
  }
  for (let s = 0; s < nc; s++) {
    const g = gid[s];
    if (g < 0) continue;
    const q = 7 * g,
      r0 = 3 * K * s,
      e = r0 + end,
      L = slen[s],
      w = longK(L);
    const nx = N[3 * s],
      ny = N[3 * s + 1],
      nz = N[3 * s + 2],
      dx = P[e] - P[r0],
      dy = P[e + 1] - P[r0 + 1],
      dz = P[e + 2] - P[r0 + 2];
    if (!skip || !skip[s]) {
      let l = hyp(dx, dy, dz) || 1;
      const ux = dx / l,
        uy = dy / l,
        uz = dz / l;
      let sx = uy * nz - uz * ny,
        sy = uz * nx - ux * nz,
        sz = ux * ny - uy * nx;
      l = hyp(sx, sy, sz) || 1;
      sx /= l;
      sy /= l;
      sz /= l;
      let gx = sum[q] - sum[q + 4],
        gy = sum[q + 1] - sum[q + 5],
        gz = sum[q + 2] - sum[q + 6];
      l = hyp(gx, gy, gz) || 1;
      gx /= l;
      gy /= l;
      gz /= l;
      const cnt = sum[q + 3];
      let vx = sum[q] / cnt - P[e],
        vy = sum[q + 1] / cnt - P[e + 1],
        vz = sum[q + 2] / cnt - P[e + 2];
      let k = vx * gx + vy * gy + vz * gz;
      vx -= k * gx;
      vy -= k * gy;
      vz -= k * gz;
      k = 0.7 * (vx * nx + vy * ny + vz * nz);
      vx -= k * nx;
      vy -= k * ny;
      vz -= k * nz;
      const id = ids[g],
        h1 = hash(id + 41),
        h2 = hash(id + 43),
        h3 = hash(id + 47);
      const gather =
        (0.3 + 0.4 * h3) * w * (0.6 + 0.4 * hash(s + 71)) * Math.min(1, (0.3 * L) / (hyp(vx, vy, vz) || 1));
      const sw = (h1 - 0.5) * 0.2,
        up = (h2 - 0.3) * 0.12,
        cut = -0.5 * (sw * sw + up * up);
      lock[3 * s] = vx * gather + (sx * sw + nx * up + ux * cut) * L * w;
      lock[3 * s + 1] = vy * gather + (sy * sw + ny * up + uy * cut) * L * w;
      lock[3 * s + 2] = vz * gather + (sz * sw + nz * up + uz * cut) * L * w;
    }
    hg[s] = nx * dx + ny * dy + nz * dz + 0.25 * L;
    gh[g] += hg[s];
    const cid =
      ((P[r0] / 0.022 + 128) | 0) * 65536 + ((P[r0 + 1] / 0.022 + 128) | 0) * 256 + ((P[r0 + 2] / 0.022 + 128) | 0);
    const a = (fine[s] = around.get(cid));
    aKey[a] = cid;
    aSum[a] += hg[s];
    aN[a]++;
  }
  for (let s = 0; s < nc; s++) {
    const g = gid[s];
    if (g < 0 || (skip && skip[s])) continue;
    const a0 = fine[s],
      id = aKey[a0];
    let m = meanC[a0];
    if (!done[a0]) {
      done[a0] = 1;
      let t = 0,
        c = 0;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let d = -1; d <= 1; d++) {
            const A = around.find(id + a * 65536 + b * 256 + d);
            if (A >= 0) {
              t += aSum[A];
              c += aN[A];
            }
          }
      m = meanC[a0] = t / c;
    }
    const rel = ((0.4 * gh[g]) / sum[7 * g + 3] + 0.6 * hg[s]) / Math.max(m, 1e-4) - 1;
    lockK[s] = 0.5 + 0.5 * Math.tanh(1.8 * rel) * longK(slen[s]);
  }
}

function buildTufts(C, K, idx, dom, B, order) {
  const grp = B.map((b) =>
    /^[FH][RL]_/.test(b.name) && !/scap/.test(b.name)
      ? 1 + ['FR', 'FL', 'HR', 'HL'].indexOf(b.name.slice(0, 2))
      : /^ear|^eye/.test(b.name)
        ? 9
        : /^(head|jaw)/.test(b.name)
          ? 6
          : 0,
  );
  const cell = 0.03,
    nc = C.count,
    G = intMap(nc >> 2),
    of = new Uint32Array(nc),
    acc = new Float64Array(10 * nc),
    bone = new Uint8Array(nc),
    P = C.pos,
    N = C.nrm,
    T = C.tri;
  for (let s = 0; s < nc; s++) {
    const r = 3 * K * s,
      b = dom[idx[3 * T[s]]],
      nx = N[3 * s],
      ny = N[3 * s + 1],
      nz = N[3 * s + 2];
    const ax = Math.abs(nx),
      ay = Math.abs(ny),
      az = Math.abs(nz),
      f = ax > ay && ax > az ? +(nx > 0) : ay > az ? 2 + (ny > 0) : 4 + (nz > 0);
    const k =
      ((Math.floor(P[r] / cell) + 128) * 256 * 256 +
        (Math.floor(P[r + 1] / cell) + 128) * 256 +
        Math.floor(P[r + 2] / cell) +
        128) *
        64 +
      grp[b] * 6 +
      f;
    const q = G.get(k);
    if (G.added) bone[q] = b;
    const o = 10 * q,
      e = r + 3 * (K - 1);
    acc[o] += P[r];
    acc[o + 1] += P[r + 1];
    acc[o + 2] += P[r + 2];
    acc[o + 3] += nx;
    acc[o + 4] += ny;
    acc[o + 5] += nz;
    acc[o + 6] += P[e] - P[r];
    acc[o + 7] += P[e + 1] - P[r + 1];
    acc[o + 8] += P[e + 2] - P[r + 2];
    acc[o + 9]++;
    of[s] = q;
  }
  const tufts = [];
  for (let q = 0; q < G.count; q++) {
    const o = 10 * q,
      w = acc[o + 9],
      n = [acc[o + 3], acc[o + 4], acc[o + 5]],
      l = Math.hypot(...n) || 1,
      normal = n.map((v) => v / l),
      root = [acc[o] / w, acc[o + 1] / w, acc[o + 2] / w],
      d = [acc[o + 6] / w, acc[o + 7] / w, acc[o + 8] / w];
    tufts.push({
      bone: bone[q],
      root,
      tip: root.map((v, j) => v + d[j]),
      normal,
      loft: Math.max(0.006, d[0] * normal[0] + d[1] * normal[1] + d[2] * normal[2], 0.4 * Math.hypot(...d)),
    });
  }
  const out = new Uint32Array(order.length);
  for (let i = 0; i < out.length; i++) out[i] = of[order[i]];
  return { tufts, of: out };
}
