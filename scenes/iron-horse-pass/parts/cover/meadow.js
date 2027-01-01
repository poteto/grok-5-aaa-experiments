//
//
import { rng, gauss, clamp, sat, ss, vn, fbm, ih } from './noise.js';
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const MEADOW = { on: 1, vary: 1, weeds: 1 };

//
function blade(m, p0, az, tilt, len, bend, kink, curl, w, segs, part, rnd, ctr, top, floor, flexK = 1) {
  let p = p0,
    th = tilt,
    ph = az,
    prev = -1;
  const ds = len / segs,
    roll = rnd * 6.28;
  for (let k = 0; k <= segs; k++) {
    const t = k / segs,
      d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
    let s = nrm(cross(d, [Math.cos(roll + t * 2) * 0.6, 1, Math.sin(roll + t * 2) * 0.6]));
    const body = nrm([p[0] - ctr[0], p[1] - ctr[1], p[2] - ctr[2]]);
    let fn = nrm(cross(s, d));
    if (fn[1] < 0) fn = fn.map((v) => -v);
    const n = nrm(add(body, fn, 0.35));
    const ao = clamp(floor + (1 - floor) * Math.pow(sat(p[1] / top), 1.1) * (0.55 + 0.45 * t), 0, 1),
      f = (0.05 + 0.6 * t) * flexK;
    if (k === segs) {
      const q = m.vert(p, [0, 0, 0], n, f, ao, part, rnd);
      m.i.push(prev, prev + 1, q);
      break;
    }
    const hw = w * (1 - 0.55 * t);
    const q = m.vert(
      p,
      s.map((v) => -v * hw),
      n,
      f,
      ao,
      part,
      rnd,
    );
    m.vert(
      p,
      s.map((v) => v * hw),
      n,
      f,
      ao,
      part,
      rnd,
    );
    if (k) m.i.push(prev, prev + 1, q + 1, prev, q + 1, q);
    prev = q;
    p = add(p, d, ds);
    if (p[1] < 0.01 && k) p[1] = 0.01;
    th = Math.min(2.6, th + (bend / segs) * (0.6 + 0.8 * t) + (k === 1 ? kink : 0));
    ph += curl / segs;
  }
  return p;
}

