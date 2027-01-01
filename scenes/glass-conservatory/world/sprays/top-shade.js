import * as C from './top-core.js';
import { bough, strand } from './top-trees.js';
const { sub, madd, norm, mix3, clamp, mix, ss, dist, noise3, resample, plen, TAU, GOLD, at, tan, jit, wood } = C;

export function shadeLeaf(T) {
  return (T.shadeSp ||= {
    kind: 'vine',
    pal: T.pal.fig,
    pal2: T.pal.fig2,
    wood: T.pal.wood,
    bark: [0.12, 0.11, 0.098],
    style: 3,
    L: 0.095,
    W: 0.5,
    n: 30,
    arr: 'alt',
    fwd: 0.75,
    droop: 0.35,
    curl: 0.28,
    roll: 1.3,
    jit: 0.7,
    t0: 0.08,
    flex: 0.35,
    flutter: 0.35,
    shoot: 0.4,
    g: 0.8,
    kids: 7,
    r: 0.0022,
    miss: 0.1,
  });
}

function rise(T, a, b, n = 10, wob = 0.12, via = null) {
  const r = T.rng,
    L = dist(a, b),
    D = sub(b, a),
    s = norm([D[2] + 1e-3, 0, -D[0]]),
    k = (r() - 0.5) * 2 * wob * L;
  if (via) return resample([a, ...via, b], n);
  const p1 = [a[0] + D[0] * 0.24 + s[0] * k * 0.5, a[1] + D[1] * 0.4 + 0.05 * L, a[2] + D[2] * 0.24 + s[2] * k * 0.5];
  const p2 = [a[0] + D[0] * 0.62 + s[0] * k, a[1] + D[1] * 0.76 + 0.05 * L, a[2] + D[2] * 0.62 + s[2] * k];
  return resample([a, p1, p2, b], n);
}
const taper = (r0, r1) => (t) => mix(r0, r1, Math.pow(t, 0.85));
const clearPath = (pts, f, pad, from = 0) => pts.every((p, i) => i < from || f(p[0], p[1], p[2]) > pad);

