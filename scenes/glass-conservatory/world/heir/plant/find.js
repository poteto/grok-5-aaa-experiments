import * as KNOWN from './known.js';
import { Grid, Cloud, runsOf as runs, CLASS, KINDS, fract, scaleOf } from './util.js';
import { adopted, spansOf } from './adopt.js';

import { kth } from '../../../fast/cpu/kth.js';

export const SPECIES_KIND = {
  fig: 'tree',
  ficus2: 'tree',
  lyrata: 'tree',
  kentia: 'palm',
  areca: 'palm',
  fanpalm: 'palm',
  treefern: 'treefern',
  monstera: 'broadleaf',
  alocasia: 'broadleaf',
  colocasia: 'broadleaf',
  philodendron: 'broadleaf',
  banana: 'broadleaf',
  strelitzia: 'broadleaf',
  calathea: 'broadleaf',
  begonia: 'broadleaf',
  bromeliad: 'broadleaf',
  fern: 'fern',
  nest: 'fern',
  staghorn: 'fern',
  airfern: 'fern',
  maiden: 'maidenhair',
  shrub: 'shrub',
  cover: 'cover',
  litter: 'cover',
  lantana: 'flower',
  clivia: 'flower',
  canna: 'flower',
  impatiens: 'flower',
  orchid: 'flower',
  pothos: 'climber',
  creeper: 'climber',
  hanging: 'hanging',
  lily: 'lily',
  marginal: 'shrub',
};
const CLASS_KIND = [
  null,
  'palm',
  'palm',
  'palm',
  'broadleaf',
  'broadleaf',
  'broadleaf',
  'broadleaf',
  'fern',
  'treefern',
  'maidenhair',
  'fern',
  'tree',
  'climber',
  'broadleaf',
  'shrub',
  'shrub',
  'broadleaf',
  'broadleaf',
  'flower',
  'broadleaf',
  'broadleaf',
  'cover',
  'shrub',
];
const CLASS_SP = {
  1: 'kentia',
  2: 'areca',
  3: 'fanpalm',
  4: 'banana',
  5: 'strelitzia',
  6: 'aroid',
  7: 'colocasia',
  8: 'fern',
  9: 'treefern',
  10: 'maiden',
  11: 'nest',
  12: 'fig',
  13: 'vine',
  14: 'calathea',
  15: 'shrub',
  16: 'grass',
  18: 'bromeliad',
  19: 'orchid',
  21: 'herb',
  22: 'moss',
};
const SPECIES_CLASS = {
  kentia: 1,
  areca: 2,
  fanpalm: 3,
  banana: 4,
  strelitzia: 5,
  monstera: 6,
  philodendron: 6,
  alocasia: 6,
  colocasia: 7,
  fern: 8,
  treefern: 9,
  maiden: 10,
  nest: 11,
  fig: 12,
  ficus2: 12,
  lyrata: 12,
  pothos: 13,
  creeper: 13,
  hanging: 13,
  calathea: 14,
  shrub: 15,
  lantana: 15,
  marginal: 16,
  begonia: 21,
  impatiens: 21,
  bromeliad: 18,
  orchid: 19,
  staghorn: 8,
  airfern: 8,
  canna: 4,
  clivia: 16,
  cover: 21,
};
const EPI = new Set(['staghorn', 'airfern', 'bromeliad', 'orchid']);
const HOSTS = new Set(['tree', 'palm', 'treefern']);
const B2 = [
  'fern',
  'maiden',
  'impatiens',
  'fern',
  'maiden',
  'impatiens',
  'fern',
  'maiden',
  'clivia',
  'fern',
  'maiden',
  'clivia',
];

let TABLE = null;
function table() {
  if (TABLE) return TABLE;
  const bySlot = new Map(),
    byInst = new Map(),
    rows = [];
  for (const [s, slot, iph, x, y, z, h, r, flags, fold] of KNOWN.ROWS) {
    const row = {
      sp: KNOWN.SPECIES[s],
      slot,
      iph,
      root: [x, y, z],
      h,
      r,
      pot: !!(flags & 1),
      hosted: !!(flags & 2),
      comp: !!(flags & 8),
      folded: !!(flags & 16),
      gen: slot <= 1365 ? 'canopy' : 'understory',
    };
    rows.push(row);
    bySlot.set(slot, row);
    for (const f of fold || []) bySlot.set(f, row);
    if (iph >= 0) byInst.set(Math.round(iph * 1e6), row);
  }
  return (TABLE = { bySlot, byInst, rows });
}

const LEAFY =
  /^(leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|blossom|flor|plant|grass|needle|veget|vine|canopy)/i;
const WOODY = /^(bark|trunk|branch|twig|stem|stalk|petiole|liana)/i;
const BUILT = /^(arch|struct|ground|prop|blind|build|terrain|ext|wing|fount|frame|fx|phys|anim|light)/i;
const GEN = /^(canopy|understory)$/;

const SIDE = new WeakMap();
const sideKey = (p) => p.instances || p.geometry?.position || p.sprays;
export const ledgerOf = (p) => p.hrLedger || SIDE.get(p) || (sideKey(p) && SIDE.get(sideKey(p))) || null;
export function noteLedger(p, L) {
  SIDE.set(p, L);
  const k = sideKey(p);
  if (k) SIDE.set(k, L);
}

export function roleOf(p, o = {}) {
  const g = p?.geometry;
  if (!g || !(g.position instanceof Float32Array) || !g.index || g.index.length < 3 || p.far || p.hrPlantSkip)
    return null;
  if (p.rig || p.skin || p.bind || g.skin || p.dynamic || p.soft || p.records || p.flow || p.transform) return null;
  if (g.index.length === 3 && g.index[0] === g.index[1]) return null;
  const name = p.name || '',
    gen = p.gen || '',
    mat = String(p.mat || p.material?.name || '');
  if (p.hrPlant || p.hrLedger) return 'plant';
  if (p.meta?.land) return null;
  if (o.adopt !== true && (/^hrExtra/.test(name) || gen === 'hrCanopy' || gen === 'veil' || /^veil-/.test(name)))
    return null;
  if (p.meta?.soilA)
    return o.litter === false
      ? null
      : p.meta.soilA === 2
        ? 'skin'
        : p.meta.soilA === 1 || p.meta.soilA === 3
          ? 'litter'
          : null;
  if (/^detail-(cushion|mosscore)/.test(name)) return 'skin';
  if (p.bk || p.bkTag) return 'plant';
  if (adopted(p)) return o.adopt === false ? null : 'plant';
  if (p.keep || p.material || p.settle === 'fixed' || p.settle === 'ignore') return null;
  if (BUILT.test(gen)) return null;
  if (!(LEAFY.test(mat) || WOODY.test(mat))) return null;
  if (o.adopt === false && !(GEN.test(gen) || gen === 'detail' || gen === 'sprays')) return null;
  return 'plant';
}

function family(p) {
  const n = p.name || '';
  if (p.bk || p.bkTag) return 'bk';
  if (/^terrace-/.test(n)) return 'rough';
  if (adopted(p)) return 'x:' + (p.hrFol || n.split(/[-_]/).slice(0, 2).join('-').replace(/\d+$/, ''));
  if (/-tr$/.test(n)) return 'tr';
  if (/^(canopy|under)-\d+_\d+-/.test(n)) return 'g';
  if (/^under-bloom2-/.test(n)) return 'b2';
  if (/^under-spread-/.test(n)) return 'spread';
  if (/^under-corridor-/.test(n)) return 'corr';
  if (/^under-fore-/.test(n)) return 'fore';
  if (/^under-fern-regrown/.test(n)) return 'fern';
  if (p.gen === 'detail') return 'detail';
  if (p.gen === 'sprays' || /^sprays/.test(n)) return 'sprays';
  return 'x:' + (p.gen || '') + ':' + n.replace(/[-_]?(leaf|bark|wood|stem|leaves|bloom|trunk)[^]*$/i, '');
}

const phaseKey = (y) => (y < 0 ? -1 - (((-y - 1) >> 10) & 63) : Math.round(y * 4096));

