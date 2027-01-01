export const NS = 96;
export const NA = 64;
export const MAXP = 12;
const TAU = Math.PI * 2,
  H = 0.8660254;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  madd = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]),
  norm = (a) => {
    const l = len(a);
    return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0];
  };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const perp = (a, h) => {
  let p = madd(h, a, -dot(h, a));
  if (len(p) < 1e-3) {
    h = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    p = madd(h, a, -dot(h, a));
  }
  return norm(p);
};
const vec = (v) =>
  v && v.length >= 3 && Number.isFinite(+v[0]) && Number.isFinite(+v[1]) && Number.isFinite(+v[2])
    ? [+v[0], +v[1], +v[2]]
    : null;
export const hash = (v) => {
  v = Math.imul(v ^ (v >>> 16), 0x7feb352d);
  v = Math.imul(v ^ (v >>> 15), 0x846ca68b);
  return (v ^ (v >>> 16)) >>> 0;
};
export const strHash = (s) => {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return hash(h);
};
export const DEFAULTS = {
  size: 0.25,
  wear: 0.2,
  color: [0.011, 0.0115, 0.0125],
  glaze: 1,
  rough: 0.45,
  vary: 1,
  seat: 1,
  gap: 0.004,
  rotate: 0,
};
const LOOK = [
  'size',
  'wear',
  'color',
  'glaze',
  'rough',
  'vary',
  'seat',
  'gap',
  'rotate',
  'cover',
  'seed',
  'uv',
  'edge',
  'modelled',
];
const FRAME = ['axis', 'origin', 'radius', 'length', 'belly'];
const FIN = [
  'paint-white',
  'paint-grey',
  'paint-safety',
  'paint-black',
  'mli-cloth',
  'mli-gold',
  'mli-silver',
  'anodised',
  'anodised-gold',
  'brushed',
  'steel',
  'furnace-alloy',
  'slag',
  'carbon',
  'radiator',
  'solar',
];
const ROLES = new Set(['window', 'lamp', 'glass', 'melt', 'weld']);
const isTiles = (f) => f === 'tiles' || f === 'tile';
const asTag = (t) => (typeof t === 'string' ? { family: t } : t && typeof t === 'object' ? t : null);
function colorOf(c) {
  if (typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c)) {
    const n = parseInt(c.replace('#', ''), 16);
    return [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
  }
  if (typeof c === 'number') return [c, c, c];
  return vec(c) || DEFAULTS.color;
}
/*                                                                              */
export function tagsOf(model, dflt = {}) {
  const parts = model?.parts || [],
    mt = asTag(model?.meta?.fxSurface ?? model?.fxSurface),
    meta = mt && isTiles(mt.family) ? mt : null;
  let any = false;
  const out = parts.map((p) => {
    if (!p || (typeof p.role === 'number' ? p.role >= 1 && p.role <= 5 : ROLES.has(p.role))) return null;
    let t = p.fxSurface !== undefined ? asTag(p.fxSurface) : meta,
      own = p.fxSurface !== undefined;
    if (p.fxSurface === undefined && !meta && !mt && dflt.auto && model?.meta?.fxSurface !== false) {
      const fin = typeof p.finish === 'string' ? p.finish : FIN[(p.finishId ?? 1) & 15];
      if (/tile/i.test(String(p.name || '') + String(p.shipSkin || '')) || fin === 'paint-black' || fin === 'carbon')
        t = { family: 'tiles' };
    }
    if (!t || !isTiles(t.family)) return null;
    const r = { ...DEFAULTS };
    for (const src of [dflt, meta, t])
      if (src) for (const k of [...LOOK, ...FRAME, 'kind']) if (src[k] !== undefined && src[k] !== null) r[k] = src[k];
    if (r.kind === undefined && /flap|cover/i.test(String(p.shipSkin || ''))) r.kind = 'flap';
    if (r.kind === undefined && /hull/i.test(String(p.shipSkin || ''))) r.kind = 'hull';
    r.size = clamp(+r.size || 0.25, 0.03, 5);
    r.wear = clamp(+r.wear || 0, 0, 1.5);
    r.color = colorOf(r.color);
    r.glaze = clamp(+r.glaze || 0, 0, 3);
    r.rough = clamp(+r.rough || 0.45, 0.08, 1);
    r.vary = clamp(+r.vary || 0, 0, 4);
    r.seat = clamp(+r.seat || 0, 0, 4);
    r.gap = clamp(Number.isFinite(+r.gap) ? +r.gap : 0.004, 0, r.size * 0.2);
    r.rotate = +r.rotate || 0;
    r.own = own;
    any = true;
    return r;
  });
  return any ? out : null;
}
export const hasTiles = (model, dflt) => !!tagsOf(model, dflt);

