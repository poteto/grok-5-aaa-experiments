import { Sprays, previewGeometry } from '../../sprays/kit.js';
import * as C from '../../sprays/top-core.js';
import { Mesh } from '../../gen/kit.js';
import { makeSpace, corrD, sunFrame } from './space.js';
import { species, clump, pad, limb, wood, taper, leafArea, settle } from './grow.js';
import { WING } from './wing.js';
import { tree as growTree } from './tree.js';
import { canopy as growCanopy } from './canopy.js';
import { climber as growClimber, curtain as growCurtain, supports, climbTree } from './vines.js';
import { perchMoved } from './sun.js';
const { add, sub, madd, norm, mix3, clamp, mix, ss, dist, at } = C;

export const BUDGET = 400000;

export function normalize(layout) {
  const o = { trees: [], climbers: [], curtains: [], openings: [], shade: [], keep: [], canopy: [] };
  const put = (k, e) => {
    if (e.list) o[k].push(...e.list);
    else o[k].push(e);
  };
  if (Array.isArray(layout))
    for (const e of layout) {
      const t = e.type || e.kind;
      if (t === 'tree' || t === 'trees') put('trees', e);
      else if (t === 'climber' || t === 'climbers') put('climbers', e);
      else if (t === 'curtain' || t === 'curtains') put('curtains', e);
      else if (t === 'opening' || t === 'openings') put('openings', e);
      else if (t === 'shade') put('shade', e);
      else if (t === 'canopy' || t === 'veil') put('canopy', e);
      else if (t === 'keep' || t === 'clear') put('keep', e);
      else if (t === 'settings' || t === 'sun') {
        const { type, kind, ...rest } = e;
        if (t === 'sun') o.sun = e.dir || e.sun;
        else Object.assign(o, rest);
      }
    }
  else if (layout) {
    Object.assign(o, layout);
    for (const [a, b] of [
      ['tree', 'trees'],
      ['climber', 'climbers'],
      ['curtain', 'curtains'],
      ['items', null],
    ])
      if (layout[a]) {
        if (b) o[b] = [...(o[b] || []), ...[].concat(layout[a])];
        else {
          const n = normalize(layout[a]);
          for (const k in n) o[k] = Array.isArray(n[k]) ? [...(o[k] || []), ...n[k]] : n[k];
        }
      }
    for (const k of ['trees', 'climbers', 'curtains', 'openings', 'shade', 'keep', 'canopy'])
      o[k] = [].concat(o[k] || []).filter((e) => e && e.off !== true);
  }
  for (const k of ['trees', 'climbers', 'curtains', 'openings', 'shade', 'keep', 'canopy'])
    o[k] = o[k].filter((e) => e && e.off !== true);
  if (o.canopy.length && o.wells == null) o.wells = true;
  return o;
}

export function create(layout = {}, opts = {}) {
  const L = { ...normalize(layout), ...opts };
  const W = makeSpace(L),
    K = new Sprays('hrExtra');
  const T = C.makeCtx({ ground: W.ground }, { K, bark: new Mesh(16384), state: {} });
  Object.assign(T, { W, L, scale: 1, dens: L.dens ?? 1, meshWood: true, anchors: [], trees: [], count: 0, log: [] });
  T.SP = species(T);
  T.free = W.leaf;
  T.V = { hang2: T.SP.trail };
  return T;
}
const timed = (T, kind, spec, f) => {
  const t = performance.now(),
    c = T.K.count;
  T.count++;
  const out = f(T, spec);
  T.log.push({ kind, id: spec.id ?? T.count, leaves: T.K.count - c, ms: Math.round(performance.now() - t) });
  return out;
};
export const tree = (T, spec) => timed(T, 'tree', spec, growTree);
export const climber = (T, spec) => timed(T, 'climber', spec, growClimber);
export const curtain = (T, spec) => timed(T, 'curtain', spec, growCurtain);
export const canopy = (T, spec) => timed(T, 'canopy', spec, growCanopy);

