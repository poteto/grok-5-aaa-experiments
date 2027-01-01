import { Rng, noise, clamp, sat, mix, sstep, TAU } from '../corals/util.js';
import { Mesh } from '../corals/mesh.js';
import { PAT } from '../corals/species.js';
import { KINDS } from './kinds.js';
import { massif } from './massif.js';
import { crown } from '../cover-crown.js';
import { patch, shadePatch, patchMemo, newMemo } from './patch.js';
import { GIANT_HABIT } from '../grown/branch/giant.js';
import { Site, shell } from './frame.js';
import { companion, COMPANIONS } from './companion.js';

import { regrowGiant } from '../grown/index.js';
import { GROWN } from '../grown/config.js';
import { LW, packLook } from '../grown/looks.js';

const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

const OLD = [0.3, 0.17, 0.2, 0.14, 0.17, 0.12, 0.13, 0.5, 0.24, 0.32, 0.35, 0.2];
const skin = (M, pat, k = 1) => {
  M.mat = pat;
  M.uvs = k / OLD[pat];
};

const O = new Float64Array(8);
function put(M) {
  M.fade = q8(O[7]);
  return M.v(O[0], O[1], O[2], 0, 1, 0, 0, 0, O[3], O[4], O[5], O[6]);
}

function radial(M, na, nr, fn, { a0 = 0, a1 = TAU, pole = true, flip = false, mode = 0 } = {}) {
  const closed = a1 - a0 >= TAU - 1e-6,
    cols = closed ? na : na + 1,
    v0 = M.nv,
    i0 = M.ni;
  if (pole) {
    fn(0, 0, a0);
    put(M);
  }
  const st = M.nv,
    j0 = pole ? 1 : 0;
  for (let j = j0; j <= nr; j++)
    for (let i = 0; i < cols; i++) {
      fn(i, j, a0 + ((a1 - a0) * i) / na);
      put(M);
    }
  const id = (i, j) => (pole && j === 0 ? v0 : st + (j - j0) * cols + (closed ? i % na : i));
  if (!M.bare) {
    const js = Math.max(1, j0);
    M.reserve(0, na * ((pole ? 3 : 0) + 6 * Math.max(0, nr - js)));
    const I = M.I;
    let t = M.ni;
    for (let i = 0; i < na; i++) {
      const i1 = closed && i + 1 === na ? 0 : i + 1;
      if (pole) {
        const b = st + (1 - j0) * cols;
        I[t] = v0;
        I[t + 1] = b + (flip ? i : i1);
        I[t + 2] = b + (flip ? i1 : i);
        t += 3;
      }
      for (let j = js; j < nr; j++) {
        const r = st + (j - j0) * cols,
          a = r + i,
          b = r + i1,
          c = b + cols,
          d = a + cols;
        I[t] = a;
        I[t + 1] = flip ? c : b;
        I[t + 2] = flip ? b : c;
        I[t + 3] = a;
        I[t + 4] = flip ? d : c;
        I[t + 5] = flip ? c : d;
        t += 6;
      }
    }
    M.ni = t;
  }
  M.finish(v0, i0);
  for (let i = v0; i < M.nv; i++) M.H[i * 16 + 9] = mode << 13;
  M.fade = 0;
  return { v0, i0, id };
}
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= l;
  v[1] /= l;
  v[2] /= l;
  return v;
};
const rec = (res, c, r, a, ao = 1) => {
  res.recs.push(c[0], c[1], c[2], r, a[0], a[1], a[2], ao, c[0], c[1] - r * 0.6, c[2], r * 1.1);
  return Math.min(res.maxParts - 1, res.recs.length / 12 - 1);
};
const P5 = new Float64Array(5),
  along = (p, a, s) => [p[0] + a[0] * s, p[1] + a[1] * s, p[2] + a[2] * s];

function nib(M, x, y, z, dx, dy, dz, len, r, ao, tip, tone, edge) {
  let bx = dz,
    bz = -dx,
    bl = Math.hypot(bx, bz);
  if (bl < 0.1) {
    bx = 1;
    bz = 0;
    bl = 1;
  }
  bx /= bl;
  bz /= bl;
  const qx = dy * bz,
    qy = dz * bx - dx * bz,
    qz = -dy * bx;
  const v0 = M.nv;
  M.soft = r / 0.06;
  const pk = 4096 | 3300;
  M.fade = 100;
  for (let i = 0; i < 3; i++) {
    const an = i * 2.0944 + tone * 9,
      ca = Math.cos(an),
      sa = Math.sin(an);
    const ex = bx * ca + qx * sa,
      ey = qy * sa,
      ez = bz * ca + qz * sa;
    const w = M.v(
      x + ex * r,
      y + ey * r,
      z + ez * r,
      ex * 0.85 + dx * 0.5,
      ey * 0.85 + dy * 0.5,
      ez * 0.85 + dz * 0.5,
      0,
      0,
      ao,
      0,
      0,
      tone,
    );
    M.setQ(w, dx * 0.5, 1, dz * 0.5);
    M.H[w * 16 + 9] = pk - 600;
  }
  M.fade = q8(0.7 + 0.3 * edge);
  const t = M.v(x + dx * len, y + dy * len, z + dz * len, dx, dy, dz, 0, 0, Math.min(1, ao + 0.25), tip, 0, tone);
  M.setQ(t, dx * 0.5, 1, dz * 0.5);
  M.H[t * 16 + 9] = pk;
  M.tri(v0, v0 + 1, t);
  M.tri(v0 + 1, v0 + 2, t);
  M.tri(v0 + 2, v0, t);
  M.fade = 0;
  M.soft = 0;
}

