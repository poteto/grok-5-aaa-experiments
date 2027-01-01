//
const nz = (a) => {
  const l = Math.hypot(...a);
  return a.map((v) => v / l);
};
const az = (deg, dip) => {
  const a = (deg * Math.PI) / 180,
    d = ((90 - dip) * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(d), Math.sin(d), Math.sin(a) * Math.cos(d)];
};
export const GEO = {
  sun: nz([-0.649, 0.242, 0.721]),
  J1: az(100, 82),
  J2: az(22, 80),
  J3: az(150, 24),
  spacing: { J1: [1.5, 9], J2: [2, 14], J3: [4, 20], sheet: [0.15, 1.2] },
};
export const PAL = {
  fresh: [0.3, 0.292, 0.275],
  body: [0.185, 0.181, 0.172],
  old: [0.125, 0.122, 0.116],
  warm: [0.235, 0.185, 0.13],
  rust: [0.19, 0.115, 0.065],
  streak: [0.052, 0.05, 0.048],
  lichen: [0.2, 0.205, 0.15],
  lichenDark: [0.06, 0.062, 0.055],
  lichenPale: [0.3, 0.31, 0.27],
  soil: [0.085, 0.068, 0.05],
  moss: [0.075, 0.085, 0.035],
  mean: 0.17,
};
export const enc = (v) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, v)) * 255)));
export const u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const T = {
  Float32Array,
  Uint8Array,
  Uint8ClampedArray: Uint8Array,
  Uint16Array,
  Int8Array,
  Int16Array,
  Uint32Array,
  Int32Array,
};
export function packSet(obj) {
  const blobs = [];
  let off = 0;
  const walk = (v) => {
    if (ArrayBuffer.isView(v)) {
      const o = { $t: v.constructor.name === 'Buffer' ? 'Uint8Array' : v.constructor.name, o: off, n: v.length };
      blobs.push([off, new Uint8Array(v.buffer, v.byteOffset, v.byteLength)]);
      off += (v.byteLength + 15) & ~15;
      return o;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const o = {};
      for (const k in v) if (v[k] !== undefined && typeof v[k] !== 'function') o[k] = walk(v[k]);
      return o;
    }
    return v;
  };
  const j = new TextEncoder().encode(JSON.stringify(walk(obj))),
    start = (8 + j.length + 15) & ~15;
  const out = new Uint8Array(start + off),
    dv = new DataView(out.buffer);
  dv.setUint32(0, 0x544e4c46, true);
  dv.setUint32(4, j.length, true);
  out.set(j, 8);
  for (const [o, b] of blobs) out.set(b, start + o);
  return out;
}
export const decoded = new WeakMap();
export function unpackSet(buf) {
  if (buf && decoded.has(buf)) return decoded.get(buf)();
  if (ArrayBuffer.isView(buf)) buf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x544e4c46) throw new Error('not a flint set');
  const jl = dv.getUint32(4, true),
    start = (8 + jl + 15) & ~15;
  const walk = (v) =>
    Array.isArray(v)
      ? v.map(walk)
      : v && typeof v === 'object'
        ? v.$t
          ? new (v.$t === 'Uint8ClampedArray' ? Uint8ClampedArray : T[v.$t] || Uint8Array)(buf, start + v.o, v.n)
          : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
        : v;
  return walk(JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))));
}
export function gridIndex(nu, nv, keep) {
  const o = new Uint32Array((nu - 1) * (nv - 1) * 6);
  let n = 0;
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      if (keep && !keep(i, j)) continue;
      const a = j * nu + i,
        b = a + 1,
        c = a + nu,
        d = c + 1;
      o[n++] = a;
      o[n++] = b;
      o[n++] = d;
      o[n++] = a;
      o[n++] = d;
      o[n++] = c;
    }
  return o.subarray(0, n);
}
export function meshNormals(pos, idx) {
  const N = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      b = idx[t + 1] * 3,
      c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2],
      vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      N[k] += x;
      N[k + 1] += y;
      N[k + 2] += z;
    }
  }
  for (let k = 0; k < N.length; k += 3) {
    const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1;
    N[k] /= l;
    N[k + 1] /= l;
    N[k + 2] /= l;
  }
  return N;
}
export const SEAM = {
  x: -90,
  y: -36,
  z0: 10,
  z1: 80,
  cutX: -89,
  cutY: -35,
  overlap: 3,
  band: 6,
  limit: 1.5, //
};
export const inSeam = (x, y, z) => x > SEAM.x && y > SEAM.y && z > SEAM.z0 && z < SEAM.z1;
export const seamDepth = (x, y, z) => Math.min(x - SEAM.x, y - SEAM.y, z - SEAM.z0, SEAM.z1 - z);
export const seamLimit = (x, y, z, free = 8) => {
  const d = Math.abs(Math.min(x - SEAM.x, y - SEAM.y));
  if (z < SEAM.z0 - SEAM.band || z > SEAM.z1 + SEAM.band) return free;
  const t = Math.min(1, Math.max(0, (d - SEAM.band) / SEAM.band));
  return Math.min(free, SEAM.limit + (free - SEAM.limit) * t * t * (3 - 2 * t));
};
export function bounds(pos) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3)
    for (let c = 0; c < 3; c++) {
      const v = pos[i + c];
      if (v < lo[c]) lo[c] = v;
      if (v > hi[c]) hi[c] = v;
    }
  return { lo, hi };
}
export function coverFromMeshes(pieces, { cell, heightAt, skirt = 1.5, maxCells = 600000 } = {}) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const P of pieces) {
    const b = bounds(P.pos);
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], b.lo[c]);
      hi[c] = Math.max(hi[c], b.hi[c]);
    }
  }
  if (!(hi[0] > lo[0]) || !(hi[2] > lo[2])) return null;
  const area = (hi[0] - lo[0]) * (hi[2] - lo[2]);
  cell = cell || Math.max(0.25, Math.ceil(Math.sqrt(area / maxCells) * 20) / 20);
  const x0 = Math.floor(lo[0] / cell) * cell,
    z0 = Math.floor(lo[2] / cell) * cell;
  const nx = Math.max(1, Math.ceil((hi[0] - x0) / cell)),
    nz = Math.max(1, Math.ceil((hi[2] - z0) / cell)),
    N = nx * nz;
  const top = new Float32Array(N).fill(-Infinity),
    low = new Float32Array(N).fill(Infinity),
    hit = new Uint8Array(N);
  const S = 2,
    inv = S / cell;
  for (const P of pieces) {
    const p = P.pos,
      I = P.idx;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ax = (p[a] - x0) * inv,
        az = (p[a + 2] - z0) * inv,
        ay = p[a + 1],
        bx = (p[b] - x0) * inv,
        bz = (p[b + 2] - z0) * inv,
        by = p[b + 1],
        cx = (p[c] - x0) * inv,
        cz = (p[c + 2] - z0) * inv,
        cy = p[c + 1];
      const ka = Math.min(nz - 1, (az / S) | 0) * nx + Math.min(nx - 1, (ax / S) | 0);
      if (ay > top[ka]) top[ka] = ay;
      if (ay < low[ka]) low[ka] = ay;
      const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(det) < 1e-9) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)),
        i1 = Math.min(nx * S - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
      const j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 0.5)),
        j1 = Math.min(nz * S - 1, Math.floor(Math.max(az, bz, cz) - 0.5));
      if (i0 > i1 || j0 > j1) continue;
      const id = 1 / det;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const qx = i + 0.5 - ax,
            qz = j + 0.5 - az;
          const u = (qx * (cz - az) - (cx - ax) * qz) * id,
            v = ((bx - ax) * qz - qx * (bz - az)) * id;
          if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
          const y = ay + u * (by - ay) + v * (cy - ay),
            k = (j >> 1) * nx + (i >> 1);
          if (y > top[k]) top[k] = y;
          if (y < low[k]) low[k] = y;
          hit[k] |= 1 << ((j & 1) * 2 + (i & 1));
        }
    }
  }
  for (let k = 0; k < N; k++) {
    if (hit[k] !== 15) {
      top[k] = low[k] = NaN;
      continue;
    }
  }
  if (heightAt) {
    let stack = [];
    const under = (k) => top[k] < heightAt(x0 + ((k % nx) + 0.5) * cell, z0 + (((k / nx) | 0) + 0.5) * cell) - 0.02;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        if (top[k] !== top[k]) continue;
        if (
          i === 0 ||
          j === 0 ||
          i === nx - 1 ||
          j === nz - 1 ||
          top[k - 1] !== top[k - 1] ||
          top[k + 1] !== top[k + 1] ||
          top[k - nx] !== top[k - nx] ||
          top[k + nx] !== top[k + nx]
        )
          if (under(k)) stack.push(k);
      }
    const gone = new Uint8Array(N);
    for (let d = 0; d < Math.ceil(skirt / cell) && stack.length; d++) {
      const next = [];
      for (const k of stack) {
        if (gone[k]) continue;
        gone[k] = 1;
        const i = k % nx;
        for (const e of [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx])
          if (e >= 0 && e < N && !gone[e] && top[e] === top[e] && under(e)) next.push(e);
      }
      stack = next;
    }
    for (let k = 0; k < N; k++) if (gone[k]) top[k] = low[k] = NaN;
  }
  return { x0, z0, cell, nx, nz, top, low };
}
export function simplify(P, cell) {
  const n = P.pos.length / 3,
    { lo } = bounds(P.pos),
    inv = 1 / cell;
  const map = new Map(),
    rep = new Int32Array(n),
    pick = [];
  const uvK = P.uv && P.atlas ? 64 : 0;
  for (let i = 0; i < n; i++) {
    const a = Math.floor((P.pos[i * 3] - lo[0]) * inv),
      b = Math.floor((P.pos[i * 3 + 1] - lo[1]) * inv),
      c = Math.floor((P.pos[i * 3 + 2] - lo[2]) * inv);
    let key = uvK ? ((a & 2047) * 2048 + (b & 2047)) * 2048 + (c & 2047) : (a * 65536 + b) * 65536 + c;
    if (uvK) key = key * 4096 + ((Math.floor(P.uv[i * 2] * uvK) & 63) * 64 + (Math.floor(P.uv[i * 2 + 1] * uvK) & 63));
    let r = map.get(key);
    if (r === undefined) {
      r = pick.length;
      map.set(key, r);
      pick.push(i);
    }
    rep[i] = r;
  }
  const out = new Uint32Array(P.idx.length);
  let m = 0;
  for (let t = 0; t < P.idx.length; t += 3) {
    const a = rep[P.idx[t]],
      b = rep[P.idx[t + 1]],
      c = rep[P.idx[t + 2]];
    if (a !== b && b !== c && a !== c) {
      out[m++] = a;
      out[m++] = b;
      out[m++] = c;
    }
  }
  const Q = { ...P, idx: out.slice(0, m), name: (P.name || 'piece') + '-lod' };
  for (const [k, s] of [
    ['pos', 3],
    ['nrm', 3],
    ['col', 4],
    ['lit', 4],
    ['aux', 4],
    ['bent', 4],
    ['uv', 2],
  ]) {
    const A = P[k];
    if (!A) continue;
    const B = new A.constructor(pick.length * s);
    for (let i = 0; i < pick.length; i++) for (let c = 0; c < s; c++) B[i * s + c] = A[pick[i] * s + c];
    Q[k] = B;
  }
  return Q;
}
export const PATCH_SUN = (() => {
  const a = (25 * Math.PI) / 180,
    e = (14 * Math.PI) / 180;
  return [-Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
})();
export const PATCH_LIGHT = { sunE: [3.65, 2.79, 1.87], sky: [0.25, 0.3, 0.4] };
export function isLocalSet(set) {
  if (set.local !== undefined) return !!set.local;
  if (set.cover && set.cover.top) return false;
  for (const P of set.pieces || []) {
    const b = bounds(P.pos);
    if (b.lo[0] < -20 || b.hi[0] > 20 || b.lo[1] < -6 || b.hi[1] > 24 || b.lo[2] < -12 || b.hi[2] > 12) return false;
  }
  return true;
}
