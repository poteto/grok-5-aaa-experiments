export const VF = 24;
export const A = {
  pos: 0,
  nrm: 3,
  uv: 6,
  col: 8,
  mat: 11,
  wear: 12,
  grime: 13,
  soot: 14,
  wet: 15,
  ao: 16,
  aux: 17,
  sway: 18,
  seed: 19,
};

export const MATDEF = {
  plain: { c: [0.5, 0.5, 0.5], tile: 0.5, aux: 'roughness (0 = 0.6)' },
  steel: { c: [0.56, 0.56, 0.55], tile: 0.4, aux: 'roughness offset 0..1 (0 brushed, 1 dull)', metal: 1 },
  alu: { c: [0.75, 0.75, 0.73], tile: 0.3, aux: 'roughness offset', metal: 1 },
  iron: { c: [0.12, 0.115, 0.11], tile: 0.4, aux: 'rust amount 0..1', metal: 1 },
  galv: { c: [0.55, 0.57, 0.58], tile: 0.6, aux: 'rust amount', metal: 1 },
  brass: { c: [0.85, 0.65, 0.35], tile: 0.2, aux: 'tarnish', metal: 1 },
  paint: { c: [0.4, 0.08, 0.05], tile: 0.5, aux: 'gloss 0..1' },
  enamel: { c: [0.7, 0.68, 0.6], tile: 0.3, aux: '' },
  wood: { c: [0.35, 0.22, 0.12], tile: 0.5, aux: 'varnish 0..1' },
  bamboo: { c: [0.45, 0.33, 0.17], tile: 0.3, aux: '' },
  wicker: { c: [0.4, 0.28, 0.14], tile: 0.2, aux: '' },
  concrete: { c: [0.25, 0.24, 0.22], tile: 1.5, aux: '' },
  plaster: { c: [0.5, 0.47, 0.4], tile: 1.5, aux: '' },
  brick: { c: [1, 1, 1], tile: 1.2, aux: '', fixed: 1 },
  tile: { c: [0.7, 0.7, 0.66], tile: 0.6, aux: '' },
  ground: { c: [0.12, 0.115, 0.11], tile: 2.0, aux: 'puddle depth 0..1' },
  plastic: { c: [0.5, 0.1, 0.08], tile: 0.3, aux: 'translucency 0..1' },
  film: { c: [0.7, 0.7, 0.7], tile: 0.3, aux: 'translucency 0..1' },
  ceramic: { c: [0.75, 0.74, 0.7], tile: 0.3, aux: 'matte 0..1 (1 = unglazed clay)' },
  rubber: { c: [0.04, 0.04, 0.04], tile: 0.2, aux: '' },
  cloth: { c: [0.6, 0.58, 0.52], tile: 0.2, aux: 'pattern: 0 plain, 1 stripes, 2 check, 3 terry towel' },
  tarp: { c: [0.1, 0.25, 0.5], tile: 0.5, aux: 'pattern: 0 plain, 1 woven stripes' },
  sack: { c: [0.6, 0.58, 0.52], tile: 0.3, aux: 'pattern: 0 woven poly, 1 burlap' },
  rope: { c: [0.45, 0.38, 0.26], tile: 0.05, aux: '' },
  paper: { c: [0.7, 0.66, 0.58], tile: 0.3, aux: '' },
  card: { c: [0.4, 0.27, 0.15], tile: 0.4, aux: '' },
  foam: { c: [0.8, 0.8, 0.78], tile: 0.2, aux: '' },
  glass: { c: [0.05, 0.12, 0.05], tile: 0.3, aux: 'opacity 0..1' },
  liquid: { c: [0.05, 0.02, 0.01], tile: 0.3, aux: 'cloudiness/thickness 0..1' },
  food: { c: [0.6, 0.4, 0.15], tile: 0.15, aux: 'oiliness 0..1' },
  produce: { c: [0.6, 0.1, 0.05], tile: 0.1, aux: 'gloss 0..1' },
  leaf: { c: [0.08, 0.2, 0.04], tile: 0.15, aux: '' },
  grain: { c: [0.7, 0.65, 0.55], tile: 0.1, aux: '' },
  emit: { c: [1, 0.7, 0.4], tile: 0.5, aux: 'emission gain (1 ~ dim lamp, 10 ~ bulb, 30 ~ hot filament)' },
  label: { c: [1, 1, 1], tile: 1, aux: 'gloss 0..1', fixed: 1 },
  sign: { c: [1, 1, 1], tile: 1, aux: 'emission gain', fixed: 1 },
  lantern: { c: [0.8, 0.1, 0.05], tile: 0.3, aux: 'emission gain' },
  mesh: { c: [0.5, 0.5, 0.5], tile: 0.05, aux: 'openness 0..1' },
  tape: { c: [0.5, 0.4, 0.25], tile: 0.2, aux: '' },
};
export const MATS = Object.keys(MATDEF);
export const MAT = Object.fromEntries(MATS.map((n, i) => [n, i]));
export const matId = (n) => {
  if (typeof n === 'number') return n;
  const i = MAT[n];
  if (i === undefined) throw new Error('unknown material ' + n);
  return i;
};

