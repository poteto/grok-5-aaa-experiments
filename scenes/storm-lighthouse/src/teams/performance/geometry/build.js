import { simplifyLevels } from './simplify.js';
import { DECODERS } from './format.js';

export const BUILD_DEFAULTS = {
  errors: [0.006, 0.012, 0.024, 0.048, 0.096, 0.2, 0.4],
  chunk: 32000,
  minTris: 32,
  keepRatio: 0.62,
  stitch: 0.004,
  simplify: {},
};

export const instScale = (m, o) =>
  Math.max(
    Math.hypot(m[o], m[o + 4], m[o + 8]),
    Math.hypot(m[o + 1], m[o + 5], m[o + 9]),
    Math.hypot(m[o + 2], m[o + 6], m[o + 10]),
  );

function subjob(mesh, src, scale, lockOf, O, errors) {
  const map = (mesh._map ||= new Int32Array(mesh.nv).fill(-1)),
    used = new Int32Array(Math.min(mesh.nv, src.length)),
    idx = new Uint32Array(src.length);
  let nu = 0;
  for (let i = 0; i < src.length; i++) {
    const v = src[i];
    let l = map[v];
    if (l < 0) {
      l = map[v] = nu;
      used[nu++] = v;
    }
    idx[i] = l;
  }
  const w = DECODERS[mesh.format].stride / 4,
    D = new Uint32Array(nu * w),
    S = new Uint32Array(mesh.bytes.buffer, mesh.bytes.byteOffset, mesh.nv * w),
    lock = new Uint8Array(nu);
  for (let i = 0; i < nu; i++) {
    const v = used[i];
    map[v] = -1;
    for (let k = 0; k < w; k++) D[i * w + k] = S[v * w + k];
    lock[i] = lockOf[v];
  }
  return {
    bytes: new Uint8Array(D.buffer),
    nv: nu,
    idx,
    scale,
    lock,
    format: mesh.format,
    base: used.slice(0, nu),
    offset: mesh.offset || 0,
    opts: { ...O, errors },
  };
}

export function runJob(job) {
  const O = job.opts,
    d = DECODERS[job.format](job.bytes, job.nv, job.idx);
  const P = d.pos,
    I = job.idx;
  d.idx = I;
  if (!O.errors.length) return [];
  const inv = 1 / job.scale;
  let last = I.length / 3,
    area = 0;
  const step = Math.max(1, (I.length / 3 / 2000) | 0);
  for (let t = 0; t < I.length; t += step * 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * step;
  }
  const edge = Math.sqrt((Math.max(area, 1e-12) / (I.length / 3)) * 2);
  const lv = O.errors.map((e) => e * inv).filter((e) => e > edge * 0.015);
  if (!lv.length) return [];
  const res = simplifyLevels(d, {
    ...O.simplify,
    levels: lv,
    lock: job.lock,
    stitch: O.stitch * inv,
    accept: (n) => {
      if (n > last * O.keepRatio || n === 0) return false;
      last = n;
      return true;
    },
  });
  const out = [],
    off = job.offset || 0;
  let prev = 0;
  for (const r of res) {
    if (!r) continue;
    for (let i = 0; i < r.idx.length; i++) r.idx[i] = (job.base ? job.base[r.idx[i]] : r.idx[i]) + off;
    prev = Math.max(prev, r.error, 1e-6);
    out.push({ error: prev, idx: r.idx });
  }
  return out;
}

