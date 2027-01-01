import { rng, gauss, clamp, sat, ss, mix, fbm, ih } from './noise.js';
import { Grower, culm, TAU } from './meadowgrow.js';
import {
  CELL,
  FW,
  LT,
  pack,
  bez,
  profile,
  M_LEAF,
  M_BROAD,
  M_THATCH,
  M_GLUME,
  M_BRONZE,
  M_RUSSET,
  M_YOUNG,
  M_HEAD,
} from './swardfmt.js';
import { TAUMAX } from './optics.js';
import { CLUMP_G, TUNE } from './compose.js';

export const HERO_SCALE = 2;
export const HERO_OFF = 1.05;
export const HERO_N = 96;

const KINDS = {
  oat: {
    kind: 'oat',
    hl: 0.22,
    tilt: 0.1,
    bend: 0.4,
    age: 0.12,
    hage: 0.1,
    leaf: 0.25,
    w: 0.0011,
    kink: 0,
    sl: 0.024,
    sw: 0.0017,
    open: 0.44,
    droop: 0.35,
  },
  spike: { kind: 'spike', hl: 0.09, tilt: 0.1, bend: 0.25, age: 0.12, hage: 0.1, leaf: 0.2, w: 0.001, sw: 0.0028 },
  russet: {
    kind: 'spike',
    russet: 1,
    hl: 0.1,
    tilt: 0.08,
    bend: 0.2,
    age: 0.1,
    hage: 0.1,
    leaf: 0.2,
    w: 0.0011,
    sw: 0.0028,
  },
  bent: {
    kind: 'bent',
    hl: 0.15,
    tilt: 0.14,
    bend: 0.4,
    age: 0.08,
    hage: 0.05,
    w: 0.0009,
    sl: 0.013,
    sw: 0.0015,
    open: 0.45,
    mat: M_BRONZE,
  },
  cock: { kind: 'cock', hl: 0.1, tilt: 0.1, bend: 0.25, age: 0.1, hage: 0.05, leaf: 0.3, w: 0.0013, mat: M_YOUNG },
};

const RIPE = { ripe: [0.75, 0.17, 0.08], mixed: [0.55, 0.32, 0.13], green: [0.3, 0.6, 0.1], purple: [0.35, 0.2, 0.45] };

