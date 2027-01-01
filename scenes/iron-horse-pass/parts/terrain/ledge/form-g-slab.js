//
//
import { fracture } from './form-g-field.js';
import { clamp, mix, ss, hash, JOINTS } from './kit.js';

//
export function slabFrame(site) {
  const [sp0] = site.cross.span,
    ja = Math.atan2(JOINTS[0].n[2], JOINTS[0].n[0]);
  const o = site.trackXZ(sp0 - 16, 14),
    g = site.grad(site.H12, o[0], o[2], 8),
    gl = Math.hypot(g[0], g[1]) || 1;
  let fa = ja,
    best = -9;
  for (let k = 0; k < 6; k++) {
    const t = ja + (k * Math.PI) / 3,
      c = Math.cos(t),
      s = Math.sin(t),
      v = c * site.sun[0] + s * site.sun[2] - (1.2 * (c * g[0] + s * g[1])) / gl;
    if (v > best) {
      best = v;
      fa = t;
    }
  }
  const ax = Math.cos(fa),
    az = Math.sin(fa),
    t1 = site.trackXZ(sp0 - 15, 14),
    sg = az * (t1[0] - o[0]) - ax * (t1[2] - o[2]) < 0 ? -1 : 1;
  return { x: o[0], z: o[2], ax, az, ex: az * sg, ez: -ax * sg };
}
const loc = (fr, x, z) => {
  const dx = x - fr.x,
    dz = z - fr.z;
  return [dx * fr.ex + dz * fr.ez, dx * fr.ax + dz * fr.az];
};
//
export const SLAB = {
  wall: [9, 60, -45, 45],
  wmin: 9,
  wlo: 2.5,
  wli: 6,
  wd: 5,
  cm: 15,
  bw: -0.6,
  be: 0.1,
  bv: 0.8,
  bx: 3.6,
  bo: 2.4,
  bk: 1,
  wr: 0.25,
  bl: 16.5,
  bs: 2.5,
};

export function carve(site, F, S, R, FW) {
  const { P, np, rim, D } = S,
    fr = F.gSlab;
  if (!fr) return R;
  const K = F.gK,
    E = [fr.ex, 0, fr.ez],
    A = [fr.ax, 0, fr.az],
    e0 = E[0] * fr.x + E[2] * fr.z,
    a0 = A[0] * fr.x + A[2] * fr.z;
  S.nf0 = R.nf;
  const ref = site.profAt(site.cross.span[0] - 3),
    [u0, u1, w0, w1] = K.wall;
  const B = [
    [E, e0 + u0, 1],
    [E, e0 + u1, -1],
    [A, a0 + w0, 1],
    [A, a0 + w1, -1],
  ];
  const skip = new Uint8Array(np).fill(1),
    lim = new Float32Array(np).fill(K.wli),
    lo = new Float32Array(np),
    own = new Uint8Array(np);
  for (let v = 0; v < np; v++) {
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2];
    if (rim[v] || Math.abs(x - fr.x) > 80 || Math.abs(z - fr.z) > 80 || R.fac[v] < 0) continue;
    let m = 1e9;
    for (const [n, d, s] of B) m = Math.min(m, s * R.dist(n, d, x, y, z));
    if (m <= 0) continue;
    //
    const k = site.k(x, z),
      up = y - site.WY[k],
      dn = ref - y;
    if (dn < K.wd || up < 1 || F.gHold[k] > 0.5 || site.E[k] > 14) continue;
    const e = ss(K.wd, K.wd + 5, dn) * ss(0, 6, m) * (1 - ss(9, 14, site.E[k]));
    skip[v] = 0;
    lo[v] = K.wlo * ss(1, 10, up) * e;
    lim[v] = K.wli * ss(0, 6, up) * e;
  }
  const Q = fracture(site, F, P, D, np, lo, lim, skip, {
    seed: 43,
    aniso: [1, 1, 1.6, 0.8],
    zone: 16,
    cleft: 0.5,
    zoneOf(G, S, R) {
      Object.assign(G, {
        dmg: 0.6,
        look: 0.45 + 0.3 * R(),
        min: K.wmin,
        step: R() < 0.8,
        hang: R() < 0.4 ? 1.5 : 0,
        lean: (R() - 0.5) * 0.5,
        tw: (R() - 0.5) * 0.8,
        off: (R() - 0.5) * 5,
        flow: R() < 0.4 ? 0.7 : 0,
      });
    },
  });
  const f0 = R.nf,
    nf = f0 + Q.nf,
    FT = new Float32Array(nf * FW);
  FT.set(R.FT.subarray(0, f0 * FW));
  FT.set(Q.FT.subarray(0, Q.nf * FW), f0 * FW);
  for (let f = f0; f < nf; f++) {
    FT[f * FW + 11] = 0;
    FT[f * FW + 12] = Math.max(0.1, FT[f * FW + 12]);
  }
  for (let v = 0; v < np; v++)
    if (Q.fac[v] >= 0) {
      own[v] = 1;
      R.fac[v] = f0 + Q.fac[v];
      R.T[v] = Q.T[v];
      S.tal[v] = 0;
    }
  //
  const cnt = new Float32Array(f0),
    all = new Float32Array(f0);
  for (let v = 0; v < np; v++) {
    const f = R.fac[v];
    if (f < 0 || f >= f0) continue;
    all[f]++;
    const [u, w] = loc(fr, P[v * 3], P[v * 3 + 2]);
    if (u > -34 && u < 12 && w > -12 && w < 22) cnt[f]++;
  }
  for (let f = 0; f < f0; f++)
    if (cnt[f] > K.cm && cnt[f] > 0.6 * all[f] && !FT[f * FW + 15] && FT[f * FW + 1] < 0.8) {
      FT[f * FW + 12] = 0;
      FT[f * FW + 11] = 0;
    }
  return {
    fac: R.fac,
    T: R.T,
    FT,
    nf,
    dist: (n, d, x, y, z) => (n.q || R).dist(n, d, x, y, z),
    at: (v, x, y, z) => (own[v] ? Q : R).at(v, x, y, z),
    joint: (f, g) => {
      if (f < f0 && g < f0) return R.joint(f, g);
      if (f < f0 || g < f0) return null;
      const j = Q.joint(f - f0, g - f0);
      if (j && !j.n.q) {
        j.n = j.n.slice();
        j.n.q = Q;
      }
      return j;
    },
  };
}

