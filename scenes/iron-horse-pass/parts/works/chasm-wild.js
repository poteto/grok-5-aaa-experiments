//
//
import { wildSite } from '../forest/chasm-wild-site.js';
import { makeKit, clamp } from './chasm-wild-kit.js';
import { planCamp, buildTank } from './chasm-wild-camp.js';
import { buildDebris, buildClearing } from './chasm-wild-debris.js';
import { buildBench } from './chasm-wild-bench.js';

export function chasmWild(ctx, W, E) {
  const n0 = W.parts.length,
    w0 = W.wires.length;
  try {
    return build(ctx, W, E);
  } catch (e) {
    console.warn('chasm-wild:', e?.stack || e);
    W.parts.length = n0;
    W.wires.length = w0;
    for (const k of [...W.meshes.keys()]) if (k.startsWith('cw')) W.meshes.delete(k);
  }
}

function build(ctx, W, E) {
  const S = wildSite(ctx, W.parts);
  if (!S) return;
  const t0 = performance.now(),
    K = makeKit(W, S),
    n0 = W.parts.length,
    out = S.works,
    r1 = (p) => p && p.map((v) => Math.round(v));
  K.ctx = ctx;
  const ms = {};
  const step = (name, f) => {
    const t = performance.now();
    try {
      return f();
    } catch (e) {
      console.warn('chasm-wild ' + name + ':', e?.stack || e);
      (out.errors ||= []).push(name + ': ' + e);
    } finally {
      ms[name] = Math.round(performance.now() - t);
    }
  };
  //
  const camp = step('camp', () => planCamp(K)) || {};
  const tank = camp.tank && step('tank', () => buildTank(K, camp.tank));
  if (tank) S.open(camp.tank.p[0], camp.tank.p[2], 5, camp.tank.rail + 4);
  out.debris = step('debris', () => buildDebris(K));
  out.clearing = step('clearing', () => buildClearing(K));
  out.bench = step('bench', () => buildBench(K));
  //
  const grid = new Map(),
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  for (const b of K.foot) {
    const r = Math.hypot(b.hu, b.hv) + 1;
    for (let i = Math.floor((b.c[0] - r) / 8); i <= Math.floor((b.c[0] + r) / 8); i++)
      for (let j = Math.floor((b.c[2] - r) / 8); j <= Math.floor((b.c[2] + r) / 8); j++) {
        const k = key(i, j);
        (grid.get(k) || grid.set(k, []).get(k)).push(b);
      }
  }
  out.footAt = (x, z) => {
    const l = grid.get(key(Math.floor(x / 8), Math.floor(z / 8)));
    let v = 0;
    if (l)
      for (const b of l) {
        const dx = x - b.c[0],
          dz = z - b.c[2];
        v = Math.max(
          v,
          b.k *
            clamp(
              1 -
                Math.max(Math.abs(dx * b.U[0] + dz * b.U[2]) - b.hu, Math.abs(dx * b.V[0] + dz * b.V[2]) - b.hv) / 0.8,
            ),
        );
      }
    return v;
  };
  S.seal();
  const info = {
    parts: W.parts.length - n0,
    ms: Math.round(performance.now() - t0),
    tank: tank && [camp.tank.s, camp.tank.l, ...r1(tank.top)],
    debris: out.debris,
    clearing: out.clearing,
    bench: out.bench,
    steps: ms,
    site: Math.round(S.ms || 0),
    errors: out.errors,
  };
  ctx.works.chasmWild = info;
  if (ctx.works.anchors && tank) ctx.works.anchors.waterTank = tank.top;
  return info;
}
