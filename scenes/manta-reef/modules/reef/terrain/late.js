import { makeRng } from '../../../engine/rng.js';
import { REGION, GSTEP, GNX, GNZ, clamp, mix, sstep, glook } from './common.js';
import { slopeOf, gx, gz, gidx } from './spurs.js';
import { makeBed, bedAt, bedAdd, bedTop, exposed, VN, INSET } from './bed.js';
import {
  STRIDE,
  MASS,
  SHELF,
  THICKET,
  SHEET,
  CLAST,
  FISSURE,
  addSkeleton,
  skeletonDist,
  SEC,
  section,
} from './skeleton.js';

const GONE = -1;

export function lateGrowth(W) {
  const { seed, noise, B, O, site, envS, RE, face, top, apron, used, counts, seats, knolls, outM } = W;
  const { macro, sand, rise, dist, ceil, anchors, seatGap, knoll } = site;
  const rng = makeRng(seed * 7919 + 4211),
    R = rng.range,
    U = rng.next;
  const size = (r0, r1, skew = 1.5) => r0 * Math.pow(r1 / r0, Math.pow(U(), skew));
  const lobed = () => (U() * 12) | 0,
    broken = () => 12 + ((U() * 6) | 0);
  const n0 = B.length;
  const drop = (o) => {
    B[o + 18] = GONE;
  };
  const live = (o) => B[o + 18] !== GONE;
  const rebind = (o) => {
    B[o + 19] = Math.max(B[o + 4], B[o + 5]) * 1.3 * (1 - Math.min(0, B[o + 14])) + Math.abs(B[o + 23]) * B[o + 4];
  };
  const cam = site.track.map((c) => c.position);
  const camD = (x, y, z) => {
    let m = 1e9;
    for (const c of cam) {
      const d = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2;
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  };
  const roof = (x, z, r) =>
    Math.min(
      glook(ceil, x, z),
      glook(ceil, x + r, z),
      glook(ceil, x - r, z),
      glook(ceil, x, z + r),
      glook(ceil, x, z - r),
    );
  const collar = (x, z, r) => {
    let m = 99;
    for (const a of anchors) {
      const d = Math.hypot(x - a.x, z - a.z) - a.r;
      if (d < 3) m = Math.min(m, a.h - 0.08 - Math.max(0, 0.25 - d + r * 0.4) * 0.7 + Math.max(0, d - 0.5) * 0.9);
    }
    return m;
  };
  const free = (x, y, z, r) => y < roof(x, z, r * 0.7) - 0.12 && y < collar(x, z, r);
  const add = (kind, x, y, z, ru, rv, yaw, H, D, o) => {
    const at = addSkeleton(B, kind, x, y, z, ru, rv, yaw, H, D, { stage: 1, ...o });
    keep(at);
    return at;
  };
  const crisp = (o) =>
    Object.assign(
      {
        ol: U() < 0.6 ? broken() : lobed(),
        dome: R(0.12, 0.45),
        bevel: R(0.12, 0.28),
        tu: R(-0.12, 0.12),
        tv: R(-0.12, 0.12),
        taper: R(0.3, 0.55),
        cement: 0.1,
      },
      o,
    );
  const bed = W.bed;
  const FB = 1.2,
    fnx = Math.ceil((REGION.maxX - REGION.minX) / FB) + 1,
    fnz = Math.ceil((REGION.maxZ - REGION.minZ) / FB) + 1,
    fine = new Array(fnx * fnz);
  const fb = (v, m, n) => clamp(((v - m) / FB) | 0, 0, n - 1);
  const bin = (o) => {
    const r = B[o + 19] + 0.3;
    for (let j = fb(B[o + 2] - r, REGION.minZ, fnz); j <= fb(B[o + 2] + r, REGION.minZ, fnz); j++)
      for (let i = fb(B[o] - r, REGION.minX, fnx); i <= fb(B[o] + r, REGION.minX, fnx); i++)
        (fine[j * fnx + i] ||= []).push(o);
  };
  const bulky = (o) => Math.max(B[o + 4], B[o + 5]) >= 0.5 && B[o + 8] + B[o + 9] > 0.5;
  const solidK = (o) => B[o + 3] !== SHEET && B[o + 3] !== FISSURE && B[o + 3] !== CLAST;
  function keep(o) {
    if (!solidK(o)) return;
    if (bulky(o)) bedAdd(bed, B, o, O);
    else bin(o);
  }
  const grown = (x, y, z) => {
    let d = bedAt(bed, x, y, z);
    const l = fine[fb(z, REGION.minZ, fnz) * fnx + fb(x, REGION.minX, fnx)];
    if (l)
      for (let q = 0; q < l.length; q++) {
        const o = l[q],
          dy = y - B[o + 1];
        if (dy > 0.9 || dy < -1.1) continue;
        const dx = x - B[o],
          dz = z - B[o + 2],
          lim = B[o + 19] + 0.3;
        if (dx * dx + dz * dz > lim * lim) continue;
        const e = skeletonDist(B, o, O, x, y, z);
        if (e < d) d = e;
      }
    return d;
  };
  const probe = (x, y, z, nx, ny, nz, from, to) => {
    let t = from;
    for (let it = 0; it < 20 && t > to; it++) {
      const d = grown(x + nx * t, y + ny * t, z + nz * t);
      if (d < 0.04) return it ? t : NaN;
      t -= clamp(d, 0.06, 0.6);
    }
    return NaN;
  };
  const reshaped = [];
  for (const K of knolls) {
    const { b } = K,
      fl = glook(sand, b.x, b.z),
      hgt = glook(macro, b.x, b.z) - fl;
    const held = anchors.filter((a) => Math.hypot((a.x - b.x) / b.rx, (a.z - b.z) / b.rz) < 1.1);
    let best = null;
    for (let q = 0; q < 48; q++) {
      const t = (q / 48) * 6.2832,
        ox = Math.cos(t),
        oz = Math.sin(t);
      for (let d = 2; d < 9; d += 0.4) {
        const x = b.x + ox * d,
          z = b.z + oz * d,
          k = gidx(x, z);
        if (knoll[k] > 0.05 || top[k] - sand[k] < 1.5) continue;
        if (!best || d < best.d) best = { t, d };
        break;
      }
    }
    const ph = R(0, 6.28),
      ph2 = R(0, 6.28),
      toNb = best ? best.t : R(0, 6.28);
    const lobe = (t) => 1.0 + 0.2 * Math.sin(2 * t + ph) + 0.15 * Math.sin(3 * t + ph2) + 0.3 * Math.cos(t - toNb);
    const sink = (x, z) => {
      const g = held.length ? seatGap(x, z) : Math.hypot(x - b.x, z - b.z) + 1;
      return (0.25 + 0.55 * sstep(0.2, 1.6, g)) * (0.7 + 0.6 * (0.5 + noise.noise3(x * 0.45, 61.3, z * 0.45)));
    };
    const inside = (x, z, m = 1.35) => Math.hypot((x - b.x) / b.rx, (z - b.z) / b.rz) < m;
    for (let o = 0; o < n0; o += STRIDE) {
      if (!inside(B[o], B[o + 2]) || B[o + 3] === CLAST || B[o + 3] === FISSURE) continue;
      drop(o);
    }
    const reachK = 4.5 + (best ? best.d : 0);
    for (let k = 0; k < GNX * GNZ; k++) {
      const x = gx(k % GNX),
        z = gz((k / GNX) | 0);
      if (Math.abs(x - b.x) > reachK || Math.abs(z - b.z) > reachK) continue;
      if (knoll[k] > 0) envS[k] -= (0.3 + sink(x, z)) * knoll[k] * sstep(0.3, 1.5, rise[k]);
    }
    reshaped.push({ b, fl, hgt, held, best, toNb, lobe, inside, reachK, tag: K.tag });
  }
  for (const S of seats)
    for (let o = S.from; o < S.to; o += STRIDE) {
      if (!live(o)) continue;
      if (o === S.from) {
        B[o + 14] = -0.1;
        B[o + 9] = 1.5;
        B[o + 4] *= 0.9;
        B[o + 5] *= 0.9;
      } else {
        B[o + 9] = 1.1;
        B[o + 14] = 0.35;
        B[o + 23] = 0.35;
        B[o + 13] = R(0.15, 0.4);
        B[o + 15] = 0.22;
        B[o + 12] = broken();
        B[o + 16] = 0.2;
        B[o + 1] -= 0.15;
        B[o + 25] = 0.08;
      }
      rebind(o);
    }
  const touched = (x, z) =>
    reshaped.some((K) => K.inside(x, z, 2.2)) || anchors.some((a) => Math.abs(x - a.x) < 4 && Math.abs(z - a.z) < 4);
  {
    const N = GNX * GNZ,
      only = new Uint8Array(N),
      wide = new Uint8Array(N),
      cols = [];
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    const grow = (x, z, rx, rz) => {
      x0 = Math.min(x0, x - rx);
      x1 = Math.max(x1, x + rx);
      z0 = Math.min(z0, z - rz);
      z1 = Math.max(z1, z + rz);
    };
    for (const K of reshaped) grow(K.b.x, K.b.z, Math.abs(K.b.rx) * 2.2 + 1, Math.abs(K.b.rz) * 2.2 + 1);
    for (const a of anchors) grow(a.x, a.z, 5, 5);
    for (let j = 0; j < GNZ; j++) {
      const z = gz(j);
      if (z < z0 || z > z1) continue;
      for (let i = 0; i < GNX; i++) {
        const x = gx(i);
        if (x < x0 || x > x1 || !touched(x, z)) continue;
        const k = j * GNX + i;
        only[k] = 1;
        cols.push(k);
        for (let b = Math.max(0, j - 2); b <= Math.min(GNZ - 1, j + 2); b++)
          for (let a = Math.max(0, i - 2); a <= Math.min(GNX - 1, i + 2); a++) wide[b * GNX + a] = 1;
      }
    }
    const nb = makeBed(envS, RE, sand, INSET, wide);
    for (let o = 0; o < n0; o += STRIDE)
      if (
        B[o + 18] === 0 &&
        bulky(o) &&
        solidK(o) &&
        (seatGap(B[o], B[o + 2]) < 8 || reshaped.some((K) => K.inside(B[o], B[o + 2], 4)))
      )
        bedAdd(nb, B, o, O, wide);
    W.consolidate(nb, only);
    for (let o = 0; o < n0; o += STRIDE)
      if (
        B[o + 18] === 1 &&
        bulky(o) &&
        solidK(o) &&
        (seatGap(B[o], B[o + 2]) < 8 || reshaped.some((K) => K.inside(B[o], B[o + 2], 4)))
      )
        bedAdd(nb, B, o, O, only);
    for (const k of cols) {
      for (let y = 0; y < VN; y++) {
        bed.F[k * VN + y] = nb.F[k * VN + y];
        bed.fill.F[k * VN + y] = nb.fill.F[k * VN + y];
      }
      bed.y0[k] = nb.y0[k];
      bed.hi[k] = nb.hi[k];
    }
    bed.shift = null;
  }
  for (let o = 0; o < n0; o += STRIDE) if (live(o) && solidK(o) && !bulky(o) && dist[gidx(B[o], B[o + 2])] < 20) bin(o);
  for (const K of reshaped) {
    const { b, fl, hgt, held, best, toNb, lobe } = K;
    const mark = (x, z, r) => {
      const m = Math.ceil(r / GSTEP);
      for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) used[gidx(x + i * GSTEP, z + j * GSTEP)] = 1;
    };
    const mound = (x, z, r, y, yaw, el = 1.3) => {
      const f = glook(sand, x, z);
      y = Math.min(y, roof(x, z, r * 0.8) - 0.25, collar(x, z, r));
      y = Math.min(y, f + Math.max(0, camD(x, f + 1.5, z) - 2.2) * 1.3);
      const up = y - f;
      if (up < 0.35) return false;
      const H = Math.min(up * 0.6, r * R(0.4, 0.65));
      add(
        MASS,
        x,
        y - H,
        z,
        r * el,
        r,
        yaw,
        H,
        up - H + 0.5,
        crisp({
          dome: R(0.2, 0.6),
          bevel: R(0.15, 0.35),
          taper: R(-0.2, 0.15),
          relief: 0.12,
          cement: 0.25,
          tag: U() < 0.6 ? K.tag : U(),
        }),
      );
      mark(x, z, r * el + 0.8);
      return true;
    };
    const crest = held.length ? Math.max(...held.map((a) => a.h)) : fl + hgt * 0.75;
    for (const a of held) {
      const r = a.r + 0.4;
      add(
        MASS,
        a.x,
        a.h - 0.4,
        a.z,
        r * 1.15,
        r,
        R(0, 6.28),
        0.36,
        a.h - fl + 0.2,
        crisp({ dome: 0.4, bevel: 0.3, taper: -0.25, cement: 0.2, tag: K.tag, tu: 0, tv: 0 }),
      );
      for (let i = 0; i < 6; i++) {
        const t = (i / 6) * 6.283 + R(-0.4, 0.4),
          q = R(0.45, 0.75),
          d = r + q * R(0.2, 0.8);
        mound(a.x + Math.cos(t) * d, a.z + Math.sin(t) * d, q, a.h - R(0.12, 0.6), t + R(-0.5, 0.5));
      }
    }
    mound(b.x, b.z, Math.min(b.rx, b.rz) * 0.6, crest - (held.length ? 0.6 : 0.2), toNb, 1.3);
    const nl = 6;
    for (let i = 0; i < nl; i++) {
      const t = toNb + (i / nl) * 6.283 + R(-0.35, 0.35),
        ox = Math.cos(t),
        oz = Math.sin(t),
        L = lobe(t);
      const rad = 1 / Math.hypot(ox / b.rx, oz / b.rz);
      let f = R(0.55, 0.75),
        y = crest - R(0.7, 1.3),
        r = R(0.7, 1.1);
      for (let s = 0; s < 3 && f < L + 0.3; s++) {
        const x = b.x + ox * rad * f + R(-0.2, 0.2),
          z = b.z + oz * rad * f + R(-0.2, 0.2);
        mound(x, z, r, y, t + R(-0.6, 0.6), R(1.1, 1.6));
        f += (r * R(0.8, 1.2)) / rad;
        y -= R(0.35, 0.8);
        r *= R(0.7, 0.95);
      }
    }
    if (best) {
      const ox = Math.cos(best.t),
        oz = Math.sin(best.t),
        d0 = Math.min(b.rx, b.rz) * 0.8,
        len = best.d + 0.8 - d0;
      for (let t = 0; t <= len; t += R(0.8, 1.2)) {
        const f = t / len,
          w = Math.sin(f * 3.1416),
          wob = R(-0.5, 0.5);
        const x = b.x + ox * (d0 + t) - oz * wob,
          z = b.z + oz * (d0 + t) + ox * wob;
        mound(x, z, R(1.0, 1.4), fl + mix(hgt * 0.65, hgt * 0.52, w) + R(-0.15, 0.25), best.t + R(-0.5, 0.5), 1.3);
        if (U() < 0.7) {
          const sd = U() < 0.5 ? -1 : 1,
            o2 = R(1.0, 1.6) * sd;
          mound(x - oz * o2, z + ox * o2, R(0.6, 0.9), fl + hgt * R(0.25, 0.4), R(0, 6.28));
        }
      }
    }
    const sites = exposed(
      bed,
      sand,
      (k) =>
        Math.abs(gx(k % GNX) - b.x) < K.reachK &&
        Math.abs(gz((k / GNX) | 0) - b.z) < K.reachK &&
        (K.inside(gx(k % GNX), gz((k / GNX) | 0), 2.2) || (used[k] && knoll[k] === 0 && rise[k] < 1)),
      false,
    );
    const ns = sites.length / 7,
      taken = [];
    let made = 0;
    for (let t = 0; t < ns * 0.6 && ns; t++) {
      const q = ((U() * ns) | 0) * 7,
        x = sites[q] + R(-0.2, 0.2),
        y = sites[q + 1],
        z = sites[q + 2] + R(-0.2, 0.2);
      const nx = sites[q + 3],
        ny = sites[q + 4],
        nz = sites[q + 5];
      if (y - glook(sand, x, z) < 0.5 || ny < -0.1) continue;
      const r = size(0.25, 0.8, 1.4);
      if (taken.some((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < (p[3] + r) * 0.7)) continue;
      const hl = Math.hypot(nx, nz) || 1,
        ox = nx / hl,
        oz = nz / hl,
        wall = 1 - sstep(0.4, 0.85, ny);
      const H = r * R(0.4, 0.7),
        e = r * R(0.55, 0.9);
      const cx = x + ox * (e - r) * wall,
        cz = z + oz * (e - r) * wall,
        cy = y + mix(e * 0.6 - H, -H * 0.3, wall);
      if (!free(cx, cy + H, cz, r)) continue;
      const tag = U() < 0.5 ? K.tag : U();
      if (wall > 0.5 && r > 0.4 && U() < 0.35)
        add(
          SHELF,
          cx,
          cy,
          cz,
          r * 1.1,
          r * 1.3,
          Math.atan2(oz, ox) + R(-0.4, 0.4),
          Math.max(0.09, r * 0.2),
          Math.max(0.2, r * 0.6),
          {
            ol: broken(),
            dome: R(-0.05, 0.08),
            taper: 0.5,
            bevel: 0.08,
            relief: 0.06,
            tu: R(-0.15, 0.05),
            tv: R(-0.1, 0.1),
            cement: 0.1,
            tag,
            rough: 0.8,
          },
        );
      else
        add(
          MASS,
          cx,
          cy,
          cz,
          r * R(1.0, 1.3),
          r * R(0.9, 1.4),
          Math.atan2(oz, ox) + R(-0.5, 0.5),
          H,
          r * 1.1,
          crisp({ taper: mix(0.3, 0.65, wall), lean: 0.3 * wall, cement: 0.14, tag }),
        );
      taken.push([x, y, z, r]);
      made++;
    }
    counts.outcrop = (counts.outcrop || 0) + made;
    for (let i = 0; i < 4 && ns; i++) {
      const q = ((U() * ns) | 0) * 7,
        x = sites[q],
        y = sites[q + 1],
        z = sites[q + 2];
      if (sites[q + 4] > 0.6 || seatGap(x, z) < 0.9 || y - fl < 0.8) continue;
      add(FISSURE, x, y, z, 0.4, 0.13, Math.atan2(sites[q + 5], sites[q + 3]) + R(-0.3, 0.3), R(0.4, 0.7), 0.5, {
        ol: broken(),
        tv: R(-0.5, 0.5),
        stage: 2,
      });
    }
    for (let k = 0; k < GNX * GNZ; k++) {
      const x = gx(k % GNX),
        z = gz((k / GNX) | 0);
      if (Math.abs(x - b.x) > K.reachK || Math.abs(z - b.z) > K.reachK || !used[k]) continue;
      const t = bedTop(bed, x, z);
      top[k] = t;
      if (t - sand[k] < 0.5) continue;
      for (let j = -4; j <= 4; j++)
        for (let i = -4; i <= 4; i++) {
          const kk = k + i + j * GNX,
            d = Math.hypot(i, j) * GSTEP;
          apron[kk] = Math.max(
            apron[kk],
            0.55 - d * 0.45 + noise.noise3(gx(kk % GNX) * 0.6, 3.3, gz((kk / GNX) | 0) * 0.6) * 0.25,
          );
        }
    }
    for (let i = 0; i < 110; i++) {
      const t = R(0, 6.28),
        d = R(2, 5.5),
        x = b.x + Math.cos(t) * d * 1.1,
        z = b.z + Math.sin(t) * d,
        ap = glook(apron, x, z),
        f = glook(sand, x, z);
      if (ap < -0.1 || bedTop(bed, x, z) > f + ap + 0.2 || U() < 0.5) continue;
      const r = R(0.13, 0.32);
      add(CLAST, x, f + Math.max(ap, 0.05) + r * 0.3, z, r * 1.3, r, R(0, 6.28), r * 0.55, r * 0.7, {
        ol: broken(),
        ol2: broken(),
        tu: R(-0.4, 0.4),
        tv: R(-0.4, 0.4),
        tag: 2 + R(0.2, 0.9),
        stage: 3,
        cement: 0.04,
        rough: 0.6,
        dome: 0.3,
        bevel: 0.25,
        taper: 0.2,
      });
    }
  }
  for (const S of seats) {
    const a = S.a;
    if (knoll[gidx(a.x, a.z)] > 0.3) continue;
    for (let i = 0; i < 26; i++) {
      const t = R(0, 6.28),
        ox = Math.cos(t),
        oz = Math.sin(t),
        y = a.h - R(0.3, 2.6),
        r = size(0.28, 0.65, 1.3);
      const s = probe(a.x, y, a.z, ox, 0, oz, 3.2, 0);
      if (s !== s) continue;
      const H = r * R(0.4, 0.6),
        e = r * R(0.5, 0.8),
        x = a.x + ox * (s + e - r),
        z = a.z + oz * (s + e - r);
      if (!free(x, y + H, z, r) || outM(x + ox * r, y, z + oz * r) > 0.8 || y < glook(sand, x, z) + 0.3) continue;
      add(
        MASS,
        x,
        y,
        z,
        r,
        r * R(1.0, 1.5),
        t + R(-0.4, 0.4),
        H,
        r * 1.1,
        crisp({ taper: R(0.55, 0.8), lean: 0.35, tag: U() < 0.5 ? S.tag : U() }),
      );
    }
  }
  const N1 = B.length;
  for (let o = 0; o < n0; o += STRIDE) {
    if (!live(o) || B[o + 3] !== SHELF) continue;
    const r = Math.max(B[o + 4], B[o + 5]);
    if (r < 1.1 || dist[gidx(B[o], B[o + 2])] > 12) continue;
    B[o + 25] = 0.06 + 0.06 * r;
    B[o + 27] = 1.0;
    const m = 1 + ((r * 1.5) | 0);
    for (let i = 0; i < m; i++) {
      const u = R(-0.6, 0.0) * B[o + 4],
        v = R(-0.75, 0.75) * B[o + 5],
        c = B[o + 6],
        s = B[o + 7];
      const x = B[o] + u * c - v * s,
        z = B[o + 2] + u * s + v * c;
      if (section(B, o, O, x, z, SEC) > 0.8) continue;
      const y = SEC[0] + SEC[1];
      if (grown(x, y + 0.25, z) < 0.08) continue;
      const q = size(0.25, 0.6, 1.3),
        H = q * R(0.45, 0.8);
      if (!free(x, y + H, z, q)) continue;
      add(
        U() < 0.3 ? THICKET : MASS,
        x,
        y - H * 0.2,
        z,
        q * 1.25,
        q,
        R(0, 6.28),
        H,
        q * 0.6,
        crisp({ dome: R(0.3, 0.8), bevel: R(0.2, 0.45), taper: 0.3, tag: U() < 0.5 ? B[o + 17] : U() }),
      );
    }
  }
  for (let o = 0; o < n0; o += STRIDE) {
    if (!live(o) || B[o + 3] !== MASS) continue;
    const r = Math.min(B[o + 4], B[o + 5]);
    if (r < 0.9 || dist[gidx(B[o], B[o + 2])] > 12 || knoll[gidx(B[o], B[o + 2])] > 0.3) continue;
    B[o + 25] = Math.max(B[o + 25], Math.min(0.16, 0.11 * r));
    if (B[o + 13] > 0.7) B[o + 13] *= 0.85;
    const m = Math.round(r * (U() < 0.6 ? 0 : 1.2));
    for (let i = 0; i < m; i++) {
      const t = R(0, 6.28),
        f = R(0.2, 0.95),
        u = Math.cos(t) * f * B[o + 4],
        v = Math.sin(t) * f * B[o + 5],
        c = B[o + 6],
        s = B[o + 7];
      const x = B[o] + u * c - v * s,
        z = B[o + 2] + u * s + v * c;
      section(B, o, O, x, z, SEC);
      const y = SEC[0] + SEC[1];
      if (grown(x, y + 0.3, z) < 0.12) continue;
      const q = size(0.25, 0.6, 1.4),
        H = q * R(0.45, 0.8);
      if (!free(x, y + H, z, q) || outM(x, y + H, z) > 1.1) continue;
      add(
        MASS,
        x,
        y - H * 0.25,
        z,
        q * 1.25,
        q,
        R(0, 6.28),
        H,
        q * 0.9,
        crisp({ dome: R(0.2, 0.7), bevel: R(0.15, 0.4), taper: 0.2, cement: 0.18, tag: U() < 0.6 ? B[o + 17] : U() }),
      );
    }
  }
  counts.overgrown = (B.length - N1) / STRIDE;
  const holds = [];
  counts.foothold = 0;
  for (let k = 0; k < GNX * GNZ; k++) {
    if (dist[k] > 17 || rise[k] < 0.8 || knoll[k] > 0.3 || U() > 0.15) continue;
    const x = gx(k % GNX),
      z = gz((k / GNX) | 0),
      [a, b] = slopeOf(face, x, z, 1.2),
      g = Math.hypot(a, b);
    if (g < 0.8) continue;
    const ox = -a / g,
      oz = -b / g,
      y0 = Math.max(sand[k] + 1.0, envS[k] + R(-1.2, 1.4));
    if (noise.noise3(x * 0.35, y0 * 0.35 + 80, z * 0.35) < -0.3) continue;
    const tag = U(),
      m = 2 + ((U() * 3) | 0);
    let lat = 0,
      y = y0;
    for (let i = 0; i < m; i++) {
      const px = x - oz * lat,
        pz = z + ox * lat,
        r = size(0.45, 0.85, 1.2),
        yy = y;
      lat += R(-1.0, 1.0);
      y += R(-0.8, 0.8);
      const t = probe(px, yy, pz, ox, 0, oz, 2.2, -2.0);
      if (t !== t) continue;
      const sx = px + ox * t,
        sz = pz + oz * t;
      if (holds.some((p) => Math.abs(p[1] - yy) < 0.8 && Math.hypot(p[0] - sx, p[2] - sz) < p[3] + r * 0.6)) continue;
      if (
        grown(sx + ox * 0.4, yy + 0.5, sz + oz * 0.4) < 0.15 ||
        grown(sx + ox * 0.5, yy + 1.0, sz + oz * 0.5) < 0.25 ||
        grown(sx - ox * 0.35, yy + 0.5, sz - oz * 0.35) > 0.15
      )
        continue;
      const e = r * R(0.75, 1.0),
        H = r * R(0.3, 0.45),
        cx = sx + ox * (e - r),
        cz = sz + oz * (e - r);
      if (
        !free(cx, yy + H, cz, r) ||
        outM(sx + ox * e, yy, sz + oz * e) > 1.0 ||
        camD(sx, yy, sz) < 4 ||
        seatGap(sx, sz) < 1.5
      )
        continue;
      add(
        MASS,
        cx,
        yy,
        cz,
        r,
        r * R(1.2, 1.7),
        Math.atan2(oz, ox) + R(-0.35, 0.35),
        H,
        r * R(1.0, 1.4),
        crisp({
          dome: R(0.1, 0.25),
          bevel: R(0.15, 0.3),
          taper: R(0.6, 0.85),
          lean: R(0.3, 0.5),
          tu: R(-0.15, -0.03),
          tv: R(-0.08, 0.08),
          cement: 0.12,
          tag,
        }),
      );
      holds.push([sx, yy, sz, r]);
      counts.foothold++;
    }
  }
  let w = 0;
  for (let o = 0; o < B.length; o += STRIDE)
    if (live(o)) {
      if (w !== o) for (let i = 0; i < STRIDE; i++) B[w + i] = B[o + i];
      w += STRIDE;
    }
  B.length = w;
  const spreadOut = new Float32Array(GNX * GNZ);
  for (const K of reshaped)
    for (let k = 0; k < spreadOut.length; k++) {
      const d = Math.hypot(gx(k % GNX) - K.b.x, gz((k / GNX) | 0) - K.b.z);
      if (d < K.reachK) spreadOut[k] = Math.max(spreadOut[k], 1 - sstep(K.reachK - 2, K.reachK, d));
    }
  return spreadOut;
}
