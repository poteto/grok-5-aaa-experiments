import { views } from './geo.js';
import { cameraAt } from '../../../camera.js';
import { encode, decode, classOf } from '../skin/occl-shade.js';
import { transform, surveyWind, CH } from './botgrow.js';
import { rank, rankKnobs } from './botrank.js';

export const BEDS = { n: [-1.2, -9.2, 5.2, -2.0], s: [-5.2, 3.6, 4.6, 10] };
export const GROUPS = { npalm: 'n', nlow: 'n', ntree: 'n', spalm: 's', slow: 's', stree: 's' };
export const TIMES = { open: 3, perch: 8, door: 12.9, corr: 18.6, drop: 23 };
export const AREAS = { open: [0.5, 0.3, 0.82, 0.86], perch: [0, 0, 0.85, 0.56], door: [0.36, 0.18, 0.86, 0.62] };
const LOW = new Set(['fern', 'maidenhair', 'broadleaf', 'shrub', 'cover']),
  TREE = new Set(['tree', 'treefern']);
export const bedAt = (x, z) => {
  for (const b in BEDS) {
    const [x0, z0, x1, z1] = BEDS[b];
    if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return b;
  }
  return null;
};
export function groupOf(p) {
  if (!p || p.event || p.host) return null;
  const s = p.s || {};
  if (s.pot || s.litter || s.hosted || s.stump || s.comp) return null;
  const beds = !!p.tags?.includes('beds');
  if (s.x && !/^(botanist|bot)/.test(s.x) && !beds) return null;
  const b = beds ? 'n' : bedAt(p.root[0], p.root[2]);
  if (!b) return null;
  if (p.kind === 'palm') return b + 'palm';
  if (TREE.has(p.kind)) return b === 'n' && Math.hypot(p.root[0] - 0.9, p.root[2] + 7.9) > 0.6 ? null : b + 'tree';
  if (LOW.has(p.kind)) return (s.above ?? 0) > 1.2 ? null : b + 'low';
  return null;
}

const W = '../../../';
const imp = (f) => import(W + f).catch(() => null);
let MODS = null;
const mods = () =>
  (MODS ||= (async () => {
    const [lib, util, world, light, veil, mesh, after, view, fin] = await Promise.all(
      [
        'heir/plant/lib.js',
        'heir/plant/util.js',
        'heir/plant/world.js',
        'plan/light.js',
        'focus/light/veil/index.js',
        'physics/settle-mesh.js',
        'heir/plant/afterrun.js',
        'heir/plant/afterview.js',
        'heir/plant/finish.js',
      ].map(imp),
    );
    if (!lib || !after?.openAfter) return null;
    await lib.loadWorld();
    return { lib, util, world, light, veil, mesh, after, view, fin };
  })());

const trisOf = (p) => {
  const I = p?.geometry?.index;
  return I ? (I.length / 3) * (p.instances ? p.instances.length / 16 : 1) : 0;
};
const recTris = (r) => {
  let n = 0;
  const B = r?.sprays;
  if (B) for (let b = 9; b < B.length; b += 16) n += B[b] * 2;
  return n;
};
const fract = (x) => x - Math.floor(x);
const off = (v) => v === 0 || v === '0';

export function carrier(E, slot, run) {
  return async (parts) => {
    await arm(E, slot, run);
    return parts;
  };
}

async function arm(E, slot, run) {
  const t = E.options?.tune || {};
  if (
    !Array.isArray(E.heir) ||
    off(t.botlate) ||
    off(t.hrafter) ||
    off(t.heir) ||
    off(t.h_plant) ||
    off(t[slot + '_late']) ||
    off(t['hrafter_' + slot]) ||
    E.genOpts?.draft
  )
    return;
  if (E.botLate) {
    E.botLate.push({ slot, run });
    return;
  }
  const M = await mods();
  if (!M) return;
  const L = (E.botLate = [{ slot, run }]);
  E.heir = E.heir.concat([['botlate', { last: (parts, ctx) => runAll(M, L, parts, ctx) }]]);
}

