import { Mesh, makeRng, X, scale } from '../../../gen/kit.js';
import { OUTLINE, CELLS } from './soilA-atlas.js';

const TAU = Math.PI * 2,
  sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const lerp = (a, b, t) => a + (b - a) * t;

function sheet(m, r, key, o) {
  const [c0, , out, W, kind, stalk] = CELLS[key],
    prof = OUTLINE[out],
    nu = o.nu ?? 4,
    nv = o.nv ?? 8;
  m.ex = [kind, r(), o.bias || 0, c0 + (o.cell || 0)];
  const ph = r() * 9,
    ph2 = r() * 9,
    curlS = [(o.curl || 0) * r.range(0.75, 1.25), (o.curl || 0) * r.range(0.75, 1.25)];
  const S = [];
  let y = 0,
    z = 0,
    x = 0;
  const seg = 24;
  const pitch = (v) => (o.arch || 0) * (0.5 - v) * 2 + (o.lift || 0) * ss(0.45, 1, v) * 1.6;
  for (let i = 0; i <= seg; i++) {
    const v = i / seg,
      p = pitch(v),
      hd = (o.bend || 0) * (v - 0.5) * 1.5;
    S.push([x, y, z, p, hd]);
    const d = 1 / seg;
    x += Math.sin(hd) * Math.cos(p) * d;
    y += Math.sin(p) * d;
    z += Math.cos(hd) * Math.cos(p) * d;
  }
  const at = (v) => {
    const f = sat(v) * seg,
      i = Math.min(seg - 1, f | 0),
      t = f - i;
    return S[i].map((a, k) => lerp(a, S[i + 1][k], t));
  };
  const env = (v) => {
    let e = 0;
    for (let k = -2; k <= 2; k++) {
      const q = (v + (k * 0.5) / nv - stalk) / (1 - stalk);
      if (q > 0 && q < 1) e = Math.max(e, prof(q));
    }
    return Math.min(1, Math.max(0.12, e * 1.12 + 0.06));
  };
  const b0 = m.n,
    i0 = m.ni;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      e = o.full ? 1 : env(v),
      [px, py, pz, p, hd] = at(v),
      ch = Math.cos(hd),
      sh = Math.sin(hd),
      cp = Math.cos(p),
      sp = Math.sin(p);
    const tw = (o.twist || 0) * (v - 0.3),
      ct = Math.cos(tw),
      st = Math.sin(tw),
      grow = ss(0, stalk + 0.15, v);
    for (let i = 0; i <= nu; i++) {
      const s = (i / nu) * 2 - 1,
        a = Math.abs(s) * e,
        sd = s < 0 ? 0 : 1,
        sg = s < 0 ? -1 : 1,
        dist = a * W;
      let cx = 0,
        cy = 0;
      const k = (curlS[sd] * (0.55 + 0.9 * v)) / W;
      for (let q = 0; q < 5; q++) {
        const f = ((q + 0.5) / 5) * dist,
          ang = ((o.fold || 0) + k * f) * grow;
        cx += (Math.cos(ang) * dist) / 5;
        cy += (Math.sin(ang) * dist) / 5;
      }
      cy +=
        (o.wave || 0) * a * a * Math.sin(v * 11 + ph + sd * 2) +
        (o.crumple || 0) * Math.sin(v * 17 + s * 4 + ph2) * Math.sin(s * 5 - v * 9 + ph);
      const lx = cx * sg,
        rx = lx * ct - cy * st,
        ry = lx * st + cy * ct;
      m.v(px + rx * ch - ry * sh * sp, py + ry * cp, pz - rx * sh - ry * ch * sp, 0, 1, 0, 0.5 + 0.5 * a * sg, v);
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = b0 + j * (nu + 1) + i,
        c = a + nu + 1;
      m.quad(a, c, c + 1, a + 1);
    }
  m.smooth(b0, i0);
}