//
export function dressSlabs(site, F, fr, opt = {}) {
  F.gK = { ...SLAB, ...opt };
  F.gSlab = fr;
  const bare = (F.bare = new Float32Array(site.N));
  const r = 30,
    I = (v) => clamp(((v - site.x0) / site.cell) | 0, 0, site.nx - 1),
    Jx = (v) => clamp(((v - site.z0) / site.cell) | 0, 0, site.nz - 1);
  for (let j = Jx(fr.z - r); j <= Jx(fr.z + r); j++)
    for (let i = I(fr.x - r); i <= I(fr.x + r); i++) {
      const [u, w] = loc(fr, site.X(i), site.Z(j));
      if (u > -16 && u < 9 && w > -3 && w < 18) bare[j * site.nx + i] = 1;
    }
  return F;
}

//
export function bank(site, F, S) {
  if (!F.gSlab) return;
  const K = F.gK,
    { P, np, rim } = S,
    [sp0, sp1] = site.cross.span;
  const SH = [0.6, 0.9, 0.5, 0.8, 0.55, 1, 0.65, 0.9, 0.6];
  for (const [edge, dir] of [
    [sp0, 1],
    [sp1, -1],
  ]) {
    const ref = site.profAt(edge - dir * 3),
      o = site.trackXZ(edge, 0),
      t = site.trackXZ(edge + dir, 0),
      ux = t[0] - o[0],
      uz = t[2] - o[2],
      west = dir > 0;
    for (let v = 0; v < np; v++) {
      const q = v * 3,
        dx = P[q] - o[0],
        dz = P[q + 2] - o[2];
      if (rim[v] || Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
      const f = dx * ux + dz * uz,
        l = (dz * ux - dx * uz) * dir,
        al = Math.abs(l),
        h = ref - P[q + 1];
      if (f < -9 || f > 8 || al > K.bl + 5 || h < -1 || h > 30) continue;
      const hs = hash(Math.floor((l + 30 + 0.25 * h) / 4.5), dir + 5),
        side = (1 - ss(K.bl, K.bl + 3, al)) * ss(-9, -6, f);
      //
      const lift =
        K.bk *
        (west ? (f > 0.5 ? 8 + 6 * hs + 2 * ss(4, 13, l) : 4 + 3 * hs) : 6 + 5 * hs) *
        side *
        (1 - ss(3.5, 5.5, f));
      let g = h < 18 ? h * (1 - lift / 18) : h - (lift * (30 - h)) / 12;
      //
      const c = (l + 31 + dir) / 5,
        ci = Math.floor(c),
        sh = mix(SH[(ci + 9) % 9], SH[(ci + 10) % 9], ss(0.75, 1, c - ci));
      const fl = (west ? K.bw : K.be) + K.bv * (sh - 0.7) + 0.8 * ss(1.8, 3.5, f);
      if (g > fl) g = mix(g, fl + K.wr * (g - fl), side * (1 - ss(K.bx, K.bx + 1.8, f)));
      //
      const out = (K.bo + 1.4 * hs) * ss(1, 5, h) * (1 - ss(14, 26, h)) * side * ss(0.5, 1.5, f);
      const so =
        K.bs *
        Math.sign(l) *
        dir *
        ss(8, 14, al) *
        ss(0.5, 4, h) *
        (1 - ss(12, 24, h)) *
        (1 - ss(K.bl, K.bl + 4, al)) *
        (1 - ss(4, 7, f));
      P[q] += ux * out - uz * so;
      P[q + 2] += uz * out + ux * so;
      P[q + 1] = ref - g;
    }
  }
}
