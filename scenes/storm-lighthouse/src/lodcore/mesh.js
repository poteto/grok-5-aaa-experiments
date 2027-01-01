import { Geo, MAT, IDENT } from '../station/geo.js';
import { densifyBuffer } from './kit/layout.js';
import { cavity } from './kit/densify.js';

export const STATION_LAYOUT = {
  arrayStride: 32,
  attributes: [
    { offset: 0, format: 'float32x3', role: 'position' },
    { offset: 12, format: 'snorm8x4', role: 'normal' },
    { offset: 16, format: 'float32x2' },
    { offset: 24, format: 'unorm8x4', keep: [0, 1] },
    { offset: 28, format: 'unorm8x4' },
  ],
};

export function geoFrom(bytes, idx, nv) {
  const b =
    bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes)
      : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  nv ??= Math.floor(b.byteLength / 32);
  const g = new Geo(Math.max(1, nv));
  g.b.set(b.subarray(0, nv * 32));
  g.nv = nv;
  g.idx = idx instanceof Uint32Array ? idx : Uint32Array.from(idx);
  g.ni = idx.length;
  return g;
}

export function copyMesh(g) {
  const nv = g.nv,
    buf = new ArrayBuffer(nv * 32),
    b = new Uint8Array(buf);
  b.set(new Uint8Array(g.b.buffer, g.b.byteOffset, nv * 32));
  const ni = g.ni - (g.ni % 3);
  return view(buf, nv, Uint32Array.from(g.idx.subarray ? g.idx.subarray(0, ni) : g.idx.slice(0, ni)));
}
export function view(buf, nv, idx) {
  return {
    buf,
    b: new Uint8Array(buf),
    f: new Float32Array(buf),
    s: new Int8Array(buf),
    u: new Uint32Array(buf),
    nv,
    idx,
  };
}

export function boundsOf(f, idx, nv) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity],
    n = idx ? idx.length : nv;
  for (let i = 0; i < n; i++) {
    const o = (idx ? idx[i] : i) * 8;
    for (let a = 0; a < 3; a++) {
      const x = f[o + a];
      if (x < lo[a]) lo[a] = x;
      if (x > hi[a]) hi[a] = x;
    }
  }
  if (!n)
    return [
      [0, 0, 0],
      [0, 0, 0],
    ];
  return [lo, hi];
}

export function packInst(list) {
  if (!list) return null;
  if (list instanceof Float32Array) return list.length >= 16 ? list.slice(0, list.length - (list.length % 16)) : null;
  if (!list.length) return null;
  if (typeof list[0] === 'number') return Float32Array.from(list.slice(0, list.length - (list.length % 16)));
  const a = new Float32Array(list.length * 16);
  list.forEach((o, i) => {
    a.set(o.m || IDENT, i * 16);
    a.set([o.seed ?? -1, o.wear ?? -1, o.sway ?? 0, o.spin ?? 0], i * 16 + 12);
  });
  return a;
}
export const instScale = (m, o) =>
  Math.max(
    Math.hypot(m[o], m[o + 4], m[o + 8]),
    Math.hypot(m[o + 1], m[o + 5], m[o + 9]),
    Math.hypot(m[o + 2], m[o + 6], m[o + 10]),
  );
export const isIdentity = (m, o = 0) => {
  for (let k = 0; k < 12; k++) if (m[o + k] !== IDENT[k]) return false;
  return true;
};
export function xformBox(T, o, lo, hi, out, q = 0, pad = 0) {
  for (let a = 0; a < 3; a++) {
    const r = o + a * 4;
    let c = T[r + 3],
      e = pad;
    for (let k = 0; k < 3; k++) {
      c += T[r + k] * (lo[k] + hi[k]) * 0.5;
      e += Math.abs(T[r + k]) * (hi[k] - lo[k]) * 0.5;
    }
    out[q + a] = c - e;
    out[q + 3 + a] = c + e;
  }
  return out;
}

