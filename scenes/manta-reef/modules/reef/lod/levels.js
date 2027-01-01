import * as KB from '../clod/build.js';
import * as KP from '../clod/pages.js';
import { addMorph, addMorphDirect } from '../clod/morph.js';
import { dissolve } from './dissolve.js';
import { correct } from './correct.js';

export const LIFT = 0.25;

const PER = 6;
function surface(m, cell, step = cell / 3) {
  const F = new Float32Array(m.v),
    S = new Int8Array(m.v),
    I = m.i,
    inv = 1 / cell;
  let cap = Math.max(64, I.length >> 1),
    n = 0,
    P = new Float32Array(cap * 3),
    O = new Int32Array(cap);
  let size = 1024;
  while (size < I.length / 3) size *= 2;
  const mask = size - 1,
    head = new Int32Array(size).fill(-1),
    fill = new Uint8Array(size);
  let next = new Int32Array(cap);
  const hsh = (i, j, k) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) & mask;
  const add = (x, y, z, v) => {
    const h = hsh(Math.floor(x * inv), Math.floor(y * inv), Math.floor(z * inv));
    if (fill[h] >= PER) return;
    fill[h]++;
    if (n === cap) {
      cap *= 2;
      const p = new Float32Array(cap * 3);
      p.set(P);
      P = p;
      const o = new Int32Array(cap);
      o.set(O);
      O = o;
      const q = new Int32Array(cap);
      q.set(next);
      next = q;
    }
    P[n * 3] = x;
    P[n * 3 + 1] = y;
    P[n * 3 + 2] = z;
    O[n] = v;
    next[n] = head[h];
    head[h] = n++;
  };
  const nt = I.length / 3,
    stride = nt > 97 ? 97 : 1;
  for (let s0 = 0; s0 < stride; s0++)
    for (let tt = s0; tt < nt; tt += stride) {
      const t = tt * 3,
        a = I[t] * 8,
        b = I[t + 1] * 8,
        c = I[t + 2] * 8,
        ax = F[a],
        ay = F[a + 1],
        az = F[a + 2];
      const ux = F[b] - ax,
        uy = F[b + 1] - ay,
        uz = F[b + 2] - az,
        vx = F[c] - ax,
        vy = F[c + 1] - ay,
        vz = F[c + 2] - az;
      const l2 = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz);
      if (l2 <= step * step) {
        add(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3, I[t + (tt % 3)]);
        continue;
      }
      const k = Math.min(6, Math.ceil(Math.sqrt(l2) / step));
      for (let i = 0; i < k; i++)
        for (let j = 0; j < k - i; j++) {
          const u = (i + 0.33) / k,
            v = (j + 0.33) / k;
          add(ax + ux * u + vx * v, ay + uy * u + vy * v, az + uz * u + vz * v, I[t + (u > 0.5 ? 1 : v > 0.5 ? 2 : 0)]);
        }
    }
  const out = new Float64Array(5);
  return (px, py, pz, nx, ny, nz, limb) => {
    let best = cell * cell,
      bi = -1;
    const ci = Math.floor(px * inv - 0.5),
      cj = Math.floor(py * inv - 0.5),
      ck = Math.floor(pz * inv - 0.5);
    for (let q = 0; q < 8; q++) {
      for (let i = head[hsh(ci + (q & 1), cj + ((q >> 1) & 1), ck + (q >> 2))]; i >= 0; i = next[i]) {
        const dx = P[i * 3] - px,
          dy = P[i * 3 + 1] - py,
          dz = P[i * 3 + 2] - pz,
          d = dx * dx + dy * dy + dz * dz;
        if (d >= best) continue;
        if (!limb) {
          const s = O[i] * 32;
          if (S[s + 12] * nx + S[s + 13] * ny + S[s + 14] * nz < -2000) continue;
        }
        best = d;
        bi = i;
      }
    }
    if (bi < 0) {
      out[3] = best;
      out[4] = -1;
      return out;
    }
    const o = O[bi],
      s = o * 32,
      mx = S[s + 12] / 127,
      my = S[s + 13] / 127,
      mz = S[s + 14] / 127;
    const dx = P[bi * 3] - px,
      dy = P[bi * 3 + 1] - py,
      dz = P[bi * 3 + 2] - pz,
      dn = dx * mx + dy * my + dz * mz;
    const tx = dx - mx * dn,
      ty = dy - my * dn,
      tz = dz - mz * dn,
      tl = Math.sqrt(tx * tx + ty * ty + tz * tz),
      k = tl > step ? 1 - step / tl : 0;
    out[0] = px + mx * dn + tx * k;
    out[1] = py + my * dn + ty * k;
    out[2] = pz + mz * dn + tz * k;
    out[3] = dn * dn + tl * tl * k * k;
    out[4] = o;
    return out;
  };
}

