export const TAU = Math.PI * 2,
  D2R = Math.PI / 180;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const perp = (a, n) => norm(madd(a, n, -dot(a, n)));
/*                                         */
export const rot = (v, k, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    d = dot(k, v) * (1 - c),
    x = cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d];
};
export const gauss = (x, w) => Math.exp(-(x * x) / (w * w));
export const sexp = (c, p) => Math.sign(c) * Math.abs(c) ** (2 / p);
export const hash = (i) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const h3 = (i, j, k) => {
  let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
/*                          */
export function noise(x, y, z = 0) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const a = mix(mix(h3(i, j, k), h3(i + 1, j, k), u), mix(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v);
  const b = mix(mix(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), mix(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v);
  return mix(a, b, w);
}
export const fbm = (x, y, z = 0) =>
  0.57 * noise(x, y, z) +
  0.29 * noise(x * 2.1 + 5.2, y * 2.1 + 1.3, z * 2.1) +
  0.14 * noise(x * 4.3 + 9.1, y * 4.3, z * 4.3 + 3.7);

export const I4 = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export function mmul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
export const xf = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const xd = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];
export const m4pq = (p = [0, 0, 0], q = [0, 0, 0, 1]) => {
  const [x, y, z, w] = q;
  return new Float32Array([
    1 - 2 * (y * y + z * z),
    2 * (x * y + w * z),
    2 * (x * z - w * y),
    0,
    2 * (x * y - w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z + w * x),
    0,
    2 * (x * z + w * y),
    2 * (y * z - w * x),
    1 - 2 * (x * x + y * y),
    0,
    p[0],
    p[1],
    p[2],
    1,
  ]);
};
export function xformAll(m, P, out, w = 1) {
  const tx = m[12] * w,
    ty = m[13] * w,
    tz = m[14] * w;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    out[i] = m[0] * x + m[4] * y + m[8] * z + tx;
    out[i + 1] = m[1] * x + m[5] * y + m[9] * z + ty;
    out[i + 2] = m[2] * x + m[6] * y + m[10] * z + tz;
  }
  return out;
}

const MEAN = {
  'paint-white': [0.64, 0.61, 0.55],
  'paint-grey': [0.22, 0.22, 0.23],
  'paint-safety': [0.53, 0.27, 0.06],
  'paint-black': [0.04, 0.04, 0.04],
  'mli-cloth': [0.67, 0.64, 0.56],
  'mli-gold': [0.89, 0.53, 0.16],
  'mli-silver': [0.77, 0.77, 0.79],
  anodised: [0.45, 0.47, 0.51],
  'anodised-gold': [0.85, 0.58, 0.24],
  brushed: [0.83, 0.84, 0.84],
  steel: [0.24, 0.25, 0.27],
  'furnace-alloy': [0.6, 0.55, 0.49],
  slag: [0.03, 0.02, 0.02],
  carbon: [0.06, 0.06, 0.06],
  radiator: [0.74, 0.73, 0.71],
  solar: [0.04, 0.04, 0.07],
};
const FIN = Object.keys(MEAN);
export function engineLook(m) {
  const c = m.color,
    mx = Math.max(...c);
  const finish =
    m.kind === 'metal'
      ? mx > 0.5
        ? 'brushed'
        : 'anodised'
      : m.kind === 'rubber'
        ? mx < 0.09
          ? 'paint-black'
          : 'paint-grey'
        : m.kind === 'fabric' || m.kind === 'stretch' || m.kind === 'webbing'
          ? 'mli-cloth'
          : mx < 0.09
            ? 'paint-black'
            : 'paint-white';
  return {
    finish,
    finishId: FIN.indexOf(finish),
    tint: c.map((v, i) => +clamp(v / MEAN[finish][i], 0.02, 6).toFixed(3)),
    role: null,
    emit: [0, 0, 0],
    age: 0.15,
    contact: 0.02,
    fxSurface: 'plain',
  };
}

