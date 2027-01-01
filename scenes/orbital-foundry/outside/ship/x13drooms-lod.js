import * as k from './kit.js';
import { dq } from '../x13/dense/q.js';
import { boltShape } from './x13drooms-form.js';
const { G } = k,
  { abs, min, max, sqrt, floor, hypot } = Math;
const SHOTS = ['wide', 'lock', 'work', 'close', 'work-2'];
const keyOf = (n) => String(n).replace(/^ss-/, '').split('#').slice(0, 2).join('#');
const FIELDS = [
  ['positions', 3],
  ['normals', 3],
  ['uvs', 2],
  ['edges', 1],
  ['ao', 1],
  ['partIds', 1],
];
function sub(M, idx, map) {
  const I = new Uint32Array(idx.length),
    used = [],
    o = { indices: I };
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (map[v] < 0) {
      map[v] = used.length;
      used.push(v);
    }
    I[i] = map[v];
  }
  for (const [f, s] of FIELDS) {
    const A = M[f],
      B = (o[f] = new A.constructor(used.length * s));
    for (let i = 0; i < used.length; i++) for (let c = 0; c < s; c++) B[i * s + c] = A[used[i] * s + c];
  }
  for (const v of used) map[v] = -1;
  return o;
}
const sphere = (P) => {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i++) {
    const v = P[i],
      c = i % 3;
    if (v < lo[c]) lo[c] = v;
    if (v > hi[c]) hi[c] = v;
  }
  return [...lo.map((v, c) => (v + hi[c]) / 2), hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2];
};
const hk = (x, y, z) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
/*                                                                                                                                                 */
function carry(M, idx, cs) {
  const P = M.positions,
    N = M.normals,
    cells = new Map(),
    memo = new Map(),
    all = [0, 0, 0],
    seen = new Uint8Array(M.ao.length);
  const face = (x, y, z) =>
    abs(x) > abs(y) && abs(x) > abs(z) ? +(x > 0) : abs(y) > abs(z) ? 2 + (y > 0) : 4 + (z > 0);
  for (const v of idx) {
    if (seen[v]) continue;
    seen[v] = 1;
    const i = v * 3,
      e = M.edges[v],
      s = e >= 200 && e <= 208 ? (e - 200) / 8 : 0,
      q = hk(floor(P[i] / cs), floor(P[i + 1] / cs), floor(P[i + 2] / cs));
    let c = cells.get(q);
    if (!c) cells.set(q, (c = new Float32Array(18)));
    const f = face(N[i], N[i + 1], N[i + 2]) * 3,
      w = 0.05 + M.ao[v] ** 4;
    c[f] += M.ao[v] * w;
    c[f + 1] += s * w;
    c[f + 2] += w;
    all[0] += M.ao[v];
    all[1] += s;
    all[2]++;
  }
  return (x, y, z, nx, ny, nz) => {
    const a = floor(x / cs),
      b = floor(y / cs),
      c = floor(z / cs),
      f = face(nx, ny, nz) * 3,
      key = hk(a, b, c) * 8 + f / 3;
    let r = memo.get(key);
    if (r) return r;
    let A = 0,
      S = 0,
      W = 0;
    for (let d = 1; d < 4 && !W; d++)
      for (let i = -d; i <= d; i++)
        for (let j = -d; j <= d; j++)
          for (let l = -d; l <= d; l++) {
            const C = cells.get(hk(a + i, b + j, c + l));
            if (!C) continue;
            const w = 1 / (1 + i * i + j * j + l * l);
            for (let g = 0; g < 18; g += 3)
              if (C[g + 2]) {
                const u = ((g === f ? 1 : ((g / 6) | 0) === ((f / 6) | 0) ? 0.05 : 0.25) * w) / C[g + 2];
                A += C[g] * u;
                S += C[g + 1] * u;
                W += C[g + 2] * u;
              }
          }
    memo.set(key, (r = W ? [A / W, S / W] : all[2] ? [all[0] / all[2], all[1] / all[2]] : [0.9, 0]));
    return r;
  };
}
/*                                                        */
function finish({ V, I, J, parts }, ids, F, light) {
  const nv = V.length / 9,
    o = {
      positions: new Float32Array(nv * 3),
      normals: new Float32Array(nv * 3),
      uvs: new Float32Array(nv * 2),
      edges: new Float32Array(nv),
      ao: new Float32Array(nv),
      partIds: new Uint32Array(nv),
    };
  const P = o.positions,
    N = o.normals;
  let d = 0;
  for (const [key, n] of parts) {
    const id = ids.get(key);
    if (id === undefined) throw new Error(key);
    o.partIds.fill(id, d, d + n);
    for (const e = d + n; d < e; d++) {
      const s = d * 9,
        t = d * 3,
        x = V[s],
        y = V[s + 1],
        z = V[s + 2],
        nx = V[s + 3],
        ny = V[s + 4],
        nz = V[s + 5],
        c = V[s + 8];
      for (let r = 0; r < 3; r++) {
        P[t + r] = F[r] * x + F[4 + r] * y + F[8 + r] * z + F[12 + r];
        N[t + r] = F[r] * nx + F[4 + r] * ny + F[8 + r] * nz;
      }
      const [a, sh] = light(P[t], P[t + 1], P[t + 2], N[t], N[t + 1], N[t + 2]);
      o.ao[d] = max(0.15, a * (1 - 0.5 * c));
      o.edges[d] = 200 + 8 * min(1, sh + 0.3 * c * c);
      o.uvs[d * 2] = V[s + 6];
      o.uvs[d * 2 + 1] = V[s + 7];
    }
  }
  return [
    { ...o, indices: I },
    { ...o, indices: J },
  ];
}
const SHOT = 'work-2',
  TOP = 0.15;