export function meadow(Mesh, seed, lod, carpet, dome) {
  const R = rng(seed * 11 + 5),
    m = new Mesh(),
    v = seed % 4;
  m.stem = [0, 0, 0.5];
  carpet(m, R, 0.9, 0.85, [0.1, 0.14, 0.22][lod], lod, {
    part: 7,
    ao: [0.18, 0.32, 0.6][lod],
    rnd: [0.2, 0.3, 0.4][lod],
    lumps: 0.6,
  });
  //
  const NC = [9, 8, 10, 7][v],
    C = [];
  for (let i = 0, tries = 0; C.length < NC && tries < 200; tries++) {
    const a = R() * 6.283,
      r = C.length ? 0.25 + 0.6 * R() : 0.3 * R(),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    const s = C.length === 0 ? 1.15 : 0.45 + 0.6 * R() ** 1.3;
    if (C.some((c) => Math.hypot(c.x - x, c.z - z) < 0.22 * (c.s + s))) continue;
    const la = R() * 6.283;
    C.push({
      x,
      z,
      s,
      tone: R() * 0.7,
      alt: R() < 0.3 ? 0.7 : 0.15 * R(),
      la,
      lodge: R() < 0.2 ? 0.5 + 0.4 * R() : 0.15 * R(),
      i: i++,
    });
  }
  const total = [640, 210, 64][lod],
    wk = [1.15, 2.0, 3.6][lod],
    segs = [4, 3, 2][lod],
    wsum = C.reduce((a, c) => a + c.s * c.s, 0);
  for (const c of C) {
    const Q = rng(seed * 31 + c.i * 7),
      H = 0.62 * c.s,
      n = Math.round((total * 0.85 * c.s * c.s) / wsum),
      ctr = [c.x, -0.05, c.z];
    m.stem = [c.x, c.z, c.tone];
    if (lod === 2 && c.i < 5)
      dome(m, Q, [c.x, -0.03, c.z], 0.22 * c.s + 0.05, H * 0.6, 0.2 * c.s + 0.05, 2, {
        part: c.alt > 0.5 ? 1 : 0,
        rnd: c.tone,
        ao: 0.7,
        jit: 0.25,
      });
    for (let i = 0; i < n; i++) {
      const a = Q() * 6.283,
        rr = Math.sqrt(Q()),
        q = Q(),
        q2 = Q(),
        q3 = Q(),
        r0 = 0.09 * c.s * rr;
      const p0 = [c.x + Math.cos(a) * r0, -0.04, c.z + Math.sin(a) * r0];
      //
      let dx = Math.cos(a) * (0.4 + rr) + Math.cos(c.la) * c.lodge * 1.6 + (q - 0.5) * 1.2,
        dz = Math.sin(a) * (0.4 + rr) + Math.sin(c.la) * c.lodge * 1.6 + (q2 - 0.5) * 1.2;
      const az = Math.atan2(dz, dx),
        len = H * (0.65 + 0.7 * q3),
        tilt = 0.05 + 0.6 * rr * (0.5 + 0.7 * q) + c.lodge * 0.5;
      const bend = 0.3 + 1.4 * q2 * (0.4 + rr),
        kink = Q() < 0.12 ? 0.6 + 0.8 * Q() : 0;
      m.stem = [p0[0], p0[2], c.tone + q * 0.2];
      blade(
        m,
        p0,
        az,
        Math.min(1.3, tilt),
        len,
        bend,
        kink,
        (Q() - 0.5) * 1.4,
        0.0055 * wk * (0.7 + 0.7 * q),
        segs,
        Q() < c.alt + 0.1 ? 1 : 0,
        clamp(c.tone + 0.35 * Q(), 0, 1),
        ctr,
        H * 1.05,
        [0.04, 0.1, 0.3][lod],
        0.8,
      );
    }
    //
    if (c.s > 0.7)
      for (let i = 0; i < [3, 2, 0][lod]; i++) {
        const az = Q() * 6.283,
          q = Q();
        m.stem = [c.x, c.z, q];
        const tip = blade(
          m,
          [c.x, -0.03, c.z],
          az,
          0.15 + 0.5 * Q(),
          H * (1.2 + 0.3 * Q()),
          0.5 + 0.8 * Q(),
          0,
          0,
          0.0035 * wk,
          3,
          1,
          q,
          ctr,
          H,
          0.2,
        );
        for (let j = 0; j < (lod ? 2 : 4); j++) {
          const b = j * 2.4 + az;
          m.leaf(
            tip,
            [Math.cos(b) * 0.6, -0.3 + Q() * 0.6, Math.sin(b) * 0.6],
            0.06 * (1 + lod * 0.4),
            0.007 * Math.min(wk, 2),
            [0, 1, 0],
            { part: 3, rnd: q, flex: 0.6, ao: 1, n: nrm([Math.cos(b), 0.8, Math.sin(b)]), simple: lod > 0 },
          );
        }
      }
  }
  //
  for (let i = 0; i < Math.round(total * 0.15); i++) {
    const a = R() * 6.283,
      r = 0.95 * Math.sqrt(R()),
      p0 = [Math.cos(a) * r, 0.0, Math.sin(a) * r],
      q = R();
    m.stem = [p0[0], p0[2], q];
    blade(
      m,
      p0,
      R() * 6.283,
      0.9 + 0.5 * R(),
      0.2 + 0.25 * R(),
      0.6,
      0,
      (R() - 0.5) * 2,
      0.006 * wk,
      Math.min(segs, 2),
      R() < 0.5 ? 1 : 0,
      q * 0.6,
      [p0[0], -0.4, p0[2]],
      0.25,
      0.25,
      0.3,
    );
  }
  //
  if (lod < 2)
    for (let i = 0; i < [14, 5][lod] * (v % 2 ? 1.4 : 0.4); i++) {
      const a = R() * 6.283,
        r = 0.9 * Math.sqrt(R()),
        b = R() * 6.283,
        y = 0.06 + 0.16 * R(),
        q = R();
      m.stem = [Math.cos(a) * r, Math.sin(a) * r, q];
      m.leaf(
        [Math.cos(a) * r, y, Math.sin(a) * r],
        [Math.cos(b), 0.2 + 0.6 * R(), Math.sin(b)],
        (0.07 + 0.06 * q) * (1 + lod * 0.5),
        (0.018 + 0.012 * R()) * (1 + lod * 0.5),
        [0, 1, 0],
        {
          part: 1,
          rnd: 0.3 + 0.6 * q,
          flex: 0.3,
          ao: 0.4 + 2 * y,
          n: nrm([Math.cos(b) * 0.5, 1, Math.sin(b) * 0.5]),
          simple: lod > 0,
        },
      );
    }
  return m;
}

