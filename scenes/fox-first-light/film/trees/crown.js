import { rng, nrm, nv, add, sub, len, mixv, spin, clamp, sat, lerp, sstep, TAU, vnoise } from './util.js';

export const CROWN = { keep: 0.72, keep2: 0.8, thick: 1.35, sprayL: 1.0, gap: 0.36, inner: 0.25, tau: 0.7 };

export const T0 = 16;
export const TILES = [
  { kind: 7, hw: 0.28, seed: 71, n: 1.0 },
  { kind: 7, hw: 0.32, seed: 72, n: 1.1 },
  { kind: 7, hw: 0.26, seed: 73, n: 0.9 },
  { kind: 7, hw: 0.34, seed: 74, n: 1.15 },
  { kind: 8, hw: 0.34, seed: 81, n: 1.0 },
  { kind: 8, hw: 0.38, seed: 82, n: 1.1 },
  { kind: 8, hw: 0.32, seed: 83, n: 0.9 },
  { kind: 8, hw: 0.36, seed: 84, n: 1.2 },
];
export const HANG = [16, 17, 18, 19],
  RISE = [20, 21, 22, 23];
export const TFILL = [0.169, 0.163, 0.131, 0.147, 0.094, 0.084, 0.075, 0.114];

export function growTile(S) {
  const R = rng(S.seed),
    out = [],
    lim = S.hw * 0.93;
  const ok = (e) => Math.abs(e[0]) < lim && e[1] < 0.98 && e[1] > 0.004;
  const seg = (a, b, ra, rb, t, w) => out.push(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, t, w);
  const run = (p, d, L, r0, r1, pull, wob, tone, w, each) => {
    const n = Math.max(4, Math.round(L / 0.06)),
      st = L / n;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      k = k * 0.7 + R.g() * wob;
      d = nrm(d[0] + k, d[1] + pull, d[2] * 0.9);
      if (Math.abs(p[0]) > lim * 0.72) d = nrm(d[0] - p[0] * 0.9, d[1] + 0.1, d[2]);
      const e = add(p, d, st);
      if (!ok(e)) break;
      const ra = lerp(r0, r1, t),
        rb = lerp(r0, r1, t + 1 / n);
      seg(p, e, ra, rb, tone * (0.85 + 0.35 * t), w * (0.35 + 0.65 * t));
      if (each) each(e, d, t, ra, i, n);
      p = e;
    }
  };
  if (S.kind === 7) {
    const whip = (p, d, L, r, tone, lvl = 0) =>
      run(p, d, L, r, r * 0.55, 0.22, 0.03, tone, R() < 0.4 ? R.r(0.85, 1.0) : R.r(0.05, 0.3), (e, dd, t, ra, i) => {
        if (lvl < 1 && i > 0 && t < 0.6 && R() < 0.16 * S.n)
          whip(
            e,
            nrm(dd[0] + (R() < 0.5 ? -1 : 1) * R.r(0.25, 0.5), dd[1], 0),
            L * (1 - t) * R.r(0.5, 0.9),
            ra * 0.85,
            tone * R.r(0.8, 1.25),
            1,
          );
      });
    const carrier = (p, d, L, r, main) => {
      let side = R() < 0.5 ? 1 : -1;
      run(p, d, L, r, r * 0.35, 0.1, 0.06, 0.7, 0.3, (e, dd, t, ra, i, n) => {
        if (i >= n - 1) return;
        side = -side;
        const k = Math.floor((main ? 0.8 : 0.6) * S.n + R());
        for (let q = 0; q < k; q++) {
          const s = q ? -side : side,
            rem = 0.97 - e[1];
          const tl = Math.min(rem * R.r(0.6, 1.0), R.r(0.45, 0.95));
          if (tl > 0.1)
            whip(e, nrm(dd[0] * 0.5 + s * R.r(0.15, 0.6), 0.9, R.g() * 0.5), tl, R.r(0.0034, 0.0046), R.r(0.75, 1.3));
        }
      });
    };
    carrier([0, 0.01, 0], nrm(R.g() * 0.2, 1, 0), 0.92, 0.0075, true);
    for (const s of [-1, 1])
      carrier([0, 0.04, 0], nrm(s * R.r(0.4, 0.7), 0.9, R.g() * 0.3), R.r(0.5, 0.7), 0.0055, false);
    return out;
  }
  const shoot = (p, d, L, r, lvl, tone) => {
    let side = R() < 0.5 ? 1 : -1;
    run(
      p,
      d,
      L,
      r,
      r * 0.4,
      0.03,
      0.05,
      tone,
      lvl ? (R() < 0.5 ? R.r(0.8, 1.0) : R.r(0.15, 0.45)) : 0.3,
      (e, dd, t, ra, i, n) => {
        if (lvl > 1 || i >= n - 1 || t < 0.08) return;
        if (R() > (lvl ? 0.3 : 0.7) * S.n) return;
        side = -side;
        const a = R.r(0.3, 0.6) * side,
          c = Math.cos(a),
          s = Math.sin(a);
        const cd = nrm(dd[0] * c - dd[1] * s, dd[0] * s + dd[1] * c, R.g() * 0.4);
        let cl = (lvl ? L * lerp(0.7, 0.4, t) : L * lerp(0.62, 0.25, t)) * R.r(0.7, 1.25);
        if (Math.abs(cd[0]) > 0.05) cl = Math.min(cl, Math.max(0, (Math.sign(cd[0]) * lim - e[0]) / cd[0]));
        if (cd[1] > 0.05) cl = Math.min(cl, (0.97 - e[1]) / cd[1]);
        if (cl > 0.08) shoot(e, cd, cl, Math.max(0.003, ra * 0.7), lvl + 1, R.r(0.75, 1.3));
      },
    );
  };
  shoot([0, 0.01, 0], nrm(R.g() * 0.1, 1, 0), 0.95, 0.006, 0, 0.7);
  for (const s of [-1, 1])
    shoot([0, 0.03, 0], nrm(s * R.r(0.25, 0.45), 1, R.g() * 0.3), R.r(0.55, 0.8), 0.0045, 0, 0.8);
  return out;
}