function stick(m, P, r0, r1, seg = 4, flat = 1) {
  const b = m.n,
    i0 = m.ni,
    n = P.length;
  let L = 0;
  for (let i = 0; i < n; i++) {
    const A = P[Math.max(0, i - 1)],
      B = P[Math.min(n - 1, i + 1)];
    let tx = B[0] - A[0],
      ty = B[1] - A[1],
      tz = B[2] - A[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    let sx = tz,
      sz = -tx;
    const sl = Math.hypot(sx, sz) || 1;
    sx /= sl;
    sz /= sl;
    const ux = ty * sz,
      uy = tz * sx - tx * sz,
      uz = -ty * sx;
    if (i) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
    const rr = lerp(r0, r1, i / (n - 1));
    for (let k = 0; k < seg; k++) {
      const a = ((k + 0.25) / seg) * TAU,
        c = Math.cos(a),
        s = Math.sin(a) * flat;
      m.v(
        P[i][0] + (sx * c + ux * s) * rr,
        P[i][1] + uy * s * rr,
        P[i][2] + (sz * c + uz * s) * rr,
        0,
        1,
        0,
        k / seg,
        L,
      );
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = b + i * seg + k,
        c = b + i * seg + ((k + 1) % seg);
      m.quad(a, c, c + seg, a + seg);
    }
  m.smooth(b, i0);
}

function settle(m, o = {}) {
  const d = m.d,
    n = m.n;
  if (o.flip)
    for (let i = 0; i < n; i++) {
      d[i * 20] *= -1;
      d[i * 20 + 1] *= -1;
      d[i * 20 + 3] *= -1;
      d[i * 20 + 4] *= -1;
    }
  if (o.roll || o.pitch) {
    const R = X.mul(X.rotZ(o.roll || 0), X.rotX(o.pitch || 0));
    for (let i = 0; i < n; i++)
      for (const k of [0, 3]) {
        const q = i * 20 + k,
          x = d[q],
          y = d[q + 1],
          z = d[q + 2];
        d[q] = R[0] * x + R[1] * y + R[2] * z;
        d[q + 1] = R[4] * x + R[5] * y + R[6] * z;
        d[q + 2] = R[8] * x + R[9] * y + R[10] * z;
      }
  }
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9,
    y1 = -1e9;
  const ys = [];
  for (let i = 0; i < n; i++) {
    const q = i * 20;
    x0 = Math.min(x0, d[q]);
    x1 = Math.max(x1, d[q]);
    y1 = Math.max(y1, d[q + 1]);
    z0 = Math.min(z0, d[q + 2]);
    z1 = Math.max(z1, d[q + 2]);
    if (!o.inside || o.inside(d[q + 6], d[q + 7])) ys.push(d[q + 1]);
  }
  if (!ys.length) for (let i = 0; i < n; i++) ys.push(d[i * 20 + 1]);
  ys.sort((a, b) => a - b);
  const y0 = ys[Math.floor(ys.length * (o.inside ? 0.06 : 0))];
  const k = 1 / Math.max(x1 - x0, z1 - z0),
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    sink = o.sink ?? 0.004;
  const H = (y1 - y0) * k;
  for (let i = 0; i < n; i++) {
    const q = i * 20;
    d[q] = (d[q] - cx) * k;
    d[q + 2] = (d[q + 2] - cz) * k;
    let y = Math.max(0, (d[q + 1] - y0) * k);
    y = y < 0.02 ? y * 0.5 : y - 0.01;
    d[q + 1] = y - sink;
    d[q + 11] *= lerp(o.ao0 ?? 0.6, 1, ss(0, Math.max(0.08, Math.min(0.2, H)), y));
  }
  return m;
}
const within = (key) => {
  const [, , out, , , stalk] = CELLS[key],
    prof = OUTLINE[out];
  return (u, v) => {
    const t = (v - stalk) / (1 - stalk);
    return t > 0.08 && t < 0.9 && Math.abs(u * 2 - 1) <= prof(t) * 0.8 + 0.02;
  };
};

const POSES = [
  { fold: 0.25, curl: 0.95, arch: 0.15, lift: 0.4, wave: 0.02, twist: 0.35, crumple: 0.006 },
  { fold: 0.3, curl: 1.15, arch: -0.25, lift: 0.4, wave: 0.02, twist: 0.35, crumple: 0.006 },
  { fold: 0.36, curl: 1.5, arch: -0.2, lift: 0.45, wave: 0.015, twist: 0.45, roll: 0.25, crumple: 0.006 },
  { fold: 0.32, curl: 1.3, arch: -0.4, wave: 0.02, twist: 0.3, flip: 1, crumple: 0.006 },
  { fold: 0.3, curl: 1.2, arch: 0.1, lift: 0.6, wave: 0.025, twist: 0.9, bend: 0.3, crumple: 0.008 },
  { fold: 0.22, curl: 1.05, arch: 0.08, lift: 0.4, wave: 0.03, twist: 0.45, crumple: 0.012, bias: 0.15 },
];

function thicken(m, t) {
  const src = new Mesh(m.n);
  src.add(m);
  const d = src.d;
  for (let i = 0; i < src.n; i++) {
    const q = i * 20;
    d[q] -= d[q + 3] * t;
    d[q + 1] -= d[q + 4] * t;
    d[q + 2] -= d[q + 5] * t;
    d[q + 8] *= 0.8;
    d[q + 9] *= 0.76;
    d[q + 10] *= 0.74;
    d[q + 11] *= 0.9;
  }
  m.add(src);
}

function leaf(r, spec, pose, lod) {
  const m = new Mesh(256),
    P = POSES[pose],
    c = spec.stiff ?? 1,
    key = spec.cells[pose % spec.cells.length];
  m.col = spec.col;
  const thin = CELLS[key][3] < 0.15;
  sheet(m, r, key, {
    ...P,
    nu: thin ? 2 : lod > 0 ? 6 : 4,
    nv: lod > 1 ? 10 : lod > 0 ? 8 : 6,
    curl: P.curl * c,
    fold: P.fold * c,
    twist: P.twist * r.sign() * r.range(0.6, 1.2),
    bend: (P.bend || 0.12) * r.sign(),
    crumple: lod ? P.crumple * 0.7 : 0,
  });
  settle(m, { flip: P.flip, roll: (P.roll || 0) * r.sign(), inside: within(key) });
  if (lod > 1) thicken(m, 0.004);
  return m;
}
function frond(r, col, v, lod) {
  const m = new Mesh(128);
  m.col = col;
  sheet(m, r, 'fern', {
    cell: v,
    nu: lod ? 4 : 2,
    nv: lod ? 8 : 5,
    fold: 0.35 + 0.1 * v,
    curl: 0.6 + 0.3 * (v === 1),
    arch: -0.2,
    lift: 0.4 + 0.2 * v,
    bend: r.range(-0.4, 0.4),
    twist: r.range(-0.5, 0.5),
    wave: 0.03,
    crumple: 0.015,
  });
  return settle(m, { inside: within('fern') });
}
function petals(r, col, v, lod) {
  const m = new Mesh(128);
  if (v === 0) {
    m.col = col;
    sheet(m, r, 'floret', { cell: 1, full: 1, nu: 4, nv: 4, fold: 0.35, curl: 0.6, arch: -0.5, wave: 0.08 });
  } else
    for (let i = 0; i < (v === 1 ? 3 : 1); i++) {
      const b = new Mesh(32);
      b.col = scale(col, r.range(0.85, 1.1));
      sheet(b, r, 'petal', {
        cell: i % 2,
        nu: 2,
        nv: 3,
        fold: 0.2,
        curl: r.range(0.5, 1.1),
        arch: -0.3,
        wave: 0.06,
        bias: r.range(-0.2, 0.2),
      });
      const [x, z] = r.inDisc();
      m.add(b, X.trs([x * 0.4, i * 0.03, z * 0.4], r() * TAU, v === 1 ? r.range(0.4, 0.55) : 1, r.range(-0.15, 0.15)));
    }
  return settle(m, { ao0: 0.7 });
}

function patch(r, key, cell, col) {
  const m = new Mesh(32);
  m.col = col;
  sheet(m, r, key, { cell, full: 1, nu: 3, nv: 3, crumple: 0.02, wave: 0.01 });
  return settle(m, { ao0: 0.9, sink: -0.012 });
}

function twig(r, col, v, lod) {
  const m = new Mesh(128);
  m.col = col;
  m.ex = [4, r(), 0, 31];
  const seg = lod > 1 ? 4 : 3;
  const grow = (p, a, L, r0, depth) => {
    const P = [p];
    let [x, y, z] = p;
    const n = lod > 1 ? 5 : 3;
    for (let i = 1; i <= n; i++) {
      a += r.range(-0.18, 0.18);
      x += (Math.sin(a) * L) / n;
      z += (Math.cos(a) * L) / n;
      y = Math.max(r0, y + r.range(-0.02, 0.03) * L);
      P.push([x, y, z]);
    }
    stick(m, P, r0, r0 * 0.45, seg);
    if (depth > 0)
      for (let k = 0; k < v; k++) {
        const i = r.int(1, n - 1);
        grow(P[i], a + (k ? -1 : 1) * r.range(0.35, 0.7), L * r.range(0.2, 0.4), r0 * 0.6, 0);
      }
  };
  grow([0, 0.02, 0], 0, 1, 0.02, 1);
  return settle(m, { ao0: 0.6, sink: 0.004 });
}

function chip(m, r, L, W, T, col) {
  const n = 6,
    b = m.n,
    i0 = m.ni;
  m.col = col;
  m.ex = [5, r(), 0, 31];
  const ring = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r.range(-0.3, 0.3),
      k = r.range(0.7, 1.1);
    ring.push([Math.cos(a) * W * 0.5 * k, Math.sin(a) * L * 0.5 * k]);
  }
  const top = m.v(r.range(-0.1, 0.1) * W, T, r.range(-0.1, 0.1) * L, 0, 1, 0, 0.5, 0.5);
  for (const [x, z] of ring) m.v(x * 0.8, T * r.range(0.6, 1), z * 0.85, 0, 1, 0, x / W + 0.5, z / L + 0.5);
  m.ao = 0.55;
  for (const [x, z] of ring) m.v(x, -T * 0.2, z, 0, 1, 0, x / W + 0.5, z / L + 0.5);
  m.ao = 1;
  for (let i = 0; i < n; i++) {
    const a = b + 1 + i,
      c = b + 1 + ((i + 1) % n);
    m.tri(top, c, a);
    m.quad(a, c, c + n, a + n);
  }
  m.smooth(b, i0);
}

function clod(m, r, R, col, hi) {
  const n = hi ? 6 : 5,
    rows = 2,
    b = m.n,
    i0 = m.ni,
    el = r.range(0.7, 1),
    h = r.range(0.5, 0.8);
  m.col = col;
  m.ex = [6, r(), 0, 31];
  const top = m.v(0, R * h, 0, 0, 1, 0, 0, 0),
    ph = r() * 6;
  for (let j = 1; j <= rows; j++) {
    const t = j / rows,
      e = t * 1.75;
    m.ao = lerp(1, 0.5, t * t);
    for (let i = 0; i < n; i++) {
      const a = ((i + (j % 2) * 0.5) / n) * TAU + ph,
        k = r.range(0.75, 1.2),
        rr = Math.sin(e) * R * k;
      m.v(
        Math.cos(a) * rr,
        Math.cos(e) * R * h * r.range(0.85, 1.1),
        Math.sin(a) * rr * el,
        0,
        1,
        0,
        Math.cos(a) * rr,
        Math.sin(a) * rr,
      );
    }
  }
  m.ao = 1;
  for (let i = 0; i < n; i++) m.tri(top, b + 1 + ((i + 1) % n), b + 1 + i);
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = b + 1 + j * n + i,
        c = b + 1 + j * n + ((i + 1) % n);
      m.quad(a, c, c + n, a + n);
    }
  m.smooth(b, i0);
}

