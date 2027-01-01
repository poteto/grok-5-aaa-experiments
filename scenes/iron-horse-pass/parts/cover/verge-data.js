import * as __onpath from '../../core/eng/onpath.js';
import { LAND8 } from '../terrain/land8.js';
import * as L from '../../layout.js';
import { clamp, sat, ss, vn, fbm, rng, gauss, ih } from './verge-noise.js';
export function loadGround(ctx) {
  __onpath.bind(ctx);
  const T = ctx.terrain;
  if (!LAND8.floor || ctx.baking || !(ctx.param?.('ground', 1) ?? 1) || !T?.heightAt) return null;
  return {
    H: (x, z) => T.heightAt(x, z),
    boulders: T.boulders || [],
    trees: ctx.forest?.coverTrees || ctx.forest?.trees || [],
    sun: ctx.layout?.SUN_DIR || L.SUN_DIR || [0.6, 0.5, 0.6],
  };
}
const tA = L.TRESTLE?.sStart ?? -44,
  tB = L.TRESTLE?.sEnd ?? 26;
export const VERGE = {
  spans: [[tA - 200, tA - 1]],
  reach: 24,
  gravel: false,
  core: [
    [tA - 130, tA],
    [tB, tB + 40],
  ],
};
function landRead(G) {
  const H = G.H,
    sl = Math.hypot(G.sun[0], G.sun[2]) || 1,
    sx = G.sun[0] / sl,
    sz = G.sun[2] / sl,
    memo = new Map();
  return (x, z, e) => {
    const i = Math.floor(x / 2),
      j = Math.floor(z / 2),
      key = i * 4096 + j;
    let r = memo.get(key);
    if (!r) {
      const cx = i * 2 + 1,
        cz = j * 2 + 1,
        d = 4,
        h = H(cx, cz),
        a = H(cx + d, cz),
        b = H(cx - d, cz),
        c = H(cx, cz + d),
        f = H(cx, cz - d);
      const gx = (a - b) / (2 * d),
        gz = (c - f) / (2 * d);
      r = {
        hollow: clamp(((a + b + c + f) / 4 - h) * 2, -1, 1),
        sun: clamp(-(gx * sx + gz * sz) * 2, -1, 1),
        slope: Math.hypot(gx, gz),
      };
      memo.set(key, r);
    }
    r.damp = clamp(e.moist - 0.45 + 0.3 * r.hollow - 0.2 * r.sun, -0.4, 0.4);
    return r;
  };
}
const GONE = new Set([
  'tussock',
  'headed',
  'turf',
  'sedge',
  'fireweed',
  'berry',
  'kinnikinnick',
  'alder',
  'sheaf',
  'hummock',
  'heath',
  'stone',
  'litter',
]);
export function replant(P, G, S, KINDS, slip) {
  const K = Object.fromEntries(KINDS.map((k) => [k.name, k.i])),
    src = P.data,
    R = rng(5150),
    land = landRead(G),
    H = G.H;
  const out = [],
    where = [],
    gone = [],
    goneW = [];
  const add = (name, x, y, z, sc, sy, gx, gz, tint, s, l, yaw = R() * 6.283) => {
    const k = K[name];
    out.push(x, y, z, sc, yaw, sy, R(), k * 4 + ((R() * KINDS[k].nv) | 0), gx, gz, sat(tint), 0);
    where.push(s, l);
  };
  const zone = (s, a, x, z) => {
    if (a > VERGE.reach + 4) return 0;
    let f = 0;
    for (const [s0, s1] of VERGE.spans) if (s > s0 && s < s1) f = s < tA ? ss(s0, s0 + 20, s) : ss(s1, s1 - 20, s);
    return f ? f * ss(VERGE.reach, VERGE.reach - 6, a + 4 * vn(x / 7, z / 7, 320)) : 0;
  };
  const wood = [];
  for (let i = 0; i < P.n; i++) {
    const o = i * S,
      s = P.where[i * 2],
      l = P.where[i * 2 + 1],
      k = KINDS[src[o + 7] >> 2],
      x = src[o],
      z = src[o + 2];
    const f = zone(s, Math.abs(l), x, z);
    if (f > 0) {
      if (GONE.has(k.name) && src[o + 6] < f * 1.3 && Math.abs(src[o + 1] - L.trackPos(s)[1]) < 14) {
        for (let c = 0; c < S; c++) gone.push(src[o + c]);
        goneW.push(s, l);
        continue;
      }
      if (k.solid)
        wood.push([
          x,
          z,
          k.name === 'bole' || k.name === 'limb' ? src[o + 3] * 0.5 : src[o + 3],
          Math.cos(src[o + 4]),
          -Math.sin(src[o + 4]),
        ]);
    }
    for (let c = 0; c < S; c++) out.push(src[o + c]);
    where.push(s, l);
  }
  const posts = new Map(),
    post = (x, z, r) => {
      const k = Math.floor(x / 8) * 4096 + Math.floor(z / 8);
      (posts.get(k) || posts.set(k, []).get(k)).push(x, z, r);
    };
  for (const b of G.boulders) if (b.pos) post(b.pos[0], b.pos[2], (b.r || 1) * 0.8);
  for (const t of G.trees) if (!t.skip && t.species !== 'log') post(t.x, t.z, 0.1 + (t.height || 5) * 0.015);
  const onPost = (x, z) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const o = posts.get((Math.floor(x / 8) + i) * 4096 + Math.floor(z / 8) + j);
        if (o)
          for (let q = 0; q < o.length; q += 3) if ((o[q] - x) ** 2 + (o[q + 1] - z) ** 2 < o[q + 2] ** 2) return true;
      }
    return false;
  };
  const onWood = (x, z) => {
    if (onPost(x, z)) return true;
    for (const [a, b, r, c, d] of wood) {
      if (Math.abs(x - a) > r + 0.5 || Math.abs(z - b) > r + 0.5) continue;
      const u = clamp((x - a) * c + (z - b) * d, -r, r);
      if (Math.hypot(x - a - c * u, z - b - d * u) < 0.3) return true;
    }
    return false;
  };
  P.vergeAt = zone;
  const kept = where.length / 2;
  const toe = (P.toe ?? 2.1) + 0.3;
  const spill = (s, side) =>
    !VERGE.gravel
      ? 0.1 + 0.3 * vn(s / 1.3, side * 2.1, 402)
      : 0.35 +
        0.6 * ss(-0.2, 0.6, fbm(s / 7, side * 5.3, 2, 401)) +
        0.4 * vn(s / 1.3, side * 2.1, 402) +
        0.5 * ss(0.45, 0.8, vn(s / 11, side * 9.1, 403));
  const seat = (x, z, r) => {
    const a = H(x + r, z),
      b = H(x - r, z),
      c = H(x, z + r),
      d = H(x, z - r);
    const dv = (a + b + c + d) / 4 - H(x, z);
    return [(a - b) / (2 * r), (c - d) / (2 * r), Math.min(0, dv), dv];
  };
  for (const [s0, s1] of VERGE.spans)
    for (const side of [1, -1])
      for (let sm = Math.floor(s0); sm < s1; sm++) {
        const Q = rng(sm * 131 + side * 7 + 90000),
          p = L.trackPos(sm),
          t = L.trackTangent(sm),
          tl = Math.hypot(t[0], t[2]),
          tx = t[0] / tl,
          tz = t[2] / tl;
        const X = (u, a) => p[0] + tx * u - tz * a * side,
          Z = (u, a) => p[2] + tz * u + tx * a * side;
        const core = VERGE.core.some(([a, b]) => sm > a && sm < b);
        const sw = slip ? ss(slip.s0 - 3, slip.s0 + 2, sm) * ss(slip.s1 + 3, slip.s1 - 2, sm) : 0;
        const ok = (x, z, occMax = 0.2) => {
          const e = P.at(x, z);
          return !e || e.dense < 0.1 || e.occ > occMax || Math.abs(e.y - p[1]) > 14 ? null : e;
        };
        const W = spill(sm + 0.5, side);
        for (let a = toe - 0.6; VERGE.gravel && a < toe + W + 0.8; a += 0.42)
          for (let j = 0; j < 2; j++) {
            const u = (j + Q()) / 2,
              aa = a + Q() * 0.35,
              x = X(u, aa),
              z = Z(u, aa),
              q = Q(),
              e = ok(x, z, 1.01);
            if (!e || zone(sm, aa, x, z) < q) continue;
            const [gx, gz, , dv] = seat(x, z, 0.4),
              r = 0.55 + 0.15 * q;
            const bedY = Math.min(e.y + 0.3, p[1] - 0.2 - 0.33 * Math.max(0, aa - (toe - 0.85)));
            add(
              'grit',
              x,
              Math.max(bedY, e.y + clamp(dv, -0.03, 0.08) * 0.6 + 0.07 + 0.1 * ss(toe + 2.2, toe + 1, aa)),
              z,
              r,
              r,
              gx,
              gz,
              0.5 + vn(x / 3, z / 3, 405),
              sm + u,
              aa * side,
            );
          }
        if (Q() < 0.6) {
          const u = Q(),
            aa = toe + W + 0.3 + Q() * 1.2,
            x = X(u, aa),
            z = Z(u, aa),
            e = ok(x, z);
          if (e) {
            const [gx, gz] = seat(x, z, 0.6),
              r = 0.6 + 0.3 * Q();
            add('stones', x, e.y, z, r, r, gx, gz, Q(), sm + u, aa * side);
          }
        }
        for (let a0 = toe + 0.1; a0 < VERGE.reach + 3;) {
          const far = ss(8, 22, a0) * 0.5 + (core ? 0 : 0.6),
            step = 0.95 * (1 + far * 0.8);
          const cnt = Math.floor(1 / step + Q());
          for (let j = 0; j < cnt; j++) {
            const u = (j + Q()) / cnt,
              a = a0 + Q() * step,
              q = Q(),
              q2 = Q(),
              q3 = Q(),
              q4 = Q(),
              x = X(u, a),
              z = Z(u, a);
            if (q > zone(sm + u, a, x, z)) continue;
            const edge = a - toe - spill(sm + u, side) + 0.3 * vn(x * 1.3, z * 1.3, 404);
            if (edge < -0.8 || (edge < 0.1 && q2 > 0.4)) continue;
            const e = ok(x, z);
            if (!e) continue;
            const { y, can, rock } = e;
            if (rock > (a < 14 ? 1.2 : 0.75 + 0.3 * q3) || (can > 0.35 && q4 < (can - 0.3) * 2)) continue;
            if (onWood(x, z)) continue;
            const g = land(x, z, e),
              [gx, gz, dip] = seat(x, z, 0.7);
            const lim = Math.max(0.15, P.limit(x, y, z));
            const wx = x + 3 * vn(x / 9, z / 9, 410),
              wz = z + 3 * vn(x / 9, z / 9, 411);
            const lush = ss(-0.25, 0.3, fbm(wx / 10, wz / 10, 3, 342) * 1.3 + g.damp - 0.25 * ss(2, 0, edge));
            const vig = sat(
              0.55 + 1.5 * fbm(wx / 5, wz / 5, 2, 335) + 0.25 * g.hollow + 0.4 * g.damp - 0.4 * ss(0.6, 1.2, g.slope),
            );
            const grow = ss(-0.5, 1.4, edge),
              sc = step * (1.1 + 0.3 * q4) * (0.5 + 0.5 * grow);
            const short = 1 - 0.3 * sw * ss(6, 3.5, a);
            const h = Math.min(
              lim,
              (0.2 + 0.6 * vig) * (0.45 + 0.55 * grow) * (0.8 + 0.4 * q3) * short * (1 + far * 0.5),
            );
            const colony = fbm(wx / 5, wz / 5, 2, 429),
              seedF = fbm(wx / 7, wz / 7, 2, 423) - 0.3 * lush;
            const yy = y + dip * 0.6 - 0.04;
            const close = sm < -60 && sm > -120 && a < 14;
            if (colony > (close ? 0.6 : 0.28) && edge > 0.2 && q2 < (close ? 0.3 : 0.7)) {
              const tone = ss(-0.2, 0.3, vn(x / 14, z / 14, 422) + 0.15);
              add('sward', x, yy, z, sc, (h * 0.65) / 0.5, gx, gz, lush, sm + u, a * side);
              add(
                'weed',
                x,
                yy,
                z,
                sc * 0.9,
                Math.min(lim * 1.15, Math.max(h * 1.1, 0.45 + 0.25 * q3) * short) / 0.65,
                gx,
                gz,
                tone + (q4 - 0.5) * 0.3,
                sm + u,
                a * side,
              );
              continue;
            }
            add('sward', x, yy, z, sc, h / 0.5, gx, gz, lush + (q3 - 0.5) * 0.25, sm + u, a * side);
            const fl = fbm(wx / 4, wz / 4, 2, 435);
            if (fl > (close ? 0.55 : 0.42) && edge > 0.4 && q4 < 0.6) {
              const sp = vn(x / 8, z / 8, 431);
              add(
                sp > 0.2 ? 'bloom2' : sp < -0.25 ? 'bloom3' : 'bloom',
                x,
                yy,
                z,
                Math.min(1.1, sc * 0.9),
                Math.min(lim * 1.2, Math.max(0.45, h * 1.2) * (0.9 + 0.25 * q3)) / 0.6,
                gx,
                gz,
                0,
                sm + u,
                a * side,
              );
            } else if (seedF > 0.22 && edge > 0.8 && q2 < 0.6)
              add(
                'heads',
                x,
                yy,
                z,
                sc * 0.9,
                Math.min(lim * 1.1, (0.6 + 0.35 * q4) * short) / 0.8,
                gx,
                gz,
                lush,
                sm + u,
                a * side,
              );
          }
          a0 += step;
        }
        const slot = Math.floor(sm / 9),
          at9 = slot * 9 + Math.floor(ih(slot, side, 440) * 7);
        if (sm === at9 && ih(slot, side, 441) < (sm < -60 && sm > -120 ? 0 : 0.85)) {
          const ca = toe + 2.8 + Q() * 7,
            m = 3 + ((Q() * 4) | 0),
            big = 1.0 + 0.5 * Q(),
            tone = Q() < 0.7 ? 0.75 + 0.25 * Q() : 0.15 + 0.3 * Q(),
            dir = Q() * 6.28;
          for (let i = 0; i < m; i++) {
            const al = i ? gauss(Q) * 1.8 : 0,
              ac = i ? gauss(Q) * 0.9 : 0,
              u = Math.cos(dir) * al - Math.sin(dir) * ac,
              a = ca + Math.sin(dir) * al + Math.cos(dir) * ac;
            const r = big * (i ? 0.55 + 0.4 * Q() : 1),
              x = X(u, a),
              z = Z(u, a);
            if (a < toe + 2.2 + r * 0.4 || zone(sm + u, a, x, z) < 0.8 || (sw > 0 && a < 7)) continue;
            const e = ok(x, z);
            if (!e || e.rock > 0.8 || e.can > 0.5 || onWood(x, z)) continue;
            const lim = P.limit(x, e.y, z),
              h = Math.min(lim, r * (0.85 + 0.3 * Q()), a < 12 ? 1.0 : 1.4);
            if (h < 0.35) continue;
            const [gx, gz, dip] = seat(x, z, r * 0.7);
            add(
              'bush',
              x,
              e.y + dip - 0.05 * r,
              z,
              Math.min(r, h * 1.3),
              h / 0.95,
              gx * 0.8,
              gz * 0.8,
              tone + (Q() - 0.5) * 0.2,
              sm + u,
              a * side,
            );
          }
        }
      }
  const split = where.length / 2;
  for (const v of gone) out.push(v);
  for (const v of goneW) where.push(v);
  P.data = new Float32Array(out);
  P.where = new Float32Array(where);
  P.n = P.where.length / 2;
  P.sets = {
    kept,
    split,
    above: __onpath.holdPerShot(
      (cam) => {
        const [s] = L.trackProject(cam[0], cam[2]);
        return cam[1] - L.trackPos(s)[1] > 10;
      },
      (S) => {
        const K = S.keys,
          k = K?.[K.length >> 1];
        return k ? [k[1], k[2], k[3]] : null;
      },
    ),
  };
}