export function shade(T) {
  const W = T.W,
    { S, U, V } = W.fr,
    A0 = () => T.K.L.a,
    report = [];
  W.shade.forEach((c, ci) => {
    const r = (T.rng = C.makeRng(900 + ci * 7)),
      o = c.src,
      cell = 0.3,
      R = Math.max(c.w, c.h),
      n = Math.ceil((2 * R) / cell),
      cov = new Float32Array(n * n);
    const uv = (x, y, z) => {
      const dx = x - c.at[0],
        dy = y - c.at[1],
        dz = z - c.at[2];
      return [dx * U[0] + dz * U[2], dx * V[0] + dy * V[1] + dz * V[2], dx * S[0] + dy * S[1] + dz * S[2]];
    };
    const acc = (from) => {
      const A = A0();
      for (let i = from * 16; i < T.K.L.n; i += 16) {
        if (A[i + 12] > 5) continue;
        const dx = A[i] - c.at[0],
          dy = A[i + 1] - c.at[1],
          dz = A[i + 2] - c.at[2],
          t = dx * S[0] + dy * S[1] + dz * S[2];
        if (t < c.from || t > c.to) continue;
        const u = ((dx * U[0] + dz * U[2] + R) / cell) | 0,
          v = ((dx * V[0] + dy * V[1] + dz * V[2] + R) / cell) | 0;
        if (u >= 0 && v >= 0 && u < n && v < n) cov[v * n + u] += (A[i + 3] * A[i + 7] * 0.65 * 0.5) / (cell * cell);
      }
    };
    const inside = (i, j) => {
      const u = (i + 0.5) * cell - R,
        v = (j + 0.5) * cell - R;
      return (u / c.w) ** 2 + (v / c.h) ** 2 < 1;
    };
    const mean = () => {
      let s = 0,
        k = 0;
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++)
          if (inside(i, j)) {
            s += 1 - Math.exp(-cov[j * n + i]);
            k++;
          }
      return k ? s / k : 0;
    };
    acc(0);
    const before = mean();
    const reach = c.reach ?? 1.6,
      want = -Math.log(1 - Math.min(0.97, c.k));
    const near = T.anchors
      .map((a) => ({ a, q: uv(...a.p) }))
      .filter(
        ({ q }) =>
          q[2] > c.from - 0.5 &&
          q[2] < c.to &&
          Math.hypot(q[0], q[1]) < R + reach &&
          (o.y == null || Math.abs(q[2] - (o.y - c.at[1]) / S[1]) < 3),
      );
    let added = 0;
    const cap = (o.budget ?? 30000) * T.dens,
      c0 = T.K.count,
      tried = new Uint8Array(n * n);
    if (o.fill !== false)
      for (let it = 0; it < 40 && T.K.count - c0 < cap && near.length; it++) {
        let bi = -1,
          bv = want * 0.8;
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const k = j * n + i;
            if (tried[k] || !inside(i, j)) continue;
            let s = 0,
              m = 0;
            for (let b = -1; b <= 1; b++)
              for (let a = -1; a <= 1; a++) {
                const ii = i + a,
                  jj = j + b;
                if (ii >= 0 && jj >= 0 && ii < n && jj < n) {
                  s += cov[jj * n + ii];
                  m++;
                }
              }
            s = s / m + r() * 0.2;
            if (s < bv) {
              bv = s;
              bi = k;
            }
          }
        if (bi < 0) break;
        const i = bi % n,
          j = (bi / n) | 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++)
            if (i + a >= 0 && j + b >= 0 && i + a < n && j + b < n) tried[(j + b) * n + i + a] = 1;
        const u = (i + 0.5) * cell - R,
          v = (j + 0.5) * cell - R;
        let best = null,
          bd = reach;
        for (const { a, q } of near) {
          const d = Math.hypot(q[0] - u, q[1] - v) + (a.lvl === 2 ? 0.6 : 0);
          if (d < bd) {
            bd = d;
            best = { a, q };
          }
        }
        if (!best) continue;
        const { a, q } = best,
          t = Math.max(c.from + 0.3, q[2]);
        let p = [0, 1, 2].map((k) => c.at[k] + S[k] * t + U[k] * u + V[k] * v);
        const f = a.free;
        p = settle(f, p, 0.15, 5);
        if (f(...p) < 0) continue;
        const d = dist(a.p, p);
        if (d > reach + 0.5) continue;
        let foot = a.p;
        if (d > 0.3) {
          foot = mix3(a.p, p, 0.8);
          const br = limb(T, a.p, foot, f, { lift: 0.1, pad: 0, search: false });
          wood(
            T,
            br,
            taper(clamp(0.012 + d * (a.sp.tree ? 0.025 : 0.012), 0.012, Math.max(0.014, a.r * 0.7)), 0.008),
            0,
            a.sp,
          );
        }
        const k0 = T.K.count,
          s = 0.55 + 0.25 * r(),
          sp = a.sp;
        if (sp.tree)
          pad(
            T,
            foot,
            [p[0], p[1] - 0.15, p[2]],
            [s * 1.25, 0.35, s * 1.25],
            sp,
            Math.min(cap - (k0 - c0), ((want - bv) * 2 * 1.2) / leafArea(sp) + 300),
            { free: f, tone: 0.42, gap: 0 },
          );
        else
          clump(
            T,
            foot,
            p,
            [s, s * 0.7, s],
            sp,
            Math.min(cap - (k0 - c0), ((want - bv) * 2 * 1.2) / leafArea(sp) + 300),
            { free: f, out: norm(sub(p, a.p)), tone: 0.4, gap: 0.1, occ: 14, dens: 1.3 },
          );
        acc(k0);
        added++;
      }
    report.push({
      id: o.id ?? ci,
      before: +before.toFixed(2),
      after: +mean().toFixed(2),
      clumps: added,
      leaves: T.K.count - c0,
    });
  });
  return report;
}