/*                                                                                   */
export class Mesh {
  constructor(attrs = {}) {
    this.P = [];
    this.U = [];
    this.A = [];
    this.K = [];
    this.buckets = new Map();
    this.attrs = {};
    for (const k in attrs) this.attrs[k] = { n: attrs[k], d: [] };
    this.cur = {};
    this.flip = false;
  }
  get n() {
    return this.P.length / 3;
  }
  v(x, y, z, u = 0, w = 0, ao = 1, at = this.cur, mask = 0) {
    this.P.push(x, y, z);
    this.U.push(u, w);
    this.A.push(ao);
    this.K.push(mask);
    for (const k in this.attrs) {
      const a = this.attrs[k],
        val = at[k];
      if (a.n === 1) a.d.push(val ?? 0);
      else for (let i = 0; i < a.n; i++) a.d.push(val == null ? 0 : val[i]);
    }
    return this.P.length / 3 - 1;
  }
  tri(l, a, b, c) {
    let B = this.buckets.get(l);
    if (!B) this.buckets.set(l, (B = []));
    if (this.flip) B.push(a, c, b);
    else B.push(a, b, c);
  }
  quad(l, a, b, c, d) {
    this.tri(l, a, b, c);
    this.tri(l, a, c, d);
  }
  /*                                                                                      */
  grid(ni, nj, f, l, { closed = false, flip = false } = {}) {
    const o = this.n,
      m = closed ? nj : nj + 1;
    for (let i = 0; i <= ni; i++)
      for (let j = 0; j < m; j++) {
        const q = f(i, j);
        this.v(q[0], q[1], q[2], q[3] ?? 0, q[4] ?? 0, q[5] ?? 1, q[6] || this.cur, q[7] ?? 0);
      }
    const id = (i, j) => o + i * m + (closed ? j % nj : j);
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++) {
        const k = typeof l === 'function' ? l(i, j) : l;
        if (!k) continue;
        const a = id(i, j),
          b = id(i, j + 1),
          c = id(i + 1, j + 1),
          d = id(i + 1, j);
        if (flip) this.quad(k, a, d, c, b);
        else this.quad(k, a, b, c, d);
      }
    return id;
  }
  box(l, c, h, ex = [1, 0, 0], ey = [0, 1, 0], ez = [0, 0, 1], at = this.cur) {
    const E = [ex, ey, ez];
    for (let f = 0; f < 3; f++)
      for (const s of [1, -1]) {
        const N = mul(E[f], s),
          U = E[(f + 1) % 3],
          V = mul(E[(f + 2) % 3], s),
          hu = h[(f + 1) % 3],
          hv = h[(f + 2) % 3],
          b = this.n;
        for (const [u, v] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const p = madd(madd(madd(c, N, h[f]), U, u * hu), V, v * hv);
          this.v(p[0], p[1], p[2], u * hu, v * hv, 1, at);
        }
        this.quad(l, b, b + 1, b + 2, b + 3);
      }
  }
  /*                                                                                                      */
  lathe(l, c, ax, prof, n = 16, at = this.cur, soft = false) {
    ax = norm(ax);
    const u = perp(Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], ax),
      w = cross(ax, u);
    const pt = (i, j) => {
      const a = (j / n) * TAU,
        [s, r] = prof[i],
        p = madd(madd(madd(c, ax, s), u, r * Math.cos(a)), w, r * Math.sin(a));
      return [p[0], p[1], p[2], a * r, s, 1, at];
    };
    if (soft) this.grid(prof.length - 1, n, pt, l, { closed: true });
    else
      for (let i = 0; i < prof.length - 1; i++)
        this.grid(1, n, (q, j) => pt(i + q, j), typeof l === 'function' ? l(i) : l, { closed: true });
  }
  build() {
    const n = this.n,
      P = Float32Array.from(this.P),
      U = Float32Array.from(this.U),
      A = Float32Array.from(this.A),
      K = Float32Array.from(this.K);
    let ni = 0;
    for (const B of this.buckets.values()) ni += B.length;
    const I = new Uint32Array(ni),
      ranges = [];
    let o = 0;
    for (const [k, B] of this.buckets) {
      I.set(B, o);
      ranges.push({ mat: k, start: o, count: B.length });
      o += B.length;
    }
    const at = {};
    for (const k in this.attrs) at[k] = Float32Array.from(this.attrs[k].d);
    return { n, P, U, A, K, I, ranges, at };
  }
}
export function normals(P, I, N = new Float32Array(P.length), weld = null) {
  N.fill(0);
  for (let t = 0; t < I.length; t += 3) {
    let a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    const a3 = a * 3,
      b3 = b * 3,
      c3 = c * 3;
    const ux = P[b3] - P[a3],
      uy = P[b3 + 1] - P[a3 + 1],
      uz = P[b3 + 2] - P[a3 + 2],
      vx = P[c3] - P[a3],
      vy = P[c3 + 1] - P[a3 + 1],
      vz = P[c3 + 2] - P[a3 + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    if (weld) {
      a = weld[a] * 3;
      b = weld[b] * 3;
      c = weld[c] * 3;
    } else {
      a = a3;
      b = b3;
      c = c3;
    }
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  if (weld)
    for (let i = 0; i < weld.length; i++) {
      const w = weld[i];
      if (w !== i) {
        N[i * 3] = N[w * 3];
        N[i * 3 + 1] = N[w * 3 + 1];
        N[i * 3 + 2] = N[w * 3 + 2];
      }
    }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]);
    if (l > 1e-20) {
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    } else N[i + 1] = 1;
  }
  return N;
}
function boundsOf(P, I, s = 0, c = I.length, pad = 0) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = s; i < s + c; i++) {
    const v = I[i] * 3;
    for (let k = 0; k < 3; k++) {
      const x = P[v + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  }
  return { min: lo.map((v) => v - pad), max: hi.map((v) => v + pad) };
}
/* 
                                                                                                                        
 */
export function softMesh({ name, mesh, mats, evaluate, matrix, key, space = 'local', weld = null, pad = 0.06 }) {
  const { n, I } = mesh,
    rest = Float32Array.from(mesh.P),
    restN = normals(rest, I, undefined, weld);
  const slots = [];
  const sample = (state) => {
    state ||= {};
    const k = key(state);
    if (k != null) for (let i = slots.length - 1; i >= 0; i--) if (slots[i].k === k) return slots[i];
    const s = slots.length < 3 ? { P: new Float32Array(n * 3), N: new Float32Array(n * 3) } : slots.shift();
    s.k = k;
    slots.push(s);
    if (!evaluate(state, s.P, s.N)) normals(s.P, I, s.N, weld);
    return s;
  };
  const out = {
    name,
    positions: rest,
    normals: restN,
    uvs: mesh.U,
    ao: mesh.A,
    ...(mesh.K.some((v) => v) ? { mask: mesh.K } : {}),
    indices: I,
    parts: mesh.ranges.map((r) => ({ ...r })),
    space,
    pose(state, P, N) {
      const s = sample(state);
      if (!P) return s.P;
      P.set(s.P);
      if (N) {
        N.set(s.N);
        return { normals: true };
      }
    },
    /*                                            */
    sample,
  };
  if (matrix) out.matrix = (state) => matrix(state || {});
  out.engine = (stateAt, x = {}) => {
    const id = x.id || name,
      R = Float32Array.from(rest),
      q = 1 << 15,
      seen = new Set(),
      kk = (a, b, c) => `${Math.round(a * q)},${Math.round(b * q)},${Math.round(c * q)}`;
    for (let v = 0; v < n; v++) {
      let k = kk(R[v * 3], R[v * 3 + 1], R[v * 3 + 2]),
        t = 0;
      while (seen.has(k) && t++ < 300) {
        R[v * 3 + (t % 3)] += 2 / q;
        k = kk(R[v * 3], R[v * 3 + 1], R[v * 3 + 2]);
      }
      seen.add(k);
    }
    const partIds = new Uint32Array(n);
    const parts = mesh.ranges.map((r, i) => {
      for (let k = r.start; k < r.start + r.count; k++) partIds[I[k]] = i;
      return {
        id: i,
        name: `${id}.${r.mat}`,
        group: 'root',
        seed: (i * 0.618 + 0.3) % 1,
        flags: 10,
        extent: [0, 0],
        ...engineLook(mats[r.mat] || { kind: 'fabric', color: [0.5, 0.5, 0.5] }),
        start: r.start,
        count: r.count,
        bounds: boundsOf(R, I, r.start, r.count, pad),
      };
    });
    const model = {
      name: id,
      lod: 0,
      mesh: {
        positions: R,
        normals: Float32Array.from(restN),
        uvs: mesh.U,
        edges: new Float32Array(n).fill(100),
        ao: mesh.A,
        partIds,
        indices: I,
      },
      parts,
      bounds: boundsOf(R, I, 0, I.length, pad),
      triangles: I.length / 3,
      joints: [],
      sockets: [],
      zones: [],
      lights: [],
      bodies: [],
      views: [],
      meta: {},
      mass: 1,
    };
    const binds = new Map();
    const fill = (state, pts, info) => {
      const s = sample(state),
        H = info.rest;
      let b = binds.get(H);
      if (!b) {
        const idx = new Map();
        for (let v = 0; v < n; v++) idx.set(kk(R[v * 3], R[v * 3 + 1], R[v * 3 + 2]), v);
        const map = new Int32Array(H.length / 3);
        for (let i = 0; i < map.length; i++) map[i] = idx.get(kk(H[i * 3], H[i * 3 + 1], H[i * 3 + 2])) ?? 0;
        binds.set(H, (b = { map, N: [new Float32Array(H.length), new Float32Array(H.length)], j: 0 }));
      }
      const N = b.N[(b.j ^= 1)];
      for (let i = 0; i < b.map.length; i++) {
        const v = b.map[i] * 3,
          d = i * 3;
        pts[d] = s.P[v];
        pts[d + 1] = s.P[v + 1];
        pts[d + 2] = s.P[v + 2];
        N[d] = s.N[v];
        N[d + 1] = s.N[v + 1];
        N[d + 2] = s.N[v + 2];
      }
      return { normals: N };
    };
    const place = (state) => {
      const m = x.place ? x.place(state) : matrix ? matrix(state) : state.skin || I4();
      return x.world ? mmul(x.world, m) : m;
    };
    const shots = x.shots ? { shots: x.shots } : {};
    return {
      model,
      fill,
      place,
      deform: (t, pts, r, info) => fill(stateAt(t), pts, info),
      models: { [id]: model },
      instances: [{ id, model: id, matrix: place(stateAt(0)), moving: true, lod: 0, ...shots }],
      deformers: [
        { id: id + ':soft', kind: 'part', host: id, group: 'root', castShadow: true, strain: false, ...shots },
      ],
      update(f, o) {
        o.setMatrix(id, null, place(stateAt(f.local ?? f.t ?? 0)));
      },
      raw() {
        return {
          models: this.models,
          instances: this.instances,
          deformers: this.deformers,
          update: this.update,
          deform: (d, f, pts, fr, info) => (info ? fill(stateAt(f.local ?? f.t ?? 0), pts, info) : { rest: true }),
        };
      },
    };
  };
  return out;
}
