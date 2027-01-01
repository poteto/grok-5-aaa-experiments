/*bk:*/ import * as __bk from '../../../core/eng/brisk-forest-kept.js';
/*kb*/ //
//
import { seamDist } from '../../../world/geo/forge-seam.js';
import { PLAN, frame } from '../../../world/geo/ascent.js';
import { ih, vn } from '../noise.js';
import { survey, place } from './place.js';
import { makeDraw, loadTex } from './draw.js';

let job = null;

export function shelfCover(ctx, P, ST, K, KINDS) {
  job = null;
  if (!ctx.terrain?.heightAt || ctx.baking || !ctx.columns || !((ctx.param?.('asc.cover', 1) ?? 1) > 0)) return;
  //
  const mesh = Promise.resolve(ctx.loadAsset('cover-ascent-mesh.bin', true)).then((mb) =>
    mb ? ctx.columns(mb) : null,
  );
  const tex = Promise.resolve(ctx.loadAsset('cover-ascent-tex.bin', true)).then((tb) => (tb ? loadTex(ctx, tb) : null));
  tex.catch(() => {});
  job = { ctx, mesh, tex };
}

//
export function shelfVerge(P, ST, K, KINDS) {
  if (!job) return;
  const { ctx, mesh, tex } = job;
  job = null;
  const D = P.data;
  let hid = 0;
  for (let i = 0; i < P.n; i++) {
    const o = i * ST,
      x = D[o],
      z = D[o + 2],
      w = -seamDist(x, z);
    if (w <= 0 || D[o + 3] <= 0) continue;
    if (ih(Math.floor(x * 7), Math.floor(z * 7), 3) * 2.5 > w + vn(x / 4, z / 4, 4) + 1.5) continue;
    const f = frame(x, z);
    if (f.s < PLAN.s0 - 40 || f.lat > 160) continue;
    D[o + 1] -= 2000;
    D[o + 3] = 0;
    D[o + 5] = 0;
    hid++;
  }
  const run = (async () => {
    const [mb, tb] = await Promise.all([mesh, tex]);
    if (!mb || !tb) return;
    const t0 = performance.now(),
      A = mb,
      /*bk:S%20%3D%20survey(ctx)%2C*/ S = null,
      /*kb*/ t2 = performance.now();
    const Q = /*bk:place(ctx%2C%20A%2C%20S)*/ __bk.call(
      'ascentcover',
      () => place(ctx, A, survey(ctx)),
      [ctx],
      null,
      () => [ctx.works?.ascent || 0, ctx.works?.track?.ballastHalf ?? 0, ctx.forest?.trees?.length || 0],
    ); /*kb*/
    const t4 = performance.now();
    if (!Q.tmpl.length) return;
    const R = await makeDraw(ctx, A, tb, Q.inst, Q.tmpl);
    ctx.ascentCover = {
      n: Q.tmpl.length,
      hid,
      count: Q.count,
      ms: { survey: (t2 - t0) | 0, place: (t4 - t2) | 0, draw: (performance.now() - t4) | 0 },
      R,
      S,
      Q,
      A,
    };
    console.log('ascent cover', JSON.stringify({ n: Q.tmpl.length, hid, ms: ctx.ascentCover.ms }));
  })();
  ctx.track(
    run.catch((e) => {
      console.error('ascent cover failed', e?.stack || e);
    }),
  );
}
