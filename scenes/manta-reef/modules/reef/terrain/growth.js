import { stream, mix, sstep, clamp } from './common.js';

export const KINDS = ['knobs', 'digits', 'crust', 'oscula', 'branch', 'tufts', 'spurs'];

function noise(seed) {
  const r = stream(seed),
    T = Float32Array.from({ length: 4096 }, () => r() * 2 - 1);
  const at = (i, j, k) => T[(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) >>> 20];
  return (x, y, z) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    let u = x - i,
      v = y - j,
      w = z - k;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    const a = mix(mix(at(i, j, k), at(i + 1, j, k), u), mix(at(i, j + 1, k), at(i + 1, j + 1, k), u), v);
    const b = mix(
      mix(at(i, j, k + 1), at(i + 1, j, k + 1), u),
      mix(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u),
      v,
    );
    return mix(a, b, w);
  };
}

class Mesh {
  constructor() {
    this.p = [];
    this.a = [];
    this.i = [];
    this.root = [0, 0, 0];
  }
  at(x, z, id) {
    this.root = [x, z, id];
  }
  v(x, y, z, ao, tip) {
    this.p.push(x, y, z);
    this.a.push(ao, tip, ...this.root);
    return this.p.length / 3 - 1;
  }
  t(a, b, c) {
    this.i.push(a, b, c);
  }
}

function shell(M, cx, cz, segs, rings, prof, lean = [0, 0]) {
  const put = (f, ang) => {
    const [r, y, ao, tip] = prof(f, ang),
      l = Math.max(y, 0);
    return M.v(cx + Math.cos(ang) * r + lean[0] * l, y, cz + Math.sin(ang) * r + lean[1] * l, ao, tip);
  };
  const c = put(0, 0);
  let prev = null;
  for (let k = 1; k <= rings; k++) {
    const ring = [];
    for (let s = 0; s < segs; s++) ring.push(put(k / rings, (s / segs) * Math.PI * 2));
    for (let s = 0; s < segs; s++) {
      const n = (s + 1) % segs;
      if (!prev) M.t(c, ring[n], ring[s]);
      else {
        M.t(prev[s], prev[n], ring[n]);
        M.t(prev[s], ring[n], ring[s]);
      }
    }
    prev = ring;
  }
}

const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function tube(M, pts, rad, segs, ao0 = 0.5, wob = null) {
  let prev = null,
    up = [0.3, 1, 0.2];
  const n = pts.length;
  for (let k = 0; k < n; k++) {
    const a = pts[Math.max(0, k - 1)],
      b = pts[Math.min(n - 1, k + 1)];
    const d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const u = norm(cross(d, up)),
      w = cross(d, u);
    up = w;
    const ring = [],
      f = k / (n - 1);
    for (let s = 0; s < segs; s++) {
      const an = (s / segs) * Math.PI * 2,
        rr = rad[k] * (wob ? wob(k, s) : 1),
        c = Math.cos(an) * rr,
        sn = Math.sin(an) * rr;
      const oy = u[1] * c + w[1] * sn;
      ring.push(
        M.v(
          pts[k][0] + u[0] * c + w[0] * sn,
          pts[k][1] + oy,
          pts[k][2] + u[2] * c + w[2] * sn,
          mix(ao0, 1, sstep(0, 0.8, f)) * (0.85 + 0.15 * clamp(oy / (rr + 1e-3), -1, 1)),
          f,
        ),
      );
    }
    if (prev)
      for (let s = 0; s < segs; s++) {
        const q = (s + 1) % segs;
        M.t(prev[s], prev[q], ring[q]);
        M.t(prev[s], ring[q], ring[s]);
      }
    prev = ring;
  }
}