function finish(T) {
  const W0 = T.W,
    K = T.K,
    A = K.L.a,
    B = K.S.a,
    ns = K.sprays,
    gone = new Uint8Array(ns);
  let w = 0,
    cut = 0;
  const soft = W0.open.filter((c) => c.keep > 0),
    evC = W0.evC,
    H = T.held,
    WH = H ? { ...W0, sun: H.sun, light: H.light } : null;
  for (let k = 0; k < ns; k++) {
    const W = H && k >= H.s0 && k < H.s1 ? WH : W0,
      sun = W.sun;
    const b = k * 16,
      f = B[b + 8],
      n = B[b + 9],
      par = B[b + 10];
    let drop = par >= 0 && par < k && gone[par] === 1;
    if (!drop && n && sun && T.keepSprays?.has(k)) drop = B[b + 1] < 4.5 && evC(B[b], B[b + 1], B[b + 2]) < -0.05;
    else if (!drop && n && sun) {
      let hit = 0;
      const lim =
        -0.06 -
        0.24 *
          (1.25 - 0.6 * sun.rim(B[b], B[b + 1], B[b + 2])) *
          Math.min(1, sun.size(B[b], B[b + 1], B[b + 2])) *
          (((Math.imul(k + 1, 2654435761) >>> 8) & 255) / 255);
      for (let j = 0; j < n; j++) {
        const i = (f + j) * 16,
          h = A[i + 3] * 0.5;
        if (A[i + 12] < 5 && W.light(A[i] + A[i + 4] * h, A[i + 1] + A[i + 5] * h, A[i + 2] + A[i + 6] * h) < lim)
          hit++;
      }
      if (hit > n * 0.6 || (B[b + 1] < 4.5 && evC(B[b], B[b + 1], B[b + 2]) < -0.05)) drop = true;
      else if (hit) {
        gone[k] = 0;
        B[b + 8] = w;
        let m = 0;
        for (let j = 0; j < n; j++) {
          const i = (f + j) * 16,
            h = A[i + 3] * 0.5;
          if (A[i + 12] < 5 && W.light(A[i] + A[i + 4] * h, A[i + 1] + A[i + 5] * h, A[i + 2] + A[i + 6] * h) < lim) {
            cut++;
            continue;
          }
          if (w !== f + j) A.copyWithin(w * 16, i, i + 16);
          w++;
          m++;
        }
        B[b + 9] = m;
        continue;
      }
    } else if (!drop && n) {
      let hit = 0,
        m = 0;
      const st = n > 24 ? 2 : 1;
      for (let j = 0; j < n; j += st) {
        const i = (f + j) * 16,
          x = A[i],
          y = A[i + 1],
          z = A[i + 2];
        m++;
        if (evC(x, y, z) < -0.05) {
          drop = true;
          break;
        }
        if (W.light(x, y, z) < -0.12 || W.shellT(x, y, z) < -0.08) hit++;
      }
      if (!drop && hit > m * 0.35) {
        drop = true;
        for (const c of soft)
          if (corrD(c, B[b], B[b + 1], B[b + 2]) < 0.3 && ((Math.imul(k + 1, 2654435761) >>> 8) & 1023) / 1024 < c.keep)
            drop = false;
      }
    }
    gone[k] = drop ? 1 : 0;
    B[b + 8] = w;
    if (drop) {
      B[b + 9] = 0;
      cut += n;
      continue;
    }
    if (w !== f) A.copyWithin(w * 16, f * 16, (f + n) * 16);
    w += n;
  }
  K.L.n = w * 16;
  return cut;
}

