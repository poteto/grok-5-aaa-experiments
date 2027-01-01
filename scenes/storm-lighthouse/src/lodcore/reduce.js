import {
  buildHierarchy,
  buildLadder,
  THRESHOLDS,
  pack,
  unpack,
  weld,
  splitPoints,
  mergeHierarchies,
} from './kit/lod.js';
import { meshFromBuffer, creaseBuffer } from './kit/layout.js';
import { simplifyLevels } from './host/simplify.js';
import { decodeStation } from './host/format.js';
import { thinStatic, thinInstanced } from './thin.js';

const POS = { arrayStride: 32, attributes: [{ offset: 0, format: 'float32x3', role: 'position' }] };

export function classes(b, nv, idx) {
  let mixed = 0,
    seen = 0;
  for (let t = 0, st = Math.max(1, (idx.length / 3 / 4000) | 0) * 3; t < idx.length; t += st) {
    const a = b[idx[t] * 32 + 25];
    seen++;
    if (a !== b[idx[t + 1] * 32 + 25] || a !== b[idx[t + 2] * 32 + 25]) mixed++;
  }
  const ids = mixed <= seen * 0.01,
    c = new Int32Array(nv);
  for (let v = 0; v < nv; v++) c[v] = (b[v * 32 + 24] & 63) | (ids ? b[v * 32 + 25] << 8 : 0);
  return c;
}

export const SHADING = Object.freeze({ vertex: THRESHOLDS.vertex, vertexDark: 0.5, map: THRESHOLDS.map });

export function ladderFor(errors, k) {
  const L = errors.slice();
  while (k > 0 && L[0] > errors[0] * k * 1.01 && L[0] > 1e-5) L.unshift(L[0] / 2);
  return L;
}

function seamsOf(b, nv, idx, tol) {
  const c = classes(b, nv, idx),
    U = new Uint32Array(b.buffer, b.byteOffset, nv * 8),
    W = weld({ positions: new Float32Array(b.buffer, b.byteOffset, nv * 8), stride: 8, indices: idx });
  const out = new Int32Array(nv),
    head = new Int32Array(W.count).fill(-1),
    next = new Int32Array(nv),
    seen = new Uint8Array(nv);
  const same = (u, v) => {
    if (c[u] !== c[v]) return false;
    const p = u * 32,
      q = v * 32,
      raw = b[p + 24],
      m = raw & 31;
    if (b[p + 15] !== b[q + 15]) return false;
    if ((raw & 32 || m === 7 || m === 14) && (U[u * 8 + 4] !== U[v * 8 + 4] || U[u * 8 + 5] !== U[v * 8 + 5]))
      return false;
    for (let k = 25; k < 32; k++) if (Math.abs(b[p + k] - b[q + k]) > tol) return false;
    return true;
  };
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (seen[v]) continue;
    seen[v] = 1;
    const w = W.id[v];
    let r = head[w];
    while (r >= 0 && !same(r, v)) {
      r = next[r];
    }
    if (r < 0) {
      next[v] = head[w];
      head[w] = r = v;
    }
    out[v] = r;
  }
  return out;
}

const CREASE = {
  arrayStride: 32,
  attributes: [
    { offset: 0, format: 'float32x3', role: 'position' },
    { offset: 12, format: 'snorm8x4', role: 'normal' },
  ],
};

export function creaseMesh(b, nv, idx, o = {}) {
  if (typeof o === 'number') o = { angle: o };
  else if (o === true || !o) o = {};
  const r = creaseBuffer(b, idx, CREASE, {
    vertexCount: nv,
    angle: o.angle ?? 40,
    merge: !!o.merge,
    maxCopies: o.maxCopies,
    weldTolerance: o.weldTolerance,
    separate: o.merge ? seamsOf(b, nv, idx, o.tolerance ?? 8) : undefined,
  });
  return { buf: r.buffer, nv: r.vertexCount, idx: r.indices };
}

