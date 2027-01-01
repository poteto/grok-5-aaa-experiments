//
//
import { rng, gauss, clamp, vn } from './verge-noise.js';
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const bez = (a, b, c, t) => {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i]);
};
const Z3 = [0, 0, 0];

//
function blade(m, a, b, c, w, segs, tw, twist, part, rnd, top, ctr, floor = 0.05) {
  let prev = -1;
  for (let k = 0; k <= segs; k++) {
    const t = k / segs,
      p = bez(a, b, c, t),
      ang = tw + twist * t;
    const n = nrm([
      p[0] - ctr[0] + Math.cos(ang + 1.57) * 0.25,
      p[1] - ctr[1] + 0.15,
      p[2] - ctr[2] + Math.sin(ang + 1.57) * 0.25,
    ]);
    const ao = clamp(floor + (1 - floor) * Math.pow(clamp(p[1] / top, 0, 1), 1.4) * (0.75 + 0.25 * t), 0, 1),
      f = 0.05 + 0.8 * t;
    if (k === segs && segs === 1) {
      const hw = w * 0.5,
        o = [Math.cos(ang) * hw, 0, Math.sin(ang) * hw];
      const q = m.vert(p, [-o[0], 0, -o[2]], n, f, ao, part, rnd);
      m.vert(p, o, n, f, ao, part, rnd);
      m.i.push(prev, prev + 1, q + 1, prev, q + 1, q);
      break;
    }
    if (k === segs) {
      const q = m.vert(p, Z3, n, f, ao, part, rnd);
      m.i.push(prev, prev + 1, q);
      break;
    }
    const hw = w * (1 - 0.6 * t),
      o = [Math.cos(ang) * hw, hw * 0.15, Math.sin(ang) * hw];
    const q = m.vert(p, [-o[0], -o[1], -o[2]], n, f, ao, part, rnd);
    m.vert(p, o, n, f, ao, part, rnd);
    if (k) m.i.push(prev, prev + 1, q + 1, prev, q + 1, q);
    prev = q;
  }
}

//
function culm(m, R, x, z, L, lean, lod, wk) {
  const a = R() * 6.28,
    q = R(),
    p0 = [x, -0.05, z];
  const lx = lean[0] * L + Math.cos(a) * 0.1,
    lz = lean[1] * L + Math.sin(a) * 0.1;
  const p1 = add(p0, [lx * 0.2, L * 0.75, lz * 0.2]),
    p2 = add(p0, [lx, L, lz]);
  m.stem = [x, z, q];
  blade(m, p0, p1, p2, 0.0035 * wk, lod ? 1 : 3, a, 0.5, 1, q, 0.5, [x, -0.3, z], 0.2);
  const N = [6, 3, 1][lod];
  for (let j = 0; j < N; j++) {
    const t = 1 - j * (lod ? 0.06 : 0.03),
      b = j * 2.4 + a,
      p = bez(p0, p1, p2, t),
      d = nrm(sub(p2, bez(p0, p1, p2, 0.8)));
    m.leaf(
      p,
      add(d, [Math.cos(b) * 0.5, 0, Math.sin(b) * 0.5]),
      0.06 * (1 + lod * 0.4),
      0.006 * Math.min(wk, 2.2),
      [Math.cos(b), 0.3, Math.sin(b)],
      { part: 3, rnd: q, flex: 0.85, ao: 1, n: nrm([Math.cos(b), 0.8, Math.sin(b)]), simple: lod > 0 },
    );
  }
}

