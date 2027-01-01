import { rebase } from '../../world/physics/rebase.js';
import { perchApi } from '../../world/j8/perch.js';
import { P as K, POSE_N, DENTS, solveBones, CAST } from '../../world/focus/creature/kit/core.js';
import {
  anatomy,
  solve,
  REC,
  HDR,
  EXT,
  LAT,
  NODE,
  NLEG,
  NPROB,
} from '../../world/focus/creature/kit/creature/skeleton.js';
import { wingRig, bloomOf, NX, NY, NLAT, LATI } from '../../world/focus/creature/kit/creature/wingrig.js';
import { WINGS } from '../../world/focus/creature/kit/creature/source.js';
import { CFG } from '../../world/stage/perch.js';
import { skinPoints, contactPins, splitGroups, sphereOf, usedVertices, actsAsId, rigDefaults } from './deform.js';

const cache = new WeakMap();
const memo = (key, f) => {
  let v = cache.get(key);
  if (v === undefined) cache.set(key, (v = f()));
  return v;
};

export function rigOf(engine, obj, o = {}) {
  if (!obj) return null;
  try {
    if (engine?.engine && !engine.acts) engine = engine.engine;
    if (obj.lodRig) {
      const r = typeof obj.lodRig === 'function' ? obj.lodRig(engine, obj) : obj.lodRig;
      return r ? finish({ kind: 'custom', poses: [], scale: 1, ...r }, obj.geometry) : null;
    }
    const g = obj.geometry;
    if (!g?.position || !g.index?.length || obj.j8ghost) return null;
    const name = obj.name || '',
      mat = obj.material?.name || '',
      C = visitOf(engine);
    let r = null;
    const V = C?.view;
    if (
      C &&
      ((V && (V.obj === obj || V.objs?.includes(obj))) ||
        (mat === 'crt-plant' && g.wind) ||
        (/^crt-/.test(name) && obj.skin && g.wind))
    )
      r = perchRig(C, obj, o);
    else if (C && (C.creatures?.objects?.includes(obj) || (/^creature-/.test(name) && g.extra && g.wind)))
      r = creatureRig(C, obj, o, engine);
    else if (
      obj.skin &&
      g.wind &&
      (name.startsWith('phys-') || (obj.j8 && /u32\(v\.wind\.x \+ 0\.5\)/.test(obj.material?.vertexWgsl || '')))
    )
      r = eventRig(engine, obj, o);
    if (r && !o.index) {
      const { poses, pin, ...def } = r.opts;
      rigDefaults(g, def);
    }
    return r;
  } catch (e) {
    if (o.strict) throw e;
    console.warn('lod rig skipped for ' + obj.name + ': ' + (e?.message || e));
    return null;
  }
}

function finish(r, g) {
  r.opts = {
    poses: r.poses,
    keep: r.keep || [],
    skin: r.skin ?? (r.kind === 'custom' ? undefined : 'wind'),
    ...(r.pin ? { pin: r.pin } : {}),
    ...(r.rest ? { rest: r.rest } : {}),
    ...(r.foliage ? { foliage: true } : {}),
    ...(r.strands ? { strands: r.strands } : {}),
    ...(r.lockBorder ? { lockBorder: true } : {}),
    ...(r.extraOpts || {}),
  };
  r.poses ||= [];
  r.scale ??= 1;
  r.at ||= () => null;
  r.part ||= (index) => ({ ...r, index, opts: { ...r.opts, index } });
  r.groups ||= (q) => {
    const one = [
      {
        ...r,
        index: g?.index,
        sphere: g?.position ? sphereOf(r.rest || g.position, g.index) : [0, 0, 0, 0],
        tris: (g?.index?.length || 0) / 3,
      },
    ];
    if (r.kind !== 'custom' || !g?.index) return one;
    const G = splitGroups(g, { rest: r.rest, pin: r.pin, ...q });
    if (G.length < 2) return one;
    return G.map((s) => ({
      ...r,
      index: s.index,
      sphere: s.sphere,
      tris: s.tris,
      cut: s.cut,
      pin: s.pin || undefined,
      opts: { ...r.opts, index: s.index, ...(s.pin ? { pin: s.pin } : {}) },
    }));
  };
  return r;
}

function sampleSet(P, S, I, max = 256, U = usedVertices(I)) {
  if (U.length <= max) return U;
  const pick = new Set(),
    ext = new Map();
  for (const v of U) {
    const b = S[v * 4 + 2] >= 0.5 ? S[v * 4] : S[v * 4 + 1];
    let e = ext.get(b);
    if (!e) ext.set(b, (e = [v, v, v, v, v, v]));
    for (let k = 0; k < 3; k++) {
      if (P[v * 3 + k] < P[e[k] * 3 + k]) e[k] = v;
      if (P[v * 3 + k] > P[e[k + 3] * 3 + k]) e[k + 3] = v;
    }
  }
  const all = [...new Set([...ext.values()].flat())],
    st = Math.max(1, all.length / (max * 0.75));
  for (let f = 0; f < all.length; f += st) pick.add(all[f | 0]);
  const rest = max - pick.size;
  for (let i = 0; i < rest; i++) pick.add(U[Math.floor((i * U.length) / rest)]);
  return Uint32Array.from(pick).sort();
}

