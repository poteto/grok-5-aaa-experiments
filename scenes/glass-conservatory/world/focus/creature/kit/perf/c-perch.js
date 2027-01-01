import { STANCE, patchAt } from '../core.js';
import { clamp, fin, sub, mad, dot, cross, norm, dist, flat, v3, okv } from '../motion/util.js';

export function makeSurface(perch, nb) {
  const ok = (b) => Number.isInteger(b) && b >= 0 && b < nb;
  const bone = ok(perch.bone) ? perch.bone : nb - 1,
    fix = (b) => (ok(b) ? b : bone);
  const pos = v3(perch.pos, [0, 0, 0]),
    N = norm(v3(perch.normal, [0, 1, 0])),
    f = flat(v3(perch.fwd, [1, 0, 0]), N, [1, 0, 0]),
    r = cross(f, N);
  const radius = clamp(fin(perch.radius, 0.03), 0.005, 0.5),
    pt = perch.patch;
  let usable = !!(
      pt &&
      pt.n >= 2 &&
      pt.size > 0 &&
      pt.h &&
      pt.b &&
      pt.h.length >= pt.n * pt.n &&
      okv(perch.fwd) &&
      okv(perch.normal)
    ),
    cells = [];
  if (usable) {
    const st = Math.max(1, Math.floor(pt.n / 24)),
      at = (i) => (i / (pt.n - 1) - 0.5) * pt.size;
    for (let i = 0; i < pt.n; i += st)
      for (let j = 0; j < pt.n; j += st) {
        const h = pt.h[i * pt.n + j];
        if (h > -0.99 && Number.isFinite(h)) cells.push([at(i), at(j), h]);
      }
    usable = cells.length >= 4;
  }
  if (!usable) {
    cells = [];
    for (let i = -8; i <= 8; i++)
      for (let j = -8; j <= 8; j++) {
        const a = (i / 8) * radius,
          c = (j / 8) * radius;
        if (Math.hypot(a, c) <= radius) cells.push([a, c, 0]);
      }
  }
  const P0 = { pos, fwd: perch.fwd, normal: perch.normal, patch: pt },
    half = usable ? pt.size / 2 : radius;
  const at = (a, c, h = 0) => mad(mad(mad(pos, f, a), r, c), N, h);
  const raw = usable
    ? (a, c) => {
        const s = patchAt(P0, a, c);
        return s && okv(s.pos) ? { pos: s.pos, normal: norm(s.normal, N), bone: fix(s.bone), a, c } : null;
      }
    : (a, c) => (Math.hypot(a, c) <= radius * 1.05 ? { pos: at(a, c), normal: N, bone, a, c } : null);
  const near = (a, c, maxD) => {
    const s = raw(a, c);
    if (s) return s;
    const st = Math.max(half / 16, 0.0015);
    for (let d = st; d <= maxD; d += st)
      for (let k = 0; k < 12; k++) {
        const q = raw(a + d * Math.cos(k * 0.5236), c + d * Math.sin(k * 0.5236));
        if (q) return q;
      }
    return null;
  };
  const nectar = (perch.nectar || [])
    .filter((n) => n && okv(n.pos))
    .map((n) => ({ pos: v3(n.pos), dir: norm(v3(n.dir, N), N), bone: fix(n.bone) }));
  let ca = 0,
    cc = 0;
  for (const q of cells) {
    ca += q[0];
    cc += q[1];
  }
  return {
    kind: perch.kind === 'leaf' ? 'leaf' : 'flower',
    bone,
    pos,
    N,
    f,
    r,
    radius,
    half,
    raw,
    near,
    at,
    nectar,
    cells,
    centre: [ca / cells.length, cc / cells.length],
    toAC: (p) => {
      const d = sub(p, pos);
      return [dot(d, f), dot(d, r)];
    },
    height: (p) => dot(sub(p, pos), N),
  };
}

export const legsOf = (c) => (c.legs >= 6 ? [0, 1, 2, 3, 4, 5] : [2, 3, 4, 5]);

export function hipOf(c, i) {
  const pair = i >> 1,
    neck = 0.24 * c.body,
    waist = -0.08 * c.body,
    k = [0.22, 0.52, 0.8][pair];
  return [neck + (waist - neck) * k, -0.05 * c.R, (i & 1 ? 1 : -1) * 0.018 * c.R];
}

