import {
  TAU,
  clamp,
  sat,
  lerp,
  sstep,
  mix3,
  rng,
  nrm,
  add,
  sub,
  mad,
  cross,
  nv,
  lerp3,
  spin,
  makeNoise,
  Fibers,
  MeshB,
  M_WOOD,
  M_SNOW,
  M_GRASS,
  K_SNOW,
  K_BARK,
  K_BIRCH,
  K_THATCH,
} from '../cover/util.js';
import { tube, mound, curve, at as pAt, tan as pTan } from '../cover/grow.js';
import { growClump } from '../cover/thicket.js';
import { buildLibrary, SW } from '../cover/lib.js';
import { at, loc, huntB, inLane, BRUSH, LOGS, CORE, inGap, RX, RZ } from './plan.js';

const WHITE = [0.9, 0.92, 0.95];

function ridge(M, P, rr, load, N, K = 8) {
  const base = M.n,
    n = P.length;
  for (let i = 0; i < n; i++) {
    const t = nv(sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]));
    const s = nrm(-t[2], 0, t[0]);
    let up = cross(s, t);
    if (up[1] < 0) up = up.map((v) => -v);
    const p = P[i],
      r = rr[i],
      w = load(i / (n - 1), p);
    const lump = 0.85 + 0.35 * N.simplex2(p[0] * 1.7 + 3, p[2] * 1.7 + p[1]);
    const hh = Math.max(0.002, r * 0.75 * w * lump),
      ww = r * (0.55 + 0.5 * sat(w * 1.3));
    const off = N.simplex2(p[0] * 0.9, 11) * 0.15 * r;
    for (let k = 0; k <= K; k++) {
      const an = lerp(-1.95, 1.95, k / K),
        cx = Math.sin(an),
        cy = Math.cos(an);
      const q = add(mad(p, s, cx * ww + off), mad([0, 0, 0], up, r * (w > 0.05 ? 0.62 : 0.3) + cy * hh));
      const vi = M.vert(
        q,
        nv([s[0] * cx + up[0] * cy, up[1] * cy + 0.35, s[2] * cx + up[2] * cy]),
        0.5,
        0.5,
        WHITE,
        0.85 + 0.15 * sat(cy),
        K_SNOW,
        1,
        1,
      );
      M.v[vi * 16 + 15] = 1;
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < K; k++) {
      const q = base + i * (K + 1) + k;
      M.quad(q, q + 1, q + K + 2, q + K + 1);
    }
}

function lump(M, c, rx, ry, rz, rot, N, seg = 8, ring = 5, ao = 1) {
  const base = M.n,
    cs = Math.cos(rot),
    sn = Math.sin(rot);
  for (let j = 0; j <= ring; j++) {
    const th = lerp(0, 2.3, j / ring),
      st = Math.sin(th),
      ct = Math.cos(th);
    for (let i = 0; i <= seg; i++) {
      const a = ((i % seg) / seg) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const w = 1 + 0.22 * N.simplex3(c[0] * 3 + ca * st, c[1] * 3 + ct, c[2] * 3 + sa * st);
      const lx = ca * st * rx * w,
        lz = sa * st * rz * w,
        ly = ct * ry * w * (ct < 0 ? 0.6 : 1);
      const n = nv([(ca * st) / rx, ct / ry + 0.4 / ry, (sa * st) / rz]);
      const vi = M.vert(
        [c[0] + cs * lx - sn * lz, c[1] + ly, c[2] + sn * lx + cs * lz],
        [cs * n[0] - sn * n[2], n[1], sn * n[0] + cs * n[2]],
        0.5,
        0.5,
        WHITE,
        ao * (0.7 + 0.3 * sat(ct + 0.5)),
        K_SNOW,
        1,
        1,
      );
      M.v[vi * 16 + 15] = 1;
    }
  }
  for (let j = 0; j < ring; j++)
    for (let i = 0; i < seg; i++) {
      const q = base + j * (seg + 1) + i;
      M.quad(q, q + 1, q + seg + 2, q + seg + 1);
    }
}