function trimViews(T) {
  const K = T.K,
    A = K.L.a,
    B = K.S.a;
  let w = 0,
    cut = 0;
  const ok = (i, h) => {
    const x = A[i] + A[i + 4] * h,
      y = A[i + 1] + A[i + 5] * h,
      z = A[i + 2] + A[i + 6] * h;
    for (const f of T.trims) if (!f(x, y, z)) return false;
    return true;
  };
  for (let k = 0; k < K.sprays; k++) {
    const b = k * 16,
      f = B[b + 8],
      n = B[b + 9];
    B[b + 8] = w;
    let m = 0;
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16;
      if (!ok(i, A[i + 3] * 0.5) || !ok(i, A[i + 3])) {
        cut++;
        continue;
      }
      if (w !== f + j) A.copyWithin(w * 16, i, i + 16);
      w++;
      m++;
    }
    B[b + 9] = m;
  }
  K.L.n = w * 16;
  return cut;
}

function trimSome(T, s0, s1, ok, stems = false) {
  const K = T.K,
    A = K.L.a,
    B = K.S.a;
  let w = 0,
    cut = 0;
  for (let k = 0; k < K.sprays; k++) {
    const b = k * 16,
      f = B[b + 8],
      n = B[b + 9];
    B[b + 8] = w;
    if (k < s0 || k >= s1 || !n) {
      if (n && w !== f) A.copyWithin(w * 16, f * 16, (f + n) * 16);
      w += n;
      continue;
    }
    const w0 = w;
    let m = 0,
      had = 0,
      left = 0;
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16,
        st = A[i + 12] > 5,
        h = A[i + 3] * 0.5;
      if (!st) had++;
      if ((!st || stems) && !ok(A[i] + A[i + 4] * h, A[i + 1] + A[i + 5] * h, A[i + 2] + A[i + 6] * h, k)) {
        cut++;
        continue;
      }
      if (w !== f + j) A.copyWithin(w * 16, i, i + 16);
      w++;
      m++;
      if (!st) left++;
    }
    if (had && left < had && left < Math.min(4, had * 0.5)) {
      cut += m;
      w = w0;
      m = 0;
    }
    B[b + 9] = m;
  }
  K.L.n = w * 16;
  return cut;
}

