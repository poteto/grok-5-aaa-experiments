//
import { clamp, ih } from '../snoise.js';

//
//
export function darkAccents(trees, views, n, limit) {
  if (n <= 0 || !views.length) return 0;
  const main = views[0].l,
    other = views[1]?.l;
  const near = [];
  for (const t of trees) {
    if (t.c.kind !== 'hill' || t.c.layer !== 1 || !(t.a0 > 0)) continue;
    const q = main.v.proj(t.x, t.y + t.h * 0.6, t.z);
    if (!q) continue;
    near.push({ t, x: (q.x * 16) / 9, y: q.y, e: t.h / (main.v.th * q.w), w: q.w });
  }
  const cand = [];
  for (const p of near) {
    const t = p.t,
      full = p.e * p.e * 0.16 * 90 * 90;
    if (t.h < 8 || Math.abs(p.x) > (0.88 * 16) / 9 || t.a0 < 0.25 * full) continue;
    let g = 0,
      d = 0,
      tall = 0,
      k = 0;
    for (const o of near) {
      if (o === p) continue;
      const dx = (o.x - p.x) / (p.e * 0.9),
        dy = (o.y - p.y) / (p.e * 0.9);
      if (dx * dx + dy * dy > 1) continue;
      if (o.t.gold) g += o.t.a0;
      else d += o.t.a0;
      if (Math.abs(o.w - p.w) < 25) {
        tall += o.t.h;
        k++;
      }
    }
    if (g < full * 0.4 || g < 1.3 * d) continue;
    const rel = k ? t.h / (tall / k) : 1;
    if (rel < 0.9) continue;
    const q2 = other?.v.proj(t.x, t.y + t.h * 0.6, t.z),
      both = q2 && Math.abs(q2.x) < 0.95 && t.a1 > 0 ? 0.35 : 0;
    p.sc =
      Math.min(1.6, rel) * 0.6 +
      Math.min(1, t.a0 / full) * 0.8 +
      Math.sqrt(t.a0) * 0.12 +
      both +
      0.5 * ih(t.key, 1, 871) +
      (t.gold ? 0 : 0.3);
    cand.push(p);
  }
  cand.sort((a, b) => b.sc - a.sc || a.t.key - b.t.key);
  const got = [];
  for (const gap of [1, 0.8])
    for (const p of cand) {
      if (got.length >= n) break;
      if (
        p.t.accent ||
        got.some((o) => Math.hypot(o.x - p.x, (o.y - p.y) * 0.8) < gap * Math.max(0.14, 1.0 * Math.max(o.e, p.e)))
      )
        continue;
      const t = p.t;
      got.push(p);
      t.gold = false;
      t.accent = 1;
      //
      t.h = Math.max(t.h, Math.min(t.h * 1.22, 22, limit(t)));
      for (const o of near)
        if (
          o.t.gold &&
          !o.t.accent &&
          o.w < p.w &&
          o.w > p.w - 30 &&
          Math.abs(o.x - p.x) < p.e * 0.22 &&
          o.y + o.e * 0.4 > p.y - p.e * 0.2 &&
          o.y < p.y + p.e * 0.3
        )
          o.t.h = Math.max(Math.min(o.t.h, 5), o.t.h * 0.8);
    }
  return got.length;
}

