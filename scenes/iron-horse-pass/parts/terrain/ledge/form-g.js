//
//
//
//
//
import { clamp, sat, mix, ss, hash, rand, noise, blur, norm, JOINTS } from './kit.js';
import { coarseField } from '../range/rutil.js';
import * as VG from '../../../world/geo/vast.js';
import { slabFrame, dressSlabs } from './form-g-slab.js';

export const FORMG = { seed: 5, bold: 1, talus: 1, reach: 1, mass: 26, slab: 1 };

//
export function bentStations(site) {
  const C = VG.CROSSING || {},
    Q = C.works || {},
    X0 = Q.s0 ?? site.cross.s0,
    X1 = Q.s1 ?? site.cross.s1,
    [T0, T1] = Q.span || site.cross.span;
  const TL = 6.8,
    bay = 15 * 0.3048,
    out = [];
  for (const [end, edge] of [
    [X0, T0],
    [X1, T1],
  ]) {
    const dir = Math.sign(edge - end),
      back = edge - dir * TL,
      len = Math.abs(back - end),
      n = Math.max(1, Math.round(len / bay));
    for (let i = 1; i < n; i++) out.push({ s: end + (dir * len * i) / n, half: 0.8, tower: 0 });
    out.push({ s: edge - (dir * TL) / 2, half: TL / 2 + 1.2, tower: 1 });
  }
  return { list: out, batter: Q.batterFixed || 0.18 };
}

function relief(site, A, r) {
  const { nx, nz, cell } = site,
    st = 8,
    cx = Math.ceil(nx / st),
    cz = Math.ceil(nz / st),
    n = Math.round(r / (st * cell));
  const lo = new Float32Array(cx * cz),
    hi = new Float32Array(cx * cz),
    l2 = new Float32Array(cx * cz),
    h2 = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++)
      lo[j * cx + i] = hi[j * cx + i] = A[Math.min(nz - 1, j * st + 4) * nx + Math.min(nx - 1, i * st + 4)];
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      let a = 1e9,
        b = -1e9;
      for (let d = -n; d <= n; d++) {
        const c = j * cx + clamp(i + d, 0, cx - 1);
        a = Math.min(a, lo[c]);
        b = Math.max(b, hi[c]);
      }
      l2[j * cx + i] = a;
      h2[j * cx + i] = b;
    }
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      let a = 1e9,
        b = -1e9;
      for (let d = -n; d <= n; d++) {
        const c = clamp(j + d, 0, cz - 1) * cx + i;
        a = Math.min(a, l2[c]);
        b = Math.max(b, h2[c]);
      }
      lo[j * cx + i] = a;
      hi[j * cx + i] = b;
    }
  const up = (A) => {
    A = blur(A, cx, cz, 2, 1);
    return coarseField(nx, nz, 8, (i, j) => A[Math.min(cz - 1, (j / 8) | 0) * cx + Math.min(cx - 1, (i / 8) | 0)]);
  };
  return [up(lo), up(hi)];
}

