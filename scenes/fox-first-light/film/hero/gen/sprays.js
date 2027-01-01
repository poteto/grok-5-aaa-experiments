import { TAU, clamp, sat, lerp, sstep, rng, add, sub, len, norm, mix3, spin, turn, noise3 } from './core.js';

export const TW = 256,
  TH = 320,
  HW = TW / TH / 2;

export const TEMPL = [
  { k: 0, s: 3, n: 0.7 },
  { k: 0, s: 8, n: 0.8 },
  { k: 0, s: 15, n: 0.65 },
  { k: 0, s: 21, n: 0.85 },
  { k: 0, s: 34, n: 0.7 },
  { k: 1, s: 5, n: 0.85 },
  { k: 1, s: 9, n: 0.9 },
  { k: 2, s: 4, n: 1 },
];
export const HANG = [0, 1, 2, 3, 4],
  RISE = [5, 6],
  DEAD = [7];
const LIM = HW * 0.94,
  AX = [0, 1, 0];

function growT(S) {
  const R = rng(S.s * 977),
    out = [];
  const seg = (a, b, ra, rb, t) => out.push(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, t);
  const inside = (p) => Math.abs(p[0]) < LIM && p[1] > 0.005 && p[1] < 0.99;
  const keepIn = (p, d) =>
    Math.abs(p[0]) > LIM * 0.7 && p[0] * d[0] > 0 ? norm([d[0] * 0.5 - p[0] * 0.6, d[1] + 0.4, d[2]]) : d;
  if (S.k === 0) {
    const hang = (p, d, L, r, lvl, tone) => {
      const n = Math.max(4, Math.round(L / 0.06)),
        st = L / n;
      let w = 0,
        z = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        w = w * 0.8 + R.gauss() * 0.03;
        z = z * 0.8 + R.gauss() * 0.03;
        d = keepIn(p, norm(add(turn(d, AX, 0.12), [w * 1.5 + R.gauss() * 0.08, 0, z])));
        const e = add(p, d, st);
        if (!inside(e)) return;
        const ra = r * (1 - 0.5 * t),
          rb = r * (1 - 0.5 * (t + 1 / n));
        seg(p, e, ra, rb, tone * (0.92 + 0.16 * t));
        if (R() < 0.5) {
          const f = add(e, spin(d, 0.6, R() * TAU), R.range(0.01, 0.025));
          if (inside(f)) seg(e, f, 0.0018, 0.0013, tone * 1.1);
        }
        if (lvl < 2 && i < n - 3 && R() < (lvl ? 0.12 : 0.3) * S.n)
          hang(
            e,
            spin(d, R.range(0.35, 0.75), R() * TAU),
            (L - i * st) * R.range(0.45, 1.0),
            Math.max(0.0011, ra * 0.85),
            lvl + 1,
            tone * R.range(0.9, 1.1),
          );
        p = e;
      }
      if (R() < 0.08)
        for (let c = 0; c < 2; c++) {
          const f = add(p, spin(d, 0.3, c * 3), 0.03);
          if (inside(f)) seg(p, f, 0.0024, 0.002, 1.25);
        }
    };
    for (let c = 0; c < 2; c++) {
      const side = c ? -1 : 1;
      let p = [0, 0.01, 0],
        d = norm([side * R.range(1.4, 3), 1, R.gauss() * 0.6]);
      const n = c ? 6 : 10,
        st = 0.065;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        d = keepIn(p, norm(add(turn(d, AX, 0.1), [R.gauss() * 0.14, 0, R.gauss() * 0.14])));
        const e = add(p, d, st);
        if (!inside(e)) break;
        seg(p, e, 0.0042 * (1 - 0.6 * t), 0.0042 * (1 - 0.6 * (t + 1 / n)), 0.85);
        const k = Math.floor(1.65 * S.n + R());
        for (let q = 0; q < k; q++) {
          let o = mix3(p, e, R());
          const az = R() * TAU,
            sp = R.range(0.5, 1.6),
            tone = R.range(0.85, 1.15);
          let cd = norm([Math.cos(az) * sp - side * 0.3, 0.8, Math.sin(az) * sp]);
          const m = Math.abs(o[0]) > LIM * 0.5 ? R.int(0, 2) : R.int(0, 4);
          if (cd[0] * o[0] > 0 && Math.abs(o[0]) > LIM * 0.4) cd = norm([-cd[0] * 0.5, 1, cd[2]]);
          for (let j = 0; j < m; j++) {
            const f = add(o, cd, 0.05);
            if (!inside(f)) break;
            seg(o, f, 0.0026, 0.0023, tone * 0.9);
            o = f;
            cd = turn(cd, AX, 0.35);
          }
          const edge = 1 - 0.5 * (Math.abs(o[0]) / LIM) ** 2,
            tl = (0.98 - o[1]) * R.range(0.25, 1.0) * edge;
          if (tl > 0.08) hang(o, cd, tl, R.range(0.0014, 0.0021), 0, tone);
        }
        p = e;
      }
    }
    return out;
  }
  const dead = S.k === 2;
  const shoot = (p, d, L, r, lvl, tone) => {
    const n = [9, 5, 3, 2][lvl],
      st = L / n;
    let az = R() * TAU;
    for (let i = 0; i < n; i++) {
      const t = i / n,
        k = dead ? 0.2 : 0.11;
      d = keepIn(p, norm([d[0] + R.gauss() * k, d[1] + 0.05 + R.gauss() * k * 0.4, d[2] + R.gauss() * k]));
      const e = add(p, d, st);
      if (!inside(e)) return;
      const ra = r * (1 - 0.65 * t),
        rb = r * (1 - 0.65 * (t + 1 / n));
      seg(p, e, ra, rb, tone * (0.88 + 0.25 * t));
      if (!dead && lvl && R() < 0.5) {
        const f = add(e, spin(d, 0.8, R() * TAU), R.range(0.015, 0.04));
        if (inside(f)) seg(e, f, 0.0014, 0.001, tone * 1.15);
      }
      if (lvl < (dead ? 2 : 3)) {
        const kids = Math.floor([1.1, 0.55, 0.15][lvl] * S.n * (dead ? 0.6 : 1) + R());
        for (let c = 0; c < kids; c++) {
          az += 2.4 + R.gauss() * 0.5;
          const cd = spin(d, R.range(0.45, 0.85), az);
          let cl = L * lerp(0.65, 0.25, t) * R.range(0.6, 1.2);
          cl = Math.min(cl, (0.98 - e[1]) * 1.1);
          if (Math.abs(cd[0]) > 0.05) cl = Math.min(cl, Math.max(0, (Math.sign(cd[0]) * LIM - e[0]) / cd[0]));
          if (cl < 0.04) continue;
          shoot(e, cd, cl, Math.max(0.0015, ra * 0.7), lvl + 1, tone * R.range(0.85, 1.15));
          d = norm(add(d, cd, -0.08));
        }
      }
      p = e;
    }
  };
  shoot([0, 0.01, 0], norm([R.gauss() * 0.08, 1, R.gauss() * 0.08]), 0.96, 0.0045, 0, 1);
  if (!dead)
    for (const s of [-1, 1])
      shoot([0, 0.02, 0], norm([s * 0.45, 1, R.gauss() * 0.3]), R.range(0.5, 0.7), 0.0034, 0, 1.05);
  return out;
}

