//
import { makeKit, bakeBlocks } from './dress-rock.js';
import { survey, placeBlocks, placePlants } from './dress-place.js';
import { vegWGSL, packPlants, CARDS, STRIDE } from './dress-veg.js';
export const DRESS = {
  seed: 5,
  size: 1,
  dens: 1,
  heaps: 7,
  vsize: 0.8,
  max: 2400,
  bed: 0.6,
  apron: 1,
  groups: 14,
  veg: 1,
  vgain: 1,
  vamb: 1.7,
  lod: 5,
  vlod: 6,
  contrast: 1,
  grain: 1,
  round: 0.3,
  fine: 0.85,
  grit: 0.5,
  creep: 1,
  gath: 0.2,
  sl: 1.2,
  clr: 3.5,
  tg: 0.8,
  hs: 1.7,
  srt: 1,
};
const MAXP = 2048,
  now = () => performance.now(),
  dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const pxAt = (c, e) => e[3] / Math.max(1, dist(c, e));
function setup(ctx, G) {
  if (G.dress) return G.dress;
  const t0 = now(),
    K = { ...DRESS };
  if (ctx.dev) for (const k in K) K[k] = +ctx.param('ld_' + k, K[k]);
  if (!+ctx.param('headroom', 1)) {
    K.fine = 1.2;
    K.grit *= 0.3;
  }
  const D = (G.dress = { K, kit: makeKit(), vt: [] });
  if (K.veg > 0 && !G.look?.clay && +ctx.param('lgdress', 1)) {
    D.vbuf = ctx.device.createBuffer({ size: MAXP * STRIDE * 4, usage: 136 });
    G.add({
      label: 'ledge-veg',
      code: vegWGSL(G, K),
      ...G.bindWith([{ layout: { buffer: { type: 'read-only-storage' } }, resource: { buffer: D.vbuf } }]),
      cullMode: 'none',
      order: 1.2,
      draw(p, v) {
        if (v.kind !== 'main' || !D.eyeOf) return;
        const e = D.eyeOf(v);
        for (const t of D.vt) {
          if (!G.vis(v, t.c, t.r)) continue;
          const px = pxAt(t.c, e);
          if (px > K.vlod) p.draw(CARDS * 6, t.n, 0, t.i0);
          else if (px > 1.8 && t.big) p.draw(12, t.big, 0, t.i0);
        }
      },
    });
  }
  D.pre = now() - t0;
  return D;
}
export async function preDress(ctx, G) {
  try {
    setup(ctx, G);
  } catch (e) {
    console.warn('ledge dress failed', e?.stack || e);
    throw e;
  }
}
export async function buildDress(ctx, G) {
  const D = setup(ctx, G),
    t0 = now(),
    K = D.K;
  const moves = [];
  let prev;
  for (const c of G.cams || []) {
    if (
      !prev ||
      dist(prev.p, c.p) > 130 ||
      prev.d[0] * c.d[0] + prev.d[1] * c.d[1] + prev.d[2] * c.d[2] < 0.6 ||
      Math.abs(prev.th - c.th) > 0.3 * c.th
    )
      moves.push({ cs: [], c });
    const m = moves[moves.length - 1];
    m.cs.push(c);
    if (G.camDist(c.p) < G.camDist(m.c.p)) m.c = c;
    prev = c;
  }
  for (const m of moves) m.eye = [...m.c.p, 540 / m.c.th];
  const seg = (p, a, b) => {
    const d = [0, 1, 2].map((i) => b[i] - a[i]),
      l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1,
      u = Math.max(-0.2, Math.min(1.2, d.reduce((s, v, i) => s + (p[i] - a[i]) * v, 0) / l));
    return dist(
      p,
      d.map((v, i) => a[i] + v * u),
    );
  };
  let last = [1e9, 0, 0],
    eye;
  const eyeOf = (D.eyeOf = (v) => {
    const p = v.camPos;
    if (dist(p, last) < 1e-3) return eye;
    const th = v.fovY ? Math.tan(v.fovY / 2) : 0.45;
    let bd = 10;
    eye = [p[0], p[1], p[2], 540 / th];
    last = [...p];
    for (const m of moves)
      if (Math.abs(m.cs[0].th - th) < 0.2 * th)
        m.cs.forEach((c, i) => {
          const d = seg(p, c.p, (m.cs[i + 1] || c).p);
          if (d < bd) {
            bd = d;
            eye = m.eye;
          }
        });
    return eye;
  });
  const Q = (D.Q = survey(G)),
    B = placeBlocks(G, Q, D.kit, K);
  K.more?.(G, Q, B, D.kit, K);
  const t1 = now();
  const M = bakeBlocks(G, D.kit, B, K),
    t2 = now();
  if (M.ib.length) {
    const add = G.add;
    G.add = (d) =>
      add({
        ...d,
        order: 0.95,
        draw(p, v) {
          const e = v.kind === 'main' && eyeOf(v);
          let bound = false;
          for (const t of M.tiles) {
            if (!G.vis(v, t.c, t.r)) continue;
            const near = e && pxAt(t.c, e) > K.lod,
              n = near ? t.n0 : t.n1;
            if (!n) continue;
            if (!bound) {
              d.draw(
                {
                  setVertexBuffer: (a, b) => p.setVertexBuffer(a, b),
                  setIndexBuffer: (a, b) => p.setIndexBuffer(a, b),
                  drawIndexed() {},
                },
                v,
              );
              bound = true;
            }
            p.drawIndexed(n, 1, near ? t.i0 : t.i1);
          }
        },
      });
    try {
      G.addRock(M, 'ledge-talus');
    } finally {
      G.add = add;
    }
  }
  let P = { list: [], groups: 0 };
  if (D.vbuf) {
    P = placePlants(G, Q, B, K);
    if (B.more) {
      P.list.push(...B.more.plants);
      P.groups += B.more.groups;
    }
    const T = new Map(),
      all = [];
    for (const q of P.list.slice(0, MAXP)) {
      const k = Math.floor(q.x / 24) * 4096 + Math.floor(q.z / 24);
      (T.get(k) || T.set(k, []).get(k)).push(q);
    }
    for (const l of T.values()) {
      l.sort((a, b) => a.kind - b.kind || b.s - a.s);
      const c = ['x', 'y', 'z'].map((a) => l.reduce((s, q) => s + q[a], 0) / l.length);
      D.vt.push({
        c,
        r: Math.max(...l.map((q) => dist([q.x, q.y, q.z], c))) + 2,
        i0: all.length,
        n: l.length,
        big: l.filter((q) => !q.kind && q.s > 0.8).length,
      });
      all.push(...l);
    }
    if (all.length) ctx.device.queue.writeBuffer(D.vbuf, 0, packPlants(all));
  }
  if (ctx.dev) globalThis.__dress = { B, P };
  return {
    stats: {
      blocks: B.list.length,
      big: B.bigs.length,
      bed: B.nbed,
      src: B.src.length,
      tris: M.tris,
      plants: P.list.length,
      groups: P.groups,
      pre: D.pre | 0,
      place: (t1 - t0) | 0,
      bake: (t2 - t1) | 0,
      veg: (now() - t2) | 0,
    },
    dispose() {
      D.vbuf?.destroy();
    },
  };
}