async function runAll(M, L, parts, ctx) {
  const E = ctx.engine,
    S = E.fol7?.stats || {};
  const own = (T) => {
    const o = { ...(T || {}) };
    for (const k in DEFAULTS) if (o[k] == null) o[k] = DEFAULTS[k];
    return o;
  };
  const t = own(E.options?.tune),
    tk = own(E.fol7?.k?.tune || E.options?.tune);
  const env = surroundings(M, ctx),
    C = { tune: tk, A: null, G: null, base: parts, lost: new Map(), q: new Map(), views: new Map(), ms: 0 };
  C.open = async () => {
    if (C.A) return C.A;
    const t0 = performance.now();
    C.A = await M.after.openAfter(parts, ctx);
    C.G = C.A.G;
    await C.A.guards();
    for (const q of C.A.all) if (q.p) C.q.set(q.p, q);
    C.find = S.botFind = Math.round(performance.now() - t0);
    return C.A;
  };
  const noCut = off(t.botcut) || off(t.hrafter_cut);
  for (const { slot, run } of L) {
    if (off(t[slot + '_late'])) continue;
    const t0 = performance.now(),
      st = {},
      had = !!C.A;
    const H = handle(M, env, C, ctx, st, slot);
    try {
      const out = await run(parts, { ...ctx, fol: E.fol7?.k || { tune: t, engine: E }, bot: H }, H);
      st.ms = Math.round(performance.now() - t0) - (had ? 0 : C.find || 0);
      const t1 = performance.now();
      await H._done(Array.isArray(out) && out !== parts ? out : null, t, noCut);
      C.ms += performance.now() - t1;
    } catch (e) {
      H._undo();
      st.error = String(e?.message || e);
      console.warn(`bot ${slot} late: ` + (e?.stack || e));
      if (t.hstrict) throw e;
    }
    S[slot + '.post'] = st;
  }
  const t1 = performance.now();
  let out = parts;
  if (C.A) {
    const G = C.G;
    const RK = rankKnobs(tk);
    if (RK.amount > 0 && C.A.fresh.length) {
      const t2 = performance.now();
      try {
        S.botRank = { ...rank(C.A.fresh, env.api, RK), ms: Math.round(performance.now() - t2) };
      } catch (e) {
        console.warn('bot rank: ' + (e?.stack || e));
        if (t.hstrict) throw e;
      }
    }
    if (
      !C.A.all.some((q) => q.dead) &&
      (G.stats.removed || G.stats.moved || G.stats.added || G.extraParts?.length || G.plants.some((p) => p.tint))
    ) {
      out = G.commit().concat(C.A.fresh);
      if (C.A.recs.length) (E.canopyRecs ||= []).push(...C.A.recs);
    } else out = C.A.commit();
    if (out !== parts) {
      const was = new Set(parts),
        byName = new Map();
      for (const p of parts) byName.set(p.name, byName.has(p.name) ? null : p);
      out = out.map((p) => {
        if (was.has(p) || p.botTag || p.atNew || p.bkWas || p.atWas) return p;
        const w = byName.get(p.name);
        return w && (w.geometry.position === p.geometry?.position || w.geometry === p.geometry)
          ? { ...p, bkWas: w.bkWas || w }
          : p;
      });
    }
  }
  if (C.lost.size)
    out = out.flatMap((p) => {
      const k = C.lost.has(p) ? p : C.lost.has(p.bkWas) ? p.bkWas : null;
      if (!k) return [p];
      const q = C.lost.get(k);
      return q ? [q] : [];
    });
  if (C.A && Array.isArray(E.heirCanopyRecs) && Array.isArray(E.canopyRecs)) {
    const had = new Set(E.heirCanopyRecs);
    for (const r of E.canopyRecs) if (!had.has(r)) E.heirCanopyRecs.push(r);
  }
  if (C.A) S.botApply = Math.round(C.ms + performance.now() - t1);
  return out;
}

const PLAIN = new Set([
  'name',
  'mat',
  'gen',
  'geometry',
  'doubleSided',
  'occlCoded',
  'castShadow',
  'lod',
  'noLod',
  'settle',
  'keep',
  'botTag',
  'botSlot',
  'botKeep',
  'botFrom',
  'botInst',
  'wood',
  'hrPlant',
  'hrFol',
]);

const GENS = new Set(['extra', 'understory', 'canopy', 'detail']);
function prepare(M, env, list, t) {
  const raw = [],
    seenC = new Map(),
    out = [];
  for (let p of list) {
    if (p.position && !p.geometry) p = { mat: 'leaf', geometry: p };
    let g = p.geometry;
    if (!g?.position || !g.index || g.index.length < 3) continue;
    p = { ...p };
    if (!p.mat && !p.material) p.mat = 'leaf';
    if (!Object.keys(CH).every((k) => g[k] instanceof Float32Array) || !(g.index instanceof Uint32Array))
      g = M.util.complete(g);
    if (p.instances) {
      const I = p.instances,
        L = [];
      for (let i = 0; i < I.length; i += 16) {
        const c = { ...g, position: g.position.slice(), normal: g.normal.slice() };
        L.push(M.util.bakeXf(c, Array.from(I.subarray(i, i + 12))));
      }
      if (!L.length) continue;
      g = M.util.concat(L);
      delete p.instances;
    }
    p.geometry = g;
    if (p.rawWind) {
      p.geometry = g = { ...g, wind: g.wind.slice() };
      raw.push(p);
      delete p.rawWind;
    }
    if (p.mat === 'leaf' && !p.material && !p.occlCoded && env.enc) {
      let A = seenC.get(g.color);
      if (!A) {
        A = g.color.slice();
        for (let v = 0; v < A.length / 4; v++) A[v * 4 + 3] = env.enc(A[v * 4 + 3], g.extra, v);
        seenC.set(g.color, A);
      }
      p.geometry = g = { ...g, color: A };
      p.occlCoded = 1;
    }
    p.name ||= `bot-${p.botSlot}-${out.length}`;
    if (p.doubleSided == null) p.doubleSided = p.mat !== 'bark';
    if (!GENS.has(p.gen)) p.gen = 'extra';
    p.settle ||= 'fixed';
    p.botTag = 1;
    delete p.hosts;
    delete p.records;
    delete p.rig;
    delete p.previewGeometry;
    delete p.hrPlantSkip;
    delete p.bkTag;
    delete p.hrBloom;
    delete p.hrBloomSpans;
    delete p.hrLily;
    delete p.perf;
    delete p.hrLedger;
    delete p.hrSpans;
    delete p.bkSpans;
    delete p.bkWas;
    delete p.atWas;
    delete p.anchors;
    delete p.atNew;
    out.push(p);
  }
  if (raw.length) surveyWind(raw);
  if (t.botmerge === 0) return out;
  const bins = new Map(),
    res = [];
  for (const p of out) {
    const g = p.geometry;
    if (
      p.instances ||
      p.material ||
      p.botSolo ||
      Object.keys(g).some((k) => k !== 'index' && !CH[k]) ||
      Object.keys(p).some((k) => !PLAIN.has(k))
    ) {
      res.push(p);
      continue;
    }
    const key = [
      p.botSlot,
      p.mat,
      p.gen,
      !!p.occlCoded,
      !!p.doubleSided,
      p.lod,
      p.noLod,
      p.castShadow,
      g.position[2] > 0,
    ].join('|');
    let b = bins.get(key);
    if (!b) bins.set(key, (b = []));
    b.push(p);
  }
  for (const b of bins.values()) {
    if (b.length === 1) {
      res.push(b[0]);
      continue;
    }
    const q = {
      ...b[0],
      name: `bot-${b[0].botSlot}-${b[0].mat}-${res.length}`,
      geometry: M.util.concat(b.map((p) => p.geometry)),
    };
    const L = [];
    let v = 0;
    for (const p of b) {
      const n = p.geometry.position.length / 3;
      L.push([v, v + n, p.hrPlant || null]);
      v += n;
    }
    delete q.hrPlant;
    delete q.botInst;
    delete q.botFrom;
    delete q.wood;
    q.botSpans = L;
    res.push(q);
  }
  return res;
}