const THICK = 1.1,
  EXPO = 1.6;
let GEO = null;

export function templates() {
  if (GEO) return GEO;
  return (GEO = TEMPL.map((S) => {
    const g = new Float32Array(growT(S));
    let a = 0;
    for (let i = 0; i < g.length; i += 9) a += Math.hypot(g[i + 3] - g[i], g[i + 4] - g[i + 1]) * (g[i + 6] + g[i + 7]);
    return { ...S, g, area: (a * THICK * EXPO * 0.51) / (2 * HW) };
  }));
}

export function bakeSprays() {
  const G = templates(),
    W = TW * G.length,
    H = TH,
    N = W * H;
  const cov = new Float32Array(N),
    tone = new Float32Array(N),
    fr = new Float32Array(N),
    dep = new Float32Array(N);
  G.forEach((S, k) => {
    const g = S.g,
      sc = TH,
      ox = k * TW;
    for (let i = 0; i < g.length; i += 9) {
      const ax = g[i] * sc + TW / 2,
        ay = g[i + 1] * sc,
        bx = g[i + 3] * sc + TW / 2,
        by = g[i + 4] * sc,
        dx = bx - ax,
        dy = by - ay,
        L2 = dx * dx + dy * dy;
      const ra = Math.max(0.3, g[i + 6] * sc * THICK),
        rb = Math.max(0.25, g[i + 7] * sc * THICK),
        rm = Math.max(ra, rb) + 1;
      const f =
        sat(1.3 - g[i + 6] * 400) *
        (0.4 + 0.6 * sat(g[i + 1] * 1.6)) *
        sat(0.8 + 0.6 * noise3(g[i] * 12, g[i + 1] * 12, k));
      const z = sat(0.5 + g[i + 2] / (HW * 2));
      const x0 = Math.max(1, Math.floor(Math.min(ax, bx) - rm)),
        x1 = Math.min(TW - 2, Math.ceil(Math.max(ax, bx) + rm)),
        y0 = Math.max(1, Math.floor(Math.min(ay, by) - rm)),
        y1 = Math.min(H - 2, Math.ceil(Math.max(ay, by) + rm));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5 - ax,
            py = y + 0.5 - ay,
            t = L2 > 1e-6 ? sat((px * dx + py * dy) / L2) : 0;
          const ex = px - dx * t,
            ey = py - dy * t,
            d = Math.sqrt(ex * ex + ey * ey),
            r = ra + (rb - ra) * t;
          const c = (r < 0.5 ? sat(1 - d) * r * 2 : sat(r + 0.5 - d)) * EXPO;
          if (c <= 0) continue;
          const o = y * W + ox + x;
          cov[o] += c;
          tone[o] += c * g[i + 8];
          fr[o] += c * f;
          dep[o] += c * z;
        }
    }
  });
  let L = new Float32Array(N * 4);
  const fill = G.map(() => 0);
  for (let i = 0; i < N; i++) {
    const c = cov[i];
    if (c <= 0) continue;
    const a = 1 - Math.exp(-c);
    L[i * 4] = sat((tone[i] / c) * 0.5) * a;
    L[i * 4 + 1] = (fr[i] / c) * a;
    L[i * 4 + 2] = (dep[i] / c) * a;
    L[i * 4 + 3] = a;
    fill[((i % W) / TW) | 0] += a / (TW * TH);
  }
  const mips = [];
  let w = W,
    h = H;
  for (let m = 0; m < 6; m++) {
    const b = new Uint8Array(w * h * 4);
    for (let i = 0; i < b.length; i++) b[i] = L[i] * 255 + 0.5;
    mips.push({ w, h, data: b });
    const nw = w >> 1,
      nh = h >> 1,
      n = new Float32Array(nw * nh * 4),
      boost = 1;
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        const o = (y * 2 * w + x * 2) * 4,
          q = (y * nw + x) * 4;
        for (let c = 0; c < 4; c++)
          n[q + c] = (L[o + c] + L[o + 4 + c] + L[o + w * 4 + c] + L[o + w * 4 + 4 + c]) * 0.25;
        if (boost > 1 && n[q + 3] > 0) {
          const f = Math.min(0.95, n[q + 3] * boost) / n[q + 3];
          for (let c = 0; c < 4; c++) n[q + c] *= f;
        }
      }
    L = n;
    w = nw;
    h = nh;
  }
  return { mips, fill };
}

