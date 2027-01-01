import { rng, gauss, clamp, sat, ss, fbm } from './noise.js';
import { Plant, TAU, add, sub, mul, nrm, dir, at, lerp, LEAF, LEAF2, STEM, CORE, BLOOM } from './mesh.js';

const bezAt = (a, b, c, t) => lerp(lerp(a, b, t), lerp(b, c, t), t);

function juniper(seed, v) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.7;
  const cols = [];
  const H = [1.8, 2.2, 1.2][v],
    nc = [6, 3, 8][v],
    spread = [0.5, 0.25, 0.75][v];
  const lean = [gauss(R) * 0.15, gauss(R) * 0.15];
  for (let i = 0; i < nc; i++) {
    const a = i * 2.4 + R(),
      r = i ? spread * (0.5 + 0.6 * R()) : 0.05;
    cols.push({
      x: Math.cos(a) * r + lean[0],
      z: Math.sin(a) * r + lean[1],
      h: H * (i ? 0.45 + 0.5 * R() : 1),
      w: [0.4, 0.32, 0.42][v] * (0.8 + 0.4 * R()),
      tone: R(),
      dead: i === nc - 1 && v === 0,
    });
  }
  for (const c of cols) {
    const base = [c.x * 0.2, -0.15, c.z * 0.2],
      top = [c.x * 1.2, c.h, c.z * 1.2],
      mid = [c.x * 1.1, c.h * 0.35, c.z * 1.1];
    P.ctr = [c.x * 0.6, c.h * 0.35, c.z * 0.6];
    P.top = c.h;
    P.curve(base, mid, top, 0.03, {
      part: STEM,
      tip: 0.2,
      sg: [3, 2, 0],
      flex: (t) => t * 0.5,
      ao: 0.4,
      rank: 0,
      fixed: true,
    });
    const prof = (t) => c.w * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.87)) ** 0.7;
    for (let q = 0; q < 3; q++) {
      const t = 0.28 + q * 0.24,
        p = bezAt(base, mid, top, t);
      P.dome(add(p, [0, -c.h * 0.12, 0]), prof(t) * 0.55, c.h * 0.28, prof(t) * 0.55, {
        part: CORE,
        ao: 0.3,
        minL: 0,
        jit: 0.3,
        rank: 0,
        fixed: true,
        S: [7, 6, 5],
        K: [2, 2, 1],
        el0: -0.8,
      });
    }
    const n = Math.round(620 * c.h * c.w * 1.6);
    const ncl = Math.round(14 + 10 * c.h);
    const clumps = Array.from({ length: ncl }, (_, i) => [
      0.1 + 0.9 * ((i + R()) / ncl),
      i * 2.4 + R(),
      0.7 + 0.6 * R(),
      R(),
    ]);
    for (let i = 0; i < n; i++) {
      const [t0, a0, e0, ct] = clumps[i % ncl],
        t = clamp(t0 + gauss(R) * 0.05, 0.08, 1),
        a = a0 + gauss(R) * 0.4;
      const ax = bezAt(base, mid, top, t),
        r = prof(t) * e0 * (0.75 + 0.4 * R());
      const out = [Math.cos(a), 0, Math.sin(a)],
        p = add(ax, out, r * (0.55 + 0.45 * R()));
      const d = nrm([out[0] * 0.7 + gauss(R) * 0.45, 1, out[2] * 0.7 + gauss(R) * 0.45]);
      const shell = sat(r / (c.w * 1.1));
      const part = c.dead || ct < 0.06 ? BLOOM : ct > 0.72 || (t > 0.75 && R() < 0.4) ? LEAF2 : LEAF;
      P.tuft(p, d, 0.15 * (0.7 + 0.6 * R()), 0.034, {
        part,
        rnd: sat(c.tone * 0.4 + ct * 0.4 + R() * 0.2),
        flex: t * 0.6,
        ao: sat(0.15 + 0.5 * shell * e0 * 0.8 + 0.25 * t + 0.35 * (ct - 0.5)),
        det: 1,
        wk: [1, 1.0, 1.2],
        root: [0, 0],
        n: nrm(add([out[0], 0.5, out[2]], [p[0] * 0.5, 0.2, p[2] * 0.5])),
      });
    }
  }
  return P;
}