function hostReducer(D, ladder, o, pin) {
  const map = new Int32Array(D.nv).fill(-1),
    na = D.na;
  return (I, target, locked, e0) => {
    const nt = I.length / 3,
      levels = ladder.filter((e) => e >= e0);
    if (!levels.length) return { idx: I, err: 0 };
    const used = new Int32Array(I.length),
      L = new Uint32Array(I.length);
    let n = 0;
    for (let i = 0; i < I.length; i++) {
      const v = I[i];
      let l = map[v];
      if (l < 0) {
        l = map[v] = n;
        used[n++] = v;
      }
      L[i] = l;
    }
    const pos = new Float32Array(n * 3),
      nrm = new Float32Array(n * 3),
      attr = new Float32Array(n * na),
      cls = new Int32Array(n),
      shade = new Float32Array(n),
      lock = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const v = used[i];
      map[v] = -1;
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] = D.pos[v * 3 + k];
        nrm[i * 3 + k] = D.nrm[v * 3 + k];
      }
      for (let k = 0; k < na; k++) attr[i * na + k] = D.attr[v * na + k];
      cls[i] = D.cls[v];
      shade[i] = D.shade[v];
      lock[i] = locked(v) ? 1 : 0;
    }
    const enough = (c) => c <= nt * 0.65;
    const res = simplifyLevels(
      { nv: n, pos, nrm, attr, na, cls, shade, idx: L },
      { ...o, levels, lock, accept: (c, l) => enough(c) || l === levels.length - 1, stop: enough },
    );
    const r = res[res.length - 1];
    if (!r) return { idx: I, err: 0 };
    for (let i = 0; i < r.idx.length; i++) r.idx[i] = used[r.idx[i]];
    return { idx: r.idx, err: r.error };
  };
}

export function finer(L) {
  const o = [];
  L.forEach((e, i) => {
    if (i && e / L[i - 1] > 1.7) o.push(Math.sqrt(e * L[i - 1]));
    o.push(e);
  });
  return o;
}

export function runJob(job) {
  if (job.kind === 'thin')
    return {
      thin: job.inst
        ? thinInstanced(job.bytes, job.nv, job.idx, job.inst, job.opts)
        : thinStatic(job.bytes, job.nv, job.idx, job.opts),
    };
  const r = reduceJob(job);
  if (job.remap) {
    const M = job.remap,
      fix = (I) => {
        for (let i = 0; i < I.length; i++) I[i] = M[I[i]];
      };
    if (r.tree) {
      const h = unpack(r.tree);
      fix(h.indices);
      r.tree = pack(h);
    } else for (const l of r.chain) fix(l.idx);
  }
  return r;
}
function reduceJob(job) {
  const b = job.bytes,
    mesh = meshFromBuffer(b, job.idx, POS, job.nv),
    ladder = job.errors;
  if (job.reducer !== 'kit') {
    const D = decodeStation(b, job.nv, job.idx);
    if (job.kind === 'tree')
      return {
        tree: pack(
          buildHierarchy(mesh, {
            ...(job.opts || {}),
            reducer: hostReducer(D, finer(ladder), job.simplify || {}, job.pin),
          }),
        ),
      };
    let last = job.idx.length / 3,
      prev = 0;
    const res = simplifyLevels(
      { ...D, idx: job.idx },
      {
        ...(job.simplify || {}),
        levels: ladder,
        lock: job.pin || null,
        accept: (n) => {
          if (n > last * 0.7 || n === 0) return false;
          last = n;
          return true;
        },
      },
    );
    return { chain: res.filter(Boolean).map((r) => ({ error: (prev = Math.max(prev, r.error, 1e-6)), idx: r.idx })) };
  }
  const o = { dropSmall: 0.5, ladder, ...(job.opts || {}), separate: classes(b, job.nv, job.idx) };
  if (job.kind === 'tree') return { tree: pack(buildHierarchy(mesh, o)) };
  return { chain: buildLadder(mesh, ladder, o).map((l) => ({ error: Math.max(l.error, 1e-6), idx: l.indices })) };
}

