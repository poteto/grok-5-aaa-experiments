import { undergrowth, underClaim } from './under.js';
import { huntZone, huntEdges, huntFore, shotEdges, shotFore, scatterLitter } from './dress.js';
import { rng, hash2, clamp, sat, lerp, sstep, makeNoise, TAU, sub, cross, dot, nv, nearZone, isWide } from './util.js';

export const PLACE = {
  density: 0.8,
  grass: 1,
  shrub: 1,
  forb: 1,
  sapling: 1,
  litter: 0.6,
  wood: 0.5,
  tussock: 0.5,
  juniper: 0.4,
  meadow: 0.36,
  reach: 220,
  near: 30,
  max: 40000,
  clear: 1.0,
  woodClear: 1.6,
  saplingClear: 2.5,
  far: 0.8,
  lip: 1,
  leapFloor: 0.5,
  fringe: 0.28,
  leapPad: 0.28,
  frame: 1,
  fore: 1,
  front: 0.35,
  flora: 'altai',
  scrub: 0.32,
  pounce: 24,
  restGap: 0.42,
  exitGap: 0.6,
  middle: 0.6,
  edges: 1,
  fine: 0.6,
  debris: 1,
  huntFore: 1,
  foreNear: 0.64,
  undergrowth: null,
  middleReach: 10,
  cross: 2,
};

const FLORA = {
  altai: {
    dry: ['feather', 'feather', 'needlegrass', 'feather', 'lodged'],
    mid: ['needlegrass', 'feather', 'reedgrass', 'needlegrass', 'lodged'],
    wet: ['sedge', 'reedgrass', 'sedge', 'hairgrass'],
    shade: ['hairgrass', 'low', 'needlegrass', 'low'],
    forbDry: ['wormwood', 'umbel', 'wormwood', 'umbel'],
    forbWet: ['umbel', 'umbel', 'meadowsweet', 'umbel'],
    shrubDry: ['spirea', 'rose', 'pea', 'spirea'],
    shrubMid: ['rose', 'spirea', 'pea', 'spirea'],
    shrubWet: ['willow', 'spirea', 'rose', 'willow'],
    standDry: 'meadow',
    standWet: 'sedgebed',
    thickDry: 'thicket',
    thickWet: 'carr',
    tall: 'pea',
    dryBias: 0.1,
    hero: 'feather',
  },
  boreal: {
    dry: ['hairgrass', 'reedgrass', 'low', 'lodged'],
    mid: ['reedgrass', 'hairgrass', 'sedge', 'lodged'],
    wet: ['sedge', 'cotton', 'sedge', 'reedgrass'],
    shade: ['hairgrass', 'low', 'low'],
    forbDry: ['fireweed', 'fireweed', 'umbel'],
    forbWet: ['umbel', 'meadowsweet', 'meadowsweet', 'reeds'],
    shrubDry: ['nana', 'rasp', 'hazel'],
    shrubMid: ['hazel', 'willow', 'rasp', 'nana'],
    shrubWet: ['willow', 'willow', 'nana'],
    standDry: 'sedgebed',
    standWet: 'sedgebed',
    thickDry: 'carr',
    thickWet: 'carr',
    tall: 'willow',
    hero: 'reedgrass',
  },
};

export function makeView(v) {
  const f = nv(sub(v.position, v.target).map((x) => -x)),
    r = nv(cross(f, [0, 1, 0])),
    u = cross(r, f);
  const fov = v.fovY > 3 ? (v.fovY * Math.PI) / 180 : v.fovY,
    th = Math.tan(fov / 2),
    tw = (th * 16) / 9;
  const hl = Math.hypot(f[0], f[2]) || 1;
  return {
    ...v,
    p: v.position,
    f,
    r,
    u,
    th,
    tw,
    fov,
    hx: f[0] / hl,
    hz: f[2] / hl,
    dist: Math.hypot(...sub(v.target, v.position)),
  };
}
export const proj = (v, x, y, z) => {
  const dx = x - v.p[0],
    dy = y - v.p[1],
    dz = z - v.p[2],
    d = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
  return [
    (dx * v.r[0] + dy * v.r[1] + dz * v.r[2]) / d / v.tw,
    (dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) / d / v.th,
    d,
  ];
};

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax,
    dz = bz - az,
    t = sat(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

export function makeGuard(env, views) {
  const route = env.route,
    H = env.height;
  const lines = [route, ...(env.planned?.length > 1 ? [env.planned] : [])];
  const segs = [];
  for (const l of lines) for (let i = 0; i < l.length - 1; i++) segs.push([l[i][0], l[i][1], l[i + 1][0], l[i + 1][1]]);
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const l of lines)
    for (const p of l) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[1]);
      z1 = Math.max(z1, p[1]);
    }
  const routeD = (x, z) => {
    const out = Math.max(x0 - x, x - x1, z0 - z, z - z1, 0);
    if (out > 12) return out;
    let m = 1e9;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const d = segDist(x, z, s[0], s[1], s[2], s[3]);
      if (d < m) m = d;
    }
    return m;
  };
  const C = [];
  for (const v of views) {
    const pts = (v.watch || []).filter((w) => {
      const q = proj(v, w[0], w[1], w[2]);
      return q[2] > 0.5 && Math.abs(q[0]) < 1.3 && Math.abs(q[1]) < 1.5;
    });
    if (!pts.length) continue;
    let a0 = 1e9,
      a1 = -1e9,
      dn = 1e9,
      df = 0,
      lo = 1e9,
      hi = -1e9;
    const base = Math.atan2(v.hz, v.hx),
      ang = (x, z) => {
        let a = Math.atan2(z - v.p[2], x - v.p[0]) - base;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        return a;
      };
    for (const w of pts) {
      const d = Math.hypot(w[0] - v.p[0], w[2] - v.p[2]),
        a = ang(w[0], w[2]),
        m = (w[3] || 0.6) / d;
      a0 = Math.min(a0, a - m);
      a1 = Math.max(a1, a + m);
      dn = Math.min(dn, d);
      df = Math.max(df, d);
      const g = H(w[0], w[2]);
      lo = Math.min(lo, (g + 0.08 - v.p[1]) / d);
      hi = Math.max(hi, (g + (w[4] || 0.6) - v.p[1]) / d);
    }
    const K = {
      v,
      ang,
      a0,
      a1,
      dn,
      df,
      lo,
      hi,
      wide: dn * v.th > 9 || (v.fov > 0.5 && dn > 30) || dn > 45,
      half: Math.atan(v.tw),
    };
    {
      const NB = 32,
        w = (a1 - a0) / NB,
        N0 = new Float32Array(NB).fill(1e9),
        N1 = new Float32Array(NB),
        L0 = new Float32Array(NB).fill(1e9);
      for (const q of pts) {
        const d = Math.hypot(q[0] - v.p[0], q[2] - v.p[2]),
          a = ang(q[0], q[2]),
          m = (q[3] || 0.6) / d,
          l = (H(q[0], q[2]) + 0.08 - v.p[1]) / d;
        for (
          let i = clamp(Math.floor((a - m - a0) / w), 0, NB - 1);
          i <= clamp(Math.floor((a + m - a0) / w), 0, NB - 1);
          i++
        ) {
          N0[i] = Math.min(N0[i], d);
          N1[i] = Math.max(N1[i], d);
          L0[i] = Math.min(L0[i], l);
        }
      }
      for (let i = 0; i < NB; i++)
        if (N0[i] > 1e8) {
          N0[i] = dn;
          N1[i] = df;
          L0[i] = lo;
        }
      K.bin = (a) => {
        const i = clamp(Math.floor((a - a0) / w), 0, NB - 1);
        return [N0[i], N1[i], L0[i]];
      };
    }
    const lp = pts.filter((w) => w[5]);
    if (lp.length) {
      let b0 = 1e9,
        b1 = -1e9,
        e0 = 1e9,
        e1 = 0,
        l0 = 1e9,
        h0 = -1e9;
      const S = lp.map((w) => {
        const d = Math.hypot(w[0] - v.p[0], w[2] - v.p[2]),
          a = ang(w[0], w[2]),
          g = H(w[0], w[2]);
        b0 = Math.min(b0, a);
        b1 = Math.max(b1, a);
        e0 = Math.min(e0, d);
        e1 = Math.max(e1, d);
        l0 = Math.min(l0, (g + 0.05 - v.p[1]) / d);
        h0 = Math.max(h0, (g + (w[4] || 1.6) - v.p[1]) / d);
        return { a, d, g, y: w[1] };
      });
      const dm = (e0 + e1) / 2,
        m = (env.leapPad ?? 0.55) / dm,
        NB = 48,
        c0 = b0 - m,
        c1 = b1 + m,
        under = new Float32Array(NB).fill(1e9);
      const body = 0.14 / dm;
      for (let i = 0; i < NB; i++) {
        const a = c0 + ((c1 - c0) * (i + 0.5)) / NB;
        for (const q of S) {
          const off = Math.abs(a - q.a);
          const drop = off < body ? 0.24 : 0.24 - 0.5 * sat((off - body) / (m - body + 1e-6));
          if (off > m) continue;
          const u = Math.max(q.g + (env.leapFloor ?? 0.3), q.y - drop);
          under[i] = Math.min(under[i], (u - v.p[1]) / q.d);
        }
        if (under[i] > 1e8) under[i] = l0 + 0.25 / dm;
      }
      K.leap = { a0: c0, a1: c1, dn: e0, df: e1, lo: l0, hi: h0, under, NB };
    }
    if (v.establish && dn > 30) K.wide = true;
    C.push(K);
  }
  const sd = env.sun,
    sl = Math.hypot(sd[0], sd[2]) || 1,
    sx = sd[0] / sl,
    sz = sd[2] / sl,
    rise = sd[1] / sl;
  const imp = env.impact || [0, 0];
  const QZ = [];
  for (const m of env.quiet || []) {
    const dx = m.fox[0] - m.position[0],
      dz = m.fox[2] - m.position[2],
      d = Math.hypot(dx, dz);
    if (d < 1.5 || d > 60) continue;
    const l = QZ[QZ.length - 1];
    if (
      l &&
      l.id === m.id &&
      Math.hypot(l.x - m.fox[0], l.z - m.fox[2]) < 0.15 &&
      Math.hypot(l.cx - m.position[0], l.cz - m.position[2]) < 0.3
    )
      continue;
    const v = makeView(m),
      fw = d * v.tw,
      g = H(m.fox[0], m.fox[2]),
      rest = m.kind === 'rest';
    const hw = rest ? Math.min(env.restGap ?? 0.42, fw * 0.35) : Math.min(env.exitGap ?? 0.7, fw * 0.25);
    if (hw <= 0) continue;
    QZ.push({
      id: m.id,
      rest,
      x: m.fox[0],
      z: m.fox[2],
      cx: m.position[0],
      cy: m.position[1],
      cz: m.position[2],
      ux: dx / d,
      uz: dz / d,
      d,
      hw,
      reach: rest ? 14 : 18,
      lo: (g - m.position[1]) / d,
      hi: (g + 0.55 - m.position[1]) / d,
    });
  }
  const quiet = (x, z, y, r = 0.1, mode = 0) => {
    let c = 99;
    for (const q of QZ) {
      if (mode === 1 && q.rest) continue;
      const dx = x - q.cx,
        dz = z - q.cz,
        al = dx * q.ux + dz * q.uz,
        b = al - q.d;
      if (b < -0.3 || b > q.reach) continue;
      const k = al / q.d,
        off = Math.abs(-dx * q.uz + dz * q.ux) / k - q.hw - Math.min(r, 0.5) / k;
      if (off > 0.7) continue;
      const below = Math.max(0, q.cy + q.lo * al - y - 0.05),
        e = Math.max(0, off),
        tail = Math.max(0, b - q.reach + 4) * 0.5;
      if (q.rest) {
        c = Math.min(c, (mode === 2 && b > 11 ? Math.max(below, 0.5) : below) + e * 2.5 + tail);
        continue;
      }
      if (mode === 1 && (y - q.cy) / al > q.hi) continue;
      c = Math.min(c, Math.max(below, mode ? 0.55 : 0) + e * 2 + tail);
    }
    return c;
  };
  const keep = env.keepOut || [];
  const room = (x, z, y, r = 0.2, mode = 0) => {
    let c = 99;
    const rd = routeD(x, z);
    if (rd < 8) {
      const di = Math.hypot(x - imp[0], z - imp[1]),
        e = rd - env.clear - r * 0.3;
      c = e < 0 || di < Math.max(1.2, env.clear) + r * 0.4 ? 0 : 0.3 + e * 1.0;
    }
    for (const q of keep) if (Math.hypot(x - q.x, z - q.z) < q.r + r * 0.5) return 0;
    if (env.vista) c = Math.min(c, env.vista(x, z, y));
    if (QZ.length) c = Math.min(c, quiet(x, z, y, r, mode));
    for (const k of C) {
      const dx = x - k.v.p[0],
        dz = z - k.v.p[2],
        d = Math.hypot(dx, dz);
      if (d < 1.0 + r) return 0;
      if (d > k.df + 60) continue;
      const a = k.ang(x, z),
        m = r / Math.max(d, 0.5);
      const J = k.leap;
      if (J && !k.wide && !mode && a > J.a0 - m - 0.6 / J.df && a < J.a1 + m + 0.6 / J.df) {
        if (d < J.df + 0.5) {
          if (a > J.a0 - m && a < J.a1 + m) c = Math.min(c, Math.max(0, k.v.p[1] + J.lo * d - y - 0.05));
        } else {
          const b = d - J.df,
            reach = env.pounce ?? 16;
          if (b < reach * 1.8) {
            const w = (J.a1 - J.a0) / J.NB,
              i0 = clamp(Math.floor((a - m - J.a0) / w), 0, J.NB - 1),
              i1 = clamp(Math.floor((a + m - J.a0) / w), 0, J.NB - 1);
            let u = 1e9;
            for (let i = i0; i <= i1; i++) u = Math.min(u, J.under[i]);
            const out = Math.max(0, J.a0 - (a + m), a - m - J.a1) * d;
            c = Math.min(
              c,
              Math.max(b > 1 ? (env.fringe ?? 0.16) * (b > 3 ? 1 : 0.8) : 0, k.v.p[1] + u * d - y) +
                out * 4 +
                Math.max(0, b - reach) * 0.6,
            );
          }
        }
      }
      if (d > k.df + 14) continue;
      if (a < k.a0 - m || a > k.a1 + m) continue;
      const [, df, lo] = k.bin(a);
      if (mode && (J || d >= df)) continue;
      if (d < df) {
        const top = k.v.p[1] + lo * d - y;
        c = Math.min(c, k.wide || df * k.v.th > 3.5 ? Math.max(top, 0.4) : Math.max(0, top));
      } else if (!k.wide && !J) {
        const b = d - df,
          edge = Math.min(a - k.a0, k.a1 - a) * d;
        const line = k.v.p[1] + (lo + 0.3 / df) * d - y,
          ease = k.v.holds ? 0.12 : 0.4;
        if (edge > -0.2)
          c = Math.min(
            c,
            Math.max(0.25 + b * b * 0.03, line) + Math.max(0, b - 2) * ease + Math.max(0, 0.6 - edge) * 0.6,
          );
      }
    }
    const ux = (x - imp[0]) * sx + (z - imp[1]) * sz,
      uc = Math.abs(-(x - imp[0]) * sz + (z - imp[1]) * sx);
    if (ux > 0 && ux < 25 && uc < 2)
      c = Math.min(c, Math.max(1.3, ux * rise * 1.1 + (imp[2] ?? 0) - y + 0.7) + Math.max(0, uc - 1.2));
    return c;
  };
  const front = (x, z, y) => {
    let c = 99;
    for (const k of C) {
      if (k.wide) continue;
      const dx = x - k.v.p[0],
        dz = z - k.v.p[2],
        d = Math.hypot(dx, dz);
      if (d > k.dn - 0.5) continue;
      const a = Math.abs(k.ang(x, z));
      if (a > k.half * 1.25 + 0.05) continue;
      const e = sstep(0.7, 1.15, a / k.half);
      if (e < 0.3) return -1;
      const line =
        k.v.p[1] + (k.v.f[1] / Math.max(0.2, Math.hypot(k.v.f[0], k.v.f[2])) - k.v.th * (0.75 - 0.35 * e)) * d - y;
      c = Math.min(c, Math.max(0.1, Math.min(line, 0.2 + 0.3 * e)));
    }
    return c;
  };
  return { routeD, room, front, quiet, corridors: C };
}

