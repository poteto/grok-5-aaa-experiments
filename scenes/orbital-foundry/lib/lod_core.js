import * as S from './lod_shared.js';
import { select as pickClusters, frustum } from './lod_cluster.js';
import { buildModel, fit, forget, unitCost, sphereUnion, clearCache, reuse } from './lod_core_build.js';
import { chunkModel } from './chunks.js';
import { patchResolve, need } from './lod_core_wgsl.js';
import * as SH from './lod_core_share.js';
import { EXAMPLE } from './lod_core_example.js';
import * as XR from './lod_core_run.js';
import * as XP from './lod_core_pool.js';
import { Q as XQ, learn as xLearn, stored as xStored } from './lod_core_q.js';
import { baseOf as xBase } from './lod_core_build.js';
const { LOD, warn } = S;
const now = () => performance.now();
const EMPTY = new Uint32Array(0);
let plans = new Map(),
  live = [],
  ctx0 = null,
  data = [],
  views = [],
  stats = { cpuMs: 0, cpuAvg: 0, frames: 0, loadMs: 0, uploads: 0, scale: {} };
let table = { row: 0, version: -1, rows: null, n: 0 };
export { patchResolve };

/*                                                       */
function recover(I, m) {
  const O = globalThis.__outside;
  if (!O || !m.parts) return null;
  for (const sid in O) {
    const C = O[sid];
    if (!C?.items || (I.shots && !I.shots.includes(sid))) continue;
    const it = C.items.find((i) => i.eid === I.id);
    if (!it) continue;
    const own = []
      .concat(it.model || [])
      .find(
        (q) =>
          q &&
          q !== m &&
          q.parts?.length === m.parts.length &&
          q.mesh?.positions?.length === m.mesh.positions.length &&
          S.hasDense(q),
      );
    let from = null;
    if (!m.dense && !own?.dense)
      for (const b of Object.values(C.crew?.raw?.crew || {})) {
        const q = b?.model || b?.suit?.model;
        if (
          q &&
          q !== m &&
          q.dense &&
          q.mesh?.positions &&
          (q.mesh.positions === (own || it.model)?.mesh?.positions ||
            (String(m.name).startsWith(q.name + '-') && q.mesh.positions.length === m.mesh.positions.length))
        ) {
          from = q;
          break;
        }
      }
    if (own || from) return { own, from };
  }
  return null;
}
/*                                                                                                       */
function outline(m) {
  let h = 2166136261;
  const mix = (v) => {
    h = Math.imul(h ^ (v | 0), 16777619);
  };
  const str = (s) => {
    for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i));
  };
  const arr = (a) => {
    if (!a) return;
    mix(a.length);
    const U = a.BYTES_PER_ELEMENT === 4 ? new Uint32Array(a.buffer, a.byteOffset, a.length) : a;
    for (let i = 0; i < U.length; i++) mix(U[i]);
  };
  const M = m.mesh;
  arr(M.positions);
  arr(M.indices);
  arr(M.normals);
  arr(M.uvs);
  arr(M.edges);
  arr(M.ao);
  let budget = 200000;
  const gens = [];
  const walk = (o, d) => {
    if (o == null || budget-- < 0) return;
    const t = typeof o;
    if (t === 'number') return mix(Math.round(o * 1e5));
    if (t === 'string' || t === 'boolean') return str(String(o));
    if (t === 'function') {
      gens.push(o);
      return str(String(o));
    }
    if (t !== 'object') return;
    if (d > 8) {
      budget = -2;
      return;
    }
    if (ArrayBuffer.isView(o)) {
      arr(o);
      return;
    }
    if (Array.isArray(o)) {
      mix(o.length);
      for (const x of o) walk(x, d + 1);
      return;
    }
    for (const k of Object.keys(o)) {
      str(k);
      walk(o[k], d + 1);
    }
  };
  walk(m.dense, 0);
  for (const p of m.parts) {
    const { dense, ...rest } = p;
    str(JSON.stringify(rest));
    walk(dense, 0);
  }
  str(
    JSON.stringify([
      m.joints,
      m.lights,
      m.zones,
      m.sockets,
      m.doubleSided,
      m.meta?.skin
        ? { ...m.meta, skin: { ...m.meta.skin, dense: 0 } }
        : m.meta?.skinDense
          ? { ...m.meta, skinDense: 0 }
          : m.meta,
    ]),
  );
  return budget < 0 ? null : { key: (h >>> 0) + ':' + M.positions.length + ':' + M.indices.length, gens };
}
/*                                                                  */
const agree = (a, b) => a.gens.length === b.gens.length && a.gens.every((g, k) => g === b.gens[k]);
const fixed = (I) =>
  (!I.moving || I.still) &&
  !I.soft?.length &&
  !I.charHost &&
  new Set(I.lods.filter(Boolean)).size === 1 &&
  !I.model.mesh.instances &&
  !I.model.instances;