function gridLift(B, surf, sun, cell = 0.04) {
  const S = new Int8Array(B.v),
    inv = 1 / cell,
    KEY = new Float64Array(8192).fill(-1),
    VAL = new Float32Array(8192);
  return (A) => {
    const F = new Float32Array(A.v),
      T = new Int8Array(A.v),
      nv = A.v.byteLength >> 5,
      L = new Float32Array(nv);
    for (let v = 0; v < nv; v++) {
      const x = F[v * 8],
        y = F[v * 8 + 1],
        z = F[v * 8 + 2],
        b = v * 32;
      const k =
        ((Math.floor(x * inv) + 8192) * 16384 + Math.floor(y * inv) + 8192) * 16384 + Math.floor(z * inv) + 8192;
      const h =
        (Math.imul(Math.floor(x * inv), 73856093) ^
          Math.imul(Math.floor(y * inv), 19349663) ^
          Math.imul(Math.floor(z * inv), 83492791)) &
        8191;
      let l = KEY[h] === k ? VAL[h] : undefined;
      if (l === undefined) {
        l = 0;
        const q = surf(x, y, z, T[b + 12], T[b + 13], T[b + 14], T[b + 15] > 0);
        if (q[4] >= 0) {
          const h = q[4] * 32,
            nx = S[h + 12] / 127,
            ny = S[h + 13] / 127,
            nz = S[h + 14] / 127,
            depth = (q[0] - x) * nx + (q[1] - y) * ny + (q[2] - z) * nz;
          if (depth > 0.002) l = Math.min(LIFT, depth / Math.max(0.35, nx * sun[0] + ny * sun[1] + nz * sun[2]));
        }
        KEY[h] = k;
        VAL[h] = l;
      }
      L[v] = l;
    }
    return L;
  };
}

function bounds(m) {
  const F = new Float32Array(m.v),
    I = m.i;
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let e = 0; e < I.length; e++) {
    const a = I[e] * 8,
      x = F[a],
      y = F[a + 1],
      z = F[a + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, y0, z0, x1, y1, z1];
}

const toBuf = (v) =>
  !v ? new ArrayBuffer(0) : v instanceof ArrayBuffer ? v : v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);