export function bakeTiles(base, TW, TH, COLS) {
  const W = TW * COLS,
    H = TH;
  const cov = new Float32Array(W * H),
    tone = new Float32Array(W * H),
    dep = new Float32Array(W * H),
    wt = new Float32Array(W * H);
  const fills = [];
  TILES.forEach((S, k) => {
    const g = growTile(S),
      ox = k * TW,
      sx = TW / (2 * S.hw),
      sy = TH;
    for (let i = 0; i < g.length; i += 10) {
      const ax = g[i] * sx + TW / 2,
        ay = g[i + 1] * sy,
        bx = g[i + 3] * sx + TW / 2,
        by = g[i + 4] * sy;
      const dx = bx - ax,
        dy = by - ay,
        L2 = dx * dx + dy * dy;
      const ra = Math.max(0.6, g[i + 6] * sx * 1.25),
        rb = Math.max(0.5, g[i + 7] * sx * 1.25),
        rm = Math.max(ra, rb) + 1;
      const x0 = Math.max(2, Math.floor(Math.min(ax, bx) - rm)),
        x1 = Math.min(TW - 3, Math.ceil(Math.max(ax, bx) + rm));
      const y0 = Math.max(2, Math.floor(Math.min(ay, by) - rm)),
        y1 = Math.min(TH - 3, Math.ceil(Math.max(ay, by) + rm));
      const z = sat(0.5 + g[i + 2] / (S.hw * 1.5));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5 - ax,
            py = y + 0.5 - ay,
            t = L2 > 1e-6 ? sat((px * dx + py * dy) / L2) : 0;
          const d = Math.hypot(px - dx * t, py - dy * t),
            r = ra + (rb - ra) * t,
            c = sat(r + 0.5 - d);
          if (c <= 0) continue;
          const o = y * W + ox + x;
          if (c > cov[o]) {
            tone[o] = g[i + 8];
            dep[o] = z;
            wt[o] = g[i + 9];
          }
          cov[o] = Math.max(cov[o], c * 0.97);
        }
    }
    let tot = 0;
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) tot += cov[y * W + ox + x];
    fills.push(tot / (TW * TH));
  });
  let lvl = new Float32Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const a = cov[i];
    if (a <= 0) continue;
    lvl[i * 4] = sat(tone[i] * 0.5) * a;
    lvl[i * 4 + 1] = wt[i] * a;
    lvl[i * 4 + 2] = dep[i] * a;
    lvl[i * 4 + 3] = a;
  }
  const mips = [];
  let w = W,
    h = H;
  base.mips.forEach((m, l) => {
    const data = new Uint8Array(m.w * (m.h + h) * 4);
    data.set(m.data);
    const off = m.data.length;
    for (let i = 0; i < lvl.length; i++) data[off + i] = lvl[i] * 255 + 0.5;
    mips.push({ w: m.w, h: m.h + h, data });
    const nw = w >> 1,
      nh = h >> 1,
      n = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++) {
        const o = (y * 2 * w + x * 2) * 4,
          q = (y * nw + x) * 4;
        for (let c = 0; c < 4; c++)
          n[q + c] = (lvl[o + c] + lvl[o + 4 + c] + lvl[o + w * 4 + c] + lvl[o + w * 4 + 4 + c]) * 0.25;
      }
    const tw = TW >> (l + 1),
      th = TH >> (l + 1);
    for (let k = 0; k < COLS; k++) {
      let s0 = 0;
      const f = (a) => Math.min(0.97, Math.pow(a, 1.25) * 1.6);
      for (let y = 0; y < th; y++) for (let x = k * tw; x < (k + 1) * tw; x++) s0 += f(n[(y * nw + x) * 4 + 3]);
      const g = clamp((fills[k] * tw * th) / Math.max(s0, 1e-6), 0.7, 1.6);
      for (let y = 0; y < th; y++)
        for (let x = k * tw; x < (k + 1) * tw; x++) {
          const o = (y * nw + x) * 4,
            a = n[o + 3];
          if (a <= 0) continue;
          const s = Math.min(0.97, f(a) * g) / a;
          for (let c = 0; c < 4; c++) n[o + c] = Math.min(1, n[o + c] * s);
        }
    }
    lvl = n;
    w = nw;
    h = nh;
  });
  return { mips, meta: base.meta, fills };
}