function newGroup(id, fam, key) {
  return {
    id,
    fam,
    key,
    lo: [1e9, 1e9, 1e9],
    hi: [-1e9, -1e9, -1e9],
    nv: 0,
    tris: 0,
    wood: 0,
    leaf: 0,
    cls: null,
    petal: 0,
    pad: 0,
    still: 0,
    base: null,
    bw: 1e9,
    foot: null,
    wfoot: null,
    wtop: -1e9,
    sx: 0,
    sy: 0,
    sz: 0,
    sn: 0,
    pts: [],
    wpts: [],
    meshes: [],
    runs: [],
    inst: [],
    sprays: [],
    plant: null,
    name: '',
    gen: '',
    first: null,
    stem: 0,
    bark: -1,
    col: [0, 0, 0],
    cn: 0,
    pcol: [0, 0, 0],
    pn: 0,
  };
}
function grow(G, x, y, z) {
  const a = G.lo,
    b = G.hi;
  if (x < a[0]) a[0] = x;
  if (y < a[1]) a[1] = y;
  if (z < a[2]) a[2] = z;
  if (x > b[0]) b[0] = x;
  if (y > b[1]) b[1] = y;
  if (z > b[2]) b[2] = z;
}

function scan(G, P, W, a, b, st, wood) {
  const lo = G.lo,
    hi = G.hi;
  let x0 = lo[0],
    y0 = lo[1],
    z0 = lo[2],
    x1 = hi[0],
    y1 = hi[1],
    z1 = hi[2];
  let lw = 1e9,
    lv = a,
    foot = G.foot ? G.foot[1] : 0,
    hasFoot = !!G.foot,
    fv = -1,
    still = 0;
  if (wood) {
    let wf = G.wfoot ? G.wfoot[1] : 0,
      hasWf = !!G.wfoot,
      wv = -1,
      top = G.wtop;
    for (let v = a; v <= b; v += st) {
      const q = v * 3,
        x = P[q],
        y = P[q + 1],
        z = P[q + 2];
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (z < z0) z0 = z;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      if (z > z1) z1 = z;
      if (!hasFoot || y < foot) {
        hasFoot = true;
        foot = y;
        fv = v;
      }
      const w = W ? W[v * 4] : 0;
      if (w < lw) {
        lw = w;
        lv = v;
      }
      if (!hasWf || y < wf) {
        hasWf = true;
        wf = y;
        wv = v;
      }
      if (y > top) top = y;
      if ((v & 3) === 0) G.wpts.push(x, y, z);
    }
    if (wv >= 0) G.wfoot = [P[wv * 3], P[wv * 3 + 1], P[wv * 3 + 2]];
    G.wtop = top;
  } else {
    for (let v = a; v <= b; v += st) {
      const q = v * 3,
        x = P[q],
        y = P[q + 1],
        z = P[q + 2];
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (z < z0) z0 = z;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      if (z > z1) z1 = z;
      if (!hasFoot || y < foot) {
        hasFoot = true;
        foot = y;
        fv = v;
      }
      if (W) {
        const w = W[v * 4];
        if (w < lw) {
          lw = w;
          lv = v;
        }
        if (w <= 0 && W[v * 4 + 2] <= 0) still += st;
      } else if (0 < lw) {
        lw = 0;
        lv = v;
      }
    }
    if (still) G.still += still;
  }
  lo[0] = x0;
  lo[1] = y0;
  lo[2] = z0;
  hi[0] = x1;
  hi[1] = y1;
  hi[2] = z1;
  if (fv >= 0) G.foot = [P[fv * 3], P[fv * 3 + 1], P[fv * 3 + 2]];
  if (wood && b - a < 8) G.wpts.push(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]);
  if (lw < G.bw || (lw === G.bw && G.base && P[lv * 3 + 1] < G.base[1])) {
    G.bw = lw;
    G.base = [P[lv * 3], P[lv * 3 + 1], P[lv * 3 + 2]];
  }
}
function ownRun(own, id, a, b) {
  if (b - a < 32) {
    for (let v = a; v <= b; v++) own[v] = id;
  } else own.fill(id, a, b + 1);
}
function growInst(G, A, M, q, keep, stp) {
  const lo = G.lo,
    hi = G.hi,
    m0 = M[q],
    m1 = M[q + 1],
    m2 = M[q + 2],
    m3 = M[q + 3],
    m4 = M[q + 4],
    m5 = M[q + 5],
    m6 = M[q + 6],
    m7 = M[q + 7],
    m8 = M[q + 8],
    m9 = M[q + 9],
    m10 = M[q + 10],
    m11 = M[q + 11];
  let x0 = lo[0],
    y0 = lo[1],
    z0 = lo[2],
    x1 = hi[0],
    y1 = hi[1],
    z1 = hi[2];
  for (let k = 0; k < A.length; k += 3) {
    const x = A[k],
      y = A[k + 1],
      z = A[k + 2];
    const a = m0 * x + m1 * y + m2 * z + m3,
      b = m4 * x + m5 * y + m6 * z + m7,
      c = m8 * x + m9 * y + m10 * z + m11;
    if (a < x0) x0 = a;
    if (b < y0) y0 = b;
    if (c < z0) z0 = c;
    if (a > x1) x1 = a;
    if (b > y1) y1 = b;
    if (c > z1) z1 = c;
    if (keep && k % stp === 0) G.pts.push(a, b, c);
  }
  lo[0] = x0;
  lo[1] = y0;
  lo[2] = z0;
  hi[0] = x1;
  hi[1] = y1;
  hi[2] = z1;
}

function protoOf(g, wood, bk) {
  const P = g.position,
    W = g.wind,
    E = g.extra,
    C = g.color,
    I = g.index,
    n = P.length / 3;
  const live = new Uint8Array(n);
  for (let i = 0; i < I.length; i++) live[I[i]] = 1;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let cx = 0,
    cy = 0,
    cz = 0,
    m = 0,
    bw = 1e9,
    base = [0, 0, 0],
    petal = 0,
    still = 0,
    ph = null;
  const cls = {},
    col = [0, 0, 0],
    pcol = [0, 0, 0];
  let cn = 0,
    pn = 0;
  const st = Math.max(1, (n / 1500) | 0);
  for (let v = 0; v < n; v += st) {
    if (!live[v]) continue;
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2];
    if (x < lo[0]) lo[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (x > hi[0]) hi[0] = x;
    if (y > hi[1]) hi[1] = y;
    if (z > hi[2]) hi[2] = z;
    cx += x;
    cy += y;
    cz += z;
    m++;
    if (W) {
      const w = W[v * 4];
      if (w < bw) {
        bw = w;
        base = [x, y, z];
      }
      if (w <= 0 && W[v * 4 + 2] <= 0) still++;
      else if (ph === null) ph = W[v * 4 + 1];
    }
    if (E && !wood) {
      const md = Math.floor(E[v * 4] + 0.005),
        c = Math.min(31, Math.floor(Math.max(E[v * 4 + 2] + 1e-4, 0)) >> 5);
      if (!bk) cls[c] = (cls[c] || 0) + 1;
      const pet = bk ? md === 1 : md === 4;
      if (pet) petal++;
      if (C) {
        const A = pet ? pcol : col;
        A[0] += C[v * 4];
        A[1] += C[v * 4 + 1];
        A[2] += C[v * 4 + 2];
        if (pet) pn++;
        else cn++;
      }
    }
  }
  if (!m) return null;
  const pts = [];
  const want = 24,
    step = Math.max(1, Math.floor(I.length / 3 / want));
  for (let t = 0; t < I.length; t += step * 3) {
    const v = I[t] * 3;
    pts.push(P[v], P[v + 1], P[v + 2]);
  }
  let top = 0;
  for (const [c, k] of Object.entries(cls)) if (!top || k > cls[top]) top = +c;
  return {
    lo,
    hi,
    c: [cx / m, cy / m, cz / m],
    base,
    pts: Float32Array.from(pts),
    cls: top,
    petal: petal / m,
    still: still / m,
    ph,
    tris: I.length / 3,
    col: cn ? col.map((v) => v / cn) : null,
    pcol: pn ? pcol.map((v) => v / pn) : null,
  };
}