//
export function sward(Mesh, seed, lod, carpet) {
  const R = rng(seed * 5 + 3),
    m = new Mesh(),
    drift = R() * 6.28,
    dx = Math.cos(drift),
    dz = Math.sin(drift);
  if (carpet) {
    m.stem = [0, 0, 0.5];
    carpet(m, R, 0.95, 0.9, [0.12, 0.2, 0.3][lod], lod, {
      part: 7,
      ao: [0.2, 0.4, 0.7][lod],
      rnd: [0.2, 0.35, 0.4][lod],
      lumps: 0.5,
    });
  }
  const NC = 14,
    crowns = Array.from({ length: NC }, (_, i) => {
      const a = i * 2.4 + R(),
        r = 0.95 * Math.sqrt((i + 0.3) / NC);
      return [Math.cos(a) * r, Math.sin(a) * r, 0.45 + 1.1 * R() ** 1.8, R() * 0.7, R(), (R() - 0.5) * 0.8];
    });
  const n = [720, 220, 70][lod],
    wk = [1.05, 1.9, 3.6][lod],
    segs = [3, 2, 1][lod];
  for (let i = 0; i < n; i++) {
    const C = crowns[i % NC],
      a = R() * 6.283,
      rr = Math.sqrt(R()),
      q = R(),
      q2 = R(),
      q3 = R(),
      q4 = R();
    const cx = Math.cos(a),
      cz = Math.sin(a),
      r0 = (0.22 + 0.2 * C[4]) * rr,
      x = C[0] + cx * r0,
      z = C[1] + cz * r0;
    const L = 0.52 * C[2] * (0.55 + 0.8 * q3),
      out = (0.2 + 0.8 * rr) * L * (0.6 + 0.8 * q),
      lean = (0.2 * q2 + C[5] * 0.5) * L;
    const droop = q4 * q4 * 0.7;
    m.stem = [x, z, C[3]];
    const p0 = [x, -0.06, z],
      p1 = add(p0, [cx * out * 0.25 + dx * lean * 0.2, L * 1.25, cz * out * 0.25 + dz * lean * 0.2]);
    const p2 = add(p0, [cx * out + dx * lean, Math.max(0.1, L * (1.1 - droop)), cz * out + dz * lean]);
    blade(
      m,
      p0,
      p1,
      p2,
      0.0045 * wk * (0.7 + 0.6 * q),
      segs,
      a + 1.57 + (q - 0.5) * 2.2,
      (q4 - 0.5) * 2.5,
      q < 0.12 + 0.4 * C[4] ? 1 : 0,
      clamp(C[3] + q2 * 0.3, 0, 1),
      0.3 + 0.35 * C[2],
      [C[0], -0.1, C[1]],
      [0.05, 0.15, 0.35][lod],
    );
  }
  for (let i = 0; i < [6, 3, 0][lod]; i++) {
    const C = crowns[(i * 5) % NC];
    culm(m, R, C[0] + gauss(R) * 0.1, C[1] + gauss(R) * 0.1, 0.6 + 0.3 * R(), [dx * 0.2, dz * 0.2], lod, wk);
  }
  return m;
}

//
export function heads(Mesh, seed, lod) {
  const R = rng(seed * 7 + 11),
    m = new Mesh(),
    drift = R() * 6.28,
    lean = [Math.cos(drift) * 0.28, Math.sin(drift) * 0.28];
  const wk = [1, 1.9, 3.5][lod],
    clumps = Array.from({ length: 5 }, () => [gauss(R) * 0.4, gauss(R) * 0.4, 0.7 + 0.4 * R()]);
  for (let i = 0; i < [60, 28, 10][lod]; i++) {
    const C = clumps[i % 5],
      x = C[0] + gauss(R) * 0.16,
      z = C[1] + gauss(R) * 0.16;
    culm(m, R, x, z, (0.6 + 0.3 * R()) * C[2], [lean[0] + (x - C[0]) * 0.8, lean[1] + (z - C[1]) * 0.8], lod, wk);
  }
  for (let i = 0; i < [160, 50, 14][lod]; i++) {
    const C = clumps[i % 5],
      a = R() * 6.283,
      L = 0.3 + 0.3 * R(),
      o = L * (0.3 + 0.7 * R()),
      p0 = [C[0] + Math.cos(a) * 0.1, -0.05, C[1] + Math.sin(a) * 0.1];
    m.stem = [p0[0], p0[2], R()];
    blade(
      m,
      p0,
      add(p0, [Math.cos(a) * o * 0.3, L * 1.2, Math.sin(a) * o * 0.3]),
      add(p0, [Math.cos(a) * o, L * 0.8, Math.sin(a) * o]),
      0.005 * wk,
      [3, 2, 1][lod],
      a + 1.57,
      1,
      R() < 0.4 ? 1 : 0,
      R(),
      0.55,
      [C[0], -0.3, C[1]],
      lod === 2 ? 0.3 : 0.05,
    );
  }
  return m;
}

