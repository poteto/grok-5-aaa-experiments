import { rng, nrm, nv, add, spin, cross, perp, clamp, lerp, sat, TAU, sstep, vnoise } from './util.js';

import { bakeTiles } from './crown.js';
export const TW = 256,
  TH = 512,
  COLS = 8,
  ROWS = 2;

export const SPRAYS = [
  { kind: 0, hw: 0.4, seed: 11, n: 1.0 },
  { kind: 0, hw: 0.45, seed: 12, n: 1.1 },
  { kind: 0, hw: 0.36, seed: 13, n: 0.9 },
  { kind: 0, hw: 0.48, seed: 14, n: 1.1 },
  { kind: 1, hw: 0.4, seed: 21, n: 1.0 },
  { kind: 1, hw: 0.44, seed: 22, n: 1.15 },
  { kind: 1, hw: 0.36, seed: 23, n: 0.95 },
  { kind: 0, hw: 0.5, seed: 15, n: 1.2 },
  { kind: 2, hw: 0.4, seed: 31, n: 0.6 },
  { kind: 1, hw: 0.46, seed: 24, n: 1.2 },
  { kind: 6, hw: 0.5, seed: 41, n: 1.0 },
  { kind: 6, hw: 0.5, seed: 42, n: 1.2 },
  { kind: 3, hw: 0.36, seed: 51, n: 1.0 },
  { kind: 3, hw: 0.4, seed: 52, n: 1.1 },
  { kind: 4, hw: 0.4, seed: 53, n: 1.0 },
  { kind: 4, hw: 0.42, seed: 54, n: 1.1 },
];
export const SP = {
  hang: [0, 1, 2, 3, 7],
  rise: [4, 5, 6, 9],
  dead: [8],
  tuft: [10, 11],
  bough: [12, 13],
  comb: [14, 15],
};