export const hasCrown = (s) => !s.sp && !s.dead && !s.bare;

export function rework(T, spec) {
  const C = CROWN,
    R = rng(spec.seed * 7 + 13),
    young = spec.d < 0.07;
  const droop = spec.droop ?? 0.8;
  const SL = (spec.sprayL ?? clamp(0.5 + T.H * 0.038, 0.6, 1.3)) * (young ? 1.25 : C.sprayL);
  const keepL = new Set(),
    sprays = [],
    whips = [];
  const lenOf = (l) => {
    let s = 0;
    for (let i = 1; i < l.p.length; i++) s += len(sub(l.p[i], l.p[i - 1]));
    return s;
  };
  const span = Math.max(1, T.h - T.clo);
  const NB = 8,
    band = new Float32Array(NB).fill(0.3),
    bc = [];
  for (let b = 0; b < NB; b++) bc.push([0, 0, 0]);
  const bi = (y) => clamp(Math.floor(((y - T.clo) / span) * NB), 0, NB - 1);
  for (const s of T.sprays) {
    const c = bc[bi(s.b[1])];
    c[0] += s.b[0];
    c[1] += s.b[2];
    c[2]++;
  }
  for (const c of bc) {
    if (c[2]) {
      c[0] /= c[2];
      c[1] /= c[2];
    } else {
      c[0] = T.cx;
      c[1] = T.cz;
    }
  }
  const acc = Array.from({ length: NB }, () => []);
  for (const s of T.sprays) {
    const b = bi(s.b[1]);
    acc[b].push(Math.hypot(s.b[0] - bc[b][0], s.b[2] - bc[b][1]));
  }
  acc.forEach((a, b) => {
    if (a.length) {
      a.sort((x, y) => x - y);
      band[b] = Math.max(0.4, a[Math.floor(a.length * 0.85)]);
    }
  });
  const shell = (p) => {
    const b = bi(p[1]);
    return sat(Math.hypot(p[0] - bc[b][0], p[2] - bc[b][1]) / band[b]);
  };
  const emit = (l, p, d, L, G, tip) => {
    const hr = sat((p[1] - T.clo) / span);
    let tpl, dir;
    const hangP = young ? 0 : clamp(droop * lerp(1.0, 0.35, hr), 0, 0.95) * sstep(2, 4, p[1]);
    if (R() < hangP) {
      tpl = R.pick(HANG);
      const k = lerp(1.0, 0.4, sat(droop)) * R.r(0.7, 1.3);
      dir = nrm(d[0] * k + R.g() * 0.1, -1, d[2] * k + R.g() * 0.1);
      L *= R.r(1.1, 1.6);
    } else {
      tpl = R.pick(RISE);
      dir = nrm(d[0] + R.g() * 0.15, d[1] + (tip ? 0.1 : 0.25), d[2] + R.g() * 0.15);
      L *= 1.1;
    }
    if (p[1] + dir[1] * L < 0.2 && dir[1] < 0) L = Math.max(0.25, (p[1] - 0.2) / -dir[1]);
    if (p[1] + dir[1] * L > T.h + 0.3 && dir[1] > 0) L = Math.max(0.3, (T.h + 0.3 - p[1]) / dir[1]);
    const b = add(p, dir, L);
    if (!young && sprays.length % 2 === 0) {
      const sh0 = shell(mixv(p, b, 0.6));
      if (sh0 > 0.6 || hr > 0.7)
        for (let q = 0; q < 2; q++) {
          const d2 = nv(add(dir, [R.g() * 0.35, R.g() * 0.15, R.g() * 0.35]));
          const L2 = L * R.r(0.8, 1.3);
          const m2 = add(p, nv(add(d2, d, 0.5)), L2 * 0.45);
          const e2 = add(m2, d2, L2 * 0.6);
          if (e2[1] > 0.3)
            whips.push({ a: p, m: m2, b: e2, sh: sh0, clump: G.clump, w: Math.min(1, (l.w0 || 0) + 0.4) });
        }
    }
    sprays.push({
      a: p,
      b,
      tpl,
      L,
      clump: G.clump,
      tone: clamp(G.tone + (R() - 0.5) * 0.3, 0, 1),
      w: Math.min(1, (l.w0 || 0) + 0.4),
      flip: R() < 0.5,
      limb: l,
      sh: shell(mixv(p, b, 0.6)),
      low: l.low,
    });
  };
  const walk = (l, G, depth) => {
    keepL.add(l);
    l.G = G;
    l.dep = depth;
    const n = l.p.length,
      L = lenOf(l);
    const th = young ? 1.2 : depth === 1 ? C.thick : C.thick * 0.95;
    for (let it = 0; it < 1; it++) {
      const P0 = l.p.slice();
      for (let i = 1; i < n - 1; i++)
        if (!l.kids.some((k) => k.i === i)) l.p[i] = mixv(P0[i], mixv(P0[i - 1], P0[i + 1], 0.5), 0.5);
    }
    for (let i = 0; i < n; i++) l.r[i] = Math.max(l.r[i] * th, (depth === 1 ? 0.004 : 0.003) * (young ? 0.6 : 1));
    if (l.stub || l.broken) return;
    const kids = l.kids.filter((k) => k.c.lvl > 0);
    const share = depth === 1 ? C.keep2 : 0.6;
    const ranked = kids
      .map((k) => ({ k, s: lenOf(k.c) * (0.6 + 0.8 * R()) + (k.i / n) * 0.8 }))
      .sort((a, b) => b.s - a.s);
    const nk = depth > 2 ? 0 : Math.round(kids.length * (young ? 0.8 : share));
    l.kids = ranked.slice(0, nk).map((q) => q.k);
    for (const k of l.kids) walk(k.c, G, depth + 1);
    if (l.dead) return;
    const t0 = depth === 1 ? (young ? 0.2 : C.inner) : 0.1;
    let s = 0,
      next = L * t0 + R() * SL * 0.3,
      az = R() * TAU;
    const gap = (SL * C.gap * (depth === 1 ? 1.0 : 1)) / G.dens;
    for (let i = 1; i < n; i++) {
      const a = l.p[i - 1],
        b = l.p[i],
        sl = len(sub(b, a)),
        d = nv(sub(b, a));
      while (next < s + sl && next < L - SL * 0.25) {
        const p = mixv(a, b, (next - s) / Math.max(sl, 1e-4));
        az += 2.4 + R.g() * 0.6;
        emit(l, p, spin(d, R.r(0.3, 0.7), az), SL * R.r(0.7, 1.2) * (l.low ? 0.7 : 1), G, false);
        next += gap * R.r(0.7, 1.3);
      }
      s += sl;
    }
    if (n > 1) emit(l, l.p[n - 1], nv(sub(l.p[n - 1], l.p[n - 2])), SL * R.r(0.8, 1.15), G, true);
  };
  const ph = R() * 20;
  const stem = (l) => {
    keepL.add(l);
    const mains = l.kids.filter((k) => k.c.lvl > 0 && !k.c.stub && !k.c.low);
    const cand = mains
      .map((k) => {
        const e = k.c.p[k.c.p.length - 1];
        return { k, e, s: lenOf(k.c) * (k.c.dead ? 0.4 : 1) * (0.7 + 0.6 * R()) };
      })
      .sort((a, b) => b.s - a.s);
    const want = Math.max(Math.min(mains.length, 5), Math.round(mains.length * (young ? 0.75 : C.keep)));
    const chosen = [],
      sep = Math.max(0.5, T.cr * 0.55);
    for (const pass of [1, 0.6, 0])
      for (const c of cand) {
        if (chosen.length >= want) break;
        if (c.on) continue;
        if (chosen.some((q) => len(sub(q.e, c.e)) < sep * pass)) continue;
        c.on = 1;
        chosen.push(c);
      }
    l.kids = l.kids.filter((k) => k.c.lvl === 0 || k.c.stub || k.c.low || chosen.some((c) => c.k === k));
    for (const k of l.kids) {
      if (k.c.lvl === 0) {
        stem(k.c);
        continue;
      }
      const e = k.c.p[k.c.p.length - 1];
      const nz = vnoise(e[0] * 0.5 + ph, e[1] * 0.45 + e[2] * 0.4, 3);
      const G = { clump: R(), tone: R(), dens: (0.8 + 0.45 * nz) * clamp(spec.dens ?? 1, 0.8, 1.2) };
      walk(k.c, G, 1);
    }
    if (!l.broken) {
      const G = { clump: 0.9, tone: R(), dens: 1 };
      for (let q = 0; q < 3; q++)
        emit(
          l,
          l.p[Math.max(0, l.p.length - 1 - q)],
          spin([0, 1, 0], R.r(0.1, 0.5), R() * TAU),
          SL * R.r(0.7, 1.0),
          G,
          true,
        );
    }
  };
  for (const l of T.stems) stem(l);
  T.limbs = T.limbs.filter((l) => keepL.has(l));
  const cap = Math.round(clamp(80 + 9 * Math.pow(T.H, 1.5) * ((spec.stems || 1) > 1 ? 1.3 : 1), 120, 900));
  let S = sprays;
  if (S.length > cap) {
    for (const s of S) s.pr = R() + (1 - s.sh) * 0.2;
    S = S.slice()
      .sort((a, b) => a.pr - b.pr)
      .slice(0, cap);
  }
  const sil = Math.max(1, 2 * T.cr * Math.max(1, T.h - T.clo) * 0.7);
  const area = (s) => s.L * s.L * 2 * TILES[s.tpl - T0].hw * TFILL[s.tpl - T0];
  let A = 0;
  for (const s of S) A += area(s);
  let g = ((spec.tau ? spec.tau * 1.1 : C.tau) * sil) / Math.max(A, 1e-3);
  if (g < 0.85) {
    const k = g / 0.85;
    for (const s of S) s.pr = R() + (1 - s.sh) * 0.2 + (1 - s.clump) * 0.4;
    S = S.slice()
      .sort((a, b) => a.pr - b.pr)
      .slice(0, Math.max(20, Math.round(S.length * k)));
    A = 0;
    for (const s of S) A += area(s);
    g = ((spec.tau ? spec.tau * 1.1 : C.tau) * sil) / Math.max(A, 1e-3);
  }
  g = clamp(g, 0.7, 1.5);
  for (const s of S) s.gain = g * lerp(0.85, 1.15, s.clump) * lerp(1.2, 0.75, s.sh);
  T.sprays = S;
  T.crown = 1;
  T.whips =
    whips.length > 110
      ? whips.filter((_, i) => Math.floor((i * 110) / whips.length) !== Math.floor(((i + 1) * 110) / whips.length))
      : whips;
  return T;
}