export const FINISH = {};

const SPARE = [
  [1.61, -1.55],
  [0.42, -3.12],
  [1.49, -2.62],
];

export const DEFAULTS = {
  botrank: 0.8,
  botrank_s: 0.6,
  form_bold: 0.75,
  palm_stayS: 1,
  palm_lenS: 0.95,
  palm_npalm: 0,
};
function finishTone(list, api, slot, tune) {
  for (const bed of ['n', 's']) {
    const D = FINISH[slot + '_' + bed] || {},
      k = (n, d) => {
        const v = tune[`${slot}_f${n}${bed}`];
        return v == null || v === '' ? (D[n] ?? d) : +v;
      };
    const g0 = k('g', 0),
      sp = k('s', 1),
      al = k('a', 1),
      ch = k('c', 1),
      tr = k('t', 1);
    if (!g0 && sp === 1 && al === 1 && ch === 1 && tr === 1) continue;
    const L = list.filter(
      (p) => p.mat === 'leaf' && !p.material && p.occlCoded && p.geometry.position[2] > 0 === (bed === 's'),
    );
    let m = 0,
      n = 0;
    if (sp !== 1) {
      for (const p of L)
        for (let v = 0, N = p.geometry.color.length >> 2; v < N; v += 5) {
          m += api.gain(p.geometry, v);
          n++;
        }
      m /= n || 1;
    }
    for (const p of L) {
      const g = (p.geometry = {
          ...p.geometry,
          color: p.geometry.color.slice(),
          extra: tr !== 1 ? p.geometry.extra.slice() : p.geometry.extra,
        }),
        C = g.color;
      for (let v = 0, N = C.length >> 2; v < N; v++) {
        const o = v * 4;
        if (g0 || sp !== 1) api.setGain(g, v, m + (api.gain(g, v) - m) * sp + g0);
        if (al !== 1 || ch !== 1) {
          const y = 0.2126 * C[o] + 0.7152 * C[o + 1] + 0.0722 * C[o + 2];
          for (let c = 0; c < 3; c++) C[o + c] = Math.max(0.002, (y + (C[o + c] - y) * ch) * al);
        }
        if (tr !== 1) g.extra[o + 3] = Math.min(1.2, g.extra[o + 3] * tr);
      }
    }
  }
}

function narrow(U, p, st) {
  if (p.mat !== 'leaf' || p.material) return [p];
  let g = p.geometry;
  const C = g.color,
    E = g.extra,
    I = g.index;
  for (let i = 0; i < C.length; i++)
    if (!(C[i] >= 0 && C[i] <= 1)) {
      const D = C.slice();
      for (let j = i; j < D.length; j++) D[j] = D[j] > 0 ? Math.min(1, D[j]) : 0;
      g = { ...g, color: D };
      p = { ...p, geometry: g };
      break;
    }
  const cnt = [0, 0, 0, 0];
  const maskOf = (t) => {
    const a = I[t] * 4,
      b = I[t + 1] * 4,
      c = I[t + 2] * 4;
    let m = 0;
    for (let k = 0; k < 4; k++) {
      const v = E[a + k];
      if (v !== E[b + k] || v !== E[c + k]) m |= 1 << k;
    }
    return m;
  };
  for (let t = 0; t < I.length; t += 3) {
    const m = maskOf(t);
    if (m) for (let k = 0; k < 4; k++) if (m & (1 << k)) cnt[k]++;
  }
  if (cnt.filter(Boolean).length < 2) return [p];
  const order = [0, 1, 2, 3].filter((k) => cnt[k]).sort((a, b) => cnt[b] - cnt[a]),
    main = order[0];
  const R = U.runs(g),
    by = new Map(),
    F = E.slice();
  for (let r = 0; r < R.n; r++) {
    let m = 0;
    for (let t = R.T0[r]; t < R.T0[r + 1]; t += 3) m |= maskOf(t);
    const keep = m ? order.find((k) => m & (1 << k)) : main;
    if (m & (m - 1)) {
      for (let k = 0; k < 4; k++) {
        if (k === keep || !(m & (1 << k))) continue;
        let v = E[R.V0[r] * 4 + k];
        if (k === 1 || k === 3) {
          v = 0;
          for (let i = R.V0[r]; i <= R.V1[r]; i++) v += E[i * 4 + k];
          v /= R.V1[r] - R.V0[r] + 1;
        }
        for (let i = R.V0[r]; i <= R.V1[r]; i++) F[i * 4 + k] = v;
      }
    }
    let L = by.get(keep);
    if (!L) by.set(keep, (L = []));
    for (let t = R.T0[r]; t < R.T0[r + 1]; t += 3) L.push(t);
  }
  st.narrowed = (st.narrowed || 0) + 1;
  const h = { ...g, extra: F };
  if (by.size === 1) return [{ ...p, geometry: h }];
  return [...by].map(([k, L]) => {
    const q = { ...p, name: p.name + '-x' + k, geometry: extract(h, L) };
    delete q.botSpans;
    return q;
  });
}