export function find(parts, recs = [], o = {}) {
  const ground = o.ground || (() => 0),
    T = o.known === false ? { bySlot: new Map(), byInst: new Map(), rows: [] } : table();
  const groups = [],
    byKey = new Map(),
    meshes = [],
    insts = [],
    skins = [],
    sprays = [];
  const grp = (fam, key, p) => {
    const k = fam + '|' + key;
    let G = byKey.get(k);
    if (!G) {
      G = newGroup(groups.length, fam, key);
      groups.push(G);
      byKey.set(k, G);
      if (p) {
        G.name = p.name || '';
        G.gen = p.gen || '';
        G.hint = p.hrPlant;
        if (adopted(p)) G.x = p.hrFol || fam.slice(2);
      }
    }
    return G;
  };
  const protos = new Map();
  const led = (e, p) => {
    const G = grp('led', e.key, p);
    G.led = e;
    G.cls ||= {};
    return G;
  };
  const split = new Map();
  const near1 = (k, x, z, d) => {
    let L = split.get(k);
    if (!L) split.set(k, (L = []));
    for (const q of L) if (Math.hypot(q[0] - x, q[1] - z) < d) return q[2];
    const id = k + '@' + L.length;
    L.push([x, z, id]);
    return id;
  };
  parts.forEach((p, pi) => {
    const role = roleOf(p, o);
    if (!role) return;
    const g = p.geometry,
      mat = String(p.mat || ''),
      X0 = adopted(p),
      wood = WOODY.test(mat) || (X0 && /bark|trunk|wood|stem/i.test(mat + ' ' + (p.name || ''))),
      fam = role === 'litter' ? 'litter' : family(p),
      bk = fam === 'bk';
    if (role === 'skin') {
      skins.push({ pi, p });
      return;
    }
    if (p.instances) {
      if (p.instances.length < 16) return;
      let pr = protos.get(g);
      if (pr === undefined) protos.set(g, (pr = protoOf(g, wood, bk)));
      if (!pr) return;
      const M = p.instances,
        n = M.length / 16,
        S = { pi, p, pr, own: new Int32Array(n).fill(-1), fam, wood };
      insts.push(S);
      const LD = ledgerOf(p),
        LG = LD && LD.n === n ? LD.list : null;
      const name = p.name || '',
        stamp = /-i-s_([a-z0-9]+)_/.exec(name),
        world = Math.hypot(pr.c[0], pr.c[2]) > 1.2 && Math.hypot(pr.base[0], pr.base[2]) > 0.8;
      for (let i = 0; i < n; i++) {
        const q = i * 16,
          sc = scaleOf(M, q);
        if (sc < 1e-4) continue;
        const X = (x, y, z) => [
          M[q] * x + M[q + 1] * y + M[q + 2] * z + M[q + 3],
          M[q + 4] * x + M[q + 5] * y + M[q + 6] * z + M[q + 7],
          M[q + 8] * x + M[q + 9] * y + M[q + 10] * z + M[q + 11],
        ];
        const at = world ? X(...pr.base) : [M[q + 3], M[q + 7], M[q + 11]];
        let G;
        if (LG?.[i]) G = led(LG[i], p);
        else if (role === 'litter') G = grp('litter', cellKey(at[0], at[2], 0.5), p);
        else if (stamp) {
          const k = Math.round(M[q + 12] * 1e6);
          G = grp(
            'i:' + p.gen,
            k + ':' + Math.round(at[0] * 50) + ':' + Math.round(at[1] * 50) + ':' + Math.round(at[2] * 50),
            p,
          );
          if (!G.nv) {
            G.iph = M[q + 12];
            G.ik = k;
          }
        } else if ((GEN.test(p.gen || '') || X0) && M[q + 12] !== 0) {
          const k = Math.round(M[q + 12] * 1e6),
            gf = X0 ? fam : 'i:' + p.gen;
          G = grp(gf, X0 ? 'i' + k : k, p);
          if (G.nv && Math.hypot(G.first[0] - at[0], G.first[2] - at[2]) > 4)
            G = grp(gf, near1('i' + k, at[0], at[2], 2.5), p);
          if (!G.nv) {
            G.iph = M[q + 12];
            G.ik = k;
          }
        } else if (p.hrPlant?.id != null) G = grp(fam, p.hrPlant.id, p);
        else G = grp('i:' + pi, i, p);
        if (!G.nv) {
          G.first = at;
          G.instOnly = true;
          G.stamp = stamp ? stamp[1] : null;
          G.cls = {};
        }
        S.own[i] = G.id;
        G.inst.push(S, i);
        G.tris += pr.tris;
        G.nv += 1;
        if (wood) G.wood += pr.tris;
        else {
          G.leaf += pr.tris;
          G.cls[pr.cls] = (G.cls[pr.cls] || 0) + pr.tris;
          G.petal += pr.petal * pr.tris;
          G.still += pr.still * pr.tris;
          if (pr.col) {
            for (let k = 0; k < 3; k++) G.col[k] += pr.col[k];
            G.cn++;
          }
          if (pr.pcol) {
            for (let k = 0; k < 3; k++) G.pcol[k] += pr.pcol[k];
            G.pn++;
          }
        }
        const A = pr.pts,
          keep = G.pts.length < 900 || (i & 3) === 0,
          stp = G.inst.length > 20 ? 9 : 3;
        growInst(G, A, M, q, keep, stp);
        G.sx += at[0];
        G.sy += at[1];
        G.sz += at[2];
        G.sn++;
        if (!G.foot || at[1] < G.foot[1]) G.foot = at;
      }
      return;
    }
    const P = g.position,
      W = g.wind,
      E = g.extra,
      C = g.color,
      nv = P.length / 3,
      R = runs(g),
      own = new Int32Array(nv).fill(-1);
    const S = { pi, p, own, fam, wood, R, dirty: false };
    meshes.push(S);
    let spanOf = null;
    const LD = ledgerOf(p),
      LG = LD && LD.n === nv ? LD.list : null;
    if (!LG && bk && p.bkSpans) {
      spanOf = new Int32Array(R.n).fill(-1);
      const byPh = new Map(p.bkSpans.map((s, i) => [phaseKey(Math.fround(s[4])), i]));
      const fresh = p.bkSpans.length && p.bkSpans[p.bkSpans.length - 1][1] === g.index.length;
      let j = 0,
        last = -1;
      for (let r = 0; r < R.n; r++) {
        if (fresh) {
          while (j < p.bkSpans.length - 1 && R.T0[r] >= p.bkSpans[j][1]) j++;
          spanOf[r] = j;
          continue;
        }
        let s = -1;
        for (let v = R.V0[r]; v <= R.V1[r]; v++) {
          const w = W[v * 4 + 1];
          if (w !== 0) {
            s = byPh.get(phaseKey(w)) ?? -1;
            break;
          }
        }
        spanOf[r] = s;
      }
      if (!fresh) {
        for (let r = 0; r < R.n; r++) {
          if (spanOf[r] >= 0) {
            last = spanOf[r];
            continue;
          }
          let nx = -1;
          for (let q = r + 1; q < R.n && q < r + 400; q++)
            if (spanOf[q] >= 0) {
              nx = spanOf[q];
              break;
            }
          const v = R.V0[r] * 3,
            d = (s) => (s < 0 ? 1e9 : Math.hypot(p.bkSpans[s][2][0] - P[v], p.bkSpans[s][2][2] - P[v + 2]));
          spanOf[r] = d(nx) < d(last) ? nx : last;
        }
      }
    }
    const keys = new Float64Array(R.n);
    const XS = X0 && !LG ? spansOf(p) : null,
      XL = XS?.list;
    let xi = 0;
    if (!spanOf && !LG && !XL) {
      let any = false;
      for (let r = 0; r < R.n; r++) {
        let k = 0;
        if (W && role !== 'litter') {
          const a = R.V0[r],
            b = R.V1[r];
          let y = W[a * 4 + 1];
          if (y === 0) {
            y = W[b * 4 + 1];
            if (y === 0)
              for (let v = a + 1; v < b; v++)
                if (W[v * 4 + 1] !== 0) {
                  y = W[v * 4 + 1];
                  break;
                }
          }
          k = phaseKey(y);
        }
        keys[r] = k;
        if (k) any = true;
      }
      if (any) {
        const near = (r, s) => {
          const a = R.V0[r] * 3,
            b = R.V0[s] * 3;
          return Math.abs(P[a] - P[b]) + Math.abs(P[a + 1] - P[b + 1]) + Math.abs(P[a + 2] - P[b + 2]) < 1.5;
        };
        let last = -1;
        for (let r = 0; r < R.n; r++) {
          if (keys[r]) last = r;
          else if (last >= 0 && near(r, last)) keys[r] = keys[last];
        }
        last = -1;
        for (let r = R.n - 1; r >= 0; r--) {
          if (keys[r]) last = r;
          else if (last >= 0 && near(r, last)) keys[r] = keys[last];
        }
      }
    }
    let lastK = NaN,
      G = null,
      cell = null,
      li = 0,
      lastE = null,
      lastG = null;
    const stride = Math.max(1, (nv / 60000) | 0);
    for (let r = 0; r < R.n; r++) {
      const a = R.V0[r],
        b = R.V1[r],
        nt = (R.T0[r + 1] - R.T0[r]) / 3;
      if (LG) {
        while (li < LG.length - 1 && LG[li][1] <= a) li++;
        const e = LG[li][2];
        if (e) {
          if (e === lastE) G = lastG;
          else {
            G = lastG = led(e, p);
            lastE = e;
          }
        } else {
          if (!cell || Math.hypot(cell.first[0] - P[a * 3], cell.first[2] - P[a * 3 + 2]) > 0.9)
            cell = grp(fam, pi + ':c' + r, p);
          G = cell;
        }
      } else if (XL) {
        while (xi < XL.length - 1 && XL[xi][1] <= a) xi++;
        const e = XL[xi][2];
        G = grp(fam, e ? e.key : pi + ':x', p);
        G.xs = e;
      } else if (fam === 'tr') G = grp('tr', near1('t', P[a * 3], P[a * 3 + 2], 2.2), p);
      else if (fam === 'rough') {
        const x = P[a * 3],
          y = P[a * 3 + 1],
          z = P[a * 3 + 2];
        if (wood) {
          if (
            !cell ||
            Math.hypot(cell.first[0] - x, cell.first[2] - z) > (cell.wtop - cell.wfoot[1] > 2 ? 1.4 : 0.5) ||
            Math.abs(cell.wfoot[1] - y) > (cell.wtop - cell.wfoot[1] > 2 ? 9 : 0.5)
          )
            cell = grp(fam, pi + ':c' + r, p);
          G = cell;
        } else G = grp(fam, 'l' + cellKey(x, z, 1.1), p);
      } else if (spanOf) {
        const k = spanOf[r];
        if (k !== lastK) {
          lastK = k;
          G = grp('bk', pi + ':' + k, p);
          if (k >= 0) {
            G.span = p.bkSpans[k];
          }
        }
      } else if (p.hrPlant?.id != null) G ||= grp(fam, p.hrPlant.id, p);
      else if (X0 && keys[r]) {
        const c = E && !wood ? Math.min(31, Math.floor(Math.max(E[a * 4 + 2] + 1e-4, 0)) >> 5) : 0,
          kk = keys[r] * 64 + (wood ? 63 : CLASS_KIND[c] ? KINDS.indexOf(CLASS_KIND[c]) + 1 : 0);
        if (kk !== lastK || !G || Math.hypot(G.first[0] - P[a * 3], G.first[2] - P[a * 3 + 2]) > 6) {
          lastK = kk;
          G = grp(fam, near1(fam + kk, P[a * 3], P[a * 3 + 2], 6), p);
          G.pk = keys[r];
        }
      } else if (keys[r]) {
        if (keys[r] !== lastK) {
          lastK = keys[r];
          G = grp(fam, keys[r], p);
        }
      } else {
        lastK = NaN;
        const x = P[a * 3],
          y = P[a * 3 + 1],
          z = P[a * 3 + 2];
        if (role === 'litter') G = grp('litter', cellKey(x, z, 0.5), p);
        else if (fam === 'sprays') {
          if (!cell || Math.hypot(cell.first[0] - x, cell.first[2] - z) > 6) cell = grp(fam, pi + ':' + r, p);
          G = cell;
        } else {
          if (!cell || Math.hypot(cell.first[0] - x, cell.first[1] - y, cell.first[2] - z) > 0.9)
            cell = grp(fam, pi + ':c' + r, p);
          G = cell;
        }
      }
      if (!G.first) G.first = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]];
      if (G.meshes[G.meshes.length - 1] !== S && !G.meshes.includes(S)) G.meshes.push(S);
      ownRun(own, G.id, a, b);
      G.runs.push(S, r);
      G.tris += nt;
      G.nv += b - a + 1;
      if (wood) {
        G.wood += nt;
        if (G.bark < 0 && E) G.bark = Math.floor(E[a * 4] + 0.005);
      } else {
        G.leaf += nt;
        if (E) {
          const md = Math.floor(E[a * 4] + 0.005);
          if (bk) {
            if (md === 1) {
              G.petal += nt;
              if (C) {
                G.pcol[0] += C[a * 4];
                G.pcol[1] += C[a * 4 + 1];
                G.pcol[2] += C[a * 4 + 2];
                G.pn++;
              }
            }
          } else {
            const c = Math.min(31, Math.floor(Math.max(E[a * 4 + 2] + 1e-4, 0)) >> 5);
            (G.cls ||= {})[c] = (G.cls[c] || 0) + nt;
            if (md === 4) {
              G.petal += nt;
              if (C) {
                G.pcol[0] += C[a * 4];
                G.pcol[1] += C[a * 4 + 1];
                G.pcol[2] += C[a * 4 + 2];
                G.pn++;
              }
            } else if (md === 7) G.pad += nt;
          }
        }
      }
      const st = b - a > 64 ? Math.max(stride, 2) : 1;
      scan(G, P, W, a, b, st, wood);
      const m = (a + b) >> 1;
      G.sx += P[m * 3];
      G.sy += P[m * 3 + 1];
      G.sz += P[m * 3 + 2];
      G.sn++;
      if (G.pts.length < 600 || (r * 2654435761) >>> 28 === 0) {
        G.pts.push(P[m * 3], P[m * 3 + 1], P[m * 3 + 2]);
        if (b - a > 200)
          for (let v = a; v <= b; v += ((b - a) / 12) | 0) G.pts.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      }
      if (
        !wood &&
        C &&
        (r & 7) === 0 &&
        E &&
        (Math.floor(E[m * 4] + 0.005) < (bk ? 1 : 3) || (X0 && E[m * 4] >= 19.5))
      ) {
        G.col[0] += C[m * 4];
        G.col[1] += C[m * 4 + 1];
        G.col[2] += C[m * 4 + 2];
        G.cn++;
      }
    }
  });
  const plants = [],
    grid = new Grid(1),
    wood = new Cloud(0.35, 16);
  const make = (G, f) => {
    const pl = {
      id: plants.length,
      kind: 'shrub',
      species: '',
      root: null,
      groups: [],
      host: null,
      guests: [],
      pot: false,
      src: G.fam,
      ...f,
    };
    plants.push(pl);
    join(pl, G);
    return pl;
  };
  const join = (pl, G) => {
    G.plant = pl;
    pl.groups.push(G);
  };
  const clsOf = (G) => {
    let top = 0,
      best = 0;
    if (G.cls)
      for (const c in G.cls)
        if (+c && G.cls[c] > best) {
          best = G.cls[c];
          top = +c;
        }
    return top;
  };
  const boxD = (G, x, y, z) =>
    Math.hypot(
      Math.max(G.lo[0] - x, 0, x - G.hi[0]),
      Math.max(G.lo[1] - y, 0, y - G.hi[1]),
      Math.max(G.lo[2] - z, 0, z - G.hi[2]),
    );
  const fits = (row, G) => {
    if (boxD(G, row.root[0], row.root[1] + lift(row), row.root[2]) > Math.max(0.6, row.r * 0.8 + 0.4)) return false;
    const c = clsOf(G),
      want = SPECIES_CLASS[row.sp];
    return !c || !want || c === want || G.leaf < 50;
  };
  const byRow = new Map();
  const call = {};
  const lift = (row) => {
    if (!o.moved) return 0;
    if (row.liftOf === call) return row.lift;
    const x = row.root[0],
      z = row.root[2],
      mv = o.moved(x, z),
      gr = ground(x, z),
      g0 = Math.max(0, mv),
      d = gr - g0;
    const l = Math.abs(d) < 0.25 && Math.abs(gr - mv) < 0.25 ? 0 : d;
    row.lift = l;
    row.liftOf = call;
    return l;
  };
  const known = (row, G) => {
    let pl = byRow.get(row);
    if (!pl) {
      const root = row.root.slice();
      let dy = lift(row);
      if (dy) {
        if (row.hosted || row.pot)
          dy = G.lo[1] - row.root[1] > 0.3 || G.hi[1] < row.root[1] ? G.lo[1] - row.root[1] : 0;
        else if (G.wfoot && Math.abs(G.wfoot[1] - (root[1] + dy)) < 0.6)
          dy = Math.max(dy - 0.2, Math.min(dy + 0.2, G.wfoot[1] - root[1] + 0.05));
        else if (G.lo[1] < root[1] + dy - 0.5 && !G.instOnly && G.wood) dy = 0;
        else if (G.lo[1] < root[1] + dy - 0.5) dy = Math.max(0, G.lo[1] - root[1]);
        root[1] += dy;
      }
      pl = make(G, {
        kind: SPECIES_KIND[row.sp] || 'shrub',
        species: row.sp,
        root,
        pot: row.pot,
        hosted: row.hosted,
        comp: row.comp,
        known: true,
        stamped: row.folded,
        slot: row.slot,
        src: row.gen,
      });
      byRow.set(row, pl);
      grid.add(row.root[0], row.root[2], pl);
    } else join(pl, G);
    return pl;
  };
  const rest = [];
  for (const G of groups) {
    G.c = clsOf(G);
    if (G.led) {
      const e = G.led,
        pl = make(G, { ...e.info, root: e.info.root.slice(), led: e });
      if (!pl.litter && !pl.patch) grid.add(pl.root[0], pl.root[2], pl);
      continue;
    }
    if (G.fam === 'g') {
      const row = T.bySlot.get(G.key);
      if (row && fits(row, G)) {
        known(row, G);
        continue;
      }
    } else if (G.x && !G.xs) {
      const row = G.ik != null ? T.byInst.get(G.ik) : G.pk != null ? T.bySlot.get(G.pk) : null;
      if (
        row &&
        (G.ik != null
          ? boxD(G, row.root[0], row.root[1] + lift(row), row.root[2]) < Math.max(1, row.r + 0.6) &&
            (!G.c || !SPECIES_CLASS[row.sp] || SPECIES_CLASS[row.sp] === G.c)
          : fits(row, G) && (G.c || G.wood))
      ) {
        known(row, G).x = G.x;
        continue;
      }
    } else if (G.ik != null) {
      const row = T.byInst.get(G.ik);
      if (
        row &&
        row.gen === G.gen &&
        G.stamp == null &&
        boxD(G, row.root[0], row.root[1] + lift(row), row.root[2]) < Math.max(1, row.r + 0.6)
      ) {
        known(row, G);
        continue;
      }
    } else if (G.fam === 'b2') {
      const i = +/bloom2-(\d+)/.exec(G.name)?.[1];
      const sp = B2[i] || CLASS_SP[G.c] || 'fern';
      const r = G.wfoot || G.base;
      make(G, { kind: SPECIES_KIND[sp], species: sp, root: r.slice(), pot: true, src: 'bloom2' });
      continue;
    } else if (G.fam === 'bk') {
      const r = G.span?.[2] ? G.span[2].slice() : rootOf(G, ground);
      if ((o.moved && G.lo[1] > r[1] + 0.3) || (o.moved && G.hi[1] < r[1])) r[1] = G.lo[1] + 0.03;
      const pl = make(G, { kind: 'flower', species: 'bloom', root: r, src: 'bloom' });
      if (/perch/.test(G.name)) pl.event = 'perch';
      grid.add(r[0], r[2], pl);
      continue;
    } else if (G.fam === 'litter') {
      make(G, {
        kind: 'cover',
        species: 'litter',
        root: [G.sx / G.sn, G.lo[1], G.sz / G.sn],
        litter: true,
        src: 'litter',
      });
      continue;
    }
    if (G.hint && typeof G.hint === 'object') {
      const h = G.hint;
      const pl = make(G, {
        kind: KINDS.includes(h.kind) ? h.kind : guess(G, ground),
        species: h.species || h.kind || '',
        root: (h.root || rootOf(G, ground)).slice(),
        src: G.gen || 'added',
      });
      if (G.x) pl.x = G.x;
      grid.add(pl.root[0], pl.root[2], pl);
      continue;
    }
    rest.push(G);
  }
  for (const pl of plants)
    if (HOSTS.has(pl.kind))
      for (const G of pl.groups)
        for (let i = 0; i < G.wpts.length; i += 3) wood.add(G.wpts[i], G.wpts[i + 1], G.wpts[i + 2], pl.id);
  const size = (G) => Math.max(G.hi[0] - G.lo[0], G.hi[1] - G.lo[1], G.hi[2] - G.lo[2]);
  rest.sort((a, b) => (b.wood > 0) - (a.wood > 0) || b.tris - a.tris);
  const nearest = (x, y, z, r, ok) => {
    let best = null,
      bd = r;
    grid.each(x, z, r, (pl) => {
      if (!ok(pl)) return;
      const d = Math.hypot(pl.root[0] - x, (pl.root[1] - y) * 0.7, pl.root[2] - z);
      if (d < bd) {
        bd = d;
        best = pl;
      }
    });
    return best;
  };
  const onHost = (x, y, z, r = 0.3) => {
    const [id] = wood.near(x, y, z, r);
    return id < 0 ? null : plants[id];
  };
  const hostByFoot = (x, y, z, r) => nearest(x, y, z, r, (pl) => HOSTS.has(pl.kind) && y < pl.root[1] + 7);
  const rough = [];
  const samePh = new Map();
  const adoptGroup = (G, kind, sp) => {
    const add = (r, more) => {
      const pl = make(G, { kind, species: sp || kind, root: r, src: G.x, x: G.x, loose: !G.c, ...more });
      grid.add(r[0], r[2], pl);
      if (HOSTS.has(kind))
        for (let i = 0; i < G.wpts.length; i += 3) wood.add(G.wpts[i], G.wpts[i + 1], G.wpts[i + 2], pl.id);
      if (G.pk != null) {
        const k = G.fam + G.pk;
        (samePh.get(k) || samePh.set(k, []).get(k)).push(pl);
      }
      return pl;
    };
    const into = (h) => {
      join(h, G);
      if (G.wood && HOSTS.has(h.kind))
        for (let i = 0; i < G.wpts.length; i += 3) wood.add(G.wpts[i], G.wpts[i + 1], G.wpts[i + 2], h.id);
      return h;
    };
    const b = G.instOnly ? [G.sx / G.sn, G.sy / G.sn, G.sz / G.sn] : G.base || rootOf(G, ground, kind),
      r = G.instOnly ? b : rootOf(G, ground, kind);
    if (G.pk != null)
      for (const h of samePh.get(G.fam + G.pk) || [])
        if (
          Math.hypot(h.root[0] - b[0], h.root[2] - b[2]) < 3 &&
          (h.bare || !G.leaf || h.kind === kind || !G.c || h.loose)
        ) {
          if ((h.bare || h.loose) && G.leaf && (G.c || h.bare)) {
            h.kind = kind;
            h.species = sp || kind;
            h.bare = false;
            h.loose = !G.c;
          }
          return into(h);
        }
    if (kind === 'climber' || kind === 'hanging' || kind === 'cover' || kind === 'lily') return add(r);
    if (HOSTS.has(kind) && !G.wood) {
      const at = G.instOnly ? G.first : b;
      let h = onHost(...at, 0.45);
      if (!h || (h.kind !== kind && !h.bare)) h = null;
      if (!h) {
        let bd = 1.2;
        grid.each(at[0], at[2], 1.6, (pl) => {
          if (pl.kind !== kind || (pl.whole && pl.x === G.x)) return;
          const d = Math.hypot(pl.root[0] - at[0], pl.root[2] - at[2]);
          if (d < bd && at[1] > pl.root[1] - 0.3 && at[1] < pl.root[1] + 8) {
            bd = d;
            h = pl;
          }
        });
      }
      if (h) return into(h);
      return add(G.instOnly ? b : [b[0], Math.min(b[1], ground(b[0], b[2])), b[2]]);
    }
    if (!G.leaf) return add(r, { bare: true });
    if (G.petal > G.leaf * 0.5) {
      let h = null,
        bd = 1;
      grid.each(b[0], b[2], 1, (pl) => {
        if (pl.litter || pl.kind === 'cover') return;
        const d = Math.hypot(pl.root[0] - b[0], pl.root[2] - b[2]);
        if (d < bd && pl.groups.some((q) => boxD(q, ...b) < 0.15)) {
          bd = d;
          h = pl;
        }
      });
      if (h) return into(h);
    }
    const h =
      nearest(r[0], r[1], r[2], 0.25, (pl) => pl.kind === kind && !pl.whole && !pl.stamped && !pl.litter) ||
      nearest(b[0], b[1], b[2], 0.25, (pl) => pl.kind === kind && !pl.whole && !pl.stamped && !pl.litter);
    if (h) {
      h.x ||= G.x;
      return into(h);
    }
    const g0 = ground(r[0], r[2]);
    if (r[1] - g0 > 0.12 && r[1] - g0 < 0.5) r[1] = Math.max(g0, Math.min(r[1], G.lo[1] + 0.03));
    return add(r, kind === 'fern' || kind === 'maidenhair' ? { regrown: true } : {});
  };
  for (const G of rest) {
    const name = G.name,
      c = G.c;
    let kind = guess(G, ground),
      sp = CLASS_SP[c] || '';
    if (G.xs) {
      const e = G.xs,
        r = e.root.slice();
      if (e.kind && KINDS.includes(e.kind)) kind = e.kind;
      if (boxD(G, r[0], r[1], r[2]) > 0.5) r.splice(0, 3, ...rootOf(G, ground, kind));
      const pl = make(G, { kind, species: e.species || sp || kind, root: r, src: G.x, x: G.x, whole: true });
      grid.add(r[0], r[2], pl);
      for (let i = 0; i < G.wpts.length; i += 3)
        if (HOSTS.has(kind)) wood.add(G.wpts[i], G.wpts[i + 1], G.wpts[i + 2], pl.id);
      continue;
    }
    if (G.x) {
      const pl = adoptGroup(G, kind, sp);
      if (pl) continue;
    }
    if (G.fam === 'rough') {
      const h = G.hi[1] - G.lo[1];
      if (G.wood) {
        const r = rootOf(G, ground);
        if (h > 2.2) r[1] += 0.25;
        const pl = make(G, {
          kind: h > 2.2 ? 'palm' : 'broadleaf',
          species: h > 2.2 ? 'roughpalm' : 'rough',
          root: r,
          src: 'rough',
          rough: true,
        });
        grid.add(r[0], r[2], pl);
        rough.push(pl);
        continue;
      }
      const r = [G.sx / G.sn, G.lo[1], G.sz / G.sn];
      if (h < 0.1) {
        make(G, { kind: 'lily', species: 'rough', root: r, src: 'rough', rough: true });
        continue;
      }
      let best = null,
        bd = 1.6;
      for (const q of rough) {
        if (q.kind !== 'broadleaf') continue;
        const d = Math.hypot(q.root[0] - r[0], q.root[2] - r[2]);
        if (d < bd && r[1] > q.root[1] - 0.3) {
          bd = d;
          best = q;
        }
      }
      if (best) join(best, G);
      else make(G, { kind: 'broadleaf', species: 'rough', root: r, src: 'rough', rough: true });
      continue;
    }
    if (G.fam === 'tr') {
      let top = 0,
        best = 0;
      for (const q in G.cls || {})
        if (HOSTS.has(CLASS_KIND[q]) && G.cls[q] > best) {
          best = G.cls[q];
          top = +q;
        }
      if (top) {
        const r = rootOf(G, ground);
        const pl = make(G, { kind: CLASS_KIND[top], species: CLASS_SP[top], root: r, src: 'canopy' });
        grid.add(r[0], r[2], pl);
        for (let i = 0; i < G.wpts.length; i += 3) wood.add(G.wpts[i], G.wpts[i + 1], G.wpts[i + 2], pl.id);
        continue;
      }
    }
    if (G.fam === 'sprays') {
      const r = rootOf(G, ground);
      const pl = make(G, { kind: 'tree', species: 'spraytree', root: r, src: 'sprays' });
      grid.add(r[0], r[2], pl);
      for (let i = 0; i < G.wpts.length; i += 3) wood.add(G.wpts[i], G.wpts[i + 1], G.wpts[i + 2], pl.id);
      continue;
    }
    if (G.instOnly) {
      const at = [G.sx / G.sn, G.sy / G.sn, G.sz / G.sn];
      if (G.gen === 'detail') {
        const m = /detail-i-[nf]?([a-z]+)/.exec(name)?.[1] || '';
        if (/litter/.test(name)) {
          make(G, { kind: 'cover', species: 'litter', root: at, litter: true, src: 'detail' });
          continue;
        }
        kind = m === 'veil' ? 'hanging' : m === 'lace' ? 'maidenhair' : m === 'hang' || m === 'fern' ? 'fern' : 'cover';
        make(G, {
          kind,
          species: m === 'hang' || m === 'lace' || m === 'fern' ? 'rockfern' : m === 'veil' ? 'trail' : 'cover',
          root: at,
          src: 'detail',
          small: true,
        });
        continue;
      }
      if (G.stamp) {
        sp = G.stamp;
        kind = SPECIES_KIND[sp] || kind;
        const pl = make(G, { kind, species: sp, root: at, src: G.gen, stamped: true });
        grid.add(at[0], at[2], pl);
        continue;
      }
      const frond =
        G.ik != null ||
        /fernlace|palmmech|figform/.test(name) ||
        Math.hypot(G.inst[0].pr.c[0], G.inst[0].pr.c[2]) > 0.15;
      if (frond) {
        if (HOSTS.has(kind)) {
          const h = onHost(...G.first, 0.45) || hostByFoot(at[0], at[1], at[2], 1.0);
          if (h) {
            join(h, G);
            continue;
          }
        } else {
          const h = nearest(at[0], at[1], at[2], 0.2, (pl) => pl.kind === kind && !pl.stamped);
          if (h) {
            join(h, G);
            continue;
          }
        }
        const tx = /(athyrium|thelypteris|dryopteris|davallia|nephrolepis|cyathea|dicksonia)/.exec(name)?.[1];
        const pl = make(G, { kind, species: sp || kind, taxon: tx, root: at, src: G.gen });
        grid.add(at[0], at[2], pl);
        continue;
      }
      const pl = make(G, { kind, species: sp || kind, root: at, src: G.gen || 'added' });
      grid.add(at[0], at[2], pl);
      continue;
    }
    const root = rootOf(G, ground, kind);
    if (G.fam === 'fern') {
      const b = G.base || root;
      const h =
        nearest(b[0], b[1], b[2], 0.28, (pl) => pl.kind === 'fern' && !pl.stamped) ||
        nearest(root[0], root[1], root[2], 0.28, (pl) => pl.kind === 'fern' && !pl.stamped);
      if (h) {
        join(h, G);
        h.regrown = true;
        continue;
      }
      const pl = make(G, { kind: 'fern', species: 'fern', root, src: 'regrown', regrown: true });
      grid.add(root[0], root[2], pl);
      continue;
    }
    if (G.fam === 'fore') {
      const h = nearest(root[0], root[1], root[2], 0.2, (pl) => pl.kind === 'maidenhair' && !pl.stamped && !pl.regrown);
      if (h) {
        join(h, G);
        h.regrown = true;
        continue;
      }
      const pl = make(G, { kind: 'maidenhair', species: 'maiden', root, src: 'regrown', regrown: true });
      grid.add(root[0], root[2], pl);
      continue;
    }
    if (G.fam === 'spread' || G.fam === 'corr') {
      sp = c === 14 ? 'calathea' : c === 16 ? 'clivia' : 'begonia';
      const pl = make(G, { kind: 'broadleaf', species: sp, root, src: 'regrown', regrown: true });
      grid.add(root[0], root[2], pl);
      continue;
    }
    if (G.fam === 'detail') {
      make(G, { kind: 'cover', species: 'creeper', root, src: 'detail', small: true });
      continue;
    }
    if (!G.wood && G.leaf) {
      const b = G.base || root,
        up = b[1] - ground(b[0], b[2]);
      if (HOSTS.has(kind) || (up > 0.6 && G.fam === 'g')) {
        const h = onHost(...b, 0.4) || (HOSTS.has(kind) ? hostByFoot(b[0], b[1], b[2], 1.0) : null);
        if (h) {
          join(h, G);
          continue;
        }
      }
      if (G.petal > G.leaf * 0.5) {
        let h = null,
          bd = 1;
        grid.each(b[0], b[2], 1, (pl) => {
          if (pl.litter || pl.kind === 'cover') return;
          const d = Math.hypot(pl.root[0] - b[0], pl.root[2] - b[2]);
          if (d < bd && pl.groups.some((q) => boxD(q, ...b) < 0.15)) {
            bd = d;
            h = pl;
          }
        });
        if (h) {
          join(h, G);
          continue;
        }
      }
      if (kind === 'fern' || kind === 'maidenhair') {
        const h = nearest(b[0], b[1], b[2], 0.18, (pl) => pl.kind === kind && !pl.stamped && !pl.known);
        if (h) {
          join(h, G);
          continue;
        }
      }
    }
    if (G.wood && !G.leaf && size(G) < 0.5) {
      const h = nearest(root[0], root[1], root[2], 0.25, (pl) => !pl.litter && !pl.stamped);
      if (h) {
        join(h, G);
        continue;
      }
    }
    const pl = make(G, {
      kind,
      species: sp || kind,
      root,
      src: G.fam === 'g' ? G.gen : G.gen || 'added',
      bare: !G.leaf,
    });
    grid.add(root[0], root[2], pl);
    if (G.wood && (HOSTS.has(kind) || G.hi[1] - G.lo[1] > 0.8))
      for (let i = 0; i < G.wpts.length; i += 3) wood.add(G.wpts[i], G.wpts[i + 1], G.wpts[i + 2], pl.id);
  }
  (recs || []).forEach((rec, ri) => {
    const A = rec?.leaves,
      B = rec?.sprays;
    if (!A || !B) return;
    if (rec.hrPlantSkip || (o.adopt !== true && (rec.hrExtra || rec.hrCanopy || rec.veil))) return;
    const ns = B.length / 16,
      S = { ri, rec, own: new Int32Array(ns).fill(-1) };
    sprays.push(S);
    const cover = rec === o.coverRec,
      LD = ledgerOf(rec),
      RG = !!rec.hrKeep && !LD,
      LG = LD && LD.n === ns ? LD.list : null;
    const crowns = RG
      ? rough
          .filter((q) => q.kind === 'palm')
          .map((q) => ({
            q,
            top: q.groups[0].hi[1],
            c: [(q.groups[0].lo[0] + q.groups[0].hi[0]) / 2, (q.groups[0].lo[2] + q.groups[0].hi[2]) / 2],
          }))
      : [];
    const rootOfS = new Int32Array(ns);
    for (let k = 0; k < ns; k++) {
      const b = k * 16,
        par = B[b + 10];
      rootOfS[k] = par >= 0 && par < k ? rootOfS[par] : k;
      let gid;
      if (LG && !LG[k] && !B[b + 9]) {
        S.own[k] = -1;
        continue;
      }
      if (LG?.[k]) {
        let G = byKey.get('led|' + LG[k].key);
        if (!G) {
          G = led(LG[k]);
          const pl = make(G, { ...LG[k].info, root: LG[k].info.root.slice(), led: LG[k] });
        }
        gid = G.id;
      } else if (rootOfS[k] !== k && S.own[par] >= 0) gid = S.own[par];
      else if (RG) {
        const x = B[b],
          y = B[b + 1],
          z = B[b + 2];
        let pl = null,
          bd = 3.2;
        for (const c of crowns) {
          const d = Math.hypot(c.c[0] - x, c.c[1] - z);
          if (d < bd && y > c.top - 2.6) {
            bd = d;
            pl = c.q;
          }
        }
        let G;
        if (pl)
          G = pl.sg ||= (() => {
            const q = newGroup(groups.length, 'spray', 'h' + pl.id);
            groups.push(q);
            join(pl, q);
            return q;
          })();
        else {
          const key = ri + ':' + cellKey(x, z, 0.6) + ':' + Math.floor(y / 1.5);
          G = byKey.get('spray|' + key);
          if (!G) {
            G = grp('spray', key);
            make(G, { kind: 'cover', species: 'rough', root: [x, y, z], src: 'rough', patch: true, rough: true });
          }
        }
        gid = G.id;
      } else {
        const x = B[b],
          y = B[b + 1],
          z = B[b + 2];
        let pl = null;
        if (!cover && rec.hrPlant == null) {
          const up = y - ground(x, z);
          if (up > 0.7 || (!cover && rec === recs[0] && y > 1.5)) pl = onHost(x, y, z, 0.7) || hostByFoot(x, y, z, 3.5);
        }
        let G;
        if (pl) {
          G = pl.sg ||= (() => {
            const q = newGroup(groups.length, 'spray', 'h' + pl.id);
            groups.push(q);
            join(pl, q);
            return q;
          })();
        } else {
          const key = ri + ':' + cellKey(x, z, o.coverCell || 0.4);
          G = byKey.get('spray|' + key);
          if (!G) {
            G = grp('spray', key);
            make(G, { kind: 'cover', species: 'cover', root: [x, y, z], src: 'cover', patch: true });
          }
        }
        gid = G.id;
      }
      S.own[k] = gid;
      const G = groups[gid];
      G.sprays.push(S, k);
      const f = B[b + 8],
        n = B[b + 9];
      G.tris += n * 2;
      G.leaf += n * 2;
      G.nv += n;
      grow(G, B[b], B[b + 1], B[b + 2]);
      grow(G, B[b + 4], B[b + 5], B[b + 6]);
      G.sx += B[b];
      G.sy += B[b + 1];
      G.sz += B[b + 2];
      G.sn++;
      if (n && (G.pts.length < 300 || (k & 7) === 0)) {
        const i = (f + (n >> 1)) * 16;
        G.pts.push(A[i], A[i + 1], A[i + 2]);
        const pal = rec.pals?.[A[i + 11]];
        if (pal && !G.cn) {
          G.col = pal.col.slice();
          G.cn = 1;
        }
      }
    }
  });
  for (const pl of plants) measure(pl, ground);
  const byLed = new Map();
  for (const pl of plants) if (pl.led) byLed.set(pl.led.key, pl);
  for (const pl of plants) {
    if (pl.led) {
      const h = pl.led.host != null && byLed.get(pl.led.host);
      if (h && h !== pl) {
        pl.host = h;
        h.guests.push(pl);
      }
      continue;
    }
    if (pl.litter || pl.patch || HOSTS.has(pl.kind) || pl.pot || pl.rough) continue;
    const [x, y, z] = pl.root,
      up = y - ground(x, z);
    let h = null;
    if (
      EPI.has(pl.species) ||
      (!pl.known &&
        up > 1.0 &&
        pl.kind !== 'climber' &&
        pl.kind !== 'hanging' &&
        pl.kind !== 'lily' &&
        pl.src !== 'detail' &&
        !o.potted?.(x, y, z))
    )
      h = onHost(x, y, z, 0.6);
    else if (pl.species === 'pothos' || (!pl.known && pl.kind === 'climber' && pl.height > 1.5))
      h = nearest(x, y, z, 0.6, (q) => HOSTS.has(q.kind));
    else if (pl.kind === 'hanging' && up > 1.2) h = onHost(x, y, z, 0.4);
    if (h && h !== pl) {
      pl.host = h;
      h.guests.push(pl);
    }
  }
  if (o.moved) for (const row of T.rows) row.liftOf = null;
  return { plants, groups, meshes, insts, skins, sprays };
}