function gather(model, tags) {
  const M = model.mesh,
    P = M.positions,
    N = M.normals,
    I = M.indices,
    parts = model.parts,
    nT = Math.floor(I.length / 3);
  const tPart = new Int32Array(nT).fill(-1);
  let cov = 0;
  parts.forEach((p, i) => {
    if (p.count > 0 && p.start != null) {
      const a = Math.floor(p.start / 3),
        b = Math.min(nT, Math.floor((p.start + p.count) / 3));
      tPart.fill(i, a, b);
      cov += b - a;
    }
  });
  if (cov < nT) {
    const by = new Map(parts.map((p, i) => [p.id ?? i, i]));
    for (let t = 0; t < nT; t++) if (tPart[t] < 0) tPart[t] = by.get(M.partIds ? M.partIds[I[t * 3]] : 0) ?? 0;
  }
  const tris = [];
  for (let t = 0; t < nT; t++) if (tags[tPart[t]]) tris.push(t);
  const n = tris.length,
    V = new Float32Array(n * 9),
    C = new Float32Array(n * 3),
    F = new Float32Array(n * 3),
    A = new Float32Array(n),
    part = new Int32Array(n);
  const key = new Map(),
    par = [],
    wid = new Int32Array(n * 3);
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (let k = 0; k < n; k++) {
    const t = tris[k],
      pi = tPart[t];
    part[k] = pi;
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let j = 0; j < 3; j++) {
      const v = I[t * 3 + j] * 3,
        x = P[v],
        y = P[v + 1],
        z = P[v + 2];
      V[k * 9 + j * 3] = x;
      V[k * 9 + j * 3 + 1] = y;
      V[k * 9 + j * 3 + 2] = z;
      if (N) {
        nx += N[v];
        ny += N[v + 1];
        nz += N[v + 2];
      }
      const s = pi + ':' + Math.round(x * 500) + ',' + Math.round(y * 500) + ',' + Math.round(z * 500);
      let w = key.get(s);
      if (w === undefined) {
        w = par.length;
        par.push(w);
        key.set(s, w);
      }
      wid[k * 3 + j] = w;
    }
    const a = find(wid[k * 3]),
      b = find(wid[k * 3 + 1]);
    if (a !== b) par[b] = a;
    const c = find(wid[k * 3 + 2]),
      a2 = find(a);
    if (a2 !== c) par[c] = a2;
    const o = k * 9,
      ux = V[o + 3] - V[o],
      uy = V[o + 4] - V[o + 1],
      uz = V[o + 5] - V[o + 2],
      vx = V[o + 6] - V[o],
      vy = V[o + 7] - V[o + 1],
      vz = V[o + 8] - V[o + 2];
    let fx = uy * vz - uz * vy,
      fy = uz * vx - ux * vz,
      fz = ux * vy - uy * vx;
    const l = Math.hypot(fx, fy, fz);
    A[k] = l / 2;
    if (l > 0) {
      fx /= l;
      fy /= l;
      fz /= l;
    }
    if (fx * nx + fy * ny + fz * nz < 0) {
      fx = -fx;
      fy = -fy;
      fz = -fz;
    }
    F[k * 3] = fx;
    F[k * 3 + 1] = fy;
    F[k * 3 + 2] = fz;
    for (let j = 0; j < 3; j++) C[k * 3 + j] = (V[o + j] + V[o + 3 + j] + V[o + 6 + j]) / 3;
  }
  const map = new Map(),
    pieces = [];
  for (let k = 0; k < n; k++) {
    if (!(A[k] > 1e-10)) continue;
    const r = find(wid[k * 3]);
    let q = map.get(r);
    if (!q) {
      q = {
        tris: [],
        area: 0,
        part: part[k],
        tag: tags[part[k]],
        c: [0, 0, 0],
        lo: [1e30, 1e30, 1e30],
        hi: [-1e30, -1e30, -1e30],
        T: [0, 0, 0, 0, 0, 0],
      };
      map.set(r, q);
      pieces.push(q);
    }
    q.tris.push(k);
    const w = A[k];
    q.area += w;
    const x = F[k * 3],
      y = F[k * 3 + 1],
      z = F[k * 3 + 2],
      T = q.T;
    T[0] += w * x * x;
    T[1] += w * x * y;
    T[2] += w * x * z;
    T[3] += w * y * y;
    T[4] += w * y * z;
    T[5] += w * z * z;
    for (let j = 0; j < 3; j++) {
      q.c[j] += C[k * 3 + j] * w;
      for (let e = 0; e < 3; e++) {
        const v = V[k * 9 + e * 3 + j];
        if (v < q.lo[j]) q.lo[j] = v;
        if (v > q.hi[j]) q.hi[j] = v;
      }
    }
  }
  for (const q of pieces) {
    q.c = mul(q.c, 1 / q.area);
    const e = eig(q.T);
    q.n = e[0].v;
    q.flat = e[0].l / q.area;
    q.n2 = e[1].v;
    q.n3 = e[2].v;
    q.ext = len(sub(q.hi, q.lo));
  }
  pieces.sort((a, b) => b.area - a.area);
  return { n, V, C, F, A, part, pieces };
}
const g3 = (a, k) => [a[k * 3], a[k * 3 + 1], a[k * 3 + 2]];

function eig(T) {
  const a = [
      [T[0], T[1], T[2]],
      [T[1], T[3], T[4]],
      [T[2], T[4], T[5]],
    ],
    v = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  for (let it = 0; it < 24; it++) {
    let p = 0,
      q = 1;
    if (Math.abs(a[0][2]) > Math.abs(a[p][q])) {
      p = 0;
      q = 2;
    }
    if (Math.abs(a[1][2]) > Math.abs(a[p][q])) {
      p = 1;
      q = 2;
    }
    if (Math.abs(a[p][q]) < 1e-12) break;
    const th = (a[q][q] - a[p][p]) / (2 * a[p][q]),
      t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)),
      c = 1 / Math.sqrt(t * t + 1),
      s = t * c;
    for (let k = 0; k < 3; k++) {
      const x = a[k][p],
        y = a[k][q];
      a[k][p] = c * x - s * y;
      a[k][q] = s * x + c * y;
    }
    for (let k = 0; k < 3; k++) {
      const x = a[p][k],
        y = a[q][k];
      a[p][k] = c * x - s * y;
      a[q][k] = s * x + c * y;
    }
    for (let k = 0; k < 3; k++) {
      const x = v[k][p],
        y = v[k][q];
      v[k][p] = c * x - s * y;
      v[k][q] = s * x + c * y;
    }
  }
  return [0, 1, 2].map((i) => ({ l: a[i][i], v: norm([v[0][i], v[1][i], v[2][i]]) })).sort((x, y) => y.l - x.l);
}

