import { LIST } from '../list.js';
import { PW } from '../../modules/force/pw/contract.js';
import { readGrains, readCrumbs, cover, clamp } from './read.js';
import { AIR, buildAll, append } from './air.js';
import { CRUMB, placeCrumbs } from './crumbs.js';

const KNOBS = { k: 1, amount: 1, size: 1, dust: 1, lit: 1, crumbs: 1, crumbSize: 1 };
const LIVE = { cover: 1, clear: 0.6 };
const st = { on: false, live: true, info: {} };
const num = (v, d = 1) => (Number.isFinite(+v) && v !== null && v !== undefined ? Math.max(0, +v) : d);
const pick = (src, keys) => {
  const o = {};
  for (const k of Object.keys(keys)) if (src[k] !== undefined) o[k] = src[k];
  return o;
};

function setup(sim) {
  if (!sim?.hdr || st.sim === sim) return;
  st.sim = sim;
  const hdr = sim.hdr,
    O = { ...(hdr.kick || {}), ...st.O };
  st.C = cover(sim, PW, O);
  st.grains = readGrains(hdr.grains).filter((g) => g[0] > PW.t0 - 0.4 && g[0] < (PW.t1 ?? 17.5) + 0.5);
  st.crumbs = readCrumbs(hdr.crumbs);
  st.A = pick(O, AIR);
  st.K = pick(O, CRUMB);
  for (const k in KNOBS) if (Number.isFinite(O[k])) st.api.params[k] = O[k];
  Object.assign(st.api.params.o, pick(O, LIVE));
  const ok = (g) => !st.C.held(g[0]) && st.C.near(g[0]),
    cut = (st.C.hold[0] + st.C.hold[1]) / 2;
  const pre = st.grains.some((g) => g[0] < cut && ok(g)),
    post = st.grains.some((g) => g[0] >= cut && ok(g));
  st.air = pre || post;
  st.side = (st.A.split ?? AIR.split) && pre !== post ? (pre ? (t) => t < cut : (t) => t >= cut) : null;
  st.rest = st.crumbs.some((c) => st.C.near(c[0])) || O.noCrumbs === 'clear';
  st.info = {
    method: hdr.method || '',
    full: st.C.full,
    span: st.C.span,
    grains: st.grains.length,
    crumbs: st.crumbs.length,
    notes: [],
  };
  if (!st.air) {
    const m = st.grains.length
      ? 'no grains inside the covered span: v3 puffs kept'
      : 'bake has no grains: v3 puffs kept';
    st.info.notes.push(m);
    console.warn('[pwkick] ' + m);
  }
  if (!st.rest) {
    const m = 'bake has no crumbs: v3 trail crumbs kept';
    st.info.notes.push(m);
    console.warn('[pwkick] ' + m);
  }
  st.exact = st.rest && O.exact !== false;
  globalThis.__pwkick = hook;
}

const liveK = () => {
  const P = st.api.params,
    o = P.o || LIVE;
  return {
    on: st.live && num(P.k) > 0,
    amount: num(P.amount) * Math.min(1, num(P.k)),
    size: clamp(num(P.size), 0.2, 4),
    dust: num(P.dust),
    lit: num(P.lit),
    cover: num(o.cover),
    clear: Math.min(1.1, num(o.clear)),
  };
};

function bodyOf(world) {
  const fox = world.fox || {},
    ev = fox.hero?.state || fox.evaluate || world.motion?.evaluate,
    at = (t) => {
      try {
        const s = ev?.(t);
        return s?.com || s?.root || world.film?.foxAt?.(t) || null;
      } catch {
        return null;
      }
    };
  if (!at(5) && !at(15)) return null;
  const C = new Map();
  return (t) => {
    const q = Math.round(t * 20);
    let b = C.get(q);
    if (b !== undefined) return b;
    b = null;
    const c = at(q / 20),
      c0 = at(q / 20 - 0.15),
      c1 = at(q / 20 + 0.15);
    if (c && c0 && c1) {
      const fx = c1[0] - c0[0],
        fz = c1[2] - c0[2],
        l = Math.hypot(fx, fz);
      if (l > 0.05) b = { x: c[0], z: c[2], fx: fx / l, fz: fz / l };
    }
    C.set(q, b);
    return b;
  };
}

function poseOf(world) {
  const fox = world.fox || {},
    ev = fox.hero?.state || fox.evaluate || world.motion?.evaluate;
  const at = (t) => {
    try {
      const s = ev?.(t);
      const c = s?.com || s?.root;
      return c ? { c: Array.from(c), h: Array.from(s.nose || s.head || c) } : null;
    } catch {
      return null;
    }
  };
  return at(5) || at(15) ? at : null;
}