function plate(M, S, rng, o) {
  if (S.rec)
    S.rec.push({ x: o.x, y: o.y, z: o.z, R: o.R, face: o.face, lean: o.lean, spread: o.spread, floor: o.floor });
  const { x: cx, y: cy, z: cz, R, face, lean, spread, floor, shade } = o;
  const e = clamp(S.d * 0.007, 0.05, 0.14),
    na = clamp(Math.round((TAU * R) / e / 4) * 4, 48, 128),
    nt = clamp(Math.round(R / (e * 1.3)), 7, 16),
    nl = 2,
    nu = 6;
  const lip = clamp(0.018 + R * 0.018, 0.026, 0.046),
    ph = rng.range(0, 90),
    fx = Math.cos(face),
    fz = Math.sin(face);
  const fr = [[0, 0, 0.7]],
    nf = rng.int(4, 6),
    ea = rng.range(0, TAU);
  for (let k = 0; k < nf; k++) {
    const a = ea + ((k + rng.sym(0.3)) / nf) * TAU,
      d = rng.range(0.38, 0.6);
    fr.push([Math.cos(a) * d, Math.sin(a) * d, rng.range(0.38, 0.58)]);
  }
  const wild = S.o.wild || 0,
    clefts = [],
    wr = new Rng(Math.floor(ph * 1000) + 17),
    long = face + 1.57 + wr.sym(0.7);
  if (wild) {
    fr[1] = [Math.cos(long) * 0.55, Math.sin(long) * 0.55, 0.62];
    fr[2] = [-Math.cos(long + 0.5) * 0.5, -Math.sin(long + 0.5) * 0.5, 0.5];
    for (let k = 0; k < 3; k++) clefts.push([wr.range(0, TAU), wr.range(0.16, 0.28) * wild, wr.range(0.16, 0.3)]);
  }
  const nlb = Math.round(8 + R * 6),
    rr = new Float32Array(na);
  for (let i = 0; i < na; i++) {
    const a = (i / na) * TAU,
      ca = Math.cos(a),
      sa = Math.sin(a);
    let r = 0.5;
    for (const q of fr) {
      const b = q[0] * ca + q[1] * sa,
        dd = b * b - (q[0] ** 2 + q[1] ** 2) + q[2] ** 2;
      if (dd > 0) r = Math.max(r, b + Math.sqrt(dd));
    }
    const w = ((((a / TAU) * nlb + 1.3 * noise(ca * 2 + ph, sa * 2, 7)) % 1) + 1) % 1;
    r *=
      (1 - 0.18 * (0.5 - 0.5 * Math.cos(2 * (a - face - 1.57)))) *
      (1 +
        0.12 * noise(ca * 3, sa * 3 + ph, 1) -
        (0.07 + 0.06 * noise(ca * 2, sa * 2, ph)) * (1 - Math.sqrt(Math.max(0, 1 - (2 * w - 1) ** 2))));
    for (const [ba, bd, bw] of clefts) {
      const da = Math.atan2(Math.sin(a - ba), Math.cos(a - ba));
      r *= 1 - bd * Math.exp(-((da / bw) ** 2));
    }
    if (wild) r *= 1 - 0.12 * wild * (0.5 - 0.5 * Math.cos(2 * (a - long)));
    r *= R;
    const lim = r;
    for (let f = 0.3; f <= 1.001; f += 0.1) {
      const s = lim * f,
        px = cx + ca * s,
        pz = cz + sa * s;
      if (S.gy(px, pz) > cy - (ca * fx + sa * fz) * s * lean + 0.12 || S.free(px, pz) < -0.2) {
        r = Math.max(0.35 * R, s);
        break;
      }
    }
    rr[i] = r;
  }
  const rAt = (a) => {
    let x = (a / TAU) * na;
    x -= Math.floor(x / na) * na;
    const i = Math.min(na - 1, x | 0);
    return rr[i] + (rr[(i + 1) % na] - rr[i]) * (x - i);
  };
  const dish = rng.range(-0.01, 0.07);
  const mid = (x, z, f) =>
    cy -
    (x * fx + z * fz) * lean +
    (x * fz - z * fx) * spread +
    dish * R * f * f +
    0.04 * R * noise(x * 0.9 + ph, z * 0.9, 1) * (0.4 + f) +
    0.05 * f * f * noise(x * 2.5, z * 2.5, ph) +
    (wild ? wild * 0.07 * R * f * noise((x / R) * 1.3 + ph, (z / R) * 1.3, 21) : 0);
  const fine = (x, z) => 0.4 * noise(x * 7 + ph, z * 7, 3) + 0.3 * noise(x * 1.2, z * 1.2, ph);
  const top = (x, z, f) => mid(x, z, f) + lip + 0.03 * (1 - f) * R + 0.018 * fine(x, z) * (1 - f * f);
  const deep = (S.o.deep || 0.25) * R,
    foot = wild ? clamp(R * 0.3, 0.18, 0.52) : clamp(R * 0.24, 0.14, 0.42),
    rx = floor[0] - cx,
    rz = floor[2] - cz;
  skin(M, PAT.TUFT, 1.5);
  const CSA = new Float64Array(na * 2),
    FT = new Float64Array(nt + 1);
  for (let i = 0; i < na; i++) {
    const a = 0 + ((TAU - 0) * i) / na;
    CSA[i] = Math.cos(a);
    CSA[na + i] = Math.sin(a);
  }
  for (let j = 0; j <= nt; j++) FT[j] = 1 - Math.pow(1 - j / nt, 1.5);
  radial(
    M,
    na,
    nt + nl + nu,
    (i, j, a) => {
      const ca = CSA[i],
        sa = CSA[na + i],
        r1 = rr[i];
      let x,
        y,
        z,
        ao,
        tip = 0,
        tone = 0.5,
        youth = 0;
      if (j <= nt) {
        const f = FT[j],
          r = (r1 - lip) * f;
        x = ca * r;
        z = sa * r;
        const k = fine(x, z);
        y = mid(x, z, f) + lip + 0.03 * (1 - f) * R + 0.018 * k * (1 - f * f);
        const dm = r1 - r,
          band = 0.1 + 0.07 * R + 0.04 * k;
        ao = (0.76 + 0.05 * k + 0.16 * sstep(band * 2, 0, dm)) * shade(cx + x, cz + z);
        youth = sat(1 - dm / 0.7);
        tip = 0.7 * sstep(band, lip, dm);
        tone = 0.5 + 0.15 * k;
      } else if (j <= nt + nl) {
        const t = (j - nt) / (nl + 1),
          an = t * Math.PI,
          r = r1 - lip + Math.sin(an) * lip;
        x = ca * r;
        z = sa * r;
        y = mid(x, z, 1) + Math.cos(an) * lip * 1.1;
        ao = mix(0.95, 0.75, t) * mix(1, shade(cx + x, cz + z), 0.6);
        tip = 0.75 * (1 - t * 0.6);
        youth = 1 - 0.3 * t;
        tone = 0.6;
      } else {
        const t = (j - nt - nl) / nu,
          w = Math.min(1, t / 0.7),
          v = sat((t - 0.7) / 0.3),
          r = mix(
            r1 - lip,
            foot * (1 + (wild ? 0.7 : 0.5) * v * v) * (wild ? 1 + 0.3 * noise(ca * 1.8 + ph, sa * 1.8, v * 2 + 3) : 1),
            w,
          );
        const ex = ca * r,
          ez = sa * r;
        x = ex + rx * (w * 0.6 + v * 0.4);
        z = ez + rz * (w * 0.6 + v * 0.4);
        const yu = mid(ex + rx * w * 0.6, ez + rz * w * 0.6, 1 - w) - lip - deep * Math.pow(w, 2.4);
        y = mix(yu, Math.min(floor[1], yu - 0.1), v);
        ao = mix(0.72, 0.5, sstep(0, 0.8, t));
        if (wild) {
          y -= 0.03 * R * Math.sin(w * Math.PI) * noise(ca * 3, sa * 3 + ph, 8);
          O[5] = 0.5 * sstep(0.6, 1, t);
        }
        youth = 0.7 * (1 - sstep(0, 0.2, t));
      }
      O[0] = cx + x;
      O[1] = y;
      O[2] = cz + z;
      O[3] = ao;
      O[4] = tip;
      if (!wild || j <= nt + nl) O[5] = 0;
      O[6] = tone;
      O[7] = youth;
    },
    { mode: 1 },
  );
  if (S.d < 18) {
    skin(M, PAT.SCALE, 0.8);
    M.canopy = 0.75;
    const sp = Math.max(0.04 + S.d * 0.003, Math.sqrt((Math.PI * R * R) / 1400)),
      br = sp * 0.36,
      n = Math.ceil((R * 1.3) / (sp * 0.866));
    let rmx = 0;
    for (let i = 0; i < na; i++) rmx = Math.max(rmx, rr[i]);
    const far2 = rmx * rmx * 1.000001 + 1e-12;
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const x = (i + (j & 1) * 0.5 + rng.sym(0.4)) * sp,
          z = (j * 0.866 + rng.sym(0.4)) * sp;
        if (x * x + z * z > far2) continue;
        const a = Math.atan2(z, x),
          r1 = rAt(a),
          r = Math.hypot(x, z),
          f = r / r1;
        if (f > 0.99) continue;
        const sh = shade(cx + x, cz + z);
        if (sh < 0.75) continue;
        const dm = r1 - r,
          edge = sstep(0.22, 0, dm),
          ln = 0.15 + 1.8 * edge;
        const d = norm([Math.cos(a) * ln + rng.sym(0.3), 1, Math.sin(a) * ln + rng.sym(0.3)]);
        nib(
          M,
          cx + x,
          top(x, z, f) - 0.008,
          cz + z,
          d[0],
          d[1],
          d[2],
          br * rng.range(1.6, 2.4) * (1 + 0.5 * edge),
          br * rng.range(0.8, 1.15),
          0.68 * sh,
          0.05 + 0.6 * edge,
          0.5,
          edge,
        );
      }
    M.canopy = 0;
  }
}

