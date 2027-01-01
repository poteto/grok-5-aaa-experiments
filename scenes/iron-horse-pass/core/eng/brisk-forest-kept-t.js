//
export const T = {
  survey: {
    key: 'none',
    gate: 'survey',
    ctx: 0,
    members: [
      ['L', 1],
      ['S', 1],
      ['T', 1],
      ['line', 1],
      ['G', 1],
      ['N', 0],
      ['HALF', 0],
      ['c', 0],
      ['shots', 1],
      ['F', 0],
      ['hardRoom', 1],
    ],
    partial: 1,
    trim: { ceil: ['hard'] },
  },
  maps: { key: 'maps', gate: 'maps' },
  crowns: { with: 'far', fix: 'crownFix', link: 'crownCut', sets: ['forest.coreFar'], by: 1, ctx: 0 },
  far: { after: 'crowns', cut: 'farCut', fix: 'farFix', ctx: 0 },
  hidden: { key: 'hidden' },
  sites: { ctx: 1 },
  light: {},
  floor: { ctx: 0 },
  cover: {
    key: 'cover',
    calls: { on: 'terrain.floor', fn: 'shade', n: 4 },
    text: 1,
    has: ['terrain.floor', 'works.footprintAt'],
    ctx: 0,
    members: [
      ['floor', 1],
      ['turf', 0],
      ['seen', 0],
      ['dressed', 0],
      ['real', 0],
      ['toe', 0],
      ['burnOf', 1],
      ['bridge', 1],
      ['n', 0],
      ['data', 0],
      ['where', 0],
      ['imp', 0],
      ['M', 0],
      ['MC', 0],
      ['X0', 0],
      ['Z0', 0],
      ['cx', 0],
      ['cz', 0],
      ['HALF', 0],
      ['E1', 0],
      ['env', 1],
      ['done', 1],
      ['perM2', 0],
      ['short', 0],
      ['at', 1],
      ['track', 1],
      ['limit', 1],
    ],
    partial: 0,
  },
  ascentcover: { has: ['terrain.shelfRock', 'works.footprintAt'], by: 1, ctx: 0 },
};
export const K = {
  none: () => 0,
  maps: (E, list, n, half) => [list.length, n, half],
  crownFix: (c, far) => {
    const S = 20,
      D = far.data,
      SPN = ['larch', 'fir', 'spruce', 'pine'],
      out = new Array(c.ref.length);
    let j = 0;
    for (let i = 0; i < out.length; i++) {
      const r = c.ref[i],
        A = r < 0 ? c.rest : D,
        o = r < 0 ? j++ * 6 : r * S,
        k = A[o + (r < 0 ? 5 : 6)],
        sp = Math.floor(k);
      out[i] = {
        x: A[o],
        y: A[o + 1],
        z: A[o + 2],
        height: A[o + 3],
        radius: A[o + 4],
        species: SPN[sp] || 'fir',
        hue: Math.min(1, (k - sp) / 0.99),
      };
    }
    return out;
  },
  crownCut: (list, far) => {
    const S = 20,
      D = far.data,
      SPN = ['larch', 'fir', 'spruce', 'pine'],
      cell = (x, z) => (Math.floor(x) + 16384) * 32768 + Math.floor(z) + 16384,
      M = new Map(),
      nx = new Int32Array(far.n);
    for (let i = 0; i < far.n; i++) {
      const k = cell(D[i * S], D[i * S + 2]);
      nx[i] = M.get(k) ?? -1;
      M.set(k, i);
    }
    const ref = [],
      rest = [],
      code = (t) => Math.max(0, SPN.indexOf(t.species)) + Math.min(1, Math.max(0, t.hue ?? 0.5)) * 0.99;
    for (const t of list) {
      let hit = -1,
        bd = 0.05;
      const k0 = cell(t.x - 0.05, t.z - 0.05),
        k1 = cell(t.x + 0.05, t.z + 0.05);
      for (let a = k0; a <= k1; a += 32768)
        for (let k = a; k <= a + ((k1 - k0) % 32768); k++)
          for (let i = M.get(k) ?? -1; i >= 0; i = nx[i]) {
            const o = i * S,
              d = Math.max(Math.abs(D[o] - t.x), Math.abs(D[o + 2] - t.z), Math.abs(D[o + 1] - t.y));
            if (d < bd && Math.abs(D[o + 3] - t.height) < 0.05 && Math.floor(D[o + 6]) === Math.floor(code(t))) {
              bd = d;
              hit = i;
            }
          }
      ref.push(hit);
      if (hit < 0) rest.push(t.x, t.y, t.z, t.height, t.radius || t.height * 0.2, code(t));
    }
    return { ref: Int32Array.from(ref), rest: Float64Array.from(rest) };
  },
  farCut: (o) => {
    const S = 20,
      D = o.data,
      len = [0, 0];
    for (const c of o.chunks) len[c.m ? 0 : 1] += c.n;
    const T = [new Float32Array(len[0] * S), new Float32Array(len[1] * S)],
      at = [0, 0];
    for (const c of o.chunks) {
      const k = c.m ? 0 : 1;
      T[k].set(D.subarray(c.start * S, (c.start + c.n) * S), at[k] * S);
      at[k] += c.n;
    }
    return {
      n: o.idx.length,
      shots: o.shots,
      per: o.per,
      near: T[0],
      away: T[1],
      chunks: o.chunks,
      nvol: o.nvol,
      atlas: o.atlas,
      __live: [o.t1, o.t2, o.idx, D],
    };
  },
  farFix: (o) => {
    const S = 20,
      L = o.__live,
      T = [o.near, o.away],
      at = [0, 0],
      D = L ? L[3] : new Float32Array(Math.max(S, o.near.length + o.away.length));
    for (const c of o.chunks) {
      const k = c.m ? 0 : 1;
      D.set(T[k].subarray(at[k] * S, (at[k] + c.n) * S), c.start * S);
      at[k] += c.n;
    }
    const r = { n: o.n, shots: o.shots, per: o.per, data: D, chunks: o.chunks, nvol: o.nvol, atlas: o.atlas };
    return L ? { ...r, t1: L[0], t2: L[1], idx: L[2] } : r;
  },
  hidden: (F, stride, ri, cut) => {
    const n = (F.length / stride) | 0,
      o = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) {
      const k = i * stride;
      o[i * 5] = F[k];
      o[i * 5 + 1] = F[k + 1];
      o[i * 5 + 2] = F[k + 2];
      o[i * 5 + 3] = F[k + 3];
      o[i * 5 + 4] = F[k + ri];
    }
    return [o, cut];
  },
  cover: (ctx, S, C, budget) => [
    budget,
    C.cams.length,
    !!ctx.terrain.paintsTurf,
    ctx.works?.track?.ballastHalf ?? 0,
    Array.isArray(C.api?.sightCorridors) ? C.api.sightCorridors : 0,
  ],
};
export const R = {
  survey: {},
  maps: { px: { ch: 4, w: 512, st: 1 } },
  far: {
    near: {
      s: 20,
      b: [8, 8, 8, 9, 10, null, 11, 11, 10, 10, 10, 10, 10, 0, 10, 11, 11, 10, 4, 10],
      id: { 5: [0.6180339, 0.9999] },
      f: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    },
    away: {
      s: 20,
      b: [5, 5, 5, 6, 7, null, 9, 9, 8, 8, 8, 8, 8, 0, 8, 9, 9, 8, 4, 8],
      id: { 5: [0.6180339, 0.9999] },
      f: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    },
  },
  crowns: { rest: { s: 6, b: [2, 2, 2, 3, 4, 8], f: [0, 0, 0, 0, 0, 1] } },
  sites: { sites: { s: 8, b: [12, 12, 12, 12, 4, 14, 14, 14] } },
  light: { '': { s: 4, b: [null, null, null, null] } },
  hidden: {},
  floor: {
    G: { s: 1, b: [7], w: 384 },
    A: { ch: 4, w: 384, st: 1 },
    B: { ch: 4, w: 384, st: 1 },
    items: {
      s: 16,
      b: [9, 9, 9, 10, 10, 10, 10, 10, 10, 10, 10, 10, null, 10, 0, 0],
      f: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
    },
  },
  cover: {
    'm.data': { s: 12, b: [null, null, null, null, null, null, null, null, null, null, null, null] },
    'm.where': { s: 2, b: [null, null] },
  },
  ascentcover: {
    inst: {
      s: 16,
      b: [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    },
  },
};