function knob(M, x, z, rad, h, segs, lod, lean, flare, N, o, rough = 0.15, taper = 0.15, y0 = 0) {
  const capH = Math.min(rad * 0.9, h * 0.8),
    stem = h - capH;
  const prof = lod
    ? [
        [0.72, stem + capH * 0.7],
        [1, stem * 0.7],
        [1 + flare, -1],
      ]
    : [
        [0.5, stem + capH * 0.87],
        [0.85, stem + capH * 0.5],
        [1, stem],
        [1.04, stem * 0.5],
        [1 + flare * 0.4, stem * 0.12],
        [1 + flare, -1],
      ];
  const foot = -Math.max(rad * 1.2, 0.2);
  const bx = N(o, 1.5, 2.5) * 0.4,
    bz = N(o, 4.5, 0.5) * 0.4;
  const put = (pr, py, an) => {
    const yy = py < 0 && pr > 1 ? foot : py;
    const c = Math.cos(an),
      s = Math.sin(an),
      t = clamp(yy / h, 0, 1);
    const rr = rad * pr * (1 - taper * t) * (1 + rough * N(c * 1.1 + o, t * 1.8, s * 1.1));
    const l = Math.max(yy, 0),
      bend = Math.sin(t * 3.1) * rad;
    return M.v(
      x + c * rr + lean[0] * l + bx * bend,
      yy + y0 * t,
      z + s * rr + lean[1] * l + bz * bend,
      mix(0.6, 1, sstep(0, 0.7, t)),
      t,
    );
  };
  const c = put(0, h, 0);
  let prev = null;
  for (const [pr, py] of prof) {
    const ring = [];
    for (let s = 0; s < segs; s++) ring.push(put(pr, py, (s / segs) * Math.PI * 2));
    for (let s = 0; s < segs; s++) {
      const n = (s + 1) % segs;
      if (!prev) M.t(c, ring[n], ring[s]);
      else {
        M.t(prev[s], prev[n], ring[n]);
        M.t(prev[s], ring[n], ring[s]);
      }
    }
    prev = ring;
  }
}

function mound(M, R, N, { lobes, spread, h, rad, segs, rings, rough = 0.15, el = 1, flat = 9, ao = 0.8, sharp = 1.5 }) {
  const id = R(0, 1),
    o = R(0, 50),
    L = [];
  for (let k = 0; k < lobes; k++) {
    const a = k * 2.4 + R(-0.5, 0.5),
      d = k ? spread * Math.sqrt((k + 0.3) / lobes) : 0;
    L.push([
      Math.cos(a) * d,
      Math.sin(a) * d * el,
      rad * R(0.8, 1.2) * (k ? 1 : 1.15),
      h * R(0.7, 1.15) * (1.1 - 0.5 * d),
    ]);
  }
  const tilt = R(0, 6.28),
    tc = Math.cos(tilt),
    ts = Math.sin(tilt);
  const ext = spread + rad * 1.05;
  const H = (x, z) => {
    let s = 0;
    for (const [lx, lz, lr, lh] of L) {
      const q = ((x - lx) ** 2 + (z - lz) ** 2) / (lr * lr);
      if (q < 1) {
        const v = lh * (1 - Math.pow(q, sharp)) ** 1.3;
        s = Math.max(s, v) + 0.3 * Math.min(s, v);
      }
    }
    s *= 1 + rough * 2 * N(x * 2.0 + o, 0.5, z * 2.0);
    const cap = flat * h + (x * tc + z * ts) * 0.25 * h,
      k = 0.25 * h;
    const t = clamp(0.5 + (0.5 * (cap - s)) / k, 0, 1);
    return Math.max(0, mix(cap, s, t) - k * t * (1 - t));
  };
  const put = (f, an) => {
    const e = 1 + 0.12 * Math.sin(an * 3 + o) + 0.08 * Math.sin(an * 5 - o);
    const rr = ext * f * e,
      x = Math.cos(an) * rr,
      z = Math.sin(an) * rr * el;
    M.at(x, z, id);
    const hh = H(x, z) * (1 - sstep(0.7, 1, f));
    const y = hh - 0.05 - 0.35 * sstep(0.7, 1, f);
    return M.v(x, y, z, mix(ao, 1, sstep(0, h * 0.7, hh)), clamp(hh / h, 0, 1));
  };
  const c = put(0, 0);
  let prev = null;
  for (let k = 1; k <= rings; k++) {
    const ring = [];
    for (let s = 0; s < segs; s++) ring.push(put(k / rings, ((s + (k & 1) * 0.5) / segs) * Math.PI * 2));
    for (let s = 0; s < segs; s++) {
      const n = (s + 1) % segs;
      if (!prev) M.t(c, ring[n], ring[s]);
      else if (k & 1) {
        M.t(prev[s], prev[n], ring[s]);
        M.t(prev[n], ring[n], ring[s]);
      } else {
        M.t(prev[s], prev[n], ring[n]);
        M.t(prev[s], ring[n], ring[s]);
      }
    }
    prev = ring;
  }
  return H;
}

