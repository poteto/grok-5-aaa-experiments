import { LIST } from '../list.js';
import { PW } from '../../modules/force/pw/contract.js';
import * as LIFT from '../../modules/force/pw_trench/part.js';
import { buildTrench } from './build.js';
import { ROUTE, STEPS } from './steps.js';
import { readLegs, readSteps, unpackLegs, legSampler } from './legs.js';
import { SINK, swellFor, bedFor, planSink, sinkAt } from './sink.js';
import { shadeCode, filtCode } from './shade.js';

const st = { on: false, live: true, log: [] };

const FOOT = { sink: 0, lift: 0 };
export const LOOK = {
  fit: 1.0,
  lo: 0.9,
  edge: 1.5,
  hi: 0.8,
  broad: 0.5,
  slope: 0.8,
  light: 0.3,
  fill: 0.6,
  form: 0.6,
  spread: 1.0,
  swell: 1.0,
  lean: 0.5,
  bright: 1.2,
  sky: 0.4,
  halo: 0.3,
  wander: 2.5,
  rimL: 0.45,
  carry: 0.8,
  far: 1.2,
  farC: 1.6,
  farB: 1.0,
  farK: 1.0,
  farT: 0.035,
  farD: 0.5,
  farS: 0.25,
  ragW: 0.5,
  core: 0.065,
  wallL: 1.5,
  keepG: 0.6,
  keepT: 0.6,
  grit: 1.0,
  churn: 0.5,
  early: 0.65,
  rub: 1.2,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const ext = {
  name: 'pwtrench',
  order: 50,
  knobs: { k: 1, depth: 1, shade: 1, drag: 1, sink: 1 },
  data: 14,
  async early(ctx, api) {
    const o = ctx.options.pwtrench;
    Object.assign(st, {
      on: o !== false,
      o: o && typeof o === 'object' ? o : {},
      live: true,
      log: [],
      built: false,
      legs: null,
      beds: null,
      at: null,
      shown: 1,
      sig: '',
      base: null,
    });
    const stale = st.o.look?.knee !== undefined || (st.o.shape?.ramp !== undefined && st.o.shape.ramp < 1.5);
    st.L = api.params.o = { ...LOOK, ...((!stale && st.o.look) || {}) };
    st.shape = (!stale && st.o.shape) || {};
    api.data(0, [0, 0, 0.7, 1]);
    api.data(1, [0, 1, 1, 1]);
    api.data(2, [0, 0, 0, 1]);
    api.data(3, [1, 1, 1, 0]);
    api.data(4, [1, 0, 1, 1]);
    api.data(5, [1, 1, 0, 1]);
    api.data(6, [0.05, 1.35, 0, 1]);
    api.data(7, [0, 1, 1, 0]);
    api.data(8, [1, 0.04, 1, 0]);
    for (let i = 9; i < 14; i++) api.data(i, [0, 0, 0, 0]);
    if (!st.on) return;
    try {
      const r = await fetch(new URL('./legs.bin', import.meta.url));
      if (r.ok) st.legs = unpackLegs(new Int16Array(await r.arrayBuffer()));
    } catch (e) {
      st.legs = null;
    }
    const O = ctx.options;
    st.opts = O;
    st.world = ctx.world;
    const tr = LIST.find((e) => e.name === 'tracks'),
      ft = LIST.find((e) => e.name === 'footing');
    st.tr = tr;
    st.ft = ft;
    if (tr?.snow && !tr.__pwt) {
      const f = tr.snow;
      tr.__pwt = true;
      tr.snow = function (c, x) {
        const L = x.W?.terrain?.pwLift;
        return f.call(this, c, L ? { ...x, height: (a, b) => x.height(a, b) - L(a, b) } : x);
      };
    }
    if (ft?.early && O.footing !== false) {
      const own = O.footing && typeof O.footing === 'object' ? O.footing : {};
      O.footing = { ...own, ground: false, shade: { ...FOOT, ...(own.shade || {}) } };
      if ((ft.order || 0) < 50) await ft.early(ctx, ft._api || api);
    }
  },
  snow(cache, ctx) {
    if (!st.on || !cache?.data) return cache;
    const I = ctx.fox?.impact?.position || PW.land;
    const M = {
      push: PW.push,
      clear: PW.clear,
      leave: PW.leave,
      gather: PW.gather,
      t1: 19.6,
      coil: [PW.coil[0], PW.coil[2]],
      dir: Math.atan2(PW.leapDir[2], PW.leapDir[0]),
      impact: [I[0], I[2]],
    };
    const Z = cache.zone?.r > 0 ? cache.zone : { x: I[0], z: I[2], r: 0.7 };
    st.I = [Z.x, Z.z, Z.r];
    try {
      const top = ctx.W?.terrain?.height || ctx.height;
      let A = null;
      st.swells = [];
      if (st.tr) {
        const w = { world: {} };
        st.tr.create(w, { params: {}, data() {} });
        st.swells = (w.world.tracks?.cache?.swells || []).slice();
        A = w.world.tracks?.A;
      }
      let legs = null,
        table = STEPS,
        src = 'baked';
      if (st.o.live !== false)
        try {
          const fox = ctx.W?.fox || ctx.fox;
          legs = readLegs(fox, top, 19.5, A?.at && A.duration >= 19.5 ? A.at : null);
          if (legs) {
            table = readSteps({ contactEvents: fox.contactEvents || ctx.fox?.contactEvents }, STEPS);
            src = 'live';
          }
        } catch (e) {
          console.warn('pwtrench: live legs skipped', e?.message || e);
          legs = null;
        }
      const lift = ctx.W?.terrain?.pwLift || (() => 0);
      st.lift = ctx.W?.terrain?.pwLift ? lift(PW.coil[0], PW.coil[2]) : 0;
      st.liftAt = lift;
      st.M = M;
      st.table = table;
      if (!legs && st.legs) {
        legs = st.legs.slice();
        for (let i = 4; i < legs.length; i += 5) legs[i] += lift(legs[i - 2], legs[i - 1]) - 0.07;
      }
      const shared = LIST.some((e) => e.name === 'pwcrumb') && (st.opts?.pwcrumb ?? ctx.options?.pwcrumb) !== false;
      const c = buildTrench(cache, {
        makeCache: ctx.makeCache,
        route: ROUTE,
        M,
        over: { sole0: 0.07 + st.lift, ...st.shape },
        legs,
        table,
        shared,
      });
      st.at = legs ? legSampler(legs) : null;
      st.cache = c;
      if (c.count > 0 && c.clumps) {
        const S = 20,
          C0 = c.clumps.slice(0, c.count * S);
        for (let o = 0; o < c.count * S; o += S) {
          if (C0[o + 17] <= 0) continue;
          const x = C0[o + 14],
            z = C0[o + 16],
            t = C0[o + 1] + 0.5;
          if (
            Math.hypot(x - st.I[0], z - st.I[1]) > st.I[2] &&
            Math.abs(c.offset(x, z, t) - cache.offset(x, z, t)) > 0.004
          )
            C0[o + 17] = 0;
        }
        c.clumps = C0;
      }
      c.swells = st.swells;
      if (globalThis.__pwsim?.bake) c.pwsim = globalThis.__pwsim;
      st.built = true;
      st.stats = { ...c.stats.pwtrench, legs: src, shared, lift: +st.lift.toFixed(3) };
      console.log('pwtrench', JSON.stringify(st.stats));
      return c;
    } catch (e) {
      console.error('pwtrench failed', e?.stack || e);
      return cache;
    }
  },
  shader(code, label) {
    if (!st.on) return code;
    if (label === 'groundLight') {
      const T = st.world?.terrain,
        lift = T?.pwLift || LIFT.liftAt;
      let up = lift ? 0 : PW.lift;
      if (lift) for (let i = 0; i < STEPS.length; i += 4) up = Math.max(up, lift(STEPS[i][3], STEPS[i][4]));
      st.probe = [up, !!lift];
      return up > 0 ? code.replace('l.a.x + 0.08', `l.a.x + ${(0.08 + up).toFixed(3)}`) : code;
    }
    if (label === 'snowSurface' && st.built) return shadeCode(code, st.log);
    if (label === 'field_filt' && st.built && !st.tr && !LIST.some((e) => e.name === 'pwwild'))
      return filtCode(code, st.I);
    return code;
  },
  create(ctx, api) {
    const W = ctx.world;
    st.W = W;
    st.dev = ctx.renderer.device;
    st.K = { ...SINK, ...(st.o?.sink || {}) };
    if (st.built && st.at)
      try {
        const C = W.snow?.cache || st.cache;
        const top = Math.max(0, ...st.swells.map((s) => s[3]));
        st.swK = top > 0.001 ? clamp(swellFor(st.lift, st.K) / top, 0, 4) : 0;
        const rise = (x, z) => {
          let h = 0;
          for (const s of st.swells.slice(0, 9)) {
            const r = clamp(Math.hypot(x - s[0], z - s[1]) / s[2], 0, 1),
              q = 1 - r * r;
            h = Math.max(h, s[3] * q * q);
          }
          return h * st.swK;
        };
        st.beds = planSink(
          st.table,
          st.at,
          (x, z, t) => C.offset(x, z, t) || 0,
          st.M,
          st.I,
          st.K,
          rise,
          (x, z) => bedFor(st.liftAt(x, z), st.K),
        );
        const atHole = (b) => b.inHole || (b.on > st.M.push + 0.3 && b.on < st.M.leave);
        if (globalThis.__pwsim?.bake)
          st.beds = st.beds.map((L) => L.filter((b) => atHole(b) || !globalThis.__pwsim.inSpan(b.on)));
        const all = st.beds.flat(),
          avg = (f) => (all.length ? +(all.reduce((a, s) => a + f(s), 0) / all.length).toFixed(3) : 0);
        Object.assign(st.stats, {
          beds: all.length,
          sunk: avg((s) => s.sunk),
          bed: avg((s) => s.h),
          swell: +(top * st.swK).toFixed(3),
        });
      } catch (e) {
        console.warn('pwtrench: sink skipped', e?.message || e);
        st.beds = null;
      }
    W.pwtrench = {
      stats: st.stats,
      missing: st.log,
      get probe() {
        return st.probe;
      },
      get beds() {
        return st.now;
      },
      plan: st.beds,
    };
    if (st.log.length) console.warn('pwtrench splices missing', st.log.join(' | '));
  },
  off(on, api) {
    st.live = on;
  },
  update(f, api) {
    if (!st.on || !st.built || !st.W) return;
    const P = api.params,
      W = st.W,
      L = st.L,
      k = st.live ? clamp(+P.k || 0, 0, 1) : 0;
    const dep = Math.max(0, +P.depth || 0) * k,
      sh = clamp(+P.shade || 0, 0, 2),
      dr = clamp(+P.drag || 0, 0, 3),
      li = clamp(+L.light || 0, 0, 1),
      sk = clamp(+P.sink || 0, 0, 3) * k;
    if (st.beds && f) {
      const B = (st.now = sinkAt(st.beds, st.at, f.time, sk, st.K));
      let cx = 0,
        cz = 0,
        n = 0,
        R = 0;
      B.forEach((b, i) => {
        api.data(10 + i, b);
        if (b[2] > 0) {
          cx += b[0];
          cz += b[1];
          n++;
        }
      });
      if (n) {
        cx /= n;
        cz /= n;
        for (const b of B) if (b[2] > 0) R = Math.max(R, Math.hypot(b[0] - cx, b[1] - cz));
      }
      const sp = clamp(+L.spread || 1, 0.3, 2);
      R += 0.1 + 0.26 * sp;
      api.data(9, [cx, cz, n ? R * R : 0, sp]);
    }
    const sig = [k, dep, sh, dr, li, sk, ...Object.values(L)].join();
    if (sig === st.sig) return;
    st.sig = sig;
    const on = st.o.shade === false ? 0 : 1;
    api.data(0, [st.I[0], st.I[1], st.I[2], dep]);
    api.data(1, [
      clamp(+L.fit || 0, 0, 1) * on,
      clamp(L.lo * dr, 0, 2),
      Math.max(0, +L.edge || 0),
      Math.max(0, +L.hi || 0),
    ]);
    api.data(2, [li * on, +L.fill || 0, +L.form || 0, clamp(+L.lean || 0, 0, 1)]);
    api.data(3, [+L.broad || 0, +L.slope || 0, clamp((+L.bright || 1) / Math.max(0.4, sh), 0.5, 2.5), +L.sky || 0]);
    api.data(4, [+L.halo || 0, +L.wander || 0, +L.rimL || 0, +L.carry || 0]);
    api.data(5, [+L.far || 1, +L.farC || 1, +L.farB || 0, clamp(+L.ragW || 0, 0, 2)]);
    api.data(6, [
      Math.max(0.03, +L.core || 0.05),
      +L.wallL || 1.35,
      clamp(+L.keepG || 0, 0, 1),
      clamp(+L.keepT || 0, 0, 1),
    ]);
    api.data(7, [
      clamp(+L.grit || 0, 0, 3),
      clamp(+L.churn || 0, 0, 2),
      clamp(+L.early || 1, 0.3, 2),
      clamp(+L.farK || 0, 0, 2),
    ]);
    api.data(8, [
      clamp(+L.farD || 0, 0, 2),
      clamp(+L.farT || 0.04, 0, 0.2),
      clamp(+L.rub || 0, 0, 3),
      clamp(+L.farS || 0, 0, 0.6),
    ]);
    const T = W.terrain,
      up = k > 0 ? 1 : 0;
    if (up !== st.shown && T.pwBase && T.heightTex) {
      st.shown = up;
      const n = T.heightTex.nearInfo.n;
      st.dev.queue.writeTexture({ texture: T.heightTex.near }, up ? T.hf.near : T.pwBase, { bytesPerRow: n * 4 }, [
        n,
        n,
      ]);
      if (W.snow?.tp) W.snow.tp[21] = up;
      W.features?.snowClods?.(!!up);
    }
    const tr = W.tunables?.tracks,
      ft = W.tunables?.footing;
    if (tr && st.tr)
      Object.assign(tr, { swell: (st.swK || 0) * clamp(+L.swell || 0, 0, 3) * Math.min(sk, 1.5) }, st.o.track || {});
    if (!on) return;
    if (ft && 'cavity' in ft) {
      const B = (st.base ||= { sun: +ft.sun });
      Object.assign(
        ft,
        FOOT,
        { sun: clamp((B.sun * (+L.bright || 1)) / Math.max(0.4, sh), 0.03, 0.6) },
        st.o.foot || {},
      );
    }
  },
};
