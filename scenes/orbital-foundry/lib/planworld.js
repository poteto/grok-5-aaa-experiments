//
const D2R = Math.PI / 180;
export const v = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
const { add, sub, mul, dot, cross, len, norm } = v;

//
export const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mmul(a, b) {
  const f = (c, r) => a[r] * b[c] + a[4 + r] * b[c + 1] + a[8 + r] * b[c + 2] + a[12 + r] * b[c + 3];
  return [
    f(0, 0),
    f(0, 1),
    f(0, 2),
    f(0, 3),
    f(4, 0),
    f(4, 1),
    f(4, 2),
    f(4, 3),
    f(8, 0),
    f(8, 1),
    f(8, 2),
    f(8, 3),
    f(12, 0),
    f(12, 1),
    f(12, 2),
    f(12, 3),
  ];
}
export function axisAngle(ax, deg) {
  const [x, y, z] = norm(ax),
    c = Math.cos(deg * D2R),
    s = Math.sin(deg * D2R),
    t = 1 - c;
  return [
    t * x * x + c,
    t * x * y + s * z,
    t * x * z - s * y,
    0,
    t * x * y - s * z,
    t * y * y + c,
    t * y * z + s * x,
    0,
    t * x * z + s * y,
    t * y * z - s * x,
    t * z * z + c,
    0,
    0,
    0,
    0,
    1,
  ];
}
export function euler(r = [0, 0, 0]) {
  return mmul(axisAngle([0, 0, 1], r[2] || 0), mmul(axisAngle([0, 1, 0], r[1] || 0), axisAngle([1, 0, 0], r[0] || 0)));
}
export function quat([x, y, z, w]) {
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + z * w),
    2 * (x * z - y * w),
    0,
    2 * (x * y - z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z + x * w),
    0,
    2 * (x * z + y * w),
    2 * (y * z - x * w),
    1 - 2 * (x * x + y * y),
    0,
    0,
    0,
    0,
    1,
  ];
}
export function alignY(d) {
  const y = norm(d);
  const ref = Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  let x, z;
  if (y[1] > 0.9999) return I4();
  if (y[1] < -0.9999) return [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];
  //
  x = norm(cross(y, ref[0] ? [0, 0, 1] : ref));
  z = cross(x, y);
  return [...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1];
}
export const xfP = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
export const xfD = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];

//
class Mesh {
  constructor() {
    this.d = [];
  }
  tri(a, b, c, na, nb, nc) {
    const g = cross(sub(b, a), sub(c, a));
    if (len(g) < 1e-12) return;
    if (!na) na = nb = nc = norm(g);
    const avg = add(add(na, nb), nc);
    if (dot(g, avg) < 0) {
      [b, c] = [c, b];
      [nb, nc] = [nc, nb];
    }
    this.d.push(...a, ...na, ...b, ...nb, ...c, ...nc);
  }
  quad(a, b, c, d, na, nb, nc, nd) {
    this.tri(a, b, c, na, nb, nc);
    this.tri(a, c, d, na, nc, nd);
  }
  flat(pts, n) {
    //
    for (let i = 1; i < pts.length - 1; i++) {
      let g = cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0]));
      if (dot(g, n) < 0) g = mul(g, -1);
      const N = norm(g);
      this.tri(pts[0], pts[i], pts[i + 1], N, N, N);
    }
  }
}

function boxMesh(size, bevel) {
  const m = new Mesh(),
    h = size.map((s) => s / 2);
  const b = Math.min(bevel ?? Math.min(...size) * 0.08, Math.min(...h) * 0.9, bevel == null ? 6 : 1e9);
  const P = (ax, sg, s1, s2) => {
    //
    const o = [0, 0, 0],
      a1 = (ax + 1) % 3,
      a2 = (ax + 2) % 3;
    o[ax] = sg * h[ax];
    o[a1] = s1 * (h[a1] - b);
    o[a2] = s2 * (h[a2] - b);
    return o;
  };
  const C = (ax, s) => {
    const o = [0, 1, 2].map((i) => s[i] * (h[i] - b));
    o[ax] = s[ax] * h[ax];
    return o;
  };
  const S = [-1, 1];
  for (let ax = 0; ax < 3; ax++)
    for (const sg of S) {
      const n = [0, 0, 0];
      n[ax] = sg;
      m.flat([P(ax, sg, -1, -1), P(ax, sg, 1, -1), P(ax, sg, 1, 1), P(ax, sg, -1, 1)], n);
    }
  if (b > 0) {
    for (let ax = 0; ax < 3; ax++)
      for (const s1 of S)
        for (const s2 of S) {
          const a1 = (ax + 1) % 3,
            a2 = (ax + 2) % 3;
          const A = [0, 0, 0],
            B = [0, 0, 0];
          A[ax] = -1;
          B[ax] = 1;
          A[a1] = B[a1] = s1;
          A[a2] = B[a2] = s2;
          const n = [0, 0, 0];
          n[a1] = s1;
          n[a2] = s2;
          m.flat([C(a1, A), C(a1, B), C(a2, B), C(a2, A)], n);
        }
    for (const x of S)
      for (const y of S)
        for (const z of S) {
          const s = [x, y, z];
          m.flat([C(0, s), C(1, s), C(2, s)], s);
        }
  }
  return m.d;
}