export const ATLAS = 4096;
export const CELLS = {};
{
  let x = 0,
    y = 0,
    row = 0;
  const add = (kind, n, w, h) => {
    CELLS[kind] = [];
    for (let i = 0; i < n; i++) {
      if (x + w > ATLAS) {
        x = 0;
        y += row;
        row = 0;
      }
      CELLS[kind].push({ x, y, w, h });
      x += w;
      row = Math.max(row, h);
    }
  };
  add('vsign', 8, 256, 768);
  add('sign', 12, 1024, 256);
  x = 0;
  y += row;
  row = 0;
  add('poster', 16, 256, 384);
  add('pack', 32, 256, 256);
  add('plate', 16, 256, 256);
  add('label', 64, 256, 128);
  add('card', 16, 256, 128);
  if (y + row > ATLAS) throw new Error('atlas overflow');
}
export function cell(kind, i = 0) {
  const L = CELLS[kind];
  if (!L) throw new Error('unknown cell kind ' + kind);
  const c = L[((Math.floor(i) % L.length) + L.length) % L.length],
    p = 3;
  return {
    u0: (c.x + p) / ATLAS,
    v0: (c.y + p) / ATLAS,
    u1: (c.x + c.w - p) / ATLAS,
    v1: (c.y + c.h - p) / ATLAS,
    aspect: c.w / c.h,
    ...c,
  };
}

export const cellUV = (c, s, t) => [c.u0 + (c.u1 - c.u0) * s, c.v1 + (c.v0 - c.v1) * t];

export const TAU = Math.PI * 2;
export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function rng(seed = 1) {
  let s = (typeof seed === 'string' ? hashStr(seed) : Math.imul((seed | 0) ^ 0x9e3779b9, 2654435761)) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.i = (n) => Math.floor(f() * n);
  f.pick = (a) => a[Math.floor(f() * a.length)];
  f.g = (m = 0, sd = 1) => m + sd * Math.sqrt(-2 * Math.log(f() + 1e-9)) * Math.cos(TAU * f());
  f.chance = (p) => f() < p;
  f.logn = (med, sd = 0.5) => med * Math.exp(f.g(0, sd));
  f.sub = (k) => rng(((f() * 4294967295) >>> 0) ^ hashStr(String(k)));
  return f;
}
export const hex = (h) => {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    c /= 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
};
export const col = (c) => (typeof c === 'string' ? hex(c) : c);
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const jit = (c, R, k = 0.12) => {
  c = col(c);
  const f = 1 + (R() - 0.5) * 2 * k;
  return c.map((v) => clamp(v * f * (1 + (R() - 0.5) * k * 0.6), 0, 1));
};

const PERM = new Uint8Array(512),
  VAL = new Float32Array(256);
{
  const R = rng(1234);
  for (let i = 0; i < 256; i++) {
    PERM[i] = i;
    VAL[i] = R() * 2 - 1;
  }
  for (let i = 255; i > 0; i--) {
    const j = R.i(i + 1);
    [PERM[i], PERM[j]] = [PERM[j], PERM[i]];
  }
  for (let i = 0; i < 256; i++) PERM[i + 256] = PERM[i];
}
export function noise(x, y, z = 0) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  let fx = x - X,
    fy = y - Y,
    fz = z - Z;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const a = X & 255,
    b = Y & 255,
    c = Z & 255,
    P = PERM,
    V = VAL;
  const p0 = P[a] + b,
    p1 = P[a + 1] + b;
  const q00 = P[p0] + c,
    q01 = P[p0 + 1] + c,
    q10 = P[p1] + c,
    q11 = P[p1 + 1] + c;
  const x00 = V[P[q00]] + (V[P[q10]] - V[P[q00]]) * fx,
    x01 = V[P[q01]] + (V[P[q11]] - V[P[q01]]) * fx;
  const x10 = V[P[q00 + 1]] + (V[P[q10 + 1]] - V[P[q00 + 1]]) * fx,
    x11 = V[P[q01 + 1]] + (V[P[q11 + 1]] - V[P[q01 + 1]]) * fx;
  const y0 = x00 + (x01 - x00) * fy,
    y1 = x10 + (x11 - x10) * fy;
  return y0 + (y1 - y0) * fz;
}
export function fbm(x, y, z = 0, o = 4) {
  let s = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise(x, y, z);
    n += a;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 3.7;
    z = z * 2.03 + 9.2;
    a *= 0.5;
  }
  return s / n;
}

