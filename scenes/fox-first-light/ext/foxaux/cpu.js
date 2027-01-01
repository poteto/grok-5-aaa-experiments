import { resolve, merge } from './params.js';
import { prepare, finish, plain, syncGroom } from './carry.js';
import { adopt, stale } from './rig-grow.js';
import { coverForms, addForms } from './rig-forms.js';
import * as form from './form.js';
import * as eyes from './eyes.js';
import * as ears from './ears.js';
import * as muzzle from './muzzle.js';
import { groomMod as groom, coatMod, furMod } from './furmods.js';
import * as pelt from './pelt.js';
import * as brush from './brush.js';
import * as shade from './shade.js';
import * as lod from './lod.js';
import * as rig from './rig.js';
import * as ship from './rig-ship.js';
import { keepCoat } from './rig-coat.js';
import { MORE } from './rig-more.js';
import * as quick from './rig-quick.js';
import * as side from './rig-side.js';
import { coatOf } from './furlib.js';
const MODS = [
  ['form', form],
  ['eyes', eyes],
  ['ears', ears],
  ['muzzle', muzzle],
  ['fur', furMod],
  ['groom', groom],
  ['pelt', coatMod(pelt)],
  ['brush', coatMod(brush)],
  ['rig', rig],
  ['shade', coatMod(shade)],
  ['lod', coatMod(lod)],
];
const RAW = { pelt, brush, shade, lod };

for (const [name, M] of MORE) {
  if (MODS.some(([n]) => n === name)) continue;
  RAW[name] = M;
  const at = MODS.findIndex(([n]) => n === (M.after || 'shade'));
  MODS.splice(at < 0 ? MODS.length - 1 : M.after ? at + 1 : at, 0, [name, M.always ? M : coatMod(M)]);
}
let KEEP = null;
const fail = (ctx, what, e) => {
  (ctx.fx.info.err ||= []).push(`${what}: ${e?.stack || e}`);
  console.error(`[foxaux] ${what}`, e?.stack || e);
};
const on = (ctx, name, M, k) => M[k] && !ctx.P[name]?.off;
const time = (ctx, name, k, t0) => {
  const ms = Math.round(performance.now() - t0);
  if (k === 'build') (ctx.fx.info.ms ||= {})[name] = ms;
  else if (ms > 5) (ctx.fx.info.ms ||= {})[name + '.' + k] = ms;
};
const run = (ctx, k, ...a) => {
  for (const [name, M] of MODS) {
    if (k === 'settle' && name === 'shade' && lod.early && !ctx.P.lod?.off) {
      const t0 = performance.now();
      try {
        lod.early(ctx);
      } catch (e) {
        fail(ctx, 'lod.early', e);
      }
      time(ctx, 'lod', 'early', t0);
    }
    if (!on(ctx, name, M, k)) continue;
    const t0 = performance.now();
    try {
      if (k === 'settle') quick.during(ctx, name, () => M[k](ctx, ...a));
      else M[k](ctx, ...a);
    } catch (e) {
      fail(ctx, `${name}.${k}`, e);
    }
    time(ctx, name, k, t0);
  }
};