function boundsTrack(rec, P, S, I, U) {
  const sub = sampleSet(P, S, I, 192, U),
    step = Math.max(1, Math.round(rec.fps / 30)),
    F = [];
  for (let f = 0; f < rec.n; f += step) F.push(f);
  if (F[F.length - 1] !== rec.n - 1) F.push(rec.n - 1);
  const T = new Float32Array(F.length * 4),
    X = new Float32Array(P.length),
    full = sphereOf(P, I);
  let r0 = 0;
  for (const v of sub)
    r0 = Math.max(r0, Math.hypot(P[v * 3] - full[0], P[v * 3 + 1] - full[1], P[v * 3 + 2] - full[2]));
  const pad = Math.max(0, full[3] - r0) + 0.002;
  F.forEach((f, i) => {
    const M = rec.mats(f);
    skinPoints(P, S, M, X, sub, 4);
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (const v of sub) {
      const x = X[v * 3],
        y = X[v * 3 + 1],
        z = X[v * 3 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const cx = (x0 + x1) / 2,
      cy = (y0 + y1) / 2,
      cz = (z0 + z1) / 2;
    let r = 0;
    for (const v of sub) r = Math.max(r, (X[v * 3] - cx) ** 2 + (X[v * 3 + 1] - cy) ** 2 + (X[v * 3 + 2] - cz) ** 2);
    const w = rec.world ? rec.world([cx, cy, cz]) : [cx, cy, cz];
    T.set([w[0], w[1], w[2], Math.sqrt(r) + pad], i * 4);
  });
  return trackAt(rec.n, rec.t0, rec.fps, step, Int32Array.from(F), T);
}

function trackAt(n, t0, fps, step, F, T) {
  return (t) => {
    const f = Math.min(n - 1, Math.max(0, (t - t0) * fps)),
      i = Math.min(F.length - 1, Math.floor(f / step)),
      j = Math.min(F.length - 1, i + 1);
    const u = j > i ? Math.min(1, (f - F[i]) / (F[j] - F[i])) : 0,
      a = i * 4,
      b = j * 4;
    const jump = Math.hypot(T[b] - T[a], T[b + 1] - T[a + 1], T[b + 2] - T[a + 2]);
    return [
      T[a] + (T[b] - T[a]) * u,
      T[a + 1] + (T[b + 1] - T[a + 1]) * u,
      T[a + 2] + (T[b + 2] - T[a + 2]) * u,
      Math.max(T[a + 3], T[b + 3]) + jump * 0.5 * (u > 0 ? 1 : 0),
    ];
  };
}

function extremeFrames(rec, P, S, I, count, U) {
  const sub = sampleSet(P, S, I, 96, U),
    m = sub.length;
  if (m < 3 || rec.n < 2 || count <= 0) return [];
  const tally = new Map();
  for (const v of sub) {
    const b = S[v * 4 + 2] >= 0.5 ? S[v * 4] : S[v * 4 + 1];
    tally.set(b, (tally.get(b) || 0) + 1);
  }
  const ref = rec.ref ?? [...tally].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  const step = Math.max(1, Math.floor(rec.n / 90)),
    X = new Float32Array(P.length),
    cand = [],
    scan = new Set(rec.must || []);
  for (let f = 0; f < rec.n; f += step) scan.add(f);
  for (const f of [...scan].sort((a, b) => a - b)) {
    const M = rec.mats(f),
      o = ref * 12;
    if (Math.abs(M[o]) + Math.abs(M[o + 1]) + Math.abs(M[o + 2]) + Math.abs(M[o + 5]) < 1e-6) continue;
    skinPoints(P, S, M, X, sub, 4);
    const D = new Float32Array(m * 3);
    const s0 = Math.hypot(M[o], M[o + 4], M[o + 8]) || 1,
      s1 = Math.hypot(M[o + 1], M[o + 5], M[o + 9]) || 1,
      s2 = Math.hypot(M[o + 2], M[o + 6], M[o + 10]) || 1;
    for (let i = 0; i < m; i++) {
      const q = sub[i] * 3,
        x = X[q] - M[o + 3],
        y = X[q + 1] - M[o + 7],
        z = X[q + 2] - M[o + 11];
      D[i * 3] = (M[o] * x + M[o + 4] * y + M[o + 8] * z) / s0 - P[q];
      D[i * 3 + 1] = (M[o + 1] * x + M[o + 5] * y + M[o + 9] * z) / s1 - P[q + 1];
      D[i * 3 + 2] = (M[o + 2] * x + M[o + 6] * y + M[o + 10] * z) / s2 - P[q + 2];
    }
    cand.push({ f, D, d: 0 });
  }
  const dist = (A, B) => {
    let s = 0;
    for (let i = 0; i < A.length; i += 3) {
      const dx = A[i] - (B ? B[i] : 0),
        dy = A[i + 1] - (B ? B[i + 1] : 0),
        dz = A[i + 2] - (B ? B[i + 2] : 0),
        d = dx * dx + dy * dy + dz * dz;
      s += d;
    }
    return Math.sqrt(s / m);
  };
  for (const c of cand) c.d = dist(c.D, null);
  const out = [];
  let first = 0;
  const take = (c) => {
    first = Math.max(first, c.d);
    out.push(c.f);
    for (const q of cand) q.d = Math.min(q.d, dist(q.D, c.D));
  };
  const best = () => {
    let b = null;
    for (const c of cand) if (!b || c.d > b.d) b = c;
    return b;
  };
  const top = best();
  if (!top || top.d < 2e-4) return [];
  take(top);
  for (const f of rec.must || []) {
    if ((out.length >= count - 1 && count > 1) || out.length >= count) break;
    const c = cand.find((q) => q.f === f);
    if (c && c.d > Math.max(1e-4, first * 0.05) && !out.some((q) => Math.abs(q - f) < rec.fps * 0.08)) take(c);
  }
  while (out.length < count) {
    const b = best();
    if (!b || b.d < Math.max(2e-4, first * 0.15)) break;
    take(b);
  }
  return out.sort((a, b) => a - b);
}

function skinnedRig(base, rec, g, I, o, pinsFor) {
  const P = g.position,
    S = g.wind,
    nv = P.length / 3;
  const frame = (t) => Math.min(rec.n - 1, Math.max(0, Math.round((t - rec.t0) * rec.fps)));
  const shape = (f, out, sub) => {
    out ||= new Float32Array(P.length);
    if (sub) out.set(P);
    return rec.deform ? rec.deform(f, P, S, out, sub) : skinPoints(P, S, rec.mats(f), out, sub, 4);
  };
  const make = (idx, whole, from, seam) => {
    const U = usedVertices(idx),
      sub = whole ? null : U;
    let poses, times, pin;
    if (from) {
      poses = from.poses;
      times = from.times;
      pin = seam && seam !== from.pin ? seam : from.pin;
    } else {
      const F = extremeFrames(rec, P, S, idx, o.poses ?? 4, U);
      poses = F.map((f) => shape(f, null, sub));
      times = F.map((f) => rec.t0 + f / rec.fps);
      pin = new Uint8Array(nv);
      pinsFor(idx, pin, shape, U);
      if (seam) for (const v of sub || []) if (seam[v]) pin[v] = 1;
      if (!pin.some((x) => x)) pin = undefined;
    }
    const r = {
      ...base,
      at: boundsTrack(rec, P, S, idx, U),
      poses,
      times,
      scale: 1,
      pin,
      pose: (t, out) => shape(frame(t), out, sub),
    };
    if (!whole) r.extraOpts = { ...(base.extraOpts || {}), index: idx };
    r.part = (ix) => make(ix, false, null, null);
    r.groups = (q = {}) => {
      const G = splitGroups(g, { index: idx, skin: 'wind', maxTris: 20000, family: base.family, pin: r.pin, ...q });
      if (G.length < 2) return [{ ...r, index: idx, sphere: sphereOf(P, idx), tris: idx.length / 3 }];
      return G.map((s) =>
        Object.assign(q.ownPoses ? make(s.index, false, null, s.pin) : make(s.index, false, r, s.pin), {
          index: s.index,
          sphere: s.sphere,
          tris: s.tris,
          cut: s.cut,
          frame: s.frame,
        }),
      );
    };
    return finish(r, g);
  };
  return make(I, I === g.index, null, null);
}

const idOnly = (g, keep) => keep.filter((k) => actsAsId(g, k));

function borderVerts(P, I) {
  const key = new Map(),
    id = new Int32Array(P.length / 3).fill(-1),
    rep = [];
  const w = (v) => {
    if (id[v] >= 0) return id[v];
    const k = Math.round(P[v * 3] * 5e4) + ',' + Math.round(P[v * 3 + 1] * 5e4) + ',' + Math.round(P[v * 3 + 2] * 5e4);
    let i = key.get(k);
    if (i === undefined) key.set(k, (i = rep.push(v) - 1));
    return (id[v] = i);
  };
  const E = new Map(),
    N = P.length;
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = w(I[t + k]),
        b = w(I[t + ((k + 1) % 3)]);
      if (a === b) continue;
      const e = a < b ? a * N + b : b * N + a;
      E.set(e, (E.get(e) || 0) + 1);
    }
  const out = new Set();
  for (const [e, n] of E)
    if (n === 1) {
      out.add(rep[Math.floor(e / N)]);
      out.add(rep[e % N]);
    }
  return [...out];
}

function joinPins(g, idx, others, pin, r = 0.0002) {
  if (!others.length) return;
  const P = g.position,
    mine = borderVerts(P, idx);
  if (!mine.length) return;
  const cell = 0.002,
    key = (i, j, k) => (i * 65536 + j) * 65536 + k,
    grid = new Map(),
    box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const v of mine) {
    const q = v * 3;
    for (let k = 0; k < 3; k++) {
      box[k] = Math.min(box[k], P[q + k] - r);
      box[k + 3] = Math.max(box[k + 3], P[q + k] + r);
    }
    const c = key(Math.floor(P[q] / cell), Math.floor(P[q + 1] / cell), Math.floor(P[q + 2] / cell));
    (grid.get(c) || grid.set(c, []).get(c)).push(v);
  }
  for (const h of others) {
    const Q = h.position;
    let hit = false;
    for (let q = 0; q < Q.length && !hit; q += 3)
      hit =
        Q[q] > box[0] &&
        Q[q] < box[3] &&
        Q[q + 1] > box[1] &&
        Q[q + 1] < box[4] &&
        Q[q + 2] > box[2] &&
        Q[q + 2] < box[5];
    if (!hit) continue;
    for (const u of memo(h, () => borderVerts(Q, h.index))) {
      const x = Q[u * 3],
        y = Q[u * 3 + 1],
        z = Q[u * 3 + 2];
      if (x < box[0] || x > box[3] || y < box[1] || y > box[4] || z < box[2] || z > box[5]) continue;
      const i = Math.floor(x / cell),
        j = Math.floor(y / cell),
        k = Math.floor(z / cell);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const L = grid.get(key(i + a, j + b, k + c));
            if (L) for (const v of L) if (Math.hypot(P[v * 3] - x, P[v * 3 + 1] - y, P[v * 3 + 2] - z) <= r) pin[v] = 1;
          }
    }
  }
}

