// spdraw: cheaper drawing of the foxes.

import { T } from './tap.js';
import { kernel, SK, armSkin } from './skin.js';
import { THIN, THIN_ONE } from './thin.js';
import { fur, holdHost, settleFur } from './fur.js';
import { W, assemble, startFur, linkFur, prepareThin, wire, loosen } from './wire.js';
import { optional } from './spkeep.js';

const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const S = { on: true, K: null, opt: {}, foxes: [], skins: [], info: { foxes: [] } };
S.k = () => (S.on && S.K ? cl(+S.K.k || 0, 0, 3) : 0);
S.thin = () => (S.on && S.K ? cl(+S.K.thin || 0, 0, 3) : 0);

const N = { skin: [0, 0], fur: [0, 0], thin: [0, 0] },
  faults = [];
const brief = (e) =>
  String(e?.message || e)
    .split('\n')[0]
    .slice(0, 120);
S.tell = (part, m, kind = 'why') => {
  m = brief(m);
  if (faults.some((f) => f.m === m)) return;
  faults.push({ part, m });
  if (part === 'thin' && !S.thin() && !N.thin[1]) {
    (S.info.idle ||= []).push(m);
    return;
  }
  S[kind] = S[kind] ? S[kind] + '; ' + m : m;
  (S.info.warn ||= []).push(m);
  console.warn('[spdraw] ' + m);
};
S.info.use = N;
const count = (part, ok) => {
  if (!S.ready) return;
  N[part][1]++;
  if (ok) N[part][0]++;
};
S.health = () => {
  const asked = (p) => p !== 'thin' || S.thin() > 0 || N.thin[1] > 0;
  const why = faults.filter((f) => asked(f.part)).map((f) => f.m),
    served = N.skin[0] + N.fur[0] + N.thin[0],
    total = N.skin[1] + N.fur[1] + N.thin[1];
  if (S.left) return { state: 'off', served: 0, total: 0, why: ['left out at load'] };
  if (!S.on || (!(S.k() > 0) && !S.thin())) return { state: 'off', served, total, why: [...why, 'switched off'] };
  for (const p in N)
    if (N[p][1] > 0 && N[p][0] < N[p][1] && !faults.some((f) => f.part === p))
      why.push(`${p} missed ${N[p][1] - N[p][0]} of ${N[p][1]}`);
  const skinUp =
    S.skins.some((s) => !s.X.plain && (s.X.K.st || kernel).flank && (s.X.K.st || kernel.seen)) ||
    (!S.skins.length && S.skinNone > 0);
  const furUp = S.foxes.some((F) => F.fur?.R.pipes && !F.fur.lost);
  const furWait = S.foxes.some((F) => F.fur && !F.fur.R.pipes && !F.fur.R.why);
  if (!S.ready) why.push('not set up');
  if (!why.length && S.ready && S.skins.length && !skinUp) why.push('skin kernel not ready');
  if (!why.length && furWait && total > 0) why.push('fur pipeline still compiling');
  const state =
    (!skinUp && !furUp && !(furWait && !total)) || (N.skin[1] + N.fur[1] > 0 && !(N.skin[0] + N.fur[0]))
      ? 'off'
      : why.length
        ? 'partial'
        : 'on';
  return { state, served, total, why };
};

globalThis.__spdraw = { S };
const wanted = (v) => v !== 0 && v !== false;

