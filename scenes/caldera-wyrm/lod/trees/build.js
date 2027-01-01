import { clamp, mix, sstep, mad, dist, norm, lerp3, comb, vn3 } from './util.js';
import { growFoliage, growDead, xform } from './grow.js';
import { steady, CS } from './steady.js';
import { Volume, sunFan, sunVis, skyVis } from './bake.js';
import { WMesh, WLEV, WS, tube, cone, limbSurface, woodError } from './wood.js';

export const IS = 32;

function probeFinder(CL, slot, leaf, cell = 1.1) {
  const L = [],
    exact = new Map();
  const key = (p, n) =>
    ((Math.floor(p[0] / cell) + 32) * 64 + Math.floor(p[1] / cell) + 8) * 512 +
    (Math.floor(p[2] / cell) + 32) * 8 +
    (Math.floor((Math.atan2(n[2], n[0]) / 6.2832 + 1) * 6) % 6);
  for (let q = 0; q < CL.length / 8; q++)
    if (CL[q * 8 + 3] === slot && CL[q * 8 + 7] > 0.3 === leaf) {
      L.push(q);
      exact.set(key([CL[q * 8], CL[q * 8 + 1], CL[q * 8 + 2]], [CL[q * 8 + 4], CL[q * 8 + 5], CL[q * 8 + 6]]), q);
    }
  if (!L.length) for (let q = 0; q < CL.length / 8; q++) if (CL[q * 8 + 3] === slot) L.push(q);
  const memo = new Map();
  return (p, n) => {
    const k0 = key(p, n);
    const e = exact.get(k0);
    if (e !== undefined) return e;
    let b = memo.get(k0);
    if (b !== undefined) return b;
    let bd = 1e9;
    b = L[0] || 0;
    for (const q of L) {
      const o = q * 8,
        dx = CL[o] - p[0],
        dy = CL[o + 1] - p[1],
        dz = CL[o + 2] - p[2],
        d = dx * dx + dy * dy + dz * dz + 1.2 * (1 - (CL[o + 4] * n[0] + CL[o + 5] * n[1] + CL[o + 6] * n[2]));
      if (d < bd) {
        bd = d;
        b = q;
      }
    }
    memo.set(k0, b);
    return b;
  };
}

const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const mul3 = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];

export function needleColor(cfg, tone, scorch, rnd, seed, brown) {
  let c = mix3(cfg.leaf, cfg.leaf2, clamp(tone * 0.8 + (rnd - 0.5) * 0.6));
  c = mul3(c, mix3([0.9, 0.97, 1.08], [1.1, 1.03, 0.92], seed));
  c = mix3(c, [0.085, 0.058, 0.032], Math.min(scorch * 0.8 * clamp(rnd + 0.2), 0.9));
  const dry = mix3([0.06, 0.042, 0.03], [0.052, 0.044, 0.037], (seed * 7.3) % 1);
  c = mix3(c, dry, sstep(0.25, 0.85, brown));
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return mix3([l, l, l], c, cfg.sat ?? 1);
}