function complete(H, src) {
  if (!(H.data instanceof Float32Array)) H.data = new Float32Array(H.data);
  H.u32 = new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);
  if (!(H.indices instanceof Uint32Array)) H.indices = Uint32Array.from(H.indices);
  H.v = toBuf(H.v);
  H.nv ??= src.v.byteLength >> 5;
  const n = H.count,
    U = H.u32,
    F = H.data,
    I = H.indices,
    nt = src.i.length / 3,
    xn = H.v.byteLength >> 5;
  H.sourceTriangles ||= nt;
  if (!H.level) H.level = new Uint8Array(n);
  if (!H.src || H.src.length !== I.length / 3) H.src = new Uint32Array(I.length / 3);
  if (!H.group || !H.pgroup) {
    const key = (p, e) => `${U[p]},${U[p + 1]},${U[p + 2]},${U[p + 3]},${U[e]}`,
      M = new Map();
    H.group = new Int32Array(n).fill(-1);
    H.pgroup = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const p = i * 16;
      if (F[p + 12] > 0) {
        const k = key(p + 4, p + 12);
        let g = M.get(k);
        if (g === undefined) M.set(k, (g = M.size));
        H.group[i] = g;
      }
    }
    for (let i = 0; i < n; i++) {
      const p = i * 16;
      if (F[p + 13] < 1e38) H.pgroup[i] = M.get(key(p + 8, p + 13)) ?? -1;
    }
    H.groups = M.size;
  }
  if (H.groups == null) {
    let g = -1;
    for (let i = 0; i < n; i++) g = Math.max(g, H.group[i], H.pgroup[i]);
    H.groups = g + 1;
  }
  const nx = src.x && (!H.x || H.x.length !== xn * 4),
    na = src.anchor && (!H.anchor || H.anchor.length !== xn * 3);
  if (xn && (nx || na)) {
    const S = new Float32Array(src.v),
      X = new Float32Array(H.v),
      from = new Int32Array(xn).fill(-1);
    for (let t = 0; t < I.length / 3; t++) {
      const s = H.src[t];
      if (s >= nt) continue;
      for (let e = 0; e < 3; e++) {
        const v = I[t * 3 + e] - H.nv;
        if (v < 0 || from[v] >= 0) continue;
        let b = -1,
          bd = Infinity;
        for (let k = 0; k < 3; k++) {
          const w = src.i[s * 3 + k],
            d = (S[w * 8] - X[v * 8]) ** 2 + (S[w * 8 + 1] - X[v * 8 + 1]) ** 2 + (S[w * 8 + 2] - X[v * 8 + 2]) ** 2;
          if (d < bd) {
            bd = d;
            b = w;
          }
        }
        from[v] = b;
      }
    }
    if (nx) {
      H.x = new Uint8Array(xn * 4);
      for (let v = 0; v < xn; v++)
        for (let k = 0; k < 4; k++) H.x[v * 4 + k] = from[v] < 0 ? [128, 128, 255, 0][k] : src.x[from[v] * 4 + k];
    }
    if (na) {
      H.anchor = new Float32Array(xn * 3);
      for (let v = 0; v < xn; v++)
        for (let k = 0; k < 3; k++) H.anchor[v * 3 + k] = from[v] < 0 ? X[v * 8 + k] : src.anchor[from[v] * 3 + k];
    }
  }
  return H;
}