export function exposure(trees, lib, sun, eye) {
  const sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl;
  const G = 16,
    grid = new Map(),
    key = (x, z) => Math.floor(x / G) * 4096 + Math.floor(z / G);
  const list = [];
  trees.forEach((t, i) => {
    const A = lib[t.a];
    if (!A || t.valley || Math.hypot(t.x - eye[0], t.z - eye[2]) > 420) return;
    const h = A.h * t.s;
    if (h < 3) return;
    const e = {
      i,
      t,
      x: t.x,
      z: t.z,
      y: t.y,
      h,
      top: t.y + h,
      lo: t.y + A.clo * t.s,
      cr: Math.max(0.8, A.cr * t.s * (t.girth || 1)),
      k: A.kind === 'birch' ? 1 : 2.5,
    };
    list.push(e);
    const k = key(e.x, e.z);
    let b = grid.get(k);
    if (!b) grid.set(k, (b = []));
    b.push(e);
  });
  const out = new Map();
  for (const e of list) {
    if (!e.t.cw) continue;
    const occ = [0, 0, 0];
    let front = 0,
      around = 0;
    const vx = e.x - eye[0],
      vz = e.z - eye[2],
      vd = Math.hypot(vx, vz) || 1;
    const gx = Math.floor(e.x / G),
      gz = Math.floor(e.z / G);
    for (let a = -3; a <= 3; a++)
      for (let b = -3; b <= 3; b++) {
        const B = grid.get((gx + a) * 4096 + gz + b);
        if (!B) continue;
        for (const u of B) {
          if (u === e) continue;
          const dx = u.x - e.x,
            dz = u.z - e.z,
            d = Math.hypot(dx, dz);
          if (d < 14 && u.h > e.h * 0.5) around += 1;
          const al = dx * sx + dz * sz;
          if (al > 0.5 && al < 45) {
            const off = Math.abs(dz * sx - dx * sz),
              w = u.cr + e.cr * 0.5;
            if (off < w) {
              const ch = (1 - off / w) * u.k * (1 - al / 60);
              for (let q = 0; q < 3; q++) {
                const y = e.y + e.h * [0.3, 0.6, 0.88][q] + al * 0.22;
                occ[q] += ch * sstep(-1, 3, u.top - y);
              }
            }
          }
          const fw = -(dx * vx + dz * vz) / vd;
          if (fw > 1 && fw < 45 && Math.abs((dx * vz - dz * vx) / vd) < u.cr + e.cr * 0.5 && u.top > e.lo + 2)
            front += 0.35 * u.k;
        }
      }
    const j = 0.8 + 0.4 * ((e.t.seed * 5.31) % 1);
    const edge = 1 - sstep(2, 9, around);
    const f = (o, base) => sat((Math.exp(-o * 0.9) * j + edge * 0.2) * base);
    out.set(e.i, [f(occ[0], 0.5), f(occ[1], 0.75), Math.max(0.35, f(occ[2] * 0.7, 1.1)), sat(front / 1.6)]);
  }
  return out;
}