const segs = (r, lo = 10, hi = 40) => Math.max(lo, Math.min(hi, Math.round(8 + Math.sqrt(r) * 4)));

function cylMesh(r0, r1, L, sides) {
  const m = new Mesh(),
    N = sides || segs(Math.max(r0, r1)),
    y0 = -L / 2,
    y1 = L / 2;
  const slope = (r0 - r1) / Math.max(L, 1e-6);
  const at = (i, r, y) => [Math.cos((i / N) * 2 * Math.PI) * r, y, Math.sin((i / N) * 2 * Math.PI) * r];
  const nr = (i) => norm([Math.cos((i / N) * 2 * Math.PI), slope, Math.sin((i / N) * 2 * Math.PI)]);
  for (let i = 0; i < N; i++) {
    m.quad(at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1), nr(i), nr(i + 1), nr(i + 1), nr(i));
    const dn = [0, -1, 0],
      up = [0, 1, 0];
    if (r0 > 0) m.tri([0, y0, 0], at(i, r0, y0), at(i + 1, r0, y0), dn, dn, dn);
    if (r1 > 0) m.tri([0, y1, 0], at(i, r1, y1), at(i + 1, r1, y1), up, up, up);
  }
  return m.d;
}

function sphereMesh(r, sides) {
  const m = new Mesh(),
    N = sides || segs(Math.max(...r), 10, 40),
    M = Math.max(6, N >> 1);
  const d = (i, j) => {
    const th = (Math.PI * j) / M,
      ph = (2 * Math.PI * i) / N;
    return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
  };
  const p = (i, j) => d(i, j).map((c, k) => c * r[k]);
  const n = (i, j) => norm(d(i, j).map((c, k) => c / r[k]));
  for (let j = 0; j < M; j++)
    for (let i = 0; i < N; i++)
      m.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), n(i, j), n(i + 1, j), n(i + 1, j + 1), n(i, j + 1));
  return m.d;
}

function torusMesh(R, tube, arc = 360, tubeY) {
  const [tr, ty] = Array.isArray(tube) ? tube : [tube, tubeY || tube];
  const m = new Mesh(),
    N = Math.max(24, Math.min(160, Math.round((Math.sqrt(R) * 8 * arc) / 360 + 8))),
    M = segs(Math.max(tr, ty), 8, 16);
  const A = arc * D2R;
  const f = (i, j) => {
    const a = (A * i) / N,
      b = (2 * Math.PI * j) / M,
      ca = Math.cos(a),
      sa = Math.sin(a),
      cb = Math.cos(b),
      sb = Math.sin(b);
    return { p: [ca * (R + tr * cb), ty * sb, sa * (R + tr * cb)], n: norm([(ca * cb) / tr, sb / ty, (sa * cb) / tr]) };
  };
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const a = f(i, j),
        b = f(i + 1, j),
        c = f(i + 1, j + 1),
        d = f(i, j + 1);
      m.quad(a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n);
    }
  if (arc < 360)
    for (const [i, s] of [
      [0, -1],
      [N, 1],
    ]) {
      const a = (A * i) / N;
      m.flat(
        Array.from({ length: M }, (_, j) => f(i, j).p),
        [-Math.sin(a) * s, 0, Math.cos(a) * s],
      );
    }
  return m.d;
}