function build(S, base, L, info, E) {
  const F = S.F,
    M0 = L[0],
    I0 = M0.indices;
  const views = info.views.filter((v) => v.pos),
    mine = views.filter((v) => v.shot === SHOT),
    byShot = {};
  if (!mine.length) return null;
  for (const v of views) (byShot[v.shot] ||= []).push(v);
  const R = M0.x13drooms;
  if (!R) return null;
  const ids = new Map(base.parts.map((p, i) => [keyOf(p.name), i]));
  const own = new Int32Array(M0.ao.length).fill(-1),
    inst = [];
  const chunks = R.chunks.map((ch, id) => {
    for (let i = 0; i < ch.own.length; i += 2) own.fill(id, ch.own[i], ch.own[i + 1]);
    return { ...ch, T: L.map(() => []) };
  });
  for (let pass = 0, more = true; more && pass < 8; pass++) {
    more = false;
    for (let i = 0; i < I0.length; i += 3) {
      const a = I0[i],
        b = I0[i + 1],
        c = I0[i + 2];
      if (a < R.nv && b < R.nv && c < R.nv) continue;
      const o = max(own[a], own[b], own[c]);
      if (o >= 0 && (own[a] < 0 || own[b] < 0 || own[c] < 0)) {
        own[a] = own[b] = own[c] = o;
        more = true;
      }
    }
  }
  const rest = L.map(() => []),
    grid = new Map();
  const cell = (P, a, b, c, e) => floor((P[a * 3 + e] + P[b * 3 + e] + P[c * 3 + e]) / 0.09);
  L.forEach(({ positions: P, indices: I }, l) => {
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i],
        b = I[i + 1],
        c = I[i + 2];
      let o = -1;
      if (!l) {
        o = own[a];
        if (o >= 0 || i % 12 === 0) {
          const q = hk(cell(P, a, b, c, 0), cell(P, a, b, c, 1), cell(P, a, b, c, 2));
          if (o >= 0 || !grid.has(q)) grid.set(q, o);
        }
      } else {
        const x = cell(P, a, b, c, 0),
          y = cell(P, a, b, c, 1),
          z = cell(P, a, b, c, 2);
        o = grid.get(hk(x, y, z));
        for (let d = 0; o === undefined && d < 6; d++) {
          const v = [x, y, z];
          v[d >> 1] += d & 1 ? 1 : -1;
          o = grid.get(hk(...v));
        }
      }
      (o >= 0 ? chunks[o].T[l] : rest[l]).push(a, b, c);
    }
  });
  const least = (vs, s) =>
    vs.reduce(
      (a, v) => min(a, (max(0.02, k.dist(v.pos, s) - s[3]) * Math.tan(((v.fov || 45) * Math.PI) / 360)) / 540),
      Infinity,
    );
  const whole = sphere(M0.positions),
    out = [],
    maps = L.map((m) => new Int32Array(m.ao.length).fill(-1));
  const NONE = { positions: new Float32Array(0), indices: new Uint32Array(0) },
    gate = (shots) => ({ shots, far: 'none', farError: 1e3 });
  for (const ch of chunks) {
    let src = ch.T[0];
    if (!src.length) {
      const c = G.xfP(F, ch.V);
      src = [];
      for (let i = 0; i < I0.length; i += 9) {
        const v = I0[i] * 3,
          P = M0.positions;
        if (abs(P[v] - c[0]) + abs(P[v + 1] - c[1]) + abs(P[v + 2] - c[2]) < 0.8) src.push(I0[i]);
      }
    }
    const light = carry(M0, src, S.bake.cs * 2.5),
      [f0, f1] = finish(ch, ids, F, light);
    if (!f0.indices.length) continue;
    for (const [m, r] of ch.inst) {
      const w = G.mmul(F, m);
      inst.push([w, r, light(w[12], w[13], w[14], w[4], w[5], w[6])]);
    }
    const s = sphere(f0.positions),
      here = least(mine, s);
    const on = here * 0.4;
    out.push({
      bounds: s,
      ...gate([SHOT]),
      subject: true,
      levels: [
        { ...f0, error: 0 },
        { ...f1, error: here * TOP },
        { ...(ch.T[0].length ? sub(M0, ch.T[0], maps[0]) : NONE), error: on },
      ],
    });
  }
  if (!out.length) return null;
  const by = L.map(() => []);
  for (const sh of new Set([...SHOTS, ...Object.keys(byShot)]))
    if (sh !== SHOT) {
      let l = L.length - 1;
      if (byShot[sh]) {
        const w = least(byShot[sh], whole);
        l = 0;
        while (l + 1 < L.length && w >= E.errors[l + 1]) l++;
      }
      by[l].push(sh);
    }
  by.forEach((shots, l) => {
    const T = chunks.flatMap((ch) => ch.T[l]);
    if (shots.length && T.length)
      out.push({ ...gate(shots), shadow: 'base', levels: [{ ...sub(L[l], T, maps[l]), error: 0 }] });
  });
  const res = [
    { levels: L.map((m, l) => ({ ...sub(m, rest[l], maps[l]), error: m.error })) },
    dq.src('rooms', {
      name: base.name + '-fine',
      chunks: out,
      add: true,
      far: 'none',
      farError: 1e3,
      keep: true,
      hold: [SHOT],
      shadow: 'same',
      team: 'owner',
      zoom: 6,
      maxTriangles: 4e6,
      reduce: 'levels',
      measure: false,
      morph: false,
      reach: 0.1,
    }),
  ];
  const part = base.parts.find((p) => keyOf(p.name).split('#')[0] === 'millT');
  if (part && inst.length) {
    const here = least(mine, [...whole.slice(0, 3), whole[3] * 0.5]);
    const lv = [0, 1].map((q) => {
      const g = boltShape(q),
        n = g.nv,
        pick = (o, s) => Float32Array.from({ length: n * s }, (_, i) => g.v[((i / s) | 0) * 16 + o + (i % s)]);
      return {
        positions: pick(0, 3),
        normals: pick(3, 3),
        uvs: pick(6, 2),
        edges: new Float32Array(n).fill(200),
        ao: pick(13, 1).map((c) => 1 - 0.6 * c),
        indices: g.i.slice(0, g.ni),
        error: q ? here * TOP : 0,
      };
    });
    const list = inst.map(([w, r, [ao, sh]]) => ({
      shape: 0,
      matrix: G.mmul(w, G.S(r / 0.008)),
      ao,
      edge: 200 + 8 * sh,
    }));
    res.push(
      dq.src('rooms', {
        name: base.name + '-fasteners',
        part: part.name,
        add: true,
        team: 'owner',
        reach: 0.1,
        shadow: 'base',
        instances: { shapes: [{ levels: lv }], list },
        far: 'none',
        farError: here * 0.4,
        shots: [SHOT],
        hold: [SHOT],
      }),
    );
  }
  return res;
}
/*
 */
export function extend(src, base, kind, S, E) {
  if (kind !== 'bay' || !dq.has('rooms') || !src?.build) return src;
  let made = null,
    by = -1;
  const plain = (r) => (r?.levels?.[0]?.x13drooms ? { ...r, levels: r.levels.map(({ x13drooms, ...l }) => l) } : r);
  const get = (info, side) => {
    if (made && by !== side) {
      const m = made;
      made = null;
      return m;
    }
    const r = src.build(info);
    let m = [plain(r)];
    if (!info?.views?.length) return m;
    try {
      if (r?.levels) m = build(S, base, r.levels, info, E) || m;
    } catch {}
    made = m;
    by = side;
    return m;
  };
  return [
    { ...src, build: (info) => get(info, 0)[0] },
    dq.src('rooms', {
      name: base.name + '-fine',
      team: 'owner',
      reach: 0.1,
      add: true,
      zoom: 6,
      build: (info) => {
        const r = get(info, 1).slice(1);
        return r.length ? r : null;
      },
    }),
  ];
}