export function splitJob(job, size, outside) {
  const nt = job.idx.length / 3,
    F = new Float32Array(job.bytes.buffer, job.bytes.byteOffset, job.nv * 8),
    U = new Uint32Array(F.buffer, F.byteOffset, job.nv * 8);
  const many = nt > size * 1.5;
  if (!many && !outside) return [job];
  let parts = [job.idx];
  if (many) {
    const C = new Float32Array(nt * 3),
      I = job.idx;
    for (let t = 0; t < nt; t++) {
      const a = I[t * 3] * 8,
        b = I[t * 3 + 1] * 8,
        c = I[t * 3 + 2] * 8;
      for (let k = 0; k < 3; k++) C[t * 3 + k] = (F[a + k] + F[b + k] + F[c + k]) / 3;
    }
    const { order, cuts } = splitPoints(C, nt, size);
    parts = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const o = order.slice(cuts[i], cuts[i + 1]).sort(),
        P = new Uint32Array(o.length * 3);
      for (let j = 0; j < o.length; j++) {
        const t = o[j] * 3;
        P[j * 3] = I[t];
        P[j * 3 + 1] = I[t + 1];
        P[j * 3 + 2] = I[t + 2];
      }
      parts.push(P);
    }
  }
  const W = weld({ positions: F, stride: 8, indices: job.idx }),
    own = new Int32Array(W.count).fill(-1),
    pin = new Uint8Array(W.count);
  const mark = (I, g) => {
    for (let i = 0; i < I.length; i++) {
      const w = W.id[I[i]];
      if (own[w] < 0) own[w] = g;
      else if (own[w] !== g) pin[w] = 1;
    }
  };
  parts.forEach(mark);
  if (outside) mark(outside, parts.length);
  const map = new Int32Array(job.nv).fill(-1);
  return parts.map((I) => {
    const used = new Uint32Array(Math.min(job.nv, I.length)),
      L = new Uint32Array(I.length);
    let n = 0;
    for (let i = 0; i < I.length; i++) {
      const v = I[i];
      let l = map[v];
      if (l < 0) {
        l = map[v] = n;
        used[n++] = v;
      }
      L[i] = l;
    }
    const D = new Uint32Array(n * 8),
      P = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const v = used[i];
      map[v] = -1;
      P[i] = pin[W.id[v]];
      for (let k = 0; k < 8; k++) D[i * 8 + k] = U[v * 8 + k];
    }
    return { ...job, bytes: new Uint8Array(D.buffer), nv: n, idx: L, pin: P, remap: used.slice(0, n) };
  });
}
export function joinTrees(results) {
  for (const r of results) if (r.error) throw new Error(r.error);
  return mergeHierarchies(results.map((r) => unpack(r.tree)));
}

export async function prebuild(bytes, idx, { errors, shading, reducer = 'hybrid', workers, part = 250000 } = {}) {
  errors ||= ladderFor([0.01, 0.02, 0.04, 0.08, 0.16, 0.32, 0.8], SHADING[shading] || 1);
  const b =
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength);
  const job = {
    kind: 'tree',
    reducer,
    bytes: b,
    nv: Math.floor(b.byteLength / 32),
    idx: Uint32Array.from(idx),
    errors,
    opts: {},
  };
  const jobs = reducer === 'kit' ? [job] : splitJob(job, part);
  return pack(joinTrees(await runJobs(jobs, workers)));
}

export async function runJobs(jobs, workers) {
  if (!jobs.length) return [];
  const res = new Array(jobs.length),
    order = jobs.map((_, i) => i).sort((a, b) => jobs[b].idx.length - jobs[a].idx.length);
  const total = jobs.reduce((s, j) => s + (j.idx.length / 3) * (j.inst ? Math.min(200, j.inst.length / 16) : 1), 0);
  const n = Math.min(
    jobs.length,
    workers ?? Math.max(1, Math.min(6, (globalThis.navigator?.hardwareConcurrency || 4) - 1)),
  );
  const safe = (j) => {
    try {
      return runJob(j);
    } catch (e) {
      return { error: String((e && e.message) || e) };
    }
  };
  if (typeof Worker !== 'undefined' && n > 0 && total > 20000 && workers !== 0) {
    const pool = [];
    try {
      for (let i = 0; i < n; i++) pool.push(new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
      let cur = 0;
      await Promise.all(
        pool.map(
          (w) =>
            new Promise((ok, no) => {
              const feed = () => {
                if (cur >= order.length) return ok();
                const ids = [];
                let load = 0;
                while (cur < order.length && load < 60000) {
                  ids.push(order[cur]);
                  load += jobs[order[cur++]].idx.length;
                }
                w.onmessage = (e) => {
                  e.data.forEach((r, k) => (res[ids[k]] = r));
                  feed();
                };
                w.postMessage(ids.map((i) => jobs[i]));
              };
              w.onerror = (e) => {
                e.preventDefault?.();
                no(new Error(e.message || 'worker failed'));
              };
              feed();
            }),
        ),
      );
      return res;
    } catch (e) {
      console.warn('[lodcore] workers failed, reducing on the main thread:', e.message);
    } finally {
      pool.forEach((w) => w.terminate());
    }
  }
  for (let i = 0; i < jobs.length; i++) if (!res[i]) res[i] = safe(jobs[i]);
  return res;
}
