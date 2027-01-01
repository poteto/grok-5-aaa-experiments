import { settle } from './pillow.js';
import { Mesh, MAT, clamp, sat, sstep, lerp, hashStr, rng } from './core.js';
import { meshTwigs } from './parts.js';
import { drift, limbRuns } from './snow.js';
import { crownSprays, crownLight, bakeSprays, HW } from './sprays.js';
import * as TR from './trees.js';
import * as DW from './dead.js';
import { textures, buildLayer, assemble, setTextures } from './tex.js';
import { fields, setFields } from './mesh.js';
export { bakeSprays, MAT, textures, buildLayer, assemble, setTextures, fields, setFields };

export const KINDS = {
  birch: { grow: TR.growBirch, mesh: TR.meshLiving, size: 18, seed: 11, about: 'monumental old forked birch' },
  veteran: {
    grow: TR.growVeteran,
    mesh: TR.meshLiving,
    size: 13,
    seed: 7,
    about: 'storm-bent veteran birch, leaning toward +X',
  },
  young: { grow: TR.growYoung, mesh: TR.meshLiving, size: 11, seed: 21, about: 'younger, slimmer birch' },
  clump: { grow: TR.growClump, mesh: TR.meshLiving, size: 15, seed: 4, about: 'multi-stem birch clump' },
  log: { grow: DW.growLog, mesh: DW.meshLog, size: 7, seed: 5, about: 'fallen birch trunk' },
  snag: { grow: DW.growSnag, mesh: DW.meshSnag, size: 5.5, seed: 3, about: 'snapped standing snag' },
  tangle: { grow: DW.growTangle, mesh: DW.meshTangle, size: 3.5, seed: 8, about: 'tangle of fallen branches' },
};
const ALIAS = [
  [/tangle|branch|bough|stick|twigs|brushwood|deadfall|slash|woodpile|brushpile|brush-pile|windthrow/, 'tangle'],
  [/\blog|log\b|-log|fallen|trunk|downed|deadwood|windfall|timber/, 'log'],
  [/snag|stump|broken|snap|dead/, 'snag'],
  [/sapling|young|slim|slender|thin|pole|juvenile|whip|small|mid|medium|foreground|\bfg\b|near/, 'young'],
  [/clump|multi|coppice|cluster|group|twin|triple/, 'clump'],
  [/lean|bent|storm|saber|sabre|bowed|bow\b|arch|tilt|tip/, 'veteran'],
  [/birch|tree|fork|giant|elder|veteran|betula|stem/, 'birch'],
];
const OTHER =
  /rock|erratic|cliff|crag|outcrop|pine|spruce|larch|conifer|\bfir\b|cedar|grass|\bice|volcano|cone|basalt|stone|boulder|massif|peak|spur|ridge|river|lake|willow|shrub|bush|reed|treeline|grove|forest/;

export function kindOf(k, note = '', size = 0) {
  if (KINDS[k] && !(k === 'birch' && (note || size))) return k;
  k = String(k || '').toLowerCase();
  if (OTHER.test(k) && !/birch|log|snag|sapling/.test(k)) return null;
  const n = String(note || '').toLowerCase();
  if (/trunk/.test(k) && size >= 10 && !/log|fallen|down|lying|dead/.test(k + ' ' + n)) k = 'birch-young';
  for (const [re, name] of ALIAS)
    if (re.test(k)) {
      if (
        name === 'birch' &&
        !/veteran|fork|giant|elder|old|hero/.test(k) &&
        !/\b(old|veteran|forked|giant|ancient|monumental)\b/.test(n) &&
        !/\blean|clump|multi-stem|coppice/.test(n) &&
        (size > 0 || n)
      )
        return 'young';
      if (name === 'birch' && n) {
        if (/\blean|storm-bent|saber|sabre|bent over|tipped/.test(n) && !/fork|giant/.test(k)) return 'veteran';
        if (/clump|multi-stem|coppice/.test(n) && !/second stem|of that clump/.test(n) && !/fork|giant|veteran/.test(k))
          return 'clump';
      }
      return name;
    }
  return null;
}

export const sizeOf = (kind, form) =>
  form === 'sapling'
    ? 4
    : form === 'tall'
      ? 16
      : form === 'short'
        ? kind === 'log'
          ? 4
          : 3
        : form === 'prop'
          ? 5
          : form === 'stump'
            ? 1.1
            : form === 'low' || form === 'lowr'
              ? 1.8
              : form === 'few'
                ? 3
                : KINDS[kind].size;

