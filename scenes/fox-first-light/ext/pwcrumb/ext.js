import { PW } from '../../modules/force/pw/contract.js';
import { createDraw, beforeOpaque } from './draw.js';
import { hideOnly } from './one.js';
import { isFastloadOn } from '../spboot/fastload-plan.js';
import { FIELD } from '../../modules/force/pw/field.js';
import { bakeTouch } from './touch.js';
import { place } from './place.js';
import { seat } from './seat.js';
import { readEnv } from './env.js';
import { buildMeshes, buildGrid, MESH_ROWS } from './mesh.js';
import { O, KEYS, R0, ROWS, STORE, MAXC, PER, MARK, GRID0, TOUCH0, touchField, wrapClods, hostClods } from './shade.js';
import { sharedLinks } from '../sharedsnow/links.js';

const st = { on: false, live: true, log: [], list: null, info: {} };
const num = (v, d) => (Number.isFinite(+v) && v !== undefined && v !== null ? +v : d);

function write(api) {
  const P = api.params,
    W = st.W,
    k = st.live && st.list ? Math.min(1, Math.max(0, num(P.k, 1))) : 0;
  st.k = k;
  api.data(0, [k, Math.max(0, num(P.amount, 1)), Math.max(0, num(P.size, 1)), 0]);
  api.data(7, [st.D ? 1 : 0, Math.max(0, num(P.grain, 1)), 0, 0]);
  const T = W?.tunables || {};
  const tr = T.pwtrench,
    tl = tr?.o || {},
    trOn = tr && W.pwtrench?.stats ? num(tr.k, 1) * num(tr.light, 1) : 0;
  const wd = T.pwwild,
    wb = wd?.b || {},
    wdOn = wd && W.pwwild?.look && num(wd.k, 1) > 0.5 ? 1 : 0;
  const hand = wdOn * Math.min(1, num(wb.trail, 0));
  const sh = num(tr?.shade, 1);
  const H1 = [num(wb.floor, 0.9), num(wb.blue, 0.6), num(wb.bounce, 0.3) * num(wd?.fill, 1), num(wb.glow, 1) * 0.3];
  const H2 = [num(wb.dim, 0.85), num(wb.form, 1.3) * 0.8, wdOn || 1, 0];
  const T1 = [
    1 - (1 - num(tl.floor, 0.9)) * sh,
    num(tl.blue, 0.8),
    num(tl.bounce, 0.3) / Math.max(0.25, sh),
    num(tl.glow, 0.25),
  ];
  const T2 = [num(tl.dim, 0.8), num(tl.form, 1.3), trOn || wdOn ? 1 : 0.8, 0];
  const mx = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  api.data(1, mx(T1, H1, hand));
  api.data(2, mx(T2, H2, hand));
  api.data(3, H1);
  api.data(4, H2);
  const Z = W?.pwwild?.zone;
  api.data(5, Z && wdOn ? [Z[0], Z[1], Z[2], 1] : [0, 0, 0.01, 0]);
  const so = T.pwsoft,
    sl = so?.o || {};
  api.data(6, [num(sl.gain, 1.1), num(sl.farGain, 0.88), num(sl.warm, 0.5), so ? Math.min(1, num(so.k, 1)) : 0]);
  const o = P.o || O;
  for (let i = 0; i < KEYS.length; i += 4)
    api.data(
      R0 + (i >> 2),
      [0, 1, 2, 3].map((j) => num(o[KEYS[i + j]], 0)),
    );
}

function thinHost(cache, keep) {
  const C = cache.clumps,
    n = cache.count || 0,
    S = 20;
  let all = 0,
    left = 0;
  if (!C || !n) return [0, 0];
  const out = C.slice(0, n * S);
  for (let i = 0; i < n; i++) {
    const o = i * S;
    if (!(out[o + 17] > 0) || out[o + 11] < 0.5 || out[o + 5] < 0.006 || (out[o + 10] * 7.31) % 1 > 0.9) continue;
    all++;
    if ((out[o + 10] * 13.37 + 0.31) % 1 < keep) {
      left++;
      out[o + 17] *= 0.8;
    } else out[o + 17] = 0;
  }
  cache.clumps = out;
  return [all, left];
}