function visitOf(engine) {
  if (engine?.crt?.plant && engine.crt.perf) return engine.crt;
  const act = (engine?.acts || []).find((a) => a?.data?.crt);
  return act ? { act, ...act.data.crt } : null;
}

function visit(C) {
  return memo(C.perf, () => {
    const { S, plant, perf } = C,
      nb = plant.bones.length,
      t0 = C.act?.start ?? C.act?.data?.start ?? 0,
      { c, s, o } = S;
    const world = (p) => [c * p[0] + s * p[2] + o[0], p[1] + o[1], -s * p[0] + c * p[2] + o[2]];
    const store = new Map(),
      mats = (f) => {
        let M = store.get(f);
        if (!M) {
          if (store.size > 200) store.clear();
          store.set(f, (M = solveBones(plant.bones, perf.rot, new Float32Array(nb * 12), f * nb * 3)));
        }
        return M;
      };
    const deform = (f, P, W, out, sub) => {
      const M = mats(f),
        D = perf.dents;
      if (!D) return skinPoints(P, W, M, out, sub, 4);
      const n = sub ? sub.length : P.length / 3,
        base = f * DENTS * 8;
      for (let i = 0; i < n; i++) {
        const v = sub ? sub[i] : i,
          q = v * 3,
          soft = W[v * 4 + 3];
        let x = P[q],
          y = P[q + 1],
          z = P[q + 2];
        if (soft > 0)
          for (let k = 0; k < DENTS; k++) {
            const d = base + k * 8,
              r = D[d + 3];
            if (!(r > 0)) continue;
            const e = Math.hypot(P[q] - D[d], P[q + 1] - D[d + 1], P[q + 2] - D[d + 2]) / r;
            if (e < 1) {
              const w = (1 - e * e) ** 2 * soft;
              x += D[d + 4] * w;
              y += D[d + 5] * w;
              z += D[d + 6] * w;
            }
          }
        const a = W[v * 4] * 12,
          b = W[v * 4 + 1] * 12,
          w = W[v * 4 + 2];
        for (let r = 0; r < 3; r++) {
          const m = r * 4;
          out[q + r] =
            w * (M[a + m] * x + M[a + m + 1] * y + M[a + m + 2] * z + M[a + m + 3]) +
            (1 - w) * (M[b + m] * x + M[b + m + 1] * y + M[b + m + 2] * z + M[b + m + 3]);
        }
      }
      return out;
    };
    const contacts = [];
    try {
      const A = perchApi(C.act?.data?.crt ? C.act : { start: t0, data: { crt: { S, plant, perf } } });
      for (const f of A.feet) contacts.push({ pos: f.pos, r: 0.003 });
      for (const f of A.probe) contacts.push({ pos: f.pos, r: 0.003, count: 2 });
    } catch (e) {
      console.warn('lod rig: no footholds: ' + e.message);
    }
    const fam = new Int32Array(nb);
    plant.bones.forEach((b, i) => {
      const up = b.parent;
      fam[i] =
        up < 0 || b.kind === 'head' || (b.kind === 'leaf' && plant.bones[up].kind !== 'leaf') || b.kind === 'petiole'
          ? i
          : fam[up];
    });
    return { rec: { n: perf.frames, fps: perf.fps, t0, mats, world, deform }, contacts, fam, world };
  });
}

