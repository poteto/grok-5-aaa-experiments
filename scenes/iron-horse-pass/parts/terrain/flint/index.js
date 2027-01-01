import { catchHooks } from './live/order.js';
//
import { OWNERS } from './set.js';
import { GEO, SEAM, unpackSet } from './kit.js';
import { drawSets, prealloc, prepareDraw } from './render.js';
import { cleanEarly } from './live/early.js';
import * as live from './live/index.js';
import * as S from './live/stored.js';
import { treesInside } from './edge.js';
import { joinWorld, canJoin, nearCams } from './world.js';
import { tidy, arrange, roleOf, coverIndex, seatLand, installQueries, trimCover, bakeMeshes } from './seat.js';
let state = null;
async function loadSet(o, env) {
  const L = env.live,
    st = L?.store?.get(o.name);
  if (st) {
    L.offer(o.name, Promise.resolve(st.early));
    return st.job();
  }
  if (L && live.LIVE.includes(o.name)) {
    let r = null;
    try {
      const R = live.take(o.name, L);
      L.go.push(R.go);
      if (L.offer) L.offer(o.name, R.early);
      else R.go();
      r = await R.done;
    } catch (e) {
      console.error('flint: generating ' + o.name + ' failed', (e && e.stack) || e);
    }
    if (r?.set) {
      L.made.add(o.name);
      L.ms = r.ms;
      return r.set;
    }
    L?.offer?.(o.name, Promise.resolve(null));
  }
  if (o.load) {
    const m = await o.load(),
      M = m.inner || m,
      wrap = (s) => (m.inner ? s && { ...s, role: m.role } : s);
    if (L?.offer && typeof M.early === 'function') {
      let E = null;
      try {
        E = cleanEarly(await M.early(env));
      } catch (e) {
        console.warn('flint: early() of ' + o.name + ' failed', (e && e.message) || e);
      }
      L.offer(o.name, Promise.resolve(E && wrap(E)));
      if (E) await new Promise((q) => setTimeout(q, 0));
      return wrap(await M.build({ ...env, deferred: !!E }));
    }
    L?.offer?.(o.name, Promise.resolve(null));
    return wrap(await M.build(env));
  }
  const b = await env.load(`terrain-flint-${o.name}.bin`);
  if (b) return unpackSet(b);
  if (o.trial) {
    const m = await import(`./${o.name}/index.js`).catch(() => null);
    if (m?.build) return m.build(env);
    console.warn('flint: no asset or module for ' + o.name);
  }
  return null;
}
const ownersOf = (q) =>
  q
    ? q
        .split(',')
        .filter(Boolean)
        .map((name) => OWNERS.find((o) => o.name === name) || { name, trial: true })
    : OWNERS;