function shadeUnder(P, p) {
  const up = P.filter((q) => q.y > p.y + 0.15),
    n = up.length,
    T = new Float64Array(n * 4);
  up.forEach((q, i) => {
    T[i * 4] = q.x;
    T[i * 4 + 1] = q.z;
    T[i * 4 + 2] = q.R;
    T[i * 4 + 3] = (q.R * 1.2 * 1.000001) ** 2;
  });
  return (x, z) => {
    let s = 1;
    for (let i = 0; i < n * 4; i += 4) {
      const dx = x - T[i],
        dz = z - T[i + 1];
      if (dx * dx + dz * dz > T[i + 3]) continue;
      s = Math.min(s, mix(0.65, 1, sstep(0.75, 1.2, Math.hypot(dx, dz) / T[i + 2])));
    }
    return s;
  };
}

function tables(M, S, rng, res) {
  const gy = (x, z) => S.gy(x, z);
  let dx = 0,
    dz = 0;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU,
      d = clamp(S.p[1] - gy(S.p[0] + Math.cos(a) * 1.2, S.p[2] + Math.sin(a) * 1.2), -2, 2);
    dx += Math.cos(a) * d;
    dz += Math.sin(a) * d;
  }
  const face = Math.atan2(dz / 6 + S.n[2] + S.view[1] * 0.5, dx / 6 + S.n[0] + S.view[0] * 0.5),
    fx = Math.cos(face),
    fz = Math.sin(face);
  const R0 = Math.min(1.8, S.R * 0.8),
    P = [],
    turn = rng.chance(0.5) ? 1 : -1;
  const add = (x, z, R, yMax, exact) => {
    const g = gy(x, z);
    if (S.free(x, z) < 0.2) return false;
    const back = gy(x - fx * R * 0.6, z - fz * R * 0.6);
    let y = Math.max(g + 0.22 + R * 0.28, Math.min(back + 0.05, g + 0.9));
    if (exact !== undefined) y = exact;
    y = Math.min(y, yMax, S.ceil(x, z) - 0.12);
    if (y - g < 0.2 || y - g > 1.3) return false;
    if (P.some((q) => Math.hypot(q.x - x, q.z - z) < (q.R + R) * 0.85 && Math.abs(q.y - y) < 0.22)) return false;
    P.push({ x, y, z, R, g });
    return true;
  };
  for (let k = 0; k < 14 && !P.length; k++) {
    const a = k * 2.4,
      r = k ? S.R * 0.15 + k * 0.03 : 0;
    add(
      S.p[0] + fx * R0 * 0.25 + Math.cos(a) * r,
      S.p[2] + fz * R0 * 0.25 + Math.sin(a) * r,
      R0 * (k > 8 ? 0.8 : 1),
      1e9,
    );
  }
  if (!P.length) return;
  const L = P[0],
    n = 3,
    sizes = [0.66, 0.54, 0.44, 0.32],
    wild = S.o.wild || 0;
  for (let m = 0; m < n; m++)
    for (let k = 0; k < 24; k++) {
      const par = L,
        R = R0 * sizes[m] * rng.range(0.9, 1.1);
      const a = face + turn * ([1.3, -1.2, 0.2, 2.2][m] + rng.sym(0.3 + k * 0.1)),
        off = (par.R + R) * (k < 12 ? rng.range(0.5, 0.68) : rng.range(0.42, 0.55)),
        x = par.x + Math.cos(a) * off,
        z = par.z + Math.sin(a) * off;
      const g = gy(x, z),
        drop = 0.24 + R * 0.3 + rng.range(0, 0.12);
      const y =
        g < par.y - drop - 0.9 ? par.y - drop : Math.min(par.y - drop, Math.max(g + 0.2 + R * 0.3, par.y - drop - 0.4));
      if (y - g > (m ? 0.85 : 1.1) || (Math.cos(a - face) < -0.3 && g > y - 0.2)) continue;
      if (add(x, z, R, par.y - 0.22, y)) break;
    }
  const lean0 = rng.range(0.16, 0.19),
    lean = S.o.tilt || lean0,
    P0 = P.map((p) => ({ ...p }));
  if (S.o.lay) {
    P.length = 0;
    for (const [u, v, w, R, ru, rw, ln] of S.o.lay) {
      const x = P0[0].x + u,
        z = P0[0].z + w;
      P.push({
        x,
        y: P0[0].y + v,
        z,
        R,
        g: gy(x, z),
        ln,
        root: ru === undefined ? null : [P0[0].x + ru, P0[0].z + rw],
      });
    }
  } else if (S.o.lift) for (const p of P) p.y = Math.max(p.y, Math.min(p.y + S.o.lift, S.ceil(p.x, p.z) - 0.12));
  const L1 = P[0];
  if (wild && !S.o.lay)
    for (const p of P) {
      if (p.y - p.g < 0.75) continue;
      let best = null,
        bg = p.g + 0.25;
      for (let n = 0; n < 16; n++)
        for (const s of [0.4, 0.65]) {
          const an = (n / 16) * TAU,
            x = p.x + Math.cos(an) * p.R * s,
            z = p.z + Math.sin(an) * p.R * s,
            g = gy(x, z) - s * 0.3;
          if (g > bg && g < p.y + 0.3) {
            bg = g;
            best = [x, z];
          }
        }
      if (best) p.root = best;
    }
  P.forEach((p, k) => {
    M.col =
      S.col + rec(res, [mix(p.x, L1.x, 0.5), mix(p.y, L1.y, 0.5), mix(p.z, L1.z, 0.5)], p.R + S.R * 0.5, [0, 1, 0]);
    const rx = p.x - fx * p.R * 0.35,
      rz = p.z - fz * p.R * 0.35,
      tx = p.root ? p.root[0] : k ? mix(rx, L1.x, 0.2) : rx,
      tz = p.root ? p.root[1] : k ? mix(rz, L1.z, 0.2) : rz;
    const pf = face + (k ? rng.sym(0.6) : 0);
    const tv = S.o.dip || S.view,
      tf = S.o.tilt ? Math.atan2(tv[1] + 0.4 * Math.sin(pf), tv[0] + 0.4 * Math.cos(pf)) : pf;
    plate(M, S, rng, {
      x: p.x,
      y: p.y,
      z: p.z,
      R: p.R,
      face: tf,
      lean: lean * (k ? rng.range(0.8, 1.15) : 1) * (p.ln || 1),
      spread: rng.sym(0.03) * (wild ? 2 : 1),
      floor: [
        tx,
        p.root
          ? Math.max(Math.min(gy(tx, tz), p.y - 0.3) - 0.25, p.y - (S.o.deep ? 0.5 : 0.75))
          : Math.min(gy(tx, tz), p.y - 0.3) - 0.25,
        tz,
      ],
      shade: shadeUnder(P, p),
    });
    const q = P0[k];
    if (q) {
      const hh = q.y - q.g;
      res.colonies.push({
        base: [q.x, q.g, q.z],
        axis: [0, 1, 0],
        slabs: [
          [-0.05, hh - 0.1, 0.25],
          [hh - 0.1, hh + 0.15, q.R * 0.8],
        ],
        solid: 0.95,
      });
    }
    res.discs.push(
      p.x,
      p.y,
      p.z,
      p.R * 0.9,
      (S.o.tilt ? Math.cos(tf) : fx) * lean,
      (S.o.tilt ? Math.sin(tf) : fz) * lean,
    );
  });
  for (const q of P0.slice(P.length)) {
    const hh = q.y - q.g;
    res.colonies.push({
      base: [q.x, q.g, q.z],
      axis: [0, 1, 0],
      slabs: [
        [-0.05, hh - 0.1, 0.25],
        [hh - 0.1, hh + 0.15, q.R * 0.8],
      ],
      solid: 0.95,
    });
  }
  if (wild && S.o.bed) {
    const placed = [],
      k0 = rng.int(0, 5),
      a0 = rng.range(0, TAU),
      cap = res.maxParts - res.recs.length / 12;
    for (const [sp, u, v, r, h] of S.o.bed || []) {
      const x = P0[0].x + u,
        y = P0[0].y + v,
        A = norm([S.view[0] * 0.8, 1, S.view[1] * 0.8]);
      let z = P0[0].z + 1.5;
      while (z > P0[0].z - 2.5 && gy(x, z) < y) z -= 0.05;
      if (companion(M, S, res, sp, [x, y, z], A, r, h, S.seed + 977 + placed.length * 13, () => -0.05, null))
        placed.push([x, z, r]);
    }
    for (let q = 0; q < 160 && placed.length < cap; q++) {
      const p = P[q % P.length],
        [sp, r0, h0] = COMPANIONS[(k0 + placed.length) % COMPANIONS.length],
        r = r0 * rng.range(0.9, 1.3);
      const a = a0 + q * 2.4,
        d = p.R * (q < 60 ? rng.range(0.25, 0.7) : rng.range(0.5, 0.95)),
        x = p.x + Math.cos(a) * d,
        z = p.z + Math.sin(a) * d,
        g = gy(x, z);
      let h = h0 * 1.8;
      for (const o of P) {
        const dd = Math.hypot(o.x - x, o.z - z);
        if (dd < o.R + r * 0.6) h = Math.min(h, o.y - g - 0.08 - 0.25 * o.R * (1 - sat(dd / o.R)));
      }
      if (h < 0.18 || S.free(x, z) < 0.1 || placed.some((o) => Math.hypot(o[0] - x, o[1] - z) < (o[2] + r) * 0.7))
        continue;
      const gx = (gy(x + 0.3, z) - gy(x - 0.3, z)) / 0.6,
        gz = (gy(x, z + 0.3) - gy(x, z - 0.3)) / 0.6;
      if (Math.hypot(gx, gz) > 2.2) continue;
      const A = norm([-gx * 0.4, 1, -gz * 0.4]);
      if (
        companion(M, S, res, sp, [x, g - 0.04, z], A, r, h, S.seed + 31 * q + 7, (u, v, w) => (gy(u, w) - v) * A[1], [
          p.x,
          p.y + 0.2,
          p.z,
          p.R * 0.5,
          0.4,
        ])
      )
        placed.push([x, z, r]);
    }
  }
  res.H = L.y - L.g;
}