/*                                                                                        */
async function mergeCopies(users) {
  const by = new Map();
  let merged = 0;
  const xn = new Map(),
    xk = (m) => m.mesh.positions.length + ':' + m.mesh.indices.length;
  for (const [m, list] of users)
    if (S.hasDense(m) && list.every((I) => fixed(I) && I.shots)) xn.set(xk(m), (xn.get(xk(m)) || 0) + 1);
  for (const [m, list] of [...users]) {
    if (!S.hasDense(m) || !list.every((I) => fixed(I) && I.shots) || xn.get(xk(m)) < 2) continue;
    let o;
    try {
      o = outline(m);
    } catch {
      continue;
    }
    if (!o) continue;
    const shots = new Set(list.flatMap((I) => I.shots));
    const cands = by.get(o.key) || by.set(o.key, []).get(o.key);
    let into = null;
    for (const c of cands)
      if (![...shots].some((s) => c.shots.has(s)) && agree(c.o, o)) {
        into = c;
        break;
      }
    if (!into) {
      cands.push({ m, o, shots });
      continue;
    }
    for (const I of list) {
      I.lods = I.lods.map((q) => (q === m ? into.m : q));
      if (I.model === m) I.model = into.m;
      users.get(into.m).push(I);
    }
    for (const s of shots) into.shots.add(s);
    users.delete(m);
    merged++;
  }
  return merged;
}
/*                                                                                                        */
function surroundings(W, ctx) {
  let pts = null;
  return (I, g, vs) => {
    if (!pts) {
      pts = [];
      for (const J of W.instances) {
        if ((J.moving && !J.still) || !J.model?.mesh?.positions || J.radius < 1) continue;
        const P = J.model.mesh.positions,
          M = J.rest,
          n = P.length / 3,
          st = Math.max(1, Math.floor(n / 3000));
        for (let i = 0; i < n; i += st) {
          const x = P[i * 3],
            y = P[i * 3 + 1],
            z = P[i * 3 + 2];
          pts.push(
            M[0] * x + M[4] * y + M[8] * z + M[12],
            M[1] * x + M[5] * y + M[9] * z + M[13],
            M[2] * x + M[6] * y + M[10] * z + M[14],
          );
        }
      }
      pts = Float32Array.from(pts);
    }
    let pixel = Infinity,
      near = Infinity;
    const mine = new Set(vs.map((v) => v.time + '|' + v.pos.length + '|' + v.shotIndex + '|' + (v.extra ? 1 : 0)));
    for (const v of views) {
      if (!mine.has(v.time + '|' + v.pos.length + '|' + v.shotIndex + '|' + (v.extra ? 1 : 0))) continue;
      let best = Infinity;
      for (let i = 0; i < pts.length; i += 3) {
        const dx = pts[i] - v.pos[0],
          dy = pts[i + 1] - v.pos[1],
          dz = pts[i + 2] - v.pos[2],
          fz = dx * v.fwd[0] + dy * v.fwd[1] + dz * v.fwd[2];
        if (fz <= 0.05 || fz > best) continue;
        const lim = fz * v.tanY;
        if (
          Math.abs(dx * v.right[0] + dy * v.right[1] + dz * v.right[2]) > lim * 1.78 ||
          Math.abs(dx * v.up[0] + dy * v.up[1] + dz * v.up[2]) > lim
        )
          continue;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < best) best = d;
      }
      if (isFinite(best)) {
        const p = (Math.max(best, 0.05) * v.tanY) / 540;
        if (p < pixel) {
          pixel = p;
          near = best;
        }
      }
    }
    return { pixel, near };
  };
}
/*                                                                                                      */
export function filmViews(ctx, per = 10) {
  const out = S.filmViews(ctx, per),
    cam = ctx.camAt || ctx.film.cameraAt;
  const ends = [];
  ctx.film.shots.forEach((s, si) => {
    for (const t of [0, Math.max(0, s.duration - 0.02)]) ends.push({ s, si, t });
  });
  const shots = ends.map((q, i) => ({ ...q.s, start: i * 1e4, duration: 1 }));
  const pick = (T) => ends[Math.floor(T / 1e4)];
  const more = S.filmViews(
    {
      ...ctx,
      film: { shots },
      camAt: (T) => {
        const q = pick(T);
        return cam(q.s.start + q.t);
      },
    },
    1,
  ).filter((v) => !v.extra);
  more.forEach((v, i) => {
    const q = ends[i];
    const w = { ...v, shot: q.s.id, shotIndex: q.si, t: q.t, time: q.s.start + q.t };
    if ('sun' in v)
      try {
        const d = ctx.film.sunAt?.(w.time)?.dir,
          l = d && Math.hypot(d[0], d[1], d[2]);
        if (l > 0) w.sun = [d[0] / l, d[1] / l, d[2] / l];
      } catch {}
    out.push(w);
  });
  return out;
}
async function prepare(ctx) {
  ctx0 = ctx;
  plans = new Map();
  live = [];
  data = [];
  freed = false;
  holding = false;
  const C = LOD.cfg;
  XR.start(ctx);
  const xrules = new Map();
  if (!C.on) return;
  if (!(C.error > 0)) C.error = 1;
  else C.error = +C.error;
  C.teams ||= {};
  C.budget ||= S.BUDGET;
  const t0 = now(),
    W = ctx.W;
  if (EXAMPLE) {
    try {
      await EXAMPLE(ctx);
    } catch (e) {
      warn('example failed', e);
    }
  }
  const users = new Map(),
    lost = new Map();
  for (const I of W.instances) {
    if (I.charHost || I.spec?.character) continue;
    for (const m of new Set(I.lods.filter(Boolean))) {
      if (!m.mesh?.indices) continue;
      let has = S.hasDense(m);
      if (XQ.on && globalThis.__lodRules) {
        const r = xrules.has(m) ? xrules.get(m) : XR.rules(m, I);
        xrules.set(m, r);
        if (r) has = true;
      }
      if (!m.dense && I.soft?.length) {
        const r = lost.get(m) || recover(I, m);
        if (r) {
          lost.set(m, r);
          has = true;
        }
      }
      if (has) (users.get(m) || users.set(m, []).get(m)).push(I);
    }
  }
  if (!users.size && !XQ.on) return;
  stats.merged = LOD.cfg.merge === false ? 0 : await mergeCopies(users);
  views = filmViews(ctx, 10);
  const states = views.map((v) => W.evaluate(W.fAt(v.time, v.shotIndex)));
  const others = {},
    tally = (LOD.used ||= {});
  for (const r of LOD.sources) if (r.half !== 'core') others[r.team] = (others[r.team] || 0) + (r.stored || 0);
  for (const t in tally) {
    const v = typeof tally[t] === 'number' ? tally[t] : tally[t]?.stored || 0;
    others[t] = Math.max(others[t] || 0, v);
  }
  const cap = (t) => Math.max(0, (LOD.cfg.budget[t] || LOD.cfg.budget.owner).stored - (others[t] || 0));
  reuse.hits = 0;
  const nShots = ctx.film.shots.length,
    around = surroundings(W, ctx);
  const used = {},
    total = {};
  const TOTAL = LOD.cfg.totalStored || 2;
  const usedBy = (t, sh) => {
    let u = 0;
    const A = used[t];
    if (A) for (const s of sh) u = Math.max(u, A[s] || 0);
    return u;
  };
  const built = [];
  const share = LOD.cfg.share !== false && users.size > 1,
    book = share ? SH.ledger() : null,
    rows = new Map();
  const row = (d) => {
    const k = [d[0] || 0, d[1] || 0, d[2] || 0, d[3] || 0],
      s = k.join();
    let r = rows.get(s);
    if (!r) {
      data.push(...k);
      rows.set(s, (r = data.length / 4));
    }
    return r;
  };
  for (const [m, list] of users) {
    try {
      const sh = [];
      for (let si = 0; si < nShots; si++)
        if (
          list.some(
            (I) => (!I.shots || I.shots.includes(ctx.film.shots[si].id)) && (!I.lodFor || I.lods[I.lodFor[si]] === m),
          )
        )
          sh.push(si);
      if (!sh.length) continue;
      const skip = new Set();
      for (const I of list)
        for (const X of I.soft || []) {
          const G = W.soft?.geoAt(X, m);
          if (G)
            for (const id of G.partIds) {
              const k = m.parts.findIndex((p, i) => (p.id ?? i) === id);
              if (k >= 0) skip.add(k);
            }
        }
      const groups = ['root'];
      for (const j of m.joints || []) if (!groups.includes(j.name || 'root')) groups.push(j.name || 'root');
      for (const p of m.parts) if (!groups.includes(p.group || 'root')) groups.push(p.group || 'root');
      const cache = new Map(),
        near = new Map();
      const viewsOf = (g) => {
        if (cache.has(g)) return cache.get(g);
        const out = [];
        for (const I of list) {
          const gi = Math.max(0, I.groups.indexOf(g));
          views.forEach((v, k) => {
            const st = states[k];
            if (!st.vis[I.index] || (I.lodFor && I.lods[I.lodFor[v.shotIndex]] !== m)) return;
            const M = st.grp[I.index]?.[gi] || st.root[I.index];
            if (M) out.push(S.localView(v, M));
          });
        }
        cache.set(g, out);
        return out;
      };
      const team = m.parts.some((p) => p.skin === 'steel' || p.skin === 'tiles')
        ? 'surface'
        : /^crew/.test(m.name || '')
          ? 'crew'
          : 'owner';
      const R = lost.get(m);
      const env = {
        skip,
        team,
        views: viewsOf,
        clusters: true,
        trimChunks: true,
        groupIndex: (g) => Math.max(0, groups.indexOf(g)),
        left: (t) => Math.max(0, Math.min(cap(t) - usedBy(t, sh), cap(t) * TOTAL - (total[t] || 0))),
        around: (g, vs) => {
          if (!near.has(g)) near.set(g, around(list[0], g, vs));
          return near.get(g);
        },
        data: row,
      };
      if (R) {
        env.denseOf = (i) => R.own?.parts[i]?.dense ?? m.parts[i]?.dense;
        env.whole = R.own?.dense ?? m.dense ?? R.from?.dense ?? null;
      }
      if (xrules.get(m)) XR.applyRules(env, m, xrules.get(m));
      const plan = await buildModel(m, env);
      if (!plan.units.length) continue;
      plan.share =
        share &&
        !R &&
        SH.sharable(m, list) &&
        !W.instances.some((I) => (I.charHost || I.spec?.character) && I.lods?.includes(m));
      if (plan.units.some((u) => u.R)) plan.share = false;
      if (plan.share)
        try {
          SH.noteParts(m, plan.units);
        } catch {
          plan.share = false;
        }
      for (const u of plan.units) {
        const c = unitCost(u),
          A = (used[u.team] ||= new Float64Array(nShots));
        for (const s of sh) A[s] += c;
        total[u.team] = (total[u.team] || 0) + c - (plan.share ? book.add([u], m) : 0);
      }
      Object.assign(plan, { model: m, users: list, groups, viewsOf, sh });
      for (const u of plan.units) u.sh = sh;
      built.push(plan);
    } catch (e) {
      warn(`${m.name} skipped`, e);
    }
  }
  const saved = (us) => (book ? book.saved(us) : 0);
  const fitAll = (us, lim) => {
    const raw = us.reduce((a, u) => a + unitCost(u), 0);
    if (raw <= lim) return;
    for (let k = 0; k < 3; k++) {
      const now = us.filter((u) => !u.gone),
        s = saved(now),
        r = now.reduce((a, u) => a + unitCost(u), 0);
      if (r - s <= lim) break;
      fit(now, lim + s);
    }
  };
  for (const t in used) {
    const us = built.flatMap((p) => p.units.filter((u) => u.team === t && !u.gone));
    const raw = us.reduce((a, u) => a + unitCost(u), 0),
      before = raw - (raw > cap(t) * TOTAL ? saved(us) : 0);
    for (let s = 0; s < nShots; s++)
      if (used[t][s] > cap(t))
        fit(
          us.filter((u) => !u.gone && u.sh.includes(s)),
          cap(t),
        );
    if (before > cap(t) * TOTAL)
      fitAll(
        us.filter((u) => !u.gone),
        cap(t) * TOTAL,
      );
    const raw2 = us.reduce((a, u) => a + unitCost(u), 0),
      after = raw2 < raw ? raw2 - (raw > cap(t) * TOTAL ? saved(us) : 0) : before;
    if (after < before) warn(`${t}: ${Math.round(before)} stored triangles trimmed to ${Math.round(after)}`);
  }
  const lim = Math.min(ctx.device?.limits?.maxStorageBufferBindingSize || 512 << 20, 512 << 20);
  let baseV = 0;
  const seen = new Set();
  for (const I of W.instances)
    for (const m of I.lods)
      if (m && !seen.has(m)) {
        seen.add(m);
        baseV += (m.mesh?.positions?.length || 0) / 3;
      }
  const room = Math.max(2e5, ((lim * 0.8) / 32 - baseV) * 0.9 - (XQ.on && XP.wanted() ? 4e6 : XQ.on ? 1.5e6 : 0));
  const every = built.flatMap((p) => p.units.filter((u) => !u.gone));
  fitAll(every, room);
  for (const plan of built) {
    const t1 = now(),
      keep = [];
    for (const u of plan.units) {
      if (u.gone) {
        forget(plan, u);
        continue;
      }
      try {
        if (u.holdViews && u.type === 'field' && !u.tie) holdField(u);
        u.emit();
        u.emit = null;
        u.J = u.under = null;
        u.pk = u.own = u.from = null;
        u.holdViews = null;
        keep.push(u);
      } catch (e) {
        forget(plan, u);
        if (u.tie) u.tie.bad = true;
        warn(`${u.rec.name} skipped`, e);
      }
    }
    for (let i = keep.length - 1; i >= 0; i--) if (keep[i].tie?.bad) forget(plan, keep.splice(i, 1)[0]);
    for (const u of keep) {
      if (u.tie) u.tie.units = null;
      if (u.hold || u.tie?.hold) holding = true;
    }
    plan.units = keep;
    if (!keep.some((u) => u.stored > 0 || u.proxy || u.R || u.pg)) continue;
    const share = (now() - t1) / Math.max(1, plan.recs.length);
    plan.recs = plan.recs.filter((r) => (r.units = r.units.filter((u) => keep.includes(u))).length);
    for (const r of plan.recs) {
      r.stored = r.units.reduce((a, u) => a + u.stored, 0);
      r.bytes = r.units.reduce((a, u) => a + u.bytes, 0);
      r.ms = Math.round(r.ms + share);
      const on = r.units.filter((u) => u.stored > 0);
      r.focus = (on.length ? on : r.units).slice().sort((a, b) => a.rank - b.rank)[0];
      r.big = r.units.length > 1 && r.sph[3] > 2;
    }
    let copies = 1;
    for (let si = 0; si < nShots; si++)
      copies = Math.max(copies, plan.users.filter((I) => !I.shots || I.shots.includes(ctx.film.shots[si].id)).length);
    plan.copies = Math.min(copies, 32);
    plan.casts = plan.users.some((I) => I.castShadow !== false);
    if (plan.users.every((I) => I.shots)) {
      const ids = [...new Set(plan.users.flatMap((I) => I.shots))];
      plan.shot = ids.length === 1 ? ids[0] : ids;
    }
    growBounds(plan);
    plans.set(plan.model, plan);
  }
  const mine = {};
  for (const p of plans.values())
    for (const u of p.units) {
      const A = (mine[u.team] ||= new Float64Array(nShots));
      for (const s of p.sh) A[s] += u.stored || 0;
    }
  for (const t in mine) {
    const v = (others[t] || 0) + Math.max(0, ...mine[t]);
    if (tally[t] && typeof tally[t] === 'object') tally[t].stored = v;
    else tally[t] = v;
  }
  if (XQ.on) {
    XR.cover(W, plans, xBase);
    await XP.compile(ctx.device);
  }
  stats.reused = reuse.hits;
  clearCache();
  stats.loadMs = now() - t0;
}
/*                                                           */
function holdField(u) {
  const D = u.F,
    C = D.C4,
    by = [];
  for (const v of u.holdViews) if (!v.extra && v.shotIndex != null) (by[v.shotIndex] ||= []).push(v);
  u.held = [];
  by.forEach((vs, si) => {
    const A = (D.heldAt ||= []),
      B = (A[si] ||= new Float32Array(D.R.n)),
      se = S.shotError ? S.shotError(vs[0].shot) : 1;
    for (let j = 0; j < u.list.length; j++) {
      const i = u.list[j];
      let k = 0;
      for (const v of vs) {
        const d = Math.max(
            Math.hypot(C[i * 4] - v.pos[0], C[i * 4 + 1] - v.pos[1], C[i * 4 + 2] - v.pos[2]) - C[i * 4 + 3],
            0.02,
          ),
          q = 540 / v.tanY / d;
        if (q > k) k = q;
      }
      B[i] = k / se;
    }
    u.held[si] = B;
  });
}
let holding = false;
/*
 */