function fallen(R, kind) {
  const M = new MeshB(),
    F = new Fibers(600),
    N = makeNoise((R() * 1e6) | 0);
  const L = kind ? 6.5 : 7.5,
    r0 = kind ? 0.24 : 0.25,
    n = 22,
    P = [],
    rr = [];
  const bark = kind ? [0.5, 0.48, 0.45] : [0.6, 0.58, 0.55];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      r = r0 * (1 - (kind ? 0.35 : 0.62) * t);
    const y = kind
      ? r * 0.55 + 0.08 * Math.sin(t * 3.1) - 0.1 * sstep(0.7, 1, t)
      : lerp(0.75, 0.0, Math.pow(t, 0.85)) + 0.06 * Math.sin(t * 5);
    P.push([-L / 2 + L * t, y, 0.18 * Math.sin(t * 3.3 + kind) + 0.05 * N.simplex2(t * 6, 1)]);
    rr.push(r);
  }
  const aoF = (p, nn) => lerp(0.55, 1, sat(0.45 + nn[1] * 0.5 + p[1] * 0.4));
  tube(M, R, P, rr, { sides: 14, c: bark, kind: K_BIRCH, rough: 0.07, jag: 1.6, cap: true, snow: 0.35, ao: aoF });
  ridge(M, P, rr, (t, p) => sat(0.75 + 0.7 * N.simplex2(p[0] * 0.8, 5)) * sstep(0, 0.06, t) * sstep(1, 0.93, t), N);
  if (!kind) {
    const S = [],
      sr = [];
    const sx = P[0][0] + 0.35,
      sz = P[0][2] + 0.12;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      S.push([sx + 0.03 * t, lerp(0.85, -0.3, t), sz]);
      sr.push(r0 * (1.02 + 0.5 * t * t * t));
    }
    tube(M, R, S, sr, {
      sides: 12,
      c: [0.3, 0.28, 0.26],
      kind: K_BIRCH,
      rough: 0.1,
      jag: 2.2,
      cap: true,
      snow: 0.3,
      ao: aoF,
    });
  }
  const limbs = kind ? 3 : 5;
  for (let k = 0; k < limbs; k++) {
    const t = kind ? R.range(0.15, 0.85) : 0.4 + (0.55 * (k + R() * 0.7)) / limbs,
      a = pAt(P, t),
      d = pTan(P, t);
    const r = r0 * (1 - (kind ? 0.35 : 0.62) * t) * R.range(0.3, 0.45),
      stub = R() < (kind ? 0.7 : 0.5);
    const side = k % 2 ? 1 : -1,
      len = stub ? R.range(0.25, 0.6) : R.range(0.9, 1.7) * (1.2 - t * 0.5);
    let e = nv([d[0] * 0.8, R.range(0.1, 1.0) * (k % 3 === 2 ? -0.3 : 1), side * R.range(0.4, 1)]);
    const Q = [a],
      qr = [r],
      m = stub ? 3 : 8;
    let q = a;
    for (let i = 1; i <= m; i++) {
      e = nv([e[0] + R.g() * 0.15, e[1] + R.g() * 0.12 - 0.04, e[2] + R.g() * 0.15]);
      q = mad(q, e, len / m);
      if (q[1] < -0.1) q[1] = -0.1;
      Q.push(q);
      qr.push(r * (1 - ((stub ? 0.25 : 0.85) * i) / m));
    }
    tube(M, R, Q, qr, {
      sides: 7,
      c: mix3(bark, [0.16, 0.13, 0.11], 0.55),
      kind: K_BARK,
      rough: 0.1,
      snow: 0.6,
      ao: aoF,
    });
    if (!stub && Math.abs(pTan(Q, 0.5)[1]) < 0.6)
      ridge(M, Q.slice(1, 6), qr.slice(1, 6), (u) => Math.sin(u * 3.14) * 0.9, N, 6);
    if (!stub)
      for (let j = 0; j < 7; j++) {
        const u = R.range(0.35, 1),
          b = pAt(Q, u),
          f = spin(pTan(Q, u), R.range(0.4, 0.9), R() * TAU);
        const T = curve(
          R,
          b,
          Math.atan2(f[2], f[0]),
          clamp(Math.acos(clamp(f[1], -1, 1)), 0.3, 2.0),
          len * R.range(0.2, 0.4),
          4,
          0.5,
        );
        F.begin(2);
        F.line(T, { r0: 0.009, r1: 0.003, c: [0.16, 0.12, 0.1], mat: M_WOOD });
        for (let v = 0; v < 3; v++) {
          const c0 = T[1 + v],
            g = spin(pTan(T, 0.5), 0.7, R() * TAU);
          F.seg(c0, mad(c0, g, R.range(0.15, 0.35)), 0.004, 0.002, [0.16, 0.11, 0.1], 1, M_WOOD, 0);
        }
      }
  }
  const hf = (x, z) => {
    const t = sat((x + L / 2) / L),
      p = pAt(P, t),
      r = lerp(rr[0], rr[n], t);
    const low = sat(1 - (p[1] - r) / 0.5),
      dz = Math.abs(z - p[2]),
      end = sstep(L / 2 + 0.9, L / 2 - 0.2, Math.abs(x));
    let h =
      (r * 1.3 + 0.08) *
      low *
      end *
      Math.exp(-(dz * dz) / (0.55 * 0.55)) *
      (0.7 + 0.5 * (N.simplex2(x * 0.9, z * 0.9) + 0.5));
    if (!kind) {
      const q = Math.hypot(x - (P[0][0] + 0.35), z - P[0][2]);
      h = Math.max(h, 0.16 * Math.exp((-q * q) / 0.8));
    }
    return h;
  };
  mound(M, hf, L / 2 + 1, 1.5, 48, { sink: 0.04 });
  return { F, M };
}