function group(r, n, make) {
  const m = new Mesh(512);
  for (let i = 0; i < n; i++) {
    const b = new Mesh(64),
      s = Math.min(2.2, Math.exp(r.gauss() * 0.5));
    make(b, s, i);
    const x = r.gauss() * 0.22,
      z = r.gauss() * 0.22;
    m.add(b, X.trs([x, 0, z], r() * TAU, 1));
  }
  return m;
}

export const FAMILIES = {
  fig: { cells: ['fig'], col: [0.21, 0.13, 0.072], len: 0.24, stiff: 1 },
  shrub: {
    cells: ['shrub', 'shrub2', 'shrub', 'shrub2', 'shrub', 'shrub'],
    col: [0.22, 0.145, 0.078],
    len: 0.18,
    stiff: 1.05,
  },
  palm: { cells: ['palm'], col: [0.23, 0.17, 0.105], len: 0.26, stiff: 0.8 },
  fern: { cells: ['fern'], col: [0.19, 0.125, 0.072], len: 0.27 },
  broad: { cells: ['broad'], col: [0.19, 0.135, 0.082], len: 0.27, stiff: 1.1 },
  heart: { cells: ['heart'], col: [0.22, 0.148, 0.075], len: 0.18, stiff: 0.9 },
};
export const PETALS = { rose: [0.3, 0.12, 0.12], flame: [0.32, 0.15, 0.06] };