function clearLines(T) {
  const W = T.W,
    sun = W.sun;
  let cut = 0;
  if (!sun) return 0;
  const S = W.fr.S;
  for (const s of W.ev.sites) {
    if (s.id !== 'perch' || !perchMoved(s.c) || !sun.list.some((o) => o.site === s.id)) continue;
    const c = s.c,
      R = 0.3,
      A = T.K.L.a,
      ok = (x, y, z) => {
        const dx = x - c[0],
          dy = y - c[1],
          dz = z - c[2],
          t = dx * S[0] + dy * S[1] + dz * S[2];
        return t < 0.5 || dx * dx + dy * dy + dz * dz - t * t > R * R;
      };
    let a = 0;
    for (let i = 0; i < T.K.L.n; i += 16) {
      if (A[i + 12] > 5) continue;
      const h = A[i + 3] * 0.5;
      if (!ok(A[i] + A[i + 4] * h, A[i + 1] + A[i + 5] * h, A[i + 2] + A[i + 6] * h)) a += A[i + 3] * A[i + 7] * 0.65;
    }
    if (a > 0.15 * Math.PI * R * R) cut += trimSome(T, 0, T.K.sprays, ok);
  }
  const H = T.held;
  if (H) {
    const B = T.K.S.a,
      hash = (k) => ((Math.imul(k + 7, 2654435761) >>> 8) & 1023) / 1024;
    const keepK = new Float32Array(H.s1 - H.s0).fill(NaN);
    const lim = (k) => {
      let v = keepK[k - H.s0];
      if (v === v) return v;
      const b = k * 16,
        par = B[b + 10];
      if (par >= H.s0 && par < k) v = lim(par);
      else {
        const fl = sun.fleck(B[b], B[b + 1], B[b + 2]),
          m = Math.min(1, sun.size(B[b], B[b + 1], B[b + 2]));
        v = hash(k * 3 + 1) < fl * 0.8 ? -9 : -0.04 - 0.22 * m * hash(k);
      }
      return (keepK[k - H.s0] = v);
    };
    cut += trimSome(T, H.s0, H.s1, (x, y, z, k) => {
      const s0 = H.sun.shade(x, y, z),
        s1 = sun.shade(x, y, z);
      if (s0 > 0.2 && s1 < s0 - 0.1) {
        let q = k;
        while (B[q * 16 + 10] >= H.s0 && B[q * 16 + 10] < q) q = B[q * 16 + 10];
        if (hash(q * 5 + 2) > Math.max(0.35, s1 / s0)) return false;
      }
      const d = sun.d(x, y, z);
      if (d > -0.04) return true;
      if (H.sun.d(x, y, z) < -0.05 && sun.raw(x, y, z) > H.sun.raw(x, y, z) - 0.05) return true;
      return d > lim(k);
    });
  }
  return cut;
}

function cap(T, max) {
  const K = T.K,
    A = K.L.a,
    B = K.S.a,
    tot = K.count;
  if (tot <= max) return 1;
  const keep = max / tot,
    g = Math.min(1.5, Math.sqrt(1 / keep));
  let w = 0,
    s = 7;
  for (let k = 0; k < K.sprays; k++) {
    const b = k * 16,
      f = B[b + 8],
      n = B[b + 9];
    B[b + 8] = w;
    let m = 0;
    for (let j = 0; j < n; j++) {
      const i = (f + j) * 16,
        stem = A[i + 12] > 5;
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      if (!stem && s / 4294967296 > keep) continue;
      if (w !== f + j) A.copyWithin(w * 16, i, i + 16);
      if (!stem) {
        A[w * 16 + 3] *= g;
        A[w * 16 + 7] *= g;
      }
      w++;
      m++;
    }
    B[b + 9] = m;
  }
  K.L.n = w * 16;
  return keep;
}