function junimat(seed) {
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.7;
  P.ctr = [0, -0.3, 0];
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4 + R(),
      r = i ? 0.4 + 0.7 * R() : 0,
      c = [Math.cos(a) * r * 1.1, 0, Math.sin(a) * r * 0.9],
      w = 0.3 + 0.25 * R(),
      h = (0.6 - 0.25 * r) * (0.7 + 0.5 * R()),
      tone = R();
    P.dome(add(c, [0, -0.08, 0]), w * 0.65, h * 0.7, w * 0.65, {
      part: CORE,
      ao: 0.3,
      jit: 0.3,
      rank: 0,
      fixed: true,
      S: [7, 6, 5],
      K: [2, 1, 1],
    });
    for (let j = 0; j < 200; j++) {
      const d = dir(R() * TAU, 1.5 * Math.sqrt(R())),
        e = 0.65 + 0.5 * R(),
        p = add(c, [d[0] * w * e, d[1] * h * e, d[2] * w * e]);
      P.tuft(p, add(d, [gauss(R) * 0.4, 0.6, gauss(R) * 0.4]), 0.13 * (0.7 + 0.6 * R()), 0.032, {
        part: tone > 0.55 ? LEAF2 : tone < 0.08 ? BLOOM : LEAF,
        rnd: sat(tone * 0.6 + R() * 0.4),
        flex: 0.2,
        ao: sat(0.15 + 0.75 * d[1] * e + 0.3 * (tone - 0.5)),
        det: 1,
        wk: [1, 1.0, 1.2],
        root: [0, 0],
        n: nrm(add(d, [c[0] * 0.4, 0.4, c[2] * 0.4])),
      });
    }
  }
  return P;
}

