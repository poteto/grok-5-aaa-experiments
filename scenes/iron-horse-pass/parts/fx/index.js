//
import { fxSpec } from './spec.js';
import { makeNoise } from './noise.js';
import { makeGridRenderer, invert } from './grid.js';
import { makeWorld } from './world.js';
import { makeSteam } from './steam.js';
import { loadBursts } from './bursts.js';
import { makeDust } from './dust.js';
import { makeGrains, warmGrains } from './grains.js';
import { sub, cross, dot } from './util.js';
import { makeJetRenderer as makeOldJets } from './jets.js';
import { makeBreathRenderer as makeJetRenderer } from './billow-breath.js';

export default {
  name: 'fx',
  startEarly: 'engine', //
  physicsSpec(desc, ctx) {
    fxSpec(desc, ctx);
  },
  async init(ctx) {
    if (ctx.baking) return {};
    const prep = () => Promise.all([makeNoise(ctx), makeGridRenderer(ctx), loadBursts(ctx)]);
    //
    const jp = makeJetRenderer(ctx);
    jp.catch(() => {});
    let pre = null;
    if (ctx.afterPhysics) {
      pre = prep();
      pre.catch(() => {});
      if (ctx.ahead) warmGrains(ctx);
      await ctx.afterPhysics;
    }
    if (!ctx.physics?.core || !ctx.train) {
      pre?.then(
        ([n]) => n.destroy(),
        () => {},
      );
      return {};
    }
    const [noise, mk, lib] = await (pre || prep());
    const ref = ctx.quality === 'ref',
      k = ref ? 2 : 1;
    let R,
      G,
      steam,
      dust,
      sys = [];
    let J = null;
    const post = (e, tg) => {
      if (J?.active) J.draw(e, tg);
      R.draw(e, tg);
    };
    const postOver = (e, tg) => {
      R.draw(e, tg);
      J.draw(e, tg);
    };
    const info = {};
    const dm = (a, b, c) => [a, b, c].map((v) => Math.round((v * k) / 8) * 8);
    const inst = {
      async lateInit() {
        const mkJ = await jp;
        const t0 = performance.now(),
          W = makeWorld(ctx);
        R = mk(noise, lib?.view);
        const wind = [W.wind[0] * 0.45, 0, W.wind[2] * 0.45];
        steam = makeSteam(ctx, W);
        dust = makeDust(ctx, W, steam, lib);
        J = inst.jets = mkJ(W, steam, noise, R.share);
        G = makeGrains(ctx, W, steam, dust);
        const dd = dust.drift || [wind[0], wind[2]];
        const dOld = {
          dims: dm(128, 56, 64),
          shear: true,
          alb: [0.31, 0.287, 0.26],
          wind: [dd[0], -3.8, dd[1]],
          aniso: [1, 0.22, 1],
          freq: 1.0,
          step: 0.14,
          fine: 1,
          relief: 0,
          lsc: 2,
          lscale: 2,
          vel: [dd[0], -3.6, dd[1]],
        };
        //
        const dNew = {
          ...dOld,
          shear: false,
          puff: true,
          step: 0.1,
          alb: [0.36, 0.335, 0.305],
          wind: [dd[0] * 0.8, -0.5, dd[1] * 0.8],
          aniso: [1, 1, 1],
          freq: 0.3,
          fine: 0.6,
          lsc: 1.5,
          vel: [dd[0] * 0.8, -0.5, dd[1] * 0.8],
        };
        const DD = R.domain({ ...dOld });
        sys.push({
          s: {
            emit(t, out, fr) {
              DD.o = dust.fixed() ? dNew : dOld;
              dust.emit(t, out, fr);
            },
          },
          D: DD,
        });
        const sandSys = {
          emit(t, out, fr) {
            const c = ctx.train.pose(0, t);
            if (Math.hypot(...sub(fr.camPos, c.position)) > 14 || ctx.param('fx.sand', 1) <= 0) return;
            const all = [];
            G.dust(t, all);
            for (const P of all) if (dot(sub(fr.camPos, P.o), P.z) > 0) out.push(P);
            if (out.length) {
              const P = out[0];
              P.fr0 = { o: P.o, x: P.x, y: P.y, z: cross(P.x, P.y) };
            }
          },
        };
        sys.push({
          s: sandSys,
          D: R.domain({
            dims: dm(96, 16, 16),
            alb: [0.45, 0.4, 0.34],
            freq: 4,
            step: 0.03,
            fine: 0.3,
            relief: 0,
            lsc: 0.3,
            lscale: 2,
            min: [1, 0.5, 0.5],
          }),
        });
        hideDuplicates(ctx);
        info.loadMs = performance.now() - t0;
      },
      update(t, fr) {
        G.update(t, fr);
        J?.update(t, fr);
        //
        for (const { s, D } of sys) {
          D.list = [];
          s.emit(t, D.list, fr);
        }
        if (R.doms.some((D) => D.list.length)) {
          const F = { ...fr, inv: invert(fr.viewProj) };
          for (const D of R.doms) D.build(F, D.list[0]?.fr0);
        } else for (const D of R.doms) D.n = 0;
        //
        R.held = G.held;
        inst.post = G.held || J?.active || R.doms.some((D) => D.n) ? post : undefined;
        if (J?.active && J.over) inst.post = postOver;
        if (R.cold) {
          //
          const F = { ...fr, inv: invert(fr.viewProj) },
            idle = R.doms.filter((D) => !D.n),
            o = ctx.train.pose(0, t).position;
          const fr0 = { o: [o[0], o[1], o[2]], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
          for (const D of idle) {
            D.list = [
              {
                kind: 4,
                ...fr0,
                seed: 1,
                k: 0.01,
                lo: [-1, -0.5, -0.5],
                hi: [0.2, 0.5, 0.5],
                A: [1, 0.1, 0.3, 1],
                B: [t, 1, 0, 1],
              },
            ];
            D.build(F, fr0, true);
          }
          R.warmed = () => {
            for (const D of idle) {
              D.n = 0;
              D.list = [];
            }
          };
          G.warm(fr);
          inst.post = post;
        }
      },
      dispose() {
        J?.dispose();
        lib?.tex.destroy();
        R?.dispose();
        G?.dispose();
        noise.destroy();
      },
      debug: () => ({
        ...info,
        events: steam.events.length,
        dust: dust.src,
        nd: dust.events.length,
        sand: G.sanders[0],
      }),
      info: () => ({
        n: R.doms.map((D) => D.n),
        size: R.doms.map((D) => Array.from(D.U.slice(16, 19)).map((v) => +v.toFixed(1))),
        grains: G.count,
        maxHalf: +G.longest().toFixed(3),
      }),
      measure: (t, render, N) => measure(ctx, inst, t, render, N),
    };
    return inst;
  },
};

function hideDuplicates(ctx) {
  const ph = ctx.physics,
    core = ph.core,
    ranges = (core.meta?.steam?.jets || []).filter((j) => j.kind === 'cock' && j.end > j.first);
  if (ranges.length && core.meta.steam.capacity && ph.evaluate && !ph.fxFiltered) {
    const isOurs = (id) => ranges.some((r) => id >= r.first && id < r.end),
      ev = ph.evaluate.bind(ph);
    ph.evaluate = (t) => {
      const o = ev(t),
        s = o?.steam;
      if (s)
        for (let i = 0; i < core.count.steam; i++)
          if (isOurs(s[i * 12 + 11])) {
            s[i * 12 + 7] = 0;
            s[i * 12 + 3] = 0;
          }
      return o;
    };
    ph.fxFiltered = true;
  }
}
//
async function measure(ctx, inst, t, render, N) {
  const q = ctx.device.queue,
    E = ctx.engine,
    res = [];
  const run = async (on) => {
    if (on) E.skip.delete('fx');
    else E.skip.add('fx');
    render(t);
    render(t);
    await q.onSubmittedWorkDone();
    const a = performance.now();
    for (let i = 0; i < N; i++) render(t + i / 240);
    await q.onSubmittedWorkDone();
    return (performance.now() - a) / N;
  };
  await run(1);
  await run(0);
  let base = 0;
  for (let r = 0; r < 9; r++) {
    const a = await run(1),
      b = await run(0),
      c = await run(0),
      d = await run(1);
    res.push((a + d - b - c) / 2);
    base += (b + c) / 18;
  }
  render(t);
  res.sort((x, y) => x - y);
  return {
    ms: +res[4].toFixed(2),
    lo: +res[2].toFixed(2),
    hi: +res[6].toFixed(2),
    base: +base.toFixed(2),
    ...inst.info(),
  };
}