function laden(R, i) {
  const [sp, h, stems, load] = [
    ['hazel', 1.4, 10, 1],
    ['willow', 1.8, 12, 0.85],
    ['thorn', 1.15, 7, 1.1],
    ['dogwood', 0.95, 12, 1.1],
    ['hazel', 2.0, 10, 0.8],
  ][i];
  const M = new MeshB(),
    F = new Fibers(900),
    N = makeNoise((R() * 1e6) | 0);
  const G = growClump(R, {
    sp,
    h,
    stems,
    budget: 340,
    seg: 0.16 + h * 0.1,
    depth: 3,
    girthK: 1.7,
    dens: 1.8,
    lean: R() * TAU,
  });
  const cand = [];
  for (const b of G.out) {
    F.begin(b.lvl === 0 ? 3 : b.lvl === 1 ? 2 : 1);
    const Q = b.p;
    for (let k = 0; k < b.n; k++) {
      const a = k * 4,
        c = a + 4,
        t = (k + 0.5) / b.n,
        dd = Math.hypot(Q[c] / G.coreR, (Q[c + 1] - h * 0.5) / (h * 0.6), Q[c + 2] / G.coreR);
      const ao = 0.6 + 0.4 * sstep(0.2, 1.3, dd);
      F.put(
        Q[a],
        Q[a + 1],
        Q[a + 2],
        Q[c],
        Q[c + 1],
        Q[c + 2],
        Math.min(Q[a + 3], 0.016),
        Math.min(Q[c + 3], 0.016),
        mix3(b.c0, b.c1, t),
        0.85,
        M_WOOD,
        0,
        0,
        1,
        ao,
      );
      const dx = Q[c] - Q[a],
        dy = Q[c + 1] - Q[a + 1],
        dz = Q[c + 2] - Q[a + 2],
        l = Math.hypot(dx, dy, dz) || 1,
        flat = 1 - Math.abs(dy / l);
      if (Q[c + 1] > h * 0.35 && Q[c + 1] < h * 0.78 && b.lvl >= 1)
        cand.push([Q[c], Q[c + 1], Q[c + 2], Math.atan2(dz, dx), flat + R() * 0.8]);
      if (Q[c + 1] > h * 0.3 && b.lvl >= 1 && flat > 0.3 && R() < 0.55 * load) {
        const r = clamp(Q[a + 3] * 3, 0.014, 0.03);
        F.put(
          Q[a],
          Q[a + 1] + r,
          Q[a + 2],
          Q[c],
          Q[c + 1] + r * 0.8,
          Q[c + 2],
          r,
          r * 0.6,
          WHITE,
          1,
          M_SNOW,
          0,
          0,
          0.95,
          ao,
        );
      }
    }
  }
  cand.sort((p, q) => q[4] - p[4]);
  const spots = [],
    want = Math.round(4 * load + 1);
  for (const s of cand) {
    if (spots.length >= want) break;
    if (spots.some((q) => Math.hypot(s[0] - q[0], (s[1] - q[1]) * 1.6, s[2] - q[2]) < 0.22 * h + 0.1)) continue;
    spots.push(s);
    const z = (0.06 + 0.065 * h) * R.range(0.7, 1.3);
    lump(M, [s[0], s[1] - z * 0.1, s[2]], z * 1.7, z * 0.52, z * 1.1, s[3], N, 9, 5);
    lump(
      M,
      [s[0] + Math.cos(s[3]) * z * 1.1, s[1] - z * 0.25, s[2] + Math.sin(s[3]) * z * 1.1],
      z * 1.0,
      z * 0.5,
      z * 0.85,
      s[3] + 0.6,
      N,
      7,
      4,
    );
  }
  const rad = 0.4 + h * 0.32;
  mound(
    M,
    (x, z) => {
      const q = Math.hypot(x, z) / (rad * 1.7);
      return q > 1 ? 0 : 0.2 * h ** 0.5 * (1 - q * q) ** 2 * (1 + 0.4 * N.simplex2(x * 2, z * 2));
    },
    rad * 1.8,
    rad * 1.8,
    14,
    { sink: 0.03 },
  );
  return { F, M };
}