export const MEADOW_PAL = [
  [0.19, 0.152, 0.098],
  [0.095, 0.112, 0.05],
  [0.15, 0.105, 0.07],
  [0.085, 0.1, 0.045],
  [0.1, 0.085, 0.06],
  [0.22, 0.185, 0.135],
];

//
//
export function dressMeadow(P, S, K, KINDS, slip) {
  const D = P.data;
  let n = 0,
    w = 0;
  const lo = P.sets ? P.sets.kept : 0,
    hi = P.sets ? P.sets.split : P.n;
  for (let i = lo; i < hi; i++) {
    const o = i * S,
      k = D[o + 7] >> 2;
    if (k !== K.sward && k !== K.heads) continue;
    const x = D[o],
      z = D[o + 2],
      s = P.where[i * 2],
      a = Math.abs(P.where[i * 2 + 1]),
      q = ih(i, 1, 4040),
      q2 = ih(i, 2, 4040);
    const close = slip && s > slip.s0 - 4 && s < slip.s1 + 4 && a < 9;
    const patch = fbm(x / 3.2, z / 3.2, 2, 4041),
      fine = vn(x / 1.3, z / 1.3, 4042);
    const lim = close ? 0 : P.limit ? Math.max(0.15, P.limit(x, D[o + 1], z)) : 9;
    if (k === K.heads) {
      if (q < 0.5 && !close) {
        D[o + 7] = K.meadow * 4 + ((q2 * 4) | 0);
        D[o + 5] *= 1.3;
        n++;
      }
      continue;
    }
    const h0 = D[o + 5] * 0.5;
    let f = 1 + MEADOW.vary * (0.55 * patch + 0.3 * fine + 0.4 * (q - 0.5));
    f = clamp(f, 0.65, 1.3);
    const h = Math.min(h0 * f, Math.max(h0, lim)) * (close ? 0.95 : 1.05);
    if (MEADOW.weeds && !close && fbm(x / 4, z / 4, 2, 4043) > 0.45 && q2 < 0.2 && a > 4) {
      D[o + 7] = K.weed * 4 + ((q * KINDS[K.weed].nv) | 0);
      D[o + 5] = Math.min(Math.max(h0, lim), h * 1.1) / 0.6;
      D[o + 10] = sat(0.5 + vn(x / 10, z / 10, 4044));
      w++;
      continue;
    }
    D[o + 7] = K.meadow * 4 + ((q2 * 4) | 0);
    D[o + 5] = h / 0.5;
    D[o + 10] = sat(D[o + 10] + 0.35 * fine * MEADOW.vary);
    n++;
  }
  return { meadow: n, weeds: w };
}
