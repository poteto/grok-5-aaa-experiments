import { recover, inv, sample, bil } from './layout.js';
import { plan, sculpt, toW, sidePt, prof, quadIn, openAt } from './model.js';
import { buildField, coarseOf, rebind } from './field.js';
import { slab } from './mesh.js';
import { bedTiles, pebbleTiles } from './bed.js';
import { clamp, ss } from './noise.js';
import { FLAGS } from './design.js';

export const Z0 = -20.3,
  Z1 = -16.8,
  SUN = [0.743, 0.669, 0];

export function make(g, pathX, { K = 1, method = 0, density = 1 } = {}, found) {
  const t0 = performance.now(),
    ms = {};
  let t = t0;
  const lap = (n) => {
    const u = performance.now();
    ms[n] = Math.round(u - t);
    t = u;
  };
  const every = found || recover(g, Z0, Z1),
    flags = every.filter((f) => FLAGS[f.id]);
  if (!flags.length) return null;
  const M = plan(
    flags,
    pathX,
    K,
    method,
    every.filter((f) => !FLAGS[f.id]),
  );
  if (density !== 1)
    for (const f of flags) {
      f.step /= density;
      f.tol /= density;
    }
  let lattice = 0;
  for (const p of M.pieces) {
    sculpt(p);
    lattice += p.LX.length;
  }
  lap('sculpt');
  const G = buildField(M, SUN, 0.003);
  lap('field');
  const slabs = M.pieces.map((p) => slab(p, G));
  lap('mesh');
  const bed = bedTiles(M, G),
    peb = pebbleTiles(M, G);
  lap('bed');
  const ground = queries(M, G);
  for (const p of M.pieces) {
    p.P = p.LX = p.LY = p.E = p.FR = p.WR = p.TOP = p.ring = p.OUT = p.sides = p.AX = p.AY = p.map = p.C = p.gap = null;
  }
  M.all = M.others = null;
  G.F = G.ID = G.CV = G.SH = G.T = G.bed = null;
  ms.all = Math.round(performance.now() - t0);
  return { M, G, flags, slabs, bed, pebbles: peb.tiles, nPebbles: peb.count, ground, ms, lattice };
}

export function packMade(R) {
  if (!R) return { none: true };
  const { at, idx, level, depth, ...G } = R.G,
    { joints, slabs, bounds } = R.ground;
  return {
    G,
    coarse: coarseOf(R.G),
    flags: R.M.flags.map(({ box, q, la, lb, nu, nv, G, tris }) => ({ box, q, la, lb, nu, nv, G, tris })),
    slabs: R.slabs.map(({ geometry, levels, C }) => ({ geometry, levels, C })),
    bed: R.bed,
    pebbles: R.pebbles,
    nPebbles: R.nPebbles,
    ground: { joints, slabs, bounds },
    ms: R.ms,
    lattice: R.lattice,
  };
}
export function unpackMade(D) {
  if (D.none) return null;
  const G = rebind(D.G, D.coarse),
    { joints, slabs, bounds } = D.ground;
  return { ...D, G, ground: { ...lookups({ flags: D.flags }, G), joints, slabs, bounds } };
}

function queries(M, G) {
  const joints = [];
  for (const p of M.pieces)
    for (const S of p.sides) {
      const fi = M.flags.indexOf(p.f),
        n = Math.max(1, Math.round(S.L / 0.25));
      for (let i = 0; i < n; i++) {
        const ta = (S.L * i) / n,
          tb = (S.L * (i + 1)) / n,
          tm = (ta + tb) / 2,
          nb = S.nb[Math.min(S.n - 1, Math.round(tm / 0.002))];
        const split = p.half >= 0 && S.cut;
        if (split ? p.half === 1 : nb >= 0 && nb < fi) continue;
        const c = toW(p, p.W / 2, p.H / 2),
          m = toW(p, ...sidePt(p, S.s, tm));
        const e0 = toW(p, ...sidePt(p, S.s, ta)),
          e1 = toW(p, ...sidePt(p, S.s, tb));
        let ox = -(e1[1] - e0[1]),
          oz = e1[0] - e0[0];
        const l = Math.hypot(ox, oz) || 1;
        ox /= l;
        oz /= l;
        if ((m[0] - c[0]) * ox + (m[1] - c[1]) * oz < 0) {
          ox = -ox;
          oz = -oz;
        }
        const gap = split ? p.gap(tm / S.L) : nb >= 0 ? prof(S, S.gap, tm) : 0.012,
          ins = prof(S, S.inset, tm);
        const off = split ? 0.002 : gap / 2,
          a = [e0[0] + ox * off, e0[1] + oz * off],
          b = [e1[0] + ox * off, e1[1] + oz * off];
        const depth = G.depth(m[0] + ox * off, m[1] + oz * off);
        joints.push({
          a,
          b,
          width: split ? gap : gap + ins * (nb >= 0 ? 2 : 1),
          depth,
          open: ss(0.007, 0.013, depth),
          curb: nb < 0 && !split && ox < -0.5,
          split: !!split || (!!S.cut && nb >= 0),
        });
      }
    }
  return {
    ...lookups(M, G),
    joints,
    slabs: M.flags.map((f) => ({ id: f.id, q: f.q.map((p) => [p[0], p[1]]), y: f.y })),
    bounds: [G.x0, G.z0, G.x1, G.z1],
  };
}
function lookups(M, G) {
  const ok = (x, z) => {
    const k = G.idx(x, z);
    return k >= 0 && G.MINE[k] * G.c < 0.03;
  };
  const flagAt = (x, z) => {
    let best = null,
      bd = -0.05;
    for (const f of M.flags) {
      if (x < f.box[0] - 0.05 || x > f.box[2] + 0.05 || z < f.box[1] - 0.05 || z > f.box[3] + 0.05) continue;
      const d = quadIn(f, x, z);
      if (d > bd) {
        bd = d;
        best = f;
      }
    }
    return best;
  };
  return {
    height: (x, z) => (ok(x, z) ? G.at(G.H, x, z) : null),
    joint: (x, z) => (ok(x, z) ? G.at(G.SD, x, z) : null),
    wear: (x, z) => (ok(x, z) ? G.at(G.WR, x, z) : null),
    fill: (x, z) => {
      if (!ok(x, z)) return null;
      return G.at(G.SD, x, z) > 0 ? 0 : Math.max(0, G.level(x, z) - G.at(G.H, x, z));
    },
    delta: (x, z) => {
      if (!ok(x, z)) return null;
      const f = flagAt(x, z);
      if (!f) return 0;
      const [a, b] = inv(f.q, x, z);
      return G.at(G.H, x, z) - sample(f, a, b, 0);
    },
  };
}

const STR = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

export function split(g, pick) {
  const I = g.index,
    A = [],
    B = [];
  for (let t = 0; t < I.length; t += 3) (pick(t) ? A : B).push(I[t], I[t + 1], I[t + 2]);
  if (!A.length) return null;
  const nv = g.position.length / 3,
    map = new Int32Array(nv).fill(-1);
  let n = 0;
  const J = Uint32Array.from(A, (v) => (map[v] >= 0 ? map[v] : (map[v] = n++)));
  const o = { index: J };
  for (const k in STR)
    if (g[k]) {
      const s = STR[k],
        D = (o[k] = new Float32Array(n * s));
      for (let v = 0; v < nv; v++) if (map[v] >= 0) for (let c = 0; c < s; c++) D[map[v] * s + c] = g[k][v * s + c];
    }
  return { taken: o, rest: { ...g, index: Uint32Array.from(B) } };
}