export function done(T) {
  const sh = T.W.shade.length ? shade(T) : [];
  let cut = finish(T) + (T.trims ? trimViews(T) : 0);
  for (const c of T.climbs || []) cut += trimSome(T, c.s0, c.s1, c.ok);
  if (T.L.canopy.length) cut += clearLines(T);
  const kept = cap(T, T.L.budget ?? BUDGET);
  const A = T.K.L.a;
  let area = 0,
    leaves = 0;
  for (let i = 0; i < T.K.L.n; i += 16)
    if (A[i + 12] < 5) {
      area += A[i + 3] * A[i + 7] * 0.65;
      leaves++;
    }
  const parts = T.bark.ni
    ? [{ name: 'hrExtra-wood', mat: 'bark', geometry: T.bark.build(), hrPlantSkip: true, hrKeep: true }]
    : [];
  const rec = T.K.count
    ? Object.assign(T.K.records(), { hrKeep: true, hrPlantSkip: true, hrPlant: { id: 'hrExtra', kind: 'canopy' } })
    : null;
  if (rec && T.covers) rec.hrCovers = true;
  return {
    rec,
    parts,
    trees: T.trees,
    space: T.W,
    stats: {
      leaves,
      records: T.K.count,
      sprays: T.K.sprays,
      area: Math.round(area),
      woodTris: T.bark.ni / 3,
      cut,
      kept: +kept.toFixed(2),
      items: T.log,
      shade: sh,
      canopy: T.canopyStats,
    },
  };
}

export function grow(layout, opts = {}) {
  const t0 = performance.now(),
    T = create(layout, opts),
    L = T.L;
  L.trees.forEach((s, i) => tree(T, { id: s.id ?? 'tree' + i, ...s }));
  const v0 = T.K.count,
    vs0 = T.K.sprays;
  for (const s of L.climbers) climber(T, s);
  for (const s of L.curtains) curtain(T, s);
  T.vineSpans = [[v0, T.K.count]];
  const vs1 = T.K.sprays;
  for (const s of L.canopy) canopy(T, s);
  const vs2 = T.K.sprays;
  for (const t of T.trees)
    if (t.dress?.climb) {
      const s0 = T.K.sprays,
        c = climbTree(T, t, t.dress);
      (T.climbs ||= []).push({ s0, s1: T.K.sprays, ok: c.ok });
      T.log.push({ kind: 'climb', id: t.id, leaves: c.to - c.from, ms: 0 });
    }
  const out = done(T);
  out.stats.ms = Math.round(performance.now() - t0);
  if (out.rec) out.rec.hrCanopySpans = { trees: [0, vs0], vines: [vs0, vs1], canopy: [vs1, vs2] };
  if (out.rec && T.climbs?.length && vs2 > 0 && vs2 * 16 < out.rec.sprays.length) {
    const rec = out.rec,
      B = rec.sprays,
      l0 = B[vs2 * 16 + 8],
      S = B.slice(vs2 * 16);
    for (let b = 0; b < S.length; b += 16) {
      S[b + 8] -= l0;
      if (S[b + 10] >= 0) S[b + 10] -= vs2;
    }
    rec.tail = { leaves: rec.leaves.slice(l0 * 16), sprays: S };
    rec.leaves = rec.leaves.slice(0, l0 * 16);
    rec.sprays = B.slice(0, vs2 * 16);
  }
  return out;
}

export function toParts(res) {
  const out = [...res.parts];
  if (res.rec) {
    const p = { name: 'sprays-hrExtra', mat: 'leaf', records: res.rec, hrPlantSkip: true };
    if (typeof WorkerGlobalScope === 'undefined') p.previewGeometry = () => previewGeometry(res.rec);
    out.unshift(p);
  }
  return out;
}
export { supports, sunFrame, WING };