function records(cache, list, ground) {
  const S = 20,
    out = new Float32Array(list.length * S);
  const slope = (x, z, t) => {
    const e = 0.018,
      a = (u, v) => cache.offset(x + u, z + v, t);
    return Math.hypot(a(e, 0) - a(-e, 0), a(0, e) - a(0, -e)) / (2 * e);
  };
  let sd = 3;
  while ((sd * 7.31) % 1 > 0.5) sd++;
  list.forEach((c, i) => {
    let x = c.x,
      z = c.z;
    for (let k = 1; k < 24 && slope(x, z, c.t + 0.5) > 1.0; k++) {
      const a = k * 2.4,
        d = 0.04 * k;
      x = c.x + Math.cos(a) * d;
      z = c.z + Math.sin(a) * d;
    }
    const y = ground(x, z) + cache.offset(x, z, c.t + 0.5);
    const hr = Math.min(0.012, Math.max(0.006, c.r * (st.opt.lod || 0.3)));
    out.set([c.t, c.t, x, y, z, hr, 0, 0, 0, 1, sd, 4, i, 0.5, x, y, z, 1, 1e4, MARK], i * S);
  });
  return out;
}

function borrow(r) {
  const dev = r?.device;
  if (!dev || typeof GPUDevice === 'undefined') return;
  const P = GPUDevice.prototype,
    key = P.__exMake ? '__exMake' : 'createShaderModule';
  let undo = [];
  const make = P[key],
    B = (st.B = { make: (d) => make.call(dev, d), surf: null, groups: [] });
  const take = (c, label) => {
    if (label === 'snowSurface' && !B.surf && c.includes('fn shade(')) B.surf = c;
  };
  const late = r.keyLate;
  if (late && r.keyHooks)
    r.keyLate = (c, label) => {
      const o = late(c, label);
      take(o, label);
      return o;
    };
  const wm = (P[key] = function (d) {
    if (B.on && d?.label === 'snowSurface') take(d.code, d.label);
    return make.call(this, d);
  });
  B.on = true;
  undo.push(() => {
    B.on = false;
    if (P[key] === wm) P[key] = make;
  });
  const own = Object.hasOwn(dev, 'createBindGroup'),
    mk = dev.createBindGroup;
  const wg = (dev.createBindGroup = function (d) {
    const g = mk.call(dev, d);
    if (B.on && !B.surf && d?.entries?.length >= 14 && d.entries[0]?.resource?.buffer)
      B.groups.push({ bg: g, layout: d.layout });
    return g;
  });
  undo.push(() => {
    if (dev.createBindGroup !== wg) return;
    if (own) dev.createBindGroup = mk;
    else delete dev.createBindGroup;
  });
  st.undo = () => {
    for (const f of undo.reverse()) f();
    undo = [];
  };
}

async function light(r) {
  const B = st.B;
  if (!B?.surf || !st.list?.length) {
    if (B) st.log.push('host missing');
    return null;
  }
  try {
    const g = B.groups[B.groups.length - 1];
    if (!g) {
      st.log.push('host bindings');
      return null;
    }
    const c = hostClods(B.surf, st.raw, st.log, true);
    if (!c) return null;
    const G = buildGrid();
    st.api.store(GRID0, G.data);
    st.D = await createDraw(r, B.make, c, g, st.list, G.info, {
      started: () => {
        st.going = true;
      },
      one: st.flOn ? st.opt.one : false,
      lend: st.opt.lend,
    });
    st.light = 'ground';
    st.D.ready.catch((e) => {
      const m = 'host ' + String(e?.message || e).slice(0, 500);
      st.log.push(m);
      console.warn('[pwcrumb] ' + m);
      st.D = null;
      st.light = 'own';
      if (st.W?.pwcrumb) st.W.pwcrumb.light = 'own';
      write(st.api);
    });
    return {
      name: 'pwcrumbSnow',
      order: 0.5,
      update(f) {
        if (!st.D) return;
        const P = st.api.params;
        st.D.update(
          f,
          st.W.snow?.tp && st.W.snow.tp[21] === 0 ? 0 : st.k,
          Math.max(0, num(P.amount, 1)),
          Math.max(0, num(P.size, 1)),
        );
      },
      encodePre(enc) {
        if (st.D?.cnt) beforeOpaque(enc, (e) => st.D.bake(e));
      },
      drawOpaque(p) {
        st.D?.draw(p);
      },
    };
  } catch (e) {
    st.log.push('host ' + String(e?.message || e).slice(0, 500));
    st.D = null;
    return null;
  }
}