const SKEL = new Map();
export function skeleton(kind, seed, form = '') {
  const key = kind + ':' + seed + ':' + form;
  if (!SKEL.has(key)) {
    if (SKEL.size > 12) SKEL.clear();
    SKEL.set(key, KINDS[kind].grow(seed, form || ''));
  }
  return SKEL.get(key);
}

function crownAO(T) {
  if (T.aoF) return T.aoF;
  let lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const t of T.twigs)
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], t.p[c]);
      hi[c] = Math.max(hi[c], t.p[c]);
    }
  if (!T.twigs.length) return (T.aoF = () => 0.9);
  const n = 16,
    ext = hi.map((h, c) => Math.max(0.5, h - lo[c]) + 0.01),
    g = new Float32Array(n * n * n);
  const id = (x, y, z) => {
    const i = clamp((((x - lo[0]) / ext[0]) * n) | 0, 0, n - 1),
      j = clamp((((y - lo[1]) / ext[1]) * n) | 0, 0, n - 1),
      k = clamp((((z - lo[2]) / ext[2]) * n) | 0, 0, n - 1);
    return (j * n + k) * n + i;
  };
  const vol = (ext[0] * ext[1] * ext[2]) / (n * n * n);
  for (const t of T.twigs)
    for (let i = 1; i < t.n; i++) {
      const p = t.p,
        l = Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]);
      g[id(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])] += (l * (t.r0 + t.r1)) / vol;
    }
  const V = new Float32Array(n * n * n),
    dirs = [
      [0, 1, 0],
      [1, 1, 0],
      [-1, 1, 0],
      [0, 1, 1],
      [0, 1, -1],
      [1, 0, 1],
      [-1, 0, -1],
      [1, 0, -1],
      [-1, 0, 1],
    ];
  const cs = (ext[0] + ext[1] + ext[2]) / 3 / n;
  for (let j = 0; j < n; j++)
    for (let k = 0; k < n; k++)
      for (let i = 0; i < n; i++) {
        let v = 0;
        for (const d of dirs) {
          let s = 0;
          for (let q = 1; q < n; q++) {
            const a = i + d[0] * q,
              b = j + d[1] * q,
              c = k + d[2] * q;
            if (a < 0 || b < 0 || c < 0 || a >= n || b >= n || c >= n) break;
            s += g[(b * n + c) * n + a];
          }
          v += Math.exp(-s * cs * 2.5);
        }
        V[(j * n + k) * n + i] = v / dirs.length;
      }
  return (T.aoF = (x, y, z) => 0.55 + 0.45 * V[id(x, y, z)]);
}

function twigLoad(t, amt) {
  if (t.lvl > 2 || t.r0 < 0.0075 || t.keep > 0.5 || t.n < 3) return null;
  const p = t.p,
    S = [0],
    D = [];
  for (let i = 1; i < t.n; i++) {
    const x = p[i * 3] - p[i * 3 - 3],
      y = p[i * 3 + 1] - p[i * 3 - 2],
      z = p[i * 3 + 2] - p[i * 3 - 1],
      l = Math.hypot(x, y, z) || 1e-6;
    S.push(S[i - 1] + l);
    D.push([x / l, y / l, z / l]);
  }
  const L = S[t.n - 1];
  if (L < 0.6) return null;
  const plan = limbRuns(
    (s) => {
      let i = 0;
      while (i < D.length - 1 && S[i + 1] < s) i++;
      return { d: D[i], r: lerp(t.r0, t.r1, s / L) };
    },
    0,
    L * 0.85,
    t.keep,
    { minR: 0.003, minRun: 0.6, k: 1, forks: [0.05] },
  );
  if (!plan.runs.length) return null;
  return Float32Array.from(S, (s) => sat(plan.depth(s) * amt));
}

function groundOf(T, G, lod, seed) {
  if (T.ground) T.ground(G, lod, T);
  else if (T.foot) {
    let ex = 0;
    for (const f of T.foot) ex = Math.max(ex, Math.hypot(f.x, f.z) + f.r);
    const reach = T.reach ?? 0.9,
      E = ex + reach * 1.9;
    drift(G, {
      ex: E,
      ez: E,
      cs: G.cs || [0.06, 0.12, 0.25][lod] * Math.max(1, E / 2.5),
      reach,
      height: T.driftH ?? 0.12,
      seed: seed,
      wind: [0.8, -0.5],
      dist: (x, z) => {
        let d = 1e9;
        for (const f of T.foot) d = Math.min(d, Math.hypot(x - f.x, z - f.z) - f.r);
        return d;
      },
    });
  }
}