function grow(S) {
  const R = rng(S.seed),
    out = [];
  const seg = (a, b, ra, rb, t) => out.push(a[0], a[1], a[2], b[0], b[1], b[2], ra, rb, t);
  const lim = S.hw * 0.95;
  const ok = (e) => Math.abs(e[0]) < lim && e[1] < 0.985 && e[1] > 0.004;
  if (S.kind === 0) {
    const twig = (p, d, L, r, lvl, tone) => {
      const n = Math.max(3, Math.round(L / 0.07)),
        st = L / n;
      let wob = R.g() * 0.05;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        wob = wob * 0.6 + R.g() * 0.05;
        d = nrm(d[0] * 0.85 + wob + R.g() * 0.07, d[1] * 0.85 + 0.17, d[2] * 0.85 + R.g() * 0.08);
        if (Math.abs(p[0]) > lim * 0.8) d = nrm(d[0] - p[0] * 0.8, d[1], d[2]);
        const e = add(p, d, st);
        if (!ok(e)) break;
        const ra = r * (1 - 0.6 * t),
          rb = r * (1 - 0.6 * (t + 1 / n));
        seg(p, e, ra, rb, tone * (0.85 + 0.3 * t));
        if (R() < 0.35) {
          const f = add(e, spin(d, 0.8, R() * TAU), R.r(0.015, 0.04));
          if (ok(f)) seg(e, f, 0.0012, 0.0009, tone * 1.2);
        }
        if (lvl < 2 && i < n - 1 && R() < (lvl === 0 ? 0.3 : 0.12) * S.n) {
          const cd = spin(d, R.r(0.45, 0.85), R() * TAU);
          twig(e, cd, (L - i * st) * R.r(0.35, 0.8), Math.max(0.0011, ra * 0.8), lvl + 1, tone * R.r(0.85, 1.15));
        }
        p = e;
      }
    };
    const carrier = (p, d, L, r, lvl) => {
      const n = lvl ? 5 : 10,
        st = L / n,
        tone = R.r(0.85, 1.15);
      let az = R() * TAU;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        d = nrm(d[0] + R.g() * 0.1, d[1] + 0.12, d[2] + R.g() * 0.1);
        if (Math.abs(p[0]) > lim * 0.7) d = nrm(d[0] * 0.6, d[1] + 0.3, d[2] * 0.6);
        const e = add(p, d, st);
        if (!ok(e)) break;
        const ra = r * (1 - 0.7 * t);
        seg(p, e, ra, r * (1 - 0.7 * (t + 1 / n)), tone * 0.8);
        az += 2.4 + R.g() * 0.5;
        if (!lvl && i > 0 && i < 7 && R() < 0.55)
          carrier(e, spin(d, R.r(0.5, 0.9), az), L * R.r(0.35, 0.6), ra * 0.75, 1);
        const k = Math.floor((lvl ? 0.9 : 1.1) * S.n + R());
        for (let q = 0; q < k; q++) {
          az += 2.4;
          const o = add(p, [e[0] - p[0], e[1] - p[1], e[2] - p[2]], R());
          const edge = 1 - 0.4 * (Math.abs(o[0]) / lim) ** 2;
          const tl = Math.min((0.97 - o[1]) * R.r(0.5, 1.0), R.r(0.25, 0.6)) * edge;
          if (tl > 0.07)
            twig(o, nrm(Math.cos(az) * 0.9, 0.6, Math.sin(az) * 0.9), tl, R.r(0.0016, 0.0024), 0, tone * R.r(0.8, 1.2));
        }
        p = e;
      }
    };
    carrier([0, 0.01, 0], nrm(R.g() * 0.15, 1, R.g() * 0.15), 0.9, 0.0045, 0);
    for (let c = 0; c < 2; c++)
      carrier([0, 0.03, 0], nrm((c ? 1 : -1) * 0.9, 0.7, R.g() * 0.4), R.r(0.45, 0.65), 0.0032, 1);
    return out;
  }
  if (S.kind <= 2) {
    const dead = S.kind === 2;
    const shoot = (p, d, L, r, lvl, tone) => {
      const n = lvl === 0 ? 9 : lvl === 1 ? 5 : 3,
        st = L / n;
      let az = R() * TAU;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const k = (lvl === 0 ? 0.08 : 0.1) * (dead ? 1.8 : 1);
        d = nrm(d[0] + R.g() * k, d[1] + 0.04 + R.g() * k * 0.4, d[2] + R.g() * k);
        const q = Math.abs(p[0]);
        if (q > lim * 0.75) d = nrm(d[0] * 0.8, d[1] + 0.1, d[2]);
        const e = add(p, d, st);
        if (!ok(e)) break;
        const ra = r * (1 - 0.65 * t),
          rb = r * (1 - 0.65 * (t + 1 / n));
        seg(p, e, ra, rb, tone * (0.85 + 0.3 * t));
        if (!dead && lvl >= 1 && R() < 0.5) {
          const f = add(e, spin(d, 0.8, R() * TAU), 0.015 + R() * 0.025);
          if (ok(f)) seg(e, f, 0.0013, 0.001, tone * 1.2);
        }
        if (lvl < 3) {
          const pr = lvl === 0 ? 1.1 : lvl === 1 ? 0.5 : 0.12;
          const kids = Math.floor(pr * S.n * (dead ? 1.0 : 1) + R());
          for (let c = 0; c < kids; c++) {
            az += 2.4 + R.g() * 0.5;
            const cd = spin(d, R.r(0.45, 0.85), az);
            let cl = (lvl === 0 ? L * lerp(0.7, 0.22, t) : L * lerp(0.6, 0.35, t)) * R.r(0.6, 1.2);
            cl = Math.min(cl, (0.98 - e[1]) * 1.1);
            if (Math.abs(cd[0]) > 0.05)
              cl = Math.min(cl, Math.max(0, (Math.sign(cd[0]) * lim * 0.97 - e[0]) / cd[0]) * 1.05);
            if (cl < 0.04) continue;
            shoot(e, cd, cl, Math.max(0.0016, ra * 0.72), dead && lvl >= 1 ? 3 : lvl + 1, tone * R.r(0.85, 1.2));
            d = nv(add(d, cd, -0.08));
          }
        }
        p = e;
      }
    };
    const r0 = dead ? 0.0045 : 0.005;
    shoot([0, 0.01, 0], nrm(R.g() * 0.08, 1, R.g() * 0.08), 0.95, r0, 0, 1);
    if (!dead)
      for (let c = 0; c < 2; c++)
        shoot([0, 0.02, 0], nrm((c ? 1 : -1) * 0.5, 1, R.g() * 0.3), R.r(0.5, 0.7), r0 * 0.75, 0, 1.05);
    return out;
  }
  const needles = (a, b, len, dens, tone) => {
    const d = sub3(b, a),
      L = Math.hypot(d[0], d[1], d[2]) || 1e-4,
      T = [d[0] / L, d[1] / L, d[2] / L];
    const n = Math.max(2, Math.round(L * dens));
    for (let i = 0; i < n; i++) {
      const p = add(a, d, (i + R()) / n),
        nd = spin(T, R.r(0.5, 1.2), R() * TAU);
      const e = add(p, nd, len * R.r(0.6, 1.25));
      if (Math.abs(e[0]) > lim || e[1] > 0.99 || e[1] < 0.005) continue;
      seg(p, e, 0.003, 0.0018, tone * R.r(0.7, 1.4));
    }
  };
  const inside = (p) => Math.abs(p[0]) < lim * 0.95 && p[1] < 0.97;
  if (S.kind === 6) {
    const brush = (a, b, k) => {
      const d = sub3(b, a),
        L = Math.hypot(d[0], d[1], d[2]) || 1e-4,
        T = [d[0] / L, d[1] / L, d[2] / L];
      const n = Math.round(L * 700 * k);
      for (let i = 0; i < n; i++) {
        const q = add(a, d, R()),
          nd = spin(T, R.r(0.4, 1.2), R() * TAU),
          f = add(q, nd, R.r(0.06, 0.11));
        if (Math.abs(f[0]) < lim && f[1] < 0.99 && f[1] > 0.005) seg(q, f, 0.0035, 0.002, R.r(0.7, 1.4));
      }
    };
    const shoot = (p, d, L, lvl) => {
      let q = p;
      const n = 5;
      for (let i = 0; i < n; i++) {
        const e = add(q, d, L / n);
        if (!inside(e) || e[1] > 0.9 || Math.abs(e[0]) > lim * 0.85) break;
        seg(q, e, 0.01 / (lvl + 1), 0.008 / (lvl + 1), 0.6);
        if (lvl > 0 || i > 1) brush(q, e, 0.6 + (0.6 * i) / n);
        if (lvl < 2 && i < n - 1)
          for (let k = 0; k < 2; k++)
            shoot(
              e,
              nv(add(spin(d, R.r(0.7, 1.2), R() * TAU), [0, 0.2, 0])),
              L * (lvl ? 0.5 : lerp(0.7, 0.4, i / n)) * R.r(0.7, 1.2),
              lvl + 1,
            );
        q = e;
        d = nv(add(d, [R.g() * 0.2, 0.1, R.g() * 0.2]));
      }
    };
    shoot([0, 0.03, 0], nrm(R.g() * 0.1, 1, 0), 0.85, 0);
    return out;
  }
  if (S.kind === 3) {
    let p = [0, 0.01, 0];
    const n = 13;
    for (let i = 0; i < n; i++) {
      const t = i / n,
        e = [(R() - 0.5) * 0.02, 0.01 + (0.93 * (i + 1)) / n, 0];
      seg(p, e, 0.008 * (1 - t * 0.8), 0.007 * (1 - t * 0.8), 0.6);
      needles(p, e, 0.03, 400, 1.0);
      for (const s of [-1, 1]) {
        const L = S.hw * 1.15 * Math.sin(Math.PI * (0.2 + 0.75 * t)) * R.r(0.7, 1.1);
        let q = e,
          d = nrm(s * 0.85, 0.5 + R() * 0.25, R.g() * 0.1);
        const m = 4;
        for (let j = 0; j < m; j++) {
          const f = add(q, d, L / m);
          if (!inside(f)) break;
          seg(q, f, 0.004, 0.003, 0.7);
          needles(q, f, 0.03, 450, 0.85 + (0.4 * j) / m);
          if (L > 0.1)
            for (const s2 of [-1, 1])
              if (R() < 0.75) {
                const d2 = nrm(d[0] * 0.6 + s2 * d[1] * 0.7, d[1] * 0.6 - s2 * d[0] * 0.7 + 0.35, R.g() * 0.15);
                const g = add(f, d2, L * 0.38 * (1 - (j / m) * 0.6) * R.r(0.7, 1.2));
                if (!inside(g)) continue;
                seg(f, g, 0.003, 0.002, 0.8);
                needles(f, g, 0.028, 450, 1.15);
              }
          q = f;
          d = nrm(d[0], d[1] + 0.15, d[2]);
        }
      }
      p = e;
    }
    return out;
  }
  const spine = (t) => S.hw * (0.6 - 0.3 * Math.sin(t * 2.4) + 0.12 * t * t);
  let p = [spine(0), 0.01, 0];
  const n = 22;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n,
      e = [spine(t), 0.01 + 0.95 * t, 0];
    seg(p, e, 0.01 * (1 - t * 0.8), 0.009 * (1 - t * 0.8), 0.6);
    needles(p, e, 0.04, 600, 1.15);
    const L = S.hw * 1.45 * Math.sin(Math.PI * (0.12 + 0.85 * t)) * R.r(0.55, 1.1);
    for (let c = 0; c < 2; c++) {
      let q = add(p, sub3(e, p), R()),
        d = nrm(-0.6, 0.8, R.g() * 0.3);
      const LL = L * (c ? R.r(0.4, 0.7) : 1);
      for (let j = 0; j < 4; j++) {
        const f = add(q, d, LL / 4);
        if (!inside(f)) break;
        seg(q, f, 0.004, 0.003, 0.7);
        needles(q, f, 0.034, 550, 0.75 + 0.15 * j);
        if (j < 2) {
          const g = add(f, nrm(-0.3, 1, R.g() * 0.3), LL * 0.3);
          if (inside(g)) needles(f, g, 0.03, 500, 1.0);
        }
        q = f;
        d = nrm(d[0] - 0.4, d[1] * 0.75, d[2]);
      }
    }
    p = e;
  }
  return out;
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