const cellKey = (x, z, c) => Math.floor(x / c) * 10007 + Math.floor(z / c);

function guess(G, ground) {
  const h = G.hi[1] - G.lo[1],
    w = Math.max(G.hi[0] - G.lo[0], G.hi[2] - G.lo[2]),
    c = G.c ?? 0,
    n = (G.name || '').toLowerCase();
  if (G.fam === 'bk') return 'flower';
  if (G.x) {
    if (G.leaf && G.petal > G.leaf * 0.12 && c !== 18 && c !== 12) return 'flower';
    if (!CLASS_KIND[c] || c === 23)
      for (const k of [
        'treefern',
        'maidenhair',
        'fern',
        'palm',
        'broadleaf',
        'shrub',
        'flower',
        'climber',
        'hanging',
        'cover',
      ])
        if (n.includes(k) || G.x.includes(k)) return k;
  } else if (G.fam.startsWith('x:'))
    for (const k of [
      'treefern',
      'maidenhair',
      'fern',
      'palm',
      'broadleaf',
      'shrub',
      'flower',
      'climber',
      'hanging',
      'lily',
      'cover',
      'tree',
    ])
      if (n.includes(k)) return k;
  if (G.leaf && G.pad > G.leaf * 0.3) return 'lily';
  if (G.leaf && G.petal > G.leaf * 0.12 && c !== 18 && c !== 12) return 'flower';
  let k = CLASS_KIND[c];
  const up = G.lo[1] - ground((G.lo[0] + G.hi[0]) / 2, (G.lo[2] + G.hi[2]) / 2);
  if (k === 'climber') return G.base && G.base[1] > G.lo[1] + h * 0.7 && up > 0.5 ? 'hanging' : 'climber';
  if (c === 21 && h < 0.3) return 'cover';
  if (c === 16 && h < 0.35) return 'cover';
  if (k) return k;
  if (!G.leaf)
    return G.bark === 1 ? 'palm' : G.bark === 2 ? (h > 0.6 ? 'treefern' : 'fern') : h > 2.5 ? 'tree' : 'shrub';
  if (G.still > (G.instOnly ? G.leaf : G.nv) * 0.9 && h < 0.25) return 'cover';
  if (h < 0.2 && w > h * 2) return 'cover';
  if (G.wood && h > 3) return 'tree';
  return h > 1.2 ? 'shrub' : 'broadleaf';
}

