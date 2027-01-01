import { generate, skeleton, kindOf } from '../gen/gen.js';
import * as K from '../../lod/build.js';
import { heroPath } from '../../lod/paths.js';
import * as TRUNK from './trunk.js';
import * as DEAD from './dead.js';
import * as CROWN from './crown.js';
import { heroHierarchy } from '../../lod/attrs.js';

export const partOf = (kind) => (/log|snag|tangle/.test(kind) ? 'dead' : 'trunk');
const SRC = { trunk: TRUNK, dead: DEAD };
export const any = () => !!(TRUNK.on || DEAD.on || CROWN.on);

const FIELDS = [
  ['positions', 3],
  ['normals', 3],
  ['albedo', 3],
  ['roughness', 1],
  ['ao', 1],
  ['material', 1, 1],
  ['uvs', 2],
  ['aux', 4],
  ['base', 3],
  ['sway', 1],
  ['dscale', 1],
];
const GFIELDS = [
  ['D', 3],
  ['N2', 3],
  ['mode', 1, 1],
  ['B', 8],
  ['G', 2],
];

export function refine(g, opts = {}, info = {}) {
  const nv0 = g.positions.length / 3,
    I = g.indices;
  let take = I,
    rest = null;
  if (opts.only) {
    const ok = new Uint8Array(nv0);
    for (let i = 0; i < nv0; i++) ok[i] = opts.only(i) ? 1 : 0;
    const A = new Uint32Array(I.length),
      B = new Uint32Array(I.length);
    let a = 0,
      b = 0;
    for (let t = 0; t < I.length; t += 3) {
      if (ok[I[t]] && ok[I[t + 1]] && ok[I[t + 2]]) {
        A[a++] = I[t];
        A[a++] = I[t + 1];
        A[a++] = I[t + 2];
      } else {
        B[b++] = I[t];
        B[b++] = I[t + 1];
        B[b++] = I[t + 2];
      }
    }
    take = A.subarray(0, a);
    rest = B.subarray(0, b);
    if (!a) return g;
  }
  const d = K.densify(
    { positions: g.positions, normals: g.normals, indices: take },
    { pinBorder: !!rest?.length, ...opts },
  );
  const out = { ...g, dense: d };
  for (const [k, n, near] of FIELDS)
    if (g[k] && k !== 'positions' && k !== 'normals') out[k] = K.interpolate(d, g[k], n, n, 0, !!near);
  out.positions = d.positions;
  out.normals = d.normals;
  if (rest?.length) {
    out.indices = new Uint32Array(d.indices.length + rest.length);
    out.indices.set(d.indices);
    out.indices.set(rest, d.indices.length);
  } else out.indices = d.indices;
  const nv = out.positions.length / 3;
  if (g.grown) {
    const Q = {};
    for (const [k, n, near] of GFIELDS) Q[k] = K.interpolate(d, g.grown[k], n, n, 0, !!near);
    const kb = opts.keepBroad ?? 0;
    for (let i = 0; i < nv; i++) {
      if (rest?.length && !(d.edge[i] > 0)) continue;
      const x = out.normals[i * 3] * (1 - kb) + Q.N2[i * 3] * kb,
        y = out.normals[i * 3 + 1] * (1 - kb) + Q.N2[i * 3 + 1] * kb,
        z = out.normals[i * 3 + 2] * (1 - kb) + Q.N2[i * 3 + 2] * kb,
        l = Math.hypot(x, y, z) || 1;
      Q.N2[i * 3] = x / l;
      Q.N2[i * 3 + 1] = y / l;
      Q.N2[i * 3 + 2] = z / l;
    }
    out.grown = Q;
  }
  if (opts.cavity) {
    const c = K.cavity(d, opts.cavity);
    for (let i = 0; i < nv; i++) if (d.edge[i] > 0) out.ao[i] *= c[i];
  }
  if (opts.shade && out.grown && info.sun) bakeShade(out, info.sun, opts.shade);
  return out;
}

export function bakeShade(g, sun, o = {}) {
  const s = K.sunBake(g.positions, g.normals, g.indices, sun, o),
    k = o.strength ?? 1;
  for (let i = 0; i < s.length; i++) g.grown.B[i * 8 + 7] = (1 - s[i]) * k;
  return g;
}

export function append(g, m) {
  const n0 = g.positions.length / 3,
    n1 = m.positions.length / 3,
    like = m.like;
  const cat = (a, b, n) => {
    const o = new a.constructor((n0 + n1) * n);
    o.set(a.subarray(0, n0 * n));
    if (b) o.set(b, n0 * n);
    else
      for (let i = 0; i < n1; i++) {
        const s = (like ? like[i] : 0) * n;
        for (let k = 0; k < n; k++) o[(n0 + i) * n + k] = a[s + k];
      }
    return o;
  };
  const out = { ...g };
  for (const [k, n] of FIELDS) out[k] = cat(g[k], m[k] || (k === 'base' ? m.albedo : null), n);
  if (g.grown) {
    out.grown = {};
    for (const [k, n] of GFIELDS) out.grown[k] = cat(g.grown[k], m.grown?.[k] || (k === 'N2' ? m.normals : null), n);
    if (!m.grown?.mode) out.grown.mode.fill(0, n0);
    if (!m.grown?.D) out.grown.D.fill(0, n0 * 3);
  }
  out.indices = new Uint32Array(g.indices.length + m.indices.length);
  out.indices.set(g.indices);
  for (let i = 0; i < m.indices.length; i++) out.indices[g.indices.length + i] = m.indices[i] + n0;
  return out;
}