export function makeCrown(S, c) {
  const legs = legsOf(c),
    cells = S.cells;
  let ext = 0;
  for (const q of cells) ext = Math.max(ext, Math.hypot(q[0] - S.centre[0], q[1] - S.centre[1]));
  const room = clamp(Math.min(ext, S.radius * 1.15), 0.006, 0.06);
  const hs = cells.map((q) => q[2]).sort((a, b) => b - a),
    hi = hs[Math.floor(hs.length * 0.05)] || 0;
  let ta = 0,
    tc = 0,
    tw = 0;
  for (const q of cells) {
    const d = Math.hypot(q[0] - S.centre[0], q[1] - S.centre[1]);
    const w = Math.exp(-Math.max(0, hi - q[2]) / 0.008) * Math.exp(-((d / (room * 0.35)) ** 2));
    ta += q[0] * w;
    tc += q[1] * w;
    tw += w;
  }
  const top = tw > 0 ? [ta / tw, tc / tw] : S.centre.slice();
  if (S.kind === 'leaf') {
    top[0] = S.centre[0];
    top[1] = S.centre[1];
  }
  const kern = Math.max(c.reach * 0.45, 0.006);
  const height = (a, cc) => {
    let mx = -1e9;
    const near = [];
    for (const q of cells) {
      const d2 = ((q[0] - a) ** 2 + (q[1] - cc) ** 2) / (kern * kern);
      if (d2 < 6) {
        near.push(q[2], d2);
        if (d2 < 1.5 && q[2] > mx) mx = q[2];
      }
    }
    if (!near.length) {
      const q = S.near(a, cc, S.half * 2);
      return q ? S.height(q.pos) : 0;
    }
    if (mx < -1e8) for (let i = 0; i < near.length; i += 2) mx = Math.max(mx, near[i]);
    let s = 0,
      w = 0;
    for (let i = 0; i < near.length; i += 2) {
      const k = Math.exp(-near[i + 1] - Math.max(0, mx - near[i]) / 0.007);
      s += k * near[i];
      w += k;
    }
    return s / w;
  };
  let mx = 0;
  for (const i of legs) mx += STANCE[i][0];
  mx /= legs.length;
  let wide = 0;
  for (const i of legs) wide = Math.max(wide, Math.hypot(STANCE[i][0] - mx, STANCE[i][1]));
  const spread = clamp((room / (wide * c.R)) * 1.3, 0.75, 0.9);
  const ideal = (i, sp, dir, k = 1) => {
    const x = (STANCE[i][0] - mx) * c.R * spread * k,
      y = STANCE[i][1] * c.R * spread * k;
    return [sp[0] + dir[0] * x - dir[1] * y, sp[1] + dir[1] * x + dir[0] * y];
  };
  const foothold = (i, sp, dir) => {
    const h0 = height(sp[0], sp[1]);
    let best = null,
      bs = 1e9;
    const [ia, ic] = ideal(i, sp, dir);
    for (const k of [1, 0.85, 1.12, 0.7, 0.55])
      for (const o of [0, 0.003, -0.003]) {
        const [a, cc] = ideal(i, sp, dir, k),
          q = S.raw(a + dir[0] * o, cc + dir[1] * o);
        if (!q) continue;
        const drop = h0 - S.height(q.pos);
        const sc = Math.hypot(q.a - ia, q.c - ic) + 2.5 * Math.max(0, drop - 0.003) + Math.max(0, -drop - 0.004);
        if (sc < bs) {
          bs = sc;
          best = q;
        }
      }
    return best || S.near(ia, ic, S.half * 2) || { pos: S.pos, normal: S.N, bone: S.bone, a: 0, c: 0 };
  };
  return { S, c, legs, room, top, height, foothold, ideal, spread };
}

export function makeRoof(plant, S, reach) {
  const n = 33,
    size = reach * 2,
    cell = size / n,
    H = new Float32Array(n * n).fill(-1e9),
    o = S.pos;
  const put = (x, y, z) => {
    const i = Math.floor((x - o[0] + reach) / cell),
      j = Math.floor((z - o[2] + reach) / cell);
    if (i < 0 || j < 0 || i >= n || j >= n || y > o[1] + 0.06) return;
    const k = i * n + j;
    if (y > H[k]) H[k] = y;
  };
  const G = plant.geometry && plant.geometry.position;
  if (G && G.length) for (let v = 0; v < G.length; v += 3) put(G[v], G[v + 1], G[v + 2]);
  for (const q of S.cells) {
    const p = S.at(q[0], q[1], q[2]);
    put(p[0], p[1], p[2]);
  }
  const F = H.slice();
  for (let i = 1; i < n - 1; i++)
    for (let j = 1; j < n - 1; j++) {
      const k = i * n + j;
      if (H[k] < -1e8) {
        const m = Math.max(H[k - 1], H[k + 1], H[k - n], H[k + n]);
        if (m > -1e8) F[k] = m;
      }
    }
  return (x, z) => {
    const i = Math.floor((x - o[0] + reach) / cell),
      j = Math.floor((z - o[2] + reach) / cell);
    return i < 0 || j < 0 || i >= n || j >= n ? -1e9 : F[i * n + j];
  };
}

const OUTLINE = [
  [0.95, 0.05],
  [0.8, -0.15],
  [0.6, -0.3],
  [0.5, 0.05],
  [0.5, -0.45],
  [0.45, -0.65],
  [0.42, -0.85],
  [0.3, -0.3],
  [0.28, -0.55],
  [0.25, -0.7],
];

export function wingClear(roof, c, p, F, lo0, gap = 0.005) {
  return [-1, 1].map((sg) => {
    let lo = lo0;
    for (const [x, y] of OUTLINE) {
      const s = x * c.R,
        b = mad(p, F.f, y * c.R);
      for (let it = 0; it < 3; it++) {
        const q = mad(mad(b, F.r, sg * Math.cos(lo) * s), F.u, Math.sin(lo) * s),
          h = roof(q[0], q[2]);
        if (h < -1e8 || q[1] >= h + gap) break;
        lo = Math.min(1.2, lo + Math.asin(clamp((h + gap - q[1]) / (s * Math.max(0.4, F.u[1])), 0, 0.9)) + 0.01);
      }
    }
    return lo;
  });
}

export function legLen(c, i) {
  const h = hipOf(c, i),
    nd = Math.hypot(STANCE[i][0] * c.R - h[0], -c.stand - h[1], STANCE[i][1] * c.R - h[2]);
  return [0.95, 1.02, 1.06][i >> 1] * Math.max(c.body * 0.56, nd * 1.4);
}