const uvFits = (u, v) => Math.abs(u) < 4 && Math.abs(v) < 4,
  uvFixed = (u, v) => u >= 0 && u < 63.99 && v >= 0 && v < 3.99;
function uvNarrow(U, p, st) {
  const g = p.geometry,
    T = g.uv,
    I = g.index;
  if (p.mat !== 'leaf' || p.material || !T) return [p];
  let fits = true,
    fixed = true;
  for (let i = 0; i < T.length; i += 2) {
    if (fits && !uvFits(T[i], T[i + 1])) fits = false;
    if (fixed && !uvFixed(T[i], T[i + 1])) fixed = false;
    if (!fits && !fixed) break;
  }
  if (fits || fixed) return [p];
  const R = U.runs(g),
    A = [],
    W = [];
  let bad = 0;
  for (let r = 0; r < R.n; r++) {
    let a = true,
      w = true;
    for (let t = R.T0[r]; t < R.T0[r + 1]; t++) {
      const u = T[I[t] * 2],
        v = T[I[t] * 2 + 1];
      if (!uvFits(u, v)) a = false;
      if (!uvFixed(u, v)) w = false;
    }
    if (!a && !w) bad += (R.T0[r + 1] - R.T0[r]) / 3;
    const L = a ? A : W;
    for (let t = R.T0[r]; t < R.T0[r + 1]; t += 3) L.push(t);
  }
  if (bad) {
    st.uvWide = (st.uvWide || 0) + bad;
    console.warn(`bot ${p.name}: ${bad} triangles have uv that widens the deferred buffer`);
    return [p];
  }
  st.uvSplit = (st.uvSplit || 0) + 1;
  return [A, W]
    .filter((L) => L.length)
    .map((L, k) => {
      const q = { ...p, name: p.name + (k ? '-uv' : ''), geometry: extract(g, L) };
      delete q.botSpans;
      return q;
    });
}