export function preload({ query } = {}) {
  const num = (k, d) => {
    const v = query?.get?.(k);
    return v != null && Number.isFinite(+v) ? +v : d;
  };
  if (!num('flint', 1) || !num('rock', 1) || !num('flintearly', 1)) return;
  const owners = ownersOf(query?.get?.('flintset'));
  const hold =
    num('flintdefer', 1) &&
    num('flintsplit', 1) &&
    query?.get?.('flintseam') == null &&
    owners.some((o) => roleOf(o.name, o) === 'wall')
      ? num('flinthold', 3)
      : 0;
  if (num('flintdefer', 1) && num('flintstore', 1) && !globalThis.flintRec) S.fetchStored();
  for (const o of owners)
    live.start(o.name, {
      mode: num('flintlite', -1),
      n: num('flintpool', -1) < 0 ? undefined : num('flintpool', -1),
      hold,
    });
  if (owners.length && num('flintdetailon', 1)) import('./detail.js').then((m) => m.prepareDetail()).catch(() => {});
}
export async function shape(ctx, land) {
  state = null;
  if (!ctx.param('flint', 1) || !land.grids?.[0]) return;
  let owners = ownersOf(ctx.query?.get?.('flintset'));
  if (!owners.length) return;
  const sun = ctx.layout?.SUN_DIR ? Array.from(ctx.layout.SUN_DIR) : GEO.sun;
  const files = new Map(),
    jobs = new Map();
  const copy = (s) => ({
    ...s,
    pieces: (s.pieces || []).map((P) => ({ ...P })),
    cover: s.cover && s.cover.top ? { ...s.cover } : s.cover,
  });
  const pool = ctx.param('flintpool', -1),
    L = {
      mode: ctx.param('flintlite', -1),
      n: pool < 0 ? undefined : pool,
      made: new Set(),
      go: [],
      hold: ctx.param('flinthold', 3),
    };
  const byShot = !!ctx.param('flintsplit', 1);
  //
  const headroom = +ctx.param('headroom', 1);
  let skipped = [];
  if (
    ctx.baking &&
    byShot &&
    ctx.param('flintbakeskip', 1) &&
    owners.some((o) => roleOf(o.name, o) === 'wall') &&
    owners.some((o) => roleOf(o.name, o) === 'close')
  ) {
    const idle = (o) => roleOf(o.name, o) === 'close' || /^dress/.test(o.name);
    skipped = owners.filter(idle);
    owners = owners.filter((o) => !idle(o));
  }
  const defer =
    byShot &&
    !ctx.baking &&
    !!ctx.device &&
    !!ctx.track &&
    !!ctx.param('flintdefer', 1) &&
    owners.some((o) => roleOf(o.name, o) === 'wall') &&
    owners.some((o) => roleOf(o.name, o) === 'close');
  const offers = new Map(),
    waits = new Map();
  if (defer) {
    L.offer = (n, p) => offers.get(n)?.(p);
    for (const o of owners) {
      const w = { needs: [], role: roleOf(o.name, o) };
      w.early = new Promise((q) => offers.set(o.name, q));
      w.asked = new Promise((q) => {
        w.ask = q;
      });
      waits.set(o.name, w);
    }
  }
  const need = (who, n) => {
    const w = waits.get(who);
    if (w && who !== n && waits.has(n) && !L.store?.has(who)) {
      const q = waits.get(n).early.then((E) => {
        if (E) {
          w.ask(true);
          if (w.role !== 'free') for (const g of L.go) g();
        }
        return !!E;
      });
      w.needs.push(q);
    }
  };
  const loadFor = (who) => async (n) => {
    let q = files.get(n);
    if (!q) files.set(n, (q = Promise.resolve(ctx.loadAsset(n, true))));
    return q;
  };
  const env = {
    ctx,
    land,
    device: ctx.device,
    sun,
    layout: ctx.layout,
    baking: !!ctx.baking,
    heightAt: land.base.heightAt,
    load: (n) => loadFor('')(n),
    shared: (n) =>
      jobs.has(n)
        ? jobs.get(n).then(
            (s) => s && copy(s),
            () => null,
          )
        : Promise.resolve(null),
    param: (k, d) => (k === 'headroom' ? headroom : ctx.param(k, d)),
    headroom,
    SEAM,
    live: L,
    offload: false,
    hasClose: owners.some((o) => roleOf(o.name, o) === 'close'),
  };
  const t0 = performance.now();
  if (!ctx.baking && ctx.param('flintdetailon', 1))
    import('./detail.js').then((m) => m.prepareDetail()).catch(() => {});
  const edge = !!ctx.param('flintedge', 1),
    report = {},
    names = owners.map((o) => o.name),
    rec = globalThis.flintRec;
  const F = ctx.baking ? null : await S.forestMod();
  catchHooks(F, names);
  const grown = {},
    plantedBy = (n) => grown[n] || (Array.isArray(F?.[n + 'Spots']) ? F[n + 'Spots'] : []);
  const envOf = (o) => ({
    ...env,
    owner: o.name,
    load: loadFor(o.name),
    shared: (n) => {
      need(o.name, n);
      return env.shared(n).then((s) => {
        if (s && !s.trees && plantedBy(n).length) s.trees = plantedBy(n);
        return s;
      });
    },
  });
  const A = defer && !rec && land.baseGrids && ctx.param('flintstore', 1) ? await S.stored(env, names) : null;
  if (A) {
    L.store = new Map();
    const fz = S.frozen(ctx),
      bg = A.sets.filter((e) => e.worker).map((e) => e.owner),
      G = bg.length ? S.generate({ ...A, grown }, env, bg) : {};
    for (const e of A.sets) {
      const o = owners.find((q) => q.name === e.owner);
      await S.plant(e.owner, e.trees);
      grown[e.owner] = e.trees;
      const here = async () => {
        const m = await o.load();
        await new Promise((q) => setTimeout(q, 0));
        const s = await m.build({ ...envOf(o), ctx: fz, deferred: true, deferTrees: true });
        if (F?.[o.name + 'Spots']) F[o.name + 'Spots'] = e.trees;
        return s;
      };
      L.store.set(e.owner, {
        early: { ...e.more, role: e.role, cover: e.cover, pieces: e.pieces },
        job: () =>
          G[e.owner]
            ? G[e.owner].catch((err) => {
                console.warn('flint: worker for ' + e.owner + ' failed', err.message);
                return here();
              })
            : here(),
      });
    }
  }
  const startAll = (list) => {
    for (const o of list) {
      const E = envOf(o);
      if (rec) {
        const R = (rec.sets[o.name] = { params: {}, needs: [], loads: [] }),
          { param, shared, load } = E;
        Object.assign(E, {
          param: (k, d) => {
            const v = param(k, d);
            R.params[k] = [d, v];
            return v;
          },
          shared: (n) => {
            R.needs.push(n);
            return shared(n);
          },
          load: (n) => {
            R.loads.push(n);
            return load(n);
          },
        });
      }
      const j = (async () => loadSet(o, E))();
      if (rec)
        j.then(
          (s) => {
            rec.sets[o.name].set = s && copy(s);
          },
          () => {},
        );
      j.catch(() => {});
      jobs.set(o.name, j);
    }
  };
  const finish = async (o) => {
    try {
      const s = S.guard(await jobs.get(o.name), o.name, env.heightAt, report, edge);
      return s && tidy({ ...s, owner: o.name, role: s.role || o.role });
    } catch (e) {
      console.error('flint: ' + o.name + ' failed', (e && e.stack) || e);
      return null;
    }
  };
  const loadAll = async (list) => {
    startAll(list);
    return (await Promise.all(list.map(finish))).filter(Boolean);
  };
  const release = () => {
    files.clear();
    jobs.clear();
  };
  let sets,
    late = null;
  if (defer) {
    startAll(owners);
    const first = await Promise.all(
      owners.map(async (o) => {
        const w = waits.get(o.name),
          role = roleOf(o.name, o),
          full = finish(o).then(async (s) =>
            (await Promise.all(w.needs)).some(Boolean) && role === 'free' ? { dep: true } : { s },
          );
        const got = await Promise.race(
          role === 'free' && !L.store?.has(o.name)
            ? [w.asked.then(() => ({ dep: true })), full]
            : [w.early.then((E) => (E ? { E } : full)), full],
        );
        return { o, ...got };
      }),
    );
    const stand = first
      .filter((f) => f.E)
      .map(
        (f) =>
          (f.stand = tidy({
            ...f.E,
            pieces: f.E.pieces.map((P) => ({ ...P, nrm: P.pos, cast: false })),
            owner: f.o.name,
            role: f.E.role || f.o.role || roleOf(f.o.name),
          })),
      );
    const now = first.map((f) => f.stand || f.s).filter(Boolean);
    for (const s of now) s.role = roleOf(s.owner, s);
    if (stand.length && canJoin(now) && !now.some((s) => s.seam === 'space')) {
      sets = now;
      const keep = new Map(
        first.filter((f) => f.s).map((f) => [f.o.name, { ...f.s, pieces: f.s.pieces.map((P) => ({ ...P })) }]),
      );
      late = {
        names: first.filter((f) => f.E || f.dep).map((f) => f.o.name),
        join: async () => {
          const all = (await Promise.all(owners.map((o) => keep.get(o.name) || finish(o)))).filter(Boolean);
          release();
          for (const s of all) {
            s.role = roleOf(s.owner, s);
            const e = stand.find((q) => q.owner === s.owner);
            if (e) {
              s.role = e.role;
              s.cover = e.cover;
            }
          }
          return all;
        },
      };
    } else {
      for (const g of L.go) g();
      sets = (await Promise.all(first.map((f) => (f.s !== undefined ? f.s : finish(f.o))))).filter(Boolean);
      release();
    }
  } else {
    sets = await loadAll(owners);
    if (skipped.length && !sets.some((s) => roleOf(s.owner, s) === 'wall' && s.pieces.length && s.seam !== 'space'))
      sets = [...sets, ...(await loadAll(skipped))];
    release();
  }
  if (!sets.length) return;
  if (edge && F && !A)
    for (const n of names) if (Array.isArray(F[n + 'Spots'])) F[n + 'Spots'] = treesInside(F[n + 'Spots']);
  const t1 = performance.now();
  for (const s of sets) s.role = roleOf(s.owner, s);
  let split = null,
    X;
  if (byShot && !sets.some((s) => s.seam === 'space') && canJoin(sets)) {
    const cams = await nearCams();
    if (rec) {
      rec.near = S.nearKey(sets, cams, {});
      rec.before = sets.map(copy);
    }
    split = joinWorld(sets, land.base.heightAt, { early: !!late });
    sets = arrange(sets, land.base.heightAt, {});
    split.N = coverIndex(split.near);
    split.F = coverIndex(split.far);
    X = split.F;
    split.cam = cams[1];
    if (late) {
      const join = late.join;
      late.join = async () => {
        const all = await join();
        joinWorld(all, land.base.heightAt, { bare: true });
        return arrange(all, land.base.heightAt, { autoCover: false });
      };
    }
  } else {
    sets = arrange(sets, land.base.heightAt);
    X = coverIndex(sets);
  }
  state = {
    sets,
    X,
    split,
    headroom,
    late,
    live: L,
    edge: report,
    stored: A,
    ms: { load: t1 - t0, arrange: performance.now() - t1, stored: !!A },
  };
  if (rec) Object.assign(rec, { S, env, names, edge, F, split, report });
  if (ctx.baking) {
    //
    const g = land.grids[0],
      h0 = g.heights.slice();
    seatLand(land.grids, X, { baking: true });
    let n = 0,
      m = 0;
    for (let k = 0; k < h0.length; k++) {
      const e = Math.abs(g.heights[k] - h0[k]);
      if (e > 0.05) {
        n++;
        if (e > m) m = e;
      }
    }
    console.log(`flint: light bake sees the rock as ground over ${n} cells, moved up to ${m.toFixed(1)} m`);
  }
  console.log(
    `flint: ${told(sets)} in ${(performance.now() - t0).toFixed(0)} ms${late ? ' (' + late.names.join(', ') + ' join later)' : ''}`,
  );
}
const told = (sets) =>
  sets
    .map((s) => s.owner + ' ' + (s.pieces.reduce((a, p) => a + p.idx.length / 3, 0) / 1e6).toFixed(2) + 'M')
    .join(', ');