export const ext = {
  name: 'spdraw',
  order: 3000,
  knobs: { k: 1, thin: 0 },
  async early(ctx, api) {
    const o = ctx.options.spdraw;
    S.opt = o && typeof o === 'object' ? o : {};
    const D = { skin: 1, fur: 1 };
    for (const n in THIN) D['thin_' + n] = THIN[n];
    S.K = Object.assign(api.params, D);
    const cfg = globalThis.__spcfg?.spdraw;
    if (cfg && typeof cfg === 'object') S.opt = { ...cfg, ...S.opt };
    for (const n in S.opt) if (typeof S.opt[n] === 'number') S.K[n] = S.opt[n];
    if (o === false || o === 0) {
      globalThis.__spdraw = null;
      S.left = true;
      T.on = false;
      T.list.length = 0;
      T.tag.clear();
      return;
    }
    if (!T.under || !globalThis.GPURenderPassEncoder || !globalThis.GPUComputePassEncoder) {
      S.tell('fur', 'no device to watch');
      return;
    }
    W.keep = wanted(S.opt.thinBuild);
    try {
      await armSkin(S, ctx, optional);
    } catch (e) {
      S.tell('skin', 'skin left as it is: ' + brief(e));
    }
    try {
      const Tn = { ...(await import('../core.js')).exTune?.(), ...ctx.options.tune };
      const v = (n) => +(Tn['spdraw.' + n] ?? S.K[n]);
      S.furWanted = wanted(S.opt.furBuild);
      holdHost(ctx.renderer.device, S.furWanted && v('k') > 0 && v('fur') > 0 && wanted(S.opt.defer));
      W.S = S;
      W.r = ctx.renderer;
      W.ctx = ctx;
      if (S.furWanted)
        T.stripped = () =>
          queueMicrotask(() => {
            for (const fam of fur.all)
              if (!fam.R && !S.ready && Object.keys(fam.d).every((M) => [...T.strips.values()].some((q) => q.M === +M)))
                try {
                  startFur(fam);
                } catch (e) {
                  fur.why = brief(e);
                }
          });
    } catch (e) {
      console.warn('[spdraw] host fur pipelines not held: ' + e);
    }
  },
  async create(ctx) {
    ctx.world.spdraw = S;
    S.info.kernel = kernel;
    if (S.left) return null;
    try {
      const t0 = performance.now();
      S.foxes = assemble(S, ctx, count);
      if (S.furWanted)
        for (const fam of fur.all) {
          try {
            startFur(fam);
          } catch (e) {
            fur.why = brief(e);
          }
        }
      linkFur();
      for (const F of S.foxes) {
        const from = F.tab?.from || 'jobs';
        if (W.keep && !prepareThin(F))
          S.tell('thin', F.id + ': groom layout not recognised, density left alone', 'skip');
        S.info.foxes.push({ id: F.id, groom: from, ms: +(performance.now() - t0).toFixed(1) });
      }
      T.listen = false;
      T.grooms.length = 0;
      for (const c of T.list) if (c.mem && !S.foxes.some((F) => F.learn && F.heads === c)) c.mem = null;
      wire();
      loosen(![...fur.pipes.keys()].some((p) => !(p instanceof GPURenderPipeline)));
      const jobs = fur.all.map((f) => f.done).filter(Boolean);
      const told = () => {
        S.info.fur = { pipes: fur.n, ms: fur.ms, held: fur.kept };
        for (const f of fur.all) if (f.R?.why) S.tell('fur', 'fur coverage left as it is: ' + f.R.why);
        if (fur.why) S.tell('fur', 'fur coverage left as it is: ' + fur.why);
      };
      const w = settleFur(ctx.renderer.device, jobs);
      if (w) await w;
      if (w || fur.all.every((f) => !f.R || f.R.pipes)) told();
      else S.done = Promise.all(jobs).then(told, told);
      if (
        S.foxes.length === 1 &&
        S.opt.thin_from === undefined &&
        ctx.options.tune?.['spdraw.thin_from'] === undefined &&
        S.K.thin_from === THIN.from
      )
        S.K.thin_from = THIN_ONE;
      if (!S.foxes.length) S.tell('fur', 'fox renderer not hooked');
      else {
        if (S.furWanted && !fur.all.length) S.tell('fur', 'fur coverage left as it is: fur pipeline not seen');
        if (!SK.bodies.length && !faults.some((f) => f.part === 'skin')) {
          const o = ctx.options.skinLight;
          if (o === false || o === 0) S.skinNone = 1;
          else if (T.list.some((c) => c.L === 'skinList' || c.L === 'skinIdx') || kernel.seen)
            S.tell('skin', 'skin lighting not hooked');
          else {
            S.skinNone = 1;
            (S.info.skin ||= []).push({ note: 'the host lights no skin per vertex' });
          }
        }
      }
      if (S.skins.length) {
        if (!kernel.seen)
          S.tell(
            'skin',
            SK.odd ? 'skin left as it is: kernel bound not recognised' : 'skin kernel not seen, body left as it is',
          );
        else if (kernel.why) S.tell('skin', 'body: ' + kernel.why);
        for (const s of S.skins)
          if (!s.groups.size) {
            s.X.plain = true;
            S.tell('skin', 'skin left as it is: skin bindings not seen');
          }
      }
    } catch (e) {
      S.tell('fur', 'setup: ' + brief(e), 'failed');
    }
    S.ready = true;
    console.log('[spdraw] ' + JSON.stringify(S.info));
    return null;
  },
  update(f) {
    W.f = f;
    W.frame++;
  },
  off(v) {
    S.on = !!v;
  },
};