export function growHeroes(comp, env) {
  const { ground, cover, stand, sun, seed = 1, amount = 1, reach = 17 } = env;
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / hl,
    sz = sun[2] / hl,
    rise = sun[1] / hl;
  const out = { grids: [], W: null, L: null, n: 0 };
  const all = [];
  comp.shots.forEach((sh, si) => {
    const R = rng(seed * 31 + si * 977 + 5),
      G = new Grower(seed + 77 + si * 13),
      o = sh.o,
      cam = sh.cam;
    const span = HERO_N * CELL;
    const fl = Math.hypot(o.f[0], o.f[2]),
      cx = cam[0] + (o.f[0] / fl) * span * 0.45,
      cz = cam[2] + (o.f[2] / fl) * span * 0.45;
    const i0 = Math.floor((cx - span / 2) / CELL),
      j0 = Math.floor((cz - span / 2) / CELL);
    const c = {};
    const look = (x, z) => {
      const s = stand(x, z);
      return comp.sample(x, z, s.dBuilt, s.dRock, c, s.dPath ?? 50);
    };
    const dist = (x, z) => Math.hypot(x - cam[0], z - cam[2]);
    const ok = (x, z) => {
      const i = Math.floor(x / CELL) - i0,
        j = Math.floor(z / CELL) - j0;
      if (i < 1 || j < 1 || i >= HERO_N - 1 || j >= HERO_N - 1) return false;
      if (cover(x, z) < 0.6) return false;
      return !(comp.S.keep && comp.S.keep('grass', x, z) < 0.7);
    };
    const seen = (x, z, top) => o.sees([x, ground(x, z) + top * 0.6, z], 0.7, reach + 5);
    const capAt = (x, z) => Math.min(comp.capAt(x, z), sh.sight ? sh.sight(x, z) * 1.1 : 99);
    const ripeMat = (w) => {
      const r = R();
      return r < w[0] ? M_GLUME : r < w[0] + w[1] ? M_YOUNG : M_RUSSET;
    };
    const plant = (x, z, az, len, kind, dry, tone, grp, g = {}) => {
      const K = KINDS[kind] || KINDS.oat,
        d = dist(x, z);
      const cap = capAt(x, z) * 1.05;
      if (len > cap) {
        if (cap < 0.45 || cap < len * 0.6) return;
        len = cap;
      }
      len = Math.min(len, 1.1);
      if (len < 0.2) return;
      G.base = [x, z];
      G.grp = grp;
      const rich = ss(17, 8, d),
        wk = 1 + 0.5 * ss(7, 17, d);
      const w = RIPE[g.ripe] || RIPE.mixed;
      let mat = K.mat,
        mat2,
        mix2 = 0;
      if (K.kind === 'oat' || K.kind === 'cock') {
        mat = g.mat && R() < 0.75 ? g.mat : ripeMat(w);
        mat2 = mat === M_GLUME ? M_YOUNG : M_GLUME;
        mix2 = mat === M_GLUME ? 0.1 + 0.15 * R() : 0.25 + 0.3 * R();
      } else if (K.kind === 'bent') {
        mat =
          g.mat === M_RUSSET || (g.mat === undefined && R() < w[2]) ? M_RUSSET : g.mat === M_GLUME ? M_GLUME : M_BRONZE;
      } else if (K.kind === 'spike' && !K.russet && g.mat === M_YOUNG) mat = M_YOUNG;
      const size = (g.size ?? 1) * (0.75 + 0.5 * R());
      const young = mat === M_YOUNG;
      culm(G, x, 0, z, az, len, {
        ...K,
        kink: 0,
        mat,
        mat2,
        mix2,
        tilt: Math.min(0.3, K.tilt * (g.tilt ?? 1) * (0.5 + R())),
        bend: Math.min(0.7, K.bend * (g.bend ?? 1) * (0.6 + 0.9 * R()) * (young ? 0.7 : 1)),
        hl: K.hl * clamp(len / 0.85, 0.7, 1.25) * size,
        sl: K.sl && K.sl * (0.85 + 0.3 * R()),
        open: K.open && K.open * (g.open ?? 1) * (0.7 + 0.6 * R()) * (young ? 0.8 : 1),
        droop: (K.droop ?? 0.5) * (0.4 + 1.2 * R()),
        side: 0.3 + 0.6 * R(),
        pw: 1.6 + 1.2 * R(),
        age: (dry - 0.5) * 0.6 + K.age + (g.age ?? 0) + (R() - 0.5) * 0.15,
        tone,
        rich: rich > 0.25 ? rich : 0,
        wk,
        lw: 0.0022,
      });
    };
    const group = (x, z, r, n, top, s, o_ = {}) => {
      const kinds = o_.kind ? [o_.kind] : s.kinds || ['spike'],
        k0 = kinds[(R() * kinds.length) | 0];
      const ripe = o_.ripe || s.ripe || 'mixed',
        w = RIPE[ripe] || RIPE.mixed;
      const own = R() * TAU,
        ll = Math.hypot(s.fx, s.fz);
      const ga = Math.atan2(
        Math.sin(own) + s.fz * 1.5 + comp.wind[1] * 0.3,
        Math.cos(own) + s.fx * 1.5 + comp.wind[0] * 0.3,
      );
      const g = {
        ripe,
        mat: ripeMat(w),
        size: 0.8 + 0.45 * R(),
        tilt: 0.6 + 0.8 * R(),
        bend: 0.7 + 0.7 * R(),
        open: 0.8 + 0.4 * R(),
        age: (R() - 0.5) * 0.2,
      };
      const gt = Math.max(s.tone, 1) * (1.0 + 0.12 * R());
      for (let i = 0; i < n; i++) {
        const a = R() * TAU,
          q = Math.pow(R(), 0.7) * r,
          px = x + Math.cos(a) * q,
          pz = z + Math.sin(a) * q;
        if (!ok(px, pz)) continue;
        const habit = R();
        let az = Math.atan2(Math.sin(ga) + Math.sin(a) * 0.6, Math.cos(ga) + Math.cos(a) * 0.6) + gauss(R) * 0.5,
          tl = g.tilt * (0.8 + (0.6 * q) / r),
          bd = g.bend;
        if (habit < 0.3) {
          tl = 0.3;
          bd *= 0.5;
        } else if (habit < 0.55) {
          az = ga + (R() < 0.5 ? 1 : -1) * (1.6 + 1.4 * R());
          tl = 1.8;
          bd *= 0.8;
        }
        plant(
          px,
          pz,
          az,
          top * (0.7 + 0.4 * R()) * (1.05 - (0.2 * q) / r),
          R() < 0.85 ? k0 : kinds[(R() * kinds.length) | 0],
          s.dry,
          gt,
          (R() * 255) | 0,
          { ...g, tilt: tl, bend: bd },
        );
      }
    };
    const leaves = (x, z, r, h, s, o_ = {}) => {
      const d = dist(x, z);
      const dry = s.dry,
        tone = s.tone;
      const cap = Math.min(s.cap, capAt(x, z));
      h = Math.min(h, cap * 0.9);
      if (h < 0.14) return;
      const far = ss(8, 15, d),
        nL = Math.round((o_.leaves ?? 200) * (r / 0.35) ** 1.1 * (1 - 0.6 * far) * amount);
      const lock = 8,
        nl = Math.round(nL / lock),
        wk = 1 + 0.5 * far;
      const ll = Math.hypot(s.fx, s.fz),
        own = o_.az ?? (ll > 0.05 ? Math.atan2(s.fz, s.fx) : R() * TAU);
      const up = o_.up ?? Math.max(s.up, 0.3),
        lean = clamp(ll * 1.6, 0.1, 1) * (1 - up * 0.7);
      const broad = o_.broad ?? sh.C.broad ?? 0.08;
      for (let l = 0; l < nl; l++) {
        const la = R() * TAU,
          rr = Math.sqrt(R()),
          lx = x + Math.cos(la) * rr * r * 0.8,
          lz = z + Math.sin(la) * rr * r * 0.8;
        const az0 =
          Math.atan2(Math.sin(la) + Math.sin(own) * lean * 0.8, Math.cos(la) + Math.cos(own) * lean * 0.8) +
          gauss(R) * 0.9;
        const isB = R() < broad,
          lu = R() < 0.25 + 0.4 * up ? 1 : 0.1;
        const len0 = h * (lu > 0.5 ? 1.05 : 1.2) * (1.1 - 0.25 * rr) * (0.8 + 0.4 * R());
        const tilt0 = mix(0.15 + 0.4 * rr, 0.03 + 0.15 * rr, lu) * (0.6 + 0.8 * R());
        const bend0 = mix(1.3, 0.4, lu) * (0.7 + 0.6 * R()) + (isB ? 0.5 : 0);
        const pick = R(),
          dead = !isB && pick < 0.14,
          fresh = pick > 0.72;
        const a0 = dead ? 0.25 + 0.1 * R() : dry - 0.5 + (fresh ? -0.16 : (R() - 0.5) * 0.2) - (isB ? 0.06 : 0),
          t0 = tone * (0.9 + 0.2 * R());
        const w0 = (isB ? 0.0032 + 0.001 * R() : 0.0022 * (0.7 + 0.6 * R())) * wk;
        G.grp = (R() * 255) | 0;
        const cnt = isB ? 4 : lock;
        for (let i = 0; i < cnt; i++) {
          const px = lx + gauss(R) * 0.03,
            pz = lz + gauss(R) * 0.03;
          G.base = [px, pz];
          G.add(
            G.line(
              px,
              -0.01,
              pz,
              az0 + gauss(R) * (isB ? 0.9 : 0.35),
              Math.max(0.02, tilt0 + gauss(R) * 0.1 + (dead ? 0.25 : 0)),
              bend0 * (0.8 + 0.4 * R()),
              Math.min(0.48, len0 * (0.7 + 0.5 * R()) * (fresh ? 0.88 : 1) * (dead ? 0.8 : 1)),
              gauss(R) * 0.5,
              dead && R() < 0.3 ? 0.8 : 0,
              4,
              1.1 + 0.8 * R(),
            ),
            w0 * (0.8 + 0.4 * R()),
            {
              mat: isB ? M_BROAD : M_LEAF,
              age: a0 + (R() - 0.5) * 0.08,
              burn: fresh ? 0 : R() * R() * 0.5,
              tone: t0 * (0.93 + 0.14 * R()),
              flex: 0.9,
            },
          );
        }
      }
    };
    for (const H of sh.heroes) {
      const s = { ...look(H.p[0], H.p[1]) };
      if (!ok(H.p[0], H.p[1])) continue;
      leaves(H.p[0], H.p[1], H.r, Math.min(0.36, H.h * 0.32), s, { leaves: 220 });
      group(H.p[0], H.p[1], H.r * 0.9, Math.round(H.n * amount), H.h, s, { kind: H.kind, ripe: H.ripe });
    }
    const g0 = Math.floor((i0 * CELL) / CLUMP_G),
      g1 = Math.floor((i0 * CELL + span) / CLUMP_G),
      h0 = Math.floor((j0 * CELL) / CLUMP_G),
      h1 = Math.floor((j0 * CELL + span) / CLUMP_G);
    const leafy = (sh.C.leafy ?? 1) * TUNE.clump;
    for (let j = h0; j <= h1; j++)
      for (let i = g0; i <= g1; i++) {
        const C = sh.clumps.get(i, j),
          x = C.x,
          z = C.z,
          d = dist(x, z);
        const r0 = ih(i, j, 901 + si),
          r1 = ih(i, j, 911 + si),
          r2 = ih(i, j, 921 + si);
        if (!C.on || d > reach + 2 || d < 3 || !seen(x, z, 0.6) || !ok(x, z)) continue;
        const body = stand(x, z).h;
        const s = { ...look(x, z) };
        if (s.w < 0.5) continue;
        const fade = ss(reach + 2, reach - 5, d);
        const drift = ss(0.1, 0.6, fbm(x / 2.6, z / 2.6, 2, 401 + si));
        const pc = s.heads * 1.1 * drift * fade * (1 - s.lodge);
        const pl =
          ss(0.16, 0.32, body || s.h) * (1 - 0.8 * s.calm) * (1 - s.yard) * ss(15, 10, d) * (1 - s.lodge) * leafy;
        const r = Math.min(0.6, C.r * 0.6);
        if (r1 < pl) leaves(x, z, r, (body || s.h) * (0.95 + 0.15 * r2), s, { leaves: 130, az: C.az, up: C.up });
        if (r0 < pc) {
          const b = body || s.h,
            top = Math.min(1.1, Math.max(b * 1.6, mix(b * 1.8, s.top, 0.75)) * (0.8 + 0.3 * r2));
          group(x, z, r * 0.8, Math.round((4 + r2 * 8 * (0.5 + s.heads)) * amount), top, s);
        }
      }
    for (let i = 0; i < (sh.C.strays ?? 160) * amount; i++) {
      const x = i0 * CELL + R() * span,
        z = j0 * CELL + R() * span,
        d = dist(x, z);
      if (d > reach || d < 3 || !seen(x, z, 0.5)) continue;
      const s = look(x, z);
      if (s.w < 0.5 || R() > 0.1 + s.heads || s.yard > 0.3 || s.calm > 0.7) continue;
      if (ok(x, z))
        plant(
          x,
          z,
          R() * TAU,
          Math.max(0.35, s.h * (1.7 + 0.7 * R())),
          (s.kinds || ['spike'])[(R() * (s.kinds || [0]).length) | 0],
          s.dry,
          s.tone,
          (R() * 255) | 0,
          { ripe: s.ripe, tilt: 1.2 },
        );
    }
    for (const f of G.F) {
      f.si = si;
      all.push(f);
    }
    out.grids.push({ i0, j0, n: HERO_N, tab: new Uint32Array(HERO_N * HERO_N * 2) });
  });
  const buckets = new Map();
  for (const f of all) {
    const g = out.grids[f.si],
      i = clamp(Math.floor(f.base[0] / CELL) - g.i0, 0, HERO_N - 1),
      j = clamp(Math.floor(f.base[1] / CELL) - g.j0, 0, HERO_N - 1);
    const key = f.si * 65536 + j * HERO_N + i;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = []));
    b.push(f);
  }
  const n = all.length,
    W = (out.W = new Uint32Array(Math.max(1, n) * FW)),
    L = (out.L = new Uint32Array(Math.max(1, n)));
  out.n = n;
  const q8 = (v) => (sat(v) * 255 + 0.5) | 0,
    p = [0, 0, 0],
    tmp = { p: new Float32Array(12), sky: [0, 0, 0], rank: 0 };
  const VC = 0.1,
    VY = 0.1,
    VN = Math.ceil((HERO_N * CELL) / VC),
    VL = 14;
  for (const g of out.grids) {
    g.x0 = g.i0 * CELL;
    g.z0 = g.j0 * CELL;
    g.D = new Float32Array(VN * VN * VL);
  }
  const vox = (g, x, y, z) => {
    const i = ((x - g.x0) / VC) | 0,
      j = ((z - g.z0) / VC) | 0,
      k = Math.max(0, (y / VY) | 0);
    return i < 0 || j < 0 || i >= VN || j >= VN || k >= VL ? -1 : (k * VN + j) * VN + i;
  };
  for (const f of all) {
    const g = out.grids[f.si],
      P = f.p,
      len = Math.hypot(P[9] - P[0], P[10] - P[1], P[11] - P[2]) + 0.01,
      ns = Math.max(1, Math.ceil(len / 0.08));
    for (let s = 0; s < ns; s++) {
      const t = (s + 0.5) / ns;
      bez(P, 0, t, p);
      const v = vox(g, p[0], p[1], p[2]);
      if (v >= 0) g.D[v] += ((len / ns) * 2 * f.w * profile(f.mat, t) * 0.5 * 2.0) / (VC * VC * VY);
    }
  }
  const cache = new Map(),
    CS = 0.25;
  const topAt = (x, z) => {
    const i = Math.floor(x / CS),
      j = Math.floor(z / CS),
      k = (i + 8192) * 16384 + j + 8192;
    let v = cache.get(k);
    if (v === undefined) {
      const qx = (i + 0.5) * CS,
        qz = (j + 0.5) * CS;
      v = stand(qx, qz).h * sat(cover(qx, qz) * 1.5);
      cache.set(k, v);
    }
    return v;
  };
  const dens = (g, x, y, z) => {
    const v = vox(g, x, y, z);
    return v < 0 ? 0 : g.D[v];
  };
  let at = 0;
  for (const [key, b] of buckets) {
    const g = out.grids[key >> 16],
      ci = key & 65535,
      ox = (g.i0 + (ci % HERO_N)) * CELL,
      oz = (g.j0 + ((ci / HERO_N) | 0)) * CELL;
    g.tab[ci * 2] = at;
    g.tab[ci * 2 + 1] = b.length;
    for (const f of b) {
      let w = 0;
      const own = topAt(f.base[0], f.base[1]);
      for (let s = 0; s < 3; s++) {
        bez(f.p, 0, LT[s], p);
        let tau = 0;
        for (let k = 0; k < 10; k++) {
          const t = 0.08 + k * 0.12,
            y = p[1] + t * rise,
            qx = p[0] + sx * t,
            qz = p[2] + sz * t,
            H = topAt(qx, qz) * 1.15,
            ds = 0.12 / hl;
          if (y < H) tau += ds * 5.0 * ss(H, H * 0.6, y);
          tau += ds * dens(g, qx, y, qz);
        }
        let up = 0;
        for (let y = p[1] + 0.1; y < VL * VY; y += VY) up += dens(g, p[0], y, p[2]) * VY;
        const rel = p[1] / Math.max(own, 0.1);
        tmp.sky[s] = clamp((0.25 + 0.75 * ss(0.0, 1.3, rel)) * Math.exp(-up * 0.8), 0.15, 1);
        w |= q8(tau / TAUMAX) << (8 * s);
      }
      L[at] = (w | (q8(0.5) << 24)) >>> 0;
      const rx = f.p[0] - ox,
        ry = f.p[1],
        rz = f.p[2] - oz;
      for (let i = 0; i < 12; i += 3) {
        tmp.p[i] = rx + HERO_OFF + (f.p[i] - f.p[0]) / HERO_SCALE;
        tmp.p[i + 1] = f.p[i + 1] / HERO_SCALE;
        tmp.p[i + 2] = rz + HERO_OFF + (f.p[i + 2] - f.p[2]) / HERO_SCALE;
      }
      tmp.w = f.w;
      tmp.mat = f.mat;
      tmp.age = f.age;
      tmp.tone = f.tone;
      tmp.roll = f.roll;
      tmp.twist = f.twist;
      tmp.burn = f.burn;
      tmp.flex = f.flex;
      tmp.rank = f.grp / 255;
      pack(W, at * FW, tmp);
      at++;
    }
  }
  for (const g of out.grids) delete g.D;
  return out;
}
