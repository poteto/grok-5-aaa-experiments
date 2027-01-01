/*bk:*/ import * as __br from '../../../core/eng/brisk-forest-remnant.js';
/*kb*/ //
import { initTrees as initOrig } from './shipped.js';
import { initTrees as initSecond, takes, prebuild } from './second.js';
import { openPool } from './par.js';
import { routeClose } from '../fir/close/host.js';
import { GV, GLAYERS } from './grain.js';
import { initGrove, chooser, prebuild as preGrove, dropAhead } from './grove/index.js';

export async function initTrees(ctx, trees) {
  const A = [],
    B = [];
  const on = (ctx.param?.('fsecond', 1) ?? 1) && trees.length > 1;
  //
  //
  const G = [],
    grove = (ctx.param?.('trees', 1) ?? 1) && trees.length > 1 && ctx.quality !== 'ref' ? await chooser(ctx) : null;
  trees.forEach((t, i) => {
    if (t.skip) return;
    (grove && grove(t, i) ? G : on && takes(t, ctx) ? A : B).push(t);
  });
  if (on) routeClose(ctx, A, B);
  //
  const pool = trees.length > 1 ? openPool(ctx) : null;
  let o1, both;
  try {
    const gpre = G.length && !ctx.baking && ctx.device ? preGrove(ctx, pool, G) : null;
    const pre = pool && A.length ? prebuild(ctx, A, pool) : null;
    /*bk:const%20grain%20%3D%20pool%20%26%26%20B.length%20%26%26%20ctx.quality%20!%3D%3D%20'ref'%20%26%26%20%2B(ctx.param%3F.('treeCard'%2C%201)%20%3F%3F%201)%20%3E%200%20%3F%20pool.start(Array.from(%7B%20length%3A%20GLAYERS%20%2F%20GV%20%7D%2C%20(_%2C%20i)%20%3D%3E%20(%7B%20k%3A%20'grain'%2C%20from%3A%20i%20%2A%20GV%2C%20to%3A%20(i%20%2B%201)%20%2A%20GV%20%7D)))%20%3A%20null%3B*/ let grain =
      pool && B.length && ctx.quality !== 'ref' && +(ctx.param?.('treeCard', 1) ?? 1) > 0
        ? __br.grain(ctx, B, () =>
            pool.start(
              Array.from({ length: GLAYERS / GV }, (_, i) => ({ k: 'grain', from: i * GV, to: (i + 1) * GV })),
            ),
          )
        : null; /*kb*/
    /*bk:o1%20%3D%20(B.length%20%3F%20await%20initOrig(ctx%2C%20B%2C%20pool)%20%3A%20%7B%7D)%20%7C%7C%20%7B%7D%3B*/ o1 =
      (B.length ? await initOrig(ctx, B, pool) : {}) || {};
    grain ||= __br.after(o1);
    /*kb*/ ctx.treeStats ||= {};
    both = [
      (G.length ? await initGrove(ctx, G, gpre) : {}) || {},
      (A.length ? await initSecond(ctx, A, pre) : {}) || {},
      o1,
    ];
    if (grain) {
      const parts = await grain();
      pool.grain = parts[0].map((p0, m) => {
        const o = new Uint8Array(p0.length * parts.length);
        parts.forEach((p, i) => o.set(p[m], i * p0.length));
        return o;
      });
    }
  } finally {
    pool?.close();
    if (trees.length > 1) dropAhead();
  }
  const h = {};
  //
  h.lateInit = async (c) => {
    const list = ctx.engine?.drawables,
      t0 = performance.now();
    await Promise.all(
      both
        .map((o, i) => i)
        .reverse()
        .map(async (i) => {
          const t = performance.now();
          await both[i]?.lateInit?.(c);
          (ctx.treeStats.late ||= [])[i] = Math.round(performance.now() - t);
        }),
    );
    ctx.treeStats.lateMs = Math.round(performance.now() - t0);
    if (list) {
      const rank = (d) =>
        /^trees-grove/.test(d.label)
          ? 0
          : /^(trees-s2|close-)/.test(d.label)
            ? 1
            : /^(trees|trunks)\d$/.test(d.label)
              ? 2
              : -1;
      const mine = list.filter((d) => rank(d) >= 0).sort((a, b) => rank(a) - rank(b));
      if (mine.length) {
        const rest = list.filter((d) => rank(d) < 0);
        let at = rest.length;
        for (let i = rest.length - 1; i >= 0; i--)
          if (rest[i].owner === mine[0].owner) {
            at = i + 1;
            break;
          }
        rest.splice(at, 0, ...mine);
        list.length = 0;
        list.push(...rest);
      }
    }
  };
  for (const k of ['update', 'prepare', 'preTransparent', 'post', 'resize', 'dispose', 'compareHide'])
    if (both.some((o) => o?.[k]))
      h[k] = (...a) => {
        for (const o of both) o?.[k]?.(...a);
      };
  h.bakeInput = () => {
    const b = both.map((o) => o?.bakeInput?.() || {});
    return { meshes: b.flatMap((x) => x.meshes || []), probes: b.flatMap((x) => x.probes || []) };
  };
  h.traceInput = async (t) => ({
    meshes: (await Promise.all(both.map((o) => (o?.traceInput ? o.traceInput(t) : o?.bakeInput?.())))).flatMap(
      (r) => r?.meshes || [],
    ),
  });
  return h;
}
export { farHint } from './shipped.js';