export const TONE = {
  twig: [0.105, 0.088, 0.088],
  twig2: [0.135, 0.113, 0.108],
  limb: [0.15, 0.132, 0.126],
  white: [0.5, 0.49, 0.47],
  dead: [0.15, 0.135, 0.125],
  tau: 0.36,
};
export const whiteOf = (r) => sstep(0.009, 0.028, r);
export function limbTone(r, tone, dead) {
  if (dead)
    return mix3(
      TONE.dead.map((v) => v * (0.8 + 0.4 * tone)),
      [0.42, 0.4, 0.38],
      whiteOf(r) * 0.8,
    );
  return mix3(
    r < 0.006 ? mix3(TONE.twig, TONE.limb, tone * 0.7) : mix3(TONE.limb, TONE.twig2, tone * 0.5),
    TONE.white,
    whiteOf(r) * 0.85,
  );
}
export const sprayArea = (s) => s.L * s.L * 2 * HW * s.wid * templates()[s.tpl].area;

export function crownSprays(T) {
  if (T.sprays) return T.sprays;
  const R = rng(T.seed * 13 + 5),
    out = [];
  const roots = T.twigs.filter((t) => !t.par && t.lvl >= 2 && t.p[1] > 0.6);
  if (!roots.length) return (T.sprays = []);
  const ys = roots.map((t) => t.p[1]).sort((a, b) => a - b),
    y0 = ys[Math.floor(ys.length * 0.05)],
    y1 = Math.max(ys[ys.length - 1], T.H || 0);
  const base = T.sprayL ?? clamp(0.55 + (T.H || 12) * 0.05, 0.65, 1.5),
    droop = T.hangP ?? 0.9,
    tint = R();
  const put = (p, d, L, t) => {
    const h = sat((p[1] - y0) / Math.max(1, y1 - y0));
    let tpl, dir;
    if (t.dead) {
      tpl = DEAD[0];
      dir = norm([d[0], d[1] - 0.3, d[2]]);
      L *= 0.8;
    } else if (R() < droop * lerp(1.05, 0.3, h)) {
      tpl = R.pick(HANG);
      const k = R.range(0.2, 0.6);
      dir = norm([d[0] * k + R.gauss() * 0.12, -1, d[2] * k + R.gauss() * 0.12]);
      L *= R.range(0.85, 1.6) * lerp(1.15, 0.75, h);
    } else {
      tpl = R.pick(RISE);
      dir = norm([d[0] + R.gauss() * 0.2, d[1] + 0.25, d[2] + R.gauss() * 0.2]);
      L *= 0.9;
    }
    if (dir[1] < 0 && p[1] + dir[1] * L < 0.3) L = Math.max(0.2, (p[1] - 0.3) / -dir[1]);
    const tone = sat(t.col * 0.3 + R() * 0.5 + tint * 0.2);
    out.push({
      a: p,
      b: add(p, dir, L),
      L,
      wid: R.range(0.9, 1.25),
      tpl,
      gain: 1,
      col: t.dead ? TONE.dead.map((v) => v * (0.8 + 0.4 * tone)) : mix3(TONE.twig, TONE.twig2, tone),
      sway: Math.min(1, t.sway + 0.3),
      dead: t.dead,
      flip: R() < 0.5 ? 1 : 0,
      rank: R(),
      root: t,
    });
  };
  for (const t of roots) {
    const P = (i) => [t.p[i * 3], t.p[i * 3 + 1], t.p[i * 3 + 2]],
      a = P(0),
      e = P(t.n - 1),
      l = len(sub(e, a)),
      d = norm(sub(e, a));
    const n = Math.max(1, Math.floor((l / base) * 1.5 + R() * 0.9));
    for (let k = 0; k < n; k++) {
      const i = Math.min(t.n - 1, Math.round((t.n - 1) * (k === 0 ? R.range(0.5, 1) : R.range(0.15, 0.9))));
      put(P(i), k === 0 ? d : spin(d, R.range(0.4, 0.9), R() * TAU), base * R.range(0.7, 1.3), t);
    }
  }
  let cx = 0,
    cz = 0,
    lo = 1e9,
    hi = -1e9;
  const live = out.filter((s) => !s.dead);
  if (!live.length) return (T.sprays = out);
  for (const s of live) {
    cx += s.b[0];
    cz += s.b[2];
    hi = Math.max(hi, s.b[1], s.a[1]);
  }
  const lows = live.map((s) => Math.min(s.a[1], s.b[1])).sort((a, b) => a - b);
  lo = lows[Math.floor(lows.length * 0.04)];
  cx /= live.length;
  cz /= live.length;
  const ds = live.map((s) => Math.hypot(s.b[0] - cx, s.b[2] - cz)).sort((a, b) => a - b),
    cr = Math.max(0.5, ds[Math.floor(ds.length * 0.9)]);
  const sil = Math.max(1, 2 * cr * Math.max(1, hi - lo) * 0.7);
  const cell = Math.max(0.6, cr * 0.45),
    grid = new Map(),
    key = (i, j, k) => (i + 64) * 16384 + (j + 64) * 128 + k + 64;
  for (const s of live) {
    const m = mix3(s.a, s.b, 0.5);
    s.c = m.map((v) => Math.floor(v / cell));
    const k = key(...s.c);
    grid.set(k, (grid.get(k) || 0) + sprayArea(s));
  }
  let mean = 0;
  for (const s of live) {
    let v = 0;
    const [i, j, k] = s.c;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) v += (grid.get(key(i + a, j + b, k + c)) || 0) * (a | b | c ? 0.5 : 1);
    s.loc = v;
    mean += v;
  }
  mean /= live.length;
  let tot = 0;
  for (const s of live) {
    s.eq = clamp(Math.pow(mean / s.loc, 0.6), 0.4, 1.8);
    tot += sprayArea(s) * s.eq;
  }
  let g = ((T.tau ?? TONE.tau) * sil) / tot,
    keep = out;
  const scale = (sc) => {
    for (const s of live) {
      s.L *= sc;
      s.b = mix3(s.a, s.b, sc);
    }
    g /= sc * sc;
  };
  if (g < 0.9) {
    scale(clamp(Math.sqrt(g / 0.9), 0.75, 1));
    if (g < 0.85) {
      const k = g / 0.85;
      let kept = 0,
        all = 0;
      keep = out.filter((s) => {
        if (s.dead) return true;
        const w = sprayArea(s) * s.eq;
        all += w;
        if (R() < k * s.eq) {
          kept += w;
          return true;
        }
        return false;
      });
      g *= all / Math.max(kept, 1e-6);
    }
  } else if (g > 1.3) scale(clamp(Math.sqrt(g / 1.3), 1, 1.35));
  g = clamp(g, 0.7, 1.25);
  let area = 0;
  for (const s of keep)
    if (!s.dead) {
      s.gain = clamp(g * lerp(1, s.eq, 0.5), 0.6, 1.4);
      area += sprayArea(s) * s.gain;
    }
  T.crown = { c: [cx, (lo + hi) / 2, cz], r: cr, lo, hi, tau: area / sil };
  return (T.sprays = keep);
}