function orientGrain(M) {
  const { nv, b, f: F, idx } = M,
    par = new Int32Array(nv).fill(-1);
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  let any = false;
  for (let v = 0; v < nv; v++)
    if (b[v * 32 + 24] === MAT.WOOD) {
      par[v] = v;
      any = true;
    }
  if (!any) return;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t],
      c = idx[t + 1],
      d = idx[t + 2];
    if (par[a] < 0 || par[c] < 0 || par[d] < 0) continue;
    par[find(c)] = find(a);
    par[find(d)] = find(a);
  }
  const box = new Map();
  for (let v = 0; v < nv; v++)
    if (par[v] >= 0) {
      const r = find(v),
        u = F[v * 8 + 4],
        w = F[v * 8 + 5];
      let B = box.get(r);
      if (!B) box.set(r, (B = [u, w, u, w]));
      else {
        B[0] = Math.min(B[0], u);
        B[1] = Math.min(B[1], w);
        B[2] = Math.max(B[2], u);
        B[3] = Math.max(B[3], w);
      }
    }
  for (let v = 0; v < nv; v++)
    if (par[v] >= 0) {
      const B = box.get(find(v));
      if (B[2] - B[0] > B[3] - B[1]) {
        const o = v * 8 + 4,
          u = F[o];
        F[o] = F[o + 1];
        F[o + 1] = u;
      }
    }
}