//
//
//
//
export function archGlow(trees, views, G, L, H) {
  const V = G.PLAN.viaduct,
    cross = G.PLAN.crossing?.s,
    drop = new Set();
  if (!V || !views.length) return drop;
  //
  const depth = (s) => {
    const p = L.trackAt(s, 0, 0);
    return p[1] - H(p[0], p[2]);
  };
  const inset = (s, d) => {
    let k = 1.5;
    while (k < 6 && depth(s + d * k) < 4.5) k += 0.5;
    return k;
  };
  const a0 = V.s0 + inset(V.s0, 1),
    a1 = V.s1 - inset(V.s1, -1);
  let n = V.spans || 6;
  if (Number.isFinite(cross) && n > 3) {
    const P = (a1 - a0) / n,
      k = Math.round((cross - a0) / P);
    if (k > 0 && k < n && Math.abs(a0 + k * P - cross) < 4) n = V.spansFixed ? n : n - 1;
  }
  const P = (a1 - a0) / n,
    r = (P - clamp(P * 0.155, 2.2, 3.2)) / 2;
  const i = clamp(Math.floor(((cross ?? (a0 + a1) / 2) - a0) / P) + 1, 0, n - 1),
    c = a0 + (i + 0.5) * P;
  const o = L.trackAt(c, 0, 0),
    e = L.trackAt(c + 1, 0, 0),
    ul = Math.hypot(e[0] - o[0], e[2] - o[2]) || 1,
    ux = (e[0] - o[0]) / ul,
    uz = (e[2] - o[2]) / ul;
  const cy = o[1] - 2.3 - r,
    sideOf = (x, z) => (z - o[2]) * ux - (x - o[0]) * uz;
  //
  const through = (v, x, y, z) => {
    const a = sideOf(v.p[0], v.p[2]),
      b = sideOf(x, z);
    if (a * b >= 0) return null;
    const u = a / (a - b);
    if (u < 0.45) return null;
    return {
      u,
      at: ((v.p[0] + (x - v.p[0]) * u - o[0]) * ux + (v.p[2] + (z - v.p[2]) * u - o[2]) * uz) / r,
      up: v.p[1] + (y - v.p[1]) * u - cy,
    };
  };
  const seen = [];
  for (const t of trees) {
    if (t.alder || t.c.kind === 'pier' || Math.abs(t.x - o[0]) > 90 || Math.abs(t.z - o[2]) > 90) continue;
    let hit = 0,
      at = 0,
      up = 0,
      w = 0;
    for (const v of views) {
      const q = through(v, t.x, t.y + t.h * 0.65, t.z);
      if (!q || Math.abs(q.at) > 1.1 || q.up > r || q.up < -20) continue;
      hit++;
      at += q.at;
      up += q.up;
      w += Math.hypot(t.x - v.p[0], t.z - v.p[2]);
    }
    if (hit >= Math.min(2, views.length)) seen.push({ t, hit, at: at / hit, up: up / hit, w: w / hit });
  }
  if (!seen.length) return drop;
  //
  const v0 = views[0].p,
    mid = 0.4 * Math.sign((v0[0] - o[0]) * ux + (v0[2] - o[2]) * uz);
  const w0 = Math.min(...seen.map((s) => s.w));
  const merit = (s) =>
    Math.abs(s.at - mid) * 14 +
    (s.w - w0) * 0.5 -
    Math.min(s.t.h, 20) * 0.6 +
    Math.max(0, s.up - 2) +
    (s.t.h < 12 ? 20 : 0);
  seen.sort((a, b) => merit(a) - merit(b) || a.t.key - b.t.key);
  const lead = seen[0];
  lead.t.gold = true;
  lead.t.glow = 1;
  let k = 0;
  for (const s of seen.slice(1)) {
    const d = Math.abs(s.at - lead.at);
    if (s.w < lead.w && d < 0.45) {
      drop.add(s.t);
      continue;
    }
    if (d < 0.75 && k < 6) {
      s.t.gold = true;
      s.t.glow = 0.5;
      k++;
    }
  }
  return drop;
}