function rootOf(G, ground, kind) {
  if (G.instOnly) return [G.sx / G.sn, G.sy / G.sn, G.sz / G.sn];
  const hang = kind === 'hanging';
  if (G.wfoot && !hang) {
    const A = G.wpts,
      lim = G.wfoot[1] + 0.12;
    let x = 0,
      z = 0,
      n = 0;
    for (let i = 0; i < A.length; i += 3)
      if (A[i + 1] < lim && Math.hypot(A[i] - G.wfoot[0], A[i + 2] - G.wfoot[2]) < 0.8) {
        x += A[i];
        z += A[i + 2];
        n++;
      }
    return n ? [x / n, G.wfoot[1], z / n] : G.wfoot.slice();
  }
  let wmax = 0;
  const L = G.runs;
  for (let q = 0; q < L.length; q += 2) {
    const s = L[q],
      r = L[q + 1],
      W = s.p.geometry.wind;
    if (!W) continue;
    const w = W[s.R.V1[r] * 4];
    if (w > wmax) wmax = w;
  }
  let x = 0,
    y = 0,
    z = 0,
    n = 0,
    ly = hang ? -1e9 : 1e9;
  const lim = G.bw + Math.max(1e-4, (wmax - G.bw) * 0.06);
  if (wmax > G.bw + 1e-4)
    for (let q = 0; q < L.length; q += 2) {
      const s = L[q],
        r = L[q + 1],
        g = s.p.geometry,
        P = g.position,
        W = g.wind,
        R = s.R;
      if (!W) continue;
      for (let v = R.V0[r]; v <= R.V1[r]; v += 2)
        if (W[v * 4] <= lim) {
          x += P[v * 3];
          y += P[v * 3 + 1];
          z += P[v * 3 + 2];
          n++;
          ly = hang ? Math.max(ly, P[v * 3 + 1]) : Math.min(ly, P[v * 3 + 1]);
        }
    }
  if (n && wmax > G.bw + 1e-4) return [x / n, hang ? ly : Math.min(y / n, ly + 0.05), z / n];
  const cx = (G.lo[0] + G.hi[0]) / 2,
    cz = (G.lo[2] + G.hi[2]) / 2;
  return [cx, hang ? G.hi[1] : G.lo[1], cz];
}