const hook = {
  air(B, { S, O, d, world }) {
    if (!st.air) return null;
    const t0 = performance.now(),
      T = world.terrain,
      A = { ...AIR, ...st.A };
    const dirL = (v) => [v[0] * d[0] + v[2] * d[1], v[1], -v[0] * d[1] + v[2] * d[0]];
    const env = {
      dirL,
      oy: O[1],
      toL: (p) => dirL([p[0] - O[0], p[1] - O[1], p[2] - O[2]]),
      top: (x, z) => T.height(x, z) + (T.pwLift ? 0 : PW.lift),
      off: world.snow?.offset || (() => 0),
      frameAt: S.frameAt,
      wind: S.wind,
      body: bodyOf(world),
      pose: poseOf(world),
      dirW: (v) => [v[0] * d[0] - v[2] * d[1], v[1], v[0] * d[1] + v[2] * d[0]],
      toW: (p) => [O[0] + p[0] * d[0] - p[2] * d[1], O[1] + p[1], O[2] + p[0] * d[1] + p[2] * d[0]],
      cam: world.film?.cameraAt
        ? (t) => {
            try {
              return world.film.cameraAt(t);
            } catch {
              return null;
            }
          }
        : null,
      clear: num(st.api.params.o?.clear, 0.5),
    };
    const { V3, M } = buildAll(st.grains, st.C, env, B, B.own, S.launch, A);
    st.info.air = { ...M.info, muted: V3.n, ms: Math.round(performance.now() - t0) };
    if (!M.grains.length) {
      st.info.notes.push('no usable grains: v3 puffs kept');
      console.warn('[pwkick] no usable grains');
      return null;
    }
    if (M.side) st.info.notes.push(`no grains ${M.info.keptSide} the pounce: v3 puffs kept there`);
    return append(B, M, V3, liveK);
  },
  v3cache: () => (st.rest ? st.v3 : null),
  crumbs(P, cache, env, rules, ctx) {
    if (!st.rest) return P.list;
    const ev = (ctx.W?.fox?.contactEvents || ctx.fox?.contactEvents || [])
      .filter((e) => e?.kind === 'paw')
      .map((e) => e.t0);
    const r = placeCrumbs(
      st.crumbs,
      st.C,
      P,
      cache,
      { ...env, stances: ev },
      st.K,
      Math.max(0, (rules.max || 1500) - P.list.length),
    );
    st.info.rest = { ...r.info, exact: !!st.v3 };
    for (const c of r.gone) c.rank = 1e3;
    return [...r.list, ...r.gone];
  },
  bind(b) {
    st.cb = b;
    st.csig = '';
  },
  host(sim, env) {
    if (!st.air || st.O.keepHost) return;
    const S = 24,
      G = sim.segs,
      C = st.C,
      own = (t) => (!st.side || st.side(t)) && (C.inSpan(t) || C.inSpan(t - 0.15) || C.inSpan(t - 0.3));
    let n = 0,
      m = 0;
    for (let o = 0; o < sim.n * S; o += S)
      if (G[o + 19] === 1 && own(G[o + 3])) {
        G[o + 18] = 1e3;
        n++;
      }
    for (const q of sim.dust || [])
      if (q.ev === 1 && own(q.t0)) {
        q.x = 0;
        m++;
      }
    st.info.rspeed = [n, m];
  },
};

function muteAir(api) {
  if (!st.air || st.O.keepHost || !api?.emits) return;
  const C = st.C;
  let hold = C.hold.slice();
  if (api.imp && api.tImp < 1e8) {
    const m = (api.fox?.beats || api.world?.motion?.beats || api.world?.fox?.beats)?.moments || {};
    const sh =
      (api.events?.shakes || []).find((w) => w[1] > w[0] && w[0] > api.tImp) ||
      (m.shakeStart > api.tImp ? [m.shakeStart, m.shakeStop ?? m.shakeEnd ?? m.shakeStart + 0.8] : null);
    hold = [Math.min(hold[0], api.tImp - 0.6), Math.max(hold[1], sh ? sh[1] + 0.3 : api.tImp + 2.5)];
  }
  const own = (t) =>
    !(t > hold[0] && t < hold[1]) &&
    (!st.side || st.side(t)) &&
    (C.inSpan(t) || C.inSpan(t - 0.2) || C.inSpan(t - 0.4));
  let n = 0,
    c = 0;
  for (const e of api.emits) {
    if (e.coat || !own(e[3])) continue;
    if (e.ownGen ? e.ownGen !== 'steps' : e[13] === 1 || e[13] === 2) continue;
    e[10] = 0;
    e[11] = 0;
    n++;
  }
  for (const q of api.clumps || [])
    if (q.t0 < 1e3 && !(q.vi >= 0) && own(q.t0) && !(q.child && q.t0 > hold[1] && q.t0 < hold[1] + 0.6)) {
      q.end = q.t0 - 0.01;
      q.tl = q.t0;
      c++;
    }
  st.info.snowair = [n, c];
}