function samples(G, tris, max = 6000) {
  let area = 0;
  for (const k of tris) area += G.A[k];
  const unit = area / max,
    out = [];
  const step = Math.max(1, Math.floor(tris.length / max));
  for (let i = 0; i < tris.length; i += step) {
    const k = tris[i],
      o = k * 9,
      V = G.V,
      m = clamp(Math.ceil(Math.sqrt(G.A[k] / unit)), 1, 12),
      w = (G.A[k] * step) / (m * m),
      n = g3(G.F, k);
    for (let a = 0; a < m; a++)
      for (let b = 0; b < m; b++) {
        let u = (a + 0.5) / m,
          v = (b + 0.5) / m;
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        const s = 1 - u - v;
        out.push({
          p: [
            V[o] * s + V[o + 3] * u + V[o + 6] * v,
            V[o + 1] * s + V[o + 4] * u + V[o + 7] * v,
            V[o + 2] * s + V[o + 5] * u + V[o + 8] * v,
          ],
          n,
          w,
        });
      }
  }
  return out;
}

function fitAxis(S, ax, fixed) {
  const e1 = perp(ax, [0, 1, 0]),
    e2 = cross(ax, e1);
  let a11 = 0,
    a12 = 0,
    a22 = 0,
    b1 = 0,
    b2 = 0,
    W = 0,
    m1 = 0,
    m2 = 0,
    lo1 = 1e30,
    hi1 = -1e30,
    lo2 = 1e30,
    hi2 = -1e30,
    s0 = 1e30,
    s1 = -1e30;
  const Q = [];
  for (const s of S) {
    const x = dot(s.p, e1),
      y = dot(s.p, e2),
      t = dot(s.p, ax);
    let nx = dot(s.n, e1),
      ny = dot(s.n, e2);
    const l = Math.hypot(nx, ny);
    if (x < lo1) lo1 = x;
    if (x > hi1) hi1 = x;
    if (y < lo2) lo2 = y;
    if (y > hi2) hi2 = y;
    if (t < s0) s0 = t;
    if (t > s1) s1 = t;
    m1 += x * s.w;
    m2 += y * s.w;
    W += s.w;
    if (l < 0.3) continue;
    nx /= l;
    ny /= l;
    const w = s.w * l;
    const c11 = ny * ny,
      c12 = -nx * ny,
      c22 = nx * nx;
    a11 += w * c11;
    a12 += w * c12;
    a22 += w * c22;
    b1 += w * (c11 * x + c12 * y);
    b2 += w * (c12 * x + c22 * y);
    Q.push([x, y, nx, ny, w]);
  }
  if (!Q.length || !W) return null;
  let cx = (lo1 + hi1) / 2,
    cy = (lo2 + hi2) / 2;
  const tr = a11 + a22,
    det = a11 * a22 - a12 * a12,
    spread = det / ((tr * tr) / 4 + 1e-30);
  if (fixed) {
    cx = dot(fixed, e1);
    cy = dot(fixed, e2);
  } else if (spread > 0.02) {
    cx = (a22 * b1 - a12 * b2) / det;
    cy = (a11 * b2 - a12 * b1) / det;
  }
  let err = 0,
    ws = 0,
    rs = 0,
    out = 0;
  const bins = new Uint8Array(24);
  for (const [x, y, nx, ny, w] of Q) {
    const dx = x - cx,
      dy = y - cy,
      r = Math.hypot(dx, dy);
    if (r < 1e-6) continue;
    const d = (dx * nx + dy * ny) / r;
    err += w * (1 - Math.abs(d));
    ws += w;
    rs += w * r;
    out += w * d;
    bins[Math.floor((Math.atan2(dy, dx) / TAU + 0.5) * 24) % 24] = 1;
  }
  if (!ws) return null;
  const cover = bins.reduce((a, b) => a + b, 0) / 24;
  return {
    ax,
    c: add(mul(e1, cx), mul(e2, cy)),
    err: err / ws,
    r: rs / ws,
    spread,
    cover,
    len: s1 - s0,
    out: out / ws,
  };
}
function findFrame(S, tag) {
  const given = vec(tag.axis),
    org = vec(tag.origin);
  if (given && len(given) > 0) {
    const f = fitAxis(S, norm(given), org);
    return f && { ...f, given: true };
  }
  const T = [0, 0, 0, 0, 0, 0];
  for (const { n, w } of S) {
    T[0] += w * n[0] * n[0];
    T[1] += w * n[0] * n[1];
    T[2] += w * n[0] * n[2];
    T[3] += w * n[1] * n[1];
    T[4] += w * n[1] * n[2];
    T[5] += w * n[2] * n[2];
  }
  const cands = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    e = eig(T)[2].v;
  if (!cands.some((c) => Math.abs(dot(c, e)) > 0.995)) cands.push(e);
  let best = null;
  for (const ax of cands) {
    const f = fitAxis(S, ax, org);
    if (!f) continue;
    f.merit =
      f.err +
      (f.spread < 0.05 ? 1 : 0) +
      (f.len < f.r * 0.5 ? 0.5 : 0) +
      0.1 * (1 - f.cover) -
      0.02 * Math.min(4, f.len / Math.max(f.r, 1e-3));
    if (!best || f.merit < best.merit - 1e-3) best = f;
  }
  return best;
}