function holdView(view) {
  if (!holding || !view || view.shotIndex == null) return null;
  let z = 1;
  const floor = () => ({ si: view.shotIndex, z: 1, floor: true });
  try {
    const c = view.t != null && view.tanY > 0 ? (ctx0.camAt || ctx0.film.cameraAt)(view.t) : null;
    if (c) {
      z = Math.tan((c.fovY * Math.PI) / 360) / view.tanY;
      if (
        view.free &&
        !(
          z > 1.25 &&
          Math.hypot(c.position[0] - view.eye[0], c.position[1] - view.eye[1], c.position[2] - view.eye[2]) < 0.05
        )
      )
        return floor();
    } else if (view.free) return floor();
  } catch {
    if (view.free) return floor();
  }
  return { si: view.shotIndex, z: z > 1.25 ? Math.round(z * 20) / 20 : 1 };
}
/*                                                                        */
function growBounds(plan) {
  const m = plan.model,
    st = plan.store;
  if (!st.n || !m.bounds?.min) return;
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  {
    const P = st.P;
    {
      let a = Infinity,
        b = Infinity,
        c = Infinity,
        d = -Infinity,
        e = -Infinity,
        g = -Infinity;
      const N = st.n;
      for (let i = 0; i < N; i++) {
        const v = i * 3,
          x = P[v],
          y = P[v + 1],
          z = P[v + 2];
        if (x < a) a = x;
        if (x > d) d = x;
        if (y < b) b = y;
        if (y > e) e = y;
        if (z < c) c = z;
        if (z > g) g = z;
      }
      lo[0] = a;
      lo[1] = b;
      lo[2] = c;
      hi[0] = d;
      hi[1] = e;
      hi[2] = g;
    }
  }
  const tiny =
    m.mesh.indices.length <= 3 * 2 * Math.max(1, m.parts.length) &&
    plan.units.every((u) => u.add || !u.baseTris.length || u.baseTris.length <= 2);
  const b = tiny
    ? { min: lo, max: hi }
    : { min: lo.map((v, k) => Math.min(v, m.bounds.min[k])), max: hi.map((v, k) => Math.max(v, m.bounds.max[k])) };
  const mid = (q) => [0, 1, 2].map((k) => (q.min[k] + q.max[k]) / 2);
  m.bounds = b;
  if (tiny) for (const p of m.parts) if (p.dense) p.bounds = { min: [...b.min], max: [...b.max] };
  for (const I of plan.users) {
    if (I.model !== m || !I.rest) continue;
    const M = I.rest,
      a = [1e30, 1e30, 1e30],
      z = [-1e30, -1e30, -1e30];
    for (let i = 0; i < 8; i++) {
      const w = toWorld(M, [b[i & 1 ? 'max' : 'min'][0], b[i & 2 ? 'max' : 'min'][1], b[i & 4 ? 'max' : 'min'][2], 0]);
      for (let k = 0; k < 3; k++) {
        a[k] = Math.min(a[k], w[k]);
        z[k] = Math.max(z[k], w[k]);
      }
    }
    I.bounds = { min: a, max: z };
    I.radius = Math.hypot(z[0] - a[0], z[1] - a[1], z[2] - a[2]) / 2;
    I.center = mid(I.bounds);
    I.lcenter = mid(b);
  }
}

