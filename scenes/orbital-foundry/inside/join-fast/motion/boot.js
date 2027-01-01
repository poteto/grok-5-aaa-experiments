// Entry of the stored-motion helper. Imported first by scene.js so decoding starts with the load.
import { CFG } from './cfg.js';
import { fetchPack, pack } from './codec.js';
import * as Mo from './motion.js';
import * as Su from './setup.js';

const G = globalThis,
  opt = G.__jfOpt || {};
const J = (G.__fastMotion = { stats: {}, motion: null });
(G.__fast ||= {}).motion = Object.assign(J.stats, G.__fast.motion || {});
let motionP = null,
  used = false;
const t0 = performance.now();

if (G.__fmRec) {
  const R = G.__fmRec;
  R.raw = [];
  Mo.M.rec = { defs: [], keep: (e, out) => R.raw.push(out) };
  J.motion = Mo;
  R.dump = () => pack({ defs: Mo.M.rec.defs, crews: Mo.M.crews, emit: Mo.M.rec.emit || null, setup: R.setup || {} });
} else if (CFG.key && !opt.off && !opt.nomotion && !(G.__cfg && Object.keys(G.__cfg).length) && !G.__lightBake) {
  J.motion = Mo;
  motionP = fetchPack(new URL('motion.bin', import.meta.url).href)
    .then((m) => {
      J.stats.fetchMs = Math.round(performance.now() - t0);
      Mo.start(m, J.stats, opt);
    })
    .catch((e) => {
      J.stats.error = String(e.message);
      console.warn('join-fast: ' + e.message);
    });
}

/** Awaited before deformers are gathered. */
export const ready = (device) => {
  if (device && motionP) motionP.then(() => Mo.early(device));
  return motionP || Promise.resolve();
};
J.ready = ready;

export async function mount(inner, args) {
  const o = args[1] || {};
  if (used || (o.seed !== undefined && o.seed !== 1) || (o.use && Object.keys(o.use).length)) {
    if (!used) {
      used = true;
      await motionP;
      Mo.stop();
      Mo.M.data = null;
      J.motion = null;
      Su.drop();
    }
    return inner(...args);
  }
  used = true;
  let ctl;
  try {
    ctl = await inner(...args);
  } catch (e) {
    Mo.stop();
    throw e;
  }
  if (motionP) {
    await motionP;
    await Mo.finish();
  }
  Su.drop();
  const dp = ctl?.dispose;
  if (dp)
    ctl.dispose = function () {
      Mo.stop();
      return dp.apply(this, arguments);
    };
  return ctl;
}