export const I34 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function m34mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  return o;
}
export function trs(p = [0, 0, 0], ry = 0, rx = 0, rz = 0, s = 1) {
  const [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
  const cy = Math.cos(ry),
    ny = Math.sin(ry),
    cx = Math.cos(rx),
    nx = Math.sin(rx),
    cz = Math.cos(rz),
    nz = Math.sin(rz);
  const m = m34mul(m34mul([cy, 0, ny, 0, 0, 1, 0, 0, -ny, 0, cy, 0], [1, 0, 0, 0, 0, cx, -nx, 0, 0, nx, cx, 0]), [
    cz,
    -nz,
    0,
    0,
    nz,
    cz,
    0,
    0,
    0,
    0,
    1,
    0,
  ]);
  for (let r = 0; r < 3; r++) {
    m[r * 4] *= sx;
    m[r * 4 + 1] *= sy;
    m[r * 4 + 2] *= sz;
    m[r * 4 + 3] = p[r];
  }
  return m;
}

export function along(p, dir, twist = 0) {
  const y = norm(dir),
    t = Math.abs(y[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  let x = norm(cross(y, t)),
    z = cross(x, y);
  if (twist) {
    const c = Math.cos(twist),
      s = Math.sin(twist);
    const x2 = add(mul(x, c), mul(z, s));
    z = sub(mul(z, c), mul(x, s));
    x = x2;
  }
  return [x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2]];
}
export const xf = (m, p) => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];
export const xn = (m, p) => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2],
];

export function spline(P, n = 8, closed = false) {
  const o = [],
    L = P.length,
    g = (i) => (closed ? P[(i + L) % L] : P[clamp(i, 0, L - 1)]);
  const segs = closed ? L : L - 1;
  for (let i = 0; i < segs; i++) {
    const a = g(i - 1),
      b = g(i),
      c = g(i + 1),
      d = g(i + 2);
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        b.map(
          (_, j) =>
            0.5 *
            (2 * b[j] +
              (c[j] - a[j]) * t +
              (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 +
              (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3),
        ),
      );
    }
  }
  o.push(closed ? o[0].slice() : P[L - 1].slice());
  return o;
}
export function catenary(a, b, sag, n = 16) {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      p = mix3(a, b, t);
    p[1] -= sag * 4 * t * (1 - t);
    o.push(p);
  }
  return o;
}

export function fillet(P, r = 0.05, n = 5) {
  const o = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1],
      b = P[i],
      c = P[i + 1],
      la = dist(a, b),
      lc = dist(b, c),
      k = Math.min(r, la / 2, lc / 2);
    const p = madd(b, norm(sub(a, b)), k),
      q = madd(b, norm(sub(c, b)), k);
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      o.push(mix3(mix3(p, b, t), mix3(b, q, t), t));
    }
  }
  o.push(P[P.length - 1]);
  return o;
}