export function classify(M, inst, o = {}) {
  const { nv, b, s, f: F, idx: X } = M,
    ni = X.length;
  let thin = 0,
    swayMax = 0,
    seen = 0,
    sways = !!(inst && inst[14] > 0),
    weed = false,
    pre = false;
  const step = Math.max(1, (nv / 4000) | 0);
  for (let v = 0; v < nv; v++) {
    if (s[v * 32 + 15] > 0) sways = true;
    const m = b[v * 32 + 24];
    if (m === MAT.WEED) weed = true;
    if (m & 32) pre = true;
  }
  for (let v = 0; v < nv; v += step) {
    const mt = b[v * 32 + 24];
    seen++;
    if (
      mt === MAT.GRASS ||
      mt === MAT.ROPE ||
      (mt === MAT.WEED && (sways || o.doubleSided)) ||
      mt === MAT.GLASS ||
      mt === MAT.LENS
    )
      thin++;
    swayMax = Math.max(swayMax, s[v * 32 + 15] / 127);
  }
  const isThin = thin > seen * 0.5;
  let agree = 0,
    oppose = 0;
  const ts = Math.max(1, Math.floor(ni / 3 / 3000)) * 3;
  const cross = (t) => {
    const a = X[t] * 8,
      c = X[t + 1] * 8,
      d = X[t + 2] * 8;
    const ux = F[c] - F[a],
      uy = F[c + 1] - F[a + 1],
      uz = F[c + 2] - F[a + 2],
      vx = F[d] - F[a],
      vy = F[d + 1] - F[a + 1],
      vz = F[d + 2] - F[a + 2];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  for (let t = 0; t < ni; t += ts) {
    const c = cross(t),
      q = X[t] * 32 + 12,
      dt = c[0] * s[q] + c[1] * s[q + 1] + c[2] * s[q + 2];
    if (dt > 0) agree++;
    else if (dt < 0) oppose++;
  }
  let mark = 0;
  if (isThin || o.doubleSided || Math.min(agree, oppose) > 0.03 * (agree + oppose)) mark = 128;
  else if (oppose > agree) mark = 64;
  if (inst)
    for (let k = 0; k < inst.length && mark !== 128; k += 16) {
      const T = inst;
      const det =
        T[k] * (T[k + 5] * T[k + 10] - T[k + 6] * T[k + 9]) -
        T[k + 1] * (T[k + 4] * T[k + 10] - T[k + 6] * T[k + 8]) +
        T[k + 2] * (T[k + 4] * T[k + 9] - T[k + 5] * T[k + 8]);
      if (det < 0) mark = 128;
    }
  let joint = null;
  if (inst && !pre && o.joints !== false) {
    const [lo, hi] = boundsOf(F, null, nv),
      n = inst.length / 16;
    const ext0 = [0, 1, 2].map((k) => hi[k] - lo[k]),
      ax = [0, 1, 2].sort((a, c) => ext0[c] - ext0[a]),
      m00 = b[24];
    if ((m00 === MAT.GRANITE || m00 === MAT.DRESSED) && n > 3 && ext0[ax[0]] < 6 && ext0[ax[1]] > 0.15 && !sways) {
      const sh = ax[2],
        area = [0, 0, 0],
        sideA = [0, 0];
      let tot = 0;
      for (let t = 0; t < ni; t += ts) {
        const cr = cross(t).map((x) => x / 2);
        for (let k = 0; k < 3; k++) area[k] += Math.abs(cr[k]);
        sideA[s[X[t] * 32 + 12 + sh] > 0 ? 1 : 0] += Math.abs(cr[sh]);
      }
      for (let k = 0; k < 3; k++) tot += area[k];
      const box = 2 * (ext0[0] * ext0[1] + ext0[1] * ext0[2] + ext0[0] * ext0[2]);
      if (tot > 0.5 * box && tot < 1.6 * box) {
        const shell = Math.min(sideA[0], sideA[1]) < 0.3 * Math.max(sideA[0], sideA[1]) || ext0[sh] < 0.25;
        joint = (m, v, k) =>
          shell && k === sh ? 0 : Math.max(-1, Math.min(1, (m.f[v * 8 + k] - (lo[k] + hi[k]) / 2) / (ext0[k] / 2)));
      }
    }
  }
  return { mark, swayMax, sways, mat: weed && !sways && !o.doubleSided, joint, grain: o.grain !== false };
}

export function windingOf(M) {
  const { f: F, s, idx: X } = M;
  let agree = 0,
    oppose = 0;
  for (let t = 0, ts = Math.max(1, Math.floor(X.length / 3 / 1000)) * 3; t < X.length; t += ts) {
    const a = X[t] * 8,
      b = X[t + 1] * 8,
      c = X[t + 2] * 8,
      q = X[t] * 32 + 12;
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    const dt = (uy * vz - uz * vy) * s[q] + (uz * vx - ux * vz) * s[q + 1] + (ux * vy - uy * vx) * s[q + 2];
    if (dt > 0) agree++;
    else if (dt < 0) oppose++;
  }
  return Math.min(agree, oppose) > 0.03 * (agree + oppose) ? 128 : oppose > agree ? 64 : 0;
}
export function applyMarks(M, C) {
  if (C.grain) orientGrain(M);
  const { b, f, s, nv } = M;
  for (let v = 0; v < nv; v++) {
    const q = v * 32 + 24;
    if (C.mat && b[q] === MAT.WEED) b[q] = 16;
    b[q] |= C.mark;
    if (C.joint) {
      const mt = b[q] & 31;
      if (mt === 1 || mt === 2) {
        f[v * 8 + 4] = C.joint(M, v, 0);
        f[v * 8 + 5] = C.joint(M, v, 1);
        s[v * 32 + 15] = -Math.round((C.joint(M, v, 2) * 0.5 + 0.5) * 120) - 2;
        b[q] |= 32;
      }
    }
  }
  return M;
}

export function chunks(f, idx, size) {
  const nt = idx.length / 3;
  if (nt <= size * 1.5) return [idx];
  const C = new Float32Array(nt * 3),
    ids = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) {
    ids[t] = t;
    const a = idx[t * 3] * 8,
      b = idx[t * 3 + 1] * 8,
      c = idx[t * 3 + 2] * 8;
    for (let k = 0; k < 3; k++) C[t * 3 + k] = f[a + k] + f[b + k] + f[c + k];
  }
  const out = [];
  const rec = (list) => {
    if (list.length <= size * 1.5) {
      list.sort();
      const I = new Uint32Array(list.length * 3);
      for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) I[i * 3 + k] = idx[list[i] * 3 + k];
      out.push(I);
      return;
    }
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const t of list)
      for (let k = 0; k < 3; k++) {
        const x = C[t * 3 + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
    const e = [0, 1, 2].map((k) => hi[k] - lo[k]),
      ax = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2;
    const arr = Array.from(list).sort((a, b) => C[a * 3 + ax] - C[b * 3 + ax] || a - b),
      mid = arr.length >> 1;
    rec(Uint32Array.from(arr.slice(0, mid)));
    rec(Uint32Array.from(arr.slice(mid)));
  };
  rec(ids);
  return out;
}

export function densifyGeo(g, o = {}) {
  const r = densifyBuffer(g.b.subarray(0, g.nv * 32), g.idx.subarray(0, g.ni), STATION_LAYOUT, {
    maxTriangles: 1e6,
    ...o,
  });
  const out = geoFrom(r.buffer, r.indices, r.vertexCount);
  if (o.bakeCavity) {
    const c = cavity(r.dense, typeof o.bakeCavity === 'object' ? o.bakeCavity : {});
    for (let v = 0; v < out.nv; v++) {
      const q = v * 32;
      out.b[q + 31] = Math.round(out.b[q + 31] * c[v]);
      out.b[q + 27] = Math.max(out.b[q + 27], Math.round((1 - c[v]) * 255));
    }
  }
  return out;
}