function buried(R, i) {
  const M = new MeshB(),
    F = new Fibers(300),
    N = makeNoise((R() * 1e6) | 0);
  const [rad, h] = [
    [0.9, 0.36],
    [1.2, 0.45],
    [0.75, 0.34],
    [1.5, 0.42],
  ][i];
  const lobes = [[0, 0, 1, 1]];
  for (let k = 0; k < 4 + i; k++) {
    const a = R() * TAU,
      d = rad * R.range(0.4, 0.85);
    lobes.push([Math.cos(a) * d * 1.3, Math.sin(a) * d * 0.8, R.range(0.5, 0.8), R.range(0.6, 0.95)]);
  }
  const hf = (x, z) => {
    let s = 0;
    for (const [lx, lz, lr, lh] of lobes) {
      const q = Math.hypot((x - lx) / (rad * lr * 1.25), (z - lz) / (rad * lr));
      const v = q < 1 ? h * lh * Math.pow(1 - q * q, 1.6) : 0;
      s = Math.pow(s ** 4 + v ** 4, 0.25);
    }
    return s * (1 + 0.3 * N.fbm2(x * 1.6, z * 1.6, 3));
  };
  const side = R() * TAU;
  const mask = (x, z, y, n) =>
    sat(
      1.3 -
        1.2 * sstep(0.3, 0.9, (x * Math.cos(side) + z * Math.sin(side)) / rad + 0.4) * sstep(0.85, 0.55, n[1]) +
        N.simplex2(x * 4, z * 4) * 0.4,
    );
  mound(M, hf, rad * 2.3, rad * 1.7, 24, { mask, c: [0.13, 0.1, 0.08], kind: K_THATCH, sink: 0.04 });
  for (let k = 0; k < 14; k++) {
    const a = R() * TAU,
      d = rad * R.range(0.1, 0.9),
      x = Math.cos(a) * d * 1.2,
      z = Math.sin(a) * d * 0.8,
      y = hf(x, z) - 0.08;
    const T = curve(R, [x, y, z], a + R.g() * 0.5, R.range(0.2, 1.0), R.range(0.25, 0.55), 4, R.range(0.2, 1.2));
    const grass = k % 3 === 0;
    F.begin(1);
    F.line(T, {
      r0: grass ? 0.006 : 0.008,
      r1: 0.0025,
      c: grass ? [0.36, 0.29, 0.2] : [0.17, 0.12, 0.1],
      mat: grass ? M_GRASS : M_WOOD,
    });
    if (!grass)
      for (let v = 0; v < 3; v++) {
        const g = spin(pTan(T, 0.6), 0.7, R() * TAU);
        F.seg(
          T[2 + (v % 2)],
          mad(T[2 + (v % 2)], g, R.range(0.12, 0.25)),
          0.004,
          0.002,
          [0.18, 0.12, 0.1],
          1,
          M_WOOD,
          0,
        );
      }
  }
  return { F, M };
}

