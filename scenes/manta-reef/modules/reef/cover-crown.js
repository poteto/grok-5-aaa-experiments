import { Rng, noise, clamp, TAU } from './corals/util.js';
import { Site, K, G, H, O_R, O_G, O_L, STRIDE, COS, SIN } from './corals/site.js';
import { SPECIES, SP } from './corals/species.js';
import { growMassive } from './grown/solid/massive.js';
import { CROWN_HEAD } from './cover-heads.js';

export const CROWN = {
  sp: 'platygyra',
  parts: 2,
  tip: 0.3,
  gain: 1.0,
  w: 0,
  fit: () => 0,
  massif: true,
  crown: true,
  shades: [2],
};

export function crown(M, S, rng, res) {
  const o = S.o.crown,
    cx = S.p[0],
    cz = S.p[2],
    g0 = S.gy(cx, cz),
    F = SPECIES[SP.platygyra];
  res.partSp = [];
  res.foot = [];
  let top = -1e9;
  const one = (x, z, R, h, build, lead, el) => {
    const k = res.partSp.length,
      y = S.gy(x, z),
      D = new Float32Array(STRIDE),
      set = (n, v) => (D[H[n]] = v),
      ph = rng.range(0, 50);
    D.set([x, y, z, 0, 1, 0, 1, 0, 0, 0, 0, 1]);
    set('sp', SP.platygyra);
    set('seed', S.seed + k * 31);
    set('age', 40);
    set('R', R);
    set('dist', clamp(S.d, 5, 14));
    set('light', 1);
    set('expo', 0.8);
    set('ao', 1);
    set('hmax', h * 1.3);
    set('id', S.col + k);
    set('ny', 1);
    set('vigor', 1);
    set('life', 0.6);
    set('ly', 1);
    for (let q = 0; q < K; q++) {
      const a = (q / K) * TAU;
      let r = R * (1 + el * Math.cos(2 * (a - lead)) + 0.1 * noise(COS[q] * 1.3 + ph, SIN[q] * 1.3, 4));
      let t = r * 0.6;
      while (t < r && S.gy(x + COS[q] * t, z + SIN[q] * t) > y - 0.55 * R) t += 0.05;
      r = Math.min(r, t + 0.1);
      D[O_R + q] = r;
      D[O_L + q] = 1;
    }
    for (let it = 0; it < K * 2; it++) {
      const q = it % K,
        j = (q + 1) % K;
      D[O_R + j] = Math.min(D[O_R + j], D[O_R + q] * 1.15 + 0.03);
      D[O_R + q] = Math.min(D[O_R + q], D[O_R + j] * 1.15 + 0.03);
    }
    for (let q = 0; q < K; q++)
      for (let m = 0; m < G; m++) {
        const s = (D[O_R + q] * m) / (G - 1);
        D[O_G + q * G + m] = clamp(S.gy(x + COS[q] * s, z + SIN[q] * s) - y, -0.1 - s * 0.6, 0.1 + s * 0.5);
      }
    const s = new Site(D, 0);
    M.col = S.col + k;
    M.canopy = 0;
    M.fade = 0;
    M.extra = 0;
    M.soft = 0;
    const v0 = M.nv,
      e = clamp(S.d * 0.005, 0.028, 0.06);
    const r = growMassive(M, s, F, new Rng(s.seed + 4049), {
      kind: 'reef',
      H: h / 0.85,
      d: CROWN_HEAD + build + 1,
      habit: 0.5,
      wear: 0.1,
      fuse: 0,
      crownK: {
        na: clamp(Math.round((TAU * R) / e / 4) * 4, 64, 224),
        nr: clamp(Math.round((R * 1.5) / e), 20, 72),
        lead,
        turn: o.turn,
        tex: o.tex,
        relief: o.relief,
        skin: o.skin,
      },
    });
    let hi = -1e9,
      hx = x,
      hz = z;
    for (let i = v0; i < M.nv; i++) {
      const f = i * 8;
      if (M.F[f + 1] > hi) {
        hi = M.F[f + 1];
        hx = M.F[f];
        hz = M.F[f + 2];
      }
    }
    top = Math.max(top, hi);
    const hh = hi - y,
      rr = s.rmean,
      dr = Math.max(rr, (rr * rr + hh * hh) / (2 * hh));
    res.partSp.push('platygyra');
    res.recs.push(x, y + hh * 0.5, z, Math.hypot(rr, hh * 0.5), 0, 1, 0, 1, (x + hx) / 2, hi - dr, (z + hz) / 2, dr);
    res.look(k, r.look);
    for (let q = 0; q < K; q += 2)
      res.foot.push(x + COS[q] * D[O_R + q] * 0.55, z + SIN[q] * D[O_R + q] * 0.55, D[O_R + q] * 0.42, y, hh);
    res.colonies.push({
      base: [x, y, z],
      axis: [0, 1, 0],
      slabs: [
        [-0.2, hh * 0.5, rr * 0.8],
        [hh * 0.5, hh * 0.9, rr * 0.5],
      ],
      solid: 1,
    });
    res.tint.push(x, y, z, rr, 0.3, 0.22, 0.14);
    return { rr };
  };
  const lead = o.face + o.turn * 1.7;
  const main = one(cx, cz, o.R, Math.min(o.H, S.ceil(cx, cz) - g0), 0, lead, 0.12);
  for (const da of [-1.5, -1.9, -1.1, -2.3]) {
    const a = o.face + o.turn * da,
      r = o.R * 0.5,
      d = main.rr + r * 0.75,
      x = cx + Math.cos(a) * d,
      z = cz + Math.sin(a) * d,
      y = S.gy(x, z);
    if (y < g0 - 0.9 || y > g0 + 0.3) continue;
    let ok = 0;
    for (let q = 0; q < 8; q++)
      if (Math.abs(S.gy(x + Math.cos(q * 0.785) * r * 0.7, z + Math.sin(q * 0.785) * r * 0.7) - y) < r * 0.7) ok++;
    if (ok < 6) continue;
    one(x, z, r, r * 0.8, 1, a, 0.08);
    break;
  }
  res.H = top - g0;
}