//
function leaf(m, p, d, len, w, up, part, rnd, ao, n, flex, lod, arch = 0.25) {
  d = nrm(d);
  const s = nrm(cross(d, up)),
    fn = nrm(cross(s, d));
  const c = add(p, d, len * 0.5);
  const at = (t, q) =>
    add(
      add(
        d.map((x) => x * (t - 0.5) * len),
        s,
        q * w,
      ),
      fn,
      Math.abs(q) * w * 0.4 + arch * len * (0.25 - (t - 0.5) ** 2) * 1.5 - arch * len * t * t * 0.6,
    );
  const N = (q) => nrm(add(n, s, q * 0.45));
  const i = m.n;
  if (lod === 0) {
    const rows = [
      [0, 0],
      [0.3, 0.85],
      [0.62, 1],
      [0.85, 0.6],
      [1, 0],
    ];
    m.vert(c, at(0, 0), N(0), flex, ao * 0.7, part, rnd);
    for (let r = 1; r < 4; r++)
      for (const q of [-1, 0, 1])
        m.vert(c, at(rows[r][0], q * rows[r][1]), N(q), flex, ao * (0.75 + 0.25 * rows[r][0]), part, rnd);
    m.vert(c, at(1, 0), N(0), flex, ao, part, rnd);
    m.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
    for (let r = 0; r < 2; r++)
      for (let j = 0; j < 2; j++) {
        const a = i + 1 + r * 3 + j;
        m.i.push(a, a + 3, a + 4, a, a + 4, a + 1);
      }
    m.i.push(i + 7, i + 10, i + 8, i + 8, i + 10, i + 9);
  } else if (lod === 1) {
    for (const [t, q] of [
      [0, 0],
      [0.35, 1],
      [0.8, 0.7],
      [1.05, 0],
      [0.8, -0.7],
      [0.35, -1],
    ])
      m.vert(c, at(t, q), N(q), flex, ao * (0.75 + 0.25 * t), part, rnd);
    for (let j = 1; j < 5; j++) m.i.push(i, i + j, i + j + 1);
  } else {
    for (const [t, q] of [
      [0, 0],
      [0.5, 1.1],
      [1.1, 0],
      [0.5, -1.1],
    ])
      m.vert(c, at(t, q), N(q), flex, ao, part, rnd);
    m.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
}

//
export function weed(Mesh, seed, lod) {
  const R = rng(seed * 13 + 5),
    m = new Mesh(),
    k = [0.75, 0.95, 1.4][lod];
  for (let i = 0; i < 16; i++) {
    const Q = rng(seed * 17 + i),
      a = i * 2.4 + R(),
      r = 0.85 * Math.sqrt((i + 0.2) / 16),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      H = 0.4 + 0.25 * R(),
      tone = R();
    m.stem = [x, z, tone];
    const stalk = i % 2 === 0,
      N = stalk ? [20, 12, 4][lod] : [14, 8, 3][lod];
    if (stalk && lod < 2)
      m.strip([x, -0.05, z], [x, H * 0.6, z], [x + 0.05, H * 1.1, z], 0.006 * k, 2, {
        part: 2,
        rnd: tone,
        tipW: 0.4,
        ao: (t) => 0.3 + 0.6 * t,
        flex: (t) => 0.05 + 0.5 * t,
      });
    for (let j = 0; j < N; j++) {
      const u = j / N,
        b = j * 2.4 + a,
        q = Q();
      const p = stalk ? [x + 0.03 * u, H * (0.25 + 0.85 * u), z] : [x, 0.04 + 0.1 * u, z];
      const rise = stalk ? 0.6 + 0.9 * q : 1.0 + 1.2 * u + 0.4 * q,
        len = (stalk ? 0.14 - 0.05 * u : 0.22 - 0.08 * u) * (0.8 + 0.4 * q) * k;
      const d = [Math.cos(b), rise, Math.sin(b)],
        n = nrm([Math.cos(b) + x * 0.5, 0.6, Math.sin(b) + z * 0.5]);
      leaf(
        m,
        p,
        d,
        len,
        len * (stalk ? 0.18 : 0.24),
        [gauss(Q) * 0.7, 1, gauss(Q) * 0.7],
        q < 0.12 + 0.2 * (tone > 0.7) ? 1 : 0,
        clamp(tone * 0.6 + q * 0.4, 0, 1),
        clamp(0.3 + 0.55 * u + 0.15 * q, 0, 1),
        n,
        0.3,
        lod,
        0.35,
      );
    }
    if (stalk && tone > 0.8 && lod < 2)
      for (let j = 0; j < (lod ? 3 : 8); j++) {
        const b = j * 2.4;
        m.leaf([x + 0.05, H * (1.0 + j * 0.025), z], [Math.cos(b), 0.6, Math.sin(b)], 0.045 * k, 0.016 * k, [0, 1, 0], {
          part: 3,
          rnd: tone,
          flex: 0.5,
          ao: 1,
          n: [0, 1, 0],
        });
      }
  }
  return m;
}

//
export function bloom(Mesh, seed, lod) {
  const R = rng(seed * 19 + 2),
    m = new Mesh(),
    k = [1, 1.5, 2.4][lod],
    spike = seed % 2;
  const N = [20, 12, 6][lod];
  for (let i = 0; i < N; i++) {
    const a = R() * 6.283,
      r = 0.8 * R(),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      H = 0.45 + 0.25 * R(),
      q = R();
    const p0 = [x, -0.05, z],
      p1 = [x, H * 0.6, z],
      p2 = [x + gauss(R) * 0.08, H, z + gauss(R) * 0.08];
    m.stem = [x, z, q];
    if (lod < 2) {
      blade(m, p0, p1, p2, 0.004 * k, lod ? 1 : 2, a, 0, 0, q, 0.5, [x, -0.3, z], 0.2);
      for (let j = 0; j < (lod ? 1 : 3); j++) {
        const b = a + j * 2.4;
        leaf(
          m,
          bez(p0, p1, p2, 0.3 + 0.2 * j),
          [Math.cos(b), 0.8, Math.sin(b)],
          0.1 * k,
          0.016 * k,
          [0, 1, 0],
          0,
          q,
          0.6,
          nrm([Math.cos(b), 1, Math.sin(b)]),
          0.4,
          2,
        );
      }
    }
    const F = [5, 2, 1][lod];
    for (let j = 0; j < F; j++) {
      const b = j * 2.4 + a,
        sp = spike ? 0.012 : 0.03,
        p = [p2[0] + Math.cos(b) * sp, p2[1] - (spike ? j * 0.025 : 0.01 * (j % 2)), p2[2] + Math.sin(b) * sp];
      leaf(
        m,
        add(p, [Math.cos(b), 0, Math.sin(b)], -0.015 * k),
        [Math.cos(b), 0.5, Math.sin(b)],
        0.04 * k,
        0.018 * k,
        [0, 1, 0],
        3,
        q,
        1,
        nrm([Math.cos(b), 1, Math.sin(b)]),
        0.8,
        2,
        0,
      );
    }
  }
  return m;
}

//
export function bush(Mesh, seed, lod) {
  const R = rng(seed * 11 + 1),
    m = new Mesh(),
    k = [1.05, 1.7, 2.8][lod],
    ns = 16;
  for (let i = 0; i < ns; i++) {
    const Q = rng(seed * 31 + i),
      a = i * 2.4 + R() * 0.7,
      u = (i + 0.5) / ns,
      r = 0.12 + 0.75 * Math.sqrt(u) * (0.7 + 0.5 * R()),
      tone = R();
    const H = (0.9 - 0.5 * u) * (0.75 + 0.45 * R()),
      ca = Math.cos(a),
      sa = Math.sin(a);
    const p0 = [ca * 0.1, -0.1, sa * 0.1],
      p1 = [ca * r * 0.35, H * 0.95, sa * r * 0.35],
      p2 = [ca * r, H, sa * r];
    m.stem = [p0[0], p0[2], tone];
    if (lod === 0)
      m.strip(p0, p1, p2, 0.01, 3, { part: 2, rnd: tone, ao: (t) => 0.2 + 0.5 * t, flex: (t) => 0.05 + t * 0.3 });
    const sprays = 6;
    for (let j = 0; j < sprays; j++) {
      const t = 0.35 + (0.65 * (j + Q() * 0.8)) / sprays,
        b = bez(p0, p1, p2, Math.min(1, t)),
        ang = a + (Q() - 0.5) * 3.4;
      const dir = nrm([Math.cos(ang), 0.4 + 0.7 * Q(), Math.sin(ang)]),
        sl = 0.2 + 0.15 * Q(),
        st = Q();
      const n = [26, 11, 4][lod];
      for (let e = 0; e < n; e++) {
        const f = 0.1 + 0.9 * Q(),
          q = Q(),
          p = add(add(b, dir, sl * f), [gauss(Q), gauss(Q) * 0.7, gauss(Q)], 0.06);
        const d = add(dir, [gauss(Q) * 0.8, gauss(Q) * 0.6 - 0.1, gauss(Q) * 0.8]);
        const len = 0.06 * k * (0.75 + 0.5 * q),
          out = nrm([p[0], p[1] - 0.15, p[2]]);
        const N = nrm(add(add(out, dir, 0.6), [gauss(Q) * 0.3, 0.3, gauss(Q) * 0.3]));
        const shell = clamp(Math.hypot(p[0] / 0.9, (p[1] - 0.1) / 0.85, p[2] / 0.9), 0, 1.1);
        const ao = clamp((shell - 0.35) * 1.3 + 0.2 * f + 0.2 * (st - 0.5), 0.15, 1);
        leaf(
          m,
          p,
          d,
          len,
          len * 0.3,
          [gauss(Q) * 0.8, 1, gauss(Q) * 0.8],
          st < (tone > 0.7 ? 0.6 : 0.12) ? 1 : 0,
          clamp(tone * 0.4 + st * 0.3 + q * 0.3, 0, 1),
          ao,
          N,
          0.3,
          lod === 0 && e % 2 ? 1 : 2,
          0.2,
        );
      }
    }
  }
  return m;
}

//
function chip(m, R, c, r, part, rnd, lod, flat = 0.5) {
  const S = lod || r < 0.06 ? 4 : 5,
    ph = R() * 6.28,
    sx = 0.8 + 0.5 * R(),
    tilt = [(R() - 0.5) * 0.6, (R() - 0.5) * 0.6];
  const P = (a, rr, y) => {
    const x = Math.cos(a) * rr * sx,
      z = Math.sin(a) * rr;
    return [c[0] + x, c[1] + y + x * tilt[0] + z * tilt[1], c[2] + z];
  };
  const lo = [],
    hi = [];
  for (let e = 0; e < S; e++) {
    const a = ph + ((e + (R() - 0.5) * 0.5) / S) * 6.283,
      rr = r * (0.75 + 0.45 * R());
    lo.push(P(a, rr, -r * 0.35));
    hi.push(P(a + 0.3, rr * (0.45 + 0.35 * R()), r * flat * (0.7 + 0.6 * R())));
  }
  const face = (A, B, C, ao) => {
    let n = nrm(cross(sub(B, A), sub(C, A)));
    const mid = sub(
      A.map((v, i) => (v + B[i] + C[i]) / 3),
      [c[0], c[1] - r * 0.3, c[2]],
    );
    if (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] < 0) n = n.map((v) => -v);
    const i = m.n;
    [A, B, C].forEach((p, j) => m.vert(p, Z3, n, 0, ao[j], part, rnd));
    m.i.push(i, i + 1, i + 2);
  };
  for (let e = 0; e < S; e++) {
    const f = (e + 1) % S;
    face(lo[e], lo[f], hi[e], [0.2, 0.2, 1]);
    face(lo[f], hi[f], hi[e], [0.2, 1, 1]);
  }
  for (let e = 1; e < S - 1; e++) face(hi[0], hi[e], hi[e + 1], [1, 1, 1]);
}