function grid(cx, cz, half, n) {
  const cs = (2 * half) / n,
    x0 = cx - half,
    z0 = cz - half;
  const G = {
    n,
    cs,
    x0,
    z0,
    half,
    f: {},
    make(k) {
      return (G.f[k] = new Float32Array(n * n));
    },
    at(k, x, z) {
      const A = G.f[k];
      let u = clamp((x - x0) / cs - 0.5, 0, n - 1.001),
        v = clamp((z - z0) / cs - 0.5, 0, n - 1.001);
      const i = u | 0,
        j = v | 0;
      u -= i;
      v -= j;
      const o = j * n + i;
      return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + n] * (1 - u) + A[o + n + 1] * u) * v;
    },
    inside: (x, z) => Math.abs(x - cx) < half - cs && Math.abs(z - cz) < half - cs,
    X: (i) => x0 + (i + 0.5) * cs,
    Z: (j) => z0 + (j + 0.5) * cs,
  };
  return G;
}
function blur(A, n, r) {
  const T = new Float32Array(n * n),
    O = new Float32Array(n * n),
    w = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    const S = pass ? O : A;
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += S[j * n + clamp(i, 0, n - 1)];
      for (let i = 0; i < n; i++) {
        T[j * n + i] = s * w;
        s += S[j * n + Math.min(n - 1, i + r + 1)] - S[j * n + Math.max(0, i - r)];
      }
    }
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = -r; j <= r; j++) s += T[clamp(j, 0, n - 1) * n + i];
      for (let j = 0; j < n; j++) {
        O[j * n + i] = s * w;
        s += T[Math.min(n - 1, j + r + 1) * n + i] - T[Math.max(0, j - r) * n + i];
      }
    }
  }
  return O;
}