function solid(M, E, na, nr, attr, mode = 0, inset = 0) {
  return radial(
    M,
    na,
    nr,
    (i, j, a) => {
      const t = 0.6 * (j / nr) + 0.4 * Math.sin((j / nr) * 1.5708);
      E.point(a, t, P5, inset);
      O[0] = P5[0];
      O[1] = P5[1];
      O[2] = P5[2];
      O[3] = 1;
      O[4] = 0;
      O[5] = 0;
      O[6] = 0.5;
      O[7] = 0;
      attr(O, t, P5);
    },
    { mode },
  );
}
function block(E, res, solidK = 1, pad = 0) {
  const n = E.R > 1.6 ? 13 : 7;
  for (let k = 0; k < n; k++) {
    const a = (k / (n - 1)) * TAU + (n > 7 && k % 2 ? 0.4 : 0),
      t = !k ? 0 : n > 7 ? (k % 2 ? 0.4 : 0.65) : 0.55;
    E.point(a, t, P5);
    let N = E.normal(a, t);
    N = norm([N[0] + E.ax[0], N[1] + E.ax[1], N[2] + E.ax[2]]);
    const th = Math.max(0.1, P5[3]),
      p = along(P5, N, -th),
      r = E.R * (n > 7 ? 0.36 : 0.45);
    res.colonies.push({ base: p, axis: N, slabs: [[-0.4, th + pad, r]], solid: solidK });
    res.tint.push(p[0], p[1], p[2], r * 1.1, 0.3, 0.22, 0.14);
  }
}