function extend(lib, sunEl) {
  const cat = [];
  const addG = (group, n, fn, o) => {
    for (let i = 0; i < n; i++) cat.push({ group, i, fn, ci: 900 + cat.length, ...o });
  };
  addG('woodLog', 2, (R, i) => fallen(R, i), { flat: 1, ask: 0.5 });
  addG('woodShrub', 5, laden, { ask: 1, under: 2, keepAo: 1 });
  addG('woodMound', 4, buried, { flat: 1, ask: 0.5, under: 3 });
  const X = buildLibrary({ cat, seed: 7, sunEl });
  const segs = new Float32Array(lib.segs.length + X.segs.length);
  segs.set(lib.segs);
  segs.set(X.segs, lib.nseg * SW);
  const mv = new Float32Array(lib.mv.length + X.mv.length);
  mv.set(lib.mv);
  mv.set(X.mv, lib.mv.length);
  const mi = new Uint32Array(lib.mi.length + X.mi.length);
  mi.set(lib.mi);
  const v0 = lib.mv.length / 16;
  for (let i = 0; i < X.mi.length; i++) mi[lib.mi.length + i] = X.mi[i] + v0;
  for (const A of X.arch) {
    A.id = lib.arch.length;
    for (const l of A.levels) l.first += lib.nseg;
    if (A.mesh) A.mesh.first += lib.mi.length;
    A.top = Math.max(A.top, A.hi[1] * 0.85);
    A.foot = Math.max(A.foot, A.r * 0.5);
    lib.arch.push(A);
    (lib.groups[A.group] ||= []).push(A);
  }
  lib.segs = segs;
  lib.nseg += X.nseg;
  lib.mv = mv;
  lib.mi = mi;
  return X.mi.length / 3;
}

export function underControls(W) {
  return {
    at: (x, z) => {
      const [s, d] = loc(x, z);
      if (d > 18 && d < 190 && Math.abs(s / d) < 0.065) return 0;
      return d > 32 && d < 190 && s / d > -0.32 && s / d < 0.19 ? 0 : 1;
    },
  };
}