function build(kind, seed, lod) {
  const r = stream(seed),
    R = (a, b) => a + (b - a) * r(),
    N = noise(seed),
    M = new Mesh();
  const S = (n) => (lod ? Math.max(5, Math.round(n * 0.6)) : n);
  const G = (s, g) =>
    lod ? { segs: Math.round(s * 0.6), rings: Math.max(4, Math.round(g * 0.65)) } : { segs: s, rings: g };
  const spot = (k, n, spread = 0.9) => {
    const a = k * 2.4 + R(-0.6, 0.6),
      d = spread * Math.sqrt((k + r() * 0.8) / n);
    return [Math.cos(a) * d, Math.sin(a) * d, d];
  };
  if (kind === 'knobs') {
    const H = mound(M, R, N, { lobes: 5, spread: 0.45, h: 0.26, rad: 0.55, ...G(14, 5) });
    const n = 7 + ((r() * 5) | 0),
      tall = R(0.65, 1.15),
      base = R(0.15, 0.21),
      taper = R(0.1, 0.4),
      lx = R(-0.3, 0.3),
      lz = R(-0.3, 0.3);
    for (let k = 0; k < n; k++) {
      const a = R(0, 6.283),
        d = 0.72 * Math.sqrt(r()),
        x = Math.cos(a) * d,
        z = Math.sin(a) * d;
      const rad = base * R(0.6, 1.35) * (1.1 - 0.35 * d);
      M.at(x, z, r());
      knob(
        M,
        x,
        z,
        rad,
        rad * tall * R(0.55, 1.5) + H(x, z) * 0.8,
        S(8),
        lod,
        [x * 0.5 + lx + R(-0.3, 0.3), z * 0.5 + lz + R(-0.3, 0.3)],
        1.0,
        N,
        k * 7.3,
        R(0.2, 0.32),
        taper * R(0.6, 1.3),
      );
    }
  } else if (kind === 'digits') {
    mound(M, R, N, { lobes: 4, spread: 0.4, h: 0.24, rad: 0.55, ...G(12, 4) });
    const n = 9 + ((r() * 5) | 0),
      tall = R(0.55, 0.9),
      rad = R(0.13, 0.17),
      taper = R(0.1, 0.3);
    for (let k = 0; k < n; k++) {
      const [x, z, d] = spot(k, n, 0.6);
      M.at(x, z, r());
      knob(
        M,
        x,
        z,
        rad * R(0.75, 1.25),
        tall * (1.15 - d * 0.7) * R(0.6, 1.2),
        S(8),
        lod,
        [x * 1.1 + R(-0.3, 0.3), z * 1.1 + R(-0.3, 0.3)],
        0.7,
        N,
        k * 5.1,
        0.2,
        taper,
      );
    }
  } else if (kind === 'crust') {
    mound(M, R, N, {
      lobes: 6,
      spread: 0.55,
      h: 0.3,
      rad: 0.45,
      rough: 0.2,
      el: R(0.6, 1),
      flat: 0.8,
      ao: 0.88,
      sharp: 1.8,
      ...G(18, 7),
    });
  } else if (kind === 'oscula') {
    const n = 2 + ((r() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const [x, z] = spot(k, n, 0.6),
        rad = R(0.22, 0.34),
        h = R(0.2, 0.4),
        lean = [R(-0.3, 0.3), R(-0.3, 0.3)];
      M.at(x, z, r());
      const prof = [
        [0, 0.45, 0.2, 0],
        [0.35, 0.6, 0.3, 0],
        [0.45, 1, 1, 1],
        [0.7, 0.95, 1, 1],
        [0.95, 0.45, 0.85, 0.5],
        [1.6, -1, 0.75, 0],
      ];
      shell(
        M,
        x,
        z,
        S(10),
        prof.length - 1,
        (f, an) => {
          const [pr, py, ao, tip] = prof[Math.round(f * (prof.length - 1))];
          return [rad * pr * (1 + 0.12 * Math.sin(an * 3 + k)), py < 0 ? -0.3 : h * py, ao, tip];
        },
        lean,
      );
    }
  } else if (kind === 'branch') {
    const n = 1 + ((r() * 2.5) | 0);
    for (let k = 0; k < n; k++) {
      const [x, z] = spot(k, n, 0.4),
        a = R(0, 6.28),
        c = Math.cos(a),
        s = Math.sin(a);
      const len = R(0.8, 1.2),
        rad = R(0.13, 0.18),
        lift = R(0.1, 0.4),
        bend = R(-0.15, 0.15);
      M.at(x, z, r());
      const P = (t) => {
        const f = (t - 0.45) * len,
          o = bend * Math.sin(t * 3);
        return [x + c * f - s * o, -0.22 + lift * t * t + 0.25 * t, z + s * f + c * o];
      };
      const wob = (i, j) => 1 + 0.12 * N(i * 1.3 + k * 5, j * 0.9, 0.5);
      const ts = lod ? [0, 0.5, 1, 1.04] : [0, 0.3, 0.6, 0.85, 1, 1.04];
      tube(
        M,
        ts.map(P),
        ts.map((t, i) => (i === ts.length - 1 ? 0.02 : rad * (1.2 - 0.35 * t))),
        S(7),
        0.7,
        wob,
      );
      if (r() < 0.7) {
        const q0 = P(0.55),
          sg = r() < 0.5 ? 1 : -1,
          e = norm([c * 0.6 - s * sg, 0.4 + lift, s * 0.6 + c * sg]),
          bl = len * R(0.3, 0.45);
        const Q = (t) => q0.map((v, i) => v + e[i] * bl * t);
        tube(M, [Q(0), Q(0.6), Q(1), Q(1.08)], [rad * 0.85, rad * 0.75, rad * 0.65, 0.02], S(6), 0.8, wob);
      }
    }
  } else if (kind === 'tufts') {
    mound(M, R, N, {
      lobes: 6,
      spread: 0.55,
      h: 0.3,
      rad: 0.42,
      rough: 0.3,
      el: R(0.7, 1),
      ao: 0.9,
      sharp: 1.2,
      ...G(18, 7),
    });
  } else {
    const big = r() < 0.5;
    mound(M, R, N, {
      lobes: big ? 3 : 5,
      spread: big ? 0.35 : 0.5,
      h: big ? 0.55 : 0.45,
      rad: big ? 0.75 : 0.55,
      rough: 0.2,
      el: R(0.65, 1),
      flat: R(0.8, 1.3),
      ao: 0.85,
      sharp: 1.4,
      ...G(20, 8),
    });
  }
  return M;
}

export const VARIANTS = 3;

export function buildLibrary(seed) {
  const list = [];
  for (let lod = 0; lod < 2; lod++)
    KINDS.forEach((k, ki) => {
      for (let v = 0; v < VARIANTS; v++) list.push(build(k, seed * 100 + ki * 10 + v + 1, lod));
    });
  let nv = 0,
    ni = 0;
  for (const m of list) {
    nv += m.p.length / 3;
    ni += m.i.length;
  }
  const V = new Float32Array(nv * 8),
    V8 = new Int8Array(V.buffer),
    I = new Uint32Array(ni),
    ranges = [];
  let base = 0,
    at = 0;
  for (const m of list) {
    const n = m.p.length / 3,
      P = m.p,
      Nn = new Float32Array(n * 3);
    for (let t = 0; t < m.i.length; t += 3) {
      const a = m.i[t] * 3,
        b = m.i[t + 1] * 3,
        c = m.i[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const o of [a, b, c]) {
        Nn[o] += nx;
        Nn[o + 1] += ny;
        Nn[o + 2] += nz;
      }
    }
    for (let v = 0; v < n; v++) {
      const l = Math.hypot(Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2]) || 1,
        w = (base + v) * 8;
      V[w] = P[v * 3];
      V[w + 1] = P[v * 3 + 1];
      V[w + 2] = P[v * 3 + 2];
      for (let k = 0; k < 3; k++) V8[w * 4 + 12 + k] = Math.round((Nn[v * 3 + k] / l) * 127);
      V8[w * 4 + 15] = Math.round(clamp(m.a[v * 5], 0, 1) * 127);
      for (let k = 0; k < 4; k++) V[w + 4 + k] = m.a[v * 5 + 1 + ((k + 1) % 4)];
    }
    ranges.push({ first: at, count: m.i.length });
    for (let t = 0; t < m.i.length; t++) I[at++] = m.i[t] + base;
    base += n;
  }
  return { V, I, ranges };
}