export function filter(g, keep) {
  const I = g.indices,
    o = new Uint32Array(I.length);
  let n = 0;
  for (let t = 0; t < I.length; t += 3)
    if (keep(I[t], I[t + 1], I[t + 2], t)) {
      o[n++] = I[t];
      o[n++] = I[t + 1];
      o[n++] = I[t + 2];
    }
  return { ...g, indices: o.slice(0, n) };
}

function clean(g) {
  const nv = g.positions.length / 3;
  if (g.grown) {
    const n0 = g.grown.mode.length;
    if (n0 < nv) {
      const Q = {};
      for (const [k, n] of GFIELDS) {
        Q[k] = new g.grown[k].constructor(nv * n);
        Q[k].set(g.grown[k]);
      }
      Q.N2.set(g.normals.subarray(n0 * 3), n0 * 3);
      g = { ...g, grown: Q };
    }
    const M = g.grown.mode;
    g = filter(g, (a) => !(M[a] > 0));
  }
  return g;
}

const loaded = {};
export async function preload(job) {
  const bk = [];
  for (const [k, S] of [
    ['trunk', TRUNK],
    ['dead', DEAD],
    ['crown', CROWN],
  ]) {
    const B = S.on && S.baked && !globalThis.__lodBaking ? S.baked : null;
    if (B && job && (k === 'crown' || k === partOf(job.kind)))
      bk.push(Promise.resolve(B.load(job, S)).catch((e) => console.warn('[rlod] baked ' + k + ': ' + e)));
    if (S.on && S.preload && !loaded[k] && !(B && B.complete)) loaded[k] = S.preload(K);
  }
  await Promise.all([...Object.values(loaded), ...bk]);
}

export function buildDense(job, opts, base, pack) {
  const part = partOf(job.kind),
    S = SRC[part],
    seat = job.seat,
    t0 = Date.now();
  const toLocal = (x, y, z) => {
    const dx = (x - seat.x) / seat.s,
      dz = (z - seat.z) / seat.s;
    return [dx * seat.c + dz * seat.sn, (y - seat.y) / seat.s, -dx * seat.sn + dz * seat.c];
  };
  const dirL = (d) => [d[0] * seat.c + d[2] * seat.sn, d[1], -d[0] * seat.sn + d[2] * seat.c];
  const HP = heroPath(job, base, job.lodx?.mpp ?? job.px, S.on || CROWN.on);
  const views = HP.views.map((v) => ({
    eye: toLocal(...v.eye),
    fwd: dirL(v.fwd),
    right: dirL(v.right),
    up: dirL(v.up),
    tx: v.tx,
    ty: v.ty,
    id: v.id,
  }));
  const info = {
    kind: job.kind,
    form: job.form || '',
    seed: job.seed,
    part,
    job,
    opts,
    sun: job.sun,
    face: job.face,
    top: job.top,
    scale: seat.s,
    views,
    mpp: HP.mpp,
    filmMpp: job.lodx?.mpp ?? job.px,
    seen: (g, o) => HP.seen(g, o, views),
    foot: K.footprint(views),
    skeleton: skeleton(kindOf(job.kind), job.seed, job.form),
    budget: K.BUDGET[part],
    generate: (o) => generate(job.kind, job.seed, 0, { ...opts, keepAxes: true, ...o }),
    refine: (g, o) => refine(g, o, info),
    append,
    filter,
    clean,
    bakeShade: (g, o) => bakeShade(g, job.sun, o),
    kit: K,
  };
  info.key = `${job.kind}-${job.form || 'plain'}-${job.seed}`;
  const bakedOf = (M) => (M.on && M.baked && !globalThis.__lodBaking ? M.baked.take(job, info, base) : undefined);
  let res = bakedOf(S);
  if (res === undefined && ((res = null), S.on && S.source && (!S.wants || S.wants(info)))) {
    const g0 = clean(generate(job.kind, job.seed, 0, { ...opts, keepAxes: true, ...(S.genOpts?.(info) || {}) }));
    let g = S.source(g0, info);
    if (g) {
      g = clean({ ...g, lod: 0, twigs: new Float32Array(0), sprays: null, load1: null, sunVis: null });
      const p = pack(g, { ...seat, bands: [], cell: 0 });
      const h = heroHierarchy(g, p, S.hierarchy, info);
      res = {
        part,
        vb: p.vb,
        xb: p.xb,
        nv: p.nv,
        lo: p.lo,
        hi: p.hi,
        h: {
          count: h.count,
          data: h.data,
          indices: h.indices,
          level: h.level,
          sourceTriangles: h.sourceTriangles,
          near: h.near,
          levels: h.levels,
        },
        base: base.indices.length / 3,
        ms: Date.now() - t0,
      };
    }
  }
  let crown = bakedOf(CROWN);
  if (crown === undefined && ((crown = null), CROWN.on && CROWN.source && (!CROWN.wants || CROWN.wants(info)))) {
    const c = CROWN.source({ ...base }, info);
    if (c) {
      const p = pack({ ...base, ...c, indices: new Uint32Array(0) }, seat);
      crown = { tb: p.tb, nt: p.nt, ns: p.ns, chunks: p.chunks, err: c.err ?? 0.01, lo: p.lo, hi: p.hi };
    }
  }
  return res || crown ? { solid: res, crown } : null;
}
export const denseTransfers = (d) =>
  !d
    ? []
    : [
        ...(d.solid
          ? [
              d.solid.vb,
              ...(d.solid.xb ? [d.solid.xb] : []),
              d.solid.h.data.buffer,
              d.solid.h.indices.buffer,
              d.solid.h.level.buffer,
            ]
          : []),
        ...(d.crown ? [d.crown.tb] : []),
      ];
