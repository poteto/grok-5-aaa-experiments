import { withGpu } from './lod-gpu.js';
const SRC = [
  'reach',
  'farError',
  'far',
  'keep',
  'bias',
  'pin',
  'parts',
  'part',
  'add',
  'flat',
  'keepSmall',
  'maxTriangles',
  'owner',
  'cell',
  'morph',
  'lift',
  'perItem',
  'name',
  'bounds',
  'stream',
  'range',
  'refine',
];
function featAt(F, at, A, extra) {
  if (
    ((A.ext = at.ext),
    (A.aux = at.aux),
    (A.ex = at.ex),
    (A.mat = at.mat),
    (A.part = at.part),
    (A.kind = at.kind),
    (A.item = at.item),
    (A.sid = at.sid),
    (A.seed = at.sid != null ? at.sid / 4095 + 1e-6 : at.seed),
    (A.edge = at.mask),
    (A.pitch = void 0),
    F.MATS && F.TABLE && at.extra)
  ) {
    const k = Math.round(at.extra[3]);
    k &&
      Object.values(F.KIND).includes(k) &&
      ((A.kind = k), (A.pitch = (k === 8 ? at.extra[0] : k === 14 || k === 15 ? at.extra[1] : 0) || void 0));
  }
  return (extra && Object.assign(A, typeof extra == 'function' ? extra(at) : extra), A);
}
function guess(F, A) {
  if (F.RANGE) {
    const r = F.RANGE[A?.kind === 'glove' ? 'glove' : 'body'];
    if (r) return Math.max(-r[0], r[1]);
  }
  if (F.AMP) return F.AMP[A?.kind] ?? Math.max(...Object.values(F.AMP));
  if (F.form && F.kindOf && A) {
    const r = { 9: 0.011, 10: 0.019, 11: 0.004, 16: 6e-4 }[F.kindOf(A)];
    if (r) return r;
  }
  if (F.TABLE && F.kindOf && A) {
    const k = F.kindOf(A),
      n = Object.keys(F.KIND || {}).find((n2) => F.KIND[n2] === k);
    if (F.TABLE[n]) return F.TABLE[n][2];
  }
  return F.SPLIT || 0.005;
}
function fromFeat(F, o = {}) {
  const { gain = 1, at: extra, cavity, gpu, ...rest } = o,
    src = {},
    d = { edge: (F.SPLIT || 0.006) * 0.6, smooth: 0.7 };
  for (const k in rest) (SRC.includes(k) ? src : d)[k] = rest[k];
  const A = {},
    fixed = extra && typeof extra == 'object' ? extra : null;
  if (
    ((src.reach ??= guess(F, fixed) * Math.abs(gain)),
    (d.fn = F.form
      ? (x, y, z, nx, ny, nz, at) => gain * F.form(at.u, at.v, featAt(F, at, A, extra), at.edge || 0)
      : (x, y, z, nx, ny, nz, at) => gain * F.height(at.u, at.v, featAt(F, at, A, extra))),
    cavity &&
      (F.cavity || F.field) &&
      (d.ao = (x, y, z, nx, ny, nz, at) => (
        featAt(F, at, A, extra),
        1 - cavity * (F.cavity ? F.cavity(at.u, at.v, A, at.edge || 0) : F.field(at.u, at.v, A)[1])
      )),
    F.SLOT && d.slot === void 0 && (d.slot = (at) => (F.kindOf?.(at.mat || '') ? F.SLOT : null)),
    F.MARK && F.family && d.aux === void 0)
  ) {
    const B = {};
    d.aux = (at) =>
      (at.aux || 0) < 0.5 && F.family(featAt(F, at, B, extra)) ? (B.bolts ? (F.MARK_ALL ?? F.MARK) : F.MARK) : null;
  }
  const out = { ...src, displace: d };
  if (!gpu) return out;
  const own = typeof gpu == 'object' ? gpu : {},
    base = own.expr ? {} : typeof extra == 'function' ? null : featGpu(F, fixed || {});
  if (!base) return out;
  const g = { ...(cavity ? { cavity } : {}), ...(o.reach == null && F.family ? { depth: 0.03 } : {}), ...base, ...own };
  return (gain !== 1 && !own.expr && (g.expr = `${(+gain).toFixed(5)} * (${g.expr})`), withGpu(out, g));
}
const f32 = (v) => {
  const s = String(+(+v || 0).toPrecision(7));
  return /[.e]/.test(s) ? s : s + '.0';
};
function featGpu(F, A = {}) {
  const lib = F.WGSL;
  if (typeof lib != 'string') return null;
  const m = String(A.mat || A.part || '');
  if (lib.includes('fn feat_suit3')) {
    if (A.layer) return null;
    const n = String(A.part || A.mat || '');
    if (A.kind === 'glove' || (!A.kind && /glove/i.test(n))) {
      const g =
        A.g || (/finger/i.test(n) ? 1 : /grip|palm/i.test(n) ? 2 : /back/i.test(n) ? 3 : /cuff/i.test(n) ? 4 : 0);
      return g ? { lib, expr: `feat_suit_glove(s.uv, ${g}u, s.mask).x`, needs: g === 3 ? ['mask'] : [] } : null;
    }
    return A.kind || n ? { lib, expr: `feat_suit3(s.uv, ${f32(A.lead ? 1 : 0)}).x` } : null;
  }
  if (lib.includes('fn feat_pay')) {
    const k = A.kind != null || m ? F.kindOf(A) : 0;
    if (!k) return null;
    if (F.form)
      return lib.includes('fn feat_pay_form')
        ? { lib, expr: `feat_pay_form(s.uv, ${k}, ${f32(A.side)}, s.edge)` }
        : null;
    const def =
        k === 8
          ? /W$/.test(A.mat || '')
            ? 0.03
            : F.TABLE.harness[0]
          : k === 14
            ? F.TABLE.thread[0]
            : k === 15
              ? /B$/.test(A.mat || '')
                ? 0.002
                : F.TABLE.knurl[0]
              : 0,
      e = k === 8 ? 's.extra.x' : 's.extra.y',
      p =
        k === 9
          ? 'max(s.mask, 1e-6)'
          : def
            ? A.pitch
              ? f32(A.pitch)
              : `select(${f32(def)}, ${e}, ${e} > 0.0)`
            : '0.0';
    return { lib, expr: `feat_pay(s.uv, ${k}, ${p})` };
  }
  if (lib.includes('fn feat_soft')) {
    const k =
      typeof A.kind == 'number'
        ? A.kind
        : A.kind
          ? { fabric: 2, web: 3, quilt: 10 }[A.kind] || 0
          : F.kindOf?.(A.mat || '') || 0;
    if (!k) return null;
    const ex = A.ex != null ? f32(A.ex) : A.mat ? f32(F.exOf(A.mat)) : k === 10 ? '0.0' : 's.ex';
    return { lib, expr: `feat_soft(s.uv, s.ext, s.seed, ${k}u, ${ex})` };
  }
  if (lib.includes('fn feat_hard')) {
    const fam =
      m === 'hull' || A.kind === 'hull' || A.kind === 12
        ? 0
        : m === 'grate'
          ? 4
          : m === 'panelM'
            ? 2
            : /^(steel|steelD|alu)$/.test(m)
              ? 3
              : /^(panel|panelG|panelD|leaf|panelS)$/.test(m)
                ? 1
                : -1;
    if (fam < 0 || (A.curved && fam % 4)) return null;
    const call = `feat_hard(s.uv, ${fam}, ${fam % 4 ? 's.ext, s.seed' : 'vec2f(0.0), 0.0'}, ${f32(A.bolts ? 1 : 0)})`;
    return {
      lib,
      expr:
        fam % 4 ? `select(0.0, ${call}, s.aux <= 0.5 && min(s.ext.x, s.ext.y) > ${fam === 3 ? '0.3' : '0.18'})` : call,
    };
  }
  return null;
}
const inner = (m) => (m.mesh?.positions ? m.mesh : m),
  partsIn = (m) => m.parts || inner(m).parts || [{ start: 0, count: inner(m).indices.length }];