const VIS = new Int16Array(4096);
for (let i = 0; i < 4096; i++) VIS[i] = Math.round(mix(i / 4095, 0.65, 0.25) * 4095);
function thicket(M, S, rng, res, E) {
  const bare = !!res.bare;
  const K = KINDS[S.kind],
    wild = S.o.wild || 0,
    ph = rng.range(0, 90),
    mid = along(E.top, E.ax, -E.H - E.R * 0.1),
    c = E.c,
    big = S.R >= 1.5;
  M.col = S.col + rec(res, mid, E.R * 1.15, E.ax);
  skin(M, PAT.TUFT, 1.1);
  if (K.below) {
    M.mat = PAT.NODULE;
    M.uvs = 3.3;
  }
  const v0 = M.nv;
  solid(
    M,
    E,
    big ? 48 : 32,
    big ? 16 : 10,
    (o, t, P) => {
      if (res.seatIn) {
        const q = res.seatIn(P[0], P[1], P[2], 0.3, 0.5);
        if (!q || q.arbor) o[5] = 0.45;
      }
      o[3] =
        K.core *
        (wild && K.fuse ? 1.15 : 1) *
        mix(1, K.fuse ? 0.95 : 0.8, t) *
        (1 + 0.2 * noise(P[0] * 6, P[1] * 6, P[2] * 6));
      if (K.below) o[5] = 0.7;
    },
    0,
    K.fuse ? 0.0 : 0.08,
  );
  let clone = 1 + rng.int(0, 5000);
  if (K.habit) while (Math.abs(((clone * 40503) % 89) / 88 - K.habit[0]) > 0.12) clone++;
  const pickSeed = (s) => {
    for (let q = 0; q < 20 && (K.habit || K.dense); q++, s += 7919) {
      const r = new Rng(s),
        h = r.next();
      if (K.habit ? h < 0.5 && r.chance(0.3) === K.habit[1] : h < 0.4) return s;
    }
    return s;
  };
  const area = Math.PI * E.R * E.R + E.R * E.H * 3,
    spc = Math.max(big ? K.spc : K.spc * 0.9, Math.sqrt(area / (res.maxParts - 10)));
  const seats = [],
    cand = big ? 2400 : 900,
    tmax = 0.88;
  const SP3 = new Float64Array(3 * 3400);
  let ns = 0;
  if (!big) {
    E.point(0, 0, P5);
    seats.push([0, 0, P5[0], P5[1], P5[2], P5[3], P5[4], 1]);
    SP3[0] = P5[0];
    SP3[1] = P5[1];
    SP3[2] = P5[2];
    ns = 3;
  }
  for (let q = 0; q < cand * (K.fuse ? 1.4 : 1.3); q++) {
    const late = q >= cand,
      a = rng.range(0, TAU),
      t = Math.sqrt(rng.next()) * tmax,
      lim = late ? spc * 0.83 : spc;
    E.point(a, t, P5);
    if (P5[3] < (K.fuse ? 0.1 : 0.16)) continue;
    let ok = true;
    const l2 = lim * lim,
      px = P5[0],
      py = P5[1],
      pz = P5[2];
    for (let m = 0; m < ns; m += 3) {
      const ex = SP3[m] - px,
        ey = SP3[m + 1] - py,
        ez = SP3[m + 2] - pz;
      if (ex * ex + ey * ey + ez * ez < l2) {
        ok = false;
        break;
      }
    }
    if (ok) {
      seats.push([a, t, px, py, pz, P5[3], P5[4], late ? 0.85 : 1]);
      SP3[ns] = px;
      SP3[ns + 1] = py;
      SP3[ns + 2] = pz;
      ns += 3;
    }
  }
  seats.sort((p, q) => q[7] - p[7] || p[1] - q[1]);
  const grown = [];
  let used = 1;
  const hs = big ? 1 : mix(0.8, 1, sstep(0.8, 1.5, S.R));
  for (const [a, t, x, y, z, th, room, sc] of seats) {
    if (used >= res.maxParts - (res.seatIn ? 6 : 0)) break;
    used++;
    const pr = spc * K.ov * sc * (wild ? rng.range(0.85, 1.15) : 1),
      p = [x, y, z],
      N = E.normal(a, t),
      rim = K.fuse && t > 0.62;
    const ox = x - E.top[0],
      oy = y - E.top[1],
      oz = z - E.top[2],
      od = ox * E.ax[0] + oy * E.ax[1] + oz * E.ax[2],
      out = norm([ox - E.ax[0] * od, oy - E.ax[1] * od, oz - E.ax[2] * od]);
    const jx = K.fuse ? rng.sym(0.18) : 0,
      jz = K.fuse ? rng.sym(0.18) : 0;
    const A = norm([
      N[0] * K.lean + jx + (rim ? out[0] * 0.25 : 0),
      Math.max(0, N[1]) * K.lean + (1 - K.lean) + 0.1,
      N[2] * K.lean + jz + (rim ? out[2] * 0.25 : 0),
    ]);
    const CA = norm([N[0], N[1] + 0.4, N[2]]),
      low = sstep(0.12, 0.7, th),
      sw = noise(x * 1.2 + ph, y * 1.2, z * 1.2);
    const h = clamp(
      K.h *
        hs *
        mix(0.8, 1, low) *
        (1 + K.swell * sw) *
        (wild ? mix(0.75, 1.6, sstep(-0.35, 0.4, noise(x * 0.8 + ph, y * 0.8, z * 0.8))) : 1),
      0.2,
      Math.max(0.25, room - th + (wild ? 0.4 : 0.25)),
    );
    const fall = sat((y - E.top[1] + E.R) / E.R),
      FA = norm([E.ax[0] * 0.6 + CA[0], E.ax[1] * 0.6 + CA[1], E.ax[2] * 0.6 + CA[2]]);
    const FR = Math.max(pr * 1.3, Math.min(1.6, E.R)),
      seat = along(p, FA, h * 0.4 - (fall - 0.6) * 0.5 * FR);
    M.col = S.col + rec(res, seat, FR, FA, mix(wild ? 0.95 : 0.85, 1.03, fall) * (1 + 0.1 * sw));
    const cs = Math.max(0.6, A[0] * N[0] + A[1] * N[1] + A[2] * N[2]),
      lw = K.fuse ? 0.7 : 0.5;
    const cr = res.seatIn ? res.seatIn(x, y, z, h, pr) : undefined;
    if (cr === null) continue;
    const o = patch(M, {
      regrow: res.regrow
        ? {
            giant: S.kind,
            t,
            ...res.regrow,
            ...(cr && cr.arbor ? { arbor: true, kin: cr.kin } : cr ? { kin: cr.kin } : null),
          }
        : null,
      sp: cr?.sp || K.grow,
      p: along(p, N, cr?.arbor ? -0.1 : -0.06),
      a: cr?.arbor ? norm([N[0] * 0.5, Math.max(0, N[1]) * 0.5 + 0.6, N[2] * 0.5]) : A,
      R: cr?.R || pr,
      seed: pickSeed(S.seed + used * 17),
      clone,
      dist: cr?.dist || Math.max(S.d - E.R * 0.5, K.lodD) * S.o.lk,
      life: K.life,
      light: norm([
        N[0] * lw + (rim ? out[0] * 0.6 : 0),
        N[1] * lw + (K.fuse ? (wild ? 0.4 + 0.5 * (1 - fall) : 0.4) : 0.6),
        N[2] * lw + (rim ? out[2] * 0.6 : 0),
      ]),
      hmax: cr ? cr.h : h,
      contact: () => (cr?.arbor ? 0.01 : 0.03),
      rad: rim
        ? (d) => pr * mix(1, 0.6, sstep(0.95, 1.3, E.across(x + d[0] * pr, y + d[1] * pr, z + d[2] * pr)))
        : null,
      ground: (gx, gy, gz) => clamp(-E.above(gx, gy, gz) / cs - 0.03, K.fuse ? -0.3 : -0.35, 0.35),
    });
    if (res.parts) res.parts[M.col - S.col] = o.kin || 0;
    grown.push(o);
    o.occ = [...along(p, A, h * 0.4), Math.max(pr * 0.85, h * 0.5), K.den];
    o.p = p;
    if (K.fuse && !cr?.arbor) {
      const H0 = Math.max(0.1, o.H || 0.2),
        F = M.F,
        cx = c[0],
        cy = c[1],
        cz = c[2],
        prr = pr * 1.1,
        far2 = prr * prr * 1.000001;
      const kf = H0 * K.fuse * (res.regrow?.fuse ?? 1) * (wild ? 0.75 : 1);
      const fc = E.f && E.f.c,
        same = fc && fc[0] === cx && fc[1] === cy && fc[2] === cz && E.acrossIn;
      for (let f = o.v0 * 8, e = M.nv * 8; f < e; f += 8) {
        const X = F[f],
          Y = F[f + 1],
          Z = F[f + 2],
          vx = X - cx,
          vy = Y - cy,
          vz = Z - cz,
          r = Math.hypot(vx, vy, vz);
        const ex = X - x,
          ey = Y - y,
          ez = Z - z;
        const q = ex * ex + ey * ey + ez * ez > far2 ? 1 : sat(Math.hypot(ex, ey, ez) / prr) ** 2,
          keep =
            t > 0.4 ? 1 - 0.8 * sstep(0.85, 1.1, same ? E.acrossIn(vx, vy, vz, r, 0.85, 1.1) : E.across(X, Y, Z)) : 1;
        const lift = kf * (q * 0.8 * keep - 0.22);
        F[f] += (vx / r) * lift;
        F[f + 1] += (vy / r) * lift;
        F[f + 2] += (vz / r) * lift;
      }
    }
    o.CA = CA;
  }
  if (!bare)
    for (const o of grown) {
      const CA = o.CA,
        q = o.occ,
        near = [];
      for (const n of grown) {
        if (n === o) continue;
        const m = n.occ,
          ex = m[0] - q[0],
          ey = m[1] - q[1],
          ez = m[2] - q[2],
          lim = m[3] * 3.5 + q[3] * 0.7 + 1e-6;
        if (ex * ex + ey * ey + ez * ez > lim * lim) continue;
        const dd = Math.max(m[3] * 0.5, Math.hypot(ex, ey, ez) - q[3] * 0.7);
        if (dd < m[3] * 3.5) near.push([dd / m[3], m]);
      }
      near.sort((u, v) => u[0] - v[0]);
      shadePatch(
        M,
        o,
        near.map((n) => n[1]),
        K.visK,
      );
      const U8 = M.U,
        S8 = M.S,
        H2 = M.H,
        tipK = K.tipK,
        a0 = CA[0],
        a1 = CA[1],
        a2 = CA[2];
      for (let i = o.v0; i < o.v1; i++) {
        const b = i * 32;
        U8[b + 21] *= tipK;
        if (S8[b + 15] <= 0) continue;
        let wx = (S8[b + 24] / 127) * 0.7 + a0,
          wy = (S8[b + 25] / 127) * 0.7 + a1 + 0.1,
          wz = (S8[b + 26] / 127) * 0.7 + a2;
        const l = Math.hypot(wx, wy, wz) || 1;
        wx /= l;
        wy /= l;
        wz /= l;
        M.setQ(i, wx, wy, wz);
        if (S8[b + 15] < 90) S8[b + 15] = 90;
        const pk = H2[i * 16 + 9];
        if (pk & 4096) H2[i * 16 + 9] = (pk & ~4095) | VIS[pk & 4095];
      }
    }
  if (K.flare) {
    const F = M.F,
      ax = E.ax,
      span = Math.min(0.45, 0.2 * E.R) * K.flare * (wild ? 1.4 : 1),
      inner = E.innerThan ? E.innerThan(0.55) : null;
    for (let i = v0; i < M.nv; i++) {
      const f = i * 8,
        X = F[f],
        Y = F[f + 1],
        Z = F[f + 2];
      if (inner && inner(X, Y, Z)) continue;
      const fr = E.across(X, Y, Z);
      if (fr < 0.55) continue;
      const up = E.lift(X, Y, Z);
      if (up <= 0) continue;
      const dx = X - c[0],
        dy = Y - c[1],
        dz = Z - c[2],
        d = dx * ax[0] + dy * ax[1] + dz * ax[2];
      const ux = dx - ax[0] * d,
        uy = dy - ax[1] * d,
        uz = dz - ax[2] * d;
      const l = Math.hypot(ux, uy, uz) || 1;
      const k =
        (span *
          sstep(0.55, 1.0, fr) *
          sstep(0.05, 0.45, up) *
          (wild
            ? 1.6 * sstep(-0.1, 0.5, noise(X * 0.9 + ph, Y * 0.9, Z * 0.9))
            : 1 + 0.6 * noise(X * 1.5 + ph, Y * 1.5, Z * 1.5))) /
        l;
      F[f] += ux * k;
      F[f + 1] += uy * k + 0.15 * k * l;
      F[f + 2] += uz * k;
    }
  }
  block(E, res, 0.85, K.h * 0.6);
  res.H = E.H + K.h * 0.6;
}