function measure(pl, ground) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let tris = 0,
    leaf = 0,
    wd = 0,
    petal = 0,
    ni = 0,
    ns = 0,
    nm = 0;
  const col = [0, 0, 0],
    pcol = [0, 0, 0];
  let cn = 0,
    pn = 0;
  let pts = [],
    np = 0;
  for (const G of pl.groups) np += G.pts.length;
  const all = np > 3 * 160;
  for (const G of pl.groups) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], G.lo[k]);
      hi[k] = Math.max(hi[k], G.hi[k]);
    }
    tris += G.tris;
    leaf += G.leaf;
    wd += G.wood;
    petal += G.petal;
    ni += G.inst.length / 2;
    ns += G.sprays.length / 2;
    nm += G.meshes.length;
    if (G.cn) {
      for (let k = 0; k < 3; k++) col[k] += G.col[k] / G.cn;
      cn++;
    }
    if (G.pn) {
      for (let k = 0; k < 3; k++) pcol[k] += G.pcol[k] / G.pn;
      pn++;
    }
    if (!all) for (let i = 0; i < G.pts.length; i++) pts.push(G.pts[i]);
  }
  if (pl.patch && !pl.led) {
    const G = pl.groups[0];
    pl.root = [G.sx / G.sn, lo[1], G.sz / G.sn];
  }
  if (pl.groups.length > 1 && !pl.known && !pl.led && !pl.whole && pl.groups.every((G) => G.instOnly)) {
    let x = 0,
      y = 0,
      z = 0,
      n = 0;
    for (const G of pl.groups) {
      x += G.sx;
      y += G.sy;
      z += G.sz;
      n += G.sn;
    }
    pl.root = [x / n, y / n, z / n];
  }
  if (all) {
    const st = np / 3 / 160,
      q = [];
    let gi = 0,
      base = 0,
      A = pl.groups[0].pts;
    for (let i = 0; i < 160; i++) {
      const j = Math.floor(i * st) * 3;
      while (j >= base + A.length) {
        base += A.length;
        A = pl.groups[++gi].pts;
      }
      const k = j - base;
      q.push(A[k], A[k + 1], A[k + 2]);
    }
    pts = q;
  }
  if (!pts.length) pts = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const r = pl.root,
    nd = Math.ceil(pts.length / 3),
    d = new Float64Array(nd);
  let cx = 0,
    cz = 0,
    bad = false;
  for (let i = 0, k = 0; i < pts.length; i += 3, k++) {
    const e = Math.hypot(pts[i] - r[0], pts[i + 2] - r[2]);
    d[k] = e;
    if (e !== e) bad = true;
    cx += pts[i];
    cz += pts[i + 2];
  }
  const far = bad ? Array.from(d).sort((a, b) => a - b)[Math.floor(nd * 0.92)] : kth(d, Math.floor(nd * 0.92));
  pl.lo = lo;
  pl.hi = hi;
  pl.pts = new Float32Array(pts);
  pl.height = Math.max(0.02, pl.kind === 'hanging' ? hi[1] - lo[1] : hi[1] - r[1]);
  pl.radius = Math.max(0.03, far || 0.1);
  pl.lean = [cx / d.length - r[0], cz / d.length - r[2]];
  pl.tris = Math.round(tris);
  pl.leafTris = leaf;
  pl.woodTris = wd;
  pl.nInst = ni;
  pl.nSpray = ns;
  pl.nMesh = nm;
  pl.bloom = leaf ? petal / leaf : 0;
  pl.color = cn ? col.map((v) => v / cn) : null;
  pl.petal = pn ? pcol.map((v) => v / pn) : pl.petal || null;
  if (pl.species === 'litter') pl.litter = true;
  pl.above = r[1] - ground(r[0], r[2]);
  pl.stump =
    pl.led?.info.stump ?? (!pl.litter && pl.kind !== 'cover' && leaf < Math.max(12, wd * 0.15) && pl.species !== 'fig');
}