export function place(lib, I, env, over = {}) {
  const P = { ...PLACE, ...over },
    FL = FLORA[P.flora] || FLORA.altai,
    seed = env.seed || 1;
  const t0 = performance.now();
  const H = env.height,
    N = makeNoise(seed * 31 + 7),
    R = rng(seed * 977 + 5);
  const views = env.views.map(makeView);
  const sd = env.sun,
    sl = Math.hypot(sd[0], sd[2]) || 1,
    sx = sd[0] / sl,
    sz = sd[2] / sl;
  const windAz = env.windAz ?? 0.6;
  const [cx, cz] = env.center || [0, 0];
  const guard = makeGuard(
    {
      ...env,
      clear: P.clear,
      pounce: P.pounce,
      leapPad: P.leapPad,
      leapFloor: P.leapFloor,
      fringe: P.fringe,
      restGap: P.restGap,
      exitGap: P.exitGap,
    },
    views,
  );
  const stats = { groups: {} };
  const REF = Math.tan((15 * Math.PI) / 180);
  const effAt = (x, y, z) => {
    let e = 60 + Math.hypot(x - cx, z - cz) * 1.5;
    for (const v of views) {
      const dx = x - v.p[0],
        dy = y - v.p[1],
        dz = z - v.p[2],
        d = dx * v.f[0] + dy * v.f[1] + dz * v.f[2];
      const dist = Math.hypot(dx, dy, dz);
      let q = (dist * v.th) / REF;
      if (d < -2) q = Math.max(q, 30) * 4 + 20;
      else {
        const X = Math.abs(dx * v.r[0] + dz * v.r[2]) / (Math.max(d, 0.1) * v.tw);
        const Y = (dx * v.u[0] + dy * v.u[1] + dz * v.u[2]) / (Math.max(d, 0.1) * v.th);
        const o = Math.max(X - 1.15 - (v.pan || 0), -Y - 1.6, 0);
        if (o > 0) q = q * (1 + o * 3) + o * 40;
      }
      if (q < e) e = q;
    }
    return e;
  };
  const hidden = (x, y, z, hgt) => {
    let any = false;
    for (let vi = 0; vi < views.length; vi++) {
      const v = views[vi];
      if (v.k && v.k !== 9 && vi % 2) continue;
      const dx = x - v.p[0],
        dz = z - v.p[2],
        d = Math.hypot(dx, dz);
      if (d < 12) return false;
      if ((dx * v.hx + dz * v.hz) / d < Math.cos(Math.min(1.5, Math.atan(v.tw) + 0.25))) continue;
      any = true;
      const ty = y + hgt - v.p[1];
      let blocked = false;
      for (let s = 0.15; s < 0.97; s += 0.07) {
        const px = v.p[0] + dx * s,
          pz = v.p[2] + dz * s,
          G = near.inside(px, pz) ? near : far;
        if (G.at('h', px, pz) > v.p[1] + ty * s + 0.3) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return false;
    }
    return any;
  };
  const build = (half, n) => {
    const G = grid(cx, cz, half, n),
      h = G.make('h'),
      br = G.make('brush'),
      tr = G.make('tree'),
      dd = G.make('dead'),
      rk = G.make('rock'),
      ef = G.make('eff'),
      ok = G.make('ok');
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = G.X(i),
          z = G.Z(j),
          o = j * n + i,
          y = H(x, z);
        h[o] = y;
        const e = (ef[o] = effAt(x, y, z));
        if (e > P.reach * 1.3 && half > 100) {
          ok[o] = 0;
          continue;
        }
        const c = env.cover(x, z) || {};
        br[o] = sat(c.brush || 0);
        tr[o] = sat((c.birch || 0) + (c.spruce || 0) + (c.pine || 0) + (c.larch || 0));
        dd[o] = sat(c.dead || 0);
        rk[o] = env.rock ? sat(env.rock(x, z) || 0) : 0;
        ok[o] = env.bare && env.bare(x, z, y, c) ? 0 : 1;
      }
    return G;
  };
  const near = build(48, 96),
    far = build(P.reach, 128);
  {
    const v = [];
    for (const G of [near, far])
      for (let i = 0; i < G.f.brush.length; i += 3) if (G.f.brush[i] > 0.02) v.push(G.f.brush[i]);
    v.sort((a, b) => a - b);
    var bnorm = 1 / clamp(v[(v.length * 0.85) | 0] || 0.6, 0.3, 1);
    stats.bnorm = bnorm;
  }
  for (const G of [near, far]) {
    const n = G.n,
      f = G.f,
      cs = G.cs;
    const hb = blur(f.h, n, Math.max(1, Math.round((G === near ? 6 : 20) / cs))),
      tb = blur(f.tree, n, Math.max(1, Math.round(8 / cs))),
      rb = blur(f.rock, n, 2);
    const wet = G.make('wet'),
      sunny = G.make('sunny'),
      edge = G.make('edge'),
      slope = G.make('slope'),
      gx = G.make('gx'),
      gz = G.make('gz'),
      rkn = G.make('rkn'),
      tbF = G.make('tb');
    tbF.set(tb);
    const amp = G === near ? 0.8 : 3;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = j * n + i,
          a = f.h[j * n + Math.max(0, i - 1)],
          b = f.h[j * n + Math.min(n - 1, i + 1)],
          c = f.h[Math.max(0, j - 1) * n + i],
          d = f.h[Math.min(n - 1, j + 1) * n + i];
        gx[o] = (b - a) / (2 * cs);
        gz[o] = (d - c) / (2 * cs);
        slope[o] = Math.hypot(gx[o], gz[o]);
        const x = G.X(i),
          z = G.Z(j);
        wet[o] = sat(0.4 + ((hb[o] - f.h[o]) / amp) * 0.6 + 0.35 * N.fbm2(x / 23 + 50, z / 23, 2) - slope[o] * 0.5);
        const face = -(gx[o] * sx + gz[o] * sz);
        const ui = clamp(Math.round(i - (sx * 8) / cs), 0, n - 1),
          uj = clamp(Math.round(j - (sz * 8) / cs), 0, n - 1);
        const rim = sat((tb[uj * n + ui] - f.tree[o]) * 3 + 0.0);
        edge[o] = sat(Math.max(rim, 1 - Math.abs(tb[o] - 0.3) / 0.3));
        sunny[o] = sat(0.5 + face * 2.5 - f.tree[o] * 0.6 + rim * 0.4);
        rkn[o] = sat(rb[o] * 2 - f.rock[o]);
      }
  }
  const Gat = (x, z) => (near.inside(x, z) ? near : far);
  const hAt = (x, z) => (near.inside(x, z) ? near.at('h', x, z) : far.at('h', x, z));
  const HZ = [];
  for (const v of views) {
    if (
      HZ.some(
        (h) =>
          h.v.id === v.id &&
          Math.hypot(h.v.p[0] - v.p[0], h.v.p[2] - v.p[2]) < 1.5 &&
          Math.abs(h.v.hx * v.hx + h.v.hz * v.hz) > 0.97,
      )
    )
      continue;
    const base = Math.atan2(v.hz, v.hx),
      hw = Math.atan(v.tw) * 1.5 + 0.12,
      NA = 96,
      ND = 64,
      D0 = 2,
      Q = 1.085;
    const E = new Float32Array(NA * ND);
    for (let i = 0; i < NA; i++) {
      const a = base - hw + (2 * hw * i) / (NA - 1),
        ux = Math.cos(a),
        uz = Math.sin(a);
      let m = -1e9,
        d = D0;
      for (let j = 0; j < ND; j++, d *= Q) {
        E[i * ND + j] = m;
        const y = hAt(v.p[0] + ux * d, v.p[2] + uz * d);
        m = Math.max(m, (y - v.p[1]) / d);
      }
    }
    HZ.push({ v, base, hw, NA, ND, D0, lq: Math.log(Q), E });
  }
  const seen = (x, y, z, h, r) => {
    let best = 0;
    for (const Z of HZ) {
      const v = Z.v,
        dx = x - v.p[0],
        dz = z - v.p[2],
        d = Math.hypot(dx, dz);
      if (d < 4) return 999;
      let a = Math.atan2(dz, dx) - Z.base;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) > Z.hw + r / d) continue;
      const q = proj(v, x, y + h, z);
      if (q[1] < -1.15 - r / d / v.th) continue;
      const i = clamp(Math.round(((a + Z.hw) / (2 * Z.hw)) * (Z.NA - 1)), 0, Z.NA - 1),
        j = clamp(Math.floor(Math.log(d / Z.D0) / Z.lq), 0, Z.ND - 1);
      const hid = Math.min(
        Z.E[i * Z.ND + j],
        Z.E[Math.max(0, i - 1) * Z.ND + j],
        Z.E[Math.min(Z.NA - 1, i + 1) * Z.ND + j],
      );
      const show = Math.min(h, y + h - (v.p[1] + hid * d) + 0.1 + d * 0.004);
      if (show <= 0) continue;
      best = Math.max(best, (Math.max(show, Math.min(r, show * 2)) / (d * v.th)) * 540);
    }
    return best;
  };
  const anchors = [];
  for (const t of env.trees || [])
    if (Math.hypot(t.x - cx, t.z - cz) < 90)
      anchors.push({ k: 'tree', x: t.x, z: t.z, r: t.r || 0.15, h: t.h, conifer: !!t.conifer });
  for (const l of env.logs || []) if (Math.hypot(l.x - cx, l.z - cz) < 90) anchors.push({ k: 'log', ...l });
  for (const l of env.rocks || []) if (Math.hypot(l.x - cx, l.z - cz) < 120) anchors.push({ k: 'rock', ...l });
  const occ = new Map(),
    OC = 2,
    okey = (i, j) => (i + 4096) * 8192 + j + 4096;
  const occupy = (x, z, r, hard) => {
    const k = okey(Math.floor(x / OC), Math.floor(z / OC));
    let l = occ.get(k);
    if (!l) occ.set(k, (l = []));
    l.push(x, z, r, hard);
  };
  const free = (x, z, r, soft = 1, among = 0) => {
    const i0 = Math.floor(x / OC),
      j0 = Math.floor(z / OC);
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const l = occ.get(okey(i0 + i, j0 + j));
        if (l)
          for (let q = 0; q < l.length; q += 4) {
            if (among && l[q + 3] === 2) continue;
            const m = l[q + 3] ? l[q + 2] + r * 0.5 : (l[q + 2] + r) * soft;
            if (m > 0 && (l[q] - x) ** 2 + (l[q + 1] - z) ** 2 < m * m) return false;
          }
      }
    return true;
  };
  for (const a of anchors) {
    if (a.k === 'tree') occupy(a.x, a.z, a.r + 0.05, 1);
    else if (a.k === 'rock') occupy(a.x, a.z, a.r * 0.8, a.low ? 2 : 1);
    else
      for (let s = -0.5; s <= 0.5; s += 0.5 / Math.max(1, a.L))
        occupy(a.x + Math.cos(a.ang) * a.L * s, a.z + Math.sin(a.ang) * a.L * s, (a.r || 0.15) + 0.05, 1);
  }
  const pickA = (g, h, Rr = R) => {
    const L = lib.groups[g];
    if (!L) return null;
    if (!h) return L[(Rr() * L.length) | 0];
    let best = L[0],
      bv = 1e9;
    for (const A of L) {
      const v = Math.abs(Math.log(A.top / h)) + Rr() * 0.35;
      if (v < bv) {
        bv = v;
        best = A;
      }
    }
    return best;
  };
  const site = (x, z) => {
    const G = Gat(x, z);
    return {
      G,
      brush: sat(G.at('brush', x, z) * bnorm),
      tree: G.at('tree', x, z),
      tb: G.at('tb', x, z),
      dead: G.at('dead', x, z),
      rock: G.at('rock', x, z),
      rkn: G.at('rkn', x, z),
      wet: G.at('wet', x, z),
      sunny: G.at('sunny', x, z),
      edge: G.at('edge', x, z),
      slope: G.at('slope', x, z),
      ok: G.at('ok', x, z),
      eff: G.at('eff', x, z),
    };
  };
  const leanAt = (x, z) => windAz + N.simplex2(x / 14 + 9, z / 14) * 1.1;
  const toneAt = (x, z, k = 1) => {
    const a = N.simplex2(x / 9 - 30, z / 9),
      b = N.simplex2(x / 31, z / 31 + 70),
      v = (0.95 + 0.2 * a) * k * R.range(0.85, 1.1);
    return [v * (1 + 0.08 * b), v, v * (1 - 0.1 * b)];
  };
  let close = null,
    landing = null,
    listen = null;
  const left = [];
  if (lib.groups.sparse && env.arc?.length)
    for (const HV of env.hunt || []) {
      const va = makeView(HV.after),
        vb = makeView(HV.before),
        rest = (HV.rest?.length ? HV.rest : [HV.after]).map(makeView);
      const fq = rest.map((w) => proj(w, w.fox[0], H(w.fox[0], w.fox[2]), w.fox[2])),
        dF = fq[fq.length >> 1][2];
      if (dF < 2 || dF * va.tw > 2.6) continue;
      const A0 = env.arc[0],
        A1 = env.arc[env.arc.length - 1],
        dir = proj(va, A1[0], A1[1], A1[2])[0] >= proj(va, A0[0], A0[1], A0[2])[0] ? 1 : -1;
      const us = rest.map((w) => proj(va, w.fox[0], H(w.fox[0], w.fox[2]), w.fox[2])[0] * dir).sort((p, q) => p - q);
      const uF = us[Math.floor((us.length - 1) * 0.6)],
        perM = 1 / (dF * va.tw);
      const gap = clamp((1 - uF) / perM - 0.5, 0.4, P.restGap + 0.1);
      landing = { HV, va, vb, dir, dF, uF, perM, gap };
      close = (x, y, z) => {
        const q = proj(va, x, y + 0.3, z);
        if (q[2] < dF - 1 || q[2] > dF + 30 || q[1] < -1.6 || q[1] > 1.6) return 0;
        if (q[0] * dir > uF - 0.3 && q[0] * dir < 1.3) return q[2] < dF + 12 ? 2 : 3;
        if (Math.abs(q[0]) < 1.1) return 1;
        const p = proj(vb, x, y + 0.3, z);
        return p[2] > 0 && Math.abs(p[0]) < 1.1 ? 1 : 0;
      };
      break;
    }
  const Z = lib.groups.tuft ? huntZone(env, P, makeView, proj) : null;
  const placed = [];
  const put = (g, x, z, o = {}) => {
    if (I.n >= P.max) return false;
    const G = Gat(x, z);
    if (!o.force) {
      if (G.at('ok', x, z) < 0.5 || G.at('rock', x, z) > (o.rock ?? 0.45) || G.at('slope', x, z) > 0.95) return false;
    }
    let A = o.A || pickA(g, o.h);
    if (!A) return false;
    let s = o.s ?? (o.h ? clamp(o.h / A.top, 0.7, 1.35) : R.range(0.85, 1.2));
    const y = o.y ?? H(x, z);
    if (Z && !o.edge && Math.hypot(x - cx, z - cz) < 60) {
      const e = Z.out(x, y, z, Math.min(A.foot * s, 1.2) * (A.soft ? 0.3 : 0.7), A.top * s * (o.sy ?? 1), A.soft);
      if (e < 0) return false;
      if (e < 9 && !o.force) {
        if (e < 0.25 || SHRUBBY[g] || g === 'umbel' || g === 'sapling' || A.stand || DENSE[g]) {
          if (e < 0.3 || R() < 0.7 || A.stand) return false;
        }
        if (DENSE[g] || g === 'sparse' || g === 'weed') {
          const h = clamp(A.top * s, 0.2, 0.7);
          g = R() < 0.5 ? 'tuft' : 'fray';
          A = pickA(g, h);
          s = clamp(h / A.top, 0.75, 1.3);
          o = { ...o, sy: 1, low: 'fray', open: 1, rk: 0.3 };
        }
      }
    }
    if (
      lib.groups.tuft &&
      composing &&
      !o.force &&
      !o.A &&
      P.fine > 0 &&
      (FINE[g] || g === 'weed' || g === 'lone' || g === 'sunk') &&
      Math.hypot(x - cx, z - cz) < 30 &&
      R() < P.fine
    ) {
      const h = A.top * s * (o.sy ?? 1);
      if (h < 0.95) {
        g = h < 0.2 ? 'stalk' : g === 'weed' || g === 'lone' || g === 'wisp' || g === 'bent' ? 'fray' : 'tuft';
        A = pickA(g, h);
        s = clamp(h / A.top, 0.7, 1.4);
        o = { ...o, sy: 1, low: 'fray' };
      }
    }
    if (!o.force && !o.open && close && Math.hypot(x - cx, z - cz) < 36) {
      const w = close(x, y, z);
      if (w) {
        if (w === 2) return false;
        if (w === 3 && (A.stand || (!OPEN[g] && !DENSE[g] && g !== 'sunk' && R() < 0.8) || (DENSE[g] && R() < 0.5)))
          return false;
        if (DENSE[g] || A.stand) {
          if (A.stand || g === 'sward' || g === 'trail' || R() < (o.foot ? 0.6 : 0.35)) return false;
          const h = clamp(A.top * s * (o.sy ?? 1), 0.22, 0.8);
          g = 'sparse';
          A = pickA(g, h);
          s = clamp(h / A.top, 0.75, 1.25);
          o = { ...o, sy: 1, low: 'sparse', rk: 0.4 };
        }
      }
    }
    let mode = o.open || 0;
    if (listen && !o.force && !mode && (OPEN[g] || DENSE[g]) && listen(x, y, z)) return false;
    if (
      !o.force &&
      !mode &&
      lib.groups.lone &&
      (GRASSY[g] || SHRUBBY[g] || g === 'umbel') &&
      guard.quiet(x, z, y, 0.1) < 0.3
    ) {
      if (R() > 0.2 || left.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.8)) return false;
      const h = R.range(0.25, 0.45);
      g = lib.groups.fray ? 'fray' : R() < 0.6 ? 'lone' : 'sparse';
      A = pickA(g, h);
      s = clamp(h / A.top, 0.75, 1.25);
      mode = 2;
      o = { ...o, sy: 1, strict: true, rk: 0.3, soft: 0 };
    }
    const r = A.foot * s;
    let room = o.force ? 99 : guard.room(x, z, y, Math.min(r, 1.2) * (o.rk ?? 0.6), mode);
    if (env.room && !o.force) room = Math.min(room, env.room(x, z, y, r, A.top * s, g));
    if (claim && !o.force && !o.edge && claim(x, y, z, composing ? 6 : 2)) return false;
    if (
      !o.force &&
      !composing &&
      !o.foot &&
      heldView &&
      Math.hypot(x - cx, z - cz) < 30 &&
      heldView.some((v) => {
        const q = proj(v, x, y + 0.3, z);
        return q[2] > 0 && Math.abs(q[0]) < 1.05;
      })
    )
      return false;
    if (!o.force && !composing) {
      const fr = guard.front(x, z, y);
      if (fr < 99) {
        if (fr < 0 || R() > P.front || g === 'branch' || g === 'twigs' || g === 'litter') return false;
        room = Math.min(room, fr);
      }
    }
    let sy = o.sy ?? 1;
    if (!o.force && !GRASSY[g]) {
      const rd = guard.routeD(x, z);
      if (
        rd <
        (g === 'sapling'
          ? P.saplingClear
          : g === 'sprig' || g === 'umbel' || g === 'wormwood'
            ? P.clear + 0.3
            : P.woodClear)
      )
        return false;
    }
    if (A.top * s * sy > room) {
      if (room < 0.08 || o.strict) return false;
      const alt =
        o.low ||
        (LOWLY[g] ? g : GRASSY[g] ? (R() < 0.5 ? 'low' : null) : SHRUBBY[g] ? (R() < 0.3 ? 'sprig' : null) : null);
      if (!alt) return false;
      A = pickA(alt, room * 0.8);
      g = alt;
      s = clamp((room * R.range(0.6, 0.95)) / A.top, 0.55, 1.2);
      if (A.top * s > room * 1.05) return false;
    }
    if (
      !o.force &&
      !composing &&
      env.seenPx &&
      env.seenPx(x, y + A.top * s * 0.5, z, Math.max(A.top, A.foot) * s + 1) <= 0
    )
      return false;
    if (
      !o.force &&
      !composing &&
      views.length &&
      seen(x, y, z, A.top * s * sy, A.foot * s) < (o.minSeen ?? (A.stand ? 2.5 : 4))
    )
      return false;
    if (!o.force && !free(x, z, A.foot * s, o.soft ?? 0)) return false;
    if (o.soft) occupy(x, z, A.foot * s, 0);
    if (mode === 2) left.push([x, z]);
    const e = Math.max(0.4, Math.min(2, A.foot * s));
    let gx, gz;
    if (A.flat || A.foot * s > 0.5) {
      gx = (H(x + e, z) - H(x - e, z)) / (2 * e);
      gz = (H(x, z + e) - H(x, z - e)) / (2 * e);
    } else {
      gx = G.at('gx', x, z);
      gz = G.at('gz', x, z);
    }
    const gl = Math.hypot(gx, gz);
    if (gl > 1.2) {
      gx *= 1.2 / gl;
      gz *= 1.2 / gl;
    }
    const rot = o.rot ?? (A.wind ? leanAt(x, z) + R.g() * 0.45 : R() * TAU);
    const k = A.flat ? 1 : 0.6;
    const sink = (A.mesh && A.flat ? 0.02 : 0.03) * s + (A.flat ? 0 : gl * 0.1) + (o.sink || 0);
    I.add(A, x, y - sink, z, s, rot, {
      sx: gx * k,
      sz: gz * k,
      sy,
      lx: o.lx || 0,
      lz: o.lz || 0,
      tint: o.tint || toneAt(x, z),
      sky: o.sky ?? 1,
      seed: o.seed ?? R(),
      sway: o.sway ?? 1,
      alpha: o.alpha ?? 1,
      tag: o.blur ? 2 : composing ? 1 : 0,
    });
    stats.groups[g] = (stats.groups[g] || 0) + 1;
    if (!A.stand && !A.small && !A.under && Math.abs(x - cx) < 30 && Math.abs(z - cz) < 30)
      placed.push({
        x,
        z,
        h: A.top * s * sy,
        kind:
          g === 'brush'
            ? 'wood'
            : GRASSY[g] || g === 'umbel' || g === 'wormwood'
              ? 'grass'
              : g === 'sapling'
                ? 'tree'
                : g === 'juniper'
                  ? 'conifer'
                  : 'wood',
        r: 0.1,
      });
    return true;
  };
  const feetAll = Object.values(env.moves || {})
    .flat()
    .map((m) => {
      const w = makeView(m),
        f = w.fox,
        q = proj(w, f[0], H(f[0], f[2]), f[2]);
      return { w, q, hw: 0.65 / Math.max(q[2], 0.5) / w.tw };
    });
  const foreCap = (x, y, z, h, skip, closeOnly) => {
    for (const e of feetAll) {
      if (e.w.id === skip || (closeOnly && !closeIds.has(e.w.id))) continue;
      const q0 = proj(e.w, x, y, z);
      if (q0[2] < 0.5 || q0[2] > e.q[2] || Math.abs(q0[0]) > 1.15 || Math.abs(e.q[0]) > 1.3) continue;
      const off = Math.abs(q0[0] - e.q[0]) - e.hw;
      h = Math.min(h, (e.q[1] - 0.03 + Math.max(0, off) * 1.2 - q0[1]) * e.w.th * q0[2]);
      if (h < 0.06) return 0;
    }
    return h;
  };
  const putLow = (g, x, z, h, o = {}) => {
    const A = pickA(g, h);
    if (!A) return false;
    const s = clamp(h / A.top, 0.6, 1.5),
      sy = clamp(h / (A.top * s), 0.6, 1.3);
    if (A.top * s * sy > h * 1.15) return false;
    return put(g, x, z, { A, s, sy, force: true, sink: -0.01, tint: [1, 0.98, 0.95], ...o });
  };
  const kept = (x, z, r = 0) => (env.keepOut || []).some((q) => Math.hypot(x - q.x, z - q.z) < q.r + r);
  const closeIds = new Set(
    Object.keys(env.moves || {}).filter((id) => {
      const M = env.moves[id],
        m = M[M.length >> 1];
      if (!m?.fox) return false;
      const w = makeView(m);
      return !isWide(w.fov, proj(w, ...w.fox)[2] * w.tw);
    }),
  );
  for (const q of env.keepOut || [])
    if (q.calm && !env.moves?.[q.shot]) {
      if (
        guard.routeD(q.x, q.z) > 8 &&
        feetAll.some((e) => {
          if (!closeIds.has(e.w.id)) return false;
          const p = proj(e.w, q.x, H(q.x, q.z), q.z);
          return p[2] > e.q[2] + 8 && Math.abs(p[0]) < 2.5;
        })
      ) {
        q.calm = false;
        q.bare = true;
      }
    }
  const hard = (env.keepOut || []).filter((q) => !q.calm || closeIds.has(q.shot));
  const keptC = (x, z, r = 0) => {
    for (const q of hard) {
      const dx = x - q.x,
        dz = z - q.z,
        rr = q.r + (q.bare ? 0 : r);
      if (dx * dx + dz * dz < rr * rr) return true;
    }
    return false;
  };
  const inCalm = (x, z) => (env.keepOut || []).some((q) => q.calm && Math.hypot(x - q.x, z - q.z) < q.r);
  const foreCapC = (x, y, z, h, skip) => (inCalm(x, z) ? foreCap(x, y, z, h, skip, true) : foreCap(x, y, z, h, skip));
  const zone = (S, x, z) => {
    const w = S.wet + N.simplex2(x / 11, z / 11 + 3) * 0.2 - (FL.dryBias || 0);
    return w > 0.62 ? 2 : w > 0.36 ? 1 : 0;
  };
  const community = (list, x, z, sc, salt) => {
    const wx = x + N.simplex2(x / sc, z / sc + salt) * sc * 0.5,
      wz = z + N.simplex2(x / sc + 40, z / sc + salt) * sc * 0.5;
    return list[hash2(Math.floor(wx / sc), Math.floor(wz / sc), salt + seed) % list.length];
  };
  const grassOf = (S, x, z) =>
    community(S.tree > 0.6 && R() < 0.6 ? FL.shade : [FL.dry, FL.mid, FL.wet][zone(S, x, z)], x, z, 7, 1);
  const shrubOf = (S, x, z) => {
    const l = [FL.shrubDry, FL.shrubMid, FL.shrubWet][zone(S, x, z)];
    return R() < 0.4 ? R.pick(l) : community(l, x, z, 9, 2);
  };
  const forbOf = (S, x, z) =>
    community(zone(S, x, z) === 2 || (S.edge > 0.5 && R() < 0.4) ? FL.forbWet : FL.forbDry, x, z, 9, 3);
  const vigour = (S, x, z) => {
    const open = 1 - S.tree * 0.75;
    const patch = N.fbm2(x / 11 + 100, z / 11, 3) * 2.0 + N.simplex2(x / 3.5, z / 3.5 + 20) * 0.4;
    const stage = sstep(40, 8, Math.hypot(x - cx, z - cz));
    const meadow = P.meadow * open * (0.55 + 0.45 * Math.max(stage, S.edge)) * sstep(0.75, 0.35, S.slope);
    return {
      g: sat((Math.max(S.brush * 0.9, meadow * (env.noMeadow ? 0 : 1)) + patch * 0.6 + S.edge * 0.15 - 0.1) * 1.3),
      b: sat(
        Math.max(S.brush * 1.15, P.scrub * open * sstep(70, 15, Math.hypot(x - cx, z - cz))) +
          S.edge * 0.3 +
          S.rkn * 0.3 +
          (S.wet - 0.5) * 0.3 +
          patch * 0.3 -
          0.12,
      ),
    };
  };
  const colony = (x, z, rad, n, g, o = {}) => {
    const S = o.S || site(x, z),
      el = o.el ?? R.range(1.2, 2.4);
    const gx = S.G.at('gx', x, z),
      gz = S.G.at('gz', x, z);
    const ax = o.ax ?? (S.slope > 0.12 ? Math.atan2(gz, gx) + Math.PI / 2 : N.simplex2(x / 30, z / 30 + 5) * 3);
    const ca = Math.cos(ax),
      sa = Math.sin(ax),
      alt = o.alt || grassOf(S, x + 9, z + 5),
      tint = toneAt(x, z),
      h0 = o.h;
    const knots = [[0, 0, 1]];
    for (let k = R.int(1, 3); k > 0; k--) knots.push([R.g() * 0.8, R.g() * 0.5, R.range(0.4, 0.8)]);
    for (let i = 0; i < n; i++) {
      const K = knots[(R() * R() * knots.length) | 0],
        stray = R() < 0.12 ? 2 : 1;
      const a = (K[0] + R.g() * 0.45 * stray) * rad * el * 0.7,
        b = (K[1] + R.g() * 0.45 * stray) * rad * 0.7;
      const px = x + a * ca - b * sa,
        pz = z + a * sa + b * ca,
        core = sat(1 - Math.hypot(a / el, b) / (rad * 1.3)) * K[2] + 0.2;
      const sp = R() < 0.75 ? g : core < 0.4 && GRASSY[g] ? 'low' : alt;
      const v = R.range(0.9, 1.1);
      put(sp, px, pz, {
        h: h0 ? h0 * (0.6 + 0.6 * core) * R.range(0.8, 1.2) : undefined,
        s: h0 ? undefined : (0.7 + 0.45 * core) * R.range(0.85, 1.15),
        tint: [tint[0] * v, tint[1] * v, tint[2] * v],
        soft: o.soft,
        low: o.low,
        minSeen: o.minSeen,
      });
    }
  };
  const brows = [];
  {
    const byShot = new Map();
    for (const v of views) {
      if (!byShot.has(v.id)) byShot.set(v.id, []);
      byShot.get(v.id).push(v);
    }
    const rank = (vs) =>
      (vs.some((v) => v.holds || guard.corridors.some((c) => c.v === v && c.leap)) ? 0 : 1) + vs[0].fov;
    for (const vs of [...byShot.values()].sort((p, q) => rank(p) - rank(q))) {
      const lv = vs.filter((q) => q.k === 9),
        v = lv[lv.length >> 1] || vs[vs.length >> 1];
      const K = guard.corridors.filter((c) => c.v.id === v.id);
      if (!K.length || K.every((c) => c.wide)) continue;
      const dS = Math.min(...K.map((c) => c.dn)),
        dF = Math.max(...K.map((c) => c.df));
      const base = Math.atan2(v.hz, v.hx);
      let a0 = 1e9,
        a1 = -1e9;
      const rel = (q) => {
        const a = Math.atan2(q.hz, q.hx) - base;
        return Math.atan2(Math.sin(a), Math.cos(a));
      };
      for (const q of vs) {
        const a = rel(q),
          hw = Math.atan(q.tw);
        a0 = Math.min(a0, a - hw);
        a1 = Math.max(a1, a + hw);
      }
      const step = clamp(0.4 / (dS + 6), 0.008, 0.04),
        cols = [];
      const subjAt = (a) => {
        let n = 1e9,
          f = 0;
        for (const c of K) {
          let b = a - rel(c.v);
          if (b < c.a0 - 0.05 || b > c.a1 + 0.05) continue;
          const q = c.bin(b);
          n = Math.min(n, q[0]);
          f = Math.max(f, q[1]);
        }
        return f ? [n, f] : [dS, Math.min(dF, dS + 1)];
      };
      for (let a = a0 - 0.01; a <= a1 + 0.01; a += step) {
        const ux = Math.cos(base + a),
          uz = Math.sin(base + a),
          [sn, sf] = subjAt(a);
        let best = -1e9,
          bd = 0,
          by = 0,
          low = 1e9;
        for (let d = Math.max(3, sf - 0.5); d < sf + 40; d += 0.5) {
          const y = hAt(v.p[0] + ux * d, v.p[2] + uz * d),
            e = (y - v.p[1]) / d;
          if (e > best) {
            best = e;
            bd = d;
            by = y;
            low = y;
          } else if (y < low) low = y;
          if (bd && by - low > 2.5 && d - bd > 6) break;
        }
        let lip = !!bd && by - low > 1.5 && bd < sf + 30,
          d2 = bd,
          y2 = by,
          crest = 0;
        const deep = sf + clamp(7 + sf * v.tw * 1.5, 9, 18);
        if (lip) {
          let e2 = -1e9;
          for (let d = bd - 1.5; d <= bd + 1.5; d += 0.25) {
            const y = H(v.p[0] + ux * d, v.p[2] + uz * d),
              e = (y - v.p[1]) / d;
            if (e > e2) {
              e2 = e;
              d2 = d;
              y2 = y;
            }
          }
        } else {
          d2 = sf + clamp(8 + sf * v.tw * 1.2, 8, 16) + N.simplex2(a * 20, 3.3) * 2.5;
          for (let d = sf + 4; d < sf + 24; d += 1)
            if (Gat(v.p[0] + ux * d, v.p[2] + uz * d).at('tree', v.p[0] + ux * d, v.p[2] + uz * d) > 0.55) {
              d2 = Math.max(sf + 6, d + 2);
              break;
            }
          y2 = H(v.p[0] + ux * d2, v.p[2] + uz * d2);
        }
        crest = d2;
        if (d2 > deep) {
          d2 = deep + N.simplex2(a * 20, 3.3) * 2;
          y2 = H(v.p[0] + ux * d2, v.p[2] + uz * d2);
          best = Math.max(best, (y2 - v.p[1]) / d2);
        }
        cols.push({
          a,
          ux,
          uz,
          d: d2,
          y: y2,
          e: lip ? Math.max(best, (y2 - v.p[1]) / d2) : (y2 - v.p[1]) / d2,
          x: v.p[0] + ux * d2,
          z: v.p[2] + uz * d2,
          sn,
          sf,
          lip,
          crest,
        });
      }
      brows.push({ v, vs, cols, got: cols, dS, dF, step, a0, a1, base, K });
    }
  }
  stats.brows = brows.length;
  stats.lip = brows.reduce((s, b) => s + b.cols.filter((c) => c.lip).length, 0);
  const browShots = new Set(brows.map((b) => b.v.id));
  const browDone = [];
  let heldView = null,
    claim = null;
  try {
    if (lib.groups.under && P.undergrowth !== 0 && P.undergrowth !== false) claim = underClaim(env, P, proj, makeView);
  } catch (e) {
    claim = null;
  }
  const rise0 = sd[1] / sl,
    trunks = anchors.filter((t) => t.k === 'tree');
  const shaded = (x, y, z) => {
    for (const t of trunks) {
      const dx = t.x - x,
        dz = t.z - z,
        al = dx * sx + dz * sz;
      if (al < 0 || al > 40) continue;
      if (Math.abs(-dx * sz + dz * sx) < t.r + 0.5 && y + al * rise0 < hAt(t.x, t.z) + (t.h || 14)) return true;
    }
    return false;
  };
  function dressBrow() {
    const roomAt = (x, z, h, r = 0.2) => {
      const y = H(x, z);
      let q = guard.room(x, z, y, r);
      if (env.room) q = Math.min(q, env.room(x, z, y, r, h, 'low'));
      return q;
    };
    const inHeld = (x, z, y, h = 0.3) => {
      if (!heldView) return false;
      for (const v of heldView) {
        const q = proj(v, x, y + h, z);
        if (q[2] > 0 && Math.abs(q[0]) < 1.05 && q[1] > -1.2 && q[1] < 1.5) return true;
      }
      return false;
    };
    const midShrubs = FL.shrubDry.concat(FL.shrubMid).filter((q) => q !== FL.tall);
    for (const B of brows) {
      const v = B.v,
        fw = B.dS * v.tw,
        tight = fw < 2.6,
        fh = B.dS * v.th;
      const JK = B.K.find((c) => c.leap);
      const colAt = (a) => B.cols[clamp(Math.round((a - B.cols[0].a) / B.step), 0, B.cols.length - 1)];
      const pt = (c, d, du = 0) => [v.p[0] + c.ux * d - c.uz * du, v.p[2] + c.uz * d + c.ux * du];
      const above = (c, x, z, up) => {
        const d = Math.hypot(x - v.p[0], z - v.p[2]);
        return v.p[1] + c.e * d - H(x, z) + (up * d) / c.d;
      };
      const uOf = (c) => ((c.a - B.a0) / (B.a1 - B.a0)) * 2 - 1;
      const aOf = (u) => B.a0 + ((u + 1) / 2) * (B.a1 - B.a0);
      const scale = clamp(fw / 2.2, 0.75, 2.4);
      const span = (B.a1 - B.a0) * (B.dS + 4);
      let l = 0,
        r = 0;
      for (const c of B.cols) {
        const [x, z] = pt(c, lerp(c.sf, c.d, 0.6));
        const f = Math.min(1.5, roomAt(x, z, 1.2));
        if (uOf(c) < 0) l += f;
        else r += f;
      }
      const r0 = env.route[0],
        r1 = env.route[Math.min(env.route.length - 1, 6)],
        face = (r1[0] - r0[0]) * v.r[0] + (r1[1] - r0[1]) * v.r[2];
      let vl = 0;
      if (env.opening && JK)
        for (const c of B.cols) {
          const [x, z] = pt(c, c.sf + 8);
          if (env.opening(x, z, H(x, z)) < 5) vl += uOf(c) < 0 ? -1 : 1;
        }
      const sunSide = sx * v.r[0] + sz * v.r[2];
      const side =
        P.side ||
        (vl ? -Math.sign(vl) : 0) ||
        (Math.abs(sunSide) > 0.4 && (sunSide > 0 ? r > l * 0.25 : l > r * 0.25) ? Math.sign(sunSide) : 0) ||
        (JK
          ? Math.abs(l - r) > 0.25 * (l + r)
            ? l > r
              ? -1
              : 1
            : Math.abs(face) > 0.3
              ? -Math.sign(face)
              : -1
          : Math.abs(face) > 0.5
            ? -Math.sign(face)
            : 1);
      B.side = side;
      const blocked = (x, z, h) =>
        (Z && Z.out(x, H(x, z), z, 0.3, h) < 0.2) ||
        (close && close(x, H(x, z), z) === 2) ||
        inHeld(x, z, H(x, z), h) ||
        browDone.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2]);
      const mine = [];
      const mark = (x, z, rad) => mine.push([x, z, rad]);
      const near2 = (x, z, rad) => mine.some((p) => Math.hypot(p[0] - x, p[1] - z) < rad + p[2] * 0.6);
      const seek = (u0, u1, f0, f1, want, o = {}) => {
        let best = null,
          bs = 0;
        for (let i = 0; i < 40; i++) {
          const u = R.range(u0, u1),
            c = colAt(aOf(u)),
            gap = Math.max(3, (o.crest ? c.crest : c.d) - c.sf),
            d = Math.max(c.sf + gap * R.range(f0, f1), c.sf + (o.minB ?? 1.2)),
            [x, z] = pt(c, d);
          if (blocked(x, z, want * 0.6) || near2(x, z, (o.gap ?? 0.8) * scale)) continue;
          const S = site(x, z);
          if (S.ok < 0.5 || S.rock > 0.5) continue;
          if (!free(x, z, 0.2)) continue;
          const rm = roomAt(x, z, want, o.r ?? 0.2),
            y = H(x, z);
          const lit = (env.sunVis ? 0.7 + 0.3 * env.sunVis(x, y + 0.4, z) : 1) * (shaded(x, y, z) ? 0.7 : 1);
          const sc =
            (Math.min(rm, want) / want) *
            R.range(0.75, 1.2) *
            lit *
            (0.85 + 0.5 * S.brush) *
            (JK ? 1.25 - 0.5 * sat((Math.abs(u) - 0.6) / 0.5) : 1);
          if (sc > bs) {
            bs = sc;
            best = { x, z, c, d, rm };
          }
        }
        return bs > (o.min ?? 0.3) ? best : null;
      };
      let e0 = -0.45,
        e1 = 0.45;
      if (JK) {
        const off = Math.atan2(
          Math.sin(Math.atan2(JK.v.hz, JK.v.hx) - B.base),
          Math.cos(Math.atan2(JK.v.hz, JK.v.hx) - B.base),
        );
        e0 = uOf({ a: JK.leap.a0 + off });
        e1 = uOf({ a: JK.leap.a1 + off });
      }
      const U = (a, b) => {
        if (!JK) return side > 0 ? [a, b] : [-b, -a];
        const f = (t) => clamp((Math.abs(t) - 0.45) / 0.65, 0, 1.1),
          g = (t) =>
            t * side > 0
              ? lerp(Math.min(e1, 0.7) - 0.08, Math.max(0.95, Math.min(1.1, e1 + 0.25)), f(t))
              : lerp(Math.max(e0, -0.7) + 0.08, Math.min(-0.95, Math.max(-1.1, e0 - 0.25)), f(t)),
          p = g(a),
          q = g(b);
        return p < q ? [p, q] : [q, p];
      };
      const back = (c) => Math.atan2(c.uz, c.ux) - Math.PI / 2;
      const e0a = aOf(e0),
        e1a = aOf(e1);
      const underArc = (x, z) => {
        if (!JK) return false;
        let a = Math.atan2(z - v.p[2], x - v.p[0]) - B.base;
        a = Math.atan2(Math.sin(a), Math.cos(a));
        return a > e0a + (e1a - e0a) * 0.1 && a < e1a - (e1a - e0a) * 0.1;
      };
      const clump = (Q, size, n, top, o = {}) => {
        const open = tight && !!lib.groups.sparse;
        const { c } = Q,
          g = o.g || (open ? 'sparse' : R() < 0.6 ? FL.hero : FL.mid[0]),
          tint = toneAt(Q.x, Q.z, 1.0);
        if (open) n = Math.max(2, Math.round(n * 0.75));
        const ax = R.range(-1.1, 1.1),
          ca = Math.cos(ax),
          sa = Math.sin(ax),
          way = JK && !o.full ? (Q.c.a > (e0a + e1a) / 2 ? 1 : -1) : R() < 0.5 ? -1 : 1;
        const at2 = (p, q) => pt(c, Q.d + (p * sa + q * ca) * size * 1.3, (p * ca - q * sa) * size);
        const nCore = Math.max(1, Math.round(n * 0.4)),
          nSide = Math.round(n * 0.25),
          nOut = Math.max(1, n - nCore - nSide);
        const one = (sp, x, z, h, k = {}) => {
          const rm = roomAt(x, z, h, 0.12);
          if (rm < 0.1 || (!o.full && rm < 0.3 && R() < 0.3)) return false;
          if (!o.full && underArc(x, z) && R() < 0.85) return false;
          const hh = Math.min(h, rm * (o.full ? R.range(0.85, 1.0) : R.range(0.7, 1.0))),
            vv = R.range(0.85, 1.12);
          let g2 = sp;
          if (open) {
            if (DENSE[g2]) g2 = 'sparse';
          } else if (hh < 0.3 && (sp === g || sp === FL.dry[2] || sp === 'reedgrass'))
            g2 = o.full || R() < 0.65 ? 'low' : 'sunk';
          return put(g2, x, z, {
            h: hh,
            tint: [tint[0] * vv, tint[1] * vv, tint[2] * vv],
            low: open ? 'sparse' : 'low',
            rk: o.full ? 0.3 : 0.4,
            ...k,
          });
        };
        const lean = R.range(0.05, 0.25);
        for (let k = 0; k < nCore; k++) {
          const [x, z] = at2(R.g() * 0.22, R.g() * 0.3),
            h = Math.max(0.14, top * R.range(0.8, 1.15));
          one(open ? g : h > 0.85 && R() < 0.25 ? 'reedgrass' : R() < 0.8 ? g : FL.dry[2], x, z, h);
        }
        const sp0 = way * R.range(0.6, 1.0),
          sq0 = R.range(-0.3, 0.7);
        for (let k = 0; k < nSide; k++) {
          const [x, z] = at2(sp0 + R.g() * 0.25, sq0 + R.g() * 0.35),
            h = Math.max(0.14, top * R.range(0.45, 0.75));
          one(R() < 0.3 ? 'bent' : R() < 0.7 ? g : 'low', x, z, h);
        }
        for (let k = 0; k < (o.full ? 1 : nOut); k++) {
          const far = R.range(0.8, tight ? 1.8 : 2.3) * (R() < 0.7 ? way : -way),
            [x, z] = at2(far, R.g() * 0.8 - 0.2),
            u = R();
          const h = Math.max(0.12, top * R.range(0.3, 0.7) * (1.2 - Math.abs(far) * 0.25));
          const sp = open
            ? u < 0.4
              ? 'lone'
              : u < 0.6
                ? 'sunk'
                : u < 0.8
                  ? 'weed'
                  : g
            : u < 0.3
              ? 'bent'
              : u < 0.55
                ? 'sunk'
                : u < 0.75
                  ? 'weed'
                  : u < 0.9
                    ? 'wisp'
                    : g;
          one(
            sp,
            x,
            z,
            sp === 'sunk' ? Math.min(h, 0.24) : sp === 'weed' ? Math.min(h, 0.5) : h,
            sp === 'wisp' || sp === g ? { lx: -c.uz * way * lean, lz: c.ux * way * lean } : {},
          );
        }
        if (o.sward !== false && !tight) {
          const [x, z] = at2(way * 0.3, -0.5);
          put('sward', x, z, {
            h: clamp(Math.min(top * 0.5, roomAt(x, z, 0.3) * 0.9), 0.12, 0.28),
            rot: back(c) + R.g() * 0.4,
            tint: [1, 1, 1],
            rk: 0.3,
          });
        }
        mark(Q.x, Q.z, size * 1.2);
      };
      const shrubs = (Q, n, h, g) => {
        g = g || (h > 1.7 ? FL.tall : R.pick(midShrubs));
        let got = 0;
        for (let k = 0; k < n * 3 && got < n; k++) {
          const [x, z] = pt(Q.c, Q.d + 0.2 + R.g() * 0.5 * scale, R.g() * 0.45 * scale);
          const hh = Math.min(h * (got ? R.range(0.6, 0.9) : 1), roomAt(x, z, h, 0.2) * 0.93);
          if (
            hh > 0.45 &&
            put(hh > 1.5 ? FL.tall : g === FL.tall ? midShrubs[0] : g, x, z, {
              h: hh,
              soft: 0.6,
              rk: 0.35,
              strict: true,
            })
          )
            got++;
        }
      };
      const stalks = (Q, n, h) => {
        let got = 0;
        for (let k = 0; k < n * 4 && got < n; k++) {
          const [x, z] = pt(Q.c, Q.d + R.g() * 0.6, R.g() * 0.4 * scale);
          const hh = Math.min(h * R.range(0.75, 1.15), roomAt(x, z, h, 0.1) * 0.95, 1.9);
          if (hh < 0.6) continue;
          const g =
            got === 1 || R() < 0.2
              ? tight && lib.groups.lone
                ? 'lone'
                : 'reedgrass'
              : got === 3
                ? FL.forbDry[0]
                : FL.forbWet[0];
          if (
            put(g, x, z, {
              h: g === 'reedgrass' ? Math.min(hh, 1.25) : g === 'lone' ? Math.min(hh, 1.0) : hh,
              strict: true,
              rk: 0.25,
            })
          )
            got++;
        }
      };
      const saplings = (Q, n, h) => {
        let got = 0;
        for (let k = 0; k < n * 6 && got < n; k++) {
          const [x, z] = pt(Q.c, Q.d + (k ? 0.3 + R.g() * 0.8 * scale : 0), k ? R.g() * 0.5 * scale : 0);
          if (guard.routeD(x, z) < P.saplingClear) continue;
          const hh = Math.min(h * (got ? R.range(0.6, 0.85) : 1), roomAt(x, z, h, 0.2) * 0.95);
          if (hh > 0.95 && put('sapling', x, z, { h: hh, soft: 0.3, strict: true, rk: 0.25 })) got++;
        }
        return got;
      };
      const rise = (Q, up, lo, hi) => clamp(above(Q.c, Q.x, Q.z, up), lo, hi);
      const D = P.lip;
      let Q;
      const HV = JK && (env.hunt || []).find((h) => h.id === v.id);
      let cornered = false;
      if (HV) {
        const vb = makeView(HV.before),
          va = makeView(HV.after),
          move = HV.move.map(makeView);
        const gnd = (w, u, d) => [w.p[0] + (w.f[0] + w.r[0] * u * w.tw) * d, w.p[2] + (w.f[2] + w.r[2] * u * w.tw) * d];
        const A0 = env.arc[0],
          A1 = env.arc[env.arc.length - 1];
        const dir = proj(v, A1[0], A1[1], A1[2])[0] >= proj(v, A0[0], A0[1], A0[2])[0] ? 1 : -1;
        const mid = [(A0[0] + A1[0]) / 2, (A0[2] + A1[2]) / 2],
          dM = Math.hypot(mid[0] - v.p[0], mid[1] - v.p[2]);
        const uM = proj(v, mid[0], H(mid[0], mid[1]), mid[1])[0];
        const foxTop = (w, f) => {
          const g = H(f[0], f[2]);
          return [proj(w, f[0], g, f[2]), proj(w, f[0], f[1] + 0.25, f[2])];
        };
        const crosses = (x, y, z, h) =>
          move.some((w) => {
            const q0 = proj(w, x, y, z),
              q1 = proj(w, x, y + h, z);
            if (q0[2] < 0.5 || Math.abs(q0[0]) > 1.1) return false;
            const [f0, f1] = foxTop(w, w.fox);
            const hw = 0.4 / f0[2] / w.tw;
            return Math.abs(q0[0] - f0[0]) < hw && q1[1] > f0[1] + 0.02 && q0[1] < f1[1];
          });
        if (P.frame > 0 && lib.groups.corner && !(Z && P.huntFore > 0))
          for (const [w, sd, back, lift] of [
            [vb, -dir, 0.43, 0.24],
            [va, dir, 0.36, 0.19],
          ]) {
            let best = null,
              bs = 1e9;
            let u = sd * 0.86;
            const want = -1 + 2 * lift;
            for (const C of env.clumps || []) {
              if (C.done) continue;
              const y = H(C.x, C.z),
                q = proj(w, C.x, y, C.z),
                h = (want - q[1]) * w.th * q[2];
              if (
                q[2] < 2.5 ||
                q[2] > dM - 2 ||
                q[0] * sd < 0.6 ||
                q[0] * sd > 1.15 ||
                h < 0.15 ||
                h > 1.2 ||
                q[1] > -0.8
              )
                continue;
              if (guard.routeD(C.x, C.z) < 1.5 || kept(C.x, C.z, 0.3)) continue;
              C.done = B;
              u = sd * clamp(Math.abs(q[0]), 0.72, 0.86);
              best = { x: C.x, z: C.z, y, d: q[2], h };
              break;
            }
            for (let k = best ? 99 : 0; k <= 24; k++) {
              const d = dM * (1 - back + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.025);
              if (d < 2.5 || d > dM - 2) continue;
              const [x, z] = gnd(w, u, d),
                y = H(x, z),
                q = proj(w, x, y, z);
              const h = (want - q[1]) * w.th * d;
              if (h < 0.2 || h > 1.1 || q[1] > -0.9) continue;
              if (
                guard.routeD(x, z) < 1.5 ||
                (!Z && crosses(x, y, z, h)) ||
                kept(x, z, 0.3) ||
                foreCap(x, y, z, h, v.id) < h * 0.8
              )
                continue;
              if (views.some((o) => Math.hypot(o.p[0] - x, o.p[2] - z) < 1.5)) continue;
              const sc = Math.abs(h - 0.45) + Math.abs(d / dM - (1 - back)) * 0.5;
              if (sc < bs) {
                bs = sc;
                best = { x, z, y, d, h };
              }
            }
            if (!best) continue;
            cornered = true;
            const rot = Math.atan2(-sd * w.r[2], -sd * w.r[0]);
            const putC = (du, dd, hk, g = 'corner') => {
              const [x, z] = gnd(w, u + sd * du, best.d + dd),
                y = H(x, z),
                q = proj(w, x, y, z);
              const h = Math.max(
                0.12,
                Math.min(
                  (want - (1 - hk) * 2 * lift * 1.4 - q[1]) * w.th * (best.d + dd),
                  Math.max(0.12, foreCap(x, y, z, 2, v.id)),
                  Z ? Math.max(0.15, Z.cap(x, y, z, 0.06, 2) + 0.05) : 9,
                ),
              );
              const A = pickA(g, h);
              put(g, x, z, {
                A,
                s: clamp(h / A.top, 0.6, 1.6),
                sy: clamp(h / A.top / clamp(h / A.top, 0.6, 1.6), 0.7, 1.4),
                rot: rot + R.g() * 0.35,
                force: true,
                edge: !!Z,
                tint: [1.05, 1, 0.95],
              });
            };
            putC(0, 0, 1);
            putC(-0.1, 0.5, 0.62);
            if (sd === -dir) putC(0.08, -0.3, 0.8);
            mark(best.x, best.z, 1);
          }
        if (Z && Z.HV === HV) {
          cornered = true;
          if (P.edges > 0) for (const [x, z] of huntEdges({ ...dressK, Z })) mark(x, z, 0.5);
          if (P.huntFore > 0) dressK.clusters = huntFore({ ...dressK, kept: keptC, foreCap: foreCapC });
        }
        if (lib.groups.weed && !Z) {
          const spots = [];
          let got = 0;
          const knots = landing
            ? [
                [-1.0, 6.2],
                [0.95, 6.6],
                [-0.85, 7.0],
                [-1.15, 5.6],
              ]
            : [
                [0.25, 5.6],
                [0.62, 6.6],
                [0.05, 6.8],
                [-0.45, 6.0],
              ];
          for (let i = 0; i < 60 && got < (landing ? 3 : 9) * D; i++) {
            const K = knots[i % 7 === 6 ? 3 : i % 3],
              u = uM + dir * (K[0] + R.g() * 0.16),
              d = dM + K[1] + R.g() * 0.7;
            const [x, z] = gnd(v, u, d);
            if (spots.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.28)) continue;
            const rm = roomAt(x, z, 0.35, 0.05),
              h = Math.min(R.range(0.26, 0.4), rm);
            if (h < 0.2) continue;
            if (landing) {
              const y = H(x, z),
                q = proj(vb, x, y, z),
                f = proj(vb, vb.fox[0], H(vb.fox[0], vb.fox[2]), vb.fox[2]);
              if (Math.abs(q[0] - f[0]) * vb.tw * f[2] < 0.6) continue;
            }
            if (put('weed', x, z, { h, strict: true, rk: 0.2 })) {
              spots.push([x, z]);
              got++;
            }
          }
          for (const K of knots.slice(0, 3)) {
            const [x, z] = gnd(v, uM + dir * K[0], dM + K[1]);
            mark(x, z, 0.5);
          }
          if (landing) {
            const f = proj(vb, vb.fox[0], H(vb.fox[0], vb.fox[2]), vb.fox[2]);
            listen = (x, y, z) => {
              const q = proj(vb, x, y, z);
              return q[2] > f[2] && q[2] < f[2] + 16 && Math.abs(q[0] - f[0]) * vb.tw * f[2] < 0.55;
            };
          }
        }
        if (landing && landing.HV === HV && !Z) {
          const { dF, uF, perM, gap } = landing,
            u0 = uF + gap * perM,
            u1 = Math.max(u0 + 0.3, 0.95);
          const lipAt = (u) => {
            let best = -1e9,
              bd = dF + 8,
              by = 0;
            for (let d = dF + 2.5; d < dF + 12; d += 0.25) {
              const [x, z] = gnd(va, u, d),
                y = H(x, z),
                e = (y - va.p[1]) / d;
              if (e > best) {
                best = e;
                bd = d;
                by = y;
              } else if (by - y > 0.25 || (e < best - 0.012 && d - bd > 1.5)) break;
            }
            return clamp(bd, dF + 5, dF + 9.5);
          };
          const hid = (u, d, y) => {
            let m = -1e9;
            for (let e = dF; e < d - 0.2; e += 0.3) {
              const [x, z] = gnd(va, u, e);
              m = Math.max(m, (H(x, z) - va.p[1]) / e);
            }
            return Math.max(0, va.p[1] + m * d - y);
          };
          const plan = [
            [0.55, 0.75, 0.7, 'sparse'],
            [0.9, 0.65, 0.75, 'sparse'],
            [0.22, 0.65, 0.45, 'sparse'],
            [0.65, 0.5, 0.5, 'sparse'],
            [0.42, 0.95, 0.85, 'lone'],
            [0.05, 0.85, 0.45, 'lone'],
            [0.78, 0.92, 0.65, 'sparse'],
            [0.12, 0.52, 0.3, 'weed'],
            [1.0, 0.95, 0.95, 'lone'],
            [0.4, 0.78, 0.55, 'sparse'],
            [0.48, 0.45, 0.32, 'sparse'],
            [0.25, 0.97, 0.6, 'lone'],
            [0.85, 0.82, 0.4, 'weed'],
            [1.2, 0.85, 0.7, 'sparse'],
            [0.72, 0.7, 0.6, 'sparse'],
            [0.35, 0.6, 0.4, 'lone'],
          ];
          let got = 0;
          for (const [a, f, h1, g] of plan.slice(0, Math.round(plan.length * Math.min(1, D))))
            for (let k = 0; k < 6; k++) {
              const u = dir * lerp(u0, u1, Math.max(0, a + R.g() * 0.05 + k * 0.04)),
                d = Math.max(dF + 3, lerp(dF, lipAt(u), f) + R.g() * 0.3 - k * 0.4);
              const [x, z] = gnd(va, u, d),
                y = H(x, z),
                under = hid(u, d, y);
              if (under > 0.25 && k < 5) continue;
              const h0 = Math.min(1.15, h1 + Math.min(under, 0.3));
              let rm = guard.room(x, z, y, 0.05, 1);
              if (env.room) rm = Math.min(rm, env.room(x, z, y, 0.1, h0, g));
              const h = Math.min(h0 * R.range(0.85, 1.15), rm * 0.95);
              if (h < h0 * 0.55) continue;
              const vv = R.range(1.05, 1.3),
                ln = R.g() * 0.1;
              if (
                put(g, x, z, {
                  h,
                  open: 1,
                  strict: true,
                  rk: 0.2,
                  rot: R() * TAU,
                  lx: va.r[0] * ln,
                  lz: va.r[2] * ln,
                  tint: [vv * 1.04, vv, vv * 0.94],
                })
              ) {
                got++;
                if (got % 4 === 1) mark(x, z, 0.6);
                break;
              }
            }
          stats.landing = got;
        }
        if (!Z) {
          let best = null,
            bs = 0;
          for (let i = 0; i < 40; i++) {
            const u = -dir * R.range(0.55, 0.95),
              d = dM + R.range(6, 10),
              [x, z] = gnd(vb, u, d),
              rm = roomAt(x, z, 0.6, 0.15),
              sc = Math.min(rm, 0.65) - Math.abs(Math.abs(u) - 0.7) * 0.4 - Math.abs(d - dM - 8) * 0.03;
            if (rm > 0.4 && sc > bs) {
              bs = sc;
              best = { x, z, rm, d };
            }
          }
          if (best) {
            const h = Math.min(0.6, best.rm * 0.95);
            if (put(R.pick(midShrubs), best.x, best.z, { h, strict: true, rk: 0.3, soft: 0.3 })) {
              for (let k = 0; k < 3; k++)
                put(k ? (lib.groups.sparse ? 'sparse' : 'low') : 'weed', best.x + R.g() * 0.35, best.z + R.g() * 0.5, {
                  h: R.range(0.25, 0.4),
                  low: lib.groups.sparse ? 'sparse' : 'low',
                  rk: 0.3,
                });
              mark(best.x, best.z, 0.6);
            }
          }
        }
      }
      if (!claim?.ids.has(v.id)) {
        for (const C of env.clumps || []) {
          if (C.done) continue;
          const dx = C.x - v.p[0],
            dz = C.z - v.p[2],
            d = Math.hypot(dx, dz);
          let a = Math.atan2(dz, dx) - B.base;
          a = Math.atan2(Math.sin(a), Math.cos(a));
          if (a < B.a0 || a > B.a1 || d > B.dF + 30) continue;
          const c = colAt(a);
          if (d < c.sn) continue;
          C.done = B;
          if (close && close(C.x, H(C.x, C.z), C.z) === 2) continue;
          const cc = { ...c, ux: dx / d, uz: dz / d };
          Q = { x: C.x, z: C.z, c: cc, d, rm: roomAt(C.x, C.z, 1) };
          const sz = clamp(C.r, 0.4, 2.2),
            thin = HV && Q.rm < 0.6 ? 0.5 : 1;
          if (HV && underArc(C.x, C.z)) {
            for (let k = 0; k < 3; k++)
              put(k ? 'weed' : 'sunk', C.x + R.g() * 0.3, C.z + R.g() * 0.5, {
                h: R.range(0.22, 0.35),
                low: 'sunk',
                rk: 0.2,
              });
            continue;
          }
          clump(Q, sz * 0.7, Math.round((tight ? 3 + 4 * sz : 3 + 5 * sz) * D * thin), 0.4 + 0.3 * sz, {
            sward: R() < 0.3,
          });
          if (Q.rm > 0.7 && sz > 0.7) {
            if (R() < 0.75) stalks(Q, R.int(1, 3), rise(Q, fh * 0.6, 0.9, 1.6));
            if (sz > 0.75 && R() < 0.7) shrubs(Q, R.int(1, 2), Math.min(1.8, 0.5 + sz * 0.7));
          }
        }
        const authored = (env.clumps || []).filter((c) => c.done === B).length > 3;
        const ownSap = anchors.some(
          (t) =>
            t.k === 'tree' &&
            t.h &&
            t.h < 7 &&
            (() => {
              const q = proj(v, t.x, H(t.x, t.z) + 1, t.z);
              return q[2] > 0 && q[2] < 50 && Math.abs(q[0]) < 1.2;
            })(),
        );
        if (!ownSap && P.sapling > 0 && (Q = seek(...U(0.6, 1.1), 0.5, 1.3, 2.2, { r: 0.2, minB: 3 }))) {
          if (saplings(Q, tight ? 1 : 2, tight ? R.range(1.8, 2.6) : R.range(2.6, 3.8))) mark(Q.x, Q.z, 0.5);
        }
        if ((Q = seek(...U(0.45, 1.0), 0.25, 0.8, 1.0))) {
          stalks(Q, tight ? 2 : 3, rise(Q, fh * 0.8, 1.0, 1.7));
          clump(Q, 0.8 * scale, Math.round((tight ? 7 : 11) * D), tight ? 0.6 : 0.85);
          if (!tight) shrubs(Q, 1, 1.2);
        }
        if ((Q = seek(...U(0.6, 1.1), 0.7, 1.15, 1.4))) {
          shrubs(Q, tight ? 1 : 2, rise(Q, fh * 0.6, 0.9, tight ? 1.3 : 2.0));
          if (!tight) saplings(Q, 1, R.range(2.2, 3.4));
          clump(Q, 0.9 * scale, Math.round((tight ? 5 : 9) * D), tight ? 0.6 : 0.8, { sward: false });
        }
        if ((Q = seek(...U(-1.1, -0.5), 0.4, 1.05, 0.9))) {
          stalks(Q, 2, rise(Q, fh * 0.6, 0.9, 1.5));
          clump(Q, 0.6 * scale, Math.round((tight ? 5 : 8) * D), tight ? 0.5 : 0.75);
        }
        if ((Q = seek(...U(-1.1, -0.7), 0.7, 1.2, 1.4))) {
          if (!tight && P.sapling > 0) saplings(Q, 1, R.range(2, 3.2));
          shrubs(Q, tight ? 1 : 2, rise(Q, fh * 0.4, 0.8, 1.8));
        }
        const nD = Math.max(
          authored ? 1 : tight ? 2 : 3,
          Math.round((span / (2.2 * scale)) * D * (authored ? 0.5 : 1)),
        );
        for (let i = 0; i < nD; i++) {
          const u0 = -1 + (2 * i) / nD;
          if (!(Q = seek(u0, u0 + 2 / nD, 0.7, 1.02, 0.45, { min: 0.25, gap: 1.0, crest: R() < 0.5 }))) continue;
          if (HV && underArc(Q.x, Q.z)) continue;
          const big = R() < 0.35;
          clump(Q, (big ? 1.0 : 0.6) * scale, Math.round((big ? 8 : 5) * D * (tight ? 0.8 : 1.2)), R.range(0.45, 0.8), {
            sward: i % 3 === 0,
          });
          if (!tight && R() < 0.55) shrubs(Q, R.int(1, 2), rise(Q, R.range(0.6, 1.2), 0.8, 1.8));
          if (R() < 0.45) stalks(Q, 2, rise(Q, fh * 0.5, 0.9, 1.5));
          if (!tight && R() < 0.5 * P.sapling) saplings(Q, 1, R.range(1.8, 3.2));
        }
        for (let i = 0; i < (authored || tight ? 1 : Math.max(2, Math.round((span / (3 * scale)) * D))); i++) {
          if (!(Q = seek(-1, 1, 0.15, 0.65, 0.3, { min: 0.3, gap: 0.9 }))) continue;
          if (HV && underArc(Q.x, Q.z)) continue;
          clump(Q, 0.4 * scale, Math.round(R.range(3, 6) * D), R.range(0.25, 0.45), { sward: R() < 0.6 });
          if (R() < 0.3) put('sprig', Q.x, Q.z, { h: 0.4, strict: true });
        }
        if (JK && !Z)
          for (let i = 0; i < (HV ? 2 : 4); i++) {
            const u0 = lerp(e0, e1, [0.38, 0.05, 0.7, 0.85][i]);
            const f0 = [0.93, 0.85, 0.9, 0.4][i];
            if ((Q = seek(u0, u0 + (e1 - e0) * 0.22, f0, f0 + 0.1, 0.6, { min: 0.25, gap: 0.5, crest: i < 3, r: 0.1 })))
              clump(Q, [0.5, 0.35, 0.35, 0.3][i], [6, 3, 4, 4][i], 0.55, { sward: false, full: i < 3 });
          }
        if (!JK && lib.groups.lone && (env.quiet || []).some((q) => q.kind === 'exit')) {
          let got = 0;
          for (let i = 0; i < 80 && got < 4 * D; i++) {
            const c = colAt(aOf(R.range(-1, 1))),
              [x, z] = pt(c, Math.max(c.sf + 2.5, lerp(c.sf, c.d, R.range(0.55, 1.05)))),
              y = H(x, z);
            if (
              guard.quiet(x, z, y, 0.1) > 0.3 ||
              (listen && listen(x, y, z)) ||
              left.some((p) => Math.hypot(p[0] - x, p[1] - z) < 2.4) ||
              (close && close(x, y, z) === 2)
            )
              continue;
            const g = lib.groups.fray ? (got % 2 ? 'fray' : 'tuft') : 'sparse',
              h = Math.min(R.range(0.28, 0.45), guard.room(x, z, y, 0.05, 2) * 0.95);
            if (h > 0.22 && put(g, x, z, { h, open: 2, strict: true, rk: 0.2, rot: R() * TAU })) {
              got++;
              for (let k = 0; k < 2; k++) {
                const [x2, z2] = pt(
                  c,
                  Math.hypot(x - v.p[0], z - v.p[2]) + R.g() * 0.4,
                  R.range(0.2, 0.4) * (k ? -1 : 1),
                );
                put(lib.groups.fray ? 'fray' : 'lone', x2, z2, { h: h * 0.7, open: 2, strict: true, rk: 0.2 });
              }
            }
          }
        }
        if (!tight && P.wood > 0 && (Q = seek(...U(0.3, 0.9), 0.3, 0.8, 0.3, { r: 0.6 }))) {
          if (put('branch', Q.x, Q.z, { strict: true, soft: 0.4, rot: Math.atan2(Q.c.ux, -Q.c.uz) + R.g() * 0.4 }))
            clump(Q, 0.6, 5, 0.5, { sward: false });
        }
      }
      if (P.fore > 0 && lib.groups.stalk && !lib.groups.mat) {
        const cap = (x, y, z, h) => foreCap(x, y, z, h);
        const mv = (env.moves?.[v.id] || []).map(makeView);
        const n = Math.round((tight ? 5 : 6) * P.fore),
          spots = [];
        const groups = lib.groups.tuft
          ? [
              [R.range(-0.9, -0.6) * side, R.range(-0.95, -0.86)],
              [R.range(0.55, 0.85) * side, R.range(-0.9, -0.8)],
              [R.range(-0.55, -0.35) * side, R.range(-0.97, -0.9)],
            ]
          : [
              [R.range(-0.7, -0.25) * side, R.range(-0.95, -0.86)],
              [R.range(0.2, 0.65) * side, R.range(-0.88, -0.78)],
              [R.range(-0.15, 0.15), R.range(-0.97, -0.9)],
            ];
        for (let i = 0; i < 160 && spots.length < n && mv.length; i++) {
          const w = mv[(R() * mv.length) | 0],
            G2 = groups[[0, 1, 0, 2][i % 4]],
            lone = i % 5 === 4;
          const u = clamp(lone ? R.range(-0.95, 0.95) : G2[0] + R.g() * 0.14, -1, 1),
            yv = clamp(lone ? R.range(-0.95, -0.68) : G2[1] + R.g() * 0.07, -0.97, -0.62);
          let d = 0,
            x = 0,
            z = 0,
            y = 0;
          for (let dd = Math.max(2.5, B.dS * 0.35); dd < B.dS - 1.2; dd += 0.25) {
            x = w.p[0] + (w.f[0] + w.r[0] * u * w.tw) * dd;
            z = w.p[2] + (w.f[2] + w.r[2] * u * w.tw) * dd;
            y = H(x, z);
            if (proj(w, x, y, z)[1] > yv) {
              d = dd;
              break;
            }
          }
          if (
            !d ||
            guard.routeD(x, z) < 1.2 ||
            kept(x, z, 0.3) ||
            inHeld(x, z, y, 0.1) ||
            (!JK &&
              landing &&
              [landing.va, landing.vb].some((w2) => {
                const q = proj(w2, x, y + 0.15, z);
                return q[2] > 0 && Math.abs(q[0]) < 1.1 && q[1] > -1;
              }))
          )
            continue;
          if (spots.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.3 * scale)) continue;
          const S = site(x, z);
          if (S.ok < 0.5 || S.rock > 0.5) continue;
          const want = (tight ? R.range(0.14, 0.26) : R.range(0.18, 0.34)) * (lone ? 1.1 : 1);
          const h = Math.min(want, cap(x, y, z, want));
          if (h < (tight ? 0.08 : 0.12)) continue;
          if (putLow(R() < (lib.groups.tuft ? 0.85 : 0.65) ? 'stalk' : 'sunk', x, z, h)) spots.push([x, z]);
        }
        stats.fore = (stats.fore || 0) + spots.length;
      }
      if (P.frame > 0 && !cornered)
        for (const [sd, n, lift] of [
          [side, 5, tight ? 0.5 : 0.4],
          [-side, 3, tight ? 0.32 : 0.26],
        ]) {
          const relA = (q) => {
            const a = Math.atan2(q.hz, q.hx) - B.base;
            return Math.atan2(Math.sin(a), Math.cos(a));
          };
          const w = B.vs.reduce((p, q) =>
            (relA(q) + sd * Math.atan(q.tw)) * sd > (relA(p) + sd * Math.atan(p.tw)) * sd ? q : p,
          );
          for (let i = 0; i < 200; i++) {
            const u = sd * R.range(0.84, 1.0),
              d = R.range(Math.min(B.dS * 0.85, nearZone(w.fov, B.dS) + 0.5), B.dS * 0.9);
            const x = w.p[0] + (w.f[0] + w.r[0] * u * w.tw) * d,
              z = w.p[2] + (w.f[2] + w.r[2] * u * w.tw) * d,
              y = H(x, z),
              q = proj(w, x, y, z);
            if (q[1] < -1.6 || q[1] > (i < 150 ? -0.97 : -0.85) || inHeld(x, z, y, 0.3)) continue;
            const h = Math.min(tight ? 0.8 : 0.9, (-1 + lift - q[1]) * w.th * d);
            if (h < 0.18 || roomAt(x, z, h, 0.1) < h * 0.6) continue;
            if (
              guard.corridors.some(
                (k) =>
                  k.v.id !== v.id &&
                  !k.wide &&
                  k.v.fov < v.fov * 0.8 &&
                  Math.hypot(x - k.v.p[0], z - k.v.p[2]) < k.dn &&
                  Math.abs(k.ang(x, z)) < k.half * 0.8,
              )
            )
              continue;
            for (let j = 0; j < n; j++)
              put(
                lib.groups.tuft && P.fine > 0 ? (j % 2 ? 'fray' : 'tuft') : j % 3 === 0 ? FL.hero : 'wisp',
                x + w.r[0] * sd * (j * 0.05 - 0.05) * scale + w.hx * j * 0.2,
                z + w.r[2] * sd * (j * 0.05 - 0.05) * scale + w.hz * j * 0.2,
                {
                  h: h * R.range(0.6, 1.05) * (1 - j * 0.05),
                  low: lib.groups.tuft && P.fine > 0 ? 'fray' : 'wisp',
                  rk: 0.3,
                },
              );
            mark(x, z, 1);
            break;
          }
        }
      for (const m of mine) browDone.push(m);
      if (!heldView && JK) heldView = B.vs;
    }
  }
  let composing = false;
  const okAt = (x, z) => {
    const G = Gat(x, z);
    return G.at('ok', x, z) > 0.5 && G.at('rock', x, z) < 0.5 && G.at('slope', x, z) < 0.9 && free(x, z, 0.1);
  };
  const dressK = {
    Z,
    env,
    H,
    R: rng(seed * 53 + 9),
    P,
    put,
    pickA: (g, h) => pickA(g, h, dressK.R),
    proj,
    makeView,
    windAx: windAz,
    routeD: guard.routeD,
    kept,
    ok: okAt,
    foreCap,
    stats,
    room: (x, y, z, h) => {
      let q = guard.room(x, z, y, 0.05, 1);
      if (env.room) q = Math.min(q, env.room(x, z, y, 0.1, h, 'low'));
      return q;
    },
  };
  {
    const ex = (env.quiet || [])
      .filter((q) => q.kind === 'exit')
      .map(makeView)
      .map((w) => {
        const g = H(w.fox[0], w.fox[2]);
        return { w, a: proj(w, w.fox[0], g, w.fox[2]), b: proj(w, w.fox[0], g + 0.45, w.fox[2]) };
      });
    dressK.behindExit = (x, y, z) =>
      ex.some((e) => {
        const q = proj(e.w, x, y, z);
        return (
          q[2] > e.a[2] &&
          q[2] < e.a[2] + 16 &&
          Math.abs(q[0] - e.a[0]) * e.w.tw * e.a[2] < 0.6 &&
          q[1] < e.b[1] &&
          proj(e.w, x, y + 0.4, z)[1] > e.a[1]
        );
      });
  }
  dressK.forms = lib.groups.form;
  dressK.okFore = (x, z) => {
    const G = Gat(x, z);
    return G.at('ok', x, z) > 0.5 && G.at('slope', x, z) < 0.9 && free(x, z, 0.05, 1, 1);
  };
  if (P.lip > 0 && brows.length) {
    composing = true;
    dressBrow();
    composing = false;
  }
  if (Z && P.huntFore > 0 && !dressK.clusters) {
    composing = true;
    dressK.clusters = huntFore({ ...dressK, kept: keptC, foreCap: foreCapC });
    composing = false;
  }
  if (lib.groups.mat && P.fore > 0) {
    composing = true;
    shotFore({ ...dressK, keptC, foreCapC, closeIds });
    composing = false;
  }
  if (lib.groups.tuft && P.edges > 0) {
    composing = true;
    shotEdges({
      ...dressK,
      skip: claim?.ids,
      claim,
      room: (x, y, z, h) => {
        let q = guard.room(x, z, y, 0.1);
        if (env.room) q = Math.min(q, env.room(x, z, y, 0.1, h, 'low'));
        return q;
      },
    });
    composing = false;
  }
  if (P.frame > 0) {
    composing = true;
    compose();
    composing = false;
  }
  function compose() {
    const done = [],
      shotsDone = new Set();
    const order = [...views].sort(
      (p, q) =>
        guard.corridors.some((c) => c.v.id === q.id && c.leap) -
          guard.corridors.some((c) => c.v.id === p.id && c.leap) || p.fov - q.fov,
    );
    let held = null;
    const inHeld = (x, z, y) => {
      if (!held) return false;
      const q = proj(held, x, y + 0.2, z);
      return q[2] > 0 && Math.abs(q[0]) < 1.15 && q[1] > -1.3;
    };
    for (let v of order) {
      if (shotsDone.has(v.id) || (P.lip > 0 && browShots.has(v.id))) continue;
      shotsDone.add(v.id);
      const all = guard.corridors.filter((c) => c.v.id === v.id);
      const C = all.find((c) => c.leap) || all[all.length >> 1];
      if (C) v = C.v;
      const ground = (u, d) => [v.p[0] + (v.f[0] + v.r[0] * u * v.tw) * d, v.p[2] + (v.f[2] + v.r[2] * u * v.tw) * d];
      const r0 = env.route[0],
        r1 = env.route[env.route.length - 1],
        face = (r1[0] - r0[0]) * v.r[0] + (r1[1] - r0[1]) * v.r[2];
      const side = P.side || (Math.abs(face) > 1 ? -Math.sign(face) : hash2(done.length, 7, seed) & 1 ? 1 : -1);
      if (C && !C.wide) {
        const dF = C.dn,
          first = !held;
        const tryAt = (u0, u1, d0, d1, want, fn, ok) => {
          let best = null,
            bs = 0;
          for (let i = 0; i < 60; i++) {
            const u = R.range(u0, u1),
              d = R.range(d0, d1),
              [x, z] = ground(u, d),
              y = H(x, z),
              q = proj(v, x, y, z);
            if (q[1] < -1.05 || q[1] > 0.6 || inHeld(x, z, y) || (ok && !ok(x, z))) continue;
            let room = guard.room(x, z, y, 0.2);
            if (env.room) room = Math.min(room, env.room(x, z, y, 0.2, want, 'low'));
            if (done.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.2)) continue;
            const lit = env.sunVis ? 0.6 + 0.4 * env.sunVis(x, y + 0.3, z) : 1;
            const sc =
              (Math.min(room, want) / want) * R.range(0.75, 1.2) * lit * (Gat(x, z).at('ok', x, z) > 0.5 ? 1 : 0);
            if (sc > bs) {
              bs = sc;
              best = [x, z, room];
            }
          }
          if (best && bs > 0.3) {
            done.push(best);
            fn(best[0], best[1], Math.min(best[2], want * 1.3));
          }
        };
        const g2 = FL.hero,
          fw = dF * v.tw;
        const U = (a, b) => (side > 0 ? [a, b] : [-b, -a]);
        const ax = Math.atan2(v.hz, v.hx) + side * 0.35;
        const back = Math.atan2(v.hz, v.hx) - Math.PI / 2,
          one = [1, 1, 1],
          sc = clamp(fw / 2.4, 0.9, 1.4),
          dk = clamp(dF / 13, 0.7, 1.6);
        tryAt(...U(0.68, 0.98), dF + 0.4, dF + 2.6 * dk, 0.35, (x, z, h) => {
          put('trail', x, z, {
            A: lib.groups.trail[h > 0.45 ? 2 : 0],
            s: sc,
            rot: back - side * 0.15,
            tint: one,
            low: 'sward',
            rk: 0.3,
          });
          put('sward', x + v.hx * 0.7 + v.r[0] * side * 0.25, z + v.hz * 0.7 + v.r[2] * side * 0.25, {
            h: Math.min(h, 0.32),
            rot: back,
            tint: one,
            rk: 0.3,
          });
          if (h > 0.45) {
            put('sprig', x + v.hx * 0.9, z + v.hz * 0.9, { h: 0.4 });
            put(g2, x + v.hx * 1.8 + v.r[0] * side * 0.3, z + v.hz * 1.8 + v.r[2] * side * 0.3, {
              h: Math.min(h, 0.5),
            });
          }
        });
        tryAt(...U(-1.0, -0.65), dF + 1.2, dF + 4 * dk, 0.2, (x, z, h) =>
          put('trail', x, z, {
            A: lib.groups.trail[1],
            s: sc,
            rot: back + side * 0.3,
            tint: one,
            low: 'sward',
            rk: 0.3,
          }),
        );
        tryAt(...U(0.5, 1.1), dF + 3.5 * dk, dF + 8 * dk, 0.6, (x, z, h) => {
          colony(x, z, clamp(fw * 0.2, 0.45, 1.2), 5, g2, { h: Math.min(h, 0.6), ax, el: 2.6 });
        });
        tryAt(...U(0.35, 1.0), dF + 6 * dk, dF + 14 * dk, 1.2, (x, z, h) => {
          const S = site(x, z);
          colony(x, z, 0.9, 4, shrubOf(S, x, z), { h: Math.min(h, 1.3), soft: 0.5, alt: g2 });
          colony(x, z, 1.3, 7, g2, { h: 0.55 });
          put('umbel', x + 0.8, z + 0.3, { h: Math.min(h, 1.3) });
        });
        tryAt(...U(-1.0, -0.5), dF + 10 * dk, dF + 18 * dk, 1.0, (x, z, h) => {
          const S = site(x, z);
          colony(x, z, 0.8, 3, shrubOf(S, x + 20, z), { h: Math.min(h, 1.1), soft: 0.5, alt: g2 });
          colony(x, z, 1.2, 6, FL.mid[0], { h: 0.5 });
        });
        if (first)
          tryAt(
            ...U(0.95, 1.15),
            Math.max(3, dF * 0.55),
            dF * 0.8,
            0.4,
            (x, z, h) => {
              put('sward', x, z, { A: lib.groups.sward[3], s: 1.3, rot: back, tint: one, low: 'sward' });
              for (let i = 0; i < 4; i++)
                put(
                  i ? 'wisp' : g2,
                  x + v.r[0] * side * (0.05 + i * 0.1) + v.hx * i * 0.35,
                  z + v.r[2] * side * (0.05 + i * 0.1) + v.hz * i * 0.35,
                  { h: Math.min(h, 0.5 - i * 0.06) },
                );
            },
            (x, z) =>
              !guard.corridors.some(
                (k) =>
                  !k.wide &&
                  Math.hypot(x - k.v.p[0], z - k.v.p[2]) < k.dn - 0.5 &&
                  Math.abs(k.ang(x, z)) < k.half * 0.8,
              ),
          );
        if (first) held = v;
      } else {
        for (let d = 6; d < 40; d += 3) {
          const [x, z] = ground(side * 0.85, d),
            y = H(x, z),
            q = proj(v, x, y, z);
          if (q[1] > -0.95 && q[1] < -0.3) {
            const S = site(x, z);
            if (S.ok > 0.5 && !inHeld(x, z, y)) {
              put(d > 15 ? 'sapling' : FL.tall, x, z, { h: clamp(d * 0.12, 1.2, 3), soft: 0.5, strict: true });
              colony(x, z, 1.5, 4, shrubOf(S, x, z), { soft: 0.5 });
              colony(x, z, 2.2, 10, grassOf(S, x, z));
            }
            break;
          }
        }
      }
    }
  }
  for (const a of anchors) {
    const S = site(a.x, a.z);
    if (S.eff > P.near * 1.5) continue;
    const lod = S.eff > P.near ? 0.4 : 1,
      g = grassOf(S, a.x, a.z);
    if (a.k === 'tree') {
      const out = R() * TAU,
        rich = R();
      if (rich < 0.6 || a.h < 7)
        for (let i = R.count((2 + rich * 4) * lod * P.grass); i > 0; i--) {
          const t = out + R.g() * 1.1,
            d = a.r + 0.15 + Math.abs(R.g()) * 0.6;
          put(R() < 0.7 ? g : 'low', a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, { s: R.range(0.7, 1.1), foot: 1 });
        }
      if (R() < 0.35 * P.shrub * lod) {
        const t = R() * TAU,
          d = a.r + R.range(0.5, 1.5);
        put(R() < 0.5 ? 'sprig' : shrubOf(S, a.x, a.z), a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, {
          h: R.range(0.4, 1.1),
          soft: 0.5,
        });
      }
      if (R() < 0.12 * P.sapling * lod) {
        const t = R() * TAU;
        put('sapling', a.x + Math.cos(t) * 2.5, a.z + Math.sin(t) * 2.5, {
          h: R.range(1.2, 2.6),
          soft: 0.6,
          strict: true,
        });
      }
      if (S.eff < 30) {
        for (let i = R.count(2.2 * P.litter); i > 0; i--) {
          const d = R.range(0.5, 3.5),
            t = windAz + R.g() * 0.9;
          put('litter', a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, { tint: [1, 1, 1] });
        }
        for (let i = R.count(1.5 * P.litter); i > 0; i--) {
          const d = R.range(0.6, 4),
            t = R() * TAU;
          put('twigs', a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, {});
        }
      }
      if (R() < 0.18 * P.wood * lod) {
        const d = R.range(1.5, 4),
          t = R() * TAU;
        put('branch', a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, { strict: true, soft: 0.5 });
      }
    } else if (a.k === 'log') {
      const c = Math.cos(a.ang),
        s = Math.sin(a.ang),
        n = Math.round(a.L * 1.6 * lod * P.grass);
      for (let i = 0; i < n; i++) {
        const u = R.range(-0.6, 0.6) * a.L,
          w = (R() < 0.5 ? -1 : 1) * ((a.r || 0.15) + 0.1 + Math.abs(R.g()) * 0.45);
        if (N.simplex2(u * 0.8 + a.x, w) < -0.3) continue;
        put(R() < 0.75 ? g : 'low', a.x + c * u - s * w, a.z + s * u + c * w, { s: R.range(0.7, 1.15), foot: 1 });
      }
      for (let i = R.count(a.L * 0.5 * lod); i > 0; i--) {
        const u = R.range(-0.6, 0.6) * a.L,
          w = (R() < 0.5 ? -1 : 1) * R.range(0.5, 1.2);
        put(
          R.pick(['sprig', 'sprig', shrubOf(S, a.x, a.z), forbOf(S, a.x, a.z)]),
          a.x + c * u - s * w,
          a.z + s * u + c * w,
          { h: R.range(0.4, 1.0) },
        );
      }
      if (R() < 0.5 * P.sapling)
        put('sapling', a.x + c * a.L * 0.6, a.z + s * a.L * 0.6, { h: R.range(1.2, 2.4), strict: true, soft: 0.5 });
    } else if (a.quiet) continue;
    else if (a.part) {
      for (let i = 0; i < 4 * lod; i++) {
        const t = R() * TAU,
          d = a.r + R.range(0.1, 0.6);
        put(R() < 0.7 ? g : 'bent', a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, { s: R.range(0.7, 1.1) });
      }
    } else {
      const n = Math.round((6 + a.r * 8) * lod);
      for (let i = 0; i < n; i++) {
        const t = R() * TAU,
          d = a.r * R.range(0.9, 1.5) + 0.2;
        put(R() < 0.8 ? g : 'sprig', a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, { rock: 0.8 });
      }
      for (let i = 0; i < 2; i++) {
        const t = R() * TAU,
          d = a.r + 0.6;
        put(R() < P.juniper ? 'juniper' : shrubOf(S, a.x, a.z), a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, {
          h: R.range(0.6, 1.3),
          rock: 0.8,
          soft: 0.5,
        });
      }
    }
  }
  {
    const n = near.n,
      B = near.f.brush,
      peaks = (env.clumps || []).filter((c) => !c.done).map((c) => [c.x, c.z, 1]);
    if (!env.clumps?.length)
      for (let j = 3; j < n - 3; j++)
        for (let i = 3; i < n - 3; i++) {
          const b = B[j * n + i];
          if (b < 0.6) continue;
          let top = true;
          for (let q = -3; q <= 3 && top; q++)
            for (let p = -3; p <= 3; p++) {
              const o = B[(j + q) * n + i + p];
              if (o > b || (o === b && (q < 0 || (q === 0 && p < 0)))) {
                top = false;
                break;
              }
            }
          if (!top) continue;
          let ring = 0;
          for (let k = 0; k < 8; k++)
            ring += near.at('brush', near.X(i) + Math.cos(k * 0.785) * 5, near.Z(j) + Math.sin(k * 0.785) * 5) / 8;
          if (ring < b * 0.6) peaks.push([near.X(i), near.Z(j), b]);
        }
    stats.clumps = peaks.length;
    for (const [x, z] of peaks) {
      if (env.clumps?.length) {
        const y = H(x, z);
        if (guard.front(x, z, y) < 99) {
          if (
            !views.some((v) => {
              const q = proj(v, x, y + 0.3, z);
              return q[2] > 0 && Math.abs(q[0]) < 1.1 && q[1] > -1.1;
            })
          )
            continue;
          const C = env.clumps.find((c) => c.x === x && c.z === z),
            rr = clamp(C?.r || 1, 0.4, 1.5);
          composing = true;
          for (let k = 0; k < 3 + rr * 4; k++) {
            const px = x + R.g() * rr * 0.6,
              pz = z + R.g() * rr * 0.6,
              py = H(px, pz),
              h = foreCap(px, py, pz, R.range(0.18, 0.4));
            if (h > 0.1 && guard.routeD(px, pz) > 1.2 && !kept(px, pz, 0.2))
              if (lib.groups.mat) {
                const qx = lerp(px, x, 0.5),
                  qz = lerp(pz, z, 0.5),
                  h2 = foreCap(qx, H(qx, qz), qz, h);
                if (k < 3 + rr * 2 && h2 > 0.1 && guard.routeD(qx, qz) > 1.2)
                  putLow(h2 > 0.28 ? 'fray' : h2 > 0.16 ? 'stalk' : 'mat', qx, qz, h2);
              } else putLow(k % 3 ? (h > 0.28 ? 'weed' : 'stalk') : 'sunk', px, pz, h);
          }
          composing = false;
          continue;
        }
      }
      if (
        browDone.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.5) ||
        (heldView &&
          heldView.some((v) => {
            const q = proj(v, x, H(x, z) + 0.4, z);
            return q[2] > 0 && Math.abs(q[0]) < 1.1;
          }))
      )
        continue;
      const S = site(x, z),
        g = grassOf(S, x, z),
        sg = shrubOf(S, x, z);
      colony(x, z, 1.3, 12, g, { S, minSeen: 3 });
      if (R() < 0.7 * P.shrub)
        colony(x, z, 0.8, R.int(1, 3), sg, { S, h: sg === FL.tall ? 1.8 : 1.1, soft: 0.5, alt: g });
      for (let k = R.int(1, 3); k > 0; k--)
        put(FL.forbWet[0], x + R.g() * 0.8, z + R.g() * 0.8, { h: R.range(0.9, 1.5), strict: true });
    }
  }
  const tiles = [];
  const T = 8;
  for (let j = -Math.ceil(P.reach / T); j < Math.ceil(P.reach / T); j++)
    for (let i = -Math.ceil(P.reach / T); i < Math.ceil(P.reach / T); i++) {
      const x = cx + (i + 0.5) * T,
        z = cz + (j + 0.5) * T;
      if (Math.hypot(x - cx, z - cz) > P.reach) continue;
      const G = Gat(x, z);
      let e = G.at('eff', x, z);
      if (Math.hypot(x - cx, z - cz) > 24 && hidden(x, G.at('h', x, z), z, 2.5)) continue;
      if (G === far)
        for (const [a, b] of [
          [-4, -4],
          [4, -4],
          [-4, 4],
          [4, 4],
        ])
          e = Math.min(e, far.at('eff', x + a, z + b));
      if (e > P.reach * 1.2) continue;
      const dc = Math.hypot(x - cx, z - cz);
      e = Math.max(e, (dc - 30) * 0.6);
      tiles.push({ i, j, x, z, e });
    }
  tiles.sort((a, b) => a.e - b.e);
  for (const t of tiles) {
    if (I.n >= P.max) break;
    const Q = rng(hash2(t.i, t.j, seed)),
      S = site(t.x, t.z);
    const pt = () => [t.x + (Q() - 0.5) * T, t.z + (Q() - 0.5) * T];
    const area = T * T;
    if (t.e < P.near) {
      const lod = t.e < P.near * 0.35 ? 1 : lerp(1, 0.4, (t.e - P.near * 0.35) / (P.near * 0.65));
      for (let k = Q.count((area / 26) * P.shrub * P.density * lod); k > 0; k--) {
        const [x, z] = pt(),
          s = site(x, z),
          V = vigour(s, x, z);
        if (Q() > V.b * 1.3) continue;
        const g = shrubOf(s, x, z),
          big = g === 'pea' || g === 'willow' || g === 'hazel';
        const h = (big ? 2.1 : 1.1) * (0.65 + 0.5 * V.b) * Q.range(0.8, 1.2);
        if (Q() < 0.1 * P.juniper * 2 * (s.sunny + s.rkn)) {
          put('juniper', x, z, { h: Q.range(0.7, 1.5), soft: 0.7, strict: true });
        } else {
          put(g, x, z, { h: h * 1.15, soft: 0.55 });
          colony(x, z, 1.3 + V.b, Q.int(2, 6), g, { S: s, h, soft: 0.55, alt: shrubOf(s, x + 13, z) });
        }
        colony(x, z, 1.8, Math.round(7 * lod * P.grass), grassOf(s, x, z), { S: s });
        if (Q() < 0.5) put(forbOf(s, x, z), x + Q.g() * 1.5, z + Q.g() * 1.5, {});
      }
      for (let k = Q.count((area / 90) * P.sapling * P.density * lod); k > 0; k--) {
        const [x, z] = pt(),
          s = site(x, z);
        if (Q() > s.edge * 0.6 + s.tb * 0.15 + s.dead * 0.4) continue;
        for (let m = Q.int(1, 4); m > 0; m--)
          put('sapling', x + Q.g() * 1.5, z + Q.g() * 1.5, { h: Q.logn(2, 0.35, 1.1, 3.6), soft: 0.5, strict: true });
      }
      for (let k = Q.count((area / 11) * P.grass * P.density * lod); k > 0; k--) {
        const [x, z] = pt(),
          s = site(x, z),
          V = vigour(s, x, z);
        if (Q() > V.g * 1.3 - 0.15) continue;
        const g = grassOf(s, x, z),
          wet = zone(s, x, z) === 2;
        if (Q() < (wet ? 0.6 : 0.12) * P.tussock)
          for (let m = Q.int(2, 6); m > 0; m--)
            put('tussock', x + Q.g() * 1.4, z + Q.g() * 1.4, { soft: 0.8, strict: true });
        colony(x, z, Q.range(0.6, 1.5) * (0.7 + V.g * 0.6), Math.round((5 + 12 * V.g) * lod), g, { S: s });
        if (t.e < 14 && Q() < 0.8) put('sward', x + Q.g(), z + Q.g(), { s: Q.range(0.9, 1.3), tint: [1, 1, 1] });
      }
      for (let k = Q.count((area / 14) * P.forb * P.density * lod); k > 0; k--) {
        const [x, z] = pt(),
          s = site(x, z),
          V = vigour(s, x, z);
        if (Q() > V.g + 0.1) continue;
        const g = forbOf(s, x, z);
        for (let m = Q.int(1, 5); m > 0; m--) put(g, x + Q.g() * 0.9, z + Q.g() * 0.9, { strict: g === 'reeds' });
      }
      for (let k = Q.count((area / 5) * P.grass * P.density * lod); k > 0; k--) {
        const [x, z] = pt(),
          s = site(x, z),
          V = vigour(s, x, z);
        if (Q() > V.g + 0.06) continue;
        put(Q() < 0.6 ? 'wisp' : Q() < 0.6 ? 'low' : 'sprig', x, z, {});
      }
      const woody = S.tb + S.dead;
      for (let k = Q.count((area / 40) * (0.05 + woody * 1.5) * P.wood); k > 0; k--) {
        const [x, z] = pt();
        if (put('branch', x, z, { strict: true, soft: 0.6 })) colony(x, z, 0.8, 4, 'low');
      }
      if (t.e < 20) {
        for (let k = Q.count((area / 8) * (0.2 + woody * 1.5) * P.litter); k > 0; k--) {
          const [x, z] = pt();
          put('twigs', x, z, {});
        }
        for (let k = Q.count((area / 10) * woody * 1.5 * P.litter); k > 0; k--) {
          const [x, z] = pt();
          put('litter', x, z, { tint: [1, 1, 1] });
        }
      }
      for (let k = Q.count((area / 50) * P.tussock * (0.3 + S.wet)); k > 0; k--) {
        const [x, z] = pt();
        put('hummock', x, z, { strict: true, soft: 0.8 });
      }
    } else {
      const lod = clamp((P.near * 1.6) / t.e, 0.3, 1),
        grow = 1 / Math.sqrt(lod);
      for (let k = Q.count((area / 16) * P.density * lod * P.far); k > 0; k--) {
        const [x, z] = pt(),
          s = site(x, z);
        if (s.ok < 0.5) continue;
        const V = vigour(s, x, z),
          wet = zone(s, x, z) === 2;
        const u = Q();
        if (u < V.b * 0.55 * P.shrub)
          put(wet ? FL.thickWet : FL.thickDry, x, z, { s: Q.range(0.8, 1.3) * Math.min(grow, 1.5), strict: true });
        else if (u < V.b * 0.55 + (s.edge * 0.08 + 0.01) * P.sapling)
          put(Q() < 0.6 ? 'sapling' : FL.tall, x, z, { h: Q.range(1.8, 3.4), strict: true });
        else if (Q() < V.g * 1.4 * P.grass)
          put(wet ? FL.standWet : FL.standDry, x, z, {
            s: Q.range(0.9, 1.4) * Math.min(grow, 1.6),
            sy: (1 / Math.min(grow, 1.6)) * 1.2,
          });
      }
    }
  }
  let debris = [];
  if (P.debris > 0 && lib.groups.tuft) {
    const src = placed.slice();
    for (const a of anchors)
      if (a.k === 'tree') src.push({ x: a.x, z: a.z, r: a.r, h: 2, kind: a.conifer ? 'conifer' : 'tree' });
      else if (a.k === 'log') src.push({ x: a.x, z: a.z, r: 0.3, h: 1, kind: 'log' });
      else if (a.part && !a.quiet) src.push({ x: a.x, z: a.z, r: a.r, h: 1, kind: 'log' });
    debris = scatterLitter({ ...dressK, src, N, windAz, seed });
  }
  let under = null;
  if (lib.groups.under && P.undergrowth !== 0 && P.undergrowth !== false) {
    try {
      under = undergrowth({
        ...dressK,
        lib,
        N,
        R: rng(seed * 71 + 5),
        site,
        trees: env.trees || [],
        logs: env.logs || [],
        clumps: env.clumps || [],
        kept: keptC,
        bare: hard.filter((q) => q.bare),
        calm: (x, z) => (inCalm(x, z) ? 1 : 0),
        ok: (x, z) => {
          const G = Gat(x, z);
          return (
            G.at('ok', x, z) > 0.5 && G.at('rock', x, z) < 0.55 && G.at('slope', x, z) < 0.9 && free(x, z, 0.1, 0.3, 1)
          );
        },
      });
    } catch (e) {
      stats.underErr = String((e && e.message) || e);
      console.warn('[cover] undergrowth', e);
    }
  }
  stats.n = I.n;
  stats.ms = Math.round(performance.now() - t0);
  stats.tiles = tiles.length;
  return { stats, guard, views, brows, debris, zone: Z, look: under?.look };
}
const set = (s) => Object.fromEntries(s.split(' ').map((k) => [k, 1]));
const FINE = set('sparse feather needlegrass reedgrass hairgrass sedge low bent wisp');
const GRASSY = set(
  'tangle form brush forb single mat tuft fray sparse lone weed corner stalk bent sunk sward trail feather needlegrass reedgrass hairgrass sedge cotton low lodged wisp',
);
const LOWLY = set('tuft fray sparse lone low wisp sprig sward weed stalk sunk');
const OPEN = set('tuft fray sparse lone weed stalk corner');
const DENSE = set('sward trail feather needlegrass reedgrass hairgrass sedge cotton low lodged bent wisp');
const SHRUBBY = set('spirea rose pea willow nana hazel rasp wormwood');