export function crownLight(T, sun = [0.8, 0.12, -0.5]) {
  const S = crownSprays(T);
  if (!S.length) return null;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const s of S)
    for (const p of [s.a, s.b])
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], p[c] - 0.5);
        hi[c] = Math.max(hi[c], p[c] + 0.5);
      }
  const cs = Math.max(0.25, Math.max(hi[0] - lo[0], hi[2] - lo[2], (hi[1] - lo[1]) / 2) / 20);
  const [nx, ny, nz] = hi.map((h, c) => Math.ceil((h - lo[c]) / cs) + 1),
    D = new Float32Array(nx * ny * nz),
    inv = 1 / (cs * cs * cs);
  const id = (x, y, z) => {
    const i = Math.round((x - lo[0]) / cs),
      j = Math.round((y - lo[1]) / cs),
      k = Math.round((z - lo[2]) / cs);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
  };
  const put = (x, y, z, a) => {
    const i = id(x, y, z);
    if (i >= 0) D[i] += a * inv;
  };
  for (const s of S) {
    const A = sprayArea(s) * s.gain * 1.2;
    for (let q = 0; q < 4; q++) {
      const p = mix3(s.a, s.b, 0.2 + q * 0.22);
      put(p[0], p[1], p[2], A / 4);
    }
  }
  for (const A of T.axes)
    for (let i = 1; i < A.P.length; i++) {
      const l = A.S[i] - A.S[i - 1],
        n = Math.max(1, Math.ceil(l / cs));
      for (let q = 0; q < n; q++) {
        const p = mix3(A.P[i - 1], A.P[i], (q + 0.5) / n);
        put(p[0], p[1], p[2], (l / n) * A.ri[i] * 3);
      }
    }
  const march = (x, y, z, d) => {
    let t = 0;
    for (let s = 0.7; s < 40; s++) {
      const i = id(x + d[0] * s * cs, y + d[1] * s * cs, z + d[2] * s * cs);
      if (i < 0) break;
      t += D[i] * cs;
    }
    return t;
  };
  const N = D.length,
    V = new Float32Array(N * 2),
    L = norm(sun),
    sky = [
      [0, 1, 0],
      [0.7, 0.7, 0],
      [-0.7, 0.7, 0],
      [0, 0.7, 0.7],
      [0, 0.7, -0.7],
    ];
  for (let j = 0; j < ny; j++)
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const x = lo[0] + i * cs,
          y = lo[1] + j * cs,
          z = lo[2] + k * cs,
          o = ((j * nz + k) * nx + i) * 2;
        let a = 0;
        for (const d of sky) a += Math.exp(-march(x, y, z, d) * 0.8);
        V[o] = a / 5;
        V[o + 1] = Math.exp(-march(x, y, z, L));
      }
  const out = [1, 1];
  return (x, y, z) => {
    const fx = clamp((x - lo[0]) / cs, 0, nx - 1.001),
      fy = clamp((y - lo[1]) / cs, 0, ny - 1.001),
      fz = clamp((z - lo[2]) / cs, 0, nz - 1.001);
    const i = fx | 0,
      j = fy | 0,
      k = fz | 0,
      u = fx - i,
      v = fy - j,
      w = fz - k;
    out[0] = out[1] = 0;
    for (let c = 0; c < 8; c++) {
      const a = c & 1,
        b = (c >> 1) & 1,
        e = c >> 2,
        wt = (a ? u : 1 - u) * (b ? v : 1 - v) * (e ? w : 1 - w),
        o = (((j + b) * nz + k + e) * nx + i + a) * 2;
      out[0] += V[o] * wt;
      out[1] += V[o + 1] * wt;
    }
    return out;
  };
}