function profile(G, tris, fr, tag) {
  let ax = fr.ax;
  const c0 = fr.c;
  let s0 = 1e30,
    s1 = -1e30;
  const V = G.V;
  for (const k of tris)
    for (let j = 0; j < 3; j++) {
      const o = k * 9 + j * 3,
        s = V[o] * ax[0] + V[o + 1] * ax[1] + V[o + 2] * ax[2];
      if (s < s0) s0 = s;
      if (s > s1) s1 = s;
    }
  const S = samples(G, tris, 5000);
  const rad = (p) => len(madd(sub(p, c0), ax, -dot(sub(p, c0), ax)));
  if (!fr.given) {
    let a = 0,
      b = 0;
    const L = s1 - s0;
    for (const q of S) {
      const u = (dot(q.p, ax) - s0) / L;
      if (u < 0.12) a = Math.max(a, rad(q.p));
      if (u > 0.88) b = Math.max(b, rad(q.p));
    }
    if (a < b * 0.8) {
      ax = mul(ax, -1);
      [s0, s1] = [-s1, -s0];
    }
  }
  let belly = vec(tag.belly);
  if (belly) belly = perp(ax, norm(belly));
  else {
    let m = [0, 0, 0],
      W = 0;
    for (const q of S) {
      const d = sub(q.p, c0);
      m = madd(m, norm(madd(d, ax, -dot(d, ax))), q.w);
      W += q.w;
    }
    belly = len(m) / W > 0.25 ? perp(ax, norm(m)) : Math.abs(ax[1]) > 0.9 ? [0, 0, -1] : perp(ax, [0, -1, 0]);
  }
  const side = cross(ax, belly);
  const org = vec(tag.origin);
  const base = org ? dot(org, ax) : s0;
  const L = Math.max(s1 - s0, 1e-3),
    ds = L / (NS - 1);
  const sec = Array.from({ length: NS }, () => []);
  const loc = (o) => {
    const p = [V[o] - c0[0], V[o + 1] - c0[1], V[o + 2] - c0[2]];
    return [dot(p, ax) - s0, dot(p, belly), dot(p, side)];
  };
  for (const k of tris) {
    const A = loc(k * 9),
      B = loc(k * 9 + 3),
      C = loc(k * 9 + 6);
    const lo = Math.min(A[0], B[0], C[0]),
      hi = Math.max(A[0], B[0], C[0]);
    const i0 = Math.max(0, Math.ceil(lo / ds - 1e-6)),
      i1 = Math.min(NS - 1, Math.floor(hi / ds + 1e-6));
    const E = [
      [A, B],
      [B, C],
      [C, A],
    ];
    for (let i = i0; i <= i1; i++) {
      const s = clamp(i * ds, lo, hi),
        pts = [];
      for (const [p, q] of E)
        if ((p[0] - s) * (q[0] - s) <= 0 && p[0] !== q[0]) {
          const t = (s - p[0]) / (q[0] - p[0]);
          pts.push([p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
        }
      if (pts.length >= 2) sec[i].push(pts[0], pts[1]);
      else if (pts.length) sec[i].push(pts[0], pts[0]);
    }
    if (i1 < i0) {
      const i = clamp(Math.round((lo + hi) / 2 / ds), 0, NS - 1);
      sec[i].push([A[1], A[2]], [B[1], B[2]], [B[1], B[2]], [C[1], C[2]]);
    }
  }
  for (let i = 0; i < NS; i++)
    if (!sec[i].length) {
      for (let d = 1; d < NS; d++) {
        const j = sec[i - d]?.length ? i - d : sec[i + d]?.length ? i + d : -1;
        if (j >= 0) {
          sec[i] = sec[j];
          break;
        }
      }
    }
  const polar = (pts, off) => {
    const R = new Float32Array(NA).fill(-1);
    for (let i = 0; i < pts.length; i += 2) {
      const x0 = pts[i][0] - off,
        y0 = pts[i][1],
        x1 = pts[i + 1][0] - off,
        y1 = pts[i + 1][1];
      const a0 = Math.atan2(y0, x0);
      let da = Math.atan2(y1, x1) - a0;
      if (da > Math.PI) da -= TAU;
      if (da < -Math.PI) da += TAU;
      const r0 = Math.hypot(x0, y0),
        r1 = Math.hypot(x1, y1),
        n = Math.max(1, Math.ceil((Math.abs(da) / TAU) * NA * 2));
      for (let j = 0; j <= n; j++) {
        const t = j / n,
          x = x0 + (x1 - x0) * t,
          y = y0 + (y1 - y0) * t,
          b = ((Math.round((Math.atan2(y, x) / TAU) * NA) % NA) + NA) % NA;
        const r = n === 1 ? (r0 + r1) / 2 : Math.hypot(x, y);
        if (r > R[b]) R[b] = r;
      }
    }
    return R;
  };
  const fill = (R) => {
    const have = [];
    for (let i = 0; i < NA; i++) if (R[i] >= 0) have.push(i);
    const o = Float32Array.from(R);
    if (!have.length) return o.fill(0);
    for (let i = 0; i < NA; i++) if (o[i] < 0 && R[(NA - i) % NA] >= 0) o[i] = R[(NA - i) % NA];
    const h2 = [];
    for (let i = 0; i < NA; i++) if (o[i] >= 0) h2.push(i);
    for (let j = 0; j < h2.length; j++) {
      const a = h2[j],
        b = h2[(j + 1) % h2.length],
        d = (b - a + NA) % NA || NA;
      for (let t = 1; t < d; t++) o[(a + t) % NA] = o[a] + ((o[b] - o[a]) * t) / d;
    }
    return o;
  };
  const stats = (R) => {
    let lo = 1e30,
      hi = 0,
      m = 0,
      n = 0;
    for (const r of R)
      if (r >= 0) {
        lo = Math.min(lo, r);
        hi = Math.max(hi, r);
        m += r;
        n++;
      }
    return { lo, hi, m: n ? m / n : 0, n };
  };
  let P0 = sec.map((s) => polar(s, 0)),
    st = P0.map(stats);
  let imax = 0;
  for (let i = 0; i < NS; i++) if (st[i].m > st[imax].m * 1.01) imax = i;
  const wide = [];
  for (let i = 0; i < NS; i++) if (st[i].m > st[imax].m * 0.97) wide.push(i);
  const iref = wide[wide.length >> 1];
  const ref = st[iref],
    round = (ref.hi - ref.lo) / Math.max(ref.m, 1e-6) < 0.04;
  const off = new Float32Array(NS),
    R = new Float32Array(NS);
  let remap = null,
    shape = null;
  if (round) {
    for (let i = 0; i < NS; i++) R[i] = st[i].m;
  } else {
    shape = fill(P0[iref]);
    let prev = 0;
    const order = [];
    for (let i = iref; i < NS; i++) order.push(i);
    for (let i = iref - 1; i >= 0; i--) order.push(i);
    for (const i of order) {
      if (i === iref - 1) prev = off[iref];
      const pts = [];
      for (let j = 0; j < sec[i].length; j += Math.max(1, Math.floor(sec[i].length / 80))) pts.push(sec[i][j]);
      const cost = (o) => {
        let a = 0,
          b = 0;
        const q = pts.map(([x, y]) => {
          const dx = x - o,
            dy = y,
            r = Math.hypot(dx, dy),
            k = ((Math.round((Math.atan2(dy, dx) / TAU) * NA) % NA) + NA) % NA,
            s = shape[k];
          a += r * s;
          b += s * s;
          return [r, s];
        });
        const sc = a / (b || 1);
        let e = 0;
        for (const [r, s] of q) e += (r - sc * s) ** 2;
        return e / q.length;
      };
      let best = prev,
        bc = cost(prev);
      if (i !== iref)
        for (let stp = ref.m * 0.1; stp > ref.m * 0.004; stp /= 2)
          for (let it = 0; it < 6; it++) {
            const l = cost(best - stp),
              r = cost(best + stp);
            if (l < bc && l <= r) {
              best -= stp;
              bc = l;
            } else if (r < bc) {
              best += stp;
              bc = r;
            } else break;
          }
      off[i] = prev = best;
    }
    const sm = Float32Array.from(off);
    for (let i = 1; i < NS - 1; i++) off[i] = (sm[i - 1] + 2 * sm[i] + sm[i + 1]) / 4;
    const per = (Q) => {
      const acc = [0];
      for (let i = 0; i < NA; i++) {
        const a = (i / NA) * TAU,
          b = ((i + 1) / NA) * TAU,
          r0 = Q[i],
          r1 = Q[(i + 1) % NA];
        acc.push(acc[i] + Math.hypot(r1 * Math.cos(b) - r0 * Math.cos(a), r1 * Math.sin(b) - r0 * Math.sin(a)));
      }
      return acc;
    };
    const acc = per(shape);
    remap = acc.map((v) => v / acc[NA]);
    for (let i = 0; i < NS; i++) R[i] = per(fill(polar(sec[i], off[i])))[NA] / TAU;
    shape = Array.from(shape, (r) => r / Math.max(R[iref], 1e-6));
  }
  const Rs = Float32Array.from(R);
  for (let i = 1; i < NS - 1; i++) if (!round) R[i] = (Rs[i - 1] + 2 * Rs[i] + Rs[i + 1]) / 4;
  let rmax = 0;
  for (const r of R) rmax = Math.max(rmax, r);
  const arc = new Float32Array(NS);
  for (let i = 1; i < NS; i++) arc[i] = arc[i - 1] + Math.hypot(ds, R[i] - R[i - 1], off[i] - off[i - 1]);
  const origin = add(c0, mul(ax, s0));
  return {
    ax,
    belly,
    side,
    origin,
    base: base - s0,
    L,
    ds,
    R,
    arc,
    off,
    remap,
    shape,
    rmax,
    radius: +tag.radius > 0 ? +tag.radius : rmax,
    length: +tag.length > 0 ? +tag.length : L,
  };
}
const at = (H_, s) => {
  const f = clamp(s / H_.ds, 0, NS - 1),
    i = Math.min(NS - 2, Math.floor(f)),
    t = f - i;
  return { r: H_.R[i] + (H_.R[i + 1] - H_.R[i]) * t, o: H_.off[i] + (H_.off[i + 1] - H_.off[i]) * t };
};
function onHull(H_, p, n) {
  const d = sub(p, H_.origin),
    s = dot(d, H_.ax);
  if (s < -0.05 * H_.rmax || s > H_.L + 0.05 * H_.rmax) return false;
  const { r, o } = at(H_, s),
    x = dot(d, H_.belly) - o,
    y = dot(d, H_.side),
    rr = Math.hypot(x, y);
  let want = r;
  if (H_.shape) want = r * H_.shape[((Math.round((Math.atan2(y, x) / TAU) * NA) % NA) + NA) % NA];
  if (Math.abs(rr - want) > Math.max(0.06 * H_.rmax, 0.12 * want) + 0.05) return false;
  if (Math.abs(dot(n, H_.ax)) > 0.8) return true;
  const nx = dot(n, H_.belly),
    ny = dot(n, H_.side),
    l = Math.hypot(nx, ny) || 1;
  return (nx * x + ny * y) / (l * (rr || 1)) > (H_.shape ? 0.2 : 0.8);
}

function coverAt(c, s) {
  if (c == null || c === false) return 4;
  if (typeof c === 'number') return (c * Math.PI) / 180;
  if (!Array.isArray(c) || !c.length) return 4;
  const K = c.slice().sort((a, b) => a[0] - b[0]);
  let v = K[0][1];
  if (s >= K[K.length - 1][0]) v = K[K.length - 1][1];
  else
    for (let i = 0; i + 1 < K.length; i++)
      if (s >= K[i][0] && s <= K[i + 1][0]) {
        v = K[i][1] + ((K[i + 1][1] - K[i][1]) * (s - K[i][0])) / Math.max(1e-6, K[i + 1][0] - K[i][0]);
        break;
      }
  return v >= 180 ? 4 : (v * Math.PI) / 180;
}
export function bands(H_, tag) {
  const size = tag.size,
    swap = Math.abs((((tag.rotate % 60) + 60) % 60) - 30) < 15;
  const across = swap ? H : 1,
    along = swap ? 1 : H;
  const rAt = (m) => {
    let i = 0;
    while (i < NS - 2 && H_.arc[i + 1] < m) i++;
    const t = clamp((m - H_.arc[i]) / Math.max(1e-9, H_.arc[i + 1] - H_.arc[i]), 0, 1);
    return H_.R[i] + (H_.R[i + 1] - H_.R[i]) * t;
  };
  const total = H_.arc[NS - 1];
  const rref = Math.max(H_.rmax, H_.radius);
  const target = (r) => size * (0.7 + 0.3 * clamp((r / rref - 0.15) / 0.7, 0, 1));
  const capR = Math.max(size * 2.2, 0);
  let m0 = 0,
    m1 = total;
  const stp = size * 0.25;
  while (m1 > m0 && rAt(m1) < capR) m1 -= stp;
  while (m0 < m1 && rAt(m0) < capR) m0 += stp;
  let mw = m0,
    rw = 0;
  for (let m = m0; m <= m1; m += stp) {
    const r = rAt(m);
    if (r > rw * 1.005) {
      rw = r;
      mw = m;
    }
  }
  const out = [];
  const band = (a, b, rm) => {
    let n = Math.max(6, Math.round((TAU * rm) / (target(rm) * across)));
    if (swap) n += n & 1;
    const w = (TAU * rm) / n / across,
      L = Math.abs(b - a),
      rows = Math.max(1, Math.round(L / (w * along)));
    out.push({ m0: Math.min(a, b), m1: Math.max(a, b), n, rows, w });
  };
  let c0 = mw,
    c1 = mw;
  while (c1 + stp <= m1 && rAt(c1 + stp) > rw * 0.96) c1 += stp;
  while (c0 - stp >= m0 && rAt(c0 - stp) > rw * 0.96) c0 -= stp;
  if (m1 - c1 < size * 4) c1 = m1;
  if (c0 - m0 < size * 4) c0 = m0;
  const walk = (from, to, dir) => {
    let m = from;
    while ((to - m) * dir > 1e-6 && out.length < 40) {
      const r0 = rAt(m),
        minL = target(r0) * along * 6;
      let e = m,
        lo = r0,
        hi = r0;
      while ((to - e) * dir > 1e-6) {
        const r = rAt(e + dir * stp),
          l2 = Math.min(lo, r),
          h2 = Math.max(hi, r);
        if (h2 / l2 > 1.3 && Math.abs(e - m) >= minL) break;
        lo = l2;
        hi = h2;
        e += dir * stp;
      }
      if ((to - e) * dir < minL) e = to;
      band(m, e, Math.sqrt(lo * hi));
      m = e;
    }
  };
  if (m1 > m0) {
    if (c1 - c0 > size * 8) {
      band(c0, c1, rw);
      walk(c1, m1, 1);
      walk(c0, m0, -1);
    } else {
      walk(mw, m1, 1);
      walk(mw, m0, -1);
    }
  }
  out.sort((a, b) => a.m0 - b.m0);
  for (let i = out.length - 1; i > 0; i--)
    if (out[i].n === out[i - 1].n) {
      const a = out[i - 1],
        b = out[i];
      a.m1 = b.m1;
      a.rows += b.rows;
      out.splice(i, 1);
    }
  const idx = new Float32Array(NS),
    cov = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    let b = 0;
    while (b < out.length - 1 && H_.arc[i] >= out[b].m1) b++;
    idx[i] = b;
    cov[i] = coverAt(tag.cover, i * H_.ds - H_.base);
  }
  return { list: out, idx, cov, swap };
}

function planesOf(G, pieces, hint, size) {
  const groups = [];
  for (const q of pieces.slice(0, 200)) {
    const left = new Map();
    for (const k of q.tris) {
      const n = g3(G.F, k);
      let g = null;
      for (const c of left.values())
        if (Math.abs(dot(c.n, n)) > 0.75) {
          g = c;
          break;
        }
      if (!g) {
        if (left.size > 12) continue;
        g = { n, area: 0, tris: [], c: [0, 0, 0], T: [0, 0, 0, 0, 0, 0] };
        left.set(left.size, g);
      }
      const w = G.A[k];
      g.area += w;
      g.tris.push(k);
      g.c = madd(g.c, g3(G.C, k), w);
      const T = g.T;
      T[0] += w * n[0] * n[0];
      T[1] += w * n[0] * n[1];
      T[2] += w * n[0] * n[2];
      T[3] += w * n[1] * n[1];
      T[4] += w * n[1] * n[2];
      T[5] += w * n[2] * n[2];
    }
    let L = [...left.values()].sort((a, b) => b.area - a.area);
    if (L.length > 1 && L[0].area < q.area * 0.7) {
      const T = [0, 0, 0, 0, 0, 0];
      let c = [0, 0, 0],
        area = 0;
      const tris = [];
      for (const g of L) {
        for (let j = 0; j < 6; j++) T[j] += g.T[j];
        c = add(c, g.c);
        area += g.area;
        for (const k of g.tris) tris.push(k);
      }
      const e = eig(T);
      if (e[0].l / area > 0.5) L = [{ n: e[0].v, area, tris, c, T, wrap: true }];
    }
    for (const g of L) {
      g.c = mul(g.c, 1 / g.area);
      g.n = eig(g.T)[0].v;
      g.main = g === L[0];
      g.piece = q;
      const same = groups.find(
        (o) =>
          Math.abs(dot(o.n, g.n)) > 0.97 &&
          Math.abs(dot(sub(g.c, o.c), o.n)) < 0.6 &&
          len(sub(g.c, o.c)) < Math.sqrt(o.area + g.area) * 3,
      );
      if (same) {
        for (const k of g.tris) same.tris.push(k);
        same.area += g.area;
        same.main ||= g.main;
        same.wrap ||= g.wrap;
      } else groups.push(g);
    }
  }
  groups.sort((a, b) => b.main - a.main || b.area - a.area);
  const out = [];
  for (const g of groups) {
    if (out.length >= MAXP) break;
    let n = g.n;
    if (n[0] + n[1] * 1.01 + n[2] * 1.02 < 0) n = mul(n, -1);
    let v;
    const S = samples(G, g.tris, 400);
    if (hint && Math.abs(dot(hint, n)) < 0.9) v = perp(n, hint);
    else {
      const e1 = perp(n, [1, 0, 0]),
        e2 = cross(n, e1);
      let a = 0,
        b = 0,
        c = 0;
      for (const s of S) {
        const d = sub(s.p, g.c),
          x = dot(d, e1),
          y = dot(d, e2);
        a += x * x * s.w;
        b += x * y * s.w;
        c += y * y * s.w;
      }
      const th = 0.5 * Math.atan2(2 * b, a - c);
      v = add(mul(e1, Math.cos(th)), mul(e2, Math.sin(th)));
      for (const ax of [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ])
        if (Math.abs(dot(v, ax)) > 0.97) {
          v = perp(n, ax);
          break;
        }
    }
    const u = cross(v, n);
    let lo = [1e30, 1e30, 1e30],
      hi = [-1e30, -1e30, -1e30];
    for (const k of g.tris)
      for (let j = 0; j < 3; j++) {
        const o = k * 9 + j * 3,
          d = [G.V[o] - g.c[0], G.V[o + 1] - g.c[1], G.V[o + 2] - g.c[2]],
          w = [dot(d, u), dot(d, v), dot(d, n)];
        for (let i = 0; i < 3; i++) {
          lo[i] = Math.min(lo[i], w[i]);
          hi[i] = Math.max(hi[i], w[i]);
        }
      }
    const width = Math.min(hi[0] - lo[0], hi[1] - lo[1]);
    const plain = width < size * 0.9 || (!g.main && (g.area < size * size * 6 || width < size * 2.5));
    if (!g.main && plain) continue;
    const c = add(g.c, add(add(mul(u, (lo[0] + hi[0]) / 2), mul(v, (lo[1] + hi[1]) / 2)), mul(n, (lo[2] + hi[2]) / 2)));
    out.push({
      c,
      u,
      v,
      n,
      hu: (hi[0] - lo[0]) / 2,
      hv: (hi[1] - lo[1]) / 2,
      hn: (hi[2] - lo[2]) / 2,
      plain,
      wrap: !!g.wrap,
    });
  }
  return out;
}

function modelled(model, p, tag) {
  const M = model.mesh,
    U = M.uvs,
    I = M.indices,
    P = M.positions;
  if (tag.modelled === false || !U || !(p.count > 0) || p.start == null || (p.flags | 0) & 1) return null;
  const nT = Math.floor(p.count / 3);
  if (nT < 200 && !tag.modelled) return null;
  const cell = tag.size * tag.size * H,
    step = Math.max(1, Math.floor(nT / 400));
  let n = 0,
    big = 0,
    mpu = 0,
    ext = 0,
    tot = 0;
  const lo = [1e9, 1e9],
    hi = [-1e9, -1e9];
  const pts = [];
  for (let t = 0; t < nT; t += step) {
    const o = p.start + t * 3,
      a = I[o],
      b = I[o + 1],
      c = I[o + 2];
    const ar = len(cross(sub(g3(P, b), g3(P, a)), sub(g3(P, c), g3(P, a)))) / 2;
    if (ar < 1e-9) continue;
    const ua =
      Math.abs(
        (U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[c * 2] - U[a * 2]) * (U[b * 2 + 1] - U[a * 2 + 1]),
      ) / 2;
    tot += ar;
    if (ar > cell * 1.2 || ua < 1e-12) {
      big += ar;
      continue;
    }
    mpu += Math.sqrt(ar / ua);
    n++;
    for (const v of [a, b, c]) {
      const u = U[v * 2],
        w = U[v * 2 + 1];
      pts.push([u, w]);
      lo[0] = Math.min(lo[0], u);
      lo[1] = Math.min(lo[1], w);
      hi[0] = Math.max(hi[0], u);
      hi[1] = Math.max(hi[1], w);
      ext = Math.max(ext, Math.hypot(u, w));
    }
  }
  if (!n || big > tot * 0.2) return null;
  mpu /= n;
  const scale0 = tag.size / mpu,
    R = 0.57735 * scale0;
  if (ext > R * 1.35 || Math.hypot(lo[0] + hi[0], lo[1] + hi[1]) / 2 > R * 0.3) return null;
  if (!tag.modelled && tot * step < cell * 20) return null;
  let scale = scale0;
  const fit = ext / 0.57735;
  if (Math.abs(fit / scale - 1) < 0.2) scale = fit;
  let ex = 0,
    ey = 0;
  for (const [u, v] of pts) {
    const x = Math.abs(u) / scale,
      y = Math.abs(v) / scale;
    if (Math.hypot(x, y) < 0.3) continue;
    ex += Math.abs(Math.max(y, x * H + y * 0.5) - 0.5);
    ey += Math.abs(Math.max(x, y * H + x * 0.5) - 0.5);
  }
  let byEdge = false;
  const E = M.edges;
  if (E) {
    let same = 0,
      k = 0;
    const seen = new Set();
    for (let t = 0; t < nT; t += step) {
      const o = p.start + t * 3,
        e = E[I[o]];
      k++;
      if (e === E[I[o + 1]] && e === E[I[o + 2]] && e >= 0 && Math.abs(e - Math.round(e)) < 1e-3) {
        same++;
        seen.add(e);
      }
    }
    byEdge = same === k && seen.size > k * 0.3;
  }
  return { scale, swap: ex < ey, byEdge };
}
/*                                                                   */
export function fitModel(model, tags) {
  const res = { parts: tags.map(() => null), hulls: [] };
  const seedOf = (tag, pi, hull) =>
    tag.seed !== undefined ? strHash(tag.seed) : strHash((model.name || '') + (hull ? '' : ':' + pi));
  const rest0 = tags.map((t, pi) => {
    const m = t && modelled(model, model.parts[pi], t);
    if (!m) return t;
    res.parts[pi] = { tag: t, hull: null, seed: seedOf(t, pi), planes: [], mixed: false, own: m };
    return null;
  });
  if (!rest0.some(Boolean)) return res;
  const G = gather(model, rest0);
  if (!G.pieces.length) return res;
  const fkey = (t) => JSON.stringify(FRAME.map((k) => t[k] ?? null));
  const sets = new Map();
  for (const q of G.pieces) {
    const k = fkey(q.tag);
    if (!sets.has(k)) sets.set(k, []);
    sets.get(k).push(q);
  }
  for (const set of sets.values()) {
    const tag = set[0].tag,
      cand = set.filter((q) => q.tag.kind !== 'flap' && q.tag.kind !== 'flat' && !q.tag.uv);
    const forced = cand.filter((q) => q.tag.kind === 'hull');
    let hull = null;
    const curved = forced.length ? forced : cand.filter((q) => q.flat < 0.93);
    const given = !!(vec(tag.axis) && vec(tag.origin));
    let seedSet = curved;
    if (!seedSet.length && given) seedSet = cand.filter((q) => onGiven(q, tag));
    if (seedSet.length) {
      const lead = seedSet[0];
      let fr = findFrame(
        samples(
          G,
          (forced.length ? forced : [lead]).flatMap((q) => q.tris),
          3000,
        ),
        tag,
      );
      const ok =
        fr &&
        (forced.length || given || (fr.err < 0.12 && fr.cover > 0.2 && fr.len > fr.r * 0.6 && fr.r > tag.size * 3));
      if (ok) {
        let use = forced.length ? forced : [lead];
        if (!forced.length) {
          const others = cand.filter((q) => q !== lead);
          const near = others.filter((q) => {
            const d = sub(q.c, fr.c),
              r = len(madd(d, fr.ax, -dot(d, fr.ax)));
            return r < fr.r * 1.5;
          });
          const fits = near.filter((q) => {
            let a = 0;
            const S = samples(G, q.tris, 60);
            let W = 0;
            for (const s of S) {
              const d = sub(s.p, fr.c),
                rd = madd(d, fr.ax, -dot(d, fr.ax)),
                r = len(rd),
                nd = madd(s.n, fr.ax, -dot(s.n, fr.ax));
              W += s.w;
              if (r < fr.r * 1.45 && (Math.abs(dot(s.n, fr.ax)) > 0.8 ? false : dot(norm(nd), rd) / (r || 1) > 0.5))
                a += s.w;
            }
            return a > W * 0.7;
          });
          use = [lead, ...fits];
          if (!given && fits.length) {
            const f2 = fitAxis(
              samples(
                G,
                use.flatMap((q) => q.tris),
                3000,
              ),
              fr.ax,
              vec(tag.origin),
            );
            if (f2) fr = { ...f2, given: fr.given };
          }
        }
        hull = profile(
          G,
          use.flatMap((q) => q.tris),
          fr,
          tag,
        );
        for (const q of use) q.hull = hull;
        for (const q of use) {
          if (q.tag.kind === 'hull') continue;
          const offT = q.tris.filter((k) => !onHull(hull, g3(G.C, k), g3(G.F, k)));
          let a = 0;
          for (const k of offT) a += G.A[k];
          if (a > Math.max(q.area * 0.03, tag.size * tag.size * 8)) q.extra = { tris: offT, area: a };
        }
        res.hulls.push(hull);
      }
    }
    for (const q of set) q.hint = hull?.ax || (vec(q.tag.axis) && norm(vec(q.tag.axis))) || null;
  }
  const byPart = new Map();
  for (const q of G.pieces) {
    if (!byPart.has(q.part)) byPart.set(q.part, []);
    byPart.get(q.part).push(q);
  }
  for (const [pi, L] of byPart) {
    const tag = tags[pi],
      hull = L.find((q) => q.hull)?.hull || null;
    const rest = [];
    for (const q of L) {
      if (!q.hull) rest.push(q);
      else if (q.extra) rest.push(q.extra);
    }
    const seed = seedOf(tag, pi, hull);
    const plan = { tag, hull, seed, planes: [], mixed: !!hull && rest.length > 0 };
    if (tag.uv) plan.uv = true;
    else if (rest.length) plan.planes = planesOf(G, rest, L[0].hint, tag.size);
    if (hull) {
      const k = JSON.stringify([tag.size, tag.rotate, tag.cover ?? null]);
      hull.layouts ||= new Map();
      if (!hull.layouts.has(k)) hull.layouts.set(k, bands(hull, tag));
      plan.bands = hull.layouts.get(k);
    }
    res.parts[pi] = plan;
  }
  return res;
}
function onGiven(q, tag) {
  const ax = norm(vec(tag.axis)),
    o = vec(tag.origin),
    d = sub(q.c, o),
    rd = madd(d, ax, -dot(d, ax)),
    r = len(rd);
  return (
    +tag.radius > 0 &&
    Math.abs(r - tag.radius) < tag.radius * 0.15 &&
    Math.abs(dot(q.n, rd)) / (r || 1) > 0.9 &&
    q.ext > tag.radius
  );
}