//
//
//
//
const OPEN = new Set(['hill', 'stand', 'lining']);
//
const ZONES = [0.45, 0.37, 0.18];
const zoneOf = (c) => (c.kind === 'hill' ? (c.layer === 1 ? 0 : 1) : 2);
export function moreDark(trees, views, n, limit, able) {
  if (n <= 0 || !views.length) return [];
  const K = { gap: 0.1, minPx: 40, maxPx: 170, most: 70, body: 0.25, group: 0.6, rise: 1.25, share: [0.65, 0.35] };
  const got = [],
    taken = trees.filter((t) => t.accent),
    left = ZONES.map((z) => Math.round(z * n));
  views.forEach((V, vi) => {
    const v = V.l.v,
      key = 'a' + vi,
      last = vi === views.length - 1,
      want = last ? n - got.length : Math.round(n * (K.share[vi] ?? 0));
    if (want <= 0) return;
    const S = 0.1,
      grid = new Map(),
      all = [];
    for (const t of trees) {
      const a = t[key];
      if (!(a > 0)) continue;
      const q = v.proj(t.x, t.y + t.h * 0.6, t.z);
      if (!q) continue;
      const e = t.h / (v.th * q.w),
        p = { t, a, x: (q.x * 16) / 9, y: q.y, e, w: q.w, full: e * e * 0.16 * 8100 };
      all.push(p);
      const g = Math.floor(p.x / S) * 1000 + Math.floor(p.y / S),
        l = grid.get(g);
      if (l) l.push(p);
      else grid.set(g, [p]);
    }
    const around = (p, R, fn) => {
      const m = Math.ceil(R / S),
        ci = Math.floor(p.x / S),
        cj = Math.floor(p.y / S);
      for (let i = -m; i <= m; i++)
        for (let j = -m; j <= m; j++) {
          const l = grid.get((ci + i) * 1000 + cj + j);
          if (l)
            for (const o of l) {
              if (o === p) continue;
              const dx = o.x - p.x,
                dy = o.y - p.y,
                d2 = dx * dx + dy * dy;
              if (d2 < R * R) fn(o, Math.sqrt(d2));
            }
        }
    };
    const ok = (p) => {
      const t = p.t,
        px = p.e * 540;
      return (
        t.gold &&
        !t.glow &&
        !t.dark &&
        !t.accent &&
        OPEN.has(t.c.kind) &&
        px > K.minPx &&
        px < K.maxPx &&
        t.px < K.maxPx * 1.15 &&
        p.a < K.most &&
        t.h > 6 &&
        able(t)
      );
    };
    //
    const B = 0.1,
      BW = 40,
      BH = 28,
      sum = new Float32Array((BW + 1) * (BH + 1)),
      bi = (x) => clamp(Math.floor(x / B) + BW / 2, 0, BW - 1),
      bj = (y) => clamp(Math.floor(y / B) + BH / 2, 0, BH - 1);
    for (const p of all) if (p.t.gold && !p.t.dark) sum[(bj(p.y) + 1) * (BW + 1) + bi(p.x) + 1] += p.a;
    for (let j = 1; j <= BH; j++)
      for (let i = 1; i <= BW; i++) {
        const k = j * (BW + 1) + i;
        sum[k] += sum[k - 1] + sum[k - BW - 1] - sum[k - BW - 2];
      }
    const body = (p) => {
      const i0 = Math.max(0, bi(p.x) - 2),
        i1 = Math.min(BW, bi(p.x) + 3),
        j0 = Math.max(0, bj(p.y) - 2),
        j1 = Math.min(BH, bj(p.y) + 3),
        W = BW + 1;
      return (sum[j1 * W + i1] - sum[j0 * W + i1] - sum[j1 * W + i0] + sum[j0 * W + i0]) / (25 * B * B * 8100);
    };
    const cand = [];
    for (const p of all) {
      if (!ok(p) || Math.abs(p.x) > (0.94 * 16) / 9 || Math.abs(p.y) > 0.9 || p.a < 0.25 * p.full) continue;
      const R = clamp(1.1 * p.e, 0.08, 0.2);
      let g = 0,
        d = 0,
        tall = 0,
        k = 0;
      around(p, R, (o) => {
        if (o.t.gold && !o.t.dark) g += o.a;
        else d += o.a;
        if (Math.abs(o.w - p.w) < 20 + p.w * 0.06) {
          tall += o.t.h;
          k++;
        }
      });
      //
      if (g < 1.6 * d || g < 0.5 * R * R * 8100 || body(p) < K.body) continue;
      const rel = k ? p.t.h / (tall / k) : 1;
      if (rel < 0.9) continue;
      const o2 = views[1 - vi] && p.t['a' + (1 - vi)] > 0 ? 0.25 : 0;
      p.z = zoneOf(p.t.c);
      p.sc =
        Math.min(1.5, rel) * 0.5 +
        Math.min(1, p.a / p.full) * 0.6 +
        Math.min(1, Math.sqrt(p.a) / 5) * 0.8 +
        o2 +
        0.6 * ih(p.t.key, 1, 1871) +
        (0.5 * g) / (g + d);
      cand.push(p);
    }
    cand.sort((a, b) => b.sc - a.sc || a.t.key - b.t.key);
    const spots = [];
    for (const t of taken) {
      const q = v.proj(t.x, t.y + t.h * 0.6, t.z);
      if (q) spots.push({ x: (q.x * 16) / 9, y: q.y, e: t.h / (v.th * q.w) });
    }
    let m = 0;
    const here = ZONES.map((z, i) => (last ? left[i] : Math.min(left[i], Math.ceil(z * want))));
    const turn = (p, z, lead) => {
      const t = p.t;
      t.dark = Math.max(t.h, Math.min(t.h * (lead ? K.rise : 1 + (K.rise - 1) * 0.6), 28, limit(t)));
      if (lead) t.lead = 1;
      got.push(t);
      m++;
      here[z]--;
      left[z]--;
    };
    for (const [gap, free] of [
      [1.6, 0],
      [1.2, 0],
      [0.9, 0],
      [1, 1],
    ])
      for (const p of cand) {
        if (m >= want) break;
        if (
          (!free && here[p.z] <= 0) ||
          (free && !last) ||
          p.t.dark ||
          spots.some(
            (o) =>
              Math.hypot(o.x - p.x, (o.y - p.y) * 1.1) <
              gap * Math.max(p.z === 2 ? K.gap * 1.8 : K.gap, 0.75 * Math.max(o.e, p.e)),
          )
        )
          continue;
        spots.push(p);
        taken.push(p.t);
        turn(p, p.z, true);
        const r = ih(p.t.key, 2, 1871);
        if (r < K.group || p.e * 540 < 55) {
          //
          const more = Math.min(want - m, r < K.group * 0.6 && p.z === 1 ? 2 : 1),
            nb = [];
          around(p, Math.max(0.05, 0.65 * p.e), (o, d) => {
            if (
              ok(o) &&
              d > 0.18 * p.e &&
              Math.abs(o.w - p.w) < 12 + p.w * 0.04 &&
              o.a > 0.25 * o.full &&
              o.t.h > 0.6 * p.t.h
            )
              nb.push([o.a / o.full + 0.5 * ih(o.t.key, 3, 1871), o]);
          });
          nb.sort((a, b) => b[0] - a[0] || a[1].t.key - b[1].t.key);
          for (let i = 0; i < more && i < nb.length; i++) turn(nb[i][1], p.z, false);
        }
      }
  });
  return got;
}

