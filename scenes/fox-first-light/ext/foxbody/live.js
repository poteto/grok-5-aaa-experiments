import { FX, fxGen, fxWeights, fxExtra, OWN, fxMerge, SHIP } from './fx.js';
import { EXTRA, extraBytes, extraCode } from './slots.js';
import { boot } from './boot.js';

const hooks = () => {
  const H = globalThis.__foxHooks || [];
  if (H.length !== sorted) {
    sorted = H.length;
    H.sort((a, b) => (a.order || 0) - (b.order || 0));
  }
  return H;
};
let sorted = -1;
const S = { on: true, err: [], I: null, live: { k: 1 } };
export const state = S;
const warn = (m, e) => {
  const s = `[foxbody] ${m}: ${e?.stack || e}`;
  S.err.push(s);
  console.warn(s);
};
const each = (k, f) => {
  for (const h of hooks())
    if (h[k]) {
      try {
        f(h[k], h);
      } catch (e) {
        if (!h.__w) {
          h.__w = 1;
          warn(`${h.name || ''}.${k}`, e);
        }
      }
    }
};

function hook(obj, name, make) {
  const own = Object.getOwnPropertyDescriptor(obj, name),
    prev = obj[name];
  const inner = prev.bind(obj),
    g = make(inner);
  let on = true;
  const f = function (...a) {
    return on ? g(...a) : inner(...a);
  };
  obj[name] = f;
  return () => {
    on = false;
    if (obj[name] !== f) return;
    if (own) Object.defineProperty(obj, name, own);
    else delete obj[name];
  };
}
const view = (d, a, n) =>
  d instanceof ArrayBuffer
    ? new Float32Array(d, a || 0, (n ?? d.byteLength - (a || 0)) >> 2)
    : new Float32Array(
        d.buffer,
        d.byteOffset + (a || 0) * d.BYTES_PER_ELEMENT,
        ((n ?? d.length - (a || 0)) * d.BYTES_PER_ELEMENT) >> 2,
      );

export async function early(ctx, api) {
  const o = ctx.options;
  if (['legacy', 'proxy'].includes(o.body)) {
    boot(o);
    return;
  }
  const off = o.foxParts === false ? ['*', ...OWN] : OWN.filter((n) => o[n] === false);
  if (Object.keys(SHIP.gen).length) o.gen = fxMerge(SHIP.gen, o.gen || {});
  if (off.length) {
    o.gen = { ...(o.gen || {}), fxOff: off };
    const H = hooks();
    for (let i = H.length - 1; i >= 0; i--) if (off.includes(H[i].name)) H.splice(i, 1);
  }
  fxGen({ ...(o.gen || {}) });
  const mt = {};
  for (const c of FX) for (const k in c.mount || {}) mt[k] = fxMerge(mt[k] || {}, c.mount[k]);
  for (const k in mt) {
    if (o[k] === false) continue;
    o[k] = fxMerge(mt[k], o[k] && typeof o[k] === 'object' ? o[k] : {});
  }
  try {
    boot(o);
  } catch (e) {
    warn('load', e);
  }
  if (o.foxParts === false) return;
  Object.assign(api.params, S.live);
  S.live = api.params;
  const R = await import('../../modules/registry.js');
  const i = R.MODULES.findIndex((m) => m[0] === 'fox');
  if (i < 0) return;
  const load = R.MODULES[i][1];
  R.MODULES[i] = [
    'fox',
    async () => {
      const m = await load();
      return { ...m, create: async (c) => build(c, m.create) };
    },
  ];
}