export const AWORDS = 16;
export const GEND = 13;
const SIZE = [
  [0.04, 0.095],
  [0.05, 0.11],
  [0.06, 0.11],
  [0.05, 0.09],
  [0.07, 0.12],
  [0.07, 0.12],
  [0.07, 0.15],
];
const REACH = [0.8, 1, 0.6, 0.7, 0.8, 0.55, 1];

export function scatterCluster(env, e0, e1, seed, density) {
  const { vf, vs8, vb, ib, sdf, cover, zone, coral } = env;
  const rnd = stream(seed),
    out = [],
    placed = [];
  let acc = rnd();
  let a = 0,
    b = 0,
    c = 0,
    A = 0,
    B = 0,
    C = 0,
    r0 = 0,
    r1 = 0,
    r2 = 0;
  const by = (k) => (vb[A + k] * r0 + vb[B + k] * r1 + vb[C + k] * r2) / 255;
  const sb = (k) => vs8[A + k] * r0 + vs8[B + k] * r1 + vs8[C + k] * r2;
  const W = [0, 0, 0];
  const site = (s1, s2, col, shaded) => {
    r1 = s1;
    r2 = s2;
    r0 = 1 - r1 - r2;
    const q0 = rnd(),
      q1 = rnd();
    const free = by(22),
      rise = by(20) * 4;
    if (free < 0.6 || rise < 0.05) return;
    const x = vf[a] * r0 + vf[b] * r1 + vf[c] * r2,
      y = vf[a + 1] * r0 + vf[b + 1] * r1 + vf[c + 1] * r2,
      z = vf[a + 2] * r0 + vf[b + 2] * r1 + vf[c + 2] * r2;
    let nx = sb(12),
      ny = sb(13),
      nz = sb(14);
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const sky = by(17),
      cav = by(18);
    let kind = -1,
      size = 0;
    if (col) {
      if (!shaded) {
        if (col.pat < 0.45 && ny > -0.1 && col.rad > 0.035) kind = 1;
        else if (col.pat > 0.55 || col.pat < 0.45) kind = 0;
        if (kind === 0 && q0 > 0.3 + 0.45 * zone(x * 0.6 + 3.7, y * 0.6, z * 0.6)) kind = -1;
        if (kind >= 0) size = clamp(col.rad * (kind === 1 ? 0.85 : 0.65 + 0.3 * q1), SIZE[kind][0], SIZE[kind][1]);
      } else if (col.keep >= 0.5 && col.keep < 0.875 && q0 < 0.7) kind = 3;
    } else {
      let pick = q0 * 1.7;
      W[2] = 0.9 * (1.3 - zone(x, y, z));
      if (pick < W[2]) kind = 2;
      else {
        pick -= W[2];
        const w4 = 0.04 + 0.5 * by(21) + 0.06 * cav;
        if (pick < w4) kind = 4;
        else if ((pick -= w4) < 1.16) {
          const expo = clamp(sky * 1.1 + ny * 0.25 - cav * 0.3, 0, 1),
            zn2 = zone(x * 0.7 + 9.1, y * 0.7, z * 0.7);
          const w5 = 0.3 * (0.4 + expo) * (1.2 - zn2);
          if (pick < w5) kind = 5;
          else if (pick - w5 < (0.2 + 0.45 * zn2) * (ny > -0.3 ? 1 : 0.3)) kind = 6;
        }
      }
      if (kind < 0) return;
      const hit = cover(x, y, z, sb(29), sb(30), sb(31), sky, cav);
      if (hit.col) {
        const cl = hit.col;
        if (hit.shade > 0.5 || cl.rad < 0.07 || (cl.pat > 0.45 && cl.pat < 0.6) || q1 > 0.6) return;
        kind = cl.pat < 0.4 && ny > -0.1 ? 1 : 0;
        size = 0.05 + 0.06 * q1;
        if (kind === 0) {
          if (q1 > 0.35) return;
          size = 0.04 + 0.1 * q1;
        }
      }
    }
    if (kind < 0) return;
    const sz = SIZE[kind];
    if (!size) size = sz[0] + (sz[1] - sz[0]) * q1 * q1;
    for (let k = 0; k < placed.length; k += 4) {
      const dx = placed[k] - x,
        dy = placed[k + 1] - y,
        dz = placed[k + 2] - z,
        m = (placed[k + 3] + size) * 0.8;
      if (dx * dx + dy * dy + dz * dz < m * m) return;
    }
    if (coral && coral(x + nx * 0.04, y + ny * 0.04, z + nz * 0.04) < 0.04 + size * 0.5) return;
    let rx = 0,
      ry = 1;
    if (Math.abs(ny) > 0.9) {
      rx = 1;
      ry = 0;
    }
    let tx = ry * nz,
      ty = -rx * nz,
      tz = rx * ny - ry * nx;
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    tx /= tl;
    ty /= tl;
    tz /= tl;
    const bx = ty * nz - tz * ny,
      byy = tz * nx - tx * nz,
      bz = tx * ny - ty * nx;
    const rr = size * 0.8,
      d0 = sdf(x, y, z);
    const S = (u, v) =>
      clamp(d0 - sdf(x + (tx * u + bx * v) * rr, y + (ty * u + byy * v) * rr, z + (tz * u + bz * v) * rr), -rr, rr);
    const tol = kind < 2 ? 1.4 : 1,
      lim = rr * 0.45 * tol;
    const p1 = S(1, 0);
    if (Math.abs(p1) > lim) return;
    const m1 = S(-1, 0);
    if (Math.abs(m1) > lim) return;
    const p2 = S(0, 1);
    if (Math.abs(p2) > lim) return;
    const m2 = S(0, -1);
    if (Math.abs(m2) > lim) return;
    const fit = [(p1 - m1) / (2 * rr), (p2 - m2) / (2 * rr), (p1 + m1) / (rr * rr), (p2 + m2) / (rr * rr)];
    const maxErr = (0.012 + size * 0.1) * tol;
    for (let k = 0; k < 4; k++) {
      const u = k & 1 ? 0.7 : -0.7,
        v = k & 2 ? 0.7 : -0.7,
        lx = u * rr,
        lz = v * rr;
      if (Math.abs(S(u, v) - (fit[0] * lx + fit[1] * lz + 0.5 * (fit[2] * lx * lx + fit[3] * lz * lz))) > maxErr)
        return;
    }
    if (sdf(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06) < 0.02) return;
    const q2 = rnd(),
      q3 = rnd(),
      q4 = rnd(),
      q5 = rnd();
    const end = GEND * (0.8 + 0.2 * q4) * REACH[kind] * clamp(0.6 + size * 4, 0.75, 1);
    placed.push(x, y, z, size);
    const ux = sb(29),
      uy = sb(30),
      uz = sb(31),
      pl = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    out.push({
      damp: sb(15) / 127,
      pn: [ux / pl, uy / pl, uz / pl],
      x,
      y,
      z,
      nx,
      ny,
      nz,
      fit,
      light: [by(16), sky, cav, rise / 4],
      size,
      yaw: q2,
      id: q3,
      tone: by(28),
      kind,
      form: kind * VARIANTS + ((q5 * VARIANTS) | 0),
      free,
      end,
    });
  };
  for (let e = e0; e < e1; e += 3) {
    a = ib[e] * 8;
    b = ib[e + 1] * 8;
    c = ib[e + 2] * 8;
    A = a * 4;
    B = b * 4;
    C = c * 4;
    if (vb[A + 22] + vb[B + 22] + vb[C + 22] < 300) continue;
    const ux = vf[b] - vf[a],
      uy = vf[b + 1] - vf[a + 1],
      uz = vf[b + 2] - vf[a + 2],
      vx = vf[c] - vf[a],
      vy = vf[c + 1] - vf[a + 1],
      vz = vf[c + 2] - vf[a + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
    const t = 1 / 3;
    const mx = (vf[a] + vf[b] + vf[c]) * t,
      my = (vf[a + 1] + vf[b + 1] + vf[c + 1]) * t,
      mz = (vf[a + 2] + vf[b + 2] + vf[c + 2]) * t;
    const hit = cover(
      mx,
      my,
      mz,
      vs8[A + 29] + vs8[B + 29] + vs8[C + 29],
      vs8[A + 30] + vs8[B + 30] + vs8[C + 30],
      vs8[A + 31] + vs8[B + 31] + vs8[C + 31],
      vb[A + 17] / 255,
      vb[A + 18] / 255,
    );
    if (hit.col && hit.pure && hit.col.rad > 0.03) {
      const wx = hit.cx - vf[a],
        wy = hit.cy - vf[a + 1],
        wz = hit.cz - vf[a + 2];
      const d00 = ux * ux + uy * uy + uz * uz,
        d01 = ux * vx + uy * vy + uz * vz,
        d11 = vx * vx + vy * vy + vz * vz;
      const d20 = wx * ux + wy * uy + wz * uz,
        d21 = wx * vx + wy * vy + wz * vz,
        den = d00 * d11 - d01 * d01;
      if (den > 1e-12) {
        const s1 = (d11 * d20 - d01 * d21) / den,
          s2 = (d00 * d21 - d01 * d20) / den;
        if (s1 >= 0 && s2 >= 0 && s1 + s2 <= 1) site(s1, s2, hit.col, hit.shade > 0.5);
      }
    }
    acc += area * density;
    while (acc >= 1) {
      acc -= 1;
      let s1 = rnd(),
        s2 = rnd();
      if (s1 + s2 > 1) {
        s1 = 1 - s1;
        s2 = 1 - s2;
      }
      site(s1, s2, null, false);
    }
  }
  const buf = new ArrayBuffer(out.length * AWORDS * 4),
    F = new Float32Array(buf),
    U = new Uint8Array(buf),
    I8 = new Int8Array(buf);
  const q = (v) => Math.round(clamp(v, 0, 1) * 255);
  out.forEach((o, k) => {
    const w = k * AWORDS,
      b = w * 4;
    F[w] = o.x;
    F[w + 1] = o.y;
    F[w + 2] = o.z;
    F[w + 3] = o.size;
    I8[b + 16] = Math.round(o.nx * 127);
    I8[b + 17] = Math.round(o.ny * 127);
    I8[b + 18] = Math.round(o.nz * 127);
    I8[b + 19] = o.kind;
    for (let i = 0; i < 4; i++) U[b + 20 + i] = q(o.light[i]);
    U[b + 24] = q(o.yaw);
    U[b + 25] = q(o.id);
    U[b + 26] = q(o.tone);
    U[b + 27] = q(o.free);
    F[w + 7] = o.end;
    F.set(o.fit, w + 8);
    for (let i = 0; i < 3; i++) I8[b + 48 + i] = Math.round(o.pn[i] * 127);
    I8[b + 51] = Math.round(o.damp * 127);
  });
  return { n: out.length, W: new Uint32Array(buf), form: Uint8Array.from(out, (o) => o.form) };
}
