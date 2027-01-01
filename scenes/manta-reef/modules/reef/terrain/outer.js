import { makeRng } from '../../../engine/rng.js';
import { GNX, GNZ, clamp, mix, sstep, glook, blur } from './common.js';
import { slopeOf, gx, gz, gidx } from './spurs.js';
import { bedAt, bedAdd, bedTop } from './bed.js';
import { STRIDE, MASS, SHELF, FISSURE, addSkeleton, SEC, section } from './skeleton.js';

const PAVE = 0,
  LEDGE = 1,
  RIDGE = 2;

export function outerGrowth({ seed, B, O, site, face, top, groove, owner, seam, counts, outM, bed, spreadOut }) {
  const { sand, rise, dist, ceil, room, seatGap, knoll, spurs, inView } = site;
  const rng = makeRng(seed * 6151 + 977),
    R = rng.range,
    U = rng.next;
  const size = (r0, r1, skew = 1.5) => r0 * Math.pow(r1 / r0, Math.pow(U(), skew));
  const lobed = () => (U() * 12) | 0,
    broken = () => 12 + ((U() * 6) | 0);
  const N = GNX * GNZ;
  const seen = new Float32Array(N);
  for (let j = 0; j < GNZ; j += 3)
    for (let i = 0; i < GNX; i += 3) {
      const v = inView(gx(i), gz(j), 1) ? 1 : 0;
      for (let b = j; b < Math.min(GNZ, j + 3); b++)
        for (let a = i; a < Math.min(GNX, i + 3); a++) seen[b * GNX + a] = v;
    }
  const seenS = blur(seen, GNX, GNZ, 4, 2);
  const reachK = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const d0 = mix(6, 13, seenS[k]);
    reachK[k] = sstep(d0, d0 + 5, dist[k]) * (1 - knoll[k]) * (1 - spreadOut[k]);
  }
  const ok = (k) => reachK[k] > 0.5 && seatGap(gx(k % GNX), gz((k / GNX) | 0)) > 2.5;
  const habit = [];
  for (const s of spurs) {
    let nb = -1,
      nd = 1e9;
    for (let i = 0; i < habit.length; i++) {
      const d = Math.hypot(spurs[i].cx - s.cx, spurs[i].cz - s.cz);
      if (d < nd) {
        nd = d;
        nb = i;
      }
    }
    let h = [PAVE, RIDGE, RIDGE, LEDGE, 3, PAVE][(U() * 6) | 0];
    if (nb >= 0 && habit[nb] === h && h >= 1 && U() < 0.5) h = PAVE;
    habit.push(h);
  }
  const axisOf = spurs.map((s) => {
    const a = s.spine[0],
      b = s.spine[s.spine.length - 1];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  });
  const rebind = (o) => {
    B[o + 19] = Math.max(B[o + 4], B[o + 5]) * 1.3 * (1 - Math.min(0, B[o + 14])) + Math.abs(B[o + 23]) * B[o + 4];
  };
  const turn = (o, a) => {
    B[o + 6] = Math.cos(a);
    B[o + 7] = Math.sin(a);
  };
  const add = (kind, x, y, z, ru, rv, yaw, H, D, o) => {
    const at = addSkeleton(B, kind, x, y, z, ru, rv, yaw, H, D, { stage: 1, ...o });
    if (kind !== FISSURE) bedAdd(bed, B, at, O);
    return at;
  };
  const fits = (x, y, z) => y < glook(ceil, x, z) - 0.15 && outM(x, y, z) < 1.1;
  const outward = (x, z) => {
    const [a, b] = slopeOf(face, x, z, 1.2),
      g = Math.hypot(a, b);
    if (g < 0.05) {
      const t = R(0, 6.28);
      return [Math.cos(t), Math.sin(t), 0];
    }
    return [-a / g, -b / g, g];
  };
  const probe = (x, y, z, ox, oz, from, to) => {
    let t = from;
    for (let it = 0; it < 16 && t > to; it++) {
      const d = bedAt(bed, x + ox * t, y, z + oz * t);
      if (d < 0.05) return it ? t : NaN;
      t -= clamp(d, 0.08, 0.6);
    }
    return NaN;
  };
  const n0 = B.length;
  let shaped = 0,
    grown = 0,
    seams = 0;
  for (let o = 0; o < n0; o += STRIDE) {
    if (B[o + 3] !== MASS || B[o + 18] < 0) continue;
    const x = B[o],
      z = B[o + 2],
      k = gidx(x, z),
      sp = owner[k];
    if (sp < 0 || rise[k] < 0.3 || !ok(k)) continue;
    const r = Math.min(B[o + 4], B[o + 5]),
      H = B[o + 8],
      hb = U() < 0.85 ? habit[sp] : (U() * 4) | 0;
    const [ox, oz, g] = outward(x, z),
      wall = g > 0.7,
      out = Math.atan2(oz, ox);
    if (B[o + 18] === 0) {
      if (r > 0.9) {
        B[o + 25] = Math.max(B[o + 25], Math.min(0.24, r * 0.12));
      }
      continue;
    }
    shaped++;
    const edge = 1 - sstep(0.3, 1.3, seam[k]);
    B[o + 1] -= Math.min(0.5, H * 0.6) * edge * groove[k];
    if (hb === PAVE) {
      B[o + 1] -= Math.min(0.35, H * 0.4);
      B[o + 4] *= 1.2;
      B[o + 5] *= 1.2;
      B[o + 16] = Math.max(B[o + 16], 0.35);
    } else if (hb === LEDGE) {
      turn(o, (g > 0.25 ? out : axisOf[sp] + 1.57) + R(-0.3, 0.3));
      B[o + 4] = r * 1.05;
      B[o + 5] = r * R(1.4, 2.0);
      B[o + 8] = Math.min(H, r * 0.6);
      B[o + 1] += (H - B[o + 8]) * 0.8;
      B[o + 9] += (H - B[o + 8]) * 0.5;
      B[o + 13] = R(0.1, 0.3);
      B[o + 15] = R(0.12, 0.22);
      B[o + 14] = Math.max(B[o + 14], R(0.45, 0.75));
      B[o + 23] = wall ? Math.max(B[o + 23], 0.35) : 0;
    } else if (hb === RIDGE) {
      const a = axisOf[sp] + R(-0.3, 0.3),
        [sa, sb] = slopeOf(face, x, z, 1.2);
      turn(o, a);
      B[o + 4] = r * R(1.6, 2.2);
      B[o + 5] = r * 0.9;
      B[o + 10] = clamp(sa * Math.cos(a) + sb * Math.sin(a), -1, 1) * 0.35;
      B[o + 11] = 0;
      B[o + 23] = 0;
      B[o + 13] = R(0.3, 0.55);
      B[o + 16] = Math.max(B[o + 16], 0.35);
      B[o + 14] = Math.min(B[o + 14], 0.25);
      B[o + 25] = Math.max(B[o + 25], r * 0.12);
    } else {
      const s = U() < 0.35 ? R(1.05, 1.25) : R(0.7, 0.95);
      B[o + 8] = Math.min(Math.max(H, r * 1.1), H * s);
      if (s > 1) {
        B[o + 4] *= 1.15;
        B[o + 5] *= 1.15;
      }
      B[o + 12] = broken();
      B[o + 13] = R(0.15, 0.45);
      B[o + 15] = R(0.15, 0.3);
      const t = R(0, 6.283);
      B[o + 20] = Math.cos(t) * 0.8;
      B[o + 21] = Math.sin(t) * 0.8;
      B[o + 22] = R(0.5, 0.8);
    }
    rebind(o);
  }
  for (let o = 0; o < n0; o += STRIDE) {
    const kind = B[o + 3];
    if ((kind !== MASS && kind !== SHELF) || B[o + 18] < 0) continue;
    const r = Math.max(B[o + 4], B[o + 5]);
    if (r < 1.1) continue;
    const k = gidx(B[o], B[o + 2]);
    if (dist[k] > 40 || !ok(k)) continue;
    const c = B[o + 6],
      s = B[o + 7],
      coarse = dist[k] > 25;
    for (let i = 0, m = Math.round(r * (U() < 0.4 ? 0 : 0.7)); i < m; i++) {
      const t = R(0, 6.28),
        f = R(0.2, 0.85),
        u = Math.cos(t) * f * B[o + 4],
        v = Math.sin(t) * f * B[o + 5];
      const x = B[o] + u * c - v * s,
        z = B[o + 2] + u * s + v * c;
      if (section(B, o, O, x, z, SEC) > 0.9) continue;
      const y = SEC[0] + SEC[1];
      if (bedAt(bed, x, y + 0.4, z) < 0.2) continue;
      const q = coarse ? size(0.5, 1.0, 1.3) : size(0.35, 0.8, 1.3),
        H = q * R(0.4, 0.75);
      if (!fits(x, y + H, z)) continue;
      add(MASS, x, y - H * 0.25, z, q * R(1.1, 1.6), q, R(0, 6.28), H, q, {
        ol: U() < 0.6 ? broken() : lobed(),
        dome: R(0.15, 0.6),
        bevel: R(0.15, 0.35),
        taper: 0.2,
        cement: 0.22,
        tag: U() < 0.8 ? B[o + 17] : U(),
      });
      grown++;
    }
  }
  for (let t = 0; t < 8000; t++) {
    const k = (U() * N) | 0;
    if (dist[k] > 40 || rise[k] < 1.0 || room[k] < 1.0 || !ok(k)) continue;
    const x = gx(k % GNX),
      z = gz((k / GNX) | 0),
      [ox, oz, g] = outward(x, z);
    if (g < 0.6) continue;
    const y = Math.max(sand[k] + 1.0, top[k] - R(0.6, 2.5));
    const d = probe(x, y, z, ox, oz, 2.5, -2.0);
    if (d !== d) continue;
    const px = x + ox * d,
      pz = z + oz * d,
      coarse = dist[k] > 25,
      yaw = Math.atan2(oz, ox);
    const len = R(0.8, 1.6),
      w = Math.max(coarse ? 0.32 : 0.2, len * R(0.18, 0.28));
    const pick = U();
    if (pick < 0.12) {
      add(FISSURE, px, y, pz, len * 0.55, w, yaw + R(-0.3, 0.3), len, len, {
        ol: broken(),
        tv: R(-0.6, 0.6),
        stage: 2,
      });
      seams++;
    } else if (pick < 0.2) {
      add(FISSURE, px, y, pz, len * 0.5, len * 1.2, yaw, w, w, {
        ol: broken(),
        tu: R(-0.2, 0.2),
        tv: R(-0.25, 0.25),
        stage: 2,
      });
      seams++;
    } else {
      const side = (l, h) => bedAt(bed, px - oz * l + ox * 0.35, y + h, pz + ox * l + oz * 0.35);
      if (Math.min(side(0.8, 0), side(-0.8, 0), side(0, 0.7)) < 0.05) continue;
      const q = coarse ? size(0.6, 1.2, 1.2) : size(0.45, 1.0, 1.2),
        e = q * R(0.6, 0.9),
        H = q * R(0.3, 0.5);
      if (!fits(px + ox * e, y + H, pz + oz * e)) continue;
      add(MASS, px + ox * (e - q), y, pz + oz * (e - q), q, q * R(1.2, 1.8), yaw + R(-0.35, 0.35), H, q * 1.3, {
        ol: broken(),
        dome: R(0.1, 0.35),
        bevel: 0.2,
        taper: R(0.55, 0.85),
        lean: 0.4,
        tu: R(-0.15, 0),
        cement: 0.12,
        tag: U(),
      });
      grown++;
    }
  }
  for (let k = 0; k < N; k++) if (reachK[k] > 0) top[k] = bedTop(bed, gx(k % GNX), gz((k / GNX) | 0));
  Object.assign(counts, { outerShaped: shaped, outerGrown: grown, outerSeams: seams });
  const bedded = blur(
    Float32Array.from(owner, (sp) => (sp >= 0 && habit[sp] === LEDGE ? 0.8 : 0.35)),
    GNX,
    GNZ,
    2,
    1,
  );
  return Float32Array.from(reachK, (v, k) => v * bedded[k]);
}