function leafy(seed, v, mode) {
  const low = mode !== 'tall',
    bare = mode === 'bare';
  const P = new Plant(seed),
    R = P.R;
  P.body = 0.6;
  const H = low ? 1.1 : 2.0,
    W = low ? 1.3 : 1.1,
    ns = bare ? 22 : low ? 16 : 16;
  P.ctr = [0, H * 0.2, 0];
  P.top = H;
  const nl_ = low ? 6 : 5;
  const lobes = Array.from({ length: nl_ }, (_, i) => {
    const a = i * 2.4 + R(),
      r = i ? W * (0.45 + 0.25 * R()) : 0.1;
    return [Math.cos(a) * r, H * (i ? 0.5 + 0.35 * R() : 0.85), Math.sin(a) * r, R()];
  });
  if (!bare)
    for (const l of lobes)
      P.dome([l[0] * 0.8, l[1] * 0.5, l[2] * 0.8], W * 0.42, H * 0.32, W * 0.42, {
        part: CORE,
        ao: 0.25,
        jit: 0.3,
        rank: 0,
        fixed: true,
        S: [7, 6, 5],
        K: [2, 2, 1],
        el0: -0.9,
      });
  for (let i = 0; i < ns; i++) {
    const l = lobes[i % nl_],
      top = add(l, [gauss(R) * W * 0.3, gauss(R) * H * 0.12, gauss(R) * W * 0.3]);
    const base = [top[0] * 0.15, -0.15, top[2] * 0.15],
      mid = [top[0] * 0.5, top[1] * (low ? 1.2 : 0.8), top[2] * 0.5];
    const S = [];
    for (let k = 0; k <= 8; k++) S.push(bezAt(base, mid, top, k / 8));
    P.strip(S, low ? 0.012 : 0.022, {
      part: STEM,
      tip: 0.3,
      sg: [3, 2, 1],
      flex: (t) => t * 0.6,
      ao: (t) => 0.3 + 0.4 * t,
      rank: 0,
      fixed: true,
      root: [0, 0],
    });
    for (let s = 0; s < (bare ? 12 : 10); s++) {
      const t = (low ? 0.35 : 0.25) + (low ? 0.65 : 0.75) * R(),
        b = at(S, t),
        d = nrm(add(nrm(sub(b, [0, 0, 0])), [gauss(R) * 0.7, 0.3 + gauss(R) * 0.3, gauss(R) * 0.7])),
        sl = (low ? 0.35 : 0.45) * (0.7 + 0.6 * R()),
        st = R();
      if (bare) {
        P.begin([0, 0]);
        const e = add(b, d, sl * 1.3);
        P.curve(b, add(b, d, sl * 0.6), e, 0.008, {
          part: STEM,
          tip: 0.4,
          sg: [2, 1, 1],
          flex: t * 0.5,
          ao: (u) => 0.4 + 0.5 * u,
          wk: [1, 1.2, 1.5],
        });
        for (let q = 0; q < 4; q++) {
          const f = lerp(b, e, 0.3 + 0.6 * R()),
            dd = nrm(add(d, [gauss(R) * 0.8, gauss(R) * 0.6, gauss(R) * 0.8]));
          P.curve(f, add(f, dd, 0.1), add(f, dd, 0.2 + 0.15 * R()), 0.005, {
            part: STEM,
            tip: 0.4,
            sg: [1, 1, q ? 0 : 1],
            flex: t * 0.5,
            ao: 0.8,
            wk: [1, 1.3, 2],
          });
        }
        P.end();
      }
      const nl = bare ? 5 : low ? 18 : 22;
      for (let e = 0; e < nl; e++) {
        const f = 0.2 + 0.8 * R(),
          p = add(add(b, d, sl * f), [gauss(R), gauss(R) * 0.7, gauss(R)], 0.13);
        const out = nrm(sub(p, P.ctr)),
          shell = sat(Math.hypot(p[0] / (W * 1.15), (p[1] - H * 0.3) / (H * 0.75), p[2] / (W * 1.15)));
        const len = (low ? 0.1 : 0.13) * (0.75 + 0.5 * R());
        P.leaf(p, add(d, [gauss(R) * 0.8, gauss(R) * 0.6 - 0.1, gauss(R) * 0.8]), len, len * 0.36, {
          part: st < (v ? 0.4 : 0.22) ? LEAF2 : LEAF,
          rnd: sat(l[3] * 0.4 + st * 0.3 + R() * 0.3),
          flex: t * 0.6,
          ao: clamp((shell - 0.4) * 1.4 + 0.25 * f + 0.25 * (st - 0.5), 0.15, 1),
          det: 1,
          n: nrm(add(add(out, d, 0.5), [gauss(R) * 0.3, 0.35, gauss(R) * 0.3])),
          root: [0, 0],
          roll: (R() - 0.5) * 1.5,
        });
      }
    }
  }
  return P;
}

const sk = {
  flex: 0.5,
  cls: 2,
  comb: 0,
  tr: 0.6,
  form: 1,
  drape: 0.5,
  r: 1,
  keep: [1, 0.4, 0.12],
  segs: [2, 1, 1],
  widen: 0.45,
  grass: 0,
  shrub: 1,
  far: 1,
  dry: 0,
  solid: 0.6,
  spread: 0,
};
const JP = [
  [0.075, 0.09, 0.035],
  [0.115, 0.13, 0.05],
  [0.15, 0.155, 0.055],
  [0.18, 0.18, 0.07],
  [0.12, 0.1, 0.08],
  [0.16, 0.1, 0.055],
  [0, 0, 0],
  [0.035, 0.04, 0.02],
];
export const SHRUBS = [
  { ...sk, name: 'juniper', nv: 3, make: juniper, h: 1.8, pal: JP, flex: 0.25 },
  { ...sk, name: 'junimat', nv: 2, make: junimat, h: 0.5, pal: JP, flex: 0.1, drape: 1 },
  {
    ...sk,
    name: 'leafy',
    nv: 2,
    make: (s, v) => leafy(s, v, 'tall'),
    h: 2.0,
    tr: 1,
    flex: 0.6,
    pal: [
      [0.07, 0.105, 0.04],
      [0.11, 0.145, 0.055],
      [0.13, 0.15, 0.055],
      [0.1, 0.13, 0.05],
      [0.12, 0.11, 0.1],
      [0, 0, 0],
      [0, 0, 0],
      [0.03, 0.045, 0.02],
    ],
  },
  {
    ...sk,
    name: 'thicket',
    nv: 2,
    make: (s, v) => leafy(s, v, 'low'),
    h: 1.1,
    tr: 0.9,
    flex: 0.4,
    drape: 1,
    pal: [
      [0.1, 0.135, 0.045],
      [0.15, 0.18, 0.06],
      [0.17, 0.16, 0.06],
      [0.13, 0.13, 0.05],
      [0.14, 0.12, 0.1],
      [0, 0, 0],
      [0, 0, 0],
      [0.04, 0.05, 0.02],
    ],
  },
  {
    ...sk,
    name: 'twiggy',
    nv: 1,
    make: (s, v) => leafy(s, v, 'bare'),
    h: 1.1,
    tr: 0.5,
    flex: 0.3,
    drape: 0.8,
    keep: [1, 0.5, 0.2],
    pal: [
      [0.11, 0.12, 0.05],
      [0.15, 0.15, 0.06],
      [0.16, 0.14, 0.07],
      [0.14, 0.12, 0.06],
      [0.2, 0.18, 0.13],
      [0, 0, 0],
      [0, 0, 0],
      [0.08, 0.07, 0.05],
    ],
  },
];
const SI = Object.fromEntries(SHRUBS.map((s, i) => [s.name, i]));