export function skyline(list, eye) {
  const NB = 720,
    sky = new Float32Array(NB).fill(-1),
    sky2 = new Float32Array(NB).fill(-1),
    own = new Int32Array(NB).fill(-1);
  const P = list.map((e, k) => {
    const dx = e.x - eye[0],
      dz = e.z - eye[2],
      d = Math.max(2, Math.hypot(dx, dz));
    return {
      k,
      d,
      a: Math.atan2(dx, -dz),
      w: Math.atan((e.cr * 0.8) / d),
      el: Math.atan((e.y + e.h * 0.92 - eye[1]) / d),
    };
  });
  const bin = (a) => ((Math.floor((a / TAU + 0.5) * NB) % NB) + NB) % NB;
  for (const p of P) {
    if (p.d > 400) continue;
    const n = Math.max(1, Math.ceil((p.w / TAU) * NB));
    for (let q = -n; q <= n; q++) {
      const b = bin(p.a + (q / NB) * TAU),
        el = p.el - (q / n) ** 2 * 0.03;
      if (el > sky[b]) {
        sky2[b] = sky[b];
        sky[b] = el;
        own[b] = p.k;
      } else if (el > sky2[b]) sky2[b] = el;
    }
  }
  return P.map((p, k) => {
    const e = list[k],
      n = Math.max(1, Math.ceil((p.w / TAU) * NB));
    let s = 0;
    for (let q = -n; q <= n; q++) {
      const b = bin(p.a + (q / NB) * TAU);
      s += own[b] === k ? sky2[b] : sky[b];
    }
    const el = s / (2 * n + 1),
      y = eye[1] + Math.tan(el) * p.d;
    const line = clamp((y - e.y) / e.h, 0, 1.2);
    const side = (sg) => {
      let m = 0;
      for (let q = 1; q <= 3; q++) {
        const b = bin(p.a + sg * (p.w + q * 0.025));
        m += sky[b];
      }
      return m / 3;
    };
    const mid = Math.atan((e.y + e.h * 0.6 - eye[1]) / p.d);
    const l = sstep(0.0, 0.08, mid - side(-1)),
      r = sstep(0.0, 0.08, mid - side(1));
    return [line, l, r];
  });
}