function partition(P, idx, nt, size) {
  const C = new Float32Array(nt * 3),
    ids = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) {
    ids[t] = t;
    const a = idx[t * 3] * 3,
      b = idx[t * 3 + 1] * 3,
      c = idx[t * 3 + 2] * 3;
    for (let k = 0; k < 3; k++) C[t * 3 + k] = (P[a + k] + P[b + k] + P[c + k]) / 3;
  }
  const groups = [];
  const rec = (s, e) => {
    const n = e - s;
    if (n <= size * 1.4) {
      groups.push(ids.subarray(s, e).sort());
      return;
    }
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = s; i < e; i++) {
      const o = ids[i] * 3,
        x = C[o],
        y = C[o + 1],
        z = C[o + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const ex = x1 - x0,
      ey = y1 - y0,
      ez = z1 - z0,
      ax = ex >= ey && ex >= ez ? 0 : ez >= ey ? 2 : 1;
    const parts = Math.ceil(n / size),
      mid = s + Math.round((n * Math.max(1, parts >> 1)) / parts);
    select(ids, C, ax, s, e - 1, mid);
    rec(s, mid);
    rec(mid, e);
  };
  rec(0, nt);
  return groups;
}
function select(ids, C, ax, l, r, k) {
  for (let guard = 0; l < r; guard++) {
    if (guard > 200) {
      ids.subarray(l, r + 1).sort((a, b) => C[a * 3 + ax] - C[b * 3 + ax]);
      return;
    }
    const piv = C[ids[(l + r) >> 1] * 3 + ax];
    let i = l,
      j = r;
    while (i <= j) {
      while (C[ids[i] * 3 + ax] < piv) i++;
      while (C[ids[j] * 3 + ax] > piv) j--;
      if (i <= j) {
        const t = ids[i];
        ids[i++] = ids[j];
        ids[j--] = t;
      }
    }
    if (k <= j) r = j;
    else if (k >= i) l = i;
    else return;
  }
}
function canonical(P, nv) {
  let hs = 64;
  while (hs < nv * 2) hs <<= 1;
  const tab = new Int32Array(hs).fill(-1),
    mask = hs - 1,
    bits = new Int32Array(P.buffer, P.byteOffset, P.length),
    canon = new Int32Array(nv);
  for (let v = 0; v < nv; v++) {
    const o = v * 3;
    let h =
      Math.imul(P[o] === 0 ? 0 : bits[o], 73856093) ^
      Math.imul(P[o + 1] === 0 ? 0 : bits[o + 1], 19349663) ^
      Math.imul(P[o + 2] === 0 ? 0 : bits[o + 2], 83492791);
    h = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const r = tab[h];
      if (r < 0) {
        tab[h] = v;
        canon[v] = v;
        break;
      }
      if (P[r * 3] === P[o] && P[r * 3 + 1] === P[o + 1] && P[r * 3 + 2] === P[o + 2]) {
        canon[v] = r;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  return canon;
}
function bounds(P, idx) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity],
    n = idx ? idx.length : P.length / 3;
  for (let i = 0; i < n; i++) {
    const o = (idx ? idx[i] : i) * 3;
    for (let a = 0; a < 3; a++) {
      const x = P[o + a];
      if (x < lo[a]) lo[a] = x;
      if (x > hi[a]) hi[a] = x;
    }
  }
  return { lo, hi };
}

function seams(lists, canon, nv) {
  const own = new Int32Array(nv).fill(-1),
    lock = new Uint8Array(nv);
  lists.forEach((L, g) => {
    for (let i = 0; i < L.length; i++) {
      const c = canon[L[i]];
      if (own[c] < 0) own[c] = g;
      else if (own[c] !== g) lock[c] = 1;
    }
  });
  for (let v = 0; v < nv; v++) lock[v] = lock[canon[v]];
  return lock;
}
async function serial(jobs) {
  const r = [];
  for (let i = 0; i < jobs.length; i++) {
    r.push(runJob(jobs[i]));
    if (globalThis.document && i % 8 === 7) await new Promise((f) => setTimeout(f, 0));
  }
  return r;
}

export async function buildPlan(meshes, options = {}, exec = serial) {
  const O = { ...BUILD_DEFAULTS, ...options, simplify: { ...(options.simplify || {}) } };
  const run = (jobs) => (jobs.length ? exec(jobs) : Promise.resolve([]));
  const jobs = [],
    owners = [],
    items = [];
  for (const mesh of meshes) {
    mesh.format ||= 'station';
    const nt = (mesh.idx.length / 3) | 0;
    if (!nt) continue;
    const stride = mesh.stride || 16,
      n = mesh.inst ? mesh.inst.length / stride : 1,
      off = mesh.offset || 0;
    const idx = mesh.idx.subarray(0, nt * 3);
    let scale = 1;
    if (mesh.inst) {
      scale = 0;
      for (let i = 0; i < n; i++) scale += instScale(mesh.inst, i * stride);
      scale = scale / n || 1;
    }
    const simplify = !mesh.fixed && nt >= O.minTris;
    const P = DECODERS[mesh.format].positions(mesh.bytes, mesh.nv);
    const up = (src) => {
      const I = new Uint32Array(src.length);
      for (let i = 0; i < src.length; i++) I[i] = src[i] + off;
      return I;
    };
    if (!mesh.noChunk && nt > O.chunk * 1.5 && n === 1) {
      const lists = partition(P, idx, nt, O.chunk).map((g) => {
        const L = new Uint32Array(g.length * 3);
        for (let i = 0; i < g.length; i++) for (let k = 0; k < 3; k++) L[i * 3 + k] = idx[g[i] * 3 + k];
        return L;
      });
      const canon = canonical(P, mesh.nv),
        lock = seams(lists, canon, mesh.nv);
      for (const L of lists) {
        const it = { mesh, ...bounds(P, L), levels: [{ error: 0, idx: up(L) }] };
        items.push(it);
        if (simplify) {
          jobs.push(subjob(mesh, L, scale, lock, O, O.errors));
          owners.push(it);
        }
      }
    } else {
      const it = { mesh, ...bounds(P, null), levels: [{ error: 0, idx: up(idx), shared: mesh.shared }] };
      items.push(it);
      if (simplify) {
        jobs.push({
          bytes: mesh.bytes.slice(),
          nv: mesh.nv,
          idx: idx.slice(),
          scale,
          lock: null,
          format: mesh.format,
          base: null,
          offset: off,
          opts: O,
        });
        owners.push(it);
      }
    }
  }
  (await run(jobs)).forEach((r, i) => owners[i].levels.push(...r));
  for (const m of meshes) delete m._map;
  return { items, options: O };
}
