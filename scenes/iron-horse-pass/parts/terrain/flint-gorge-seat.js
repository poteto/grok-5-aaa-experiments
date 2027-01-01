//
//
import { ss, noise } from './ledge/kit.js';
import { cutAt, floorAt } from './flint-gorge-cut.js';

//
//
const N1 = noise(5150);
export function treeRoom(x, z) {
  const w = 6 * N1.n2(x / 14, z / 14) + 2.5 * N1.n2(x / 5 + 9, z / 5),
    along = z + 0.22 * (x - 80) + w;
  const out = along - 32,
    side = ss(16, 36, Math.abs(x - (84 - 0.25 * (z - 20))) + w);
  if (out < 0) return -2 + 12 * ss(0.7, 1, side);
  return 4 + out * 0.36 + 14 * side + 30 * ss(50, 75, out);
}
export const keepTrees = (x, z) => ss(0, 16, treeRoom(x, z));

//
async function onForest(before, after, done) {
  try {
    const m = (await import('../forest/index.js')).default;
    if (!m || typeof m.init !== 'function' || Object.isFrozen(m)) return;
    m.p4gorge = { before, after, done };
    if (m.p4gorgeHook) return;
    m.p4gorgeHook = true;
    const init = m.init;
    m.init = async function (c, ...a) {
      const H = m.p4gorge;
      let v = c.chasmForest,
        hooked = false;
      try {
        await H.before(c);
      } catch (e) {
        console.warn('gorge forest', e);
      }
      try {
        Object.defineProperty(c, 'chasmForest', {
          configurable: true,
          enumerable: true,
          get: () => v,
          set: (q) => {
            v = q;
            try {
              if (!(globalThis.__briskGrown && globalThis.__briskGrown.trees === c.forest?.trees))
                H.after(c, c.forest?.trees);
            } catch (e) {
              console.warn('gorge forest', e);
            }
          },
        });
        hooked = true;
      } catch (e) {}
      try {
        return await init.call(this, c, ...a);
      } finally {
        H.done();
        if (hooked)
          try {
            Object.defineProperty(c, 'chasmForest', { value: v, writable: true, configurable: true, enumerable: true });
          } catch (e) {}
      }
    };
  } catch (e) {
    console.warn('gorge forest', e);
  }
}

export async function seatGorge(ctx, G, SH) {
  const T = ctx.terrain,
    f = SH.floor,
    S = G.site;
  const topAt = (x, z) => (f && cutAt(f, x, z) && G.has[S.k(x, z)] ? S.at(G.top, x, z) : null);
  const info = { ledges: SH.ledges, grow: SH.grow, floorAt: topAt, keepTrees, treeRoom };
  G.p4gorge = info;
  if (!T) return;
  T.p4gorge = info;
  if (!f) return;
  const wasAt = (x, z) =>
    f.was[
      Math.max(0, Math.min(f.nz - 1, Math.round(z - f.z0))) * f.nx +
        Math.max(0, Math.min(f.nx - 1, Math.round(x - f.x0)))
    ];
  const onWall = (x, z, top) => top > floorAt(f, x, z) + 2.5;
  //
  const bank = (x, z) => ss(108, 118, x - 0.3 * z + 5 * N1.n2(x / 10 + 40, z / 10));
  const room = (x, z) => {
    const top = topAt(x, z);
    if (top === null) return 1e9;
    const b = bank(x, z);
    if (b > 0.5) return 9 + 10 * ss(10, 50, z) + 4 * N1.n2(x / 8, z / 8 + 70);
    if (onWall(x, z, top)) return -2;
    return wasAt(x, z) - top < 1.5 ? 1e9 : treeRoom(x, z);
  };
  const prev = T.farSeat,
    base = T.baseHeightAt || T.heightAt;
  T.farSeat = (t, y) => {
    const x = t.x,
      z = t.z,
      top = topAt(x, z);
    if (top === null) return prev ? prev(t, y) : undefined;
    if (room(x, z) < 4) return null;
    const b = base(x, z),
      ref = Math.abs(y - b) <= Math.abs(y - top) ? b : top;
    return y + (top - ref);
  };
  const c0 = T.rockClaim;
  if (c0) T.rockClaim = (x, z) => (topAt(x, z) !== null ? 1 - keepTrees(x, z) : c0(x, z));
  //
  info.clearTrees = (trees) => {
    if (!Array.isArray(trees)) return 0;
    let w = 0,
      cut = 0;
    for (const t of trees) {
      if (!t.hero && !t.p4 && !t.wall && t.x > f.x0 && t.x < f.x0 + f.nx && t.z > f.z0 && t.z < f.z0 + f.nz) {
        const r = room(t.x, t.z);
        if (r < t.height) {
          if (r < 5) {
            cut++;
            continue;
          }
          const u = Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453,
            h = r * (0.75 + 0.3 * (u - Math.floor(u))),
            k = Math.min(1, h / t.height);
          t.radius = (t.radius || 2) * Math.pow(k, 0.72);
          t.height *= k;
          if (t.h0) t.h0 *= k;
        }
      }
      trees[w++] = t;
    }
    trees.length = w;
    info.cleared = cut;
    return cut;
  };
  //
  const inBox = (x, z) => x > f.x0 && x < f.x0 + f.nx && z > f.z0 && z < f.z0 + f.nz;
  info.owns = (x, z) => (inBox(x, z) && room(x, z) < 1e8 ? 1 : 0);
  info.forestAt = (x, z) => (inBox(x, z) && room(x, z) < 5 ? 0 : null);
  info.bareAt = (x, z) => (inBox(x, z) ? 1 - ss(2, 14, room(x, z)) : 0);
  if (ctx.baking) return;
  let hold = false;
  await onForest(
    async (c) => {
      //
      hold = false;
      const W = (await import('../forest/chasm-wild-site.js')).wildSite(c);
      if (!W?.works) return;
      const o = W.works.p4gorge || W.works.footAt || (() => 0);
      W.works.p4gorge = o;
      //
      W.works.footAt = (x, z) => {
        const v = o(x, z);
        if (!hold || !inBox(x, z)) return v;
        const top = topAt(x, z);
        if (top === null) return v;
        if (onWall(x, z, top)) return bank(x, z) > 0.5 ? Math.max(v, 0.28) : 1;
        return room(x, z) < 4 || (x > 100 && z < 60) ? Math.max(v, 0.28) : v;
      };
    },
    (c, trees) => info.clearTrees(trees),
    () => {
      hold = true;
    },
  );
}
