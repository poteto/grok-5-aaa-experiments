import * as W from '../pinned/layout.js';
import * as Fd from './plants-field.js';
import * as Shared from './plants-shared.js';
import { worldEnv } from './plants-world.js';
import * as Grow from './plants-grow.js';
import {
  Flora,
  Builder,
  add,
  sub,
  scale,
  madd,
  cross,
  dot,
  len,
  norm,
  mix3,
  makeRng,
  clamp,
  mix,
  ss,
  noise,
  fbm,
  TAU,
  place,
  resample,
  hash,
} from './plants-flora.js';
import { Mesh, bank, PAL, strand, creeper, vary, tag } from './plants-detail-geo.js';
import { surface } from './plants-detail-surf.js';
import { bedGrowth } from './plants-detail-bed.js';
import { regrow } from '../focus/foliage/pad/cover.js';

export const DETAIL = {
  seed: 1873,
  on: 1,
  budget: 720000,
  share: {
    fern: 0.25,
    trail: 0.09,
    moss: 0.045,
    edge: 0.23,
    wet: 0.03,
    turf: 0.02,
    sward: 0.315,
    wall: 0.012,
    litter: 0.006,
  },
  stretch: 3.0,
  bedH: 1,
  amount: 1,
  sward: 1,
  swardGap: 0.2,
  edge: 1,
  trim: 0.4,
  creep: 0.16,
  limit: 0.22,
  moss: 1,
  mossCover: 0.8,
  fern: 1,
  trail: 1,
  trailLen: 0.8,
  litter: 1,
  wet: 1,
  wall: 1,
  near: 2.6,
  coarse: 6,
  size: 1,
  far: 0.12,
  camKeep: 0.5,
  fallClear: 0.9,
  siteFlat: 0.55,
  flutter: 0.3,
  turf: 1,
  mossSkin: 2.2,
  cushion: 1.9,
  grain: 0.7,
  shadow: 1,
};
export let lastStats = null;

