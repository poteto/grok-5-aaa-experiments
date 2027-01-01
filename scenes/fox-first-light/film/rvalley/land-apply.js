import { FAR } from '../core/grids.js';
import { VALE, RELIEF, build, guessCover, reach } from './land-gen.js';
import * as COVER from './land-cover.js';
import { keepGround } from './land-keep.js';

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function applyVale(ctx, { S, E, H, A, n, h0, mid, mn, msize, routeDist }) {
  const o = ctx.options?.vale;
  if (o === false || o === 0 || ctx.options?.bvalley === false) return false;
  if (o && typeof o === 'object') for (const k in o) if (k in RELIEF) RELIEF[k] = +o[k];
  const shots = (ctx.film?.shots || []).filter((s) => s.cam && s.at);
  const est = shots.find((s) => s.establish || /estab/.test(s.id)) || shots[0];
  const eye = est
    ? [...est.at(Math.min(est.t1 - 0.05, (ctx.film.cut?.t0 || 0) + 2.3333)).position]
    : [-2.1, 2.66, 12.66];
  const wedges = [];
  for (const s of shots) {
    if (s.cam.fovY > 16) continue;
    for (let i = 0; i <= 4; i++) {
      const c = s.at(s.t0 + (s.t1 - s.t0) * (0.01 + (0.98 * i) / 4)),
        fx = c.target[0] - c.position[0],
        fz = c.target[2] - c.position[2],
        l = Math.hypot(fx, fz) || 1;
      wedges.push([c.position[0], c.position[2], fx / l, fz / l, (Math.tan((c.fovY * Math.PI) / 360) * 16) / 9]);
    }
  }
  for (const [cx, cz, b, fov] of [
    [-2.8, 12.9, 0, 10.9],
    [-2.5, 12.9, 3.8, 10.9],
    [-3.6, 12.8, 10.2, 6.2],
    [-2, 10.3, 8, 6.2],
  ])
    wedges.push([
      cx,
      cz,
      Math.sin((b * Math.PI) / 180),
      -Math.cos((b * Math.PI) / 180),
      (Math.tan((fov * Math.PI) / 360) * 16) / 9,
    ]);
  const guard = (x, z) => {
    let g = 1;
    for (const [cx, cz, fx, fz, tx] of wedges) {
      const dx = x - cx,
        dz = z - cz,
        d = dx * fx + dz * fz;
      if (d <= 0) continue;
      const s = Math.abs(-dx * fz + dz * fx) - tx * d;
      g = Math.min(g, sm(2, 15 + d * 0.05, s));
      if (g <= 0) break;
    }
    return g;
  };
  const keepOut = (x, z) => {
    const g = guard(x, z);
    return (
      g *
      sm(30, 50, Math.hypot(x, z)) *
      sm(66, 80, Math.max(Math.abs(x), Math.abs(z))) *
      (Math.max(Math.abs(x), Math.abs(z)) < 80 ? sm(12, 20, routeDist(x, z)) : 1)
    );
  };
  const shared = typeof COVER.forestCover === 'function';
  const cover = shared ? (x, z, y, s) => Math.min(1, Math.max(0, +COVER.forestCover(x, z, y, s) || 0)) : guessCover;
  build(S, E, H, eye, cover, keepOut, COVER.forestTrack, COVER.TRACKS, COVER.forestApron);
  VALE.shared = shared ? (o?.fill ?? 0.5) : 0;
  VALE.guard = guard;
  VALE.keepOut = keepOut;
  for (const G of VALE.grids)
    for (let j = 0; j < G.n; j++)
      for (let i = 0; i < G.n; i++) {
        const k = j * G.n + i;
        if (G.W[k] <= 0 && G.RP[k] <= 0) continue;
        const x = G.x(i, j),
          z = G.z(i, j),
          g = guard(x, z);
        G.GD[k] = g;
        G.W[k] *= Math.max(g, sm(110, 220, Math.hypot(x, z)));
      }
  keepGround({ S, E, H, h0, mid, mn, msize });
  const D = VALE.delta;
  const ms = msize / mn;
  for (let j = 0; j < mn; j++)
    for (let i = 0; i < mn; i++) mid[j * mn + i] += D((i + 0.5) * ms - msize / 2, (j + 0.5) * ms - msize / 2);
  for (const L of [S.near, S.mid])
    if (L?.h) for (let j = 0; j < L.n; j++) for (let i = 0; i < L.w; i++) L.h[j * L.w + i] += D(L.G.at(i), L.G.at(j));
  const F = S.far;
  for (let j = 0; j < FAR.n; j++) {
    if (FAR.rad[j] > 2750) break;
    for (let i = 0; i < FAR.w; i++) {
      const x = FAR.x(i, j),
        z = FAR.z(i, j),
        k = j * FAR.w + i;
      F.h[k] += D(x, z);
    }
  }
  const T = S.tile;
  if (T?.h && E) {
    const tn = T.n,
      st = E.S / tn;
    for (let j = 0; j < tn; j++) {
      const z = E.z0 + (j + 0.5) * st;
      if (Math.abs(z) > 2750) continue;
      for (let i = 0; i < tn; i++) {
        const x = E.x0 + (i + 0.5) * st;
        if (Math.abs(x) > 2750) continue;
        const k = j * tn + i;
        T.h[k] += D(x, z);
      }
    }
  }
  return true;
}

export function rebakeVale(W) {
  if (!VALE.rebake) return 0;
  const T = W.trees;
  if (!T?.trees || !T.lib) {
    VALE.rebake(null, 0);
    return 0;
  }
  const list = [];
  for (const t of T.trees) {
    if (t.gv?.list) {
      list.each = true;
      for (const e of t.gv.list)
        if (reach(e.x, e.z) > 0)
          list.push({ x: e.x, z: e.z, r: Math.min(7, Math.max(1.2, e.h * 0.2 * (e.w || 1))), h: e.h, w: 0.8 });
      continue;
    }
    const A = T.lib[t.a];
    if (!A || !t.valley || t.only === 2 || t.peak) continue;
    if (reach(t.x, t.z) <= 0) continue;
    const birch = A.kind === 'birch';
    list.push({
      x: t.x,
      z: t.z,
      r: Math.max(1.5, (A.cr || 2) * t.s * Math.min(1.3, t.girth || 1) * (A.one ? 1.0 : 0.95)),
      h: Math.min(30, (A.th || A.h) * t.s),
      w: birch ? 0.35 : 0.9,
    });
  }
  VALE.rebake(list, VALE.shared);
  return list.length;
}