/*                                                                   */
/*                                                                                     */
function carryMeta(assets) {
  for (const a of assets) {
    const P = a.g?.model?.parts;
    if (!P || !a.parts) continue;
    for (let i = 0; i < P.length && i < a.parts.length; i++)
      if (P[i]?.meta != null && a.parts[i] && a.parts[i].meta === undefined) a.parts[i].meta = P[i].meta;
  }
}
export function reserve(assets) {
  live = [];
  try {
    carryMeta(assets);
  } catch {}
  if (!plans.size) return { v: 0, i: 0 };
  if (freed) {
    freed = false;
    plans = new Map();
    warn('meshes committed again after load-time arrays were freed; base kept');
    return { v: 0, i: 0 };
  }
  if (XQ.on)
    XP.reserve(
      Math.max(
        0,
        (480 << 20) / 32 -
          assets.reduce((s, a) => s + a.g.nV, 0) -
          [...plans.values()].reduce((s, q) => s + q.store.n, 0) -
          4e6,
      ),
    );
  let v = 0,
    i = 0;
  for (const a of assets) {
    a.lod = null;
    const plan = plans.get(a.g.model);
    if (!plan || a.charProxy) continue;
    const v1 = v,
      i1 = i;
    try {
      const g = a.g;
      let r = g.ranges.find((r) => r.set < 0);
      if (!r) {
        if (plan.B.nT && !plan.B.inst.size) continue;
        r = { set: -1, start: 0, count: 0, copies: 1 };
        g.ranges = [r, ...g.ranges];
      }
      const B = plan.B;
      let map = null;
      if (r.count !== B.nT * 3 || r.start !== 0) {
        map = new Int32Array(B.nT).fill(-1);
        let o = r.start;
        for (let t = 0; t < B.nT; t++)
          if (!B.inst.has(B.tPart[t])) {
            map[t] = o;
            o += 3;
          }
        if (o !== r.start + r.count) throw new Error('prepared geometry differs');
      }
      const baseIdx = (tris) => {
        const o = new Uint32Array(tris.length * 3);
        for (let k = 0; k < tris.length; k++) {
          const s = map ? map[tris[k]] : tris[k] * 3;
          o[k * 3] = g.idx[s];
          o[k * 3 + 1] = g.idx[s + 1];
          o[k * 3 + 2] = g.idx[s + 2];
        }
        return o;
      };
      let kept = [];
      for (let t = 0; t < B.nT; t++) if (B.owner[t] < 0 && !B.inst.has(B.tPart[t])) kept.push(t);
      const gmap = plan.groups.map((n) => Math.max(0, g.groups.indexOf(n)));
      const st = plan.store;
      const fresh = !st.mapped;
      st.mapped = true;
      if (fresh && gmap.some((x, k) => x !== k))
        for (let k = 0; k < st.n; k++) {
          const w = k * 8 + 6;
          st.U[w] = ((st.U[w] & 0xffff) | (gmap[st.U[w] >>> 16] << 16)) >>> 0;
        }
      const ext = new Uint32Array(g.outParts.length);
      for (let k = 0; k < g.nV; k++) {
        const e = g.attr[k * 8 + 5];
        if (e && !ext[g.attr[k * 8 + 4]]) ext[g.attr[k * 8 + 4]] = e;
      }
      if (ext.some(Boolean)) for (let k = 0; k < st.n; k++) st.U[k * 8 + 5] = ext[st.U[k * 8 + 4]];
      let cap = 0,
        scap = 0;
      const units = [];
      for (const u of plan.units) {
        if (fresh) {
          u.g = gmap[u.g] ?? 0;
          if (u.tie && !u.tie.mapped) {
            u.tie.mapped = true;
            u.tie.g = gmap[u.tie.g] ?? 0;
          }
          u.base = baseIdx(u.baseTris);
          u.far = u.proxy || (u.farTris === u.baseTris ? u.base : u.farTris.length ? baseIdx(u.farTris) : EMPTY);
          let mx = 0;
          if (u.type === 'chain') {
            for (const l of u.lv) if (l) mx = Math.max(mx, l.length);
          } else if (u.type === 'cluster') mx = u.h.sourceTriangles * 3;
          else {
            u.inst = Array.from(u.list).filter((k) => u.F.lv[k]);
            mx = maxField(u);
          }
          u.max = Math.max(mx, u.far.length, u.base.length);
          XR.reserveUnit(u, baseIdx);
        }
        cap += u.max;
        units.push(u);
      }
      if (XQ.on) {
        if (fresh) {
          kept = XR.autoUnits(plan, g, kept, baseIdx);
          plan.kept2 = kept;
        } else if (plan.kept2) kept = plan.kept2;
        for (const u of plan.autoU || []) {
          cap += u.max;
          units.push(u);
        }
      }
      const keptIdx = baseIdx(kept);
      scap = plan.casts ? cap + (XQ.on ? XR.castRoom(plan) : 0) : 0;
      let ch = null;
      if (
        plan.casts &&
        (keptIdx.length + cap - (plan.autoU || []).reduce((s, u) => s + u.max, 0)) / 3 >= 30000 &&
        g.groups.length <= 256
      ) {
        const K =
          keptIdx.length >= 3000
            ? chunkModel(
                {
                  ranges: [{ set: -1, start: 0, count: keptIdx.length }],
                  idx: keptIdx,
                  P: g.P,
                  attr: g.attr,
                  groups: g.groups,
                },
                { min: 1000 },
              )
            : null;
        ch = {
          idx: K ? K.idx : keptIdx,
          chunks: K
            ? K.chunks
            : keptIdx.length
              ? [{ g: 0, start: 0, count: keptIdx.length, box: [-1e9, -1e9, -1e9, 1e9, 1e9, 1e9] }]
              : [],
        };
      }
      const L = (a.lod = {
        a,
        plan,
        units,
        kept: keptIdx,
        cap,
        scap,
        ch,
        nv: st.n,
        slots: [],
        range: r,
        teams: [...new Set(units.map((u) => u.team))],
      });
      L.vo = v;
      v += st.n;
      L.io = i;
      const sk = plan.casts ? keptIdx.length : 0;
      for (let c = 0; c < plan.copies; c++) {
        L.slots.push({ off: i, soff: i + keptIdx.length + cap, sig: null, ssig: null, shot: -1, ver: 0 });
        i += keptIdx.length + cap + sk + scap;
      }
      const sph = g.spheres.slice(),
        tiny = plan.B.nT <= 2 * Math.max(1, plan.B.parts.length);
      for (let k = 0; k < sph.length; k++) {
        const mine = units.filter((u) => u.g === k).map((u) => u.sph);
        if (mine.length) sph[k] = sphereUnion(sph[k] && !(tiny && !keptIdx.length) ? [sph[k], ...mine] : mine);
      }
      L.spheres = sph;
      live.push(L);
    } catch (e) {
      v = v1;
      i = i1;
      a.lod = null;
      warn(`${plan.model.name}: base kept`, e);
    }
  }
  if (live.length > 1 && live.some((L) => L.plan.share) && !live.some((L) => L.plan.abs)) {
    try {
      const r = SH.lay(live, assets);
      v = r.v;
      stats.shared = r.tris;
    } catch (e) {
      v = 0;
      for (const L of live) {
        L.vo = v;
        L.nv = L.plan.store.n;
        v += L.nv;
        L.map = L.alias = null;
        for (const u of L.units) u.saved = u.savedBytes = 0;
      }
      warn('shared storage skipped', e);
    }
  }
  if (XQ.on && XP.wanted()) {
    XQ.pool0 = v;
    v += XP.stats().size;
    XQ.arena = i;
    i += XR.arena();
  }
  return { v, i };
}
function maxField(u) {
  let s = 0;
  for (const k of u.inst) {
    let m = 0;
    for (const l of u.F.lv[k]) if (l && l.length > m) m = l.length;
    s += m;
  }
  return s;
}
/*                                                                    */
export function fill(pos, attr, idx, v0, i0, addBatch, batches) {
  for (const L of live)
    try {
      const a = L.a,
        st = L.plan.store,
        o = v0 + L.vo;
      if (L.map) SH.fillShared(L, pos, attr, v0);
      else {
        pos.set(st.P.subarray(0, st.n * 3), o * 3);
        attr.set(st.U.subarray(0, st.n * 8), o * 8);
        for (let k = 0; k < st.n; k++) attr[(o + k) * 8 + 4] += a.p0;
      }
      const done = new Map();
      (globalThis.__leanMem ||= []).push([
        'lod-fill',
        () => {
          done.clear();
        },
      ]);
      const abs = (X, d) => {
        if (!X || !X.length || X.lodAbs) return X;
        if (done.has(X)) return done.get(X);
        const Y = new Uint32Array(X.length),
          M = d === null ? L.map : null;
        if (M) for (let k = 0; k < X.length; k++) Y[k] = M[X[k]] + v0;
        else for (let k = 0; k < X.length; k++) Y[k] = X[k] + d;
        Y.lodAbs = true;
        done.set(X, Y);
        return Y;
      };
      const D = L.map ? null : o;
      if (!L.plan.abs || L.plan.abs !== o + ':' + a.v0) {
        if (L.plan.abs) {
          a.lod = null;
          continue;
        }
        L.plan.abs = o + ':' + a.v0;
        L.plan.keptAbs = abs(L.kept, a.v0);
        L.plan.skeptAbs = L.ch && L.ch.idx !== L.kept ? abs(L.ch.idx, a.v0) : L.plan.keptAbs;
        L.v0 = v0;
        for (const u of L.units) {
          if (u.auto) {
            XR.fillUnit(L, u, abs, D, pos);
            continue;
          }
          const same = u.far === u.base;
          u.base = abs(u.base, a.v0);
          u.far = same ? u.base : abs(u.far, u.proxy ? D : a.v0);
          if (u.type === 'chain') u.lv = u.lv.map((l) => l && abs(l, D));
          else if (u.type === 'cluster') u.h.indices = abs(u.h.indices, D);
          else for (const k of u.inst) u.F.lv[k] = u.F.lv[k].map((l) => l && abs(l, D));
          if (XQ.on) XR.fillUnit(L, u, abs, D, pos);
        }
      }
      for (const s of L.slots) {
        s.i0 = i0 + s.off;
        s.s0 = i0 + s.soff;
        s.k = L.plan.keptAbs.length;
        idx.set(L.plan.keptAbs, s.i0);
        s.buf = new Uint32Array(L.cap);
        s.batch = addBatch(s.i0, s.k);
        s.B = batches[s.batch];
        s.tags = [];
        if (L.plan.casts) {
          idx.set(L.plan.skeptAbs, s.s0);
          s.sbuf = new Uint32Array(L.scap);
          s.sbatch = addBatch(s.s0, s.k);
          batches[s.batch].lodAlt = s.sbatch;
          s.SB = batches[s.sbatch];
          if (L.ch) s.ch = { c0: s.s0, ch: { chunks: L.ch.chunks.slice() } };
        }
      }
      for (const r of L.plan.recs)
        if (!r.out) {
          const I = L.plan.users[0],
            f = r.big ? r.focus.sph : r.sph;
          if (L.map)
            for (const u of r.units) {
              r.stored -= u.saved || 0;
              r.bytes -= u.savedBytes || 0;
            }
          r.out = S.report({
            team: r.team,
            name: r.name,
            kind: r.kind,
            half: 'core',
            stored: r.stored,
            bytes: r.bytes + Math.round(((L.cap + L.scap) * 4 * L.slots.length) / L.plan.recs.length),
            ms: r.ms,
            levels: r.levels,
            at: toWorld(I.rest || I.local, f),
            mix: new Array(r.levels).fill(0),
            ...describe(r.focus),
            ...((r.shot ?? L.plan.shot) != null ? { shot: r.shot ?? L.plan.shot } : {}),
          });
        }
    } catch (e) {
      L.a.lod = null;
      warn(`${L.plan.model.name}: base kept`, e);
    }
  live = live.filter((L) => L.a.lod);
  if (XQ.on) {
    XQ.pool0 = v0 + (XQ.pool0 || 0);
    XQ.arena = i0 + (XQ.arena || 0);
    try {
      XR.commit(live, views);
    } catch (e) {
      warn('rigid extension failed', e);
    }
  }
  if (LOD.cfg.keepArrays !== true) {
    for (const L of live) {
      const st = L.plan.store;
      globalThis.__mf?.(st.P, st.U);
      st.P = st.U = st.F = st.W = null;
      st.blocks = [];
      L.map = null;
      L.plan.B = null;
      L.plan.viewsOf = null;
      globalThis.__mf?.(L.kept, L.ch?.idx);
      L.kept = null;
      if (L.ch) L.ch.idx = null;
      for (const u of L.units) {
        u.claim = null;
        u.costAt = u.costNow = u.drop = u.dropAll = null;
        u.V = null;
        if (u.src) u.src = null;
        if (u.tie) u.tie.drop = u.tie.dropAll = null;
        if (u.F?.shapes)
          for (const sh of u.F.shapes)
            if (sh) {
              sh.L = null;
              sh.lay = null;
              sh.plane = null;
            }
      }
    }
    freed = live.length > 0;
    (globalThis.__leanMem ||= []).push([
      'lod-core',
      () => {
        let n = 0;
        for (const L of live) {
          n +=
            (L.plan.keptAbs?.byteLength || 0) +
            (L.plan.skeptAbs !== L.plan.keptAbs ? L.plan.skeptAbs?.byteLength || 0 : 0);
          L.plan.keptAbs = L.plan.skeptAbs = null;
          L.alias = null;
          for (const u of L.units) {
            u.baseTris = u.farTris = null;
          }
        }
        return n;
      },
    ]);
  }
}
let freed = false;
function describe(u) {
  let errors = u.errors;
  if (u.type === 'field' && !u.tie) {
    const i = u.inst[0] ?? u.list[0],
      sc = u.F.SC[i] || 1;
    errors = u.F.shapes[u.F.R.shape[i]].errors.map((e) => e * sc);
  } else if (u.type === 'cluster') {
    forcedClusters(u.h, 0, null);
    errors = u.h.thr;
  }
  const far = u.farError;
  return { errors: Array.from(errors || [], (e) => e || 0), farError: isFinite(far) ? far : null };
}
export const spheres = (a) => (a.lod ? a.lod.spheres : a.g.spheres);
function toWorld(m, s) {
  if (!m) return [s[0], s[1], s[2], s[3]];
  const sc = Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]);
  return [
    m[0] * s[0] + m[4] * s[1] + m[8] * s[2] + m[12],
    m[1] * s[0] + m[5] * s[1] + m[9] * s[2] + m[13],
    m[2] * s[0] + m[6] * s[1] + m[10] * s[2] + m[14],
    s[3] * sc,
  ];
}