function perchRig(C, obj, o) {
  const V = visit(C),
    g = obj.geometry,
    E = g.extra,
    I = o.index || g.index;
  let leafy = 0;
  if (E) for (let t = 0; t < I.length; t += 3) if (Math.round(E[I[t] * 4 + 2]) <= 1) leafy++;
  const others = (C.view?.objs || [])
    .filter((q) => q && q !== obj && q.geometry?.position && q.geometry.index)
    .map((q) => q.geometry);
  const base = {
    kind: 'perch',
    keep: idOnly(g, ['round(extra.z)']),
    foliage: leafy * 3 > I.length * 0.3,
    family: (b) => V.fam[b] ?? b,
    contacts: V.contacts,
  };
  return skinnedRig(base, V.rec, g, I, o, (idx, pin) => {
    contactPins(g.position, idx, V.contacts, { count: 3, reach: 2, mask: pin });
    if (!base.foliage) joinPins(g, idx, others, pin);
  });
}

function eventRec(act) {
  return memo(act.data, () => {
    const D = act.data,
      W = act.bones * 12,
      R = act.j8 || rebase(act);
    const key = (P, q) => Math.round(P[q] * 2e4) + ',' + Math.round(P[q + 1] * 2e4) + ',' + Math.round(P[q + 2] * 2e4),
      seen = new Map(),
      seams = new Set();
    R.groups.forEach((g, i) => {
      const P = g.geometry.position,
        tag = g.kind + '|' + g.mat + '|' + (g.part?.material?.name || '');
      for (let q = 0; q < P.length; q += 3) {
        const k = key(P, q),
          s = seen.get(k);
        if (s === undefined) seen.set(k, tag);
        else if (s !== tag) seams.add(k);
      }
    });
    const seamPts = [...seams].map((k) => k.split(',').map((x) => +x / 2e4));
    const free = new Set(D.free || []);
    let body = null;
    if (free.size) {
      const pts = [];
      for (const g of R.groups)
        if (g.kind === 'free') {
          const P = g.geometry.position;
          for (let q = 0; q < P.length; q += 9) pts.push(P[q], P[q + 1], P[q + 2]);
        }
      if (pts.length) {
        const s = sphereOf(Float32Array.from(pts));
        body = { c: s.slice(0, 3), r: (D.metrics?.figWidth || s[3] * 1.6) / 2, bone: D.free[0] };
      }
    }
    let hangTop = null;
    for (const q of R.groups)
      if (q.kind === 'free') {
        const A = q.geometry.position;
        for (let i = 0; i < A.length; i += 3)
          if (!hangTop || A[i + 1] > hangTop[1]) hangTop = [A[i], A[i + 1], A[i + 2]];
      }
    return {
      rec: { n: D.n, fps: D.fps, t0: D.start, mats: (f) => R.pose.subarray(f * W, f * W + W) },
      seamPts,
      free,
      body,
      hangTop,
      R,
    };
  });
}
const xf = (M, b, p) => {
  const o = b * 12;
  return [0, 4, 8].map((r) => M[o + r] * p[0] + M[o + r + 1] * p[1] + M[o + r + 2] * p[2] + M[o + r + 3]);
};

function eventKeep(mat, g, material) {
  const E = g.extra;
  if (!E) return [];
  const nm = material?.name || '';
  if (mat === 'leaf' || /leaf|fern|frond|fol/i.test(nm)) return idOnly(g, ['floor(extra.x)', 'extra.y/4', 'extra.z']);
  if (mat === 'bark') return idOnly(g, ['round(extra.x)', 'extra.w']);
  if (/figskin/.test(nm) || mat === 'matte') return idOnly(g, ['extra.x']);
  return idOnly(g, ['extra.x', 'extra.w']);
}

