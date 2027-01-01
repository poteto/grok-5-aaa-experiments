import { foldGlass, foldTower, foldWalls } from './fold.js';
import { parse, machine, range, rewrite } from './prune.js';

const fr = Math.fround;
const N8 = Float32Array.from({ length: 256 }, (_, i) => i / 255);
const SUNLIT = new Set([4, 5, 6, 7, 8]);

export function tables(M, { pb, ob, bx, U, live }) {
  const v4 = (A, o) => [A[o], A[o + 1], A[o + 2], A[o + 3]];
  const cache = (f) => {
    const c = new Map();
    return {
      lazy: (i) => {
        let v = c.get(i);
        if (v === undefined) c.set(i, (v = f(i) ?? null));
        return v === null ? undefined : v;
      },
    };
  };
  const uv = (i) => (live.has(i) ? undefined : U[i]);
  const u4 = (o) => [uv(o), uv(o + 1), uv(o + 2), uv(o + 3)];
  return {
    bP: cache((i) =>
      i * 32 + 32 <= pb.length ? Array.from({ length: 8 }, (_, k) => v4(pb, i * 32 + k * 4)) : undefined,
    ),
    bO: cache((i) =>
      i * 64 + 64 <= ob.length
        ? Array.from({ length: 16 }, (_, k) => {
            if (SUNLIT.has(k)) return undefined;
            const v = v4(ob, i * 64 + k * 4);
            if (k === 14) v[0] = undefined;
            return v;
          })
        : undefined,
    ),
    bX: cache((i) => (i * 4 + 4 <= bx.length ? v4(bx, i * 4) : undefined)),
    bU: [u4(0), u4(4), u4(8), u4(12), u4(16), u4(20), u4(24), Array.from({ length: 8 }, (_, k) => u4(28 + k * 4))],
  };
}

function widen(lo, hi, U, F, v) {
  const w = v * 40,
    f = v * 10;
  let x;
  x = U[w + 28];
  if (x < lo[0]) lo[0] = x;
  if (x > hi[0]) hi[0] = x;
  x = U[w + 29];
  if (x < lo[1]) lo[1] = x;
  if (x > hi[1]) hi[1] = x;
  x = U[w + 30];
  if (x < lo[2]) lo[2] = x;
  if (x > hi[2]) hi[2] = x;
  x = U[w + 31];
  if (x < lo[3]) lo[3] = x;
  if (x > hi[3]) hi[3] = x;
  x = U[w + 32];
  if (x < lo[4]) lo[4] = x;
  if (x > hi[4]) hi[4] = x;
  x = U[w + 34];
  if (x < lo[5]) lo[5] = x;
  if (x > hi[5]) hi[5] = x;
  x = U[w + 35];
  if (x < lo[6]) lo[6] = x;
  if (x > hi[6]) hi[6] = x;
  x = F[f + 4];
  if (x < lo[7]) lo[7] = x;
  if (x > hi[7]) hi[7] = x;
  x = F[f + 5];
  if (x < lo[8]) lo[8] = x;
  if (x > hi[8]) hi[8] = x;
  x = F[f + 1];
  if (x < lo[9]) lo[9] = x;
  if (x > hi[9]) hi[9] = x;
}

let scratch = new Int32Array(0),
  stamp = 0;
export function records(vb, fine = false) {
  const U = new Uint8Array(vb),
    H = new Uint16Array(vb),
    W = new Uint32Array(vb),
    F = new Float32Array(vb);
  const map = new Map(),
    recs = [];
  if (scratch.length < vb.byteLength / 40) scratch = new Int32Array(vb.byteLength / 40);
  const seen = scratch;
  let last = null;
  const kb = (o, p, q, d) => {
    const x = U[o + d],
      y = U[p + d],
      z = U[q + d];
    return x === y && x === z ? x * 257 : (Math.min(x, y, z) >> 4) * 256 + 16 + (Math.max(x, y, z) >> 4);
  };
  const add = (a, b, c) => {
    const o = a * 40,
      p = b * 40,
      q = c * 40;
    const ids = W[a * 10 + 9],
      m = U[o + 27],
      mode = U[o + 15];
    let k2 = (kb(o, p, q, 30) * 65536 + kb(o, p, q, 34)) * 65536 + kb(o, p, q, 35);
    if (fine) {
      const u = Math.floor(F[a * 10 + 5] / 8),
        same = u === Math.floor(F[b * 10 + 5] / 8) && u === Math.floor(F[c * 10 + 5] / 8);
      k2 = k2 + ':' + U[o + 28] + ':' + (same ? u : 'x');
    }
    let r = last;
    if (!(r && r.ids === ids && r.k2 === k2 && r.m === m && r.mode === mode)) {
      const k1 = (ids * 256 + m) * 256 + mode;
      let sub = map.get(k1);
      if (!sub) map.set(k1, (sub = new Map()));
      r = sub.get(k2);
      if (!r) {
        r = {
          i: recs.length,
          ids,
          m,
          mode,
          k2,
          pid: H[a * 20 + 18],
          oid: H[a * 20 + 19],
          gMode: Math.floor(mode / 32 + 0.5),
          lo: new Float64Array(10).fill(Infinity),
          hi: new Float64Array(10).fill(-Infinity),
          tris: 0,
          tag: ++stamp,
        };
        sub.set(k2, r);
        recs.push(r);
      }
      last = r;
    }
    r.tris++;
    const lo = r.lo,
      hi = r.hi,
      t = r.tag;
    if (seen[a] !== t) {
      seen[a] = t;
      widen(lo, hi, U, F, a);
    }
    if (seen[b] !== t) {
      seen[b] = t;
      widen(lo, hi, U, F, b);
    }
    if (seen[c] !== t) {
      seen[c] = t;
      widen(lo, hi, U, F, c);
    }
    return r;
  };
  return { recs, add };
}