export const TOOLS = {
  skin,
  O,
  put,
  radial,
  norm,
  rec,
  along,
  nib,
  plate,
  tables,
  solid,
  block,
  thicket,
  patch,
  shadePatch,
  companion,
  COMPANIONS,
};

function run(G, stock, bare = false) {
  const M = new Mesh(1 << 14),
    S = new Site(G),
    rng = new Rng(G.seed),
    K = KINDS[G.kind];
  const res = { recs: [], colonies: [], tint: [], discs: [], H: 0, maxParts: K.parts };
  if (bare) res.bare = true;
  const E = K.env
    ? shell(
        G.F,
        rng,
        G.o.wild
          ? { ...K.env, wild: G.o.wild, rim: 0.3, level: (K.env.level || 0) * 1.3, hmax: K.env.hmax * 1.15 }
          : K.env,
      )
    : null;
  if (stock) {
    res.regrow = {};
    res.look = (part, l) => {
      res.looks ||= new Float32Array(K.parts * LW);
      packLook(res.looks, part, l);
    };
    if (!regrowGiant(M, S, rng, res, E, { ...stock, tools: TOOLS, K })) return null;
  } else {
    S.rec = res.plates = [];
    if (K.crown)
      res.look = (part, l) => {
        res.looks ||= new Float32Array(K.parts * LW);
        packLook(res.looks, part, l);
      };
    (K.crown ? crown : K.massif ? massif : K.grow ? thicket : tables)(M, S, rng, res, E);
  }
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let i = 0, e = M.nv * 8, F = M.F; i < e; i += 8) {
    const x = F[i],
      y = F[i + 1],
      z = F[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const b = [x0, y0, z0, x1, y1, z1];
  if (!M.nv) b.fill(0);
  if (bare) return { b, i: M.I.subarray(0, 0) };
  const nrec = Math.min(res.maxParts, res.recs.length / 12);
  return {
    ...M.pack(),
    info: new Float32Array(6),
    ms: { giant: 0 },
    recs: new Float32Array(res.recs),
    nrec,
    colonies: res.colonies,
    tint: res.tint,
    H: res.H,
    b,
    f: E && E.f,
    discs: res.discs,
    partSp: res.partSp,
    parts: res.parts,
    mixed: res.mixed,
    plates: res.plates,
    looks: res.looks,
    foot: res.foot,
  };
}

export function growGiant(G, boxOnly = false) {
  const t0 = performance.now();
  const K = KINDS[G.kind];
  const again = GROWN.on && !K.massif;
  const shared = again && K.env && K.grow && !K.crown && GROWN.branch && GROWN.pickGiant[G.kind] !== 'stock';
  const bare = shared && boxOnly;
  const memo = shared && !(GIANT_HABIT.on && K.fuse && G.o.seen < GIANT_HABIT.reach) ? newMemo(bare) : null;
  patchMemo(memo);
  const old = run(G, null, bare);
  let out = old;
  if (again) {
    if (memo) memo.rec = false;
    const neu = run(G, {
      plates: old.plates,
      b: old.b,
      H: old.H,
      tris: old.i.length / 3,
      recs: old.recs,
      nrec: old.nrec,
      discs: old.discs,
      colonies: old.colonies,
      mesh: old,
    });
    if (neu) {
      out = neu;
      out.keep = { v: old.v, i: old.i, b: old.b, f: old.f, discs: old.discs, colonies: old.colonies };
      out.colonies = old.colonies;
    }
  }
  patchMemo(null);
  out.ms.giant = performance.now() - t0;
  return out;
}
