//
//
//
//
//
import { seamDist } from '../../world/geo/forge-seam.js';
import { clamp, mix, ss, vn } from './snoise.js';
import { bench } from './chasm-wild-bench.js';
import { camera } from './vista.js';

const WAKE = (await import(new URL('../../lib/motion/foliage/wake.js', import.meta.url).href).then(
  (m) => m.WAKE,
  () => null,
)) || { s: -63, eye: [1.6, 5.6, 1.05] };

//
//
const SCREE = [
  [-27.2, 27.0, -26.8, 34.5, 1.8, 3.2, 1.7],
  [-14.6, 24.6, -13.4, 30.5, 1.3, 2.2, 0.9],
];
//
const TRUNKS = [[-18.2, 33.2, -23.0, 27.4, 0.2, 0.4, 0]];
//
const STUMPS = [
  [-17.2, 32.2, 0.42, 1.8],
  [-17.4, 28.4, 0.36, 1.3],
  [-21.0, 33.4, 0.34, 1.1],
];
//
const STACKS = [
  [-24.5, 21.8, 0.6],
  [-23.5, 9, 0.15],
  [-7.4, 13.5, 1.2],
];
//
const CLUMPS = [
  [-20.6, 25.6, 2.0, 12, 1.6, 'cwbrush'],
  [-19.0, 25.0, 1.2, 6, 1.8, 'cwsap'],
  [-22.6, 39.4, 1.3, 6, 1.3, 'cwsage'],
  [-15.6, 17.6, 1.6, 9, 1.6, 'cwbrush'],
  [-12.4, 19.4, 1.2, 7, 1.4, 'cwrust'],
];

export function clifftop(S, ctx) {
  if (S.clifftop !== undefined) return S.clifftop;
  const B = +(ctx.param?.('cw.top', 1) ?? 1) > 0 && bench(S, ctx);
  return (S.clifftop = B ? make(S, ctx, B) : null);
}

//
export function drawnSurface(ctx) {
  const T = ctx.terrain,
    F = ctx.flint?.state,
    X = F?.split?.N || F?.X;
  const rock = (x, z) => {
    const t = X?.topAt ? X.topAt(x, z) : T.rockTopAt?.(x, z);
    return t != null && Number.isFinite(t) ? t : null;
  };
  const H = (x, z) => rock(x, z) ?? (X ? T.heightAt(x, z) : (T.surfaceAt || T.heightAt)(x, z));
  const claim = (x, z) => {
    const f = X?.at?.(x, z);
    return f ? (f[0].claim ? f[0].claim[f[1]] / 255 : 0.5) : X ? 0 : T.rockClaim?.(x, z) || 0;
  };
  return { H, rock, claim };
}