function hullMesh(sections, sides = 32) {
  const m = new Mesh(),
    S = sections.slice().sort((a, b) => a.x - b.x);
  const ring = (s) => {
    const e = 2 + (1 - (s.round ?? 0.5)) * 8,
      o = [];
    for (let j = 0; j < sides; j++) {
      const a = (2 * Math.PI * j) / sides,
        c = Math.cos(a),
        sn = Math.sin(a);
      o.push([
        s.x,
        (s.y || 0) + (Math.sign(sn) * Math.abs(sn) ** (2 / e) * s.h) / 2,
        (s.z || 0) + (Math.sign(c) * Math.abs(c) ** (2 / e) * s.w) / 2,
      ]);
    }
    return o;
  };
  const R = S.map(ring),
    ctr = (s) => [s.x, s.y || 0, s.z || 0];
  //
  const FN = [];
  for (let i = 0; i < R.length - 1; i++) {
    FN.push(
      Array.from({ length: sides }, (_, j) => {
        const k = (j + 1) % sides,
          a = R[i][j],
          b = R[i][k],
          c = R[i + 1][k],
          d = R[i + 1][j];
        let n = cross(sub(c, a), sub(b, d));
        const out = sub(mul(add(add(a, b), add(c, d)), 0.25), v.lerp(ctr(S[i]), ctr(S[i + 1]), 0.5));
        if (dot(n, out) < 0) n = mul(n, -1);
        return len(n) > 1e-9 ? norm(n) : norm(out);
      }),
    );
  }
  const vn = (i, seg, j) => {
    //
    const here = add(FN[seg][j], FN[seg][(j + sides - 1) % sides]);
    const other = seg === i ? i - 1 : i;
    let n = norm(here);
    if (other >= 0 && other < FN.length) {
      const o = norm(add(FN[other][j], FN[other][(j + sides - 1) % sides]));
      if (dot(o, n) > 0.8) n = norm(add(n, o));
    }
    return n;
  };
  for (let i = 0; i < R.length - 1; i++)
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      m.quad(R[i][j], R[i][k], R[i + 1][k], R[i + 1][j], vn(i, i, j), vn(i, i, k), vn(i + 1, i, k), vn(i + 1, i, j));
    }
  for (const [i, s] of [
    [0, -1],
    [R.length - 1, 1],
  ])
    for (let j = 0; j < sides; j++) {
      const n = [s, 0, 0];
      m.tri(ctr(S[i]), R[i][j], R[i][(j + 1) % sides], n, n, n);
    }
  return m.d;
}

//
function frustumMesh(h, tx, tz, cut) {
  const m = new Mesh();
  const ring = (y, k1, k2) => {
    const a = h[0] * k1,
      b = h[2] * k2,
      c = cut * Math.min(a, b);
    const P =
      cut > 0
        ? [
            [a, -b + c],
            [a, b - c],
            [a - c, b],
            [-a + c, b],
            [-a, b - c],
            [-a, -b + c],
            [-a + c, -b],
            [a - c, -b],
          ]
        : [
            [a, -b],
            [a, b],
            [-a, b],
            [-a, -b],
          ];
    return P.map(([x, z]) => [x, y, z]);
  };
  const A = ring(-h[1], 1, 1),
    B = ring(h[1], tx, tz);
  for (let i = 0; i < A.length; i++) {
    const j = (i + 1) % A.length;
    const q = [A[i], A[j], B[j], B[i]];
    const c = v.lerp(A[i], B[j], 0.5);
    m.flat(q, [c[0], 0, c[2]]);
  }
  m.flat(A, [0, -1, 0]);
  m.flat(B, [0, 1, 0]);
  return m.d;
}

export const DEFAULT_TONES = {
  light: [0.62, 0.62, 0.6],
  mid: [0.26, 0.27, 0.29],
  dark: [0.07, 0.075, 0.085],
  accent: [0.6, 0.25, 0.06],
  melt: [1.0, 0.32, 0.06],
};
export function toneOf(plan, t, fallback = 'mid') {
  if (Array.isArray(t)) return t.slice(0, 3);
  return plan.tones?.[t] || DEFAULT_TONES[t] || plan.tones?.[fallback] || DEFAULT_TONES[fallback];
}

