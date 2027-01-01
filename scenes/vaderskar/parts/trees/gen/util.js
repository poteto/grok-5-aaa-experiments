export function rng(seed) {
  let s = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ 0xc2b2ae35) >>> 0 || 1;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f();
  f();
  f();
  f.r = (a, b) => a + (b - a) * f();
  f.i = (a, b) => a + Math.floor((b - a + 1) * f());
  f.g = () => {
    let u = 0;
    for (let i = 0; i < 4; i++) u += f();
    return (u - 2) * 1.732;
  };
  f.pick = (a) => a[Math.floor(f() * a.length)];
  f.dir = () => {
    const z = f() * 2 - 1,
      t = f() * 6.2831853,
      r = Math.sqrt(1 - z * z);
    return [r * Math.cos(t), z, r * Math.sin(t)];
  };
  return f;
}
export const hash = (a, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function vnoise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), a), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), a), b);
}
export function fbm(x, y, s = 0, o = 4) {
  let t = 0,
    w = 0.5,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += w * vnoise(x, y, s + k * 17);
    n += w;
    w *= 0.5;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 7.1;
  }
  return t / n;
}
export function vnoise3(x, y, z, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    u = x - i,
    v = y - j,
    w = z - k;
  const a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v),
    c = w * w * (3 - 2 * w);
  const H = (p, q, r) => hash(p + s * 131, q, r);
  return mix(
    mix(mix(H(i, j, k), H(i + 1, j, k), a), mix(H(i, j + 1, k), H(i + 1, j + 1, k), a), b),
    mix(mix(H(i, j, k + 1), H(i + 1, j, k + 1), a), mix(H(i, j + 1, k + 1), H(i + 1, j + 1, k + 1), a), b),
    c,
  );
}

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const perp = (a) => norm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

export function rot(v, k, t) {
  const c = Math.cos(t),
    s = Math.sin(t),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
}

export function cone(axis, tilt, az) {
  const p = perp(axis),
    q = cross(axis, p),
    c = Math.cos(az),
    s = Math.sin(az),
    st = Math.sin(tilt),
    ct = Math.cos(tilt);
  return [
    axis[0] * ct + (p[0] * c + q[0] * s) * st,
    axis[1] * ct + (p[1] * c + q[1] * s) * st,
    axis[2] * ct + (p[2] * c + q[2] * s) * st,
  ];
}

export function ortho(n, d) {
  const r = mad(n, d, -dot(n, d));
  return len(r) < 1e-4 ? perp(d) : norm(r);
}

export function quatFrom(dir, up = [0, 1, 0], roll = 0) {
  const y = norm(dir);
  let z = ortho(up, y);
  if (roll) z = rot(z, y, roll);
  const x = cross(y, z);
  const m00 = x[0],
    m01 = y[0],
    m02 = z[0],
    m10 = x[1],
    m11 = y[1],
    m12 = z[1],
    m20 = x[2],
    m21 = y[2],
    m22 = z[2],
    tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  return q;
}
export function qrot(q, v) {
  const t = mul(cross(q, v), 2);
  return add(add(v, mul(t, q[3])), cross(q, t));
}

export const LEAF = 12,
  TWIG = 8,
  INST = 12;

export class ModuleBuilder {
  constructor(name = '') {
    this.name = name;
    this.L = [];
    this.T = [];
  }
  leaf(base, axis, n, width, shape = 0, tone = 0.5) {
    const d = norm(axis),
      o = ortho(n, d);
    this.L.push(base[0], base[1], base[2], axis[0], axis[1], axis[2], o[0], o[1], o[2], width, shape, tone);
  }
  twig(a, b, ra, rb = ra) {
    this.T.push(a[0], a[1], a[2], ra, b[0], b[1], b[2], rb);
  }
  build(extra = {}) {
    return { name: this.name, leaves: new Float32Array(this.L), twigs: new Float32Array(this.T), ...extra };
  }
}

export class TreeBuilder {
  constructor(species) {
    this.species = species;
    this.branches = [];
    this.I = [];
  }
  branch(pts, parent = -1, order = 0, opts = {}) {
    const f = new Float32Array(pts.length * 4);
    let L = 0;
    const acc = [0];
    pts.forEach((p, i) => {
      f.set(p, i * 4);
      if (i) {
        L += len(sub(p, pts[i - 1]));
        acc.push(L);
      }
    });
    this.branches.push({ pts: f, parent, order, dead: 0, len: L, acc, ...opts });
    return this.branches.length - 1;
  }
  at(bi, t) {
    const b = this.branches[bi],
      f = b.pts,
      s = sat(t) * b.len;
    let i = 0;
    const n = b.acc.length;
    while (i < n - 2 && b.acc[i + 1] < s) i++;
    const u = sat((s - b.acc[i]) / (b.acc[i + 1] - b.acc[i] || 1)),
      a = i * 4,
      c = a + 4;
    return {
      p: [mix(f[a], f[c], u), mix(f[a + 1], f[c + 1], u), mix(f[a + 2], f[c + 2], u)],
      d: norm([f[c] - f[a], f[c + 1] - f[a + 1], f[c + 2] - f[a + 2]]),
      r: mix(f[a + 3], f[c + 3], u),
    };
  }
  place(mod, p, q, scale = 1, branch = 0, tone = 0.5, flex = 1) {
    this.I.push(p[0], p[1], p[2], q[0], q[1], q[2], q[3], scale, mod, branch, tone, flex);
  }
  build(extra = {}) {
    let h = 0,
      r = 0,
      base = 1e9;
    for (const b of this.branches) {
      for (let i = 0; i < b.pts.length; i += 4) {
        h = Math.max(h, b.pts[i + 1]);
        r = Math.max(r, Math.hypot(b.pts[i], b.pts[i + 2]));
      }
      delete b.acc;
    }
    for (let i = 0; i < this.I.length; i += INST) {
      h = Math.max(h, this.I[i + 1] + 0.3);
      r = Math.max(r, Math.hypot(this.I[i], this.I[i + 2]) + 0.3);
      base = Math.min(base, this.I[i + 1]);
    }
    return {
      species: this.species,
      height: h,
      radius: r,
      crownBase: base > 1e8 ? h : base,
      branches: this.branches,
      inst: new Float32Array(this.I),
      ...extra,
    };
  }
}

export function growPath(p0, d0, length, n, r0, r1, steer) {
  const out = [[p0[0], p0[1], p0[2], r0]];
  let p = p0,
    d = norm(d0);
  const dl = length / n;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    d = norm(steer(t, d, p, i));
    p = mad(p, d, dl);
    out.push([p[0], p[1], p[2], mix(r0, r1, Math.pow(t, 0.8))]);
  }
  return out;
}