export function driftField(kind, seed, cs = 0.08, wind = null, form = '') {
  const K = kindOf(kind);
  if (seed == null) seed = KINDS[K].seed;
  const G = { field: {}, cs, wind },
    T = skeleton(K, seed, form);
  groundOf(T, G, 0, seed);
  if (!G.field.H) return null;
  let top = T.H || 0;
  for (const t of T.twigs) for (let i = 1; i < t.p.length; i += 3) if (t.p[i] > top) top = t.p[i];
  G.field.info = {
    radius: T.r0,
    top,
    colliders: T.colliders || (T.foot || []).map((f) => ({ a: [f.x, 0, f.z], b: [f.x, 3, f.z], r: f.r })),
  };
  return G.field;
}

export function generate(kind, seed, lod = 0, opts = {}) {
  const K = kindOf(kind);
  if (!K || !KINDS[K]) throw new Error('unknown hero kind ' + kind);
  if (seed == null) seed = KINDS[K].seed;
  if (typeof seed !== 'number') seed = hashStr(String(seed)) % 100000;
  lod = clamp(lod | 0, 0, 2);
  const t0 = Date.now();
  fields();
  const T = skeleton(K, seed, opts.form);
  for (const A of T.axes) A.surf = null;
  const out = { M: new Mesh(lod ? 30000 : 150000), extra: [], G: new Mesh(4096) };
  if (opts.grown) {
    out.M.axes = [];
    out.M.caps = [];
  }
  KINDS[K].mesh(T, lod, out, opts);
  const M = out.M;
  const grown = opts.grown ? settle(T, M, lod, opts) : null;
  const cards = opts.sprays && T.G && !T.lying;
  let LF = null;
  if (cards) {
    const key = (opts.sun || []).map((v) => v.toFixed(2)).join();
    if (T.lfKey !== key) {
      T.LF = crownLight(T, opts.sun);
      T.lfKey = key;
    }
    LF = T.LF;
  }
  const aoF = LF ? (x, y, z) => LF(x, y, z)[0] : crownAO(T);
  if (T.twigs.length > 200 && !T.lying)
    for (let i = 0; i < M.n; i++) {
      const y = M.P[i * 3 + 1];
      if (y > 3)
        M.AO[i] *= lerp(
          1,
          LF ? 0.55 + 0.45 * aoF(M.P[i * 3], y, M.P[i * 3 + 2]) : aoF(M.P[i * 3], y, M.P[i * 3 + 2]),
          sstep(3, 6, y),
        );
    }
  const parts = { solid: { i0: 0, ni: M.ni, v0: 0, nv: M.n } };
  if (opts.ground !== false) {
    const G = out.G;
    G.wind = opts.wind;
    groundOf(T, G, lod, seed);
    parts.ground = M.append(G);
  }
  const segs = [];
  const i0 = M.ni,
    v0 = M.n;
  let sprays = null,
    sunVis = null,
    load1 = null;
  if (LF) {
    const all = crownSprays(T).filter(
      (s) =>
        !(
          opts.cut &&
          (opts.cut(s.root) ||
            opts.cut({
              p: [...s.a, (s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2, ...s.b],
              n: 3,
            }))
        ),
    );
    const keep = Math.min(
      [1, 0.7, 0.45][lod] * (opts.twigs ?? 1),
      opts.maxSprays ? (opts.maxSprays * [1, 0.7, 0.45][lod]) / Math.max(1, all.length) : 1,
    );
    const order = all
      .slice()
      .sort((a, b) => a.rank - b.rank)
      .slice(0, Math.max(1, Math.round(all.length * keep)));
    const k = all.length / Math.max(1, order.length),
      grow = Math.min(1.3, Math.pow(k, 0.25)),
      gk = Math.min(1.5, k / (grow * grow));
    sprays = new Float32Array(order.length * 16);
    order.forEach((s, i) => {
      const m = [0, 1, 2].map((c) => lerp(s.a[c], s.b[c], 0.55)),
        l = LF(...m),
        hw = s.L * HW * s.wid * grow;
      const a = s.a.map((v, c) => lerp(m[c], v, grow)),
        b = s.b.map((v, c) => lerp(m[c], v, grow));
      sprays.set(
        [
          a[0],
          a[1],
          a[2],
          hw,
          b[0],
          b[1],
          b[2],
          s.gain * gk,
          s.col[0],
          s.col[1],
          s.col[2],
          l[0],
          s.sway,
          l[1],
          s.tpl,
          s.flip,
        ],
        i * 16,
      );
    });
    const sk = T.twigs.filter(
      (t) =>
        t.lvl <= 2 ||
        t.p[1] <= 0.6 ||
        (t.par && t.par.low) ||
        (!t.par && t.lvl === 3 && t.keep < 0.3) ||
        (t.lvl === 3 && t.par && t.keep < 0.3 && lod === 0),
    );
    for (const t of sk) if (t.p[1] <= 0.6 || t.par?.low) t.low = 1;
    const list = out.extra.concat(sk.filter((t) => lod < 2 || t.lvl <= 1 || t.r0 > 0.007 || t.low));
    const amt = opts.snow ?? 1;
    if (amt > 0) for (const t of list) if (!t.axis && t.load === undefined) t.load = twigLoad(t, amt);
    load1 = [];
    meshTwigs(M, segs, { twigs: list }, lod, {
      load1,
      ao: aoF,
      cut: opts.cut,
      limbs: 1,
      px: Math.max(opts.px || 0, 0.006) * 1.5,
      maxSegs: opts.maxSegs ? opts.maxSegs * [1, 0.5, 0.25][lod] : 0,
      noMesh: true,
      keep: 1,
    });
    sunVis = new Float32Array(segs.length / 16);
    for (let i = 0; i < sunVis.length; i++) {
      sunVis[i] = LF(segs[i * 16 + 4], segs[i * 16 + 5], segs[i * 16 + 6])[1];
      segs[i * 16 + 14] = Math.min(segs[i * 16 + 14], 1.6);
    }
  } else
    meshTwigs(M, segs, { twigs: out.extra.length ? out.extra.concat(T.twigs) : T.twigs }, lod, {
      ao: aoF,
      cut: opts.cut,
      mass: T.mass,
      px: opts.px,
      maxSegs: opts.maxSegs ? opts.maxSegs * [1, 0.5, 0.25][lod] : 0,
      noMesh: opts.twigMesh === false,
      keep: (opts.twigs ?? 1) * Math.min(1, (T.maxTwigs ?? 9000) / Math.max(1, T.twigs.length)),
    });
  parts.twigs = { i0, ni: M.ni - i0, v0, nv: M.n - v0 };
  const n = M.n,
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      const v = M.P[i * 3 + c];
      if (v < lo[c]) lo[c] = v;
      if (v > hi[c]) hi[c] = v;
    }
  for (let i = 0; i < segs.length; i += 16)
    for (let c = 0; c < 3; c++) {
      const v = segs[i + 4 + c];
      if (v < lo[c]) lo[c] = v;
      if (v > hi[c]) hi[c] = v;
    }
  if (sprays)
    for (let i = 0; i < sprays.length; i += 16)
      for (let c = 0; c < 3; c++) {
        const v = sprays[i + 4 + c];
        if (v < lo[c]) lo[c] = v;
        if (v > hi[c]) hi[c] = v;
      }
  for (const A of T.axes) A.surf = null;
  return {
    grown,
    sprays,
    sunVis,
    load1,
    crownInfo: LF ? T.crown : null,
    ...(opts.keepAxes ? { axes: M.axes || [], caps: M.caps || [] } : {}),
    kind: K,
    seed,
    lod,
    positions: M.P.slice(0, n * 3),
    normals: M.N.slice(0, n * 3),
    indices: M.I.slice(0, M.ni),
    albedo: M.C.slice(0, n * 3),
    roughness: M.R.slice(0, n),
    ao: M.AO.slice(0, n),
    material: M.M.slice(0, n),
    uvs: M.UV.slice(0, n * 2),
    aux: M.X.slice(0, n * 4),
    base: M.B.slice(0, n * 3),
    sway: M.W.slice(0, n),
    dscale: M.K.slice(0, n),
    twigs: new Float32Array(segs),
    twigStride: 16,
    parts,
    bounds: { min: lo, max: hi },
    info: {
      height: T.H,
      radius: T.r0,
      size: sizeOf(K, opts.form),
      form: opts.form || '',
      foot: T.foot || [],
      length: T.L,
      lying: !!T.lying,
      hoops: T.low ? 0.95 : K === 'log' ? 1 : K === 'snag' ? 0.7 : (T.hoops ?? 0.35),
      colliders: T.colliders || (T.foot || []).map((f) => ({ a: [f.x, 0, f.z], b: [f.x, 3, f.z], r: f.r })),
    },
    stats: {
      verts: n,
      tris: M.ni / 3,
      solidTris: parts.solid.ni / 3,
      twigSegs: segs.length / 16,
      sprays: sprays ? sprays.length / 16 : 0,
      ms: Date.now() - t0,
    },
  };
}