export function placeShrubs(G, E, L, k0, seed, ov = {}, dims = []) {
  const R = rng(seed * 31 + 9),
    out = [],
    n = G.n,
    cell = G.size / n;
  const idx = (x, z) => clamp(((z - G.minZ) / cell) | 0, 0, n - 1) * n + clamp(((x - G.minX) / cell) | 0, 0, n - 1);
  const occ = new Map(),
    key = (x, z) => Math.floor(x / 3) * 100003 + Math.floor(z / 3);
  const free = (x, z, r) => {
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++) {
        const l = occ.get(key(x + a * 3, z + b * 3));
        if (l) for (const o of l) if (Math.hypot(o[0] - x, o[1] - z) < (o[2] + r) * 0.6) return false;
      }
    return true;
  };
  const mark = (x, z, r) => {
    const kk = key(x, z);
    if (!occ.has(kk)) occ.set(kk, []);
    occ.get(kk).push([x, z, r]);
  };
  const dim = (s, v) => (dims[s] && dims[s][v]) || { h: SHRUBS[s].h, r: 1 };
  const clearAt =
    G.clearAt ||
    (typeof L.clearance === 'function'
      ? (x, z) => {
          const c = L.clearance(x, z);
          return c < 1e6 ? c - G.heightAt(x, z) : 99;
        }
      : () => 99);
  const put = (x, z, s, v, sxz, sy, hero) => {
    const D = dim(s, v),
      r = D.r * sxz,
      e = clamp(r * 0.6, 0.4, 1.5),
      y = G.heightAt(x, z);
    const a = G.heightAt(x + e, z),
      b = G.heightAt(x - e, z),
      c = G.heightAt(x, z + e),
      d = G.heightAt(x, z - e);
    const gx = clamp((a - b) / (2 * e), -1, 1),
      gz = clamp((c - d) / (2 * e), -1, 1);
    const resid = Math.max(0, y - (a + b + c + d) / 4);
    out.push(
      x,
      y - 0.05 - Math.min(resid, 0.4),
      z,
      sxz,
      R() * TAU,
      sy,
      R(),
      (k0 + s) * 4 + v,
      gx,
      gz,
      R(),
      hero ? 1 : 0,
    );
    mark(x, z, r);
  };
  const heroes = G.heroes || L.shrubs || [];
  for (const h of heroes) {
    const ch = (ov.heroes || {})[h.id] || {},
      H = h.h || 1.5,
      r = h.r || H * 0.5;
    const jun = /jun/i.test(h.species || '');
    const s = SI[ch.kind] ?? (jun ? (H / r < 0.9 ? SI.junimat : SI.juniper) : H / r < 1.1 ? SI.thicket : SI.leafy);
    const kd = SHRUBS[s],
      v = Math.min(kd.nv - 1, ch.v ?? (s === SI.juniper ? (H / r > 2.2 ? 1 : H / r < 1.4 ? 2 : 0) : (R() * kd.nv) | 0));
    const m = ch.n || 1;
    if (m === 1) {
      const D = dim(s, v);
      put(h.x, h.z, s, v, r / D.r, H / D.h, true);
    } else {
      const a0 = R() * TAU;
      for (let i = 0; i < m; i++) {
        const vv = (v + i) % kd.nv,
          D = dim(s, vv),
          a = a0 + (i / m) * TAU,
          o = r * 0.38;
        put(h.x + Math.cos(a) * o, h.z + Math.sin(a) * o, s, vv, (r * 0.68) / D.r, (H * (i ? 0.85 : 1)) / D.h, true);
      }
    }
    mark(h.x, h.z, r * 1.6);
  }
  for (const h of ov.shrubs || []) {
    const s = SI[h.kind],
      v = h.v || 0,
      D = dim(s, v);
    put(h.x, h.z, s, v, (h.r || 1) / D.r, (h.h || 1.5) / D.h, true);
  }
  for (const t of G.trees || L.trees || []) mark(t.x, t.z, 1.0);
  const ok = (x, z) => {
    const k = idx(x, z);
    return G.height[k] > 0.6 && E.dBuilt[k] > 1.5 && E.dPath[k] > 1.0 && E.shore[k] < 0.4 && E.forest[k] < 0.75;
  };
  const core = L.coreBounds || { minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 };
  const inCore = (x, z) => x > core.minX && x < core.maxX && z > core.minZ && z < core.maxZ;
  const st = 3.0,
    cnt = Math.floor(G.size / st);
  let total = 0;
  for (let k = 0; k < n * n; k += 16) total += E.shrub[k];
  total *= 16 * cell * cell;
  const dens = Math.min(1.3, 7000 / Math.max(1, total / 5));
  for (let j = 0; j < cnt; j++)
    for (let i = 0; i < cnt; i++) {
      const x = G.minX + (i + R()) * st,
        z = G.minZ + (j + R()) * st,
        k = idx(x, z),
        s = E.shrub[k],
        roll = R();
      if (s < 0.1) continue;
      const grp = fbm(x / 18, z / 18, 2, 77 + seed),
        inc = inCore(x, z);
      if (roll > ss(0.12, 0.7, s) * (0.6 + 0.6 * grp) * dens * (inc ? 0.9 : 0.35) || !ok(x, z)) continue;
      const m = E.moist[k] || 1 - E.dry0[k],
        pick = fbm(x / 25, z / 25, 2, 91 + seed) + (m - 0.45) * 1.5;
      const kind = pick > 0.4 ? (R() < 0.5 ? 2 : 3) : pick > 0.15 ? (R() < 0.6 ? 3 : 0) : R() < 0.65 ? 0 : 1;
      const kids = 1 + ((R() * R() * 6 * (0.4 + s)) | 0),
        big = 0.7 + 0.6 * R() * (0.5 + s);
      for (let c = 0; c < kids; c++) {
        const cx = c ? x + gauss(R) * 1.8 : x,
          cz = c ? z + gauss(R) * 1.8 : z;
        if (c && (!ok(cx, cz) || E.shrub[idx(cx, cz)] < 0.08)) continue;
        let kk = kind;
        if (c && R() < 0.3) kk = kind === 0 ? 1 : kind === 2 ? 3 : kind;
        if (kk === 3 && R() < 0.06) kk = 4;
        let sc = c ? big * (0.45 + 0.5 * R()) : big;
        let v = (R() * SHRUBS[kk].nv) | 0;
        if (!free(cx, cz, sc * 0.8)) continue;
        const lim = clearAt(cx, cz);
        if (dim(kk, v).h * sc > lim) {
          if (lim < 0.4) continue;
          if (kk === 0 && lim < 1) {
            kk = 1;
            v = 0;
          } else if (kk === 2 && lim < 1.3) {
            kk = 3;
            v = 0;
          }
          sc = Math.min(sc, lim / dim(kk, v).h);
          if (sc < 0.35) continue;
        }
        put(cx, cz, kk, v, sc * (0.9 + 0.25 * R()), sc * (0.9 + 0.1 * R()), false);
      }
    }
  return new Float32Array(out);
}