//
//
//
export function trimNear(trees, views, k = 1) {
  const got = [];
  if (k <= 0 || !views.length) return got;
  const glow = trees.filter((t) => t.glow),
    v0 = views[views.length >> 1].p;
  for (const t of trees) {
    if (t.alder || t.glow || t.c.kind === 'pier' || t.c.kind === 'isle' || t.c.kind === 'alder') continue;
    if (Math.abs(t.x - v0[0]) > 320 || Math.abs(t.z - v0[2]) > 320) continue;
    let px = 0,
      w = 0;
    for (const v of views) {
      const q = v.proj(t.x, t.y + t.h * 0.8, t.z);
      if (q && q.w < 300 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1) {
        const p = (t.h * 540) / (v.th * q.w);
        if (p > px) {
          px = p;
          w = q.w;
        }
      }
    }
    if (px < 60) continue;
    if (glow.some((g) => (g.x - t.x) ** 2 + (g.z - t.z) ** 2 < 28 * 28)) continue;
    if (w < 230) t.byTrack = 1;
    //
    const far = clamp((w - 200) / 100, 0, 1),
      r = ih(t.key, 7, 1873);
    const ceil = (92 + 26 * r + (t.gold ? 0 : 12) + (t.accent ? 14 : 0)) * (1 + 0.6 * far);
    if (px <= ceil) continue;
    const to = ceil + (px - ceil) * 0.4,
      f = Math.max(0.72, 1 - k * (1 - to / px));
    if (f < 0.98) {
      t.trim = t.h * f;
      got.push(t);
    }
  }
  return got;
}