function eventRig(engine, obj, o) {
  const acts = engine?.acts || engine?.sim?.acts || [];
  let act = null,
    m = null;
  for (const a of acts) {
    if (!a?.data?.pose) continue;
    const pre = `phys-${a.id || a.kind}-`;
    if (!obj.name.startsWith(pre)) continue;
    const q = /^(rooted|free)-([^-]+)(?:-(.*))?$/.exec(obj.name.slice(pre.length));
    if (q && (!act || pre.length > `phys-${act.id || act.kind}-`.length)) {
      act = a;
      m = q;
    }
  }
  const g = obj.geometry,
    P = g.position,
    S = g.wind;
  let I = o.index || g.index;
  if (!act && obj.j8 && !obj.name?.startsWith('phys-')) {
    act = acts.find((a) => a?.data?.pose && a.data.frondTint) || acts.find((a) => a?.data?.pose && a.bones > 1);
    if (!act) return null;
    m = [null, (act.data.free || []).includes(S[I[0] * 4]) ? 'free' : 'rooted', obj.material?.name || 'matte', ''];
  }
  if (!act) return null;
  const [, kind, mat, tail] = m,
    D = act.data,
    j8 = !!obj.j8 || /^j8-/.test(tail || '');
  const F8 = D.j8fig;
  if (F8 && engine.j8fig?.on && !j8 && !o.index) {
    const mine = new Set(D.free || []);
    if (F8.twig) for (let b = F8.twig.b0; b < F8.twig.b0 + F8.twig.nT; b++) mine.add(b);
    for (const F of F8.fronds || []) for (let b = F.b0; b < F.b0 + F.bones; b++) mine.add(b);
    const L = [];
    for (let t = 0; t < I.length; t += 3) if (!mine.has(S[I[t] * 4])) L.push(I[t], I[t + 1], I[t + 2]);
    if (!L.length) return null;
    if (L.length < I.length) I = Uint32Array.from(L);
  }
  const E = eventRec(act);
  const fr = (t) => Math.min(D.n - 1, Math.max(0, Math.round((t - D.start) * D.fps)));
  const hits = (D.impacts || act.impacts || []).filter((e) => e && e.p);
  const must = hits.map((e) => fr(e.t + 0.03));
  const rec = kind === 'free' && E.body ? { ...E.rec, ref: E.body.bone, must } : { ...E.rec, must };
  const fronds = D.frondTint || [];
  const family = (b) => {
    const i = fronds.findIndex((F) => b >= F[0] && b < F[0] + F[1]);
    return i >= 0 ? -1 - i : b >= 2 && b < 10 && fronds.length ? -100 : b;
  };
  const leafy =
    mat === 'leaf' ||
    (j8 && mat !== 'bark' && /leaf|fern|frond|fol|petal/i.test((obj.material?.name || '') + ' ' + (tail || '')));
  const base = {
    kind: 'event',
    act: act.id || act.kind,
    motion: kind,
    mat,
    j8,
    keep: eventKeep(mat, g, obj.material),
    foliage: leafy && kind !== 'free',
    family,
    ...(I !== g.index ? { index: I } : {}),
  };
  const pre = `phys-${act.id || act.kind}-`;
  const others = (engine.renderer?.objects || engine.objects || [])
    .filter(
      (q) =>
        q &&
        q !== obj &&
        q.geometry &&
        q.geometry !== g &&
        q.geometry.position &&
        q.geometry.index?.length &&
        !q.j8ghost &&
        q.name?.startsWith(pre) &&
        (j8 || q.j8),
    )
    .map((q) => q.geometry);
  const pinsFor = (idx, pin, shape, U) => {
    if (!U.length) return;
    const X = new Float32Array(P.length);
    const few = (A, n, merit, lim, W = U) => {
      const L = [];
      for (let i = 0; i < W.length; i++) {
        const v = W[i],
          q = v * 3,
          d = merit(A[q], A[q + 1], A[q + 2]);
        if (d >= lim || (L.length === n && d >= L[n - 1][0])) continue;
        if (
          L.some(
            (e) => e[0] === d && A[e[1] * 3] === A[q] && A[e[1] * 3 + 1] === A[q + 1] && A[e[1] * 3 + 2] === A[q + 2],
          )
        )
          continue;
        let j = L.length;
        while (j && L[j - 1][0] > d) j--;
        L.splice(j, 0, [d, v]);
        if (L.length > n) L.pop();
      }
      for (const e of L) pin[e[1]] = 1;
    };
    const nearest = (A, p, n, lim, W) =>
      few(A, n, (x, y, z) => (x - p[0]) * (x - p[0]) + (y - p[1]) * (y - p[1]) + (z - p[2]) * (z - p[2]), lim * lim, W);
    const lowest = (A, n) => few(A, n, (x, y) => y, Infinity);
    let near = U;
    if (E.seamPts.length)
      contactPins(
        P,
        idx,
        E.seamPts,
        j8
          ? { r: 0.002, count: 2, reach: 1.5, mask: pin }
          : { r: kind === 'free' ? 0.0005 : 0.0004, count: 4, reach: 1, mask: pin },
      );
    if (!leafy) joinPins(g, idx, others, pin);
    const B = E.body;
    if (B) {
      const at = (f) => xf(E.rec.mats(f), B.bone, B.c);
      if (E.hangTop) nearest(P, E.hangTop, kind === 'free' ? 3 : 4, kind === 'free' ? 0.02 : 0.012);
      for (const e of hits) {
        const f = fr(e.t);
        if (e.on === 'ground') {
          if (kind === 'free') lowest(shape(f, X, U), 4);
          continue;
        }
        const c0 = at(f);
        if (kind !== 'free') {
          near = U.filter(
            (v) =>
              Math.abs(P[v * 3] - c0[0]) < 0.4 &&
              Math.abs(P[v * 3 + 1] - c0[1]) < 0.4 &&
              Math.abs(P[v * 3 + 2] - c0[2]) < 0.4,
          );
          if (!near.length) continue;
        }
        for (const dt of [0, 0.05, 0.1]) {
          const h = fr(e.t + dt),
            c = at(h);
          shape(h, X, near);
          if (kind === 'free') nearest(X, dt ? [c[0], c[1] - B.r, c[2]] : e.p, 2, B.r * 3);
          else nearest(X, c, 3, B.r * 1.6, near);
        }
      }
      if (kind === 'free') lowest(shape(D.n - 1, X, U), 4);
    } else for (const e of hits) nearest(shape(fr(e.t), X, U), e.p, 3, 0.05);
  };
  return skinnedRig(base, rec, g, I, o, pinsFor);
}

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
  ss = (a, b, x) => {
    const t = cl((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

function creatureModel(C, g, id, engine) {
  const W = WINGS[id];
  if (!W || !CAST[id]) return null;
  const S = anatomy(id, W);
  if (!S.L.hero) return null;
  const E = g.extra,
    I = g.index,
    nv = g.position.length / 3,
    side = W.damage?.side === 1 ? -1 : 1;
  const map = new Int32Array(nv).fill(-1),
    v = [],
    idx = [],
    spec = [{}, {}];
  for (let k = 0; k < 2; k++) {
    const v0 = v.length / 3,
      t0 = idx.length / 3;
    for (let i = 0; i < nv; i++)
      if (Math.round(E[i * 4]) === k && Math.sign(E[i * 4 + 1]) === side) {
        map[i] = v.length / 3;
        v.push(E[i * 4 + 2], E[i * 4 + 3], g.color ? g.color[i * 4 + 2] : 0);
      }
    for (let t = 0; t < I.length; t += 3)
      if (map[I[t]] >= v0 && Math.round(E[I[t] * 4]) === k) idx.push(map[I[t]], map[I[t + 1]], map[I[t + 2]]);
    spec[k] = { ...(k ? W.hind : W.fore), verts: [v0, v.length / 3 - v0], tris: [t0, idx.length / 3 - t0] };
  }
  if (!v.length) return null;
  S.rig = wingRig(
    { ...W, fore: spec[0], hind: spec[1] },
    { v: Float32Array.from(v), i: Uint32Array.from(idx) },
    S.hinge,
  );
  const T = engine?.options?.tune || {},
    { c, s, o } = C.S;
  S.bloom = bloomOf(
    T.crtbloom === 0 || CFG.bloom === 0
      ? false
      : C.plant.perches.map(({ pos: [x, y, z], normal: [a, b, d], radius }) => ({
          radius,
          pos: [c * x + s * z + o[0], y + o[1], -s * x + c * z + o[2]],
          normal: [c * a + s * d, b, -s * a + c * d],
        })),
  );
  return S;
}

const PTS = [K.pos, K.probe, ...[0, 1, 2, 3, 4, 5].map((k) => K.feet + k * 3)];
function creaturePose(C, i, t, out) {
  const {
      perf,
      S: { c, s, o },
    } = C,
    A = perf.actors[i].track,
    n = POSE_N,
    x = Math.min(perf.frames - 1, Math.max(0, t * perf.fps)),
    f = Math.max(0, Math.min(perf.frames - 2, Math.floor(x))),
    u = x - f,
    a = f * n,
    b = Math.min(perf.frames - 1, f + 1) * n;
  for (let k = 0; k < n; k++) out[k] = A[a + k] + (A[b + k] - A[a + k]) * u;
  if (!(out[K.scale] > 0)) out[K.scale] = 1;
  for (const k of PTS) {
    const px = out[k],
      pz = out[k + 2];
    out[k] = c * px + s * pz + o[0];
    out[k + 1] += o[1];
    out[k + 2] = -s * px + c * pz + o[2];
  }
  for (const k of [K.fwd, K.up]) {
    const px = out[k],
      pz = out[k + 2];
    out[k] = c * px + s * pz;
    out[k + 2] = -s * px + c * pz;
  }
  return out;
}

function creatureShape(S, g, R, out = new Float32Array(g.position.length)) {
  const P = g.position,
    N = g.normal,
    W = g.wind,
    E = g.extra,
    UV = g.uv,
    nv = P.length / 3,
    L = S.rig.g,
    e0 = EXT * 16;
  const lat = [0, 1].map((s) => {
    const A = new Float32Array(NLAT * 3),
      b = (LAT + s * LATI) * 16;
    for (let k = 0; k < NLAT; k++) {
      A[k * 3] = R[b + k * 4];
      A[k * 3 + 1] = R[b + k * 4 + 1];
      A[k * 3 + 2] = R[b + k * 4 + 2];
    }
    return A;
  });
  const bw = (t) => {
    const t2 = t * t,
      t3 = t2 * t;
    return [(1 - t) ** 3 / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6];
  };
  const bg = (t) => {
    const t2 = t * t;
    return [-0.5 * (1 - t) ** 2, 1.5 * t2 - 2 * t, -1.5 * t2 + t + 0.5, 0.5 * t2];
  };
  const bx = R[e0 + 16],
    by = R[e0 + 17],
    br0 = R[e0 + 19],
    lag = R[e0 + 15] * 0.7 + R[e0 + 14] * 0.4,
    sa = R[e0 + 7];
  const qrot = (qx, qy, qz, qw, x, y, z, o) => {
    const tx = 2 * (qy * z - qz * y),
      ty = 2 * (qz * x - qx * z),
      tz = 2 * (qx * y - qy * x);
    o[0] = x + qw * tx + (qy * tz - qz * ty);
    o[1] = y + qw * ty + (qz * tx - qx * tz);
    o[2] = z + qw * tz + (qx * ty - qy * tx);
    return o;
  };
  const p = [0, 0, 0];
  for (let v = 0; v < nv; v++) {
    const q = v * 3,
      w4 = v * 4,
      part = Math.round(E[w4]);
    if (part < 2) {
      const side = E[w4 + 1],
        h = part === 1 ? 2 : 0,
        rc = R[8 + h],
        rs = R[9 + h],
        px = R[20 + h],
        py = R[21 + h],
        dx = N[q] - px,
        dy = N[q + 1] - py;
      const fx = cl((px + dx * rc - dy * rs - L.x0) / L.dx, 1, NX - 2.001),
        fy = cl((py + dx * rs + dy * rc - L.y0) / L.dy, 1, NY - 2.001),
        i = Math.floor(fx),
        j = Math.floor(fy);
      const wx = bw(fx - i),
        wy = bw(fy - j),
        gx = bg(fx - i),
        gy = bg(fy - j),
        A = lat[side > 0 ? 1 : 0];
      let X = 0,
        Y = 0,
        Z = 0,
        ax = 0,
        ay = 0,
        az = 0,
        cx = 0,
        cy = 0,
        cz = 0;
      for (let b = 0; b < 4; b++)
        for (let a = 0; a < 4; a++) {
          const k = ((j + b - 1) * NX + i + a - 1) * 3,
            w = wx[a] * wy[b],
            u = gx[a] * wy[b],
            s = wx[a] * gy[b];
          X += A[k] * w;
          Y += A[k + 1] * w;
          Z += A[k + 2] * w;
          ax += A[k] * u;
          ay += A[k + 1] * u;
          az += A[k + 2] * u;
          cx += A[k] * s;
          cy += A[k + 1] * s;
          cz += A[k + 2] * s;
        }
      const H = side > 0 ? 4 : 0;
      if (h) {
        const nx = ay * cz - az * cy,
          ny = az * cx - ax * cz,
          nz = ax * cy - ay * cx,
          l = Math.hypot(nx, ny, nz) || 1,
          d = (0.011 + (0.006 - 0.011) * R[H + 3]) / l;
        X -= nx * d;
        Y -= ny * d;
        Z -= nz * d;
      }
      const tb = cl((S.waist - X) / (S.waist - bx)),
        br = br0 * (1 - 0.5 * tb * tb) * ss(bx - 0.08, bx + 0.06, X) * ss(S.front + 0.04, S.neck, X),
        dyb = (Y - by * tb) / Math.max(br * 1.2, 1e-3);
      const lim = Math.max(0.004, br * Math.sqrt(cl(1 - dyb * dyb)) * ss(0.25, 0.9, R[H])) + (h ? 0.007 : 0),
        hh = Math.max(0.012 - Math.abs(Z - lim), 0) / 0.012;
      out[q] = X;
      out[q + 1] = Y;
      out[q + 2] = (Math.max(Z, lim) + hh * hh * 0.003) * side;
      continue;
    }
    const A = (HDR + Math.round(W[w4])) * 16,
      B = (HDR + Math.round(W[w4 + 1])) * 16,
      wa = W[w4 + 2],
      wb = 1 - wa,
      rad = W[w4 + 3];
    let x = P[q],
      y = P[q + 1],
      z = P[q + 2],
      ta = 0;
    if (rad > 0) {
      x *= rad;
      y *= rad;
      z *= rad;
    } else {
      ta = cl((S.waist - x) / (S.waist - S.tail));
      const x0 = x;
      if (part === 7 || part === 10) {
        const ox = E[w4 + 1],
          oy = E[w4 + 2],
          oz = E[w4 + 3],
          l = Math.hypot(ox, oy, oz) * lag * UV[v * 2];
        x += ox - 0.15 * l;
        y += oy + 0.35 * l;
        z += oz;
      }
      if (part === 2 || part === 7) {
        const sn = Math.sin(3.1416 * ta),
          wm = sn * cl(0.3 - N[q + 1]),
          bu = (1 - sa) * 0.5 * sn;
        y += wm * 0.012 * lag;
        z *= 1 + wm * 0.08 * Math.abs(lag);
        y += N[q + 1] * 0.04 * bu;
        z *= 1 + bu;
      }
      const ka = ss(S.waist + 0.02, S.waist - 0.04, x0),
        kh = ss(S.neck - 0.01, S.neck + 0.01, x0);
      let kr = R[e0 + 6] + (1 / Math.sqrt(sa) - R[e0 + 6]) * ka;
      kr += (1 - kr) * kh;
      x = cl(x, S.waist, S.neck) * R[e0 + 5] + Math.max(x - S.neck, 0) + Math.min(x - S.waist, 0) * sa;
      y *= kr;
      z *= kr;
    }
    const ax = R[A + 12],
      ay = R[A + 13],
      az = R[A + 14],
      aw = R[A + 15];
    let qx = R[B + 12],
      qy = R[B + 13],
      qz = R[B + 14],
      qw = R[B + 15];
    if (ax * qx + ay * qy + az * qz + aw * qw < 0) {
      qx = -qx;
      qy = -qy;
      qz = -qz;
      qw = -qw;
    }
    const dual = (tx, ty, tz, a, b, c, d) => [
      0.5 * (d * tx + ty * c - tz * b),
      0.5 * (d * ty + tz * a - tx * c),
      0.5 * (d * tz + tx * b - ty * a),
      -0.5 * (tx * a + ty * b + tz * c),
    ];
    const da = dual(R[A + 3], R[A + 7], R[A + 11], ax, ay, az, aw),
      db = dual(R[B + 3], R[B + 7], R[B + 11], qx, qy, qz, qw);
    let rx = ax * wa + qx * wb,
      ry = ay * wa + qy * wb,
      rz = az * wa + qz * wb,
      rw = aw * wa + qw * wb;
    const il = 1 / Math.max(Math.hypot(rx, ry, rz, rw), 1e-6);
    rx *= il;
    ry *= il;
    rz *= il;
    rw *= il;
    const d0 = (da[0] * wa + db[0] * wb) * il,
      d1 = (da[1] * wa + db[1] * wb) * il,
      d2 = (da[2] * wa + db[2] * wb) * il,
      d3 = (da[3] * wa + db[3] * wb) * il;
    qrot(rx, ry, rz, rw, x, y, z, p);
    p[0] += 2 * (rw * d0 - d3 * rx + (ry * d2 - rz * d1));
    p[1] += 2 * (rw * d1 - d3 * ry + (rz * d0 - rx * d2));
    p[2] += 2 * (rw * d2 - d3 * rz + (rx * d1 - ry * d0));
    if (!(rad > 0) && R[e0 + 12] > 0 && ta > 0) {
      const nx = R[e0 + 8],
        ny = R[e0 + 9],
        nz = R[e0 + 10],
        gp = p[0] * nx + p[1] * ny + p[2] * nz - R[e0 + 11],
        k = 1 - cl(Math.max(gp, 0) ** 2 / 0.0009);
      const push =
        Math.min(Math.max(-gp + 0.004, 0) + 0.006 * k * k * k * (1 + 3 * cl(Math.max(gp, 0) ** 2 / 0.0009)), 0.022) *
        R[e0 + 12];
      p[0] += nx * push;
      p[1] += ny * push;
      p[2] += nz * push;
    }
    out[q] = p[0];
    out[q + 1] = p[1];
    out[q + 2] = p[2];
  }
  return out;
}

function creatureRig(C, obj, o, engine) {
  const g = obj.geometry,
    actors = C.perf.actors || [],
    id = (/^creature-(.+?)(-far)?$/.exec(obj.name || '') || [])[1] || actors[0]?.species;
  const who = actors.map((a, i) => (a.species === id ? i : -1)).filter((i) => i >= 0);
  if (!who.length) return null;
  const store = creatureStore.get(C.perf) || creatureStore.set(C.perf, {}).get(C.perf);
  const near = C.creatures?.objects?.find((q) => q.name === 'creature-' + id) || obj;
  const S = (store[id] ||= creatureModel(C, near.geometry, id, engine));
  if (!S) return null;
  const t0 = C.act?.start ?? 0,
    dur = C.perf.duration,
    pose = new Float32Array(POSE_N),
    R = new Float32Array(REC * 16),
    X = new Float32Array(16),
    i0 = who[0];
  const shapeAt = (lt) => {
    creaturePose(C, i0, lt, pose);
    pose[K.seed] = (0.37 + i0 * 0.618) % 1;
    solve(S, pose, R, X);
    return creatureShape(S, g, R);
  };
  const T = actors[i0].track,
    n = C.perf.fps,
    F = C.perf.frames,
    val = (f, k) => T[f * POSE_N + k];
  const arg = (fn) => {
    let b = 0,
      bv = -Infinity;
    for (let f = 0; f < F; f++) {
      if (val(f, K.visible) < 0.5) continue;
      const s = fn(f);
      if (s > bv) {
        bv = s;
        b = f;
      }
    }
    return b;
  };
  const grip = (f) => {
    let s = 0;
    for (let k = 0; k < 6; k++) s += val(f, K.grip + k);
    return s;
  };
  const calm = arg(
    (f) =>
      -Math.abs(val(f, K.flap)) -
      Math.abs(val(f, K.load)) -
      Math.abs(val(f, K.twist)) -
      Math.abs(val(f, K.drag)) -
      Math.abs(val(f, K.stretch)),
  );
  const picks = [
    arg((f) => val(f, K.load) + 0.5 * val(f, K.drag)),
    arg((f) => -val(f, K.load) - 0.5 * val(f, K.drag)),
    arg((f) => grip(f) + val(f, K.prob) + 0.3 * val(f, K.flap)),
    arg((f) => Math.abs(val(f, K.twist)) + Math.abs(val(f, K.abd))),
  ];
  const frames = [...new Set(picks)].filter((f) => f !== calm).slice(0, o.poses ?? 4);
  const rest = shapeAt(calm / n),
    poses = frames.map((f) => shapeAt(f / n));
  const nv = g.position.length / 3,
    E = g.extra,
    W = g.wind,
    pin = new Uint8Array(nv),
    hair = new Uint8Array(nv);
  const held = new Set();
  for (let v = 0; v < nv; v++) {
    const part = Math.round(E[v * 4]);
    if (part === 7 || part === 10) {
      hair[v] = 1;
      continue;
    }
    if (!(W[v * 4 + 3] > 0)) continue;
    const f = W[v * 4] + (1 - W[v * 4 + 2]),
      node = Math.round(f);
    if (Math.abs(f - node) > 0.2) continue;
    const leg = node >= NODE.leg && node < NODE.ant && (node - NODE.leg) % NLEG,
      key =
        part === 5 && leg === 9
          ? node
          : part === 9 && leg === NLEG - 1
            ? 'c' + node + (g.position[v * 3 + 1] > 0)
            : part === 6 && node === NODE.prob + NPROB - 1
              ? node
              : null;
    if (key !== null && !held.has(key)) {
      held.add(key);
      pin[v] = 1;
    }
  }
  let reach = 0;
  for (const A of [rest, ...poses]) {
    const s = sphereOf(A, g.index);
    reach = Math.max(reach, Math.hypot(s[0], s[1], s[2]) + s[3]);
  }
  const sc = S.C.R * (val(calm, K.scale) > 0 ? val(calm, K.scale) : 1),
    tmp = new Float32Array(POSE_N);
  const off = engine?.options?.tune?.crtfly === 0;
  const at = (t) => {
    const lt = t - t0;
    if (off || lt < -0.001 || lt > dur + 0.001) return null;
    let best = null;
    for (const i of who) {
      creaturePose(C, i, lt, tmp);
      if (tmp[K.visible] <= 0.5) continue;
      const r = reach * S.C.R * tmp[K.scale];
      if (!best) best = [tmp[0], tmp[1], tmp[2], r];
      else {
        const d = Math.hypot(tmp[0] - best[0], tmp[1] - best[1], tmp[2] - best[2]);
        best = [(best[0] + tmp[0]) / 2, (best[1] + tmp[1]) / 2, (best[2] + tmp[2]) / 2, Math.max(best[3], r) + d / 2];
      }
    }
    return best;
  };
  const r = {
    kind: 'butterfly',
    species: id,
    far: /-far$/.test(obj.name || ''),
    at,
    poses,
    times: frames.map((f) => t0 + f / n),
    rest,
    pin,
    keep: ['round(extra.x)'],
    scale: sc,
    foliage: false,
    strands: { mask: hair, from: 0.016, fade: 0.03, along: Float32Array.from({ length: nv }, (_, v) => g.uv[v * 2]) },
    pose: (t) => shapeAt(t - t0),
    model: S,
  };
  r.extraOpts = {
    pieces: Int32Array.from({ length: nv }, (_, v) => (Math.round(E[v * 4]) < 2 ? (E[v * 4 + 1] > 0 ? 1 : 2) : 0)),
  };
  return finish(r, g);
}
const creatureStore = new WeakMap();