function split(coarse, fine, o = {}) {
  const { cell = 0.5, ...opt } = o,
    L = [].concat(fine).map((f) => (typeof f == 'function' ? { build: f } : f)),
    M = inner(coarse),
    P = M.positions,
    I = M.indices,
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i += 3)
    for (let c = 0; c < 3; c++) (P[i + c] < lo[c] && (lo[c] = P[i + c]), P[i + c] > hi[c] && (hi[c] = P[i + c]));
  const N = lo.map((x, c) => Math.max(1, Math.round((hi[c] - x) / cell))),
    S = lo.map((x, c) => (hi[c] - x) / N[c] || 1),
    [x0, y0, z0] = lo,
    [sx, sy, sz] = S,
    [nx, ny, nz] = N,
    at = (v, l, s, n) => {
      const a = Math.floor((v - l) / s);
      return a < 0 ? 0 : a >= n ? n - 1 : a;
    },
    keyOf = (P2, I2, t) => {
      const a = I2[t] * 3,
        b = I2[t + 1] * 3,
        c = I2[t + 2] * 3;
      return (
        (at((P2[a] + P2[b] + P2[c]) / 3, x0, sx, nx) * ny + at((P2[a + 1] + P2[b + 1] + P2[c + 1]) / 3, y0, sy, ny)) *
          nz +
        at((P2[a + 2] + P2[b + 2] + P2[c + 2]) / 3, z0, sz, nz)
      );
    },
    cen = (P2, I2, t, c) => (P2[I2[t] * 3 + c] + P2[I2[t + 1] * 3 + c] + P2[I2[t + 2] * 3 + c]) / 3,
    keys = new Int32Array(nx * ny * nz).fill(-1),
    cells = [];
  for (const p of partsIn(coarse))
    for (let t = p.start; t < p.start + p.count; t += 3) {
      const k = keyOf(P, I, t);
      keys[k] < 0 && ((keys[k] = cells.length), cells.push({ k, c: [0, 1, 2].map((c) => cen(P, I, t, c)) }));
    }
  const near = (P2, I2, t) => {
      let b = 0,
        bd = 1e9;
      const x = cen(P2, I2, t, 0),
        y = cen(P2, I2, t, 1),
        z = cen(P2, I2, t, 2);
      for (let i = 0; i < cells.length; i++) {
        const q = cells[i].c,
          d = Math.hypot(q[0] - x, q[1] - y, q[2] - z);
        d < bd && ((bd = d), (b = i));
      }
      return b;
    },
    sort = (j) => {
      const m = L[j].build ? L[j].build() : L[j];
      if (!m) return null;
      const F = inner(m),
        parts = partsIn(m),
        n = F.positions.length / 3,
        I2 = F.indices;
      let total = 0;
      for (const p of parts) total += Math.ceil(p.count / 3);
      const of = new Int32Array(total),
        start = new Int32Array(cells.length + 1);
      let q = 0;
      for (const p of parts)
        for (let t = p.start; t < p.start + p.count; t += 3) {
          let i = keys[keyOf(F.positions, I2, t)];
          (i < 0 && (i = near(F.positions, I2, t)), (of[q++] = i), start[i + 1]++);
        }
      for (let i = 0; i < cells.length; i++) start[i + 1] += start[i];
      const fill = start.slice(0, -1),
        T = new Uint32Array(total),
        W = new Uint32Array(total);
      q = 0;
      for (let k = 0; k < parts.length; k++) {
        const p = parts[k];
        for (let t = p.start; t < p.start + p.count; t += 3) {
          const d = fill[of[q++]]++;
          ((T[d] = t), (W[d] = k));
        }
      }
      const ch = Object.keys(F).filter(
        (k) => k !== 'indices' && ArrayBuffer.isView(F[k]) && F[k].length && F[k].length % n === 0,
      );
      return { F, parts, n, ch, start, T, W, map: new Int32Array(n).fill(-1), vs: new Uint32Array(n), out: [] };
    },
    cut = (G, i) => {
      const { F, parts, n, ch, start, T, W, map, vs } = G,
        I2 = F.indices,
        a = start[i],
        b = start[i + 1];
      if (a === b) return null;
      const idx = new Uint32Array((b - a) * 3),
        out = [];
      let nv = 0,
        s = a;
      for (let d = a; d < b; d++) {
        const t = T[d];
        for (let k = 0; k < 3; k++) {
          const v = I2[t + k];
          let w = map[v];
          (w < 0 && ((w = map[v] = nv), (vs[nv++] = v)), (idx[(d - a) * 3 + k] = w));
        }
        (d + 1 === b || W[d + 1] !== W[d]) &&
          (out.push({ ...parts[W[d]], start: (s - a) * 3, count: (d + 1 - s) * 3 }), (s = d + 1));
      }
      const r = { indices: idx };
      for (const k of ch) {
        const A = F[k],
          w = A.length / n,
          B = new A.constructor(nv * w);
        if (w === 1) for (let v = 0; v < nv; v++) B[v] = A[vs[v]];
        else if (w === 2)
          for (let v = 0; v < nv; v++) {
            const f = vs[v] * 2;
            ((B[v * 2] = A[f]), (B[v * 2 + 1] = A[f + 1]));
          }
        else if (w === 3)
          for (let v = 0; v < nv; v++) {
            const f = vs[v] * 3;
            ((B[v * 3] = A[f]), (B[v * 3 + 1] = A[f + 1]), (B[v * 3 + 2] = A[f + 2]));
          }
        else for (let v = 0; v < nv; v++) for (let c = 0; c < w; c++) B[v * w + c] = A[vs[v] * w + c];
        r[k] = B;
      }
      for (let v = 0; v < nv; v++) map[vs[v]] = -1;
      return { ...r, parts: out };
    },
    memo = [],
    get = (j, i) => {
      const G = memo[j] === void 0 ? (memo[j] = sort(j)) : memo[j];
      return G ? (G.out[i] ??= cut(G, i)) : null;
    },
    e = L.map((l, i) => +(l.error ?? 0.004 / (i + 1)));
  return {
    chunks: cells.map((q, i) => {
      const s = {
        ...opt,
        l2: !0,
        farError: opt.farError ?? e[0],
        name: `${coarse.name || 'model'}#${q.k}`,
        levels: L.map((l, j) => ({
          ...(l.build ? l : {}),
          error: j + 1 < L.length ? e[j + 1] : 0,
          build: () => get(j, i),
        })).reverse(),
      };
      {
        const ix = [Math.floor(q.k / (N[1] * N[2])), Math.floor(q.k / N[2]) % N[1], q.k % N[2]];
        s.bounds = {
          min: ix.map((x, c) => (x ? lo[c] + x * S[c] : lo[c] - 1)),
          max: ix.map((x, c) => (x < N[c] - 1 ? lo[c] + (x + 1) * S[c] : hi[c] + 1)),
        };
      }
      return s;
    }),
  };
}
export { featGpu, fromFeat, split };