function trim(U, g, test, cut) {
  const P = g.position,
    I = g.index,
    R = U.runs(g),
    J = new Uint32Array(I.length);
  let n = 0;
  const at = (v) => test(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
  const mid = (t) => {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    return test((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3);
  };
  for (let r = 0; r < R.n; r++) {
    const t0 = R.T0[r],
      t1 = R.T0[r + 1],
      v0 = R.V0[r],
      v1 = R.V1[r];
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9,
      hit = '';
    for (let v = v0; v <= v1; v++) {
      const x = P[v * 3],
        y = P[v * 3 + 1],
        z = P[v * 3 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const size = Math.max(x1 - x0, y1 - y0, z1 - z0);
    if (size < 0.9) {
      const st = Math.max(1, ((v1 - v0) / 64) | 0);
      for (let v = v0; v <= v1 && !hit; v += st) hit = at(v);
      if (!hit && size > 0.15) for (let t = t0; t < t1 && !hit; t += 3) hit = mid(t);
      if (hit) {
        cut[hit] = (cut[hit] || 0) + (t1 - t0) / 3;
        continue;
      }
      J.set(I.subarray(t0, t1), n);
      n += t1 - t0;
      continue;
    }
    for (let t = t0; t < t1; t += 3) {
      hit = at(I[t]) || at(I[t + 1]) || at(I[t + 2]) || mid(t);
      if (hit) {
        cut[hit] = (cut[hit] || 0) + 1;
        continue;
      }
      J[n++] = I[t];
      J[n++] = I[t + 1];
      J[n++] = I[t + 2];
    }
  }
  return n === I.length ? g : { ...g, index: J.slice(0, n) };
}
function boxOf(list, recs) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  const scan = (P, i0, st) => {
    for (let i = i0; i < P.length; i += st) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  };
  for (const q of list) scan(q.geometry.position, 0, 3);
  for (const r of recs) {
    scan(r.sprays, 0, 16);
    scan(r.sprays, 4, 16);
  }
  return [x0 - 0.1, y0 - 0.1, z0 - 0.1, x1 + 0.1, y1 + 0.1, z1 + 0.1];
}

export function cam(t) {
  if (typeof t === 'string') t = TIMES[t] ?? 3;
  const c = cameraAt(t),
    e = Array.from(c.position);
  let f = [0, 1, 2].map((k) => c.target[k] - e[k]);
  let l = Math.hypot(...f);
  f = f.map((x) => x / l);
  let r = [-f[2], 0, f[0]];
  l = Math.hypot(...r) || 1;
  r = r.map((x) => x / l);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
    tv = Math.tan(c.fovY / 2),
    th = (tv * 16) / 9;
  return {
    t,
    e,
    f,
    r,
    u,
    tv,
    at(x, y, z) {
      const a = x - e[0],
        b = y - e[1],
        d = z - e[2],
        q = a * f[0] + b * f[1] + d * f[2];
      if (q < 0.05) return null;
      return [
        0.5 + (0.5 * (a * r[0] + b * r[1] + d * r[2])) / (q * th),
        0.5 - (0.5 * (a * u[0] + b * u[1] + d * u[2])) / (q * tv),
        q,
      ];
    },
    ray(sx, sy) {
      const X = (sx * 2 - 1) * th,
        Y = (1 - sy * 2) * tv,
        d = [0, 1, 2].map((k) => f[k] + r[k] * X + u[k] * Y),
        n = Math.hypot(...d);
      return d.map((v) => v / n);
    },
  };
}

function surroundings(M, ctx) {
  const E = ctx.engine,
    L = M.light || {},
    sun = Array.from(L.SUN_DIR || [0.7, 0.6, 0]),
    O = L.OPENINGS || [],
    CV = L.COVER || [];
  const V = M.veil && M.mesh ? M.mesh.toVolumes(M.veil.wells()) : [];
  const EV = M.world.events(1.0);
  const near = (R, x, y, z) => {
    let d = 9;
    for (const r of R) {
      const b = r.box;
      if (x < b[0] - 2 || y < b[1] - 2 || z < b[2] - 2 || x > b[3] + 2 || y > b[4] + 2 || z > b[5] + 2) continue;
      const q = r.d(x, y, z);
      if (q < d) d = q;
    }
    return d;
  };
  const R = E.occl?.resp?.get('leaf');
  let enc = null,
    toL = null,
    toU = null;
  if (R?.wrap) {
    const N = 1024;
    enc = (() => {
      const T = R.R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => encode(c.toU(c.log(i / N)))));
      return (a, X, v) => T[classOf(X, v)][(Math.min(1, Math.max(0, a)) * N + 0.5) | 0];
    })();
    toL = R.R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => c.fromU(decode(i / N))));
    toU = R.R.cls.map((c) => Float32Array.from({ length: N + 1 }, (_, i) => encode(c.toU((i / N - 0.5) * 5))));
  }
  const along = (x, y, z) => x * sun[0] + y * sun[1] + z * sun[2];
  const cams = new Map();
  return {
    enc,
    api: {
      sun,
      views: views(),
      openings: O,
      light: L,
      events: EV,
      recs: E.canopyRecs || [],
      areas: AREAS,
      beds: BEDS,
      props: E.hrDressSites || [],
      cam: (t) => {
        let c = cams.get(t);
        if (!c) cams.set(t, (c = cam(t)));
        return c;
      },
      bedAt,
      groupOf,
      gain: toL
        ? (g, v) => toL[classOf(g.extra, v)][(Math.min(1, Math.max(0, g.color[v * 4 + 3])) * 1024 + 0.5) | 0]
        : (g, v) => (g.color[v * 4 + 3] - 0.85) * 2,
      setGain: toU
        ? (g, v, u) => {
            g.color[v * 4 + 3] = toU[classOf(g.extra, v)][(Math.min(1, Math.max(0, u / 5 + 0.5)) * 1024 + 0.5) | 0];
          }
        : (g, v, u) => {
            g.color[v * 4 + 3] = Math.min(1, Math.max(0, 0.85 + u / 2));
          },
      lit(x, y, z) {
        let k = 0;
        const t = along(x, y, z);
        for (const o of O) {
          if (t - o.t0 < -1.5) continue;
          const d = L.openD(o, x, y, z, 0);
          if (d > 0.3) continue;
          const v = Math.min(1, (0.3 - d) / 0.6) * (1 - 0.5 * (o.fleck || 0));
          if (v > k) k = v;
        }
        return k;
      },
      shade(x, y, z) {
        let k = 0;
        const t = along(x, y, z);
        for (const o of CV) {
          if (t - o.t0 < -1.5) continue;
          const d = L.openD(o, x, y, z, 0);
          if (d > 0.4) continue;
          k = Math.max(k, Math.min(1, (0.4 - d) / 0.8) * (o.k ?? 0.8));
        }
        return k;
      },
      wellD(x, y, z) {
        let d = 9;
        for (const v of V) {
          const b = v.box;
          if (b && (x < b[0] - 2 || y < b[1] - 2 || z < b[2] - 2 || x > b[3] + 2 || y > b[4] + 2 || z > b[5] + 2))
            continue;
          const q = M.mesh.volD(v, x, y, z);
          if (q < d) d = q;
        }
        return d;
      },
      sunD:
        ctx.garden?.sunD ||
        ((x, y, z) => {
          let d = 9;
          const t = along(x, y, z);
          for (const o of O) {
            if (!o.clear || t - o.t0 < o.clear[0] * 0.6) continue;
            d = Math.min(d, L.openD(o, x, y, z, 0));
          }
          return d;
        }),
      clearD: ctx.garden?.clearD || (() => 9),
      eventD(x, y, z) {
        let d = 9;
        for (const e of EV)
          d = Math.min(d, Math.hypot(x - e.c[0], y - e.c[1], z - e.c[2]) - 0.6, near(e.sight, x, y, z));
        return d;
      },
      eventSunD(x, y, z) {
        let d = 9;
        for (const e of EV) d = Math.min(d, near(e.sun, x, y, z));
        return d;
      },
      room: (x, y, z) => M.world.roomAt(x, y, z),
      ground: (x, z) => M.world.oldGround(x, z),
      plantable: (x, z) => M.world.plantable(x, z),
      waterD: (x, z) => M.world.waterD(x, z),
    },
  };
}