const matOf = (d, g, a) => {
  const ms = d.matrices;
  if (!ms) return null;
  if (ms.length === undefined) return ms[a.groups[g]] || ms.root;
  if (typeof ms[0] === 'number')
    return ms.length >= (g + 1) * 16
      ? ms.subarray
        ? ms.subarray(g * 16, g * 16 + 16)
        : ms.slice(g * 16, g * 16 + 16)
      : ms;
  return ms[g] || ms[0];
};
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/*                                                                 */
function local(view, planes, m) {
  const e = view.eye;
  if (!m) m = IDENT;
  const s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2] || 1,
    s = Math.sqrt(s2);
  const dx = e[0] - m[12],
    dy = e[1] - m[13],
    dz = e[2] - m[14];
  const x = (m[0] * dx + m[1] * dy + m[2] * dz) / s2,
    y = (m[4] * dx + m[5] * dy + m[6] * dz) / s2,
    z = (m[8] * dx + m[9] * dy + m[10] * dz) / s2;
  let pl = null,
    cp = null;
  if (planes) {
    pl = new Float64Array(planes.length * 4);
    cp = [];
    planes.forEach((p, i) => {
      const a = (m[0] * p[0] + m[1] * p[1] + m[2] * p[2]) / s,
        b = (m[4] * p[0] + m[5] * p[1] + m[6] * p[2]) / s,
        c = (m[8] * p[0] + m[9] * p[1] + m[10] * p[2]) / s,
        w = p[3] / s - (a * x + b * y + c * z);
      pl[i * 4] = a;
      pl[i * 4 + 1] = b;
      pl[i * 4 + 2] = c;
      pl[i * 4 + 3] = w;
      cp.push([a, b, c, w]);
    });
  }
  return { x, y, z, ppu: view.ppu, pl, eye: [x, y, z], planes: cp };
}
const vis = (V, x, y, z, r) => {
  const p = V.pl;
  if (!p) return true;
  for (let i = 0; i < p.length; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false;
  return true;
};
const dist = (V, x, y, z, r) => {
  const dx = x - V.x,
    dy = y - V.y,
    dz = z - V.z,
    d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
  return d > 0.02 ? d : 0.02;
};
function choose(E, n, k, far, F) {
  if (F === 'base') return n;
  if (F !== null) return F < 0 ? 0 : F >= n ? n - 1 : F | 0;
  if (far * k <= 1) return n;
  let l = 0;
  while (l + 1 < n && E[l + 1] * k <= 1) l++;
  return l;
}
function blend(E, n, l, k, far) {
  const next = l + 1 < n ? E[l + 1] : far;
  if (!(next > 0) || next === Infinity) return 0;
  const a = (E[l] || 0) * k,
    b = next * k,
    lo = a > 0 ? a / b : 0.5,
    u = 1 / Math.max(b, 1e-6),
    v = (u - lo) / Math.max(1 - lo, 1e-6);
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
/* 
                                                                                         
                                                            
 */
/*                                                                                        */
function caster(E, n, l, k, mode) {
  if (mode === 'same' || l >= n - 1) return l;
  return E[l + 1] * k <= CASTER ? l + 1 : l;
}
let CASTER = 2.5,
  stamp = 0;
const forceOf = () => {
  const f = LOD.cfg.force;
  return f === 'base' ? f : typeof f === 'number' ? f : null;
};
const errorOf = () => (LOD.cfg.error > 0 ? +LOD.cfg.error : 1);
function chooseAll(L, Vs, o, out) {
  const F = forceOf(),
    err = errorOf(),
    items = out.items;
  items.length = 0;
  let h1 = 0x811c9dc5 | 0,
    h2 = 7,
    h3 = 11;
  const mix = (v) => {
    h1 = Math.imul(h1 ^ v, 16777619);
    h2 = (Math.imul(h2, 31) + v) | 0;
  };
  const put = (l, b) => {
    mix(l);
    if (b) h3 = (Math.imul(h3, 31) + b) | 0;
  };
  const wantBlend = o.blend,
    marks = out.marks;
  if (marks) marks.length = 0;
  for (const t in out.tris) out.tris[t] = 0;
  const units = L.units;
  stamp++;
  const xq = o.q !== undefined;
  let xu = -1;
  if (xq) {
    o.hide = o.slot ? XR.seenFor(o.slot, o)?.hid || null : null;
    out.own = [];
    out.ref = [];
    out.ext = [];
    out.esig = 0;
    out.hid = 0;
    out.add = 0;
  }
  const xfill = () => {
    if (xq) {
      let n = 0;
      while (out.own.length < items.length / 3) {
        const j = out.own.length * 3;
        if (items[j] >= 0) n += items[j + 2].length;
        out.own.push(xu * 4096 + 4095);
      }
      if (n && xu >= 0 && units[xu].o) XR.count(units[xu], o, out, n / 3);
    }
  };
  let xf0 = 0;
  for (let ui = 0; ui < units.length; ui++) {
    const u = units[ui],
      V = Vs[u.g],
      s = u.sph,
      G = u.tie;
    if (xq) {
      xfill();
      xu = ui;
      if (u.o?.range) {
        u.f0 ??= u.farError;
        u.farError = Infinity;
        xf0 = 1;
      }
      if (o.face && !u.auto && !XR.faces(o.face, V[0], s)) continue;
    }
    if (marks) marks.push(items.length, ui);
    if (o.cull && !vis(V[0], s[0], s[1], s[2], s[3] + 0.02)) {
      mix(-1);
      continue;
    }
    const W = G ? Vs[G.g] || V : V,
      H = G ? G.hold : u.hold,
      hk = H && o.si != null ? H[o.si] : undefined;
    const sc =
      (1 / (err * u.bias * (hk ? 1 : o.scale[G ? G.team : u.team] || 1))) *
      (xq ? XR.kOf(u, o, V[0]) : o.shadow && u.o ? XR.castK(u, o) : 1);
    const q = G ? G.sel : u.sel;
    let k = 0;
    if (hk) k = hk * (o.z || 1);
    if (!hk || o.floor)
      for (let j = 0; j < W.length; j++) {
        const kk = W[j].ppu / dist(W[j], q[0], q[1], q[2], q[3]);
        if (kk > k) k = kk;
      }
    k *= sc;
    const rec = o.rec ? u.rec : null;
    const far = u.farError;
    const farIdx = F === 'base' ? u.base : u.far;
    const sm = o.sm || u.shadow;
    if (xq && o.hide && (u.R || u.pg) && o.hide.get(ui * 4096 + 4095) === false) {
      out.hid += u.max / 3;
      mix(-5);
      continue;
    }
    if ((xq || u.auto || u.plain || u.pg) && XR.pick(u, ui, V[0], k, o, out, put, mix, F, sc, hk, far)) continue;
    if (o.shadow && sm === 'base') {
      if (u.base.length) items.push(-1, 0, u.base);
      mix(-3);
      continue;
    }
    if (u.type === 'chain') {
      const E = u.errors,
        n = E.length;
      let l = u.first >= n ? n : choose(E, n, k, far, F);
      if (xq && u.first < n) l = XR.chosen(u, l, k, o, F, far);
      if (l >= n) {
        if (farIdx.length) items.push(-1, 0, farIdx);
        mix(-2);
        continue;
      }
      let b = wantBlend && F === null ? Math.round(blend(E, n, l, k, far) * 16) : 0;
      if (l < u.first) l = u.first;
      if (o.shadow) {
        const c =
          sm === 'own' && !G?.same
            ? XR.ownCast(E, n, l, k, u)
            : caster(E, n, l, F === null ? k : Infinity, o.sm || (G?.same ? 'same' : sm));
        if (c !== l && (G ? !G.hollow[c] : u.lv[c].length)) l = c;
      }
      const X = u.lv[l];
      if (X.length) items.push(l, b, X);
      put(l, b);
      out.tris[u.team] = (out.tris[u.team] || 0) + X.length / 3;
      if (rec && (X.length || G)) {
        rec.d += X.length / 3;
        rec.mix[l] = (rec.mix[l] || 0) + X.length / 3;
        if (l < rec.l) rec.l = l;
      }
    } else if (G) {
      const D = u.F,
        E = G.E,
        n = E.length;
      if (!u.on || F === 'base' || (F === null && far * k <= 1)) {
        if (farIdx.length) items.push(-1, 0, farIdx);
        mix(-2);
        continue;
      }
      let drawn = 0,
        best = 99;
      for (let j = 0; j < u.inst.length; j++) {
        const i = u.inst[j],
          sp = u.spot[i];
        if (sp.at !== stamp) {
          const q = sp.s;
          sp.at = stamp;
          if (o.cull && !vis(V[0], q[0], q[1], q[2], q[3] + 0.01)) sp.l = -1;
          else {
            let kk = 0;
            for (let w = 0; w < W.length; w++) {
              const t = W[w].ppu / dist(W[w], q[0], q[1], q[2], q[3]);
              if (t > kk) kk = t;
            }
            kk *= sc;
            let l = choose(E, n, kk, Infinity, F);
            sp.b = wantBlend && F === null ? Math.round(blend(E, n, l, kk, far) * 4) * 4 : 0;
            if (l < G.first) l = G.first;
            if (l < sp.first) l = sp.first;
            if (o.shadow) {
              const c = caster(E, n, l, F === null ? kk : Infinity, o.sm || (G.same ? 'same' : sm));
              if (c !== l && !sp.hollow[c]) l = c;
            }
            sp.l = l;
          }
        }
        const l = sp.l,
          b = sp.b;
        if (l < 0) {
          mix(-1);
          continue;
        }
        const X = D.lv[i][l];
        put(l, b);
        if (l < best) best = l;
        if (!X.length) continue;
        items.push(l, b, X);
        drawn += X.length / 3;
        if (rec) rec.mix[l] = (rec.mix[l] || 0) + X.length / 3;
      }
      out.tris[u.team] = (out.tris[u.team] || 0) + drawn;
      if (rec) {
        rec.d += drawn;
        if (best < rec.l) rec.l = best;
      }
    } else if (u.type === 'field') {
      const D = u.F;
      if (!u.on || F === 'base' || (F === null && far * k <= 1)) {
        if (farIdx.length) items.push(-1, 0, farIdx);
        mix(-2);
        continue;
      }
      const C = D.C4;
      let drawn = 0,
        best = 99;
      for (let j = 0; j < u.inst.length; j++) {
        const i = u.inst[j],
          x = C[i * 4],
          y = C[i * 4 + 1],
          z = C[i * 4 + 2],
          r = C[i * 4 + 3];
        if (o.cull && !vis(V[0], x, y, z, r + 0.01)) {
          mix(-1);
          continue;
        }
        const shp = D.shapes[D.R.shape[i]],
          E = shp.errors,
          n = E.length;
        let kk = 0,
          l,
          b = 0;
        const A = hk && F === null ? u.held?.[o.si] : null;
        if (A) {
          kk = A[i] * (o.z || 1);
          if (o.floor)
            for (let w = 0; w < V.length; w++) {
              const t = V[w].ppu / dist(V[w], x, y, z, r);
              if (t > kk) kk = t;
            }
          kk *= (sc * D.SC[i]) / (shp.bias || 1);
          l = choose(E, n, kk, Infinity, null);
        } else {
          for (let w = 0; w < V.length; w++) {
            const t = V[w].ppu / dist(V[w], x, y, z, r);
            if (t > kk) kk = t;
          }
          kk *= (sc * D.SC[i]) / (shp.bias || 1);
          l = choose(E, n, kk, Infinity, F);
          b = wantBlend && F === null ? Math.round(blend(E, n, l, kk, far * D.SC[i]) * 4) * 4 : 0;
        }
        if (l < D.first[i]) l = D.first[i];
        if (o.shadow) {
          const c = caster(E, n, l, F === null ? kk : Infinity, sm);
          if (c !== l && D.lv[i][c].length) l = c;
        }
        const X = D.lv[i][l];
        put(l, b);
        if (!X.length) continue;
        items.push(l, b, X);
        drawn += X.length / 3;
        if (l < best) best = l;
        if (rec) rec.mix[l] = (rec.mix[l] || 0) + X.length / 3;
      }
      out.tris[u.team] = (out.tris[u.team] || 0) + drawn;
      if (rec) {
        rec.d += drawn;
        if (best < rec.l) rec.l = best;
      }
    } else {
      if (F === 'base' || (F === null && far * k <= 1)) {
        if (farIdx.length) items.push(-1, 0, farIdx);
        mix(-2);
        continue;
      }
      const H = u.h,
        thr = (1 / sc) * (o.shadow && sm !== 'same' ? CASTER : 1);
      let cl;
      if (F !== null) cl = forcedClusters(H, F, o.cull ? V[0] : null);
      else if (xq && hk && u.hv?.[o.si]) {
        const key = o.si + '|' + thr + '|' + o.z;
        if (u.hk2 !== key) {
          u.hk2 = key;
          u.hc = pickClusters(
            H,
            u.hv[o.si].map((v) => ({ eye: v.eye, ppu: v.ppu * (o.z || 1), planes: null })),
            { cull: false, threshold: thr },
          ).clusters;
        }
        cl = Array.from(u.hc).filter((c) =>
          vis(V[0], H.data[c * 16], H.data[c * 16 + 1], H.data[c * 16 + 2], H.data[c * 16 + 3] + 0.02),
        );
      } else
        cl = pickClusters(
          H,
          V.map((v) => ({ eye: v.eye, ppu: v.ppu, planes: o.cull ? v.planes : null, pad: 0.02, threshold: thr })),
          { cull: o.cull, threshold: thr },
        ).clusters;
      let drawn = 0,
        best = 99;
      for (let j = 0; j < cl.length; j++) {
        const c = cl[j],
          f = H.u32[c * 16 + 14],
          cnt = H.u32[c * 16 + 15],
          l = H.level[c];
        let b = 0;
        if (wantBlend && F === null) {
          const pe = H.data[c * 16 + 13];
          if (pe < 1e38) {
            const p = c * 16 + 8,
              kk = (V[0].ppu / dist(V[0], H.data[p], H.data[p + 1], H.data[p + 2], H.data[p + 3])) * sc;
            b = Math.round(Math.min(1, 1 / Math.max(pe * kk, 1e-6)) * 4) * 4;
          }
        }
        items.push(l, b, ((H.sub ||= [])[c] ||= H.indices.subarray(f, f + cnt)));
        put(c, b);
        drawn += cnt / 3;
        if (l < best) best = l;
        if (rec) rec.mix[l] = (rec.mix[l] || 0) + cnt / 3;
      }
      out.tris[u.team] = (out.tris[u.team] || 0) + drawn;
      if (rec) {
        rec.d += drawn;
        if (best < rec.l) rec.l = best;
      }
    }
  }
  xfill();
  if (xf0) for (const u of units) if (u.f0 !== undefined) u.farError = u.f0;
  out.sig = h1 + ':' + h2 + ':' + items.length;
  out.bsig = h3;
  return out;
}
/*                                                */
function forcedClusters(H, F, V) {
  H.thr ||= (() => {
    const mx = [];
    for (let c = 0; c < H.count; c++) {
      const l = H.level[c];
      mx[l] = Math.max(mx[l] || 0, H.data[c * 16 + 12]);
    }
    for (let l = 1; l < mx.length; l++) mx[l] = Math.max(mx[l] || 0, mx[l - 1] || 0);
    return mx;
  })();
  const l = Math.max(0, Math.min(H.thr.length - 1, F | 0));
  return pickClusters(
    H,
    { eye: [0, 0, 0], ppu: 1, ortho: true, planes: V ? V.planes : null, pad: 0.02, threshold: H.thr[l] || 0 },
    { cull: !!V },
  ).clusters;
}
/*                                                                                                                       */
function write(s, items, buf, at, B, tags) {
  s.sorted = need.level && items.length > 3 * 800;
  if (s.sorted) return writeSorted(s, items, buf, at, B, tags);
  let n = 0;
  for (let i = 0; i < items.length; i += 3) {
    const X = items[i + 2];
    if (n + X.length > buf.length) throw new Error('index range overflow');
    buf.set(X, n);
    n += X.length;
  }
  if (n) LOD.device.queue.writeBuffer(LOD.scene.bs[2], at * 4, buf, 0, n);
  B.count = s.k + n;
  stats.uploads++;
  retag(items, at, tags);
}
/*                                                                             */
function writeSorted(s, items, buf, at, B, tags) {
  let n = 0;
  const keys = new Map();
  for (let i = 0; i < items.length; i += 3) {
    const key = items[i] < 0 ? -1 : items[i] * 32 + items[i + 1];
    keys.set(key, (keys.get(key) || 0) + items[i + 2].length);
  }
  const order = [...keys.keys()].sort((a, b) => a - b),
    pos = new Map();
  tags.length = 0;
  for (const key of order) {
    const c = keys.get(key);
    pos.set(key, n);
    if (key >= 0 && c) tags.push({ start: at + n, count: c, level: key >> 5, blend: (key & 31) / 16 });
    n += c;
  }
  if (n > buf.length) throw new Error('index range overflow');
  for (let i = 0; i < items.length; i += 3) {
    const key = items[i] < 0 ? -1 : items[i] * 32 + items[i + 1],
      p = pos.get(key),
      X = items[i + 2];
    buf.set(X, p);
    pos.set(key, p + X.length);
  }
  if (n) LOD.device.queue.writeBuffer(LOD.scene.bs[2], at * 4, buf, 0, n);
  B.count = s.k + n;
  stats.uploads++;
}
function retag(items, at, tags) {
  tags.length = 0;
  if (!need.level) return;
  let n = at,
    cur = null;
  for (let i = 0; i < items.length; i += 3) {
    const l = items[i],
      c = items[i + 2].length;
    if (l < 0) cur = null;
    else if (cur && cur.level === l && cur.q === items[i + 1]) cur.count += c;
    else tags.push((cur = { start: n, count: c, level: l, q: items[i + 1], blend: items[i + 1] / 16 }));
    n += c;
  }
}
/*                                                                                      */
function writeCasters(L, s, O) {
  const items = O.items,
    buf = s.sbuf,
    marks = O.marks;
  let n = 0;
  const chunks = L.ch ? L.ch.chunks.slice() : null;
  let cur = null;
  for (let m = 0; m < marks.length; m += 2) {
    const a = marks[m],
      z = m + 2 < marks.length ? marks[m + 2] : items.length;
    if (a === z) continue;
    const u = L.units[marks[m + 1]],
      at = n;
    for (let i = a; i < z; i += 3) {
      const X = items[i + 2];
      if (n + X.length > buf.length) throw new Error('index range overflow');
      buf.set(X, n);
      n += X.length;
    }
    if (!chunks) continue;
    const q = u.sph,
      r = q[3];
    if (!cur || cur.g !== u.g || cur.count > 24000)
      chunks.push(
        (cur = {
          g: u.g,
          start: s.k + at,
          count: 0,
          box: [q[0] - r, q[1] - r, q[2] - r, q[0] + r, q[1] + r, q[2] + r],
        }),
      );
    else {
      const b = cur.box;
      for (let c = 0; c < 3; c++) {
        b[c] = Math.min(b[c], q[c] - r);
        b[c + 3] = Math.max(b[c + 3], q[c] + r);
      }
    }
    cur.count += n - at;
  }
  if (n) LOD.device.queue.writeBuffer(LOD.scene.bs[2], (s.s0 + s.k) * 4, buf, 0, n);
  s.cast = n / 3;
  s.SB.count = s.k + n;
  if (chunks) s.ch.ch.chunks = chunks;
  s.ssig = O.sig;
  s.ver = ++casterVersion;
  stats.uploads++;
}
let casterVersion = 0;
const OUT2 = { items: [], tris: {}, sig: '', marks: [] };
const groupsOf = (L) => (L.gs ||= [...new Set(L.units.flatMap((u) => (u.tie ? [u.g, u.tie.g] : [u.g])))]);
function shadowCut(L, s, d, si, view, hv) {
  if (!s.SB) return;
  if (hv?.floor && !d.dynamic && si != null) hv = null;
  const o = {
    cull: false,
    shadow: true,
    scale: {},
    rec: false,
    blend: false,
    sm: LOD.cfg.shadowMode || null,
    si: hv ? hv.si : null,
    z: hv ? hv.z : 1,
    floor: !!hv?.floor,
  };
  if (XQ.on) XR.castFor(L, o, d, view);
  if (!d.dynamic && si != null) {
    const key =
      (o.ckey || '') +
      si +
      '|' +
      forceOf() +
      '|' +
      errorOf() +
      '|' +
      o.sm +
      '|' +
      CASTER +
      (holding ? '|' + o.si + '|' + o.z : '');
    if (s.shot === key && s.ssig) return;
    const Vs = [];
    for (const g of groupsOf(L)) {
      const m = matOf(d, g, L.a);
      let V = views
        .filter((v) => v.shotIndex === si)
        .map((v) => local({ eye: v.pos, ppu: 540 / v.tanY / (S.shotError ? S.shotError(v.shot) : 1) }, null, m));
      if (!V.length) V = [local(view || { eye: [0, 0, 0], ppu: 1000 }, null, m)];
      Vs[g] = V;
    }
    chooseAll(L, Vs, o, OUT2);
    if (OUT2.sig !== s.ssig) writeCasters(L, s, OUT2);
    s.shot = key;
    return;
  }
  const Vs = [];
  for (const g of groupsOf(L)) Vs[g] = [local(view, null, matOf(d, g, L.a))];
  chooseAll(L, Vs, o, OUT2);
  if (OUT2.sig !== s.ssig) writeCasters(L, s, OUT2);
  s.shot = -1;
}
const bind = (d, s) => {
  d.lodBatch = s.batch;
  d.lodCh = s.ch || null;
  d.lodVer = s.ver;
};
/*                                                                              */
export function bake(list, si) {
  if (!live.length) return list;
  try {
    for (const L of live) L.used = 0;
    for (const d of list) {
      const L = d.asset?.lod;
      if (!L) continue;
      const s = L.slots[L.used++];
      if (!s) continue;
      shadowCut(L, s, d, si, null, holding ? { si, z: 1 } : null);
      bind(d, s);
    }
  } catch (e) {
    warn('shadow cut failed', e);
  }
  return list;
}
function frame(view, st, list) {
  if (!live.length || !LOD.scene) return;
  const t0 = now();
  const planes = view.viewProj ? frustum(view.viewProj) : null;
  for (const L of live) {
    L.used = 0;
    for (const r of L.plan.recs) r.seen = false;
  }
  const draws = [];
  for (const d of list) {
    const L = d.asset?.lod;
    if (!L || d.visible === false) continue;
    const s = L.slots[L.used++];
    if (!s) continue;
    const Vs = [];
    for (const g of groupsOf(L)) Vs[g] = [local(view, planes, matOf(d, g, L.a))];
    draws.push({ d, L, s, Vs });
  }
  const hv = holdView(view);
  const o = {
    cull: true,
    shadow: false,
    scale: {},
    rec: true,
    blend: need.blend && !need.debug,
    si: hv ? hv.si : null,
    z: hv ? hv.z : 1,
    floor: !!hv?.floor,
  };
  CASTER = LOD.cfg.casterError > 0 ? +LOD.cfg.casterError : 2.5;
  XR.frame(view, o);
  let xtrim = 0;
  if (o.near > 0) {
    for (const q of draws) for (const g in q.Vs) XR.aim(q.Vs[g][0], matOf(q.d, g, q.L.a), view.fwd);
    XR.focus(draws, o);
  }
  for (let it = 0; ; it++) {
    const tot = {};
    for (const L of live)
      for (const r of L.plan.recs) {
        r.d = 0;
        r.l = 99;
        if (r.mix) r.mix.fill(0);
        else r.mix = new Array(r.levels).fill(0);
      }
    for (const q of draws) {
      q.out = q.s.out ||= { items: [], tris: {}, sig: '' };
      if (XQ.on) o.slot = o.free || o.q ? q.s : null;
      try {
        chooseAll(q.L, q.Vs, o, q.out);
        q.ok = true;
      } catch (e) {
        q.ok = false;
        if (!q.L.failed) {
          q.L.failed = true;
          warn(`${q.L.plan.model.name}: selection failed`, e);
        }
        continue;
      }
      for (const t in q.out.tris) tot[t] = (tot[t] || 0) + q.out.tris[t];
    }
    if (forceOf() !== null || it >= (o.near > 0 ? 10 : 6)) {
      if (o.dry) {
        o.dry = false;
        o.fitted = true;
        o.hyst = o.hy;
        continue;
      }
      break;
    }
    let over = false;
    for (const t in tot) {
      const cap = (LOD.cfg.budget?.[t] || LOD.cfg.budget?.owner || S.BUDGET.owner).drawn;
      if (tot[t] > cap) {
        o.scale[t] = (o.scale[t] || 1) * Math.min(4, Math.max(1.25, (tot[t] / cap) * 1.1));
        over = true;
      }
    }
    if (XQ.on && !XQ.sampling && o.near > 0) {
      if (XR.fitClose(draws, o, xtrim++)) over = true;
    } else if (XQ.on && !XQ.sampling && xtrim < 4) {
      if (o.q > 0 || view.free) {
        let t = 0;
        for (const k in tot) t += tot[k];
        const cap = XR.capFor(o, view);
        if (t > cap * 1.05) {
          o.trim *= Math.min(2, Math.max(1.15, Math.sqrt(t / cap) * 1.1));
          xtrim++;
          over = true;
        }
      }
    }
    if (!over) break;
  }
  if (XQ.on) {
    XR.finish(draws, o);
    for (const q of draws) if (q.ok && !XQ.sampling) XR.after(q, o);
    if (!XQ.sampling) {
      XR.tally(draws, o);
      try {
        XR.prefetch(view);
      } catch {}
    }
  }
  stats.scale = o.scale;
  const tags = [];
  for (const { d, L, s, Vs, out: O, ok } of draws) {
    if (!ok) continue;
    try {
      if (O.sig !== s.sig || (s.sorted && O.bsig !== s.bsig)) {
        write(s, O.items, s.buf, s.i0 + s.k, s.B, s.tags);
        s.sig = O.sig;
        s.bsig = O.bsig;
      } else if (O.bsig !== s.bsig) {
        retag(O.items, s.i0 + s.k, s.tags);
        s.bsig = O.bsig;
      }
      if (d.castShadow !== false) shadowCut(L, s, d, view.shotIndex, view, hv);
      bind(d, s);
      if (XQ.sampling) XR.wrote(s, O);
      for (const t of s.tags) tags.push(t);
      for (const r of L.plan.recs)
        if (!r.seen) {
          r.seen = true;
          let f = r.focus,
            sph = r.sph;
          if (r.big) {
            const V = Vs[f.g][0];
            let bd = Infinity;
            for (const u of r.units) {
              if (!u.stored) continue;
              const dd =
                dist(V, u.sel[0], u.sel[1], u.sel[2], 0) + (vis(V, u.sph[0], u.sph[1], u.sph[2], u.sph[3]) ? 0 : 1e4);
              if (dd < bd) {
                bd = dd;
                f = u;
              }
            }
            sph = f.sel;
          }
          r.out.at = toWorld(matOf(d, f.g, L.a), sph);
        }
    } catch (e) {
      if (!L.failed) {
        L.failed = true;
        warn(`${L.plan.model.name}: selection failed`, e);
      }
    }
  }
  for (const L of live)
    for (const r of L.plan.recs) {
      r.out.drawn = r.d;
      r.out.level = r.l === 99 ? -1 : r.l;
      r.out.mix = r.mix;
    }
  if (need.level) S.tag('core', tags);
  const ms = now() - t0;
  stats.cpuMs = ms;
  stats.frames++;
  stats.cpuAvg = stats.frames === 1 ? ms : stats.cpuAvg * 0.9 + ms * 0.1;
}

function gather() {
  if (table.version === (LOD.tagVersion || 0) && table.rows) return;
  table.version = LOD.tagVersion || 0;
  const all = [];
  if (need.level)
    for (const list of LOD.ranges.values()) for (const r of list) if (r && r.count > 0 && r.level >= 0) all.push(r);
  all.sort((a, b) => a.start - b.start);
  const nd = need.data ? data.length / 4 : 0,
    n = all.length;
  const buf = new ArrayBuffer((1 + n + nd) * 16),
    U = new Uint32Array(buf),
    F = new Float32Array(buf);
  U[0] = n;
  U[3] = nd;
  for (let i = 0; i < n; i++) {
    const r = all[i],
      w = 4 + i * 4;
    U[w] = r.start;
    U[w + 1] = r.start + r.count;
    F[w + 2] = r.level;
    F[w + 3] = r.blend || 0;
  }
  if (nd) F.set(data, 4 + n * 4);
  table.rows = U;
  table.n = n;
}
/*                                        */
export function tableWords() {
  if (!need.on) return 0;
  gather();
  return table.rows.length + 8;
}
/*                                                                                */
export function writeTable(U, o) {
  if (!need.on || !table.rows) {
    table.row = 0;
    return o;
  }
  const row = Math.max(1, o >> 2),
    T = table.rows;
  T[1] = row + 1;
  T[2] = row + 1 + table.n;
  U.set(T, row * 4);
  table.row = row;
  return row * 4 + T.length;
}
export const tableRow = () => table.row;
export const extraDraws = XR.extraDraws;
XR.bind({ chooseAll, choose, local, vis, dist, groupsOf });
globalThis[Symbol.for('of.lod.vis')] = { learn: xLearn, stored: xStored, sample: XR.sample };
LOD.halves.core = {
  version: 3,
  rigid: 6,
  groups: true,
  hold: true,
  holdFloor: true,
  zoom: true,
  stats: () => ({
    ...stats,
    cast: live.reduce((a, L) => a + (L.slots[0]?.cast || 0), 0),
    models: live.length,
    units: live.reduce((a, L) => a + L.units.length, 0),
  }),
};
LOD.hooks.prepare.push(prepare);
LOD.hooks.frame.push(frame);
globalThis.__lod.core = LOD.halves.core.stats;