const slack = (a, b) => {
  const e = 1e-4 * Math.max(1, Math.abs(a), Math.abs(b));
  return range(a - e, b + e);
};
export function input(X, r, useUV = true) {
  const n = (j) => (r.lo[j] === r.hi[j] ? N8[r.lo[j]] : range(N8[r.lo[j]] - 1e-5, N8[r.hi[j]] + 1e-5));
  return X.struct('BV', {
    id: [r.m, r.pid, r.oid, r.gMode],
    a: [n(0), n(1), n(2), n(3)],
    b: [n(4), undefined, n(5), n(6)],
    uv: useUV ? [slack(r.lo[7], r.hi[7]), slack(r.lo[8], r.hi[8])] : undefined,
    w: [undefined, slack(r.lo[9], r.hi[9]), undefined],
  });
}

const LIVE = new Set([0, 2, 3, 4, 5, 6, 7, 9, 10, 11, 13, 14, 15, 23, 24, 25, 26, 27]);
const HOST = `
fn hClip(p: vec3f) -> vec4f { return vec4f(p, 1.0); } fn hShadowClip(p: vec3f) -> vec4f { return vec4f(p, 1.0); }
fn hCam() -> vec3f { return vec3f(0.0); }
fn hSunDir() -> vec3f { return vec3f(0.0); }
fn hSunE() -> vec3f { return vec3f(0.0); }
fn hSunVis(p: vec3f, n: vec3f) -> f32 { return 0.0; }
fn hAmb(p: vec3f, n: vec3f) -> vec3f { return vec3f(0.0); }
fn hEnv(p: vec3f, d: vec3f, r: f32) -> vec3f { return vec3f(0.0); }
fn hView() -> u32 { return 0u; } fn hNoise(px: vec2f) -> f32 { return 0.0; }
`;
const SKIP = new Set([
  'hClip',
  'hShadowClip',
  'hCam',
  'hSunDir',
  'hSunE',
  'hSunVis',
  'hAmb',
  'hEnv',
  'hView',
  'hNoise',
  'bSkyVis',
  'bFine',
]);
const ENTRY = (glass, cut) =>
  `\nfn zzEntry(i: BV, ff: bool) { bSetup(i, ff); ${cut ? '_ = bCover(i);' : ''} ${glass ? 'if (i.id.x == 11u) { _ = xGlass(); } else { _ = bEval(i); }' : '_ = bEval(i);'} }\n`;

function tracer(code, env, glass, cut) {
  const M = parse(code + HOST + ENTRY(glass, cut));
  const X = machine(M, { binds: tables(M, { ...env, live: LIVE }), skip: SKIP });
  const keep = new Set(['zzEntry', 'vs', 'vsShadow', ...SKIP]);
  X.record();
  return {
    trace: (r) => X.run('zzEntry', [input(X, r), undefined]),
    emit: () => {
      const o = rewrite(M, X.recorded(), keep);
      return o.slice(0, o.lastIndexOf(HOST));
    },
  };
}

export function specialize(B, S, codeOf, env, o = {}) {
  const I = B.ib,
    ranges = [];
  for (const b of B.objs)
    if (!!b.info.oneSided === S.one)
      for (const r of b.ranges) {
        if (r.parts) ranges.push(r);
        if (r.open && r.open.parts) ranges.push(r.open);
      }
  const res = S.groups.map((G) => {
    const code = codeOf(G),
      out = { name: G.name, i: G.i, glass: G.glass, onlyGlass: !!G.onlyGlass, code, tris: G.tris };
    try {
      const spans = new Map();
      for (const r of ranges) {
        const q = r.parts[G.i];
        for (let k = 0; k < q.length; k += 2) spans.set(q[k], q[k + 1]);
      }
      const T = tracer(code, env, G.glass, false),
        R = records(B.vb);
      for (const [at, n] of spans) for (let k = at; k < at + n; k += 3) R.add(I[k], I[k + 1], I[k + 2]);
      for (const r of R.recs) T.trace(r);
      if (!R.recs.length) return out;
      const c = T.emit();
      out.code = (G.onlyGlass ? foldGlass(c) : foldWalls(foldTower(c))) + '\n// specialised\n';
    } catch (e) {
      o.warn && o.warn(`specialize ${G.name}: ${e.message}`);
    }
    return out;
  });
  scratch = new Int32Array(0);
  return res;
}

export function specializeCut(B, code, env) {
  const I = B.ib,
    R = records(B.vb);
  const add = (at, n) => {
    for (let k = at; k < at + n; k += 3) R.add(I[k], I[k + 1], I[k + 2]);
  };
  for (const b of B.objs)
    for (const r0 of b.ranges)
      for (const r of [r0, r0.open]) {
        if (!r) continue;
        const at = r.cutAt ?? r.solid;
        if (r.count > at) add(r.first + at, r.count - at);
        if (r.more && r.more.count > r.more.solid) add(r.more.first + r.more.solid, r.more.count - r.more.solid);
      }
  scratch = new Int32Array(0);
  if (!R.recs.length) return code;
  const T = tracer(code, env, false, true);
  for (const r of R.recs) T.trace(r);
  return T.emit();
}