export function catalogue() {
  const C = [];
  const add = (name, len, make, o = {}) => C.push({ id: C.length, name, len, make, ...o });
  for (const [f, s] of Object.entries(FAMILIES)) {
    if (f === 'fern') {
      for (let v = 0; v < 3; v++) add(`fern${v}`, s.len, (r, l) => frond(r, s.col, v, l), { fam: f, pose: v });
      continue;
    }
    for (let p = 0; p < POSES.length; p++)
      add(`${f}${p}`, s.len, (r, l) => leaf(r, s, p, l), {
        fam: f,
        pose: p,
        wear: CELLS[s.cells[p % s.cells.length]][1],
      });
  }
  for (const [k, c] of Object.entries(PETALS))
    for (let v = 0; v < 3; v++)
      add(`${k}${v}`, v === 2 ? 0.035 : 0.07, (r, l) => petals(r, c, v, l), { fam: 'petal', small: 1 });
  const wood = [0.12, 0.09, 0.065];
  for (let v = 0; v < 3; v++) add(`twig${v}`, 0.22, (r, l) => twig(r, wood, v, l), { fam: 'twig' });
  for (let v = 0; v < 2; v++)
    add(`fibre${v}`, 0.16, (r) => patch(r, 'fibre', 0, [0.15, 0.1, 0.06]), { fam: 'fibre', small: 1 });
  for (let v = 0; v < 2; v++)
    add(
      `chips${v}`,
      0.3,
      (r, l) =>
        group(r, l > 0 ? 5 : 3, (b, s) =>
          chip(b, r, 0.16 * s, 0.08 * s, 0.025 * s, scale([0.11, 0.07, 0.045], r.range(0.7, 1.3))),
        ),
      { fam: 'chips', small: 1, unit: 1 },
    );
  for (let v = 0; v < 2; v++)
    add(
      `clods${v}`,
      0.3,
      (r, l) =>
        group(r, l > 0 ? 6 : 4, (b, s) =>
          clod(b, r, 0.045 * s, scale([0.075, 0.056, 0.04], r.range(0.8, 1.25)), l > 1),
        ),
      { fam: 'clods', small: 1, unit: 1 },
    );
  add(
    'clod',
    0.06,
    (r) => {
      const b = new Mesh(64);
      clod(b, r, 0.5, [0.075, 0.056, 0.04], true);
      return b;
    },
    { fam: 'clod', small: 1 },
  );
  for (let v = 0; v < 3; v++)
    add(
      `scraps${v}`,
      0.35,
      (r) =>
        patch(
          r,
          'scrap',
          v % 2,
          [
            [0.12, 0.085, 0.055],
            [0.1, 0.072, 0.05],
            [0.14, 0.1, 0.065],
          ][v],
        ),
      { fam: 'scraps', small: 1, unit: 1 },
    );
  return C;
}
export function build(e, lod) {
  return e.make(makeRng(977 + e.id * 131), lod);
}

export const wearOf = (e, decay, seed) =>
  e.wear
    ? Math.min(
        e.wear - 1,
        Math.max(0, Math.floor((decay * 0.85 + (seed - 0.5) * 0.45 + (e.pose === 5 ? 0.3 : 0)) * e.wear)),
      )
    : 0;