async function build(ctx, create) {
  const r = ctx.renderer,
    dev = r.device,
    W = ctx.world;
  const I = (S.I = { id: 'hero', index: 0, world: W, host: W, take: null, bufs: {}, user: new Float32Array(32), ctx });
  const X = (globalThis.__foxInst = { current: I, instances: { hero: I } });
  const undo = [];
  const user = (i) => `ex_foxbody_data(${i})`;
  let more = null;
  const drop = (why) => {
    warn('slots', why + '; extra shapes off');
    more = null;
    if (I.form) I.form.extra = null;
  };
  const edit = (c, l) => {
    if (typeof c !== 'string' || !/^hero(Skin|Body|Strand|Fur|Shadow|Cast)$/.test(l || '')) return c;
    if (more && l === 'heroSkin') {
      const e = extraCode(c, I.spec.bones.length);
      if (e) c = e;
      else drop('skin shader changed');
    }
    each('code', (f) => {
      c = f(c, l, user) || c;
    });
    return c;
  };
  X.keep = (g) => {
    I.spec = g.spec;
    I.packed = g.packed;
    I.form = g.packed.form;
    each('prepare', (f) => f(g.packed, g.spec, I));
    more = g.packed.form?.extra ? new Float32Array(2 * EXTRA) : null;
    undo.push(
      hook(dev, 'createBuffer', (mk) => (d) => {
        const l = d?.label || '';
        let q = S.grow?.[l] ? S.grow[l](d) : d;
        if (more && l === 'heroBones') {
          if (q.size === 128 * I.spec.bones.length && !q.mappedAtCreation) q = { ...q, size: q.size + extraBytes };
          else drop('bone buffer changed');
        }
        const b = mk(q);
        if (l) I.bufs[l] = b;
        return b;
      }),
    );
    if (r.keyHooks && GPUDevice.prototype.__exMake) {
      const prev = r.keyLate;
      r.keyLate = (c, l) => edit(prev ? prev(c, l) : c, l);
      undo.push(() => {
        r.keyLate = prev;
      });
    } else {
      const P = GPUDevice.prototype,
        k = P.__exMake ? '__exMake' : 'createShaderModule',
        mk = P[k];
      P[k] = function (d) {
        const c = edit(d.code, d.label);
        return mk.call(this, c === d.code ? d : { ...d, code: c });
      };
      undo.push(() => {
        P[k] = mk;
      });
    }
    return g;
  };
  X.retarget = async (spec, src, stock) => {
    const perf = await stock(spec, src);
    const T = (I.take = globalThis.__keyedTake || null);
    if (T?.ch) {
      const ix = Object.fromEntries(T.ch.map((k, i) => [k, i])),
        C = T.ch.length;
      I.chan = (t, k) => {
        const j = ix[k];
        if (j === undefined) return 0;
        const i = Math.min(T.n - 1, Math.max(0, Math.round((t - T.t0) * T.hz)));
        return T.cv[i * C + j];
      };
    }
    I.perf = perf;
    I.raw = (t) => perf.matrices(t);
    if (!FH.PARTS.some((p) => p.name === 'foxbody'))
      FH.PARTS.push({ name: 'foxbody', inertia: (t, a, api) => each('inertia', (f) => f(t, a, api, I)) });
    each('rig', (f) => f(I));
    return perf;
  };
  let calls = 0,
    inside = false;
  X.weights = (driver, bones, mats, t, stock) => {
    const w = stock(driver, bones, mats, t),
      on = S.live.k > 0,
      r = on || more ? fxWeights(w, I.form, mats, t, I) : w;
    if (more && inside) {
      const g = on ? (I.hero?.params?.poseform ?? 1) : 0,
        e = fxExtra(),
        o = calls++ ? EXTRA : 0;
      for (let i = 0; i < EXTRA; i++) more[o + i] = e[i] * g;
      if (!o) more.copyWithin(EXTRA, 0, EXTRA);
    }
    return on ? r : w;
  };
  const FH = await import('../../modules/force/hooks.js');
  let mod;
  try {
    mod = await create(ctx);
  } finally {
    undo.reverse().forEach((u) => u());
    X.keep = X.retarget = null;
  }
  const H = W.fox?.hero;
  if (!mod || !H || !I.bufs.heroU || !I.bufs.heroBones) {
    warn('attach', 'fox renderer not found');
    return mod;
  }
  I.hero = H;
  I.mod = mod;
  const n = 16 * I.spec.bones.length,
    tmp = [new Float32Array(n), new Float32Array(n)];
  I.M = tmp[0];
  I.Mp = tmp[1];
  let U = null,
    TV = null;
  const hasT = hooks().some((h) => h.tufts);
  const up = mod.update,
    Q = dev.queue;
  mod.update = function (f) {
    const dt = f.historyValid ? (f.dt ?? 1 / 60) : 0;
    I.f = f;
    I.dt = dt;
    calls = 0;
    inside = true;
    const stop = hook(Q, 'writeBuffer', (w) => (b, off, d, a, cnt) => {
      if (b === I.bufs.heroBones) {
        const v = view(d, a, cnt);
        if ((off && off !== 4 * n) || v.length !== n) return w(b, off, d, a, cnt);
        const s = off ? 1 : 0;
        let m = tmp[s];
        m.set(v);
        const t = s ? f.time - dt : f.time;
        if (S.live.k > 0) {
          each('pose', (h) => {
            m = h(m, t, s, I) || m;
          });
          each('after', (h) => {
            m = h(m, t, s, I) || m;
          });
        }
        return w(b, off, m);
      }
      if (hasT && b === I.bufs.heroInert && off === 3 * n && S.live.k > 0) {
        const v = view(d, a, cnt);
        if (!TV || TV.length !== v.length) TV = new Float32Array(v.length);
        TV.set(v);
        let any = false;
        each('tufts', (h) => {
          if (h(TV, f.time, I)) any = true;
        });
        if (any) return w(b, off, TV);
      }
      if (more && b === I.bufs.heroU && !off) {
        if (!calls) more.fill(0);
        w(I.bufs.heroBones, 8 * n, more);
      }
      if (b === I.bufs.heroU && !off && hooks().some((h) => h.uniforms)) {
        const v = view(d, a, cnt);
        if (!U || U.length !== v.length) U = new Float32Array(v.length);
        U.set(v);
        each('uniforms', (h) => h(U, f.time, I));
        return w(b, 0, U);
      }
      return w(b, off, d, a, cnt);
    });
    try {
      up.call(mod, f);
    } finally {
      inside = false;
      stop();
    }
    each('frame', (h) => h(f.time, I.user, I));
  };
  each('attach', (f) => f(I));
  W.foxbody = { I, S, fx: I.spec.fx };
  const info = {};
  for (const k in I.spec.fx || {}) info[k] = I.spec.fx[k]?.info || (k === 'ms' || k === 'err' ? I.spec.fx[k] : 1);
  console.log('[foxbody]', JSON.stringify(info));
  return mod;
}