//
export function grit(Mesh, seed, lod, dense = 1) {
  const R = rng(seed * 3 + 7),
    m = new Mesh();
  if (dense > 0.5) {
    //
    const S = [14, 10, 8][lod],
      rings = lod ? [0.5, 1] : [0.35, 0.7, 1],
      ph = R() * 6;
    const edge = Array.from({ length: S }, (_, j) => 0.85 + 0.2 * Math.sin((j / S) * 12.6 + ph) + 0.25 * (R() - 0.5));
    const c0 = m.vert([0, 0.04, 0], Z3, [0, 1, 0], 0, 0.5, 2, 0.5);
    let prev = -1;
    rings.forEach((f, k) => {
      const base = m.n,
        last = k === rings.length - 1;
      for (let j = 0; j < S; j++) {
        const a = (j / S) * 6.283,
          e = edge[j] * f;
        m.vert(
          [Math.cos(a) * e, last ? -0.25 : 0.035 + 0.02 * R(), Math.sin(a) * e],
          Z3,
          nrm([(R() - 0.5) * 0.5, 1, (R() - 0.5) * 0.5]),
          0,
          0.4 + 0.3 * R(),
          2,
          R(),
        );
      }
      for (let j = 0; j < S; j++) {
        const j1 = (j + 1) % S;
        if (!k) m.tri(c0, base + j, base + j1);
        else m.i.push(prev + j, base + j, base + j1, prev + j, base + j1, prev + j1);
      }
      prev = base;
    });
  }
  const n = Math.round([300, 90, 16][lod] * dense),
    grow = [1, 1.3, 1.8][lod];
  const groups = Array.from({ length: 6 }, () => [gauss(R) * 0.4, gauss(R) * 0.4, R()]);
  for (let i = 0; i < n; i++) {
    const G = groups[i % 6];
    let x, z;
    if (dense > 0.5) {
      const a = R() * 6.283,
        r = Math.sqrt(R()) * 1.1;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    } else {
      x = G[0] + gauss(R) * 0.2;
      z = G[1] + gauss(R) * 0.2;
    }
    const q = R(),
      r = (0.04 + 0.05 * q ** 2.2) * grow * (dense > 0.5 ? 1 : 1.3),
      kind = R();
    const part = kind < 0.35 + 0.3 * (G[2] > 0.6) ? 1 : kind > 0.95 ? 3 : 0;
    chip(m, R, [x, dense > 0.5 ? 0.04 : 0.005, z], r, part, R(), lod);
  }
  return m;
}

