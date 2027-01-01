/*bk:*/ import * as __bk from '../../core/eng/brisk-forest-kept.js';
/*kb*/ //
import { clamp, sat, mix, ss, ih, vn, rng, blur } from './snoise.js';
import { makeLine, trackRows } from './site.js';
import { camera } from './vista.js';
import { treeSeat } from './seams.js';
import * as D from '../terrain/dress/plan.js';
import { drawFloor } from './corefloor-draw.js';

export const FLOOR = {
  dark: 1,
  grain: 1,
  gorge: 0.7,
  duff: 1,
  litter: 1,
  occ: 1,
  shrubs: 1,
  max: 4000,
  size: 1,
  red: 1,
  logs: 60,
  gain: 1,
  amb: 1,
  wood: 1,
};
const n = 384,
  C = 2.5,
  N = n * n,
  SIZE = n * C;
const KIND = [
  [0.6, 0.5, 0.8, 0.5],
  [0.45, 0.3, 0.9, 0.5],
  [1.1, 0.9, 1.0, 0.6],
  [1.4, 1.0, 1.1, 0.7],
]; //

export async function initCoreFloor(ctx) {
  const P = (k, d) => {
    const v = +(ctx.param?.('cfl_' + k, d) ?? d);
    return Number.isFinite(v) ? v : d;
  };
  const F = ctx.forest;
  if (!P('on', 1) || ctx.baking || !ctx.device || !F?.valley || !F.canopyMaps || !(F.trees?.length > 100)) return {};
  try {
    const t0 = performance.now(),
      O = {};
    for (const k in FLOOR) O[k] = P(k, FLOOR[k]);
    const G = await place(ctx, O);
    if (!G) return {};
    const R = drawFloor(ctx, G, O);
    ctx.coreFloor = { ...G.stats, ms: Math.round(performance.now() - t0) };
    return R;
  } catch (e) {
    console.warn('corefloor: left out', e?.stack || e);
    return {};
  }
}