export function shadeTree(T, spec, sp, free, room = free, hang = free) {
  const r = T.rng,
    P = spec.trunk.map((p) => p.slice()),
    g = T.env.ground(P[0][0], P[0][2]);
  P[0][1] = g - 0.15;
  const tr = resample(P, 24),
    ph = r() * 6,
    R0 = spec.r,
    K = spec.k ?? 1;
  const lobes = spec.lobes.map(([x, y, z, rx, ry, rz, att = 1, via]) => ({
    c: [x, y, z],
    e: [rx, ry, rz],
    att,
    via,
    w: rx * ry + ry * rz + rx * rz,
  }));
  const total = lobes.reduce((s, l) => s + l.w, 0);
  const left = (t) => {
    let w = 1;
    for (const l of lobes) if (l.att < 1) w -= (l.w / total) * ss(l.att - 0.05, l.att + 0.08, t);
    return Math.max(0.6, Math.sqrt(Math.max(0, w)));
  };
  const rad = (t) => R0 * left(t) * mix(1, 0.85, t) * (1 + 0.8 * Math.exp(-t * 12));
  wood(T, tr, rad, 0, sp.bark, sp.style, 16, {
    cap: true,
    bump: (t, a) =>
      1 + (0.18 * Math.exp(-t * 8) + 0.06) * Math.sin(a * 5 + ph + t * 5) + 0.03 * Math.sin(a * 3 - t * 11),
  });
  for (let i = 0; i < 6; i++) {
    const a = ph + i * 1.05 + r() * 0.5,
      l = R0 * (3 + 2 * r()),
      ca = Math.cos(a),
      sa = Math.sin(a),
      x = P[0][0],
      z = P[0][2];
    const e = [x + ca * l, 0, z + sa * l];
    e[1] = T.env.ground(e[0], e[2]) - 0.06;
    wood(
      T,
      resample(
        [
          [x + ca * R0 * 0.6, g + R0 * 2.2, z + sa * R0 * 0.6],
          [x + ca * R0 * 1.5, g + R0 * 0.6, z + sa * R0 * 1.5],
          [x + ca * l * 0.7, g + 0.02, z + sa * l * 0.7],
          e,
        ],
        6,
      ),
      R0 * 0.4,
      R0 * 0.12,
      sp.bark,
      sp.style,
      6,
    );
  }
  if (spec.twin)
    for (let k = 0; k < 5; k++) {
      const a0 = r() * TAU,
        top = 0.5 + 0.45 * r(),
        tw = (r() - 0.5) * 3,
        rr = R0 * (0.14 + 0.18 * r()),
        pts = [];
      for (let i = 0; i <= 14; i++) {
        const t = (top * i) / 14,
          p = at(tr, t),
          a = a0 + tw * t + 0.3 * Math.sin(t * 13 + k),
          d = rad(t) * (i === 14 ? 0.6 : 0.95);
        pts.push([p[0] + Math.cos(a) * d, p[1], p[2] + Math.sin(a) * d]);
      }
      wood(T, pts, rr * 1.3, rr * 0.7, sp.bark, sp.style, 6);
    }
  const seed = r() * 30,
    cen = [0, 1, 2].map((j) => lobes.reduce((s, l) => s + l.c[j] * l.w, 0) / total);
  let y0 = 99,
    y1 = -99;
  for (const l of lobes) {
    y0 = Math.min(y0, l.c[1] - l.e[1]);
    y1 = Math.max(y1, l.c[1] + l.e[1]);
  }
  const q1 = (l, x, y, z) =>
    (1 - Math.hypot((x - l.c[0]) / l.e[0], (y - l.c[1]) / l.e[1], (z - l.c[2]) / l.e[2])) * Math.min(...l.e);
  const inside = (l, x, y, z) => q1(l, x, y, z) + 0.45 * K * (noise3(x * 1.8 + seed, y * 1.8, z * 1.8) - 0.5);
  const limbs = [];
  for (const l of lobes) {
    const a = at(tr, l.att),
      e = [l.c[0], l.c[1] + l.e[1] * 0.3, l.c[2]];
    const r0 = rad(l.att) * clamp(Math.sqrt(l.w / total) * 1.05, 0.45, 0.8);
    const main = rise(T, a, e, 14, 0.14, l.via),
      L = plen(main);
    wood(T, main, taper(r0, 0.01 * K), 0, sp.bark, sp.style, 10);
    let tIn = 0.2;
    while (tIn < 0.8 && q1(l, ...at(main, tIn)) < 0) tIn += 0.05;
    const subs = [[main, Math.min(0.9, tIn + 0.05), L]],
      size = (l.e[0] + l.e[1] + l.e[2]) / 3;
    const nb = Math.round(5 + size * 4),
      a0 = r() * TAU;
    for (let i = 0; i < nb; i++) {
      const u = (i + 0.7 * r()) / nb,
        t = mix(Math.max(0.4, tIn - 0.12), 0.92, u),
        q = at(main, t),
        D = tan(main, t),
        az = a0 + i * GOLD + (r() - 0.5) * 0.6;
      const el = mix(-0.3, 0.9, u) + (r() - 0.5) * 0.6,
        ce = Math.cos(el),
        sh = 0.6 + 0.45 * r();
      let f = [
        l.c[0] + (Math.cos(az) * ce * 0.9 + D[0] * 0.25) * l.e[0] * sh,
        l.c[1] + Math.sin(el) * l.e[1] * sh,
        l.c[2] + (Math.sin(az) * ce * 0.9 + D[2] * 0.25) * l.e[2] * sh,
      ];
      f[1] = Math.max(f[1], q[1] + 0.2 * Math.hypot(f[0] - q[0], f[2] - q[2]));
      let s = null;
      for (let k = 0; k < 5; k++) {
        if (dist(f, q) < 0.25 * K) break;
        const c = rise(T, q, f, 6, 0.16);
        if (clearPath(c, room, 0.05, 1)) {
          s = c;
          break;
        }
        f = mix3(f, q, 0.25);
      }
      if (!s) continue;
      const rs = Math.max(0.012, r0 * mix(0.45, 0.22, u)),
        sl = plen(s);
      wood(T, s, taper(rs, 0.005), 0, sp.bark, sp.style, 5);
      subs.push([s, 0.4, sl]);
      const nk = sl > 0.7 * K ? 2 : 1;
      for (let k = 0; k < nk; k++) {
        const tt = 0.4 + (0.45 * (k + r())) / nk,
          p = at(s, tt),
          E = tan(s, tt),
          b = Math.atan2(E[2], E[0]) + (k & 1 ? 1 : -1) * (0.6 + 0.7 * r()),
          ll = sl * (0.4 + 0.3 * r());
        const h = [p[0] + Math.cos(b) * ll, p[1] + ll * (0.6 * r() - 0.05), p[2] + Math.sin(b) * ll];
        const w = rise(T, p, h, 3, 0.1);
        if (!clearPath(w, room, 0.03, 1)) continue;
        wood(T, w, taper(rs * 0.55, 0.004), 0, sp.bark, sp.style, 3);
        subs.push([w, 0.3, plen(w)]);
      }
    }
    limbs.push(...subs);
    const wl = subs.reduce((s, q) => s + q[2] * (1 - q[1]), 0);
    const pick = () => {
      let v = r() * wl;
      for (const q of subs) {
        v -= q[2] * (1 - q[1]);
        if (v <= 0) return q;
      }
      return subs[0];
    };
    const c0 = T.K.count,
      budget = (spec.budget * l.w) / total;
    let tries = 0;
    while (T.K.count - c0 < budget && tries++ < 500) {
      const [s, t0] = pick(),
        t = t0 + (1 - t0) * r(),
        q = at(s, t),
        D = tan(s, t);
      const out = norm([
        q[0] - l.c[0] + 0.3 * (q[0] - cen[0]),
        (q[1] - l.c[1]) * 1.1,
        q[2] - l.c[2] + 0.3 * (q[2] - cen[2]),
      ]);
      const d = jit(r, [out[0] + D[0] * 0.7, out[1] * 0.7 + 0.2, out[2] + D[2] * 0.7], 1.3),
        len = (0.35 + 0.4 * r()) * K,
        m = madd(q, d, len * 0.7);
      const dep = inside(l, ...m);
      if (dep < -0.15 * K || free(...m) < 0) continue;
      if (tries < 350 && noise3(m[0] * 2.6 + seed, m[1] * 2.6, m[2] * 2.6, 3) < (spec.gaps ?? 0.4)) continue;
      if (T.occ(...m) > (spec.occ ?? 3.2) + tries * 0.006) continue;
      const k0 = T.K.count,
        hi = clamp((m[1] - y0) / (y1 - y0));
      bough(T, q, d, len, sp, {
        tone: 0.36 + 0.2 * hi + (r() - 0.5) * 0.12,
        shade: mix(1, 0.8, clamp(dep / K)),
        kids: 0.7,
        k: K,
        g: 0.4 + 0.8 * r(),
        free,
        up: jit(r, [out[0] * 0.8, out[1] * 0.5 + 0.8, out[2] * 0.8], 0.7),
      });
      T.mark(k0);
    }
    for (let i = 0; i < (spec.reach ?? 5); i++) {
      const [s] = subs[1 + ((r() * (subs.length - 1)) | 0)] || subs[0],
        q = at(s, 0.8 + 0.2 * r()),
        D = tan(s, 0.9);
      const d = jit(
          r,
          [D[0] + (q[0] - l.c[0]) / l.e[0], D[1] * 0.5 + (r() - 0.35) * 0.8, D[2] + (q[2] - l.c[2]) / l.e[2]],
          0.6,
        ),
        len = (0.6 + 0.5 * r()) * K;
      bough(T, q, d, len, sp, {
        tone: 0.5 + 0.1 * r(),
        kids: 0.45,
        k: K * 0.85,
        g: 0.5 + 0.7 * r(),
        free,
        up: jit(r, [d[0] * 0.5, 1, d[2] * 0.5], 0.6),
      });
    }
  }
  const low = limbs.filter(([s, , L]) => {
    const p = at(s, 0.7);
    return L > 0.6 * K && p[1] < cen[1] + 0.1 && p[1] > y0 - 0.3;
  });
  const weep = { ...sp, arr: 'spiral', fwd: 0.6, droop: 0.6, flex: 0.5, n: 30, L: sp.L * 0.85 };
  for (let i = 0; i < (spec.hang ?? 8) && low.length; i++) {
    const [s] = low[(r() * low.length) | 0],
      t = 0.45 + 0.5 * r(),
      v = i % 3 === 2 ? T.V.hang2 : weep,
      D = (spec.drop ?? 1.3) * (0.6 + 0.7 * r()),
      n = 2 + ((r() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const p = at(s, clamp(t + (r() - 0.5) * 0.35)),
        a = r() * TAU;
      strand(T, p, [Math.cos(a) * 0.7, -0.4, Math.sin(a) * 0.7], D * (0.45 + 0.7 * r()), v, {
        free: hang,
        k: v === weep ? 1 : 1.3,
        reach: 0.35,
      });
    }
  }
  for (let i = 0; i < (spec.roots ?? 0) && low.length; i++) {
    const [s] = low[(r() * low.length) | 0],
      t = 0.3 + 0.4 * r(),
      D = 0.8 + 1.2 * r();
    for (let j = 0; j < 3; j++) {
      const p = at(s, clamp(t + j * 0.06)),
        pts = [p],
        d = D * (0.6 + 0.5 * r());
      for (let k = 1; k <= 8; k++) {
        const q = [
          p[0] + 0.025 * Math.sin(k * 1.1 + i + j),
          p[1] - (d * k) / 8,
          p[2] + 0.025 * Math.cos(k * 0.9 + i * 2 + j),
        ];
        if (hang(...q) < 0) break;
        pts.push(q);
      }
      if (pts.length > 3) wood(T, pts, 0.007, 0.004, [0.1, 0.085, 0.07], 0, 4);
    }
  }
  return { pts: tr.filter((_, i) => i % 2 === 0), r: tr.filter((_, i) => i % 2 === 0).map((_, i) => rad(i / 12)) };
}