export function dress(lib, I, F, sun, W) {
  const R = rng(4411),
    H = F.height,
    G = lib.groups;
  const tris = extend(lib, Math.asin(clamp(sun[1], 0.05, 0.9)));
  const across = Math.atan2(RZ, RX);
  const trees = (F.trees || []).filter((t) => t.z < -15 && t.z < 0 && Math.abs(t.x) < 90 && t.z > -200);
  const heroes = (F.heroes || []).filter((h) => h.owner === 'hero');
  const taken = [];
  let n = 0;
  const put = (A, s, d, o = {}) => {
    if (!A) return false;
    const [x, z] = at(s, d),
      sc = o.s ?? 1,
      r = o.r ?? A.foot * sc * 0.6;
    if (!o.force) {
      if (Math.abs(s / d) < CORE ? inGap(s / d, d) : !o.free && inLane(s, d, r * 0.5)) return false;
      if (huntB(x, z) < -9) return false;
      if (F.routeDist(x, z) < 10) return false;
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < (t.r || 0.15) + 0.35 + (t.dense > 0.8 ? 0.8 : 0)))
        return false;
      if (heroes.some((h) => Math.hypot(h.x - x, h.z - z) < (/log/.test(h.kind) ? 2.2 : 1.2))) return false;
      if (taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + r)) return false;
    }
    const e = clamp(A.foot * sc, 0.5, 3),
      gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
      gz = (H(x, z + e) - H(x, z - e)) / (2 * e),
      k = A.flat ? 1 : 0.5;
    const v = o.tone ?? R.range(0.9, 1.1);
    I.add(A, x, H(x, z) - (o.sink ?? 0.04) * sc, z, sc, o.rot ?? R() * TAU, {
      sx: gx * k,
      sz: gz * k,
      sy: o.sy ?? 1,
      tint: [v, v, v],
      seed: R(),
      sway: 0.3,
    });
    taken.push([x, z, r]);
    n++;
    return true;
  };
  if (W.logs > 0)
    for (const [u, d, yaw, kind] of LOGS) {
      const rot = across + (yaw * Math.PI) / 180,
        s = u * d;
      put(G.woodLog[kind], s, d, { force: 1, rot, s: d > 80 ? 1.15 : 1, r: 1.2, sink: 0.05 });
      const cs = Math.cos((yaw * Math.PI) / 180),
        cd = -Math.sin((yaw * Math.PI) / 180);
      for (let k = -3; k <= 3; k += 1.5) {
        const [x, z] = at(s + cs * k, d + cd * k);
        taken.push([x, z, 0.6]);
      }
    }
  const pickU = (h) => {
    let b = null,
      bv = 1e9;
    for (const A of G.under || []) {
      if (/rasp|weed|umbel|cane/.test(A.sp)) continue;
      const v = Math.abs(Math.log(A.top / h)) + R() * 0.5;
      if (v < bv) {
        bv = v;
        b = A;
      }
    }
    return b;
  };
  const B = W.brush;
  if (B > 0)
    BRUSH.forEach(([u, d, z], gi) => {
      if (B < 1 && (gi * 0.618) % 1 > B) return;
      const s0 = u * d,
        k = z * (0.85 + d / 250);
      const grp = (cnt, f) => {
        for (let i = 0, t = 0; i < cnt && t < cnt * 8; t++) if (f(i)) i++;
      };
      const o = { free: 1 };
      grp(1, () =>
        put(G.woodShrub[[0, 1, 4, 0, 1][gi % 5]], s0 + R.g() * 0.4, d + R.g() * 0.5, {
          ...o,
          s: k * R.range(0.95, 1.15),
          r: 0.5,
        }),
      );
      grp(Math.abs(u) < CORE ? 1 : 2, (i) =>
        put(G.woodShrub[i ? 3 : 2], s0 + (i ? 1 : -1) * R.range(0.7, 1.2) * k, d - R.range(0.2, 1.5), {
          ...o,
          s: k * R.range(0.9, 1.2),
          r: 0.4,
        }),
      );
      if (Math.abs(u) > CORE)
        grp(1, () => put(pickU(1.0), s0 + R.g() * 0.8, d + R.range(0.8, 2), { ...o, s: k, r: 0.4 }));
      grp(2, (i) =>
        put(G.woodMound[(gi + i) % 4], s0 + (i ? -1 : 1) * R.range(0.6, 1.4) * k, d - R.range(1, 2.5), {
          ...o,
          s: k * R.range(0.8, 1.1),
          sy: R.range(0.9, 1.15),
          r: 0.4,
        }),
      );
    });
  return { n, tris };
}