function build(ctx) {
  let i = 0;
  const step = () => {
    while (i < MODS.length) {
      const [name, M] = MODS[i++];
      if (!on(ctx, name, M, 'build')) continue;
      const t0 = performance.now(),
        end = () => {
          try {
            adopt(ctx);
            stale(ctx);
            keepCoat(ctx);
          } catch (e) {
            fail(ctx, `${name}.adopt`, e);
          }
          time(ctx, name, 'build', t0);
        };
      let r;
      try {
        r = M.build(ctx);
      } catch (e) {
        fail(ctx, `${name}.build`, e);
      }
      if (r && typeof r.then === 'function')
        return r
          .then(null, (e) => fail(ctx, `${name}.build`, e))
          .then(() => {
            end();
            return step();
          });
      end();
    }
  };
  return step();
}
const gather = (k) => Object.assign({}, ...MODS.map(([, M]) => M[k] || {}));
const clean = (ctx) => {
  const gone = [];
  plain(ctx.fx, 'fx', gone);
  if (gone.length) ctx.fx.info.dropped = gone.slice(0, 8);
};
const has = (k) => MODS.some(([, M]) => M[k]);
function make(spec, opts, api) {
  KEEP = null;
  quick.drop();
  const P = resolve(opts?.foxaux || {});
  const t0 = performance.now();
  const ctx = prepare(spec, P, api);
  (ctx.fx.info.ms ||= {}).carry = Math.round(performance.now() - t0);
  if (coatOf(P) && !P.fur?.off)
    try {
      quick.arm(
        ctx,
        opts,
        MODS.filter(([name]) => !P[name]?.off).map(([name, M]) => [name, M, RAW[name] || M]),
        (c) => {
          ctx.synced = (ctx.synced || 0) + syncGroom(c);
        },
      );
    } catch (e) {
      fail(ctx, 'carry.quick', e);
    }
  const done = () => {
    const t1 = performance.now();
    try {
      finish(ctx, (c) => run(c, 'settle'));
    } catch (e) {
      fail(ctx, 'carry.finish', e);
    }
    ctx.fx.info.ms.finish = Math.round(performance.now() - t1);
    ctx.fx.info.variant = P.variant;
    ctx.fx.n0 = ctx.n0;
    ctx.fx.off = MODS.filter(([name]) => P[name]?.off).map(([name]) => name);
    clean(ctx);
    spec.fx = { ...spec.fx, foxaux: ctx.fx };
    side.cool();
    KEEP = ctx;
    globalThis.__foxc = ctx;
  };
  const r = build(ctx);
  return r ? r.then(done) : done();
}
export const cpu = {
  name: 'foxaux',
  order: 60,
  lookSet: { lkHead: 0, lkThroat: 0, ...gather('lookSet') },
  mount: MODS.reduce((a, [, M]) => merge(a, M.mount || {}), {}),
  body(src, api) {
    if (typeof WorkerGlobalScope === 'undefined' && !globalThis.__fxSide) return;
    try {
      const P = resolve(api?.opts?.foxaux || {});
      if (!coatOf(P) || P.fur?.off) return;
      if (!P.shade?.off) quick.prepare(P.rig);
      if (!P.lod?.off) lod.warm?.(P.lod || {});
    } catch {}
  },
  specimen(spec, opts, api) {
    const w = side.ready();
    if (w) return w.then(() => make(spec, opts, api));
    return make(spec, opts, api);
  },
  forms(F, spec) {
    if (!KEEP || !F) return;
    try {
      coverForms(KEEP, F);
    } catch (e) {
      fail(KEEP, 'carry.forms', e);
    }
    run(KEEP, 'forms', F);
    try {
      addForms(KEEP, F);
    } catch (e) {
      fail(KEEP, 'carry.shapes', e);
    }
  },
  pack(spec, o, look) {
    if (!KEEP) {
      quick.drop();
      return null;
    }
    try {
      return quick.pack(KEEP, spec, o, look);
    } catch (e) {
      fail(KEEP, 'carry.pack', e);
      return null;
    }
  },
  packed(Pk, spec) {
    if (!KEEP) return;
    if (lod.first && !KEEP.P.lod?.off) {
      const t0 = performance.now();
      try {
        lod.first(KEEP, Pk);
      } catch (e) {
        fail(KEEP, 'lod.order', e);
      }
      time(KEEP, 'lod', 'order', t0);
    }
    run(KEEP, 'packed', Pk);
  },
  late(Pk, spec) {
    if (!KEEP) return;
    const ctx = KEEP;
    KEEP = null;
    const wait = [];
    for (const [name, M] of MODS) {
      if (!on(ctx, name, M, 'late')) continue;
      const t0 = performance.now();
      try {
        const r = M.late(ctx, Pk);
        if (r && typeof r.then === 'function')
          wait.push(r.then(null, (e) => fail(ctx, `${name}.late`, e)).then(() => time(ctx, name, 'late', t0)));
      } catch (e) {
        fail(ctx, `${name}.late`, e);
      }
      time(ctx, name, 'late', t0);
    }
    if (wait.length) return Promise.all(wait).then(() => clean(ctx));
    clean(ctx);
  },
};
if (ship.SHIP && Object.keys(ship.SHIP).length) cpu.ship = ship.SHIP;
if (has('weights'))
  cpu.weights = (w, mats, t, I) => {
    const fx = I?.spec?.fx?.foxaux;
    if (!fx) return;
    for (const [name, M] of MODS) if (M.weights && !fx.off?.includes(name)) M.weights(w, mats, t, I);
  };