export const ext = {
  name: 'pwcrumb',
  order: 80,
  knobs: { k: 1, amount: 1, size: 1, grain: 1 },
  data: ROWS,
  store: STORE,
  early(ctx, api) {
    const o = ctx.options?.pwcrumb;
    Object.assign(st, {
      on: o !== false,
      opt: o && typeof o === 'object' ? o : {},
      flOn: isFastloadOn(ctx),
      live: true,
      log: [],
      list: null,
      info: {},
      W: ctx.world,
      wrapped: false,
      r: ctx.renderer,
      api,
      raw: null,
      light: 'own',
      B: null,
      D: null,
      going: false,
      pre: null,
      undo: () => {},
    });
    api.params.o = { ...O, ...(st.opt.o || {}) };
    if (st.on && st.opt.touch !== false) FIELD.add(touchField());
    write(api);
  },
  snow(cache, ctx) {
    if (!st.on || !cache?.data || !cache.tileOff) return cache;
    try {
      const env = readEnv(ctx, cache, PW);
      const solved = sharedLinks.sharedSnowLay?.(cache, ctx);
      const KX = globalThis.__pwkick?.crumbs ? globalThis.__pwkick : null,
        rules = { max: MAXC, ...(st.opt.rules || {}) };
      const P = place((KX && KX.v3cache?.()) || cache, env, rules);
      let list = P.list.slice(0, MAXC);
      if (KX)
        try {
          list = KX.crumbs(P, cache, env, rules, ctx).slice(0, MAXC);
        } catch (err) {
          console.error('[pwkick] crumbs failed', err?.stack || err);
        }
      st.info = { ...env.info, ...P.stats };
      const M = buildMeshes(),
        D = new Float32Array((MESH_ROWS + list.length * PER) * 4);
      st.info.waited = seat(solved?.seat || solved || cache, list, D, MESH_ROWS, PER, 3);
      st.kx = KX;
      D.set(M.data);
      st.meshes = M.info;
      list.forEach((c, i) =>
        D.set(
          [c.x, c.z, c.r, c.t, c.rank, c.yaw, c.shape, c.tall, c.gx, c.gz, c.seed, c.soft || 0],
          (MESH_ROWS + i * PER) * 4,
        ),
      );
      st.data = D;
      st.list = list;
      st.shotEnd = env.shotEnd;
      st.sighted = env.sight.length > 0;
      if (!st.opt.keepOld) st.info.host = thinHost(cache, Math.max(0, num(st.opt.host, 0.5)));
      const nb = (cache.count || 0) * 20,
        add = records(solved || cache, list, env.ground),
        all = new Float32Array(nb + add.length);
      if (nb) all.set(cache.clumps.subarray(0, nb));
      all.set(add, nb);
      cache.clumps = all;
      cache.count = all.length / 20;
      console.log('[pwcrumb]', JSON.stringify(st.info));
      if (list.length && st.opt.borrow !== false) borrow(st.r);
    } catch (e) {
      console.error('[pwcrumb] ' + (e.stack || e));
      st.list = null;
      st.info.err = String(e);
    }
    return cache;
  },
  shader(code, label) {
    if (label !== 'clods' || !st.on) return code;
    st.raw = code;
    const c = wrapClods(code, st.log);
    st.wrapped = c !== code || code.includes('fn pcr_vert(');
    if (st.B?.surf && !st.pre) st.pre = light(st.r);
    if (st.flOn && st.wrapped && st.going && st.opt.spare !== true) {
      const h = hideOnly(code, MARK);
      if (h) return h;
    }
    return c;
  },
  async create(ctx, api) {
    st.W = ctx.world;
    st.undo();
    const clr = ctx.world.pwwild?.clear;
    if (st.data && typeof clr === 'function') {
      let n = 0;
      st.list.forEach((c, i) => {
        if (!st.sighted && c.t < st.shotEnd && clr(c.x, c.z)) {
          st.data[(MESH_ROWS + i * PER) * 4 + 4] = c.rank = 1e3;
          n++;
        }
      });
      st.info.cleared = n;
    }
    if (st.data && st.kx?.bind) st.kx.bind({ list: st.list, data: st.data, row0: MESH_ROWS, per: PER, api });
    if (st.data) {
      api.store(0, st.data);
      st.data = null;
      if (st.opt.touch !== false) api.store(TOUCH0, bakeTouch(st.list, ctx.renderer?.sun?.dir || [0.84, 0.1, -0.53]));
    }
    const mod = await (st.pre || light(ctx.renderer));
    st.pre = null;
    if (st.log.length) console.warn('[pwcrumb] missing', st.log.join(' | '));
    if (!st.wrapped && st.list && !st.D) console.warn('[pwcrumb] clod shader not wrapped');
    ctx.world.pwcrumb = {
      light: st.light,
      info: st.info,
      wrapped: st.wrapped,
      get one() {
        return st.D?.one || '';
      },
      missing: st.log,
      count: st.list?.length || 0,
    };
    write(api);
    return mod;
  },
  update(f, api) {
    write(api);
  },
  off(on, api) {
    st.live = on;
    write(api);
  },
};