export class Geo {
  constructor(cap = 2048) {
    this.v = new Float32Array(cap * VF);
    this.idx = new Uint32Array(cap * 6);
    this.nv = 0;
    this.ni = 0;
    this.m = I34;
    this.stack = [];
    this.lod = 1;
    this.cur = {
      mat: 0,
      col: [0.5, 0.5, 0.5],
      wear: 0.2,
      grime: 0.2,
      soot: 0,
      wet: 0,
      ao: 1,
      aux: 0,
      sway: 0,
      seed: 0,
    };
    this.uvOff = [0, 0];
    this.meta = { sockets: [], lights: [], colliders: [] };
  }
  s(mat, c, o = {}) {
    const id = matId(mat),
      d = MATDEF[MATS[id]],
      k = this.cur;
    k.mat = id;
    k.col = c ? col(c) : d.c;
    k.aux = o.aux ?? 0;
    k.wet = o.wet ?? 0;
    k.ao = o.ao ?? 1;
    for (const n of ['wear', 'grime', 'soot', 'sway', 'seed']) if (o[n] !== undefined) k[n] = o[n];
    return this;
  }
  seg(n, min = 4) {
    return Math.max(min, Math.round(n * this.lod));
  }
  push(m) {
    this.stack.push(this.m);
    this.m = m34mul(this.m, m);
    return this;
  }
  at(p, ry = 0, rx = 0, rz = 0, s = 1) {
    return this.push(trs(p, ry, rx, rz, s));
  }
  pop() {
    this.m = this.stack.pop();
    return this;
  }
  with(m, f) {
    this.push(m);
    f();
    this.pop();
    return this;
  }
  mark() {
    return [this.nv, this.ni];
  }
  vert(x, y, z, nx, ny, nz, u = 0, w = 0) {
    if ((this.nv + 1) * VF > this.v.length) {
      const n = new Float32Array(this.v.length * 2);
      n.set(this.v);
      this.v = n;
    }
    const m = this.m,
      v = this.v,
      o = this.nv * VF,
      k = this.cur;
    v[o] = m[0] * x + m[1] * y + m[2] * z + m[3];
    v[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
    v[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
    const a = m[0] * nx + m[1] * ny + m[2] * nz,
      b = m[4] * nx + m[5] * ny + m[6] * nz,
      c = m[8] * nx + m[9] * ny + m[10] * nz,
      l = Math.hypot(a, b, c) || 1;
    v[o + 3] = a / l;
    v[o + 4] = b / l;
    v[o + 5] = c / l;
    const atl = k.mat === MAT.label || k.mat === MAT.sign;
    v[o + 6] = atl ? u : u + this.uvOff[0];
    v[o + 7] = atl ? w : w + this.uvOff[1];
    v[o + 8] = k.col[0];
    v[o + 9] = k.col[1];
    v[o + 10] = k.col[2];
    v[o + 11] = k.mat;
    v[o + 12] = k.wear;
    v[o + 13] = k.grime;
    v[o + 14] = k.soot;
    v[o + 15] = k.wet;
    v[o + 16] = k.ao;
    v[o + 17] = k.aux;
    v[o + 18] = k.sway;
    v[o + 19] = k.seed;
    return this.nv++;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.idx.length) {
      const n = new Uint32Array(this.idx.length * 2);
      n.set(this.idx);
      this.idx = n;
    }
    this.idx[this.ni++] = a;
    this.idx[this.ni++] = b;
    this.idx[this.ni++] = c;
  }
  quadI(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  quad(a, b, c, d, uv) {
    const n = norm(cross(sub(b, a), sub(d, a)));
    if (uv && uv.u0 !== undefined) uv = [cellUV(uv, 0, 0), cellUV(uv, 1, 0), cellUV(uv, 1, 1), cellUV(uv, 0, 1)];
    if (!uv) {
      const lu = dist(a, b),
        lv = dist(a, d);
      uv = [
        [0, 0],
        [lu, 0],
        [lu, lv],
        [0, lv],
      ];
    }
    const i = [a, b, c, d].map((p, k) => this.vert(p[0], p[1], p[2], n[0], n[1], n[2], uv[k][0], uv[k][1]));
    this.quadI(i[0], i[1], i[2], i[3]);
    return this;
  }
  grid(nu, nv, fn, uv, wrapU = false, attr) {
    nu = Math.max(1, Math.round(nu));
    nv = Math.max(1, Math.round(nv));
    const P = new Array((nu + 1) * (nv + 1));
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P[j * (nu + 1) + i] = fn(i / nu, j / nv);
    const g = (i, j) => {
      if (wrapU) i = (i + nu) % nu;
      else i = clamp(i, 0, nu);
      return P[clamp(j, 0, nv) * (nu + 1) + i];
    };
    let f;
    if (typeof uv === 'function') f = uv;
    else if (uv && uv.u0 !== undefined) f = (u, v) => cellUV(uv, u, v);
    else {
      let su, sv;
      if (uv) [su, sv] = uv;
      else {
        su = 0;
        sv = 0;
        const jm = nv >> 1,
          im = nu >> 1;
        for (let i = 0; i < nu; i++) su += dist(g(i, jm), g(i + 1, jm));
        for (let j = 0; j < nv; j++) sv += dist(g(im, j), g(im, j + 1));
      }
      f = (u, v) => [u * su, v * sv];
    }
    const base = this.nv,
      saved = attr ? { ...this.cur } : null;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const p = g(i, j);
        let n = cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1)));
        if (len(n) < 1e-14) {
          const jj = j === 0 ? 1 : j - 1;
          n = cross(sub(g(i + 1, jj), g(i - 1, jj)), sub(g(i, j + 1), g(i, j - 1)));
        }
        n = norm(n);
        const u = i / nu,
          v = j / nv,
          t = f(u, v);
        if (attr) attr(u, v, p, this.cur);
        this.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]);
      }
    if (saved) this.cur = saved;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        this.quadI(a, a + 1, a + nu + 2, a + nu + 1);
      }
    return base;
  }
  lathe(prof, seg = 24, o = {}) {
    if (Array.isArray(o)) o = { c: o };
    const [cx, cy, cz] = o.c || [0, 0, 0],
      a0 = o.a0 ?? 0,
      a1 = o.a1 ?? TAU,
      full = Math.abs(a1 - a0 - TAU) < 1e-6;
    const total = [0];
    for (let k = 1; k < prof.length; k++)
      total.push(total[k - 1] + Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]));
    const T = total[total.length - 1] || 1,
      R = Math.max(1e-4, ...prof.map((q) => q[0]));
    const i0 = this.ni,
      v0 = this.nv,
      saved = o.attr ? { ...this.cur } : null;
    let s = 0;
    while (s < prof.length - 1) {
      let e = s + 1;
      while (e < prof.length - 1 && !(prof[e][0] === prof[e + 1][0] && prof[e][1] === prof[e + 1][1])) e++;
      const base = this.nv,
        n = e - s + 1;
      for (let k = s; k <= e; k++) {
        const a = prof[Math.max(s, k - 1)],
          b = prof[Math.min(e, k + 1)];
        let nr = b[1] - a[1],
          ny = -(b[0] - a[0]);
        const l = Math.hypot(nr, ny) || 1;
        nr /= l;
        ny /= l;
        for (let i = 0; i <= seg; i++) {
          const t = a0 + ((a1 - a0) * i) / seg,
            c = Math.cos(t),
            sn = Math.sin(t);
          let r = prof[k][0],
            y = prof[k][1];
          if (o.def) [r, y] = o.def(r, y, t, k);
          if (o.attr) o.attr(r, y, t, this.cur, k);
          const uv = o.uv ? cellUV(o.uv, i / seg, total[k] / T) : [t * R, total[k]];
          this.vert(cx + r * c, cy + y, cz - r * sn, nr * c, ny, -nr * sn, uv[0], uv[1]);
        }
      }
      for (let k = 0; k < n - 1; k++)
        for (let i = 0; i < seg; i++) {
          const a = base + k * (seg + 1) + i;
          this.quadI(a, a + 1, a + seg + 2, a + seg + 1);
        }
      s = e + 1;
    }
    if (saved) this.cur = saved;
    if (o.def) this.renorm(v0, this.nv, i0, this.ni, full);
    return v0;
  }
  shell(prof, th = 0.002, seg = 24, o = {}) {
    const inn = prof
      .slice()
      .reverse()
      .map(([r, y], i, L) => [Math.max(0, r - th), i === 0 ? y : y + th]);
    const top = prof[prof.length - 1];
    return this.lathe([...prof, [top[0] - th * 0.5, top[1] + th * 0.6], ...inn], seg, o);
  }
  cyl(x, y, z, r, h, seg = 16, r2 = r, bev = 0) {
    const p =
      bev > 0
        ? [
            [0, 0],
            [r - bev, 0],
            [r, bev],
            [r2, h - bev],
            [r2 - bev, h],
            [0, h],
          ]
        : [
            [0, 0],
            [r, 0],
            [r, 0],
            [r2, h],
            [r2, h],
            [0, h],
          ];
    return this.lathe(p, seg, { c: [x, y, z] });
  }
  disc(x, y, z, r, seg = 24) {
    return this.lathe(
      [
        [r, 0],
        [0, 0],
      ],
      seg,
      { c: [x, y, z] },
    );
  }
  torus(x, y, z, R, r, seg = 24, sides = 6) {
    const p = [];
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * TAU - Math.PI / 2;
      p.push([R + Math.cos(a) * r, Math.sin(a) * r]);
    }
    return this.lathe(p, seg, { c: [x, y, z] });
  }
  sphere(x, y, z, rx, ry = rx, rz = rx, seg = 12, def) {
    return this.grid(
      seg,
      Math.max(3, seg >> 1),
      (u, v) => {
        const t = u * TAU,
          p = (v - 0.5) * Math.PI,
          d = [Math.cos(p) * Math.cos(t), Math.sin(p), -Math.cos(p) * Math.sin(t)],
          k = def ? def(d, u, v) : 1;
        return [x + rx * d[0] * k, y + ry * d[1] * k, z + rz * d[2] * k];
      },
      [TAU * rx, Math.PI * ry],
      true,
    );
  }
  tube(pts, r, seg = 8, o = {}) {
    if (typeof o === 'boolean') o = { caps: o };
    const n = pts.length;
    if (n < 2) return this.nv;
    const T = pts.map((p, i) => norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    let N = norm(cross(T[0], o.up || (Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])));
    const base = this.nv,
      saved = o.attr ? { ...this.cur } : null;
    let L = 0;
    const rad = (u) => {
      const q = typeof r === 'function' ? r(u) : r;
      return typeof q === 'number' ? [q, q] : q;
    };
    for (let i = 0; i < n; i++) {
      if (i) L += dist(pts[i], pts[i - 1]);
      const t = T[i];
      N = norm(sub(N, mul(t, dot(N, t))));
      const B = cross(t, N),
        u = i / (n - 1),
        [rx, ry] = rad(u);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU,
          c = Math.cos(a),
          s = Math.sin(a);
        const d = norm([N[0] * c * ry + B[0] * s * rx, N[1] * c * ry + B[1] * s * rx, N[2] * c * ry + B[2] * s * rx]);
        if (o.attr) o.attr(u, a, this.cur);
        this.vert(
          pts[i][0] + N[0] * c * rx + B[0] * s * ry,
          pts[i][1] + N[1] * c * rx + B[1] * s * ry,
          pts[i][2] + N[2] * c * rx + B[2] * s * ry,
          d[0],
          d[1],
          d[2],
          L,
          (a * (rx + ry)) / 2,
        );
      }
    }
    if (saved) this.cur = saved;
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * (seg + 1) + k;
        this.quadI(a, a + 1, a + seg + 2, a + seg + 1);
      }
    if (o.caps)
      for (const e of [0, n - 1]) {
        const t = mul(T[e], e ? 1 : -1),
          q0 = (base + e * (seg + 1)) * VF,
          c = this.vert(pts[e][0], pts[e][1], pts[e][2], t[0], t[1], t[2]),
          c0 = this.nv;
        for (let k = 0; k <= seg; k++) {
          const q = q0 + k * VF,
            w = this.vert(0, 0, 0, t[0], t[1], t[2]) * VF;
          this.v[w] = this.v[q];
          this.v[w + 1] = this.v[q + 1];
          this.v[w + 2] = this.v[q + 2];
        }
        for (let k = 0; k < seg; k++) e ? this.tri(c, c0 + k, c0 + k + 1) : this.tri(c, c0 + k + 1, c0 + k);
      }
    return base;
  }
  rod(a, b, r, seg = 8) {
    return this.tube([a, b], r, seg, true);
  }
  sweep(pts, sec, o = {}) {
    const n = pts.length,
      S = o.open ? sec : [...sec, sec[0]],
      m = S.length;
    const T = pts.map((p, i) => norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])));
    let N = norm(cross(T[0], o.up || (Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])));
    const F = T.map((t) => {
      N = norm(sub(N, mul(t, dot(N, t))));
      return [N, cross(t, N)];
    });
    const L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + dist(pts[i], pts[i - 1]));
    const W = [0];
    for (let k = 1; k < m; k++) W.push(W[k - 1] + Math.hypot(S[k][0] - S[k - 1][0], S[k][1] - S[k - 1][1]));
    const at = (i, k) => {
      const sc = o.scale ? o.scale(i / (n - 1)) : 1;
      return madd(madd(pts[i], F[i][0], S[k][0] * sc), F[i][1], S[k][1] * sc);
    };
    if (o.hard) {
      for (let k = 0; k < m - 1; k++)
        this.grid(
          1,
          n - 1,
          (u, v) => at(Math.round(v * (n - 1)), k + u),
          (u, v) => [L[Math.round(v * (n - 1))], W[k + u]],
        );
    } else
      this.grid(
        m - 1,
        n - 1,
        (u, v) => at(Math.round(v * (n - 1)), Math.round(u * (m - 1))),
        (u, v) => [L[Math.round(v * (n - 1))], W[Math.round(u * (m - 1))]],
        !o.open,
      );
    if (o.caps)
      for (const e of [0, n - 1]) {
        const t = mul(T[e], e ? 1 : -1),
          c = this.vert(...pts[e], ...t),
          c0 = this.nv;
        for (let k = 0; k < m; k++) this.vert(...at(e, k), ...t, S[k][0], S[k][1]);
        for (let k = 0; k < m - 1; k++) this.tri(c, c0 + k, c0 + k + 1);
      }
    return this;
  }
  box(c, size, r = 0.004, div = 0) {
    const h = size.map((s) => s / 2);
    r = Math.min(r, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
    const D = typeof div === 'number' ? [div, div, div] : div,
      base = this.nv;
    const st = (ax) => {
      const H = h[ax],
        o = r > 0 ? [-H, -H + r * 0.3, -H + r] : [-H];
      for (let i = 1; i <= D[ax]; i++) o.push(mix(-H + r, H - r, i / (D[ax] + 1)));
      if (r > 0) o.push(H - r, H - r * 0.3, H);
      else o.push(H);
      return o;
    };
    for (let ax = 0; ax < 3; ax++)
      for (const sg of [1, -1]) {
        let ua = (ax + 1) % 3,
          va = (ax + 2) % 3,
          flip = sg < 0;
        if (h[va] > h[ua]) {
          [ua, va] = [va, ua];
          flip = !flip;
        }
        const U = st(ua),
          V = st(va),
          b = this.nv,
          nu = U.length;
        for (let j = 0; j < V.length; j++)
          for (let i = 0; i < nu; i++) {
            const p = [0, 0, 0];
            p[ax] = sg * h[ax];
            p[ua] = U[i];
            p[va] = V[j];
            let n = [0, 0, 0],
              q = p;
            if (r > 0) {
              q = p.map((e, t) => clamp(e, -h[t] + r, h[t] - r));
              n = norm(sub(p, q));
              q = madd(q, n, r);
            } else n[ax] = sg;
            this.vert(
              c[0] + q[0],
              c[1] + q[1],
              c[2] + q[2],
              n[0],
              n[1],
              n[2],
              U[i] + h[ua] + ax * 0.37,
              V[j] + h[va] + (sg > 0 ? 0 : 0.61),
            );
          }
        for (let j = 0; j < V.length - 1; j++)
          for (let i = 0; i < nu - 1; i++) {
            const a = b + j * nu + i;
            if (!flip) this.quadI(a, a + 1, a + nu + 1, a + nu);
            else this.quadI(a, a + nu, a + nu + 1, a + 1);
          }
      }
    return base;
  }
  raw(pos, idx, uv, nrm) {
    const v0 = this.nv,
      i0 = this.ni,
      n = pos.length / 3;
    for (let i = 0; i < n; i++)
      this.vert(
        pos[i * 3],
        pos[i * 3 + 1],
        pos[i * 3 + 2],
        nrm ? nrm[i * 3] : 0,
        nrm ? nrm[i * 3 + 1] : 1,
        nrm ? nrm[i * 3 + 2] : 0,
        uv ? uv[i * 2] : pos[i * 3],
        uv ? uv[i * 2 + 1] : pos[i * 3 + 1],
      );
    for (let i = 0; i < idx.length; i += 3) this.tri(v0 + idx[i], v0 + idx[i + 1], v0 + idx[i + 2]);
    if (!nrm) this.renorm(v0, this.nv, i0, this.ni);
    return v0;
  }
  each(mk, f) {
    const v0 = Array.isArray(mk) ? mk[0] : mk || 0;
    for (let i = v0; i < this.nv; i++) f(this.v, i * VF, i);
    return this;
  }
  warp(mk, f, renorm = true) {
    const [v0, i0] = mk,
      v = this.v;
    for (let i = v0; i < this.nv; i++) {
      const o = i * VF,
        p = f([v[o], v[o + 1], v[o + 2]], [v[o + 3], v[o + 4], v[o + 5]], i);
      v[o] = p[0];
      v[o + 1] = p[1];
      v[o + 2] = p[2];
    }
    if (renorm) this.renorm(v0, this.nv, i0, this.ni, true);
    return this;
  }
  dent(mk, dents) {
    const [v0, i0] = mk,
      v = this.v;
    for (const q of dents) {
      let dir = q.dir;
      if (!dir) {
        let best = 1e9;
        dir = [0, 1, 0];
        for (let i = v0; i < this.nv; i++) {
          const o = i * VF,
            d = Math.hypot(v[o] - q.c[0], v[o + 1] - q.c[1], v[o + 2] - q.c[2]);
          if (d < best) {
            best = d;
            dir = [v[o + 3], v[o + 4], v[o + 5]];
          }
        }
      }
      for (let i = v0; i < this.nv; i++) {
        const o = i * VF,
          d = Math.hypot(v[o] - q.c[0], v[o + 1] - q.c[1], v[o + 2] - q.c[2]) / q.r;
        if (d >= 1) continue;
        const k = (1 - d * d) ** 2 * q.d;
        v[o] -= dir[0] * k;
        v[o + 1] -= dir[1] * k;
        v[o + 2] -= dir[2] * k;
        v[o + 12] = Math.min(1, v[o + 12] + (q.wear ?? 0.3) * (1 - d));
      }
    }
    this.renorm(v0, this.nv, i0, this.ni, true);
    return this;
  }
  renorm(v0 = 0, v1 = this.nv, i0 = 0, i1 = this.ni, weld = false) {
    const v = this.v,
      I = this.idx,
      n = v1 - v0,
      acc = new Float32Array(n * 3);
    for (let i = i0; i < i1; i += 3) {
      const a = I[i],
        b = I[i + 1],
        c = I[i + 2];
      if (a < v0 || b < v0 || c < v0 || a >= v1 || b >= v1 || c >= v1) continue;
      const A_ = a * VF,
        B = b * VF,
        C = c * VF,
        ux = v[B] - v[A_],
        uy = v[B + 1] - v[A_ + 1],
        uz = v[B + 2] - v[A_ + 2],
        wx = v[C] - v[A_],
        wy = v[C + 1] - v[A_ + 1],
        wz = v[C + 2] - v[A_ + 2];
      const x = uy * wz - uz * wy,
        y = uz * wx - ux * wz,
        z = ux * wy - uy * wx;
      for (const k of [a, b, c]) {
        const q = (k - v0) * 3;
        acc[q] += x;
        acc[q + 1] += y;
        acc[q + 2] += z;
      }
    }
    for (let i = 0; i < n; i++) {
      const q = i * 3,
        l = Math.hypot(acc[q], acc[q + 1], acc[q + 2]);
      if (l > 0) {
        acc[q] /= l;
        acc[q + 1] /= l;
        acc[q + 2] /= l;
      }
    }
    let out = acc;
    if (weld) {
      out = new Float32Array(acc);
      const map = new Map();
      for (let i = 0; i < n; i++) {
        const o = (v0 + i) * VF,
          key = Math.round(v[o] * 5000) + ',' + Math.round(v[o + 1] * 5000) + ',' + Math.round(v[o + 2] * 5000);
        const L = map.get(key);
        if (L) L.push(i);
        else map.set(key, [i]);
      }
      for (const L of map.values())
        if (L.length > 1 && L.length < 64)
          for (const i of L) {
            let x = 0,
              y = 0,
              z = 0;
            for (const j of L)
              if (acc[i * 3] * acc[j * 3] + acc[i * 3 + 1] * acc[j * 3 + 1] + acc[i * 3 + 2] * acc[j * 3 + 2] > 0.6) {
                x += acc[j * 3];
                y += acc[j * 3 + 1];
                z += acc[j * 3 + 2];
              }
            const l = Math.hypot(x, y, z) || 1;
            out[i * 3] = x / l;
            out[i * 3 + 1] = y / l;
            out[i * 3 + 2] = z / l;
          }
    }
    for (let i = 0; i < n; i++) {
      const q = i * 3;
      if (out[q] || out[q + 1] || out[q + 2]) {
        const o = (v0 + i) * VF;
        v[o + 3] = out[q];
        v[o + 4] = out[q + 1];
        v[o + 5] = out[q + 2];
      }
    }
    return this;
  }
  append(g, m = this.m, o = {}) {
    const need = (this.nv + g.nv) * VF;
    if (need > this.v.length) {
      const n = new Float32Array(Math.max(need, this.v.length * 2));
      n.set(this.v.subarray(0, this.nv * VF));
      this.v = n;
    }
    const needI = this.ni + g.ni;
    if (needI > this.idx.length) {
      const n = new Uint32Array(Math.max(needI, this.idx.length * 2));
      n.set(this.idx.subarray(0, this.ni));
      this.idx = n;
    }
    const base = this.nv,
      v = this.v;
    v.set(g.v.subarray(0, g.nv * VF), base * VF);
    for (let i = 0; i < g.nv; i++) {
      const q = (base + i) * VF,
        x = v[q],
        y = v[q + 1],
        z = v[q + 2],
        a = v[q + 3],
        b = v[q + 4],
        c = v[q + 5];
      v[q] = m[0] * x + m[1] * y + m[2] * z + m[3];
      v[q + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
      v[q + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
      const A_ = m[0] * a + m[1] * b + m[2] * c,
        B = m[4] * a + m[5] * b + m[6] * c,
        C = m[8] * a + m[9] * b + m[10] * c,
        l = Math.hypot(A_, B, C) || 1;
      v[q + 3] = A_ / l;
      v[q + 4] = B / l;
      v[q + 5] = C / l;
      if (o.tint) {
        v[q + 8] *= o.tint[0];
        v[q + 9] *= o.tint[1];
        v[q + 10] *= o.tint[2];
      }
      if (o.seed !== undefined) v[q + 19] = o.seed;
      if (o.uvOff && v[q + 11] !== MAT.label && v[q + 11] !== MAT.sign) {
        v[q + 6] += o.uvOff[0];
        v[q + 7] += o.uvOff[1];
      }
    }
    for (let i = 0; i < g.ni; i++) this.idx[this.ni + i] = g.idx[i] + base;
    this.nv += g.nv;
    this.ni += g.ni;
    for (const l of g.meta.lights)
      this.meta.lights.push({ ...l, pos: xf(m, l.pos), ...(l.dir ? { dir: norm(xn(m, l.dir)) } : {}) });
    return base;
  }
  bounds() {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < this.nv; i++)
      for (let k = 0; k < 3; k++) {
        const x = this.v[i * VF + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
    return { lo, hi, size: sub(hi, lo), c: mix3(lo, hi, 0.5) };
  }
  socket(kind, p, o = {}) {
    this.meta.sockets.push({ kind, p: xf(this.m, p), ...o });
    return this;
  }
  light(p, o = {}) {
    this.meta.lights.push({
      pos: xf(this.m, p),
      color: [1, 0.75, 0.5],
      power: 1,
      r: 0.05,
      ...o,
      ...(o.dir ? { dir: norm(xn(this.m, o.dir)) } : {}),
    });
    return this;
  }
  collider(c) {
    this.meta.colliders.push(c);
    return this;
  }
}