export function prepare(col, r, o = {}) {
  const c = o.clod || {};
  const src = {
    v: r.v,
    i: r.i,
    x: r.x || null,
    anchor: r.anchor || null,
    kind: col.kind,
    form: col.form,
    dense: !r.stock,
    sun: col.sun,
    near: col.d,
    far: col.far,
    id: col.id,
  };
  const n0 = r.i.length / 3;
  {
    const F = new Float32Array(r.v);
    let bad = 0;
    for (let v = 0; v < F.length; v += 8) if (!Number.isFinite(F[v] + F[v + 1] + F[v + 2])) bad++;
    if (bad) return { broken: bad };
  }
  const floor = r.stock ? 0 : Math.min(0.3, Math.max(c.floor ?? 0.06, 0));
  const hold =
    r.stock || c.hold === 0
      ? {}
      : { maxErr: Math.max(0.006, Math.min(c.holdMax ?? 0.04, (col.rad || 0.5) * (c.hold ?? 0.05))) };
  const byKind = (c.byKind || {})[col.kind] || {};
  const morph = c.morph !== false;
  const gap = 1 + (morph ? (c.morphGap ?? c.morphBand ?? 0.5) : (c.band ?? 0.2)) * ((c.bandK || {})[col.kind] || 1);
  let H = (KB.build || KB.default)(src, { floor, spacing: gap, morph, ...hold, ...(c.build || {}), ...byKind });
  if (!H || !H.count) throw new Error('builder returned no hierarchy');
  const guessed = !H.src || H.src.length !== H.indices.length / 3;
  H = complete(H, src);
  let shadow = null;
  const cast = c.shadow ?? 'dense';
  if (cast === 'dense' && !r.stock) {
    const se = Math.max(c.shadowErr ?? 0.006, (col.foot || 0.004) * (c.shadowK ?? 1.5));
    const pick = [];
    let m = 0;
    for (let i = 0; i < H.count; i++) {
      const e = H.data[i * 16 + 12],
        pe = H.data[i * 16 + 13];
      if (pe > se && e <= se) {
        pick.push(i);
        m += H.u32[i * 16 + 15];
      }
    }
    shadow = { pick, m };
  }
  const space = byKind.spacing ?? c.build?.spacing ?? gap;
  let raw = null;
  if (c.debug)
    raw = {
      data: H.data.slice(),
      gtab: H.gtab && H.gtab.slice(),
      src: { kind: col.kind, eye: col.eye, near: col.d },
      space,
    };
  if (r.stock) correct(H, src, c.correctStock, space);
  else correct(H, { ...src, eye: col.eye }, c.correct, space, c.keep, c.cap, o.tau || 1);
  const nv = H.nv,
    xn = H.v ? H.v.byteLength >> 5 : 0;
  let amax = 1e-3;
  const scan = (V, A) => {
    if (!A) return;
    const F = new Float32Array(V);
    for (let v = 0; v < A.length / 3; v++)
      for (let k = 0; k < 3; k++) {
        const d = Math.abs(A[v * 3 + k] - F[v * 8 + k]);
        if (d > amax) amax = d;
      }
  };
  scan(r.v, src.anchor);
  scan(H.v, H.anchor);
  amax = Math.min(amax, 0.25);
  let lift = null;
  if (cast !== 'dense' && !r.stock && col.v && col.kind !== 'branch') {
    const surf = surface(col, 0.05, 0.02),
      g = gridLift(col, surf, col.sun);
    const a = g(src),
      b = xn ? g({ v: H.v }) : [];
    lift = new Uint8Array(nv + xn);
    for (let v = 0; v < nv; v++) lift[v] = Math.min(255, Math.round((a[v] / LIFT) * 255));
    for (let v = 0; v < xn; v++) lift[nv + v] = Math.min(255, Math.round((b[v] / LIFT) * 255));
  }
  let P;
  if (KP.paginateBare && morph && H.morph) {
    const po = { amax, lift, verts: 2300, ...(c.pages || {}) };
    P = KP.paginateBare(H, src, po);
    addMorphDirect(P, H, src, { amax }, po);
  } else {
    P = KP.paginate(H, src, { amax, lift, ...(morph ? { verts: 2300 } : {}), ...(c.pages || {}) });
    if (morph) addMorph(P, H, src, { amax });
  }
  const tsrc = P.pages.map((p) => new Uint32Array(p.i.length / 3));
  for (let i = 0; i < H.count; i++) {
    const f = H.u32[i * 16 + 14],
      m = H.u32[i * 16 + 15];
    tsrc[P.cpage[i]].set(H.src.subarray(f / 3, (f + m) / 3), P.coff[i] / 3);
  }
  P.pages.forEach((p, i) => (p.src = tsrc[i]));
  const dis = !morph && !guessed && c.blend !== 'mask' && c.band !== 0 ? dissolve(H, P, src) : null;
  let cast2 = null;
  if (shadow && shadow.m) {
    const S0 = new Float32Array(r.v),
      S1 = new Float32Array(H.v),
      map = new Int32Array(nv + xn).fill(-1),
      pos = new Float32Array(shadow.m * 3),
      idx = new Uint32Array(shadow.m);
    let w = 0,
      q = 0;
    for (const i of shadow.pick)
      for (let e = H.u32[i * 16 + 14], z = e + H.u32[i * 16 + 15]; e < z; e++) {
        const v = H.indices[e];
        let k = map[v];
        if (k < 0) {
          k = map[v] = q++;
          const F = v < nv ? S0 : S1,
            j = (v < nv ? v : v - nv) * 8;
          pos[k * 3] = F[j];
          pos[k * 3 + 1] = F[j + 1];
          pos[k * 3 + 2] = F[j + 2];
        }
        idx[w++] = k;
      }
    cast2 = { pos: pos.slice(0, q * 3), idx };
  }
  const box = bounds(src);
  const meta = {
    count: H.count,
    data: H.data,
    level: H.level,
    group: H.group,
    pgroup: H.pgroup,
    groups: H.groups,
    sourceTriangles: n0,
    near: H.near || 0.25,
    loose: !src.anchor,
  };
  for (const k of ['gtab', 'kind']) if (ArrayBuffer.isView(H[k])) meta[k] = H[k];
  if (raw) meta.raw = raw;
  return { H: meta, P, box, amax, cast: cast2, tris: n0, dis };
}