//
export const PALETTES = {
  sward: [
    [0.2, 0.16, 0.1],
    [0.09, 0.115, 0.045],
    [0.14, 0.11, 0.075],
    [0.12, 0.12, 0.06],
    [0.1, 0.085, 0.06],
    [0.23, 0.19, 0.135],
  ],
  heads: [
    [0.18, 0.15, 0.095],
    [0.11, 0.12, 0.055],
    [0.17, 0.14, 0.095],
    [0.14, 0.13, 0.075],
    [0.1, 0.085, 0.06],
    [0.22, 0.185, 0.14],
  ],
  forb: [
    [0.13, 0.065, 0.04],
    [0.068, 0.09, 0.038],
    [0.13, 0.1, 0.045],
    [0.09, 0.1, 0.04],
    [0.12, 0.06, 0.045],
    [0.3, 0.27, 0.23],
  ],
  bush: [
    [0.11, 0.07, 0.035],
    [0.055, 0.085, 0.033],
    [0.14, 0.09, 0.035],
    [0.08, 0.095, 0.035],
    [0.08, 0.065, 0.055],
    [0.1, 0.09, 0.07],
  ],
  bloom: [
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.33, 0.32, 0.28],
  ],
  bloom2: [
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.3, 0.22, 0.06],
  ],
  bloom3: [
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.08, 0.1, 0.04],
    [0.17, 0.13, 0.24],
  ],
  grit: [
    [0.09, 0.083, 0.078],
    [0.13, 0.122, 0.115],
    [0.065, 0.06, 0.058],
    [0.075, 0.07, 0.067],
    [0.065, 0.06, 0.055],
    [0.17, 0.16, 0.15],
  ],
};