export function buildForm(site, opt = {}) {
  const K = { ...FORMG, ...opt },
    R = rand(K.seed),
    { nx, nz, N, cell, H0, H4, H12 } = site,
    at = site.at;
  const n1 = noise(K.seed * 13 + 1),
    n2 = noise(K.seed * 13 + 2);
  const F = () => new Float32Array(N);
  const H = Float32Array.from(H0),
    cov = F(),
    rock = F(),
    scree = F(),
    turf = F(),
    trees = F().fill(1),
    fresh = F(),
    dmg = F(),
    flow = F(),
    id = F(),
    tone = F().fill(0.5);
  const [LO, HI] = relief(site, H4, 16);
  const [sp0, sp1] = site.cross.span,
    sm = (sp0 + sp1) / 2;
  //
  const want = coarseField(nx, nz, 4, (i, j) => {
    const k = j * nx + i,
      x = site.X(i),
      z = site.Z(j),
      l = site.Lat[k],
      al = Math.abs(l),
      s = site.S[k],
      hw = site.halfAt(s),
      ds = s - sm;
    const r = HI[k] - LO[k],
      wob = n1.n2(x / 40, z / 40) * 12 + n2.n2(x / 15, z / 15) * 4;
    const along = 1 - ss(62, 85, ds + wob);
    const far = (l > 0 ? mix(55, 22, ss(35, 80, ds)) : 14) * K.reach;
    const deck = (1 - ss(hw + far * 0.55, hw + far, al + wob)) * along;
    const slot =
      (1 - ss(ds < 0 && l < 0 ? 14 : 24, ds < 0 && l < 0 ? 28 : 40, site.E[k] + wob * 0.6)) *
      (l > 0 ? 1 - ss(40, 65, l + wob) : 1 - ss(30, 55, -l + wob));
    return (
      Math.max(deck * ss(4, 10, r), slot * ss(8, 16, r), site.Hold[k] * along) *
      (1 - ss(195, 210, Math.max(Math.abs(x), Math.abs(z))))
    );
  });
  const free = F(),
    dom = F();
  for (let k = 0; k < N; k++) {
    const above = H0[k] - site.WY[k] + 20 * ss(8, 25, site.E[k]);
    const w = want[k] * ss(0.1, 0.5, site.Allow[k]);
    want[k] = w;
    cov[k] = w > 0.5 && above > 0.3 && site.E[k] > -1 ? 1 : 0;
    free[k] = (1 - ss(0.0, 0.3, site.Hold[k])) * ss(0.3, 1, site.Allow[k]);
  }
  const wantB = blur(want, nx, nz, 8, 2),
    freeB = blur(free, nx, nz, 4, 2);
  //
  const ja = Math.atan2(JOINTS[0].n[2], JOINTS[0].n[0]),
    ca = Math.cos(ja),
    sa = Math.sin(ja);
  let bx0 = 1e9,
    bx1 = -1e9,
    bz0 = 1e9,
    bz1 = -1e9;
  for (let j = 0; j < nz; j += 4)
    for (let i = 0; i < nx; i += 4)
      if (wantB[j * nx + i] > 0.05) {
        const x = site.X(i),
          z = site.Z(j);
        bx0 = Math.min(bx0, x);
        bx1 = Math.max(bx1, x);
        bz0 = Math.min(bz0, z);
        bz1 = Math.max(bz1, z);
      }
  if (bx1 < bx0) {
    bx0 = bx1 = site.x0 + 10;
    bz0 = bz1 = site.z0 + 10;
  }
  const seeds = [];
  //
  for (const [s, l, r, kind] of [
    [sp0 - 9, 14, 22, 0],
    [sp0 - 25, 12.5, 16, 2],
    [sp0 - 39, 12, 18, 0],
    [sp1 + 8, 20, 22, 0],
    [sp1 + 24, 28, 16, 2],
    [sp1 + 40, 32, 20, 0],
  ]) {
    const p = site.trackXZ(s, l);
    seeds.push({ x: p[0], z: p[2], r, fix: kind });
  }
  for (let t = 0; t < 1500; t++) {
    const x = mix(bx0 - 10, bx1 + 10, R()),
      z = mix(bz0 - 10, bz1 + 10, R());
    if (at(site.E, x, z) < 2 || at(wantB, x, z) < 0.02) continue;
    const r = K.mass * (0.6 + 1.0 * R() * R());
    if (seeds.some((s) => Math.hypot(s.x - x, s.z - z) < 0.5 * (s.r + r))) continue;
    seeds.push({ x, z, r });
  }
  if (!seeds.length) seeds.push({ x: bx0, z: bz0, r: 20 });
  //
  seeds.forEach((s, i) => {
    const g = site.grad(H12, s.x, s.z, 8),
      gl = Math.hypot(g[0], g[1]) || 1e-3,
      k = site.k(s.x, s.z);
    Object.assign(s, {
      h: at(H4, s.x, s.z),
      gx: g[0],
      gz: g[1],
      sl: gl,
      ox: -g[0] / gl,
      oz: -g[1] / gl,
      rel: HI[k] - LO[k],
      tone: R(),
      id: R(),
      fresh: 0,
      el: 0.65 + 0.5 * R(),
    });
    let nbB = 0,
      nbR = 0;
    for (let j = 0; j < i; j++) {
      const o = seeds[j];
      if (Math.hypot(o.x - s.x, o.z - s.z) < (o.r + s.r) * 0.75) {
        if (o.kind === 0) nbB++;
        if (o.kind === 2) nbR++;
      }
    }
    const q = R() + 0.25 * nbB - 0.25 * nbR;
    s.kind = s.fix ?? (q < 0.5 ? 0 : q < 0.78 ? 1 : 2); //
    s.push = (s.kind === 0 ? 2.5 + 3 * R() : s.kind === 1 ? (R() - 0.5) * 2 : -3 - 3 * R()) * K.bold;
    s.lift = (s.kind === 0 ? 1.5 + 3 * R() : s.kind === 1 ? (R() - 0.5) * 2 : -2 - 2 * R()) * K.bold;
    s.flat = s.kind === 0 ? 0.45 + 0.2 * R() : 0.85;
    s.dmg = s.kind === 1 ? 0.1 + 0.2 * R() : s.kind === 0 ? 0.3 + 0.25 * R() : 0.7 + 0.3 * R();
    s.hang = s.kind === 0 && R() < 0.65 ? 1.5 + 2 * R() : 0;
    //
    if (i === 2) {
      s.push = 0.5;
      s.lift = 0;
      s.hang = 0;
      s.flat = 0.8;
    }
    if (i === 1) {
      s.push = -1.5;
      s.lift = -1.5;
      s.dmg = 0.6;
    }
    if (i === 0) {
      s.push = 3.5;
      s.lift = 2.5;
      s.dmg = 0.3;
    }
  });
  const st = 2,
    mx = Math.ceil(nx / st),
    mz = Math.ceil(nz / st),
    ns = seeds.length;
  const m1 = new Int16Array(mx * mz),
    m2 = new Int16Array(mx * mz),
    md = new Float32Array(mx * mz).fill(99);
  for (let j = 0; j < mz; j++) {
    const z = site.z0 + j * st * cell;
    if (z < bz0 - 12 || z > bz1 + 12) continue;
    const row = [];
    for (let s = 0; s < ns; s++) if (Math.abs(seeds[s].z - z) < 80) row.push(s);
    for (let i = 0; i < mx; i++) {
      const x = site.x0 + i * st * cell;
      if (x < bx0 - 12 || x > bx1 + 12 || wantB[j * st * nx + i * st] < 0.01) continue;
      const wx = x + 4 * n2.n2(x / 21, z / 21),
        wz = z + 4 * n1.n2(x / 21 + 7, z / 21),
        c = j * mx + i;
      let b1 = 1e9,
        b2 = 1e9;
      for (const s of row) {
        const S = seeds[s],
          dx = wx - S.x,
          dz = wz - S.z;
        if (dx > 80 || dx < -80) continue;
        const u = Math.abs(dx * ca + dz * sa),
          v = Math.abs(dz * ca - dx * sa) * S.el,
          d = 0.5 * Math.sqrt(u * u + v * v) + 0.6 * Math.max(u, v) - S.r * 0.5;
        if (d < b1) {
          b2 = b1;
          m2[c] = m1[c];
          b1 = d;
          m1[c] = s;
        } else if (d < b2) {
          b2 = d;
          m2[c] = s;
        }
      }
      md[c] = (b2 - b1) * 0.5;
    }
  }
  const gc = new Map();
  const gullyOf = (a, b) => {
    if (a > b) [a, b] = [b, a];
    const key = a * 4096 + b;
    let g = gc.get(key);
    if (g !== undefined) return g;
    const A = seeds[a],
      B = seeds[b],
      h = hash(a, b, K.seed),
      dx = B.x - A.x,
      dz = B.z - A.z,
      l = Math.hypot(dx, dz) || 1;
    g = a !== b && h < 0.6 && Math.abs((dx * A.ox + dz * A.oz) / l) < 0.65 ? 0.6 + 0.6 * h : 0;
    gc.set(key, g);
    return g;
  };
  //
  //
  const merit = (s) => {
    const k = site.k(s.x, s.z),
      ds = site.S[k] - sp0,
      l = site.Lat[k],
      up = s.h - site.WY[k];
    return (
      s.rel * (0.6 + 0.5 * s.id) -
      0.3 * Math.abs(site.S[k] - sm) +
      (s.kind === 2 ? 8 : 0) +
      (s.fix === 2 ? (ds < 0 ? 200 : 100) : 0) +
      Math.min(up, 40) * 0.5
    );
  };
  const cand = seeds
    .filter((s) => {
      const k = site.k(s.x, s.z);
      if (s.fix === 2) return true;
      if (s.fix === 0) return false;
      return wantB[k] > 0.6 && freeB[k] > 0.5 && s.rel > 12 && site.Lat[k] > -25 && s.h - site.WY[k] > 12;
    })
    .sort((a, b) => merit(b) - merit(a));
  const picked = [];
  for (const s of cand) {
    if (picked.length >= 5) break;
    if (picked.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 28)) continue;
    s.age = [0.15, 0.4, 0.7, 0.8, 0.9][picked.length];
    s.fresh = sat(1.05 - s.age * 1.3) * 0.8;
    s.dmg = Math.max(s.dmg, 0.65);
    picked.push(s);
  }
  //
  const B = Float32Array.from(H0),
    gully = F(),
    mass = new Int16Array(N);
  const shape = (s, x, z) => {
    const hs = at(H0, x - s.ox * s.push, z - s.oz * s.push),
      steep = ss(0.3, 0.8, s.sl);
    const pl = clamp(s.gx * (x - s.x) + s.gz * (z - s.z), -14, 14);
    return hs + pl * (s.flat - 1) * steep * (1 - ss(1.4, 2.6, s.sl)) + s.lift * (0.3 + 0.7 * steep);
  };
  const i0 = clamp(((bx0 - 12 - site.x0) / cell) | 0, 2, nx - 3),
    i1 = clamp(((bx1 + 12 - site.x0) / cell) | 0, 2, nx - 3),
    j0 = clamp(((bz0 - 12 - site.z0) / cell) | 0, 2, nz - 3),
    j1 = clamp(((bz1 + 12 - site.z0) / cell) | 0, 2, nz - 3);
  const soft = (d, L) => (L <= 0.01 ? 0 : L * Math.tanh(d / L));
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i,
        c = (j >> 1) * mx + (i >> 1);
      mass[k] = m1[c];
      if (wantB[k] < 0.05 || freeB[k] < 0.01) continue;
      const x = site.X(i),
        z = site.Z(j),
        s = seeds[m1[c]],
        e = md[c];
      let y = shape(s, x, z);
      if (e < 2) y = mix(y, 0.5 * (y + shape(seeds[m2[c]], x, z)), 1 - e / 2);
      const g = gullyOf(m1[c], m2[c]),
        rel = HI[k] - LO[k];
      if (g > 0) {
        const gw = 2.5 + 3.5 * g,
          q = (1 - ss(gw * 0.2, gw, e)) * ss(8, 20, rel);
        gully[k] = q * Math.min(1, g);
        y -= q * g * 6 * K.bold;
      }
      if (s.age !== undefined) y -= 2.5 * (1 - ss(5, 11, Math.hypot(x - s.x, z - s.z)));
      const w = freeB[k] * ss(0.4, 1, wantB[k]) * ss(-3.5, 1, site.Edge[k]);
      const cliff = ss(1.5, 6, Math.abs(H4[k] - H0[k]) + Math.abs(H12[k] - H4[k]) * 0.5);
      let d = (y - H0[k]) * w;
      //
      const bank = ss(1, 10, site.E[k]);
      const upL = Math.min(site.Up[k] * 0.8 + 6 * cliff, Math.max(site.Up[k], site.Rail[k] - 6 - H0[k])) * bank,
        dnL = (site.Down[k] * 0.8 + 16 * cliff) * ss(-1, 2, site.E[k]);
      d =
        d > 0
          ? soft(d, upL * w + 1e-3)
          : -soft(-d, Math.min(dnL, Math.max(0, H0[k] - site.WY[k] - 0.5) + 30 * ss(20, 40, site.E[k])) + 1e-3);
      B[k] = H0[k] + d * (w > 0 ? 1 : 0);
    }
  //
  const pad = F(),
    { list, batter } = bentStations(site);
  for (const b of list) {
    const c = site.trackXZ(b.s, 0);
    if (!site.inside(c[0], c[2])) continue;
    const kc = site.k(c[0], c[2]);
    if (wantB[kc] < 0.3) continue;
    const depth = c[1] - H0[kc],
      hw = Math.min(1.75 + batter * Math.max(0, depth - 2) + 1.2, 13);
    const t = site.trackXZ(b.s + 1, 0),
      ux = t[0] - c[0],
      uz = t[2] - c[2],
      ext = Math.hypot(hw, b.half) + 2;
    //
    const segs = b.tower ? 1 : Math.max(1, Math.round((hw * 2) / 3.2));
    const lev = [];
    for (let q = 0; q < segs; q++) {
      let sum = 0,
        n = 0;
      for (let a = -1; a <= 1; a++)
        for (let e = 0; e <= 4; e++) {
          const l = -hw + (2 * hw * (q + e / 4)) / segs,
            p = site.trackXZ(b.s + a * b.half * 0.7, b.tower ? Math.abs(l) * 0.8 : l);
          sum += at(H0, p[0], p[2]);
          n++;
        }
      lev.push(sum / n);
    }
    const ci = Math.round((c[0] - site.x0) / cell),
      cj = Math.round((c[2] - site.z0) / cell),
      rr = Math.ceil(ext / cell);
    for (let j = Math.max(0, cj - rr); j <= Math.min(nz - 1, cj + rr); j++)
      for (let i = Math.max(0, ci - rr); i <= Math.min(nx - 1, ci + rr); i++) {
        const dx = site.X(i) - c[0],
          dz = site.Z(j) - c[2],
          u = dx * ux + dz * uz,
          v = -dx * uz + dz * ux;
        const out = Math.max(Math.abs(u) - b.half, Math.abs(v) - hw);
        if (out > 1) continue;
        const k = j * nx + i,
          L = lev[clamp((((v + hw) / (2 * hw)) * segs) | 0, 0, segs - 1)];
        if (Math.abs(L - H0[k]) > 3) continue;
        const w = 1 - ss(0, 1, out),
          y =
            H0[k] +
            clamp(
              (L - H0[k]) * (b.tower ? 1 : 0.7),
              -Math.min(b.tower ? 0.8 : 0.5, site.Down[k]),
              Math.min(b.tower ? 0.8 : 0.5, site.Up[k]),
            );
        if (w > pad[k]) {
          pad[k] = w * (b.tower ? 1 : 0.6);
          B[k] = mix(B[k], y, w);
        }
      }
  }
  //
  const T = Float32Array.from(B),
    scars = [],
    Bs = blur(B, nx, nz, 3, 1);
  const walk = (x, z) => {
    let t = 0;
    for (; t < 80; t++) {
      const g = site.grad(H4, x, z, 4),
        s = Math.hypot(g[0], g[1]);
      if ((s < 0.62 && t > 4) || s < 0.05) break;
      const nx_ = x - (g[0] / s) * 1.5,
        nz_ = z - (g[1] / s) * 1.5;
      if (at(site.E, nx_, nz_) < 5) break;
      x = nx_;
      z = nz_;
    }
    return [x, z, t * 1.5];
  };
  const fans = [];
  const fan = (x, z, ox, oz, len, hgt, fr) => {
    //
    const axx = x - ox * len * 0.35,
      azz = z - oz * len * 0.35,
      top = at(Bs, x, z) + hgt + len * 0.35 * 0.62;
    fans.push([x, z]);
    const rr = len * 1.5;
    for (let b = -rr; b <= rr; b += cell)
      for (let a = -rr; a <= rr; a += cell) {
        const px = axx + a,
          pz = azz + b;
        if (!site.inside(px, pz)) continue;
        const al = a * ox + b * oz,
          ac = -a * oz + b * ox;
        if (al < -3) continue;
        const ang = Math.atan2(ac, Math.max(al, 0.1)),
          spread = Math.abs(ang);
        const r = Math.hypot(al, ac * 1.25),
          k = site.k(px, pz);
        const rill = 0.35 * n2.n2(ang * 5 + x, r / 14);
        const y = top - 0.72 * r + 0.006 * r * r * (12 / len) + rill;
        const lim =
          hgt *
          1.3 *
          (1 - ss(0.7, 1.25, spread)) *
          (1 - ss(len * 0.8, len * 1.4, r)) *
          freeB[k] *
          ss(1, 6, site.E[k]) *
          ss(0.2, 0.7, wantB[k] + 0.3);
        const dep = Math.min(y - B[k], lim * K.talus + 0.0);
        if (dep > 0 && B[k] + dep > T[k]) {
          T[k] = B[k] + dep;
          if (fr > 0) fresh[k] = Math.max(fresh[k], fr * (1 - ss(len * 0.5, len * 1.3, r)));
        }
      }
  };
  for (const s of picked) {
    const [fx, fz, run] = walk(s.x, s.z),
      y = at(B, s.x, s.z),
      fy = at(B, fx, fz);
    let ox = fx - s.x,
      oz = fz - s.z;
    const l = Math.hypot(ox, oz);
    if (l < 2) {
      ox = s.ox;
      oz = s.oz;
    } else {
      ox /= l;
      oz /= l;
    }
    scars.push({
      p: [s.x, y, s.z],
      n: norm([s.ox, 1 / Math.max(s.sl, 0.3), s.oz]),
      foot: [fx, fy, fz],
      w: s.r * 0.6,
      h: Math.max(5, y - fy),
      vol: s.r * s.r * 1.2,
      age: s.age,
      kind: 'fall',
    });
    fan(fx, fz, ox, oz, 18 + 10 * R(), 5 + 3 * R(), s.fresh * 0.7);
  }
  //
  let ng = 0;
  for (let t = 0; t < 4000 && ng < 7; t++) {
    const i = i0 + ((R() * (i1 - i0)) | 0),
      j = j0 + ((R() * (j1 - j0)) | 0),
      k = j * nx + i;
    if (gully[k] < 0.5 || wantB[k] < 0.8) continue;
    const x = site.X(i),
      z = site.Z(j),
      [fx, fz, run] = walk(x, z);
    if (run < 8 || fans.some((f) => Math.hypot(f[0] - fx, f[1] - fz) < 22)) continue;
    const l = Math.hypot(fx - x, fz - z) || 1;
    ng++;
    scars.push({
      p: [x, B[k], z],
      n: norm([(fx - x) / l, 0.8, (fz - z) / l]),
      foot: [fx, at(B, fx, fz), fz],
      w: 6,
      h: Math.max(5, B[k] - at(B, fx, fz)),
      vol: 150,
      age: 0.8,
      kind: 'gully',
    });
    fan(fx, fz, (fx - x) / l, (fz - z) / l, 12 + 8 * R(), 2.5 + 2 * R(), 0);
  }
  //
  const col = coarseField(nx, nz, 4, (i, j) => n1.fbm(site.X(i) / 24, site.Z(j) / 24, 3) * 2.2);
  const amp = F(),
    hold = F();
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i,
        dep = T[k] - B[k],
        s = seeds[mass[k]];
      scree[k] = ss(0.15, 0.8, dep);
      if (scree[k] > 0.5 && site.Allow[k] > 0.5) cov[k] = 1;
      if (site.Edge[k] < -3.5) {
        B[k] = H0[k];
        T[k] = H0[k];
      }
      H[k] = clamp(T[k], H0[k] - site.Down[k], H0[k] + site.Up[k]);
      id[k] = s.id;
      tone[k] = s.tone;
      dmg[k] = sat(Math.max(s.dmg, gully[k]));
      flow[k] = sat(gully[k] * 1.2);
      if (s.fresh > 0)
        fresh[k] = Math.max(fresh[k], s.fresh * (1 - ss(6, 12, Math.hypot(site.X(i) - s.x, site.Z(j) - s.z))));
      hold[k] = Math.max(site.Hold[k], pad[k]);
      if (cov[k] <= 0) continue;
      const sl = Math.hypot(Bs[k + 2] - Bs[k - 2], Bs[k + 2 * nx] - Bs[k - 2 * nx]) / 2;
      turf[k] = (1 - ss(0.55, 1.0, sl)) * ss(0.0, 0.4, col[k] - 0.7 * hold[k] - fresh[k]) * (1 - 0.6 * scree[k]);
      rock[k] = sat(1 - scree[k] - turf[k]);
      trees[k] = turf[k] * (1 - hold[k]) * 0.6 * ss(15, 35, Math.abs(site.Lat[k]) - site.halfAt(site.S[k]));
    }
  //
  const fr2 = F();
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i;
      fr2[k] = freeB[k] * ss(0.35, 0.95, wantB[k]);
    }
  const wide = blur(fr2, nx, nz, 8, 1);
  for (let k = 0; k < N; k++)
    amp[k] = 0.6 + 4.4 * Math.max(fr2[k], site.E[k] < 6 ? Math.min(1, wide[k] * 1.8) * (1 - site.Hold[k]) : 0);
  const gIn = blur(
    cov.map((v, k) => Math.max(v, wantB[k] > 0.5 && site.E[k] < 4 && site.E[k] > -5 ? 1 : 0)),
    nx,
    nz,
    5,
    2,
  );
  const gm = new Float32Array(ns * 8);
  seeds.forEach((s, i) => gm.set([s.kind, s.dmg, s.tone, s.hang, s.fresh, s.x, s.z, s.h], i * 8));
  const out = {
    H,
    cov,
    rock,
    scree,
    turf,
    trees,
    fresh,
    dmg,
    flow,
    id,
    tone,
    scars,
    gBase: B,
    gTalus: T,
    gAmp: amp,
    gIn,
    gWant: wantB,
    gHold: hold,
    gPad: pad,
    gMass: mass,
    gTab: gm,
    gCol: col,
    gSeed: K.seed,
    gBold: K.bold,
    gstat: { masses: ns, scars: scars.length, fans: fans.length },
  };
  return K.slab ? dressSlabs(site, out, slabFrame(site), K) : out;
}