export function buildTree(R, t, env, o = {}) {
  const { rec, M, S } = R,
    T = rec.T,
    X = xform(t, M),
    sun = norm(env.sun);
  const F = growFoliage(rec, t, M, o.grow, env.kept);
  const axis = (y) => {
    const a = M.axis[clamp(Math.round((y / X.sy) * 10), 0, 10)];
    return a;
  };
  const rel = (p) => {
    const a = axis(p[1]);
    return [(p[0] / X.sx - a[0]) * t.wid, (p[2] / X.sx - a[1]) * t.wid];
  };
  const lo = [-1, -0.5, -1],
    hi = [1, t.h, 1];
  for (const q of F.tufts)
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], q.p[i] - 0.5);
      hi[i] = Math.max(hi[i], q.p[i] + 0.5);
    }
  const V = new Volume(lo, hi, o.cell || 0.07),
    dens = o.dens ?? 2.5;
  for (const q of F.tufts) {
    const area = q.L * q.W * (q.kind === 2 ? 1.2 : 1.0) * dens * (q.brown > 0.6 ? 0.6 : 1);
    for (const u of [0.25, 0.6]) {
      const c = mad(q.p, q.d, q.L * u);
      V.ball(c[0], c[1], c[2], Math.max(q.W * 1.1, q.L * 0.3), area * (u < 0.5 ? 0.6 : 0.4));
    }
  }
  for (const l of T.limbs) {
    if (l.lvl > 1 && l.rad[0] * X.sy < 0.03) continue;
    for (let i = 0; i < l.pts.length - 1; i++) {
      const a = X.p(l.pts[i]),
        b = X.p(l.pts[i + 1]),
        r = l.rad[i] * X.sy,
        n = Math.ceil(dist(a, b) / 0.08);
      for (let k = 0; k < n; k++) {
        const p = lerp3(a, b, k / n);
        V.ball(p[0], p[1], p[2], Math.max(r * 1.3, 0.06), 2 * r * 0.08 * 3);
      }
    }
  }
  const fan = sunFan(sun, o.soft ?? 0.04),
    fan3 = [sun, fan[1], fan[3]],
    g3 = [0, 0, 0];
  const findL = probeFinder(env.CL, t.slot, true),
    findW = probeFinder(env.CL, t.slot, false);
  const scorch = t.burnt ? 0.9 : 0.08;
  for (const q of F.tufts) {
    const c1 = mad(q.p, q.d, q.L * 0.75),
      c0 = mad(q.p, q.d, q.L * 0.2);
    q.s1 = sunVis(V, mad(c1, sun, 0.05), fan3, 0.05, 6);
    q.s0 = sunVis(V, c0, fan3, 0.05, 6);
    q.sky = skyVis(V, mad(q.p, q.d, q.L * 0.5), g3, 0.08, 2.0);
    q.sd = norm(g3);
  }
  const broad = (get) => {
    const cs = o.broad || 1.2,
      acc = new Map(),
      kk = (x, y, z) => (x + 64) * 16384 + (y + 64) * 128 + z + 64;
    for (const q of F.tufts) {
      const k = kk(Math.floor(q.p[0] / cs), Math.floor(q.p[1] / cs), Math.floor(q.p[2] / cs));
      const a = acc.get(k) || acc.set(k, [0, 0]).get(k);
      a[0] += get(q);
      a[1]++;
    }
    const memo = new Map();
    return (q) => {
      const x = Math.floor(q.p[0] / cs),
        y = Math.floor(q.p[1] / cs),
        z = Math.floor(q.p[2] / cs),
        k = kk(x, y, z);
      let m = memo.get(k);
      if (m !== undefined) return m;
      let s = 0,
        n = 0;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (let l = -1; l <= 1; l++) {
            const a = acc.get(kk(x + i, y + j, z + l));
            if (a) {
              const w = i || j || l ? 0.5 : 1;
              s += a[0] * w;
              n += a[1] * w;
            }
          }
      memo.set(k, (m = s / Math.max(n, 1e-6)));
      return m;
    };
  };
  const bs = broad((q) => (q.s0 + q.s1) / 2),
    bk = broad((q) => q.sky);
  const I = new Float32Array((F.tufts.length + F.far.length) * IS),
    kv = o.spray ?? 0.5;
  F.tufts.forEach((q, i) => {
    const rl = rel(q.p),
      col0 = needleColor(env.cfg, t.tint, scorch, q.tone, q.seed, q.brown),
      m = bs(q),
      mk = bk(q);
    const sv_ = vn3(q.p[0] * 1.8 + T.seed, q.p[1] * 2.6, q.p[2] * 1.8, 21) - 0.5,
      sh_ = vn3(q.p[0] * 1.8, q.p[1] * 2.6 + T.seed, q.p[2] * 1.8, 22) - 0.5;
    const col = [
      col0[0] * (1 + kv * sv_ + kv * 0.3 * sh_),
      col0[1] * (1 + kv * sv_),
      col0[2] * (1 + kv * sv_ - kv * 0.3 * sh_),
    ];
    const n = norm(comb(q.n, 1, q.sd, o.sdMix ?? 0.1));
    const pr = q.v >= 0 && env.probeOf ? env.probeOf(q.v) : findL(q.p, q.n);
    const f1 = clamp((q.s1 - m) / (m + 0.25), -1, 1),
      f0 = clamp((q.s0 - m) / (m + 0.25), -1, 1),
      fa = clamp((q.sky - mk) / (mk + 0.15), -1, 1);
    q.row = [
      q.p[0],
      q.p[1],
      q.p[2],
      q.L,
      q.d[0],
      q.d[1],
      q.d[2],
      q.W,
      col[0],
      col[1],
      col[2],
      q.tpl,
      n[0],
      n[1],
      n[2],
      pr,
      f1,
      f0,
      fa,
      q.ao0,
      rl[0],
      rl[1],
      q.sun0,
      q.brown,
      q.rank,
      q.g,
      t.slot,
      q.roll,
      q.ao1,
      q.kind,
      q.s1,
      q.sky,
    ];
  });
  const CR = new Float32Array((F.tufts.length + F.far.length) * CS),
    ck = o.carry ?? 0.7;
  F.groups.forEach((G, gi) => {
    const L = F.tufts.slice(G.t0, G.t0 + G.n);
    G.tab = steady(L, sun, L[0].rank * G.n, ck);
    L.forEach((q, j) => {
      const i = G.t0 + j;
      I.set(q.row, i * IS);
      CR.set(q.carry, i * CS);
      CR[i * CS + 7] = q.carry[7] - q.row[28];
    });
  });
  F.far.forEach((B, j) => {
    const A = new Float64Array(IS);
    let W = 0,
      best = B.list[0];
    for (const q of B.list) {
      const w = q.L * q.W * Math.pow(0.1 + q.sky, 1.5);
      W += w;
      for (let k = 0; k < IS; k++) A[k] += q.row[k] * w;
      if (dist(q.p, B.c) < dist(best.p, B.c)) best = q;
    }
    const row = Array.from(A, (v) => v / W),
      n = norm([row[12], row[13], row[14]]),
      p = [B.c[0], B.c[1] - B.ry, B.c[2]],
      rl = rel(p);
    row.splice(0, 8, p[0], p[1], p[2], B.ry * 2 * B.fill, 0, 1, 0, B.rx * B.fill);
    row[3] = B.ry * 2 * Math.sqrt(B.fill);
    row[1] = B.c[1] - row[3] / 2;
    row[7] = B.rx * Math.sqrt(B.fill);
    row[11] = B.tpl;
    row.splice(12, 4, n[0], n[1], n[2], best.row[15]);
    row[20] = rl[0];
    row[21] = rl[1];
    row.splice(24, 4, 0, F.groups.length, t.slot, B.roll);
    row[29] = 3;
    I.set(row, (F.tufts.length + j) * IS);
    CR.set([row[8], row[9], row[10], row[22], row[16], row[17], row[18], 0], (F.tufts.length + j) * CS);
  });
  for (const q of F.tufts) q.row = null;
  const grip = (p) => {
    const y = p[1] / X.sy;
    if (y >= 0.07) return p;
    const k = Math.min(1, Math.hypot(p[0], p[2]) / X.sx / 0.07) * Math.min(1, (0.07 - y) / 0.06);
    return [p[0], p[1] + clamp(env.ground(t.x + p[0], t.z + p[2]) - t.y - 0.1, -1.2, 1.2) * k, p[2]];
  };
  const fan1 = fan3;
  const C = {
    T,
    X,
    t,
    skin: rec.skin,
    bark: env.bark,
    relief: o.relief ?? 1,
    nk: o.nk,
    grip,
    rel,
    probe: findW,
    aoAt: (p, l) => {
      const q = X.inv(p);
      return T.woodAO2(q[0], q[1], q[2]) * (l.twigNew ? 0.8 : 1);
    },
    sunAt: (p, n, r) => {
      const q = X.inv(p),
        s0_ = rec.sunThrough(T, q[0] + n[0] * 0.02, q[1], q[2] + n[2] * 0.02);
      if (!F.tufts.length || o.shadow === false) return s0_;
      return mix(
        s0_,
        Math.min(s0_ * 1.2, sunVis(V, mad(p, n, 0.04), fan1, 0.05, 7) * (o.woodSun ?? 0.8)),
        o.woodShadow ?? 0.35,
      );
    },
  };
  const limbs = (T.order || T.limbs).slice();
  const trunkR = (y) => {
    const tr = T.trunk;
    for (let i = 1; i < tr.pts.length; i++) if (tr.pts[i][1] >= y) return tr.rad[i] * X.sy;
    return 0.02;
  };
  for (const l of limbs)
    if (!l.root && !l.rootlet && !l.splinterShard) {
      const a = T.axis ? T.axis(l.pts[0][1]) : null;
      l.parentR =
        a && Math.hypot(a[0] - l.pts[0][0], a[2] - l.pts[0][2]) < 0.01 ? trunkR(l.pts[0][1]) : l.rad[0] * X.sy * 1.4;
    }
  F.twigs.forEach((w, i) =>
    limbs.push({
      pts: w.pts.map(X.inv),
      rad: w.pts.map((_, k) => mix(w.r0, w.r1, k / (w.pts.length - 1)) / X.sy),
      lvl: 3,
      cap: 'point',
      id: 5000 + i,
      r: 0.4,
      twigNew: true,
    }),
  );
  (o.dead === 0 ? [] : growDead(rec, t, M)).forEach((w, i) =>
    limbs.push({
      pts: w.pts.map(X.inv),
      rad: w.pts.map((_, k) => mix(w.r0, w.r1, k / (w.pts.length - 1)) / X.sy),
      lvl: 3,
      cap: 'point',
      id: 9000 + i,
      r: w.src.r,
      dead: true,
      twigNew: true,
      src: w.src,
    }),
  );
  const surfs = limbs.map((l) => limbSurface(C, l)).filter((S) => S.L > 0.01);
  const wood = [],
    werr = [];
  for (let lev = 0; lev < WLEV.length; lev++) {
    werr.push(lev ? Math.max(woodError(C, surfs, lev), werr[lev - 1] * 1.3 + 0.002) : 0);
    if (o.levels && !o.levels.includes(lev)) {
      wood.push(null);
      continue;
    }
    const m = new WMesh();
    for (const S of surfs) tube(m, C, S, lev);
    if (lev < 3)
      for (const c of rec.cones) {
        const p = X.p(c.p);
        cone(
          m,
          C,
          p,
          X.d(c.d),
          c.L * X.sy,
          c.age,
          c.ao,
          o.shadow === false ? c.sun : mix(c.sun, sunVis(V, p, fan1, 0.1, 7), 0.6),
          lev,
        );
      }
    wood.push({ V: m.V.slice(0, m.nv * WS), I: m.I.slice(0, m.ni) });
  }
  return {
    I,
    CR,
    n: F.tufts.length,
    nf: F.far.length,
    groups: F.groups.map((g) => ({ c: g.c, r: g.r, t0: g.t0, n: g.n, tab: g.tab })),
    wood,
    werr,
    radius: M.radius * X.sx,
  };
}