const KEEP = ['name', 'mat', 'gen', 'doubleSided', 'occlCoded', 'castShadow', 'lod', 'noLod', 'material', 'boundsPad'];
function copyOf(src, g, wood, p) {
  const q = {};
  for (const k of KEEP) if (src[k] != null) q[k] = src[k];
  q.geometry = g;
  q.wood = wood;
  q.botFrom = src.name || '';
  q.hrPlant = { id: p.id, kind: p.kind, root: p.root.slice() };
  return q;
}

const MAPS = new WeakMap();
function extract(g, tris) {
  const nv = g.position.length / 3,
    I = g.index,
    J = new Uint32Array(tris.length * 3),
    from = new Int32Array(Math.min(nv, tris.length * 3));
  let n = 0,
    w = 0;
  let map = MAPS.get(g.position);
  if (!map) MAPS.set(g.position, (map = new Int32Array(nv)));
  for (let q = 0; q < tris.length; q++) {
    const t = tris[q];
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      let m = map[v];
      if (m === 0) {
        from[n] = v;
        m = map[v] = ++n;
      }
      J[w++] = m - 1;
    }
  }
  const o = { index: J };
  for (const c in CH) {
    const A = g[c];
    if (!A) continue;
    const s = CH[c],
      B = (o[c] = new Float32Array(n * s));
    if (s === 3)
      for (let m = 0; m < n; m++) {
        const a = from[m] * 3,
          b = m * 3;
        B[b] = A[a];
        B[b + 1] = A[a + 1];
        B[b + 2] = A[a + 2];
      }
    else if (s === 4)
      for (let m = 0; m < n; m++) {
        const a = from[m] * 4,
          b = m * 4;
        B[b] = A[a];
        B[b + 1] = A[a + 1];
        B[b + 2] = A[a + 2];
        B[b + 3] = A[a + 3];
      }
    else
      for (let m = 0; m < n; m++) {
        const a = from[m] * s,
          b = m * s;
        for (let k = 0; k < s; k++) B[b + k] = A[a + k];
      }
  }
  for (let m = 0; m < n; m++) map[from[m]] = 0;
  return o;
}