/*bk:async%20function%20place*/ async function __bk_place /*kb*/(ctx, O) {
  const F = ctx.forest,
    T = ctx.terrain,
    L = ctx.layout,
    H = T.heightAt,
    Q = F.valley,
    CM = F.canopyMaps;
  const S = await import('../../vista/stage.js');
  const { s0, s1 } = trackRows(L),
    rows = [];
  for (let s = Math.max(s0, -1200); s <= Math.min(s1, 1200); s += 8) rows.push([s, ...L.trackPos(s)]);
  const line = makeLine(rows),
    foot = (x, z) => ctx.works?.footprintAt?.(x, z) || 0;
  //
  const eyes = [],
    close = [],
    spans = [],
    poses = [];
  for (const sh of S.FILM_SHOTS) {
    const cs = [0.05, 0.35, 0.65, 0.95].map((u) => {
      const t = mix(sh.t0, sh.t1, u),
        c = S.filmCamera(t);
      return camera({ t, p: c.position, q: c.target, fov: c.fovY });
    });
    const c = cs[1],
      e = L.trackPos(L.trainFrontS(c.t));
    if (sh.t0 >= 20.9 || (line(c.p[0], c.p[2]).d > 60 && Math.hypot(e[0] - c.p[0], e[2] - c.p[2]) > 150)) {
      eyes.push(...cs);
      spans.push([sh.t0, sh.t1]);
    } else close.push(cs[0], cs[3]);
    for (let u = 0; u <= 1.001; u += 0.1) {
      const k = S.filmCamera(mix(sh.t0 + 0.02, sh.t1 - 0.02, u));
      poses.push([...k.position, spans.length && spans[spans.length - 1][0] === sh.t0 ? 1 : 0]);
    }
  }
  if (!eyes.length) return null;
  const ppm = (c, x, y, z, m = 1.15) => {
    const q = c.proj(x, y, z);
    return q && Math.abs(q.x) < m && Math.abs(q.y) < m ? Math.min(8, 540 / (q.w * c.th)) : 0;
  };
  let wx = 0,
    wz = 0,
    ws = 0;
  const [ox, , oz] = L.trackPos(D.CROSS.river);
  for (let z = oz - 900; z <= oz + 600; z += 50)
    for (let x = ox - 800; x <= ox + 800; x += 50) {
      const y = H(x, z);
      let w = 0;
      for (const c of eyes) w += (ppm(c, x, y, z) / 3) ** 3;
      w *= 0.2 + ss(800, 300, Math.hypot(x - ox, z - oz));
      wx += x * w;
      wz += z * w;
      ws += w;
    }
  if (!ws) return null;
  const X0 = Math.round(wx / ws - SIZE / 2),
    Z0 = Math.round(wz / ws - SIZE / 2);
  const A32 = () => new Float32Array(N),
    cx = (k) => X0 + ((k % n) + 0.5) * C,
    cz = (k) => Z0 + (((k / n) | 0) + 0.5) * C;
  const idx = (x, z) => {
    const i = Math.floor((x - X0) / C),
      j = Math.floor((z - Z0) / C);
    return i < 1 || j < 1 || i >= n - 1 || j >= n - 1 ? -1 : j * n + i;
  };
  const each = (x, z, r, fn) => {
    const fx = (x - X0) / C - 0.5,
      fz = (z - Z0) / C - 0.5,
      e = Math.ceil(r / C),
      ci = Math.round(fx),
      cj = Math.round(fz);
    for (let j = Math.max(0, cj - e); j <= Math.min(n - 1, cj + e); j++)
      for (let i = Math.max(0, ci - e); i <= Math.min(n - 1, ci + e); i++) {
        const d = (Math.hypot(i - fx, j - fz) * C) / r;
        if (d < 1) fn(j * n + i, d);
      }
  };
  const splat = (A, x, z, r, v) =>
    each(x, z, Math.max(r, C * 1.2), (k, d) => {
      A[k] += v * (1 - d * d);
    });
  const G = A32(),
    top = A32(),
    con = A32(),
    lar = A32(),
    stem = new Uint8Array(N),
    hosts = [];
  for (let k = 0; k < N; k++) top[k] = G[k] = H(cx(k), cz(k));
  for (const t of F.trees) {
    const k = idx(t.x, t.z),
      h = t.height;
    if (k < 0 || !(h > 1.5) || t.species === 'log') continue;
    stem[k] = 1;
    if (t.species === 'snag') continue;
    const r = clamp((0.4 + h * (t.cls === 'under' ? 0.22 : 0.14)) * (t.wide || 1), 1, 5);
    splat(t.species === 'larch' ? lar : con, t.x, t.z, r * 1.2, clamp(h / 12, 0.3, 1.3));
    each(t.x, t.z, Math.max(r * 0.8, C * 0.8), (q, d) => {
      top[q] = Math.max(top[q], t.y + h * (1 - 0.7 * d));
    });
    if (h > 9) hosts.push(t);
  }
  const cov = con.map((v, k) => v + 0.6 * lar[k]);
  const near = blur(cov, n, 1),
    mid = blur(cov, n, 3),
    wide = blur(cov, n, 8),
    gold = blur(lar, n, 2),
    conS = blur(con, n, 1);
  //
  const M = n / 4,
    visC = new Float32Array(M * M),
    seenC = new Float32Array(M * M),
    look = eyes.filter((_, i) => i % 2 === 0);
  for (let m = 0; m < M * M; m++) {
    const k = (((m / M) | 0) * 4 + 2) * n + (m % M) * 4 + 2,
      x = cx(k),
      z = cz(k),
      y = G[k] + 1.5;
    let acc = 0,
      seen = 0;
    for (const c of look) {
      const p = ppm(c, x, y, z);
      if (p < 1.2) continue;
      const dx = c.p[0] - x,
        dy = c.p[1] - y,
        dz = c.p[2] - z,
        d = Math.hypot(dx, dz);
      let tau = 0;
      for (let s = 5; s < d && tau < 9; s += s < 80 ? 5 : 10 + s * 0.07) {
        const u = s / d,
          px = x + dx * u,
          pz = z + dz * u,
          py = y + dy * u,
          q = idx(px, pz);
        if ((q < 0 ? H(px, pz) : G[q]) > py + 2) tau = 9;
        else if (q >= 0 && top[q] > py) tau = Math.min(tau + 1, 8);
      }
      if (tau < 9) {
        acc += Math.min(p, 6) * Math.exp(-tau);
        seen = 1;
      }
    }
    for (const c of close)
      if (seen && (Math.hypot(x - c.p[0], z - c.p[2]) < 60 || ppm(c, x, y, z, 1.2) > 14)) acc = seen = 0;
    visC[m] = acc / look.length;
    seenC[m] = seen;
  }
  const visB = blur(visC, M, 1),
    seenB = blur(seenC, M, 1),
    cm4 = (k) => ((k / n) >> 2) * M + ((k % n) >> 2),
    vis = (k) => visB[cm4(k)];
  //
  const soil = A32(),
    suit = A32(),
    damp = A32(),
    lit = A32(),
    dark = A32(),
    mass = A32();
  const sun = L.SUN_DIR,
    hl = Math.hypot(sun[0], sun[2]),
    sx = sun[0] / hl,
    sz = sun[2] / hl;
  const Gb = blur(G, n, 3),
    seat = { x: 0, y: 0, z: 0, height: 1 };
  const seatAt = (x, z, h) => {
    seat.x = x;
    seat.z = z;
    seat.y = H(x, z);
    seat.height = h;
    const y = treeSeat(ctx, seat);
    return Number.isFinite(y) ? y : null;
  };
  const fall = (k) => {
    const gx = Gb[k + 1] - Gb[k - 1],
      gz = Gb[k + n] - Gb[k - n],
      l = Math.hypot(gx, gz);
    return l > 0.8 ? [-gx / l, -gz / l] : [0, 1];
  };
  for (let k = n; k < N - n; k++) {
    if (seenB[cm4(k)] < 0.05) continue;
    const x = cx(k),
      z = cz(k),
      y = G[k],
      sl = Math.hypot(G[k + 1] - G[k - 1], G[k + n] - G[k - n]) / (2 * C);
    if (x > -95 && x < -28 && z > 6 && z < 75) continue;
    const c = Q.coverAt(x, z),
      w = c.w,
      hill = D.hillAt(x, z),
      g = D.gorgeAt(x, z),
      re = D.riverK(z) > 0.1 ? D.waterEdge(x, z) : 999,
      up = y - D.riverY(z);
    let bare = (c.rock + c.scree + c.gravel + c.ledge * 0.6) * w + (T.rockClaim?.(x, z) || 0);
    if (w < 0.95) bare += ((T.rockAt?.(x, z) || 0) + (T.screeAt?.(x, z) || 0)) * (sl > 0.6 ? 1 : 1 - w);
    let s = (1 - ss(0.2, 0.4, bare)) * (1 - ss(mix(0.7, 3, hill), mix(0.95, 4, hill), sl)) * ss(6, 12, re);
    if (re < 60) s *= ss(0.8, 2, up) * (g < 0.5 ? Math.max(ss(2, 12, D.gravelEdge(x, z)), ss(6, 11, up)) : 1);
    if (s < 0.05 || (D.FALLS.length && D.fallAt(x, z)[1] > 0.2) || T.waterAt?.(x, z)) continue;
    const p = line(x, z),
      below = p.y - y;
    if (p.s > -256 && p.s < -45) s *= ss(26, 32, p.d);
    if (p.d < 200 && foot(x, z) > 0.05) continue;
    if (!(below > 12 && p.s > D.CROSS.s0 - 6 && p.s < D.CROSS.s1 + 6) && !(p.s > D.CROSS.portal + 10 && below < -12)) {
      s *= ss(12, 20, p.d);
      if (p.d < 60 && Q.blocked(x, y, z, 1)) s = 0;
    }
    if (s < 0.05) continue;
    const i = k % n,
      j = (k / n) | 0;
    soil[k] = s *= ss(2, 24, Math.min(i, j, n - 1 - i, n - 1 - j)) * ss(0.05, 0.4, seenB[cm4(k)]);
    const cm = CM.at(x, z);
    lit[k] = cm.sun;
    //
    const fl = Math.max(ss(0.25, 0.7, c.forest), ss(0.25, 0.6, cm.floor)),
      pale = Math.max(g, 0.7 * hill) * ss(0.3, 0.7, c.meadow);
    const stand = Math.max(ss(0.02, 0.16, wide[k]), 0.85 * hill);
    //
    dark[k] = mix(stand, O.gorge * ss(0.1, 0.4, wide[k]), g) * mix(0.8 + 0.2 * pale, 0.5, fl) * (0.65 + 0.35 * cm.sun);
    //
    const [fx, fz] = fall(k);
    let a = 0;
    for (let u = -2; u <= 2; u++) a += vn((x + fx * u * 5) / 8, (z + fz * u * 5) / 8, 61);
    mass[k] = sat(0.5 + a * 0.18 + 0.15 * vn(x / 40, z / 40, 62));
    const hollow = clamp((Gb[k] - y) / 3 + c.cav * 0.5, -1, 1),
      shore = ss(80, 15, re),
      wet = (damp[k] = Math.max(g, 0.7 * shore * ss(0.5, 0.2, sl)));
    //
    const rim = ss(1.3, 0.3, near[k]) * Math.max(ss(0.1, 0.5, mid[k]), 0.7 * ss(0.05, 0.25, wide[k]));
    const open = 0.7 * wet * Math.max(shore, ss(0.1, 0.6, hollow));
    suit[k] =
      sat(
        Math.max(rim, 0.6 * cm.gold * ss(1.8, 0.6, near[k]), open, 0.5 * c.ava) *
          mix(0.55 + 0.45 * ss(0.1, 0.7, cm.sun), 0.9, g),
      ) *
      s *
      (1 - ss(1.8, 2.4, sl));
  }
  const R = rng(9173),
    items = [],
    occ = A32();
  const light = (x, y, z) => {
    const m = CM.at(x, z);
    return [1 - m.sun, 0.55 + 0.45 * m.sky, (1 - ss(250, 600, Math.hypot(x, z))) * (1 - ss(20, 110, y - D.riverY(z)))];
  };
  const mark = (x, z, r, h, a, k) => {
    splat(occ, x, z, r * 1.4, a);
    splat(occ, x - sx * (r + h * 2), z - sz * (r + h * 2), r * 1.2, a * lit[k]);
  };
  let count = 0;
  const shrub = (x, z, kind, sc, tone, expo) => {
    const k = idx(x, z);
    if (k < 0 || soil[k] < 0.5 || foot(x, z) > 0) return;
    const K = KIND[kind],
      s = sc * O.size,
      h = (K[0] + K[1] * R()) * s,
      r = (K[2] + K[3] * R()) * s,
      y = seatAt(x, z, h);
    if (y == null || Q.roomAt(x, y, z) < 0.5) return;
    items.push([
      x,
      y,
      z,
      r,
      h,
      (G[k + 1] - G[k - 1]) / 5,
      (G[k + n] - G[k - n]) / 5,
      kind + 0.98 * sat(tone + (R() - 0.5) * 0.3),
      ...light(x, y, z),
      expo,
      R(),
      D.gorgeAt(x, z),
      0,
      0,
    ]);
    mark(x, z, r, h, 0.25, k);
    mass[k] = Math.min(1, mass[k] + 0.1);
    count++;
  };
  //
  const seeds = [];
  for (let k = 0; k < N; k++)
    if (suit[k] > 0.12 && ih(k, 5) < suit[k] * ss(0.4, 0.7, mass[k]) * O.shrubs * 0.25)
      seeds.push([ih(k, 6) / (0.02 + vis(k) ** 2), k]);
  seeds.sort((a, b) => a[0] - b[0]);
  const taken = new Uint8Array(N);
  for (const [, k] of seeds) {
    if (count >= O.max) break;
    if (taken[k]) continue;
    const x = cx(k),
      z = cz(k),
      [fx, fz] = fall(k),
      yaw = Math.atan2(fz, fx) + (R() - 0.5) * 0.6;
    const len = (3 + 8 * R() ** 2) * (0.7 + 0.5 * suit[k]),
      wid = 1.5 + len * (0.2 + 0.25 * R()),
      ex = Math.cos(yaw),
      ez = Math.sin(yaw);
    const f = 0.5 + 0.8 * vn(x / 30, z / 30, 81) + (R() - 0.5) * 0.4,
      kind = damp[k] > 0.45 ? (f > 0.8 ? 3 : f < 0.35 ? 0 : 2) : f > 1.1 - 0.2 * O.red ? 1 : f < 0.2 ? 3 : 0;
    const tone = R(),
      bend = (R() - 0.5) * 1.5,
      m = len * wid * 1.4;
    for (let i = 0; i < m; i++) {
      const u = R() * 2.4 - 1.2,
        v = (R() + R() - 1) * 1.6 * (1.1 - 0.5 * u * u) + bend * (u * u - 0.3),
        rr = Math.hypot(u, v);
      const ox = ex * u * len - ez * v * wid,
        oz = ez * u * len + ex * v * wid,
        q = idx(x + ox, z + oz);
      if (q >= 0 && suit[q] > 0.05)
        shrub(
          x + ox,
          z + oz,
          kind,
          1.3 - 0.6 * Math.min(rr, 1.2),
          tone,
          sat(0.55 + (0.35 * (ox * sx + oz * sz)) / wid),
        );
    }
    each(x, z, len * 0.7, (q) => {
      taken[q] = 1;
    });
  }
  //
  const logs = [],
    order = hosts
      .map((t) => [ih(t.x * 8, t.z * 8, 17) / (0.01 + vis(idx(t.x, t.z)) ** 2), t])
      .sort((a, b) => a[0] - b[0]);
  const log = (x, z, dir, len, rad, need) => {
    const pts = [];
    let open = 0,
      seen = 0;
    for (let i = 0; i <= 4; i++) {
      const a = x + (Math.cos(dir) * len * i) / 4,
        b = z + (Math.sin(dir) * len * i) / 4,
        k = idx(a, b);
      if (k < 0 || soil[k] < 0.6 || (i > 1 && stem[k])) return false;
      const y = seatAt(a, b, 1);
      if (y == null) return false;
      if (near[k] < 0.8) open++;
      seen += vis(k);
      pts.push([a, y, b]);
    }
    if (open < need || seen < 2 || Math.abs(pts[4][1] - pts[0][1]) > len) return false;
    for (let i = 1; i < 4; i++) {
      const e = pts[i][1] - mix(pts[0][1], pts[4][1], i / 4);
      if (Math.abs(e) > 1.5) return false;
      pts[i][1] -= Math.min(e, 0) * 0.5;
    }
    const [mx, my, mz] = pts[2],
      k = idx(mx, mz),
      lt = light(mx, my, mz),
      tone = R(),
      sd = R(),
      g = D.gorgeAt(mx, mz);
    for (let i = 0; i < 4; i++) {
      const a = pts[i],
        b = pts[i + 1],
        r = rad * (1 - 0.15 * i);
      items.push([
        a[0],
        a[1] + r * 0.5,
        a[2],
        r,
        b[0] - a[0],
        b[1] - a[1],
        b[2] - a[2],
        4 + 0.98 * tone,
        ...lt,
        i,
        sd,
        g,
        0,
        0,
      ]);
      for (const u of [0, 0.5]) mark(mix(a[0], b[0], u), mix(a[2], b[2], u), 1.2, r * 2, 0.6, k);
      if (i && R() < 0.7 * O.shrubs) {
        const o = (i % 2 ? 1 : -1) * 1.4;
        shrub(a[0] - Math.sin(dir) * o, a[2] + Math.cos(dir) * o, 0, 0.8, tone, 0.5);
      }
    }
    logs.push(pts[0]);
    return true;
  };
  for (const [, t] of order) {
    if (logs.length >= O.logs) break;
    if (logs.some((l) => Math.hypot(l[0] - t.x, l[2] - t.z) < 14)) continue;
    const gx = H(t.x + 5, t.z) - H(t.x - 5, t.z),
      gz = H(t.x, t.z + 5) - H(t.x, t.z - 5);
    const base = Math.hypot(gx, gz) > 1.2 ? Math.atan2(-gz, -gx) : vn(t.x / 120, t.z / 120, 91) * 6;
    const len = clamp(t.height * (0.55 + 0.3 * R()), 8, 16),
      rad = clamp(0.22 + t.height * 0.012, 0.3, 0.45);
    for (let a = 0; a < 4; a++) {
      const dir = base + (R() - 0.5) * (0.8 + 0.4 * a),
        x = t.x + Math.cos(dir) * 3,
        z = t.z + Math.sin(dir) * 3;
      if (!log(x, z, dir, len * (1 - 0.1 * a), rad, 3)) continue;
      if (R() < 0.4)
        for (const o of [3, -3.5])
          log(x - Math.sin(dir) * o, z + Math.cos(dir) * o, dir + (R() - 0.5) * 0.4, len * 0.7, rad * 0.85, 2);
      break;
    }
  }
  //
  const A = new Uint8Array(N * 4),
    B = new Uint8Array(N * 4),
    u8 = (v) => sat(v) * 255,
    ex = (v) => 1 - Math.exp(-v);
  const soilS = blur(soil, n, 1),
    massS = blur(mass, n, 1);
  for (let k = n; k < N - n; k++) {
    const s = Math.min(soil[k], soilS[k] * 1.5),
      o = k * 4;
    B[o + 2] = u8(0.5 + (Gb[k + 1] - Gb[k - 1]) / 30);
    B[o + 3] = u8(0.5 + (Gb[k + n] - Gb[k - n]) / 30);
    if (s <= 0) continue;
    A[o] = u8(dark[k]);
    A[o + 1] = u8(massS[k]);
    A[o + 2] = u8(Math.max(ex(1.4 * conS[k]) * O.duff, 0.7 * ex(1.3 * occ[k]) * O.occ));
    A[o + 3] = u8(s);
    B[o] = u8(ex(1.5 * gold[k] * (1 + clamp((Gb[k] - G[k]) / 4, -0.5, 0.6))));
    B[o + 1] = u8(lit[k]);
  }
  return {
    n,
    X0,
    Z0,
    SIZE,
    G,
    A,
    B,
    items,
    spans,
    poses,
    sun: [sx, sz],
    stats: { shrubs: count, logs: logs.length, window: [X0, Z0, SIZE] },
  };
}
/*bk:*/
async function place(...a) {
  return __bk.callA('floor', __bk_place, a);
}
/*kb*/