function shadow() {
  const tr = LIST.find((e) => e.name === 'pwtrench'),
    wd = LIST.find((e) => e.name === 'pwwild');
  const quiet = (f) => {
    const l = console.log;
    console.log = () => {};
    try {
      return f();
    } finally {
      console.log = l;
    }
  };
  if (tr?.snow && !tr.__pwkick) {
    const f = tr.snow;
    tr.__pwkick = true;
    tr.snow = function (c, x) {
      const sim = globalThis.__pwsim;
      st.v3 = null;
      if (sim && st.on) {
        setup(sim);
        if (st.exact)
          try {
            globalThis.__pwsim = null;
            const v = quiet(() => f.call(this, c, x));
            st.v3 = v && v !== c ? v : null;
          } catch (e) {
            st.v3 = null;
          } finally {
            globalThis.__pwsim = sim;
          }
      }
      const r = f.call(this, c, x);
      if (sim && r && !r.pwsim && st.sim === sim) {
        st.info.notes.push('bake was not laid: v3 kept');
        st.air = st.rest = false;
        st.v3 = null;
      }
      return r;
    };
  }
  if (wd?.snow && !wd.__pwkick) {
    const f = wd.snow;
    wd.__pwkick = true;
    wd.snow = function (c, x) {
      if (st.v3)
        try {
          const sim = globalThis.__pwsim;
          globalThis.__pwsim = null;
          try {
            st.v3 = quiet(() => f.call(this, st.v3, x)) || st.v3;
          } finally {
            globalThis.__pwsim = sim;
          }
        } catch (e) {
          st.v3 = null;
        }
      return f.call(this, c, x);
    };
  }
}

function syncCrumbs() {
  const b = st.cb;
  if (!b) return;
  const P = st.api.params,
    on = st.live && num(P.k) > 0,
    a = num(P.crumbs),
    s = clamp(num(P.crumbSize), 0.3, 3),
    sig = [on, a, s].join();
  if (sig === st.csig) return;
  const first = st.csig === '';
  st.csig = sig;
  if (first && on && a === 1 && s === 1) return;
  let lo = 1e9,
    hi = -1;
  b.list.forEach((c, i) => {
    if (!c.solved && !c.gone) return;
    const o = (b.row0 + i * b.per) * 4;
    if (c.gone) c.rank = on ? 1e3 : c.rank0;
    else {
      const u = c.rank0 < 1 ? c.rank0 / 0.87 : c.rank0;
      c.rank = !on || a <= 0 ? 1e3 : u / a < 1 ? (u / a) * 0.87 : u / a;
      c.r = c.r0 * s;
    }
    b.data[o + 2] = c.r;
    b.data[o + 4] = c.rank;
    lo = Math.min(lo, i);
    hi = i;
  });
  if (hi >= 0)
    b.api.store(b.row0 + lo * b.per, b.data.subarray((b.row0 + lo * b.per) * 4, (b.row0 + (hi + 1) * b.per) * 4));
  if (st.touch) {
    const { bakeTouch, TOUCH0, sun } = st.touch;
    b.api.store(TOUCH0, bakeTouch(b.list, sun));
  }
}

export const ext = {
  name: 'pwkick',
  order: 46,
  knobs: { ...KNOBS },
  async early(ctx, api) {
    const o = ctx.options?.pwkick;
    Object.assign(st, {
      on: o !== false,
      O: o && typeof o === 'object' ? o : {},
      api,
      live: true,
      sim: null,
      air: false,
      rest: false,
      v3: null,
      cb: null,
      touch: null,
      side: null,
      info: { notes: ['no bake'] },
    });
    api.params.o = { ...LIVE };
    globalThis.__pwkick = null;
    if (!st.on) return;
    setup(globalThis.__pwsim);
    shadow();
    const F = (globalThis.__follow ||= {});
    if (!F.cap?.pwkick) {
      const cap = F.cap;
      F.cap = (a) => {
        const r = cap?.(a);
        try {
          muteAir(a);
        } catch (e) {
          console.warn('[pwkick] snowair', e?.stack || e);
        }
        return r;
      };
      Object.assign(F.cap, cap || {});
      F.cap.pwkick = 1;
    }
    try {
      const [T, S] = await Promise.all([import('../pwcrumb/touch.js'), import('../pwcrumb/shade.js')]);
      st.touch = { bakeTouch: T.bakeTouch, TOUCH0: S.TOUCH0, sun: [0.84, 0.1, -0.53] };
    } catch {}
  },
  snow(cache) {
    if (st.on && globalThis.__pwsim) setup(globalThis.__pwsim);
    return cache;
  },
  create(ctx) {
    if (st.touch && ctx.renderer?.sun?.dir) st.touch.sun = ctx.renderer.sun.dir;
    st.v3 = null;
    st.told = !st.sim;
    ctx.world.pwkick = { info: st.info };
    syncCrumbs();
  },
  update() {
    if (!st.told) {
      st.told = true;
      if (st.air && !st.info.air) st.info.notes.push('pwgroom did not take the grains');
      console.log('[pwkick]', JSON.stringify(st.info));
    }
    if (st.cb) syncCrumbs();
  },
  off(on) {
    st.live = !!on;
    syncCrumbs();
  },
};