export async function generate(rng, opts = {}) {
  if (Grow.prepare) await Grow.prepare();
  const C = { ...DETAIL, ...(opts && opts.detail && typeof opts.detail === 'object' ? opts.detail : {}) };
  if (!C.on || !(C.amount > 0)) return [];
  const R = makeRng(C.seed);
  const env = worldEnv(),
    L = W.L,
    WL = L.water,
    SF = surface(),
    H = SF.H,
    box = SF.box;
  const F = new Flora('detail', env, { sites: [], lean: true, chunk: () => 'u' });
  const B = new Builder(
    F,
    { species: 'detail', x: 0, y: 0, z: 0, h: 0.2, r: 0.2, seed: C.seed, q: 0.6, I: 0.5 },
    { kind: 'grass', stiff: 0.8 },
  );
  const BANK = bank(C.flutter),
    used = {},
    count = {};
  let total = 0;
  const cap = (k) => (C.share[k] || 0) * C.budget * (k === 'turf' ? 1 : Math.min(1, C.amount));
  const room = (k) => (used[k] || 0) < cap(k) && total < C.budget - 2000;
  const clears = [],
    yards = [],
    falls = [[-1.55, -0.7]],
    seg = (a, b, r0, r1 = r0, fl = 1) => {
      const d = sub(b, a),
        l2 = dot(d, d) || 1e-6;
      return (x, y, z) => {
        const t = clamp(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2);
        return Math.hypot(x - a[0] - d[0] * t, (y - a[1] - d[1] * t) * fl, z - a[2] - d[2] * t) - mix(r0, r1, t);
      };
    };
  const unit = (a, b) => {
      const x = b[0] - a[0],
        z = b[2] - a[2],
        l = Math.hypot(x, z) || 1;
      return [x / l, 0, z / l];
    },
    perp = (v) => [-v[2], 0, v[0]];
  const bx = (o, A, Bq, ha, hb, top) =>
    yards.push((x, y, z) =>
      Math.max(
        Math.abs((x - o[0]) * A[0] + (z - o[2]) * A[2]) - ha,
        Math.abs((x - o[0]) * Bq[0] + (z - o[2]) * Bq[2]) - hb,
        y - top,
      ),
    );
  for (const s of Shared.sites()) {
    const c = s.center,
      r = s.radius || 0.8,
      k = s.kind;
    if (!c || k === 'hang') continue;
    const U = [],
      fw = s.frameWidth || { perch: 0.86, contact: 1.8, drip: 1.7, fall: 2.5 }[k] || r * 2,
      hh = (fw * 9) / 32;
    if (s.eye) {
      U.push(seg(s.eye, c, 0.3, clamp(fw * 0.4, 0.3, 0.8), 1.3));
      U.push(seg(s.eye, c, 0.2, k === 'perch' ? clamp(fw * 0.35, 0.2, 0.6) : clamp(hh, 0.3, 0.9)));
    }
    if (k === 'float' || k === 'fall') {
      falls.push([c[0], c[2]]);
      if (s.anchor) U.push(seg(s.anchor, s.from || c, 0.4));
      const lo = s.to || c;
      U.push(seg([lo[0], lo[1] - 0.5, lo[2]], [lo[0], lo[1] + 0.1, lo[2]], Math.min(r, 0.8)));
      U.push(seg(s.from || c, lo, 0.4));
    } else {
      const f = s.eye ? unit(s.eye, c) : [0, 0, -1],
        rt = perp(f),
        wd = s.dir || s.wind,
        w0 = wd ? unit([0, 0, 0], wd) : Number.isFinite(s.yaw) ? [Math.cos(s.yaw), 0, Math.sin(s.yaw)] : rt;
      const wide = k === 'contact' ? 1.0 : k === 'perch' ? 0.45 : 0.75;
      U.push(seg([c[0], c[1] - 0.5, c[2]], [c[0], c[1] + 0.3, c[2]], wide));
      if (s.from) U.push(seg(s.from, c, 0.35, wide * 0.7));
      if (s.to) U.push(seg(s.to, c, 0.3, wide * 0.6));
      U.push(seg(c, madd(c, f, 0.7), wide * 0.8));
      if (k === 'perch') {
        const h = clamp(fw, 0.5, 2);
        bx(madd(c, f, h * 0.6), rt, f, h * 0.45, h * 0.85, c[1] + h * 0.4);
      } else if (k === 'contact') {
        const h = clamp(fw, 1, 3.5);
        bx(c, w0, perp(w0), h * 0.55, h * 0.3, c[1] + hh + 0.1);
        bx(madd(c, f, 0.8), rt, f, h * 0.5, 0.7, c[1] + hh + 0.2);
      } else {
        const h = clamp(fw, 0.8, 3),
          hi = s.from || c,
          lo = s.to || c,
          A = Math.hypot(lo[0] - hi[0], lo[2] - hi[2]) > 0.06 ? unit(hi, lo) : w0;
        bx(mix3(hi, lo, 0.3), A, perp(A), h * 0.4, 0.45, hi[1] + 0.3);
        bx(madd(c, f, 0.8), rt, f, h * 0.45, 0.65, hi[1] + 0.3);
      }
    }
    clears.push((x, y, z) => (Math.abs(x - c[0]) < 6 && Math.abs(z - c[2]) < 6 ? least(U, x, y, z) : 9));
  }
  function least(L, x, y, z) {
    let d = 9;
    for (const f of L) d = Math.min(d, f(x, y, z));
    return d;
  }
  const siteD = (x, y, z) => Math.min(least(clears, x, y, z), least(yards, x, y, z));
  const fallHit = (x, z) =>
    H(x, z) < WL + 0.07 && falls.some((f) => Math.hypot(x - f[0], z - f[1]) < Math.max(0.9, C.fallClear));
  const fw0 = SF.live ? 0.2 : 0,
    fontFree = (x, y, z) => {
      const [f, s] = Fd.toFont(x, z);
      if (f > 4 || f < -2 || Math.abs(s) > 3) return 9;
      return Math.min(
        Math.max(-0.42 - fw0 - f, f - 0.56, Math.abs(s) - 0.8 - fw0, y - 2.45),
        Math.max(0.45 - f, f - 2.4, -0.66 - fw0 - s, s - 0.86, y - 2.4),
        Math.max(0.4 - f, f - 1.8, 0.5 - s, s - 1.12, y - 0.7),
      );
    };
  const ok = (x, y, z, rad, h) =>
    Fd.camD(x, y + h * 0.5, z) > C.camKeep + rad + 0.05 &&
    Fd.spaceD(x, y + h, z) > 0.05 &&
    Fd.keepD(x, y + 0.1, z) > -0.02;
  const inside = (x, z, m = 0.12) => W.inMain(x, z, m) || W.inWing(x, z, m);
  const [bx0, bz0, bx1, bz1] = env.bounds,
    G = 0.25,
    gx = Math.ceil((bx1 - bx0) / G) + 1,
    gz = Math.ceil((bz1 - bz0) / G) + 1,
    LM = env.lightMap ? env.lightMap() : null;
  const mk = () => new Float32Array(gx * gz),
    fM = mk(),
    fI = mk(),
    fS = mk(),
    fQ = mk();
  const shop = W.CORRIDOR ? W.CORRIDOR.shopZ : L.wz0,
    hit = W.FONT_PTS.poolHit,
    leaks = env.leaks || [];
  const wetAt = (x, z) => {
    let w = Math.exp(-((x - hit[0]) ** 2 + (z - hit[2]) ** 2) / 3.2);
    for (const l of leaks) {
      const d2 = (x - l.x) ** 2 + (z - l.z) ** 2;
      if (d2 < 5 * l.r * l.r) w = Math.max(w, (l.k ?? 1) * Math.exp(-d2 / (1.2 * l.r * l.r)));
    }
    return w;
  };
  for (let j = 0; j < gz; j++)
    for (let i = 0; i < gx; i++) {
      const x = bx0 + i * G,
        z = bz0 + j * G,
        k = j * gx + i;
      if (z < shop - 0.5) continue;
      const y = Math.max(H(x, z), WL);
      const wall = Math.min(
        x - L.x0,
        (z < L.wz1 ? L.wx1 : L.x1) - x,
        Math.min(Math.abs(z - L.z0), Math.abs(z - L.wz1), L.z1 - z),
      );
      const sh = clamp(
        Math.max(
          ss(1.4, 0.1, wall),
          ss(3, 0.8, Math.hypot(x - W.FONT.pier[0], z - W.FONT.pier[1])),
          0.8 * ss(0.8, 0, Fd.keepD(x, 0.2, z)),
          Fd.inRock(x, z, 0.3) ? 0.7 : 0,
        ),
      );
      let sun = 0.3;
      if (LM && LM.sun) sun = LM.sun(x, y + 0.15, z);
      for (const s of W.SHAFTS) {
        const t = (y - s.at[1]) / W.SUN_DIR[1],
          q = Math.hypot(x - s.at[0] - W.SUN_DIR[0] * t, z - s.at[2] - W.SUN_DIR[2] * t);
        sun = Math.max(sun * 0.6, ss(s.r * 1.3, s.r * 0.4, q));
      }
      const canopy = env.canopy(x, z);
      fS[k] = sh;
      fI[k] = clamp(0.6 * env.sky(x, z) + 0.45 * sun - 0.12 * canopy - 0.15 * sh);
      fM[k] = clamp(
        env.moist(x, z) +
          (env.built ? 0.15 : 0.35) * wetAt(x, z) +
          0.25 * ss(0.8, 0, Fd.wd(x, z)) +
          0.1 * sh -
          0.12 * sun,
      );
      const v = Math.min(Fd.viewD(x, y, z), Fd.viewD(x, y + 0.4, z) + 1);
      fQ[k] = Math.max(
        C.far,
        v < 99 ? 1 - 0.65 * ss(5, 14, 0.5 * (v + Fd.camD(x, y, z))) : 0,
        0.6 * ss(3, 1, Fd.spaceD(x, y, z)),
      );
    }
  const smp = (a, x, z) => {
    const u = clamp((x - bx0) / G, 0, gx - 1.001),
      v = clamp((z - bz0) / G, 0, gz - 1.001),
      i = u | 0,
      j = v | 0,
      k = j * gx + i,
      s = u - i,
      t = v - j;
    return mix(mix(a[k], a[k + 1], s), mix(a[k + gx], a[k + gx + 1], s), t);
  };
  const drift = (x, z, s, f = 0.9) => clamp((fbm(x * f, z * f, C.seed + s, 3) - 0.5) * 1.8 + 0.5);
  const care = (x, z) => C.trim * ss(1.0, 0.0, Fd.pd(x, z)) * (z < L.wz1 ? 0.5 : 1) * (0.4 + 1.2 * drift(x, z, 5, 0.6));
  const nrm = (x, z, e = 0.06) => {
    const n = norm([H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e)]);
    return n;
  };
  const slope = (x, z, e = 0.08) => Math.abs(H(x + e, z) - H(x - e, z)) + Math.abs(H(x, z + e) - H(x, z - e));
  const hollow = (x, z, e = 0.12) => (H(x + e, z) + H(x - e, z) + H(x, z + e) + H(x, z - e)) / 4 - H(x, z);
  const hmax = (x, z, e = 0.04) => Math.max(H(x, z), H(x + e, z), H(x - e, z), H(x, z + e), H(x, z - e));
  const hulls = {},
    hull = (key) =>
      hulls[key] ||
      (hulls[key] = (() => {
        const m = new Mesh(1024);
        BANK[key].make(m);
        const g = m.build().position,
          best = [];
        for (let i = 0; i < g.length; i += 3) {
          const x = g[i],
            z = g[i + 2],
            s = Math.floor(((Math.atan2(z, x) + 3.15) / 6.3) * 12) + (g[i + 1] > 0.06 ? 12 : 0),
            r = Math.hypot(x, z) + 0.5 * Math.max(0, g[i + 1]);
          if (!best[s] || r > best[s][3]) best[s] = [x, Math.max(0, g[i + 1]), z, r];
        }
        return best.filter(Boolean);
      })());
  const strays = (key, T) => {
    if (key.startsWith('litter') || Fd.pd(T[3], T[11]) > 0.8) return false;
    for (const [x, y, z] of hull(key)) {
      const h = T[4] * x + T[5] * y + T[6] * z;
      if (h > 0.03 && Fd.pd(T[0] * x + T[1] * y + T[2] * z + T[3], T[8] * x + T[9] * y + T[10] * z + T[11]) < -C.limit)
        return true;
    }
    return false;
  };
  const intrudes = (key, T) => {
    const x = T[3],
      y = T[7],
      z = T[11],
      sd = Fd.sightD(x, y + 0.2, z, 0, true);
    if (sd < 0.05) return true;
    if (siteD(x, y + 0.2, z) > 0.6 && siteD(x, y, z) > 0.6) return false;
    return (
      siteD(x, y + 0.2, z) < 0.1 ||
      hull(key).some(
        ([a, b, c]) =>
          siteD(
            T[0] * a + T[1] * b + T[2] * c + x,
            T[4] * a + T[5] * b + T[6] * c + y + 0.1,
            T[8] * a + T[9] * b + T[10] * c + z,
          ) < 0.05,
      )
    );
  };
  const put = (grp, key, xf, wet = 0) => {
    if (!room(grp)) return false;
    const P = BANK[key],
      cls = P.cls;
    if (cls === 8 || cls === 10 || cls === 16 || key.startsWith('seed')) {
      if (intrudes(key, xf)) return false;
    } else if (/sela|clover/.test(key) && siteD(xf[3], xf[7] + 0.15, xf[11]) < 0.25) {
      if (C.siteFlat <= 0) return false;
      xf = xf.slice();
      xf[5] = Math.min(xf[5], 1.1) * C.siteFlat;
    }
    if (strays(key, xf)) {
      xf = xf.slice();
      for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) xf[i] *= 0.72;
      if (strays(key, xf)) return false;
    }
    const u0 = B.used;
    B.phase = R();
    B.inst(key, P.make, xf, { tint: R(), wet });
    const d = B.used - u0;
    used[grp] = (used[grp] || 0) + d;
    total += d;
    count[grp] = (count[grp] || 0) + 1;
    return true;
  };
  const lie = (x, y, z, yaw, s, sy = s, e = 0.15) => {
    const c = Math.cos(yaw) * s,
      n = Math.sin(yaw) * s,
      lim = e < 0.12 ? 0.4 : 1,
      ax = clamp((H(x + e, z) - H(x - e, z)) / (2 * e), -lim, lim),
      az = clamp((H(x, z + e) - H(x, z - e)) / (2 * e), -lim, lim);
    return [c, 0, n, x, ax * c - az * n, sy, ax * n + az * c, y, -n, 0, c, z];
  };
  const pick = (name, nv, t) => name + clamp(Math.floor((t + (R() - 0.5) * 0.3) * nv), 0, nv - 1);
  const grad = (f, x, z) => {
    const a = f(x + 0.1, z) - f(x - 0.1, z),
      b = f(x, z + 0.1) - f(x, z - 0.1),
      l = Math.hypot(a, b) || 1;
    return [a / l, b / l];
  };
  const walk = (f, x, z, to) => {
    for (let i = 0; i < 5; i++) {
      const g = grad(f, x, z),
        d = (to - f(x, z)) * 0.8;
      x += g[0] * d;
      z += g[1] * d;
    }
    return [x, z];
  };
  const inBox = (x, z) => x > box[0] && z > box[1] && x < box[2] && z < box[3];
  const bedOk = (x, z, pad = 0) =>
    inside(x, z, 0.2) &&
    z > shop + 0.2 &&
    Fd.keepD(x, Math.max(0.1, H(x, z) + 0.1), z) > pad - 0.05 &&
    (SF.fit || !Fd.inRock(x, z, pad)) &&
    !W.COLUMNS.some((c) => Math.hypot(x - c[0], z - c[1]) < 0.38 + pad * 0.5) &&
    !W.HEROES.some((h) => Math.hypot(x - h.x, z - h.z) < h.r * 0.45) &&
    (env.built || !W.PROPS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r * 0.8));
  const taken = (d) => {
    const M = new Map();
    return (x, z, r) => {
      const i = Math.floor(x / d),
        j = Math.floor(z / d),
        n = Math.ceil(r / d);
      for (let a = -n; a <= n; a++)
        for (let b = -n; b <= n; b++) {
          const l = M.get((i + a) * 4099 + j + b);
          if (l && l.some((p) => (p[0] - x) ** 2 + (p[1] - z) ** 2 < r * r)) return false;
        }
      const k = i * 4099 + j;
      (M.get(k) || M.set(k, []).get(k)).push([x, z]);
      return true;
    };
  };
  const lod = (name, nv, t, vd, both = 1) => (both && vd < C.near ? 'n' : vd > C.coarse ? 'f' : '') + pick(name, nv, t);
  const U = B.leaf;
  let vt = 0;
  const tally = (grp, d) => {
    used[grp] = (used[grp] || 0) + d;
    total += d;
    count[grp] = (count[grp] || 0) + 1;
  };
  const done = (grp, t0) => {
    tag(U, vt, 13, (R() * 32) | 0, 0.8 * C.flutter);
    vt = U.n;
    tally(grp, U.tris - t0);
  };
  const Q = (vd) => (vd < C.near ? 2 : vd < C.coarse ? 1 : 0);
  function drape(x, z, a, L0, hang, stop) {
    const n = 16,
      st = L0 / n,
      P = [];
    let y = H(x, z) + 0.015,
      free = 0,
      moved = 0,
      dx = Math.cos(a),
      dz = Math.sin(a);
    const tw = R.gauss() * 0.08;
    for (let i = 0; i <= n; i++) {
      let g = hmax(x, z, 0.05) + 0.022 + 0.012 * Math.sin(i);
      if (i && g > y + 0.06) break;
      if (y - g > st * 0.8 || free) {
        free += st;
        if (free > hang) break;
        y = Math.max(g, y - st * 0.9);
        if (y <= g) free = 0;
      } else y = Math.max(g, y - st);
      if (y < WL + 0.08 || (stop && stop(x, z, y)) || !ok(x, y, z, 0.1, 0.05) || fontFree(x, y, z) < 0.05) break;
      P.push([x, y, z]);
      const f = free ? 0.35 : 1;
      a += tw + R.gauss() * 0.1;
      dx = Math.cos(a);
      dz = Math.sin(a);
      x += dx * st * f;
      z += dz * st * f;
      if (!free) moved += st;
      if (hang && moved > 0.3) break;
      for (let k = 0; k < 6 && free && hmax(x, z, 0.04) > y - st; k++) {
        x += dx * 0.012;
        z += dz * 0.012;
      }
    }
    return P;
  }
  function colony(grp, x, z, a, drop, kind, vd) {
    const q = Q(vd),
      t0 = U.tris,
      sx = -Math.sin(a),
      sz = Math.cos(a),
      up = norm([Math.cos(a), 0.8, Math.sin(a)]);
    U.wind = [0, R(), 0, 0.7];
    const stop = (px, pz) => Fd.pd(px, pz) < 0 || fallHit(px, pz);
    if (kind === 0) {
      const col = vary(R, PAL.trail[R.int(0, 2)], 0.15),
        w = R.range(0.12, 0.3),
        n = Math.round(w * 55);
      for (let i = 0; i < n; i++) {
        const o = (R() - 0.5) * 2 * w,
          l = (drop + 0.12) * (1.05 - 0.7 * Math.abs(o / w)) * R.range(0.5, 1.1),
          P = drape(
            x + sx * o - Math.cos(a) * 0.08,
            z + sz * o - Math.sin(a) * 0.08,
            a + R.gauss() * 0.25 + o,
            l * 1.15,
            l,
            stop,
          );
        if (P.length > 3)
          strand(
            U,
            R,
            resample(P, 8),
            up,
            scale(vary(R, col, 0.2), R.range(0.6, 1.25)),
            Math.round(P.length * l * (q ? 4.5 : 3)),
            q > 1 ? 2 : 1,
            q ? 0.014 : 0.019,
            0.05,
          );
      }
    } else {
      const col = vary(R, PAL.trail[R.int(0, 2)], 0.15),
        run = (px, pz, an, l, d) => {
          const P = drape(px, pz, an, l, drop, stop);
          if (P.length < 4) return;
          creeper(
            U,
            R,
            resample(P, 8),
            up,
            scale(col, d ? 1.1 : 0.85),
            Math.round((P.length * l) / 16 / (q ? 0.02 : 0.028)),
            q ? 0.03 : 0.04,
            q,
          );
          if (d < 2)
            for (let i = 0; i < (d ? 1 : 3); i++) {
              const b = P[1 + ((R() * (P.length - 3)) | 0)];
              run(b[0], b[2], an + R.sign() * R.range(0.5, 1.1), l * R.range(0.4, 0.8), d + 1);
            }
        };
      for (let i = 0; i < 2; i++) run(x - Math.cos(a) * 0.2, z - Math.sin(a) * 0.2, a + R.gauss() * 0.4, drop + 0.3, 0);
    }
    if (U.tris > t0) done(grp, t0);
  }
  const stones = [],
    rr = makeRng(C.seed + 11);
  const cand = (x, z, w = 0) => {
    if (SF.rock(x, z) < 0.5) return;
    const y = H(x, z);
    if (y < WL + 0.07 || Fd.pd(x, z) < 0.05) return;
    const vd = Fd.viewD(x, y, z);
    stones.push([x, y, z, vd, rr() + ss(12, 2, vd) * 0.8 + w]);
  };
  for (let i = 0; i < 20000; i++) cand(rr.range(box[0], box[2]), rr.range(box[1], box[3]));
  if (SF.live) {
    for (let z = Math.max(shop, bz0); z < bz1; z += 0.06)
      for (let x = bx0; x < bx1; x += 0.06) {
        const px = x + rr() * 0.06,
          pz = z + rr() * 0.06;
        if (!inBox(px, pz) && inside(px, pz, 0.1)) cand(px, pz, -0.5);
      }
  } else
    for (const b of SF.beds)
      for (let i = 0; i < 250; i++) cand(b.cx + rr.range(-1.3, 1.3) * b.r, b.cz + rr.range(-1.3, 1.3) * b.r, -0.3);
  stones.sort((a, b) => b[4] - a[4]);
  const walkway = (x, z) => ss(0.5, 0.1, Fd.pd(x, z)) * (inBox(x, z) ? 1 : 0.5);
  const mossAt = (x, y, z, ny) =>
    0.45 * smp(fM, x, z) +
    0.2 * (1 - smp(fI, x, z)) +
    0.1 * smp(fS, x, z) +
    0.3 * wetAt(x, z) +
    0.45 * ss(0.6, 0.97, ny) -
    0.15 +
    (drift(x + y, z - y, 21, 2.2) - 0.5) * 0.8 -
    0.5 * walkway(x, z) -
    (1.0 - 0.4 * C.mossCover * C.moss);
  const fall = (x, y, z) => {
    const e = 0.16,
      gw = grad(Fd.wd, x, z);
    let best = 0,
      ba = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k * TAU) / 8,
        c = Math.cos(a),
        s = Math.sin(a),
        d = y - Math.max(WL, H(x + c * 0.28, z + s * 0.28)) - 0.12 * (c * gw[0] + s * gw[1]);
      if (d > best) {
        best = d;
        ba = a;
      }
    }
    if (best < 0.1) return null;
    const g = grad(H, x + Math.cos(ba) * e, z + Math.sin(ba) * e);
    let a = ba;
    const ga = Math.atan2(-g[1], -g[0]);
    if ((g[0] || g[1]) && Math.cos(ga - ba) > 0.6) a = ga;
    let s = 0;
    while (s < 0.25 && H(x + Math.cos(a) * s, z + Math.sin(a) * s) > y - 0.025) s += 0.02;
    return { a, d: best, x: x + Math.cos(a) * Math.max(0, s - 0.04), z: z + Math.sin(a) * Math.max(0, s - 0.04) };
  };
  const tF = taken(0.4),
    tV = taken(0.3),
    tC = taken(0.5);
  for (const [x0, y0, z0, vd] of stones) {
    if (!room('fern') && !room('trail')) break;
    if (vd > 16 || y0 < WL + 0.2) continue;
    const wet = wetAt(x0, z0),
      mo = smp(fM, x0, z0),
      dn = drift(x0, z0, 41, 0.9) + 0.4 * (mo - 0.55) + 0.5 * wet - 0.4 * walkway(x0, z0);
    if (dn < 0.4 || fontFree(x0, y0, z0) < 0.1 || !inside(x0, z0, 0.1)) continue;
    const F0 = fall(x0, y0, z0),
      kind = drift(x0, z0, 42, 0.8) + 0.3 * wet,
      tn = drift(x0, z0, 32),
      big = 1 + 0.3 * ss(4, 11, vd),
      k = R();
    if (F0 && F0.d > 0.16 && inside(F0.x + Math.cos(F0.a) * 0.4, F0.z + Math.sin(F0.a) * 0.4, 0)) {
      const { a, x, z } = F0,
        y = H(x, z),
        fw = [Math.cos(a), 0, Math.sin(a)],
        drop = Math.min(y - WL - 0.08, y - H(x + fw[0] * 0.3, z + fw[2] * 0.3)),
        wOut = Fd.wd(x + fw[0] * 0.3, z + fw[2] * 0.3);
      if (drop < 0.12 || fontFree(x + fw[0] * 0.2, y, z + fw[2] * 0.2) < 0.1) continue;
      if (k < 0.4 && room('trail') && C.trail > 0 && R() < C.trail * C.amount && tV(x, z, 0.28)) {
        if (kind > 0.6 && R() < 0.6) {
          const s = R.range(0.8, 1.2) * big,
            key = lod('veil', 2, tn, vd);
          if (ok(x, y, z, 0.15, 0.05) && drop > 0.18)
            put('trail', key, place([x, y, z], fw, [0, 1, 0], [s, Math.min(s, drop / 0.3), s]), 0.2 * wet);
        } else colony('trail', x, z, a, Math.min(drop * 1.1, C.trailLen * 0.7), kind < 0.3 ? 1 : 0, vd);
        continue;
      }
      if (
        R() < C.fern * C.amount &&
        room('fern') &&
        ok(x, y, z, 0.3, 0.25) &&
        (dn > 0.6 || tC(x, z, 0.5)) &&
        tF(x, z, 0.25)
      ) {
        const lace = wet + kind * 0.6 > 0.5,
          s = Math.min((0.8 + 0.8 * R() ** 1.3) * C.size * big * (lace ? 1.2 : 1), 0.75 + drop * 2),
          back = wOut < 0 && fallHit(x + fw[0] * 0.3, z + fw[2] * 0.3);
        if (!back)
          put(
            'fern',
            lod(lace ? 'lace' : 'hang', 2, tn, vd),
            place(
              [x - fw[0] * 0.03, y - 0.02, z - fw[2] * 0.03],
              fw,
              [0, 1, 0],
              [s, clamp(drop / 0.22, 0.6, s * 1.3), s * (wOut < -0.1 ? 0.8 : 1)],
            ),
            Math.min(0.28, 0.3 * wet),
          );
      }
      continue;
    }
    if (R() < 0.25 * C.fern * C.amount && room('fern') && (hollow(x0, z0) > 0 || slope(x0, z0) < 0.12) && k > 0.5) {
      const s = (0.6 + 0.8 * R() ** 1.5) * C.size * big;
      if (
        Fd.pd(x0, z0) > 0.3 * s &&
        Fd.wd(x0, z0) > 0.18 * s &&
        fontFree(x0, y0, z0) > 0.3 * s &&
        ok(x0, y0, z0, 0.3 * s, 0.25 * s) &&
        tF(x0, z0, 0.4 * s)
      )
        put(
          'fern',
          lod('fern', 3, tn, vd),
          place(
            [x0, y0 - 0.02, z0],
            [Math.cos(k * 99), 0, Math.sin(k * 99)],
            norm(mix3(nrm(x0, z0), [0, 1, 0], 0.6)),
            s,
          ),
          0.25 * wet,
        );
    }
  }
  const MK = new Mesh(8192);
  MK.wind = [0, 0, 0, 0];
  MK.col = [0.04, 0.06, 0.015];
  const lump = (x, z) => {
    const i = Math.floor(x * 11),
      j = Math.floor(z * 11);
    let b = 0;
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++) {
        const h = hash(i + u, j + v, 7),
          dx = x * 11 - i - u - h,
          dz = z * 11 - j - v - ((h * 7.3) % 1),
          q = 1 - (dx * dx + dz * dz) / (0.5 + h * 0.6);
        if (q > b) b = q;
      }
    return Math.sqrt(b);
  };
  function cushions(x0, z0, n, c) {
    const A = new Float32Array(n * n),
      Y = new Float32Array(n * n),
      id = new Int32Array(n * n).fill(-1),
      v0 = MK.n,
      i0 = MK.ni,
      at = (k) => [x0 + (k % n) * c, z0 + ((k / n) | 0) * c];
    for (let k = 0; k < n * n; k++) {
      const [x, z] = at(k),
        y = (Y[k] = H(x, z));
      A[k] = -1;
      if (
        y < WL + 0.1 ||
        SF.rock(x, z) < 0.6 ||
        fontFree(x, y, z) < 0.04 ||
        Fd.keepD(x, y + 0.1, z) < 0 ||
        (k % n) % (n - 1) === 0 ||
        ((k / n) | 0) % (n - 1) === 0
      )
        continue;
      const ny = nrm(x, z, 0.05)[1];
      if (ny > 0.55) A[k] = mossAt(x, y, z, ny) + (lump(x, z) - 0.6) * 0.25;
    }
    const th = (k) => {
      const [x, z] = at(k),
        l = lump(x, z);
      return A[k] > 0 ? 0.008 + (0.02 + 0.035 * ss(0, 0.3, A[k])) * (0.35 + 0.75 * l) * ss(0, 0.12, A[k]) : -0.02;
    };
    const V = (k) => {
      if (id[k] >= 0) return id[k];
      const [x, z] = at(k),
        l = lump(x, z);
      MK.ao = 0.86 + 0.14 * l;
      MK.ex = [2, C.cushion * (A[k] > 0 ? 1 : 0.5), 0.1 * wetAt(x, z), 0.3];
      return (id[k] = MK.v(x, Y[k] + th(k), z, 0, 1, 0, (x + Y[k] * 0.4) * C.grain, (z - Y[k] * 0.4) * C.grain));
    };
    for (let k = 0; k < n * (n - 1); k++) {
      if (k % n === n - 1) continue;
      const Q4 = [k, k + 1, k + n, k + n + 1];
      if (!Q4.some((t) => A[t] > 0)) continue;
      const ys = Q4.map((t) => Y[t]);
      if (Math.max(...ys) - Math.min(...ys) > c * 1.8) continue;
      const [a, b, d, f] = Q4.map(V);
      MK.tri(a, d, b);
      MK.tri(b, d, f);
    }
    if (MK.n > v0) MK.smooth(v0, i0);
  }
  if (C.moss > 0 && room('moss')) {
    const tiles = new Set(),
      TS = 0.8;
    for (const [x, , z, vd] of stones) {
      if (!room('moss')) break;
      const i = Math.floor(x / TS),
        j = Math.floor(z / TS),
        key = i * 1000 + j;
      if (vd > 18 || tiles.has(key)) continue;
      tiles.add(key);
      const c = [0.08, 0.04, 0.025][Q(vd)],
        i0 = MK.tris;
      cushions(i * TS - c, j * TS - c, Math.round(TS / c) + 3, c);
      tally('moss', MK.tris - i0);
    }
  }
  const PP = env.pathPts,
    cum = [0];
  for (let i = 1; i < PP.length - 1; i++) {
    const v = Math.min(Fd.viewD(PP[i][0], 0.1, PP[i][1], -1, 1.5), 4 + Fd.camD(PP[i][0], 0, PP[i][1]));
    cum.push(cum[i - 1] + Math.max(C.far * 2, 0.25 + ss(14, 3, v)));
  }
  let inset = 0;
  const edgePt = (to, u0 = R()) => {
    let i = 1;
    while (i < PP.length - 2 && cum[i] < u0 * cum[cum.length - 1]) i++;
    const p = PP[i],
      b = PP[i + 1],
      l = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1,
      sd = R.sign(),
      u = R();
    inset = Math.min(0.12, mix(SF.inset(i, sd), SF.inset(i + 1, sd), u));
    const nx = (-(b[1] - p[1]) / l) * sd,
      nz = ((b[0] - p[0]) / l) * sd;
    return walk(Fd.pd, mix(p[0], b[0], u) + nx * 0.8, mix(p[1], b[1], u) + nz * 0.8, to - inset);
  };
  for (const l of leaks) {
    const nl = Math.ceil(8 * C.wet * (l.k ?? 1) * Math.min(1, l.r * 1.2) * (0.4 + smp(fQ, l.x, l.z)));
    for (let i = 0; i < nl && room('wet'); i++) {
      const [a, b] = R.inDisc(),
        x = l.x + a * l.r,
        z = l.z + b * l.r;
      if (Fd.pd(x, z) < 0.1 || Fd.wd(x, z) < 0.3 || !bedOk(x, z, 0.1) || SF.rock(x, z) > 0.3) continue;
      const y = H(x, z),
        u = R(),
        vd = Fd.viewD(x, y, z);
      if (!ok(x, y, z, 0.3, 0.2) || fontFree(x, y, z) < 0.2) continue;
      if (u < 0.75) put('wet', lod('sela', 3, 0.5, vd), lie(x, y - 0.01, z, R() * TAU, 1.2, 1.5), 0.2);
      else put('wet', lod('fern', 3, 0.5, vd), lie(x, y - 0.02, z, R() * TAU, R.range(0.9, 1.3), 1.1), 0.25);
    }
  }
  const swardAt = (x, z) =>
    drift(x, z, 61, 0.8) * 0.75 +
    0.14 +
    0.35 * (smp(fM, x, z) - 0.5) -
    0.1 * care(x, z) +
    0.12 * ss(1.0, 0.3, Fd.pd(x, z)) -
    C.swardGap +
    (inBox(x, z) ? 0.1 : 0) +
    0.15;
  const MS = new Mesh(8192);
  if (C.turf > 0 && C.sward > 0 && room('turf')) {
    const c = 0.16,
      z0 = Math.max(bz0, shop),
      nx = Math.ceil((bx1 - bx0) / c) + 1,
      nz = Math.ceil((bz1 - z0) / c) + 1,
      A = new Float32Array(nx * nz).fill(-1),
      id = new Int32Array(nx * nz).fill(-1),
      s0 = MS.tris,
      v0 = MS.n,
      i0 = MS.ni;
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = bx0 + i * c,
          z = z0 + j * c,
          p = Fd.pd(x, z);
        if (
          p < 0.04 ||
          Fd.wd(x, z) < 0.35 ||
          !inside(x, z, 0.1) ||
          Fd.keepD(x, H(x, z) + 0.1, z) < 0 ||
          SF.rock(x, z) > 0.1 ||
          (!SF.fit && Fd.inRock(x, z, 0.1))
        )
          continue;
        const y = H(x, z);
        if (fontFree(x, y, z) < 0.1 || Fd.camD(x, y, z) < C.camKeep + 0.2 || z < shop + 0.15) continue;
        A[j * nx + i] = Math.min(swardAt(x, z) + 0.05, (p - 0.06) * 2.5, (Fd.wd(x, z) - 0.4) * 1.5);
      }
    const V = (k) => {
      if (id[k] >= 0) return id[k];
      const x = bx0 + (k % nx) * c,
        z = z0 + ((k / nx) | 0) * c,
        v = ss(-0.05, 0.3, A[k]),
        h = 0.3 + 0.7 * noise(x * 4, z * 4, 9);
      MS.col = mix3([0.045, 0.036, 0.024], [0.03, 0.05, 0.014], v);
      MS.ao = 0.95;
      MS.ex = [0, C.mossSkin * C.turf * v * (0.45 + 0.4 * h) + (v > 0.05 ? 0.5 * C.turf : 0), 0.2 * smp(fM, x, z), 0.5];
      return (id[k] = MS.v(x, H(x, z) + (v > 0.01 ? 0.012 + 0.02 * v * h : -0.03), z, 0, 1, 0, x, z));
    };
    for (let j = 0; j < nz - 1 && MS.tris - s0 < cap('turf'); j++)
      for (let i = 0; i < nx - 1; i++) {
        const k = j * nx + i;
        if (A[k] > 0 || A[k + 1] > 0 || A[k + nx] > 0 || A[k + nx + 1] > 0) {
          const a = V(k),
            b = V(k + 1),
            d = V(k + nx),
            f = V(k + nx + 1);
          MS.tri(a, d, b);
          MS.tri(b, d, f);
        }
      }
    if (MS.n > v0) MS.smooth(v0, i0);
    used.turf = MS.tris - s0;
    total += used.turf;
    count.turf = 1;
  }
  const stretches = bedGrowth({
    C,
    B,
    env,
    SF,
    WL,
    BANK,
    smp,
    fM,
    fI,
    fQ,
    drift,
    care,
    slope,
    flyD: siteD,
    edgePt,
    inset: () => inset,
    ok,
    bedOk,
    fontFree,
    lie,
    grad,
    taken,
    hull,
    tally,
    full: () => total,
    shop,
  });
  for (const c of W.COLUMNS)
    for (let i = 0; i < 4 * C.wall; i++) {
      const a = R() * TAU,
        d = R.range(0.4, 0.55),
        x = c[0] + Math.cos(a) * d,
        z = c[1] + Math.sin(a) * d;
      if (Fd.pd(x, z) < 0.1 || !inside(x, z) || !ok(x, H(x, z), z, 0.2, 0.18)) continue;
      put('wall', i % 2 ? 'fclover0' : 'ftuft1', lie(x, H(x, z) - 0.01, z, a, R.range(0.8, 1.2)));
    }
  for (let i = 0; i < 500 * C.wall && room('wall'); i++) {
    const north = i % 3 === 0;
    let x, z, o;
    if (north) {
      x = R.range(L.x0 + 0.3, 0.2);
      if (Math.abs(x - L.archX) < L.archHW + 0.6) continue;
      z = L.z0 + 0.08;
      o = [0, 1];
    } else {
      z = R.range(shop + 0.4, L.z1 - 0.3);
      x = Fd.wallX(Fd.gh(L.x0 + 0.3, z), z) + 0.03;
      o = [1, 0];
    }
    const gx2 = x + o[0] * 0.25,
      gz2 = z + o[1] * 0.25,
      g0 = H(gx2, gz2),
      dr = drift(x, z, 71, 0.8) + 0.6 * (smp(fM, gx2, gz2) - 0.5);
    if (dr > 0.6 && bedOk(gx2, gz2, 0.05) && Fd.pd(gx2, gz2) > 0.2 && ok(x, g0, z, 0.2, 0.1))
      put(
        'wall',
        'fsela' + (i % 3),
        place(
          [x + o[0] * 0.08, g0, z + o[1] * 0.08],
          [o[1], 0, o[0]],
          norm([o[0] * 0.6, 1, o[1] * 0.6]),
          R.range(0.9, 1.3),
        ),
      );
  }
  for (let i = 0; i < 900 * C.litter && room('litter'); i++) {
    const d = -0.45 * R() ** 2 + (i % 2 ? 0.5 * R() : 0),
      [x, z] = edgePt(d);
    if (
      !inside(x, z, 0.5) ||
      !bedOk(x, z, 0.25) ||
      Fd.wd(x, z) < 0.6 ||
      SF.rock(x, z) > 0.1 ||
      !ok(x, H(x, z), z, 0.35, 0)
    )
      continue;
    if (drift(x, z, 81, 0.7) + 0.25 * env.canopy(x, z) - 0.3 * ss(-0.1, -0.4, d) > 0.98)
      put('litter', 'litter' + (i % 3), lie(x, H(x, z) + 0.006, z, R() * TAU, R.range(0.8, 1.2), 1, 0.25));
  }
  B.finish();
  if (MK.ni) F.extra.push({ name: 'detail-cushion', mat: 'bark', geometry: MK.build() });
  if (MS.ni) F.extra.push({ name: 'detail-mosscore', mat: 'soil', geometry: MS.build() });
  const out = (regrow(F, C), F.done());
  for (const p of out) fixWinding(p.geometry);
  for (const p of out) if (C.shadow <= 0 || p.mat !== 'leaf') p.castShadow = false;
  lastStats = { total, used, count, stretches };
  return out;
}

function fixWinding(g) {
  const P = g.position,
    N = g.normal,
    I = g.index;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    if ((uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2] < 0) {
      const k = I[t + 1];
      I[t + 1] = I[t + 2];
      I[t + 2] = k;
    }
  }
}