function handle(M, env, C, ctx, st, slot) {
  const E = ctx.engine,
    U = M.util,
    tune = C.tune;
  const added = [],
    recs = [],
    drop = [],
    lost = new Map();
  let cut = 0,
    n = 0,
    AH = null,
    memo = null,
    memoN = -1;
  const on = (g) => !off(tune[`${slot}_${g}`]);
  const spare = SPARE.slice(0, +tune.botfore || 0),
    spared = (p) =>
      spare.length > 0 && p.height > 0.45 && spare.some(([x, z]) => Math.hypot(p.root[0] - x, p.root[2] - z) < 0.25);
  const addRec = (rec) => {
    if (rec?.records && typeof rec.records === 'function') rec = rec.records();
    else if (rec?.records) rec = rec.records;
    if (rec?.leaves?.length && rec.sprays?.length)
      recs.push({
        kind: 'sprays',
        leaves: rec.leaves,
        sprays: rec.sprays,
        pals: rec.pals,
        hrKeep: true,
        hrPlantSkip: true,
      });
  };
  const push = (p) => {
    if (!p) return;
    if (p.records || (p.leaves && p.sprays) || typeof p.records === 'function') {
      addRec(p);
      return;
    }
    if (p.parts && !p.geometry) {
      for (const q of [].concat(p.parts)) push(q);
      return;
    }
    if (p.position && !p.geometry) p = { mat: 'leaf', geometry: p };
    else if (p.build && !p.geometry) p = { mat: 'leaf', geometry: p.build() };
    if (p.geometry?.build) p = { ...p, geometry: p.geometry.build() };
    added.push({ ...p, botSlot: slot });
  };
  const gone = (p) => p.dead || p.botGone || C.q.get(p)?.dead;
  const keeps = (p, o) => !!o.keepWood || TREE.has(p.kind) || (!!p.guests?.length && o.keepWood !== false);
  const open = async () => {
    await C.open();
    if (!AH) {
      const u = [];
      u.parts = [];
      u.recs = [];
      AH = C.A.make(
        { name: slot, run: null },
        {
          removed: 0,
          removedTris: 0,
          added: 0,
          addedTris: 0,
          cut: { well: 0, sight: 0, event: 0 },
          refused: 0,
          why: [],
        },
        u,
      );
      AH._u = u;
    }
    return C.G;
  };
  const H = {
    ...env.api,
    parts: C.base,
    ctx,
    slot,
    tune,
    lib: M.lib,
    util: U,
    k: (name, def) => {
      const v = tune[`${slot}_${name}`];
      return v == null || v === '' ? def : +v;
    },
    on,
    stat(o) {
      Object.assign(st, o);
    },
    garden: open,
    ground: (x, z) => (C.G ? C.G.ground(x, z) : env.api.ground(x, z)),
    get after() {
      return AH;
    },
    async group(name, o = {}) {
      if (!GROUPS[name]) throw new Error('no group ' + name);
      if (!on(name)) return [];
      const G = await open();
      return G.plants.filter(
        (p) => !gone(p) && C.q.has(p) && (o.cover || !p.s.patch) && groupOf(p) === name && !spared(p),
      );
    },
    async seen(name, view = GROUPS[name] === 's' ? 'door' : 'open', o = {}) {
      const L = await H.group(name, { cover: true, ...o });
      if (!L.length) return L;
      const t = typeof view === 'string' ? (TIMES[view] ?? 3) : view;
      let T = C.views.get(t);
      if (!T) {
        const D = M.view.draw(C.A, C.base, E, [t], 320, 180).V[0];
        T = new Map();
        for (const v of M.view.tally(D)) {
          const q = C.A.all[v.id];
          if (q?.p) T.set(q.p, { share: v.frame, frame: v.box, depth: v.depth });
        }
        C.views.set(t, T);
      }
      for (const p of L) p.seen = T.get(p) || { share: 0, frame: null, depth: 0 };
      return L.filter((p) => p.seen.share > 0).sort((a, b) => b.seen.share - a.seen.share);
    },
    blocked(x, y, z) {
      if (!C.A) return '';
      if (memoN !== drop.length) {
        memoN = drop.length;
        memo = C.A.tester(
          null,
          drop.map((d) => d.q),
        );
      }
      return memo(x, y, z);
    },
    free(p, o = {}) {
      const q = p && C.q.get(p);
      return !!q && !gone(p) && !q.e.locked && (o.force ? !p.event || !!o.events : !!groupOf(p));
    },
    partsOf(p, o = {}) {
      const out = [],
        by = new Map();
      for (const g of p.s.groups || []) {
        for (let i = 0; i < g.runs.length; i += 2) {
          const S = g.runs[i],
            q = g.runs[i + 1];
          if (o.leaves && S.wood) continue;
          let L = by.get(S);
          if (!L) by.set(S, (L = []));
          for (let t = S.R.T0[q]; t < S.R.T0[q + 1]; t += 3) L.push(t);
        }
        for (let i = 0; i < g.inst.length; i += 2) {
          const S = g.inst[i],
            k = g.inst[i + 1] * 16,
            A = S.p.instances;
          if (o.leaves && S.wood) continue;
          const src = S.p.geometry,
            c = { index: Uint32Array.from(src.index) };
          for (const ch in CH) if (src[ch]) c[ch] = Float32Array.from(src[ch]);
          U.bakeXf(c, Array.from(A.subarray(k, k + 12)));
          const ip = Array.from(A.subarray(k + 12, k + 16));
          if (c.wind && (ip[0] || ip[1])) {
            const d = fract(ip[0] * 0.754 + ip[1] * 0.37);
            for (let j = 1; j < c.wind.length; j += 4)
              if (c.wind[j] >= 0 && (c.wind[j - 1] > 0 || c.wind[j + 1] > 0)) c.wind[j] = fract(c.wind[j] + d);
          }
          if (!S.wood && c.extra && ip[1])
            for (let j = 2; j < c.extra.length; j += 4) {
              const z = c.extra[j],
                f = Math.floor(z);
              c.extra[j] = f + Math.min(0.998, fract(z - f + ip[1] * 0.618));
            }
          if (S.p.occlCoded && c.color && ip[3])
            for (let j = 3; j < c.color.length; j += 4) c.color[j] = encode(decode(c.color[j]) + ip[3]);
          const q = copyOf(S.p, c, !!S.wood, p);
          q.botInst = ip;
          out.push(q);
        }
      }
      for (const [S, L] of by) if (L.length) out.push(copyOf(S.p, extract(S.p.geometry, L), !!S.wood, p));
      return out;
    },
    spraysOf(p) {
      const out = [];
      for (const g of p.s.groups || [])
        for (let i = 0; i < g.sprays.length; i += 2)
          if (g.sprays[i].rec.sprays[g.sprays[i + 1] * 16 + 9] > 0 && !g.sprays[i].rec.hidden?.[g.sprays[i + 1]])
            out.push({ rec: g.sprays[i].rec, k: g.sprays[i + 1] });
      return out;
    },
    copySprays(p) {
      const L = H.spraysOf(p);
      if (!L.length) return null;
      const rec = L[0].rec,
        K = L.filter((s) => s.rec === rec)
          .map((s) => s.k)
          .sort((a, b) => a - b);
      let nl = 0;
      for (const k of K) nl += rec.sprays[k * 16 + 9];
      const A = new Float32Array(nl * 16),
        B = new Float32Array(K.length * 16),
        map = new Map(K.map((k, i) => [k, i]));
      let w = 0;
      K.forEach((k, i) => {
        const b = k * 16,
          f = rec.sprays[b + 8],
          m = rec.sprays[b + 9],
          par = rec.sprays[b + 10];
        B.set(rec.sprays.subarray(b, b + 16), i * 16);
        B[i * 16 + 8] = w;
        B[i * 16 + 10] = map.has(par) ? map.get(par) : -1;
        A.set(rec.leaves.subarray(f * 16, (f + m) * 16), w * 16);
        w += m;
      });
      return { kind: 'sprays', leaves: A, sprays: B, pals: rec.pals.map((q) => ({ ...q })) };
    },
    remove(p, o = {}) {
      if (!H.free(p, o)) {
        st.spared = (st.spared || 0) + 1;
        return false;
      }
      const keepWood = keeps(p, o),
        q = C.q.get(p);
      p.botGone = slot;
      q.dead = true;
      q.keepWood = keepWood;
      drop.push({ p, q });
      cut += keepWood ? p.s.leafTris || 0 : p.tris || 0;
      n++;
      return true;
    },
    take(p, o = {}) {
      if (!H.free(p, o)) {
        st.spared = (st.spared || 0) + 1;
        return null;
      }
      const L = H.partsOf(p, { leaves: keeps(p, o) });
      H.remove(p, o);
      return L;
    },
    add(...L) {
      for (const p of L.flat(3)) push(p);
    },
    plant(list, name = slot) {
      const all = [];
      for (const e of [].concat(list)) {
        if (!e?.parts) continue;
        let at = e.at || [0, 0, 0];
        if (at.length === 2 || at[1] == null) {
          const z = at.length === 2 ? at[1] : at[2];
          at = [at[0], H.ground(at[0], z), z];
        }
        const src = []
          .concat(e.parts.parts || e.parts)
          .filter(Boolean)
          .map((p) => ({
            ...p,
            mat: p.mat || 'leaf',
            geometry: U.complete(p.geometry?.build ? p.geometry.build() : p.geometry),
          }));
        for (const p of transform(src, { ...e, at }))
          all.push({
            ...p,
            name: `bot-${name}-${added.length + all.length}`,
            rawWind: true,
            hrPlant: {
              id: `${slot}-${added.length + all.length}`,
              kind: e.kind || 'fern',
              root: Array.from(e.at || [0, 0, 0]),
            },
          });
      }
      for (const p of all) {
        delete p.occlCoded;
        push(p);
      }
      return all;
    },
    addSprays(rec) {
      for (const r of [].concat(rec || [])) addRec(r);
    },
    _undo() {
      for (const d of drop) {
        delete d.p.botGone;
        d.q.dead = false;
      }
      if (AH) for (const q of AH._u) q.dead = false;
    },
    async _done(out, t, noCut) {
      if (out) {
        const had = new Set(C.base),
          kept = new Set(out),
          byName = new Map();
        for (const p of C.base)
          if (!kept.has(p)) {
            lost.set(p, null);
            byName.set(p.name, p);
            cut += trisOf(p);
          }
        for (const p of out) {
          if (had.has(p)) continue;
          const w = [p.bkWas, p.atWas, byName.get(p.name)].find((q) => q && lost.has(q));
          if (w && (!p.botTag || w.botTag)) {
            lost.set(w, p);
            cut -= trisOf(p);
          } else push(p);
        }
      }
      let fresh = prepare(M, env, added, t),
        more = 0;
      finishTone(fresh, env.api, slot, tune);
      if (fresh.length || recs.length) {
        await open();
        if (!noCut) {
          const Q = drop.map((d) => d.q).concat(AH._u),
            test = C.A.tester(boxOf(fresh, recs), Q),
            c = {};
          fresh = fresh.filter((p) => (p.geometry = trim(U, p.geometry, test, c)).index.length >= 3);
          for (const r of recs) {
            const B = (r.sprays = r.sprays.slice());
            for (let b = 0; b < B.length; b += 16) {
              const h =
                test((B[b] + B[b + 4]) / 2, (B[b + 1] + B[b + 5]) / 2, (B[b + 2] + B[b + 6]) / 2) ||
                test(B[b + 4], B[b + 5], B[b + 6]);
              if (h) {
                c[h] = (c[h] || 0) + B[b + 9] * 2;
                B[b + 9] = 0;
              }
            }
          }
          if (Object.keys(c).length) st.trimmed = c;
        }
        if (!off(t.botnarrow)) fresh = fresh.flatMap((p) => narrow(U, p, st)).flatMap((p) => uvNarrow(U, p, st));
        if (fresh.length && M.fin?.finishLate) fresh = await M.fin.finishLate(fresh, ctx);
        for (const p of fresh) {
          C.A.fresh.push(p);
          more += trisOf(p);
        }
        for (const r of recs) {
          C.A.recs.push(r);
          more += recTris(r);
        }
      }
      if (AH?._u.length || AH?._u.parts.length || AH?._u.recs.length) {
        C.A.fresh.push(...AH._u.parts);
        C.A.recs.push(...AH._u.recs);
        n += AH.stats.removed;
        cut += AH.stats.removedTris;
        more += AH.stats.addedTris;
      }
      for (const [k, v] of lost) C.lost.set(k, v);
      Object.assign(st, { plants: n, cut: Math.round(cut), add: Math.round(more) });
    },
  };
  return H;
}