function make(S, ctx, B) {
  const { H, rock, claim } = drawnSurface(ctx),
    c0 = S.C.s0,
    W = ctx.works || {};
  //
  const A0 = -34,
    A1 = 0,
    rows = [];
  for (let a = A0; a <= A1; a++) {
    const c = S.at(c0 + a, 0),
      e = S.at(c0 + a, 10);
    rows.push([c[0], c[1], c[2], (e[0] - c[0]) / 10, (e[2] - c[2]) / 10]);
  }
  const row = (a) => {
    const f = clamp(a - A0, 0, rows.length - 1.001),
      i = f | 0,
      u = f - i,
      p = rows[i],
      q = rows[i + 1];
    return p.map((v, k) => v + (q[k] - v) * u);
  };
  const at = (a, l, dy = 0) => {
    const r = row(a),
      x = r[0] + r[3] * l,
      z = r[2] + r[4] * l;
    return [x, H(x, z) + dy, z];
  };
  const rel = (a, l) => {
    const r = row(a);
    return H(r[0] + r[3] * l, r[2] + r[4] * l) - r[1];
  };
  const slope = (a, l, e = 0.6) => Math.hypot(rel(a + e, l) - rel(a - e, l), rel(a, l + e) - rel(a, l - e)) / (2 * e);
  const wakeE = WAKE.eye || [1.6, 5.6];
  const ours = (a, l, m = 0.8) => {
    const s = c0 + a;
    if (l < 4.5 || a < A0 + 2 || a > -3) return false;
    if (l < wakeE[1] + 3.4 && s > WAKE.s - 7.5 && s < WAKE.s + wakeE[0] + 4.5) return false;
    const p = at(a, l);
    return seamDist(p[0], p[2]) > m && (W.footprintAt?.(p[0], p[2]) || 0) < 0.15;
  };
  //
  const cap = (a, l) => (l <= B.l1 ? B.capAt(c0 + a, l) : 2.3);
  //
  const lips = [];
  for (let a = A0; a <= A1; a++) {
    let l = 14;
    while (l < 46 && !(rel(a, l) < -3.4 && rel(a, l + 1.5) < -4)) l += 0.5;
    lips.push(l);
  }
  const lip = (a) => lips[clamp(Math.round(a - A0), 0, lips.length - 1)];
  const L = (a, l) => (l < 0 ? lip(a) + l : l);
  //
  const held = [];
  for (const it of B.items || []) {
    if (!(it.l > 0)) continue;
    const a = it.s - c0;
    if (it.kind === 'log' || (it.a && it.b)) {
      const p = { ...S.track(it.a[0], it.a[2]) },
        q = { ...S.track(it.b[0], it.b[2]) };
      held.push([p.s - c0, p.lat, q.s - c0, q.lat, (it.rad || 0.45) + 0.3, (it.rad || 0.45) * 1.8, 1]);
    } else {
      const r = it.size ? it.size * 1.3 : (it.rad || it.r || 0.6) + 0.2;
      held.push([a, it.l, a, it.l, r, it.size || it.h || 1, 0, it.size ? 1 : 0]);
    }
  }
  const segD = (a, l, g) => {
    const dx = g[2] - g[0],
      dl = g[3] - g[1],
      L2 = dx * dx + dl * dl,
      u = L2 ? clamp(((a - g[0]) * dx + (l - g[1]) * dl) / L2, 0, 1) : 0;
    return Math.hypot(a - g[0] - dx * u, l - g[1] - dl * u);
  };
  const room = (a, l, n = held.length) => {
    let m = 99;
    for (let i = 0; i < n; i++) m = Math.min(m, segD(a, l, held[i]) - held[i][4]);
    return m;
  };
  const n0 = held.length,
    room0 = (a, l) => room(a, l, n0);
  const ground = (a, l, deep = 3.6, sl = 0.7) => ours(a, l) && rel(a, l) > -deep && slope(a, l) < sl;
  //
  let eye = null;
  try {
    const M = S.films[0],
      sh = (M.FILM_SHOTS || []).find((q) => q.t0 > 15.5 && q.t0 < 16.5);
    if (sh) {
      const t = (sh.t0 + sh.t1) / 2,
        k = M.filmCamera(t);
      eye = camera({ t, p: Array.from(k.position), q: Array.from(k.target), fov: k.fovY || 30 });
    }
  } catch {}
  const seen = (a, l, h) => {
    if (!eye) return true;
    const p = at(a, l, h),
      v = eye.proj(...p);
    if (!v || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return false;
    const e = S.track(eye.p[0], eye.p[2]),
      ea = e.s - c0,
      el = e.lat,
      n = Math.hypot(ea - a, el - l);
    for (let d = 1; d < Math.min(n, 40); d += 0.7) {
      const u = d / n,
        aa = mix(a, ea, u),
        ll = mix(l, el, u),
        y = mix(p[1], eye.p[1], u);
      if (aa < A0 || aa > A1 || ll > 48) break;
      const g = at(aa, ll)[1];
      if (g > y) return false;
      for (const q of held) if (segD(aa, ll, q) < q[4] * (q[7] ? 1.5 : 1) && y < g + q[5]) return false;
    }
    return true;
  };
  //
  const seek = (a, l, ok, R = 4) => {
    for (let r = 0; r <= R; r += 0.75)
      for (let i = 0, n = r ? Math.ceil(r * 5) : 1; i < n; i++) {
        const t = (i / n) * 6.283,
          aa = a + Math.cos(t) * r,
          ll = l + Math.sin(t) * r;
        if (ok(aa, ll)) return [aa, ll];
      }
    return null;
  };
  const stacks = [],
    trunks = [],
    stumps = [],
    scree = [],
    clumps = [];
  //
  let best = null,
    top = null;
  for (const [a, l, turn] of STACKS) {
    best = null;
    for (const [da, dl] of [
      [0, 0],
      [0.8, 0],
      [-0.8, 0],
      [0, 1],
      [0, -1],
      [0.8, 1],
      [-0.8, 1],
    ]) {
      const aa = a + da,
        ll = l + dl;
      if (
        room(aa, ll) < 1.3 ||
        cap(aa, ll) < 1.0 ||
        ![
          [0, 0],
          [1.1, 0],
          [-1.1, 0],
          [0, 0.7],
          [0, -0.7],
        ].every(([u, v]) => ground(aa + u, ll + v, 3.2, 0.5))
      )
        continue;
      let v = 0;
      for (const u of [-1.2, 0, 1.2]) for (const h of [0.5, 1.0]) v += seen(aa + u, ll, h) ? 1 : 0;
      const sc = v - ll * 0.1;
      if (v >= 1 && (!best || sc > best.sc)) best = { sc, a: aa, l: ll, turn };
    }
    if (best && !top) top = best;
  }
  if (top) {
    const { a, l, turn } = top;
    stacks.push({ a, l, turn, h: Math.min(1.2, cap(a, l) - 0.1), p: at(a, l) });
    held.push([a - 1.0, l, a + 1.0, l, 1.0, 1.2]);
  }
  for (const [a0, l0, a1, l1, w0, w1, h] of SCREE) {
    //
    const hollow = (a, l) => {
      const y = rel(a, l);
      let m = 0;
      for (let k = 0; k < 6; k++) m += clamp(rel(a + 3 * Math.cos(k), l + 3 * Math.sin(k)), y - 1.5, y + 1.5);
      return m / 6 - y;
    };
    const y0 = rel(a0, L(a0, l0)),
      yt = rel(a1, L(a1, l1));
    let hd = [a0, L(a0, l0)],
      hv = -1e9;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const a = a0 + i,
          l = L(a0, l0) + j,
          y = rel(a, l);
        if (!ours(a, l, 0) || slope(a, l) > 0.75 || Math.abs(y - y0) > 0.8 || y < yt - 0.3) continue;
        const v = hollow(a, l) - 0.1 * Math.hypot(i, j);
        if (v > hv) {
          hv = v;
          hd = [a, l];
        }
      }
    const g = [hd[0], hd[1], a1, L(a1, l1)],
      len = Math.hypot(g[2] - g[0], g[3] - g[1]);
    if (len > 2 && (ours(g[0], g[1], 0) || ours(g[2], g[3], 0)))
      scree.push({
        g,
        w0,
        w1,
        h,
        k: scree.length,
        len,
        base: at(g[0], g[1])[1],
        top: at(g[0], g[1])[1] + Math.min(h, Math.max(0.5, cap(g[0], g[1]) - 0.3)),
      });
  }
  //
  const screeQ = (q, a, l, grow = 0) => {
    const g = q.g,
      dx = g[2] - g[0],
      dl = g[3] - g[1],
      u = ((a - g[0]) * dx + (l - g[1]) * dl) / (q.len * q.len),
      uc = clamp(u, 0, 1);
    const w = mix(q.w0, q.w1, uc ** 0.8) + grow,
      d = Math.hypot(a - g[0] - dx * uc, l - g[1] - dl * uc) / w;
    if (d > 1.6) return [uc, 0];
    return [uc, 1 - ss(0.6, 1.1, d + 0.28 * vn(a / 2.4, l / 2.4, 901 + q.k) + 0.12 * vn(a / 0.9, l / 0.9, 911))];
  };
  const screeAt = (a, l, grow = 0) => {
    let m = 0;
    for (const q of scree) m = Math.max(m, screeQ(q, a, l, grow)[1]);
    return m;
  };
  //
  const holds = (a, l) => ours(a, l, 0.3) && rel(a, l) > -6.5 && slope(a, l, 0.6) < 0.8;
  //
  //
  const bedOf = (q, a, l) => {
    const [u, w] = screeQ(q, a, l);
    if (!w) return 0;
    const g = at(a, l)[1],
      ux = (q.g[2] - q.g[0]) / q.len,
      ul = (q.g[3] - q.g[1]) / q.len,
      ea = a - q.g[0],
      el = l - q.g[1];
    const f = ea * ux + el * ul,
      c = -ea * ul + el * ux,
      streak = vn(c / 1.1, f / 4, 921 + q.k);
    const d = Math.hypot(c * 1.05, f > 0 ? f * 0.85 : f * 1.2),
      cone = q.top - 0.58 * d * (1 + 0.08 * streak) - g;
    const spread = 0.3 * (1 - 0.6 * u) * (0.8 + 0.5 * streak);
    return clamp(Math.max(cone, spread), 0, q.h + 0.4) * ss(0, 0.6, w) * ss(-0.8, 0.6, room0(a, l));
  };
  const bedAt = (a, l) => {
    let m = 0;
    for (const q of scree) m = Math.max(m, bedOf(q, a, l));
    return m;
  };
  for (const [a0, b0, a1, b1, h0, h1, kind] of TRUNKS) {
    const l0 = L(a0, b0),
      l1 = L(a1, b1);
    //
    const q = seek(
      0,
      0,
      (da, dl) => {
        for (let i = 0; i <= 8; i++) {
          const a = mix(a0, a1, i / 8) + da,
            l = mix(l0, l1, i / 8) + dl;
          if (!ours(a, l, 0.5) || rel(a, l) < -4) return false;
          for (const g of held) if (segD(a, l, g) < g[4] && !(g[6] && i > 1 && i < 8)) return false;
        }
        return Math.abs(rel(a0 + da, l0 + dl) - rel(a1 + da, l1 + dl)) < 2.2;
      },
      3,
    );
    if (!q) continue;
    const g = [a0 + q[0], l0 + q[1], a1 + q[0], l1 + q[1]],
      AL = (u) => [mix(g[0], g[2], u), mix(g[1], g[3], u)];
    const G = (u) => {
      const [a, l] = AL(u),
        p = at(a, l, bedAt(a, l) * 0.7);
      for (const o of held) if (o[6] && segD(a, l, o) < o[4]) p[1] = Math.max(p[1], at(a, l)[1] + o[5]);
      return p;
    };
    const P = G(0),
      Q = G(1),
      len = Math.hypot(Q[0] - P[0], Q[2] - P[2]);
    let y0 = P[1] + h0,
      y1 = Q[1] + h1;
    for (let i = 1; i < 12; i++) {
      const u = i / 12,
        e = G(u)[1] - mix(y0, y1, u);
      if (e > 0) {
        if (u > 0.4) y1 += e / u;
        else y0 += e / (1 - u);
      }
    }
    const lim = (u, y) => {
      const [a, l] = AL(u);
      return Math.min(y, at(a, l)[1] + Math.max(0.2, cap(a, l) - 0.8));
    };
    y0 = lim(0, y0);
    y1 = clamp(y1, Q[1], Q[1] + 0.9);
    trunks.push({ g, A: [P[0], y0, P[2]], B: [Q[0], y1, Q[2]], len, kind, rad: (0.4 * len) / 8 });
    held.push([...g, 0.6, 1]);
  }
  for (const [a, l, r, h] of STUMPS) {
    const q = seek(a, L(a, l), (aa, ll) => ground(aa, ll, 3.8, 0.8) && room(aa, ll) > r, 2.5);
    if (q) {
      stumps.push({ a: q[0], l: q[1], r, h: Math.min(h, Math.max(1.2, cap(...q))), p: at(...q) });
      held.push([q[0], q[1], q[0], q[1], r, 1]);
    }
  }
  for (const [a, l, sp, n, h, kind] of CLUMPS) clumps.push({ a, l: L(a, l), sp, n, h, kind });
  //
  const e0 = eye ? { ...S.track(eye.p[0], eye.p[2]) } : { s: c0 - 30, lat: 86 };
  const front = (a, l, g, w, reach) => {
    const da = e0.s - c0 - a,
      dl = e0.lat - l,
      n = Math.hypot(da, dl) || 1;
    for (let d = 0; d <= reach; d += 1.5) if (segD(a - (da / n) * d, l - (dl / n) * d, g) < w) return true;
    return false;
  };
  const bare = (a, l, w = 0, ahead = true) => {
    if (l < 4 || a < A0 || a > A1) return 0;
    const R = (r) => (ahead ? r : 0);
    let m = screeAt(a, l, 0.5 + w);
    for (const q of stacks) if (front(a, l, [q.a - 1.6, q.l, q.a + 1.6, q.l], 1.4 + w, R(14))) m = 1;
    for (const t of trunks) if (front(a, l, t.g, 0.8 + w, R(8))) m = 1;
    for (const t of stumps) if (front(a, l, [t.a, t.l, t.a, t.l], 0.7 + w, R(8))) m = 1;
    return m;
  };
  const propped = (a, l) => !held.some((o) => o[6] && segD(a, l, o) < o[4] + 1.5);
  return {
    c0,
    propped,
    H,
    rock,
    claim,
    at,
    rel,
    slope,
    ours,
    ground,
    holds,
    cap,
    lip,
    room,
    seen,
    scree,
    screeQ,
    screeAt,
    bedOf,
    bedAt,
    trunks,
    stumps,
    stacks,
    clumps,
    bare,
    segD,
  };
}