export function cover(ctx, P, S, KINDS) {
  if (!state || !ctx.param('flintgrass', 1)) return;
  state.trimmed = trimCover(state.X, P, S, KINDS);
  if (state.split) state.trimmed += trimCover(state.split.N, P, S, KINDS);
  state.hooked = true;
  console.log(`flint: removed ${state.trimmed} ground cover instances`);
}
export async function init(ctx, land, r) {
  if (!state) return;
  const { sets, X, ms, late, headroom } = state,
    st = state,
    T = ctx.terrain;
  const out = {};
  let baked = null;
  const prevBake = r.bakeInput;
  out.bakeInput = () => {
    if (!baked) {
      const p = prevBake ? prevBake() || {} : {},
        b = { meshes: [...(p.meshes || []), ...bakeMeshes(st.sets)], probes: p.probes || [] };
      if (late && !late.done) return b;
      baked = b;
    }
    return baked;
  };
  const split = state.split;
  if (!ctx.baking && (X.covers.length || split?.N.covers.length)) {
    const t0 = performance.now();
    const { makeApi } = await import('../land.js');
    const keep = land.grids.map((g, i) => (i < 2 ? { ...g, heights: g.heights.slice() } : g));
    const A = makeApi({ ...land, grids: keep });
    const L = ctx.layout;
    let S;
    if (split) {
      const g = land.grids[0],
        gn = { ...g, heights: g.heights.slice() };
      const SN = seatLand([gn], split.N, { track: L.trackProject });
      S = seatLand(land.grids, X, { track: L.trackProject });
      const wantN = gn.heights,
        H = g.heights;
      for (let k = 0; k < H.length; k++)
        if (wantN[k] < H[k]) {
          if (H[k] === keep[0].heights[k]) S.lowered++;
          H[k] = wantN[k];
          S.maxDrop = Math.max(S.maxDrop, keep[0].heights[k] - H[k]);
        }
      if (S.hide) {
        let c = 0;
        for (let k = 0; k < H.length; k++) {
          S.hide.mask[k] = SN.hide && SN.hide.mask[k] && S.hide.mask[k] ? 1 : 0;
          c += S.hide.mask[k];
        }
        S.hidden = c;
        if (!c) S.hide = null;
      }
    } else S = seatLand(land.grids, X, { track: L.trackProject });
    if (S.lowered) {
      land.grids.forEach((g, i) => {
        if (i < 2 && g.baseH) g.baseH = g.heights;
      });
      Object.assign(T, {
        grids: keep,
        heightAt: A.heightAt,
        waterAt: A.waterAt,
        normalAt: A.normalAt,
        flowAt: A.flowAt,
        surfaceAt: A.surfaceAt,
      });
      if (T.valley && A.valley) T.valley = { ...T.valley, at: A.valley.at };
    }
    if (S.hide) {
      if (r.hide && r.hide.n === S.hide.n)
        for (let k = 0; k < S.hide.mask.length; k++) S.hide.mask[k] |= r.hide.mask[k];
      out.hide = S.hide;
    }
    state.seat = { lowered: S.lowered, hidden: S.hidden, maxDrop: +S.maxDrop.toFixed(2) };
    ms.seat = performance.now() - t0;
  }
  installQueries(T, X);
  if (!ctx.baking && ctx.device) {
    const t0 = performance.now();
    const world = await worldOf(land, X);
    world.headroom = headroom;
    if (split) {
      world.split = true;
      world.nearCam = split.cam;
      world.covered = (x, z) => {
        const a = split.N.topAt(x, z);
        return a !== null ? a : X.topAt(x, z);
      };
    }
    let H = null,
      RS = null,
      gone = false;
    const stats = () => ({
      ...ms,
      ...st.seat,
      trimmed: st.trimmed,
      ...(st.live.ms ? { live: st.live.ms } : {}),
      ...(H ? H.stats() : {}),
    });
    const pre = late ? prealloc(ctx) : null;
    if (late) {
      prepareDraw(ctx, st.stored?.pipes);
      setTimeout(() => {
        for (const g of st.live.go) g();
      }, 0);
      world.pre = pre.host;
      world.rec = globalThis.flintRec;
      world.anchor = new Set(ctx.engine?.drawables || []);
      late.ready = (async () => {
        try {
          const all = await late.join();
          if (gone) return;
          const t2 = performance.now();
          ms.wait = t2 - t0;
          st.sets = all;
          late.done = true;
          console.log(`flint: joined ${told(all)} after ${(t2 - t0).toFixed(0)} ms`);
          try {
            H = await drawSets(ctx, all, world);
          } catch (e) {
            console.error('flint: drawing failed', (e && e.stack) || e);
          }
          ms.draw = performance.now() - t2;
          RS?.update(all, H);
          Object.assign(ctx.flint, { sets: all, D: H ? H.sets : [], H });
          console.log('flint: ' + JSON.stringify(stats()));
          await H?.ready;
        } catch (e) {
          console.error('flint: joining failed', (e && e.stack) || e);
        }
      })();
      ctx.track(late.ready);
    } else {
      try {
        H = await drawSets(ctx, sets, world);
      } catch (e) {
        console.error('flint: drawing failed', (e && e.stack) || e);
      }
      ms.draw = performance.now() - t0;
    }
    ctx.flint = { sets, headroom, D: H ? H.sets : [], H, state, hide: (on) => H?.hide(on), stats };
    const prevDispose = r.dispose,
      prevUpdate = r.update;
    out.dispose = () => {
      gone = true;
      prevDispose?.();
      H ? H.dispose() : pre?.host.smT.destroy();
    };
    const prevLate = r.lateInit;
    if (late)
      out.lateInit = async (c) => {
        await prevLate?.(c);
        await late.ready;
      };
    out.update = (t, fr) => {
      prevUpdate?.(t, fr);
      H?.update(t, fr);
    };
    const rs = sets.find((s) => s.rockShade);
    if (rs) out.rockShade = rs.rockShade;
    else if (ctx.param('flintshade', 1) && !r.shaderHook)
      try {
        RS = state.shade = await (await import('./shade.js')).rockShade(ctx, sets, H);
      } catch (e) {
        console.error('flint: rockShade failed', (e && e.stack) || e);
      }
    if (!late) console.log('flint: ' + JSON.stringify(stats()));
  }
  Object.assign(r, out);
}
export async function dress(dressLand, ctx, land, r) {
  const S = state?.shade;
  if (!S) return dressLand(ctx, land, r);
  const add = (desc) => {
    if (desc.label !== 'land' || !desc.code) return ctx.addDrawable(desc);
    const code = S.inject(desc.code);
    if (!code) console.warn('flint: land shader changed, rock shading left as is');
    return ctx.addDrawable(code ? { ...desc, code } : desc);
  };
  const out = await dressLand(new Proxy(ctx, { get: (o, k) => (k === 'addDrawable' ? add : o[k]) }), land, r);
  if (r.shaderHook) r.shaderHook = { ...r.shaderHook, bindings: [...(r.shaderHook.bindings || []), ...S.bindings] };
  return out;
}
async function worldOf(land, X) {
  const G = land.baseGrids || land.grids;
  const w = {
    heightAt: land.base.heightAt,
    covered: X.covers.length ? X.topAt : null,
    occAt: (x, z) => {
      const m = Math.max(Math.abs(x), Math.abs(z)),
        g = G.find((g) => m < g.half) || G[G.length - 1];
      if (!g.geo) return 1;
      const i = Math.min(g.n - 1, ((((x + g.half) / g.half) * g.n) / 2) | 0),
        j = Math.min(g.n - 1, ((((z + g.half) / g.half) * g.n) / 2) | 0);
      return g.geo[(j * g.n + i) * 4 + 3] / 255;
    },
  };
  try {
    const C = await import('../dress/cover.js'),
      D = await import('../dress/plan.js');
    if (G.every((g) => g.vcover)) {
      const R = C.coverReader(G);
      w.riverY = D.riverY;
      w.weightAt = (x, z) => {
        const t = Math.min(1, Math.max(0, (R.w(x, z) - 0.1) / 0.5));
        return t * t * (3 - 2 * t);
      };
    }
  } catch (e) {}
  return w;
}