let cache = null;
export function sprayGeometry() {
  if (cache) return cache;
  cache = SPRAYS.map((S) => {
    const g = new Float32Array(grow(S));
    let area = 0;
    for (let i = 0; i < g.length; i += 9)
      area += Math.hypot(g[i + 3] - g[i], g[i + 4] - g[i + 1]) * (g[i + 6] + g[i + 7]);
    return { ...S, g, area };
  });
  return cache;
}

export function bakeSprays() {
  const G = sprayGeometry(),
    W = TW * COLS,
    H = TH * ROWS;
  const cov = new Float32Array(W * H),
    tone = new Float32Array(W * H),
    snow = new Float32Array(W * H),
    dep = new Float32Array(W * H);
  const meta = [];
  G.forEach((S, k) => {
    const ox = (k % COLS) * TW,
      oy = Math.floor(k / COLS) * TH,
      g = S.g;
    const sx = TW / (2 * S.hw),
      sy = TH;
    const R = rng(S.seed + 99);
    const conifer = S.kind === 3 || S.kind === 4 || S.kind === 6;
    const thick = conifer ? 1.3 : 1.5;
    for (let i = 0; i < g.length; i += 9) {
      const ax = g[i] * sx + TW / 2,
        ay = g[i + 1] * sy,
        bx = g[i + 3] * sx + TW / 2,
        by = g[i + 4] * sy;
      const dx = bx - ax,
        dy = by - ay,
        L2 = dx * dx + dy * dy,
        L = Math.sqrt(L2);
      const ra = Math.max(0.3, g[i + 6] * sx * thick),
        rb = Math.max(0.25, g[i + 7] * sx * thick),
        rm = Math.max(ra, rb) + 1;
      const fr = conifer
        ? 0
        : sat(1.25 - g[i + 6] * 380) *
          (0.45 + 0.55 * sat(g[i + 1] * 1.6)) *
          (0.6 + 0.4 * vnoise(g[i] * 14 + 5, g[i + 1] * 14, k));
      const x0 = Math.max(1, Math.floor(Math.min(ax, bx) - rm)),
        x1 = Math.min(TW - 2, Math.ceil(Math.max(ax, bx) + rm));
      const y0 = Math.max(1, Math.floor(Math.min(ay, by) - rm)),
        y1 = Math.min(TH - 2, Math.ceil(Math.max(ay, by) + rm));
      const z = sat(0.5 + g[i + 2] / (S.hw * 2));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5 - ax,
            py = y + 0.5 - ay;
          const t = L2 > 1e-6 ? sat((px * dx + py * dy) / L2) : 0;
          const ex = px - dx * t,
            ey = py - dy * t,
            d = Math.sqrt(ex * ex + ey * ey),
            r = ra + (rb - ra) * t;
          const c = r < 0.5 ? sat(1 - d) * r * 2 : sat(r + 0.5 - d);
          if (c <= 0) continue;
          const o = (oy + y) * W + ox + x;
          const cc = c * (conifer ? 0.9 : 2.4);
          cov[o] += cc;
          tone[o] += cc * g[i + 8];
          dep[o] += cc * z;
          if (!conifer) snow[o] += cc * fr;
        }
    }
    if (!conifer) {
      for (let y = 0; y < TH; y++)
        for (let x = 0; x < TW; x++) {
          const o = (oy + y) * W + ox + x;
          if (cov[o] > 0) snow[o] /= cov[o];
        }
    }
    if (conifer) {
      const blobs = [];
      for (let i = 0; i < (S.kind === 6 ? 0 : 14); i++) {
        const t = R.r(0.08, 0.85);
        if (S.kind === 6) blobs.push([R.g() * 0.35, R.r(0.45, 0.9), R.r(0.05, 0.1), R.r(0.03, 0.06)]);
        else if (S.kind === 3) {
          const w = Math.sin(Math.PI * (0.25 + 0.72 * t));
          blobs.push([R.g() * 0.25 * w, t, R.r(0.04, 0.1) * (0.5 + w * 0.6), R.r(0.04, 0.09)]);
        } else
          blobs.push([0.6 - 0.3 * Math.sin(t * 2.4) + 0.12 * t * t - R() * 0.12, t, R.r(0.1, 0.22), R.r(0.05, 0.12)]);
      }
      const ph = R() * 10;
      for (let y = 0; y < TH; y++)
        for (let x = 0; x < TW; x++) {
          const o = (oy + y) * W + ox + x;
          if (cov[o] <= 0.02) continue;
          const u = (x / TW - 0.5) * 2,
            v = y / TH;
          let m = 0;
          for (const b of blobs) {
            const du = (((u - b[0]) * S.hw) / b[2]) * (S.kind === 3 ? 1 : 2.2),
              dv = (v - b[1]) / b[3];
            const q = 1 - du * du - dv * dv;
            if (q > m) m = q;
          }
          if (m <= 0) continue;
          const nz = (vnoise(x * 0.08, y * 0.08, k) - 0.5) * 0.9 + (vnoise(x * 0.3, y * 0.3, k + 5) - 0.5) * 0.4;
          snow[o] = sat((m - 0.25 + nz) * 3) * sat(cov[o] * 1.2);
        }
    }
    let tot = 0;
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) tot += 1 - Math.exp(-cov[(oy + y) * W + ox + x] * 1.3);
    meta.push({ hw: S.hw, kind: S.kind, fill: tot / (TW * TH) });
  });
  let lvl = new Float32Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const c = cov[i];
    if (c <= 0) continue;
    const a = 1 - Math.exp(-c * 1.3);
    lvl[i * 4] = sat((tone[i] / c) * 0.5) * a;
    lvl[i * 4 + 1] = snow[i] * a;
    lvl[i * 4 + 2] = (dep[i] / c) * a;
    lvl[i * 4 + 3] = a;
  }
  const mips = [];
  let w = W,
    h = H;
  for (let m = 0; m < 7; m++) {
    const b = new Uint8Array(w * h * 4);
    for (let i = 0; i < b.length; i++) b[i] = lvl[i] * 255 + 0.5;
    mips.push({ w, h, data: b });
    const nw = w >> 1,
      nh = h >> 1,
      n = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++)
        for (let c = 0; c < 4; c++) {
          const o = (y * 2 * w + x * 2) * 4 + c;
          n[(y * nw + x) * 4 + c] = (lvl[o] + lvl[o + 4] + lvl[o + w * 4] + lvl[o + w * 4 + 4]) * 0.25;
        }
    if (m < 4) {
      const tw = TW >> (m + 1),
        th = TH >> (m + 1),
        boost = [1.2, 1.15, 1.1, 1.05][m];
      for (let k = 0; k < 10; k++) {
        const ox = (k % COLS) * tw,
          oy = Math.floor(k / COLS) * th;
        for (let y = oy; y < oy + th; y++)
          for (let x = ox; x < ox + tw; x++) {
            const o = (y * nw + x) * 4,
              a = n[o + 3];
            if (a <= 0) continue;
            const f = Math.min(0.95, a * boost) / a;
            for (let c = 0; c < 4; c++) n[o + c] *= f;
          }
      }
    }
    lvl = n;
    w = nw;
    h = nh;
  }
  return bakeTiles({ mips, meta }, TW, TH, COLS);
}