export function easeTrack(kind, u) {
  switch (kind) {
    case 'linear':
      return u;
    case 'in':
      return u * u;
    case 'out':
      return 1 - (1 - u) * (1 - u);
    case 'hold':
      return u < 1 ? 0 : 1;
    default:
      return u * u * (3 - 2 * u);
  }
}
const as3 = (s, d = 1) => (s == null ? [d, d, d] : typeof s === 'number' ? [s, s, s] : s);

//
export function compileWorld(plan, keepStill = false) {
  plan = { ...plan, links: (plan.links || []).map((l) => ({ ...l })) };
  const nodes = [],
    byId = new Map();
  const mk = (src, kind) => {
    let pos = src.position || [0, 0, 0],
      base = null,
      L = src.length;
    if (src.from && src.to) {
      const d = sub(src.to, src.from);
      L = len(d);
      pos = v.lerp(src.from, src.to, 0.5);
      base = alignY(d);
    }
    const n = {
      src,
      id: src.id,
      kind,
      index: nodes.length,
      pos,
      rot: src.rotation || [0, 0, 0],
      scale: as3(src.scale),
      base,
      L,
      parentId: kind === 'group' ? src.parent : src.group,
    };
    nodes.push(n);
    if (src.id != null) byId.set(src.id, n);
    return n;
  };
  for (const g of plan.groups || []) mk(g, 'group');
  for (const s of plan.masses || []) {
    const n = mk(s, 'mass');
    n.color = toneOf(plan, s.tone, s.role === 'melt' ? 'melt' : 'mid');
    n.emit = s.emit ?? (s.role === 'melt' ? 3 : 0);
    const r = s.radius ?? 1;
    switch (s.shape) {
      case 'cyl':
      case 'cylinder': {
        const [a, b] = Array.isArray(r) ? r : [r, s.radiusTop ?? r];
        n.mesh = cylMesh(a, b, n.L ?? 1, s.sides);
        n.ext = 2 * Math.max(a, b);
        break;
      }
      case 'sphere': {
        const e = as3(r);
        n.mesh = sphereMesh(e, s.sides);
        n.ext = 2 * Math.min(...e);
        break;
      }
      case 'torus': {
        const t = s.tube ?? r * 0.1;
        n.mesh = torusMesh(r, t, s.arc ?? 360);
        n.ext = 2 * (Array.isArray(t) ? Math.min(...t) : t) * 1.5;
        break;
      }
      case 'frustum': {
        const h = s.half,
          [tx, tz] = s.taper || [1, 1];
        n.mesh = frustumMesh(h, tx, tz, s.cut || 0);
        n.ext = 3 * Math.min(...h);
        break;
      }
      case 'hull':
        n.mesh = hullMesh(s.sections, s.sides || 32);
        n.ext = Math.max(...s.sections.map((q) => Math.min(q.w, q.h)));
        break;
      case 'beam': {
        const w = s.w ?? s.size?.[0] ?? 2,
          h = s.h ?? s.size?.[2] ?? w;
        n.mesh = boxMesh([w, n.L ?? s.size?.[1] ?? 10, h], s.bevel);
        n.ext = Math.min(w, h) * 2;
        break;
      }
      default: {
        const z = as3(s.size ?? 10);
        n.mesh = boxMesh(z, s.bevel);
        n.ext = Math.min(...z) * 1.5;
      }
    }
  }
  for (const n of nodes) {
    n.parent = n.parentId != null ? byId.get(n.parentId) : null;
    if (n.parentId != null && !n.parent) console.warn('unknown group', n.parentId);
    if (n.mesh) {
      let lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < n.mesh.length; i += 6)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], n.mesh[i + k]);
          hi[k] = Math.max(hi[k], n.mesh[i + k]);
        }
      n.lc = v.lerp(lo, hi, 0.5);
      n.lo = lo;
      n.hi = hi;
      n.rad = len(sub(hi, lo)) / 2;
    }
  }
  //
  const order = [],
    seen = new Set();
  const visit = (n) => {
    if (seen.has(n)) return;
    seen.add(n);
    if (n.parent) visit(n.parent);
    order.push(n);
  };
  nodes.forEach(visit);
  const gated = new Set(plan.cut?.gated || []);
  for (const s of plan.shots) for (const k of Object.keys(s.effects || {})) gated.add(k);
  for (const s of plan.shots)
    for (const k of Object.keys(s.tracks || {})) {
      if (!byId.has(k)) console.warn('track for unknown id', k);
    }
  function gate(shot, id, t) {
    if (id == null || !gated.has(id)) return 1;
    let w = shot.effects?.[id];
    if (w === undefined || w === false) return 0;
    if (w === true) return 1;
    if (!Array.isArray(w[0])) w = [w];
    return w.some(([a, b]) => t >= a && t <= b) ? 1 : 0;
  }
  function windowStart(shot, id, t) {
    let w = shot.effects?.[id];
    if (!Array.isArray(w)) return -1e9;
    if (!Array.isArray(w[0])) w = [w];
    const f = w.find(([a, b]) => t >= a && t <= b);
    return f ? f[0] : -1e9;
  }
  function sample(n, keys, t) {
    let i = 0;
    const val = (k, f) =>
      f === 'position'
        ? k.position || n.pos
        : f === 'rotation'
          ? k.rotation || n.rot
          : f === 'scale'
            ? as3(k.scale ?? n.scale)
            : k[f] || null;
    //
    if (!keys._filled) {
      let cur = { position: n.pos, rotation: n.rot, scale: n.scale, quat: n.src.quat || null };
      keys._filled = keys.map(
        (k) =>
          (cur = {
            position: k.position || cur.position,
            rotation: k.rotation || cur.rotation,
            scale: as3(k.scale ?? cur.scale),
            quat: k.quat || cur.quat,
            t: k.t,
            ease: k.ease,
          }),
      );
    }
    const K = keys._filled;
    if (t <= K[0].t) return K[0];
    if (t >= K[K.length - 1].t) return K[K.length - 1];
    while (i < K.length - 2 && t > K[i + 1].t) i++;
    const a = K[i],
      b = K[i + 1],
      u = easeTrack(b.ease, (t - a.t) / Math.max(1e-9, b.t - a.t));
    let q = null;
    if (a.quat && b.quat) {
      const sg = a.quat.reduce((s, c, j) => s + c * b.quat[j], 0) < 0 ? -1 : 1;
      q = a.quat.map((c, j) => c + (sg * b.quat[j] - c) * u);
      const l = Math.hypot(...q);
      q = q.map((c) => c / l);
    }
    return {
      position: v.lerp(a.position, b.position, u),
      rotation: v.lerp(a.rotation, b.rotation, u),
      scale: v.lerp(a.scale, b.scale, u),
      quat: q,
    };
  }
  //
  let frozen = null,
    live = null;
  const snaps = new Map();
  function freeze() {
    if (keepStill) {
      frozen = true;
      live = order.filter((n) => (n.spins = !!(n.src.spin || n.parent?.spins)));
    }
  }
  function pose(shot, t) {
    if (!frozen) return poseAll(shot, t, order);
    let c = snaps.get(shot);
    if (c === undefined) {
      if (Object.keys(shot.tracks || {}).length || Object.values(shot.effects || {}).some(Array.isArray)) {
        snaps.set(shot, null);
        return poseAll(shot, t, order);
      }
      poseAll(shot, t, order);
      c = { m: order.map((n) => (n.moving ? Float32Array.from(n.m) : n.m)), on: order.map((n) => n.on) };
      snaps.set(shot, c);
    }
    if (!c) {
      now = null;
      return poseAll(shot, t, order);
    }
    if (now !== c) {
      for (let i = 0; i < order.length; i++) {
        order[i].m = c.m[i];
        order[i].on = c.on[i];
      }
      now = c;
    }
    if (live.length) {
      poseAll(shot, t, live);
      for (const n of live) n.m = Float32Array.from(n.m);
    }
  }
  let now = null;
  function poseAll(shot, t, list) {
    const clock = (shot.clock ?? shot.start ?? 0) + t;
    for (const n of list) {
      if (n.kind === 'link') continue;
      const keys = shot.tracks?.[n.id];
      //
      const fixed = keepStill && !keys?.length && !n.src.spin && !n.shifts,
        pm0 = n.parent ? n.parent.m : null;
      if (fixed && n.still && n.stillP === pm0) {
        n.m = n.still;
        let on = (n.parent ? n.parent.on : 1) & gate(shot, n.id, t);
        if (n.src.shots && !n.src.shots.includes(shot.id)) on = 0;
        n.on = n.tiny ? 0 : on;
        continue;
      }
      const p = keys?.length
        ? sample(n, keys, t)
        : { position: n.pos, rotation: n.rot, scale: n.scale, quat: n.src.quat };
      let m = p.quat ? quat(p.quat) : euler(p.rotation);
      if (n.base) m = mmul(n.base, m);
      const sp = n.src.spin;
      if (sp) m = mmul(m, axisAngle(sp.axis || [0, 1, 0], (sp.degPerSec || 0) * clock + (sp.phase || 0)));
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] *= Math.max(1e-5, p.scale[c]);
      m[12] = p.position[0];
      m[13] = p.position[1];
      m[14] = p.position[2];
      n.m = n.parent ? mmul(n.parent.m, m) : m;
      if (n.shifts) {
        const s = n.shifts.find((q) => !q.shots || q.shots.includes(shot.id));
        if (s) for (let k = 0; k < 3; k++) n.m[12 + k] += s.offset[k];
      }
      let on = (n.parent ? n.parent.on : 1) & gate(shot, n.id, t);
      if (n.src.shots && !n.src.shots.includes(shot.id)) on = 0;
      const tiny = Math.max(...p.scale) < 1e-3;
      if (tiny) on = 0;
      if (fixed) {
        n.still = n.m;
        n.stillP = pm0;
        n.tiny = tiny;
      }
      n.on = on;
    }
  }
  const anchor = (id, off) => {
    const n = id != null && typeof id === 'string' ? byId.get(id) : null;
    const base = Array.isArray(id) ? id : [0, 0, 0];
    const o = add(base, off || [0, 0, 0]);
    return n ? xfP(n.m, o) : o;
  };
  //
  function link(l, shot, t, K, out) {
    const a = anchor(l.a, l.aOffset),
      b = anchor(l.b, l.bOffset),
      d = sub(b, a),
      D = Math.max(1e-6, len(d));
    const L = Math.max(l.length || D, D);
    let sd = l.slackDir || [0, 1, 0];
    sd = norm(sub(sd, mul(d, dot(sd, d) / (D * D))));
    const sag = Math.sqrt(Math.max(0, (3 * D * (L - D)) / 8));
    for (let i = 0; i < K; i++) {
      const u = i / (K - 1);
      out.set(add(v.lerp(a, b, u), mul(sd, 4 * sag * u * (1 - u))), i * 3);
    }
    return gate(shot, l.id, t);
  }
  //
  const tracked = new Set(plan.cut?.tracked || []);
  for (const s of plan.shots) for (const k of Object.keys(s.tracks || {})) tracked.add(k);
  for (const n of order) {
    n.moving = !!(
      n.src.spin ||
      n.src.shots ||
      (n.id != null && (tracked.has(n.id) || gated.has(n.id))) ||
      n.parent?.moving
    );
  }
  const world = (gid, p) => {
    const n = gid != null ? byId.get(gid) : null;
    return n ? xfP(n.m, p) : p;
  };
  const worldDir = (gid, p) => {
    const n = gid != null ? byId.get(gid) : null;
    return n ? norm(xfD(n.m, p)) : norm(p);
  };
  function bounds() {
    pose(plan.shots[0], 0);
    const lo = [1e12, 1e12, 1e12],
      hi = [-1e12, -1e12, -1e12],
      marks = [];
    for (const n of nodes) {
      if (n.kind !== 'mass' || n.src.noBounds) continue;
      for (let i = 0; i < 8; i++) {
        const p = xfP(n.m, [i & 1 ? n.hi[0] : n.lo[0], i & 2 ? n.hi[1] : n.lo[1], i & 4 ? n.hi[2] : n.lo[2]]);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k], p[k]);
          hi[k] = Math.max(hi[k], p[k]);
        }
      }
      if (n.src.landmark) marks.push({ name: n.id, position: xfP(n.m, n.lc), radius: n.rad });
    }
    if (!marks.length)
      nodes
        .filter((n) => n.kind === 'mass')
        .sort((a, b) => b.rad - a.rad)
        .slice(0, 4)
        .forEach((n) => marks.push({ name: n.id || 'mass' + n.index, position: xfP(n.m, n.lc), radius: n.rad }));
    return { bounds: plan.bounds || { min: lo, max: hi }, landmarks: marks };
  }
  return {
    nodes,
    byId,
    order,
    pose,
    freeze,
    thaw(drop) {
      if (drop) now = null;
    },
    held: () => !!now,
    gate,
    gated,
    windowStart,
    world,
    worldDir,
    bounds,
    link,
  };
}
