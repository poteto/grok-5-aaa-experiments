import { Geo, MAT, IDENT } from '../station/geo.js';
import { LAYOUT } from '../station/layout.js';
import R from './rec.js';

const fract = (x) => x - Math.floor(x);
const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const u8 = (x) => Math.round(cl(x) * 255);

export function vertAttr(m, v, k = 0) {
  const g = m.geo,
    q = v * 32,
    raw = g.b[q + 24],
    mat = raw & 31;
  let seed = g.b[q + 25] / 255,
    wear = g.b[q + 26] / 255,
    inst = false;
  if (m.inst) {
    const s = m.inst[k * 16 + 12],
      w = m.inst[k * 16 + 13];
    if (s >= 0) {
      inst = true;
      seed = mat === 0 ? s : fract(s + (seed - 0.502) * 0.618 + 1);
    }
    if (w >= 0) wear = cl(wear * 0.8 + (w - 0.2) * 0.5);
  }
  return {
    mat,
    seed: Math.round(seed * 255) / 255,
    wear,
    cav: g.b[q + 27] / 255,
    ao: g.b[q + 31] / 255,
    tint: [g.b[q + 28] / 127.5, g.b[q + 29] / 127.5, g.b[q + 30] / 127.5],
    inst,
    held: !!(raw & 32),
  };
}

export function copyBase(dst, m, i0 = 0, i1 = m.geo.ni, k = 0) {
  const g = m.geo,
    map = new Map(),
    M = m.inst ? m.inst.subarray(k * 16, k * 16 + 16) : null;
  const id = (v) => {
    let r = map.get(v);
    if (r !== undefined) return r;
    r = dst.v(0, 0, 0, 0, 1, 0);
    map.set(v, r);
    dst.u.set(g.u.subarray(v * 8, v * 8 + 8), r * 8);
    if (M) {
      const o = r * 8,
        q = r * 32 + 12,
        x = dst.f[o],
        y = dst.f[o + 1],
        z = dst.f[o + 2];
      dst.f[o] = M[0] * x + M[1] * y + M[2] * z + M[3];
      dst.f[o + 1] = M[4] * x + M[5] * y + M[6] * z + M[7];
      dst.f[o + 2] = M[8] * x + M[9] * y + M[10] * z + M[11];
      const a = dst.s[q],
        b = dst.s[q + 1],
        c = dst.s[q + 2],
        A = M[0] * a + M[1] * b + M[2] * c,
        B = M[4] * a + M[5] * b + M[6] * c,
        C = M[8] * a + M[9] * b + M[10] * c,
        l = 127 / (Math.hypot(A, B, C) || 1);
      dst.s[q] = Math.round(A * l);
      dst.s[q + 1] = Math.round(B * l);
      dst.s[q + 2] = Math.round(C * l);
      const e = vertAttr(m, v, k);
      dst.b[r * 32 + 25] = u8(e.seed);
      dst.b[r * 32 + 26] = u8(e.wear);
    }
    return r;
  };
  for (let i = i0; i < i1; i += 3) dst.tri(id(g.idx[i]), id(g.idx[i + 1]), id(g.idx[i + 2]));
  return dst;
}

export function append(dst, src) {
  const b = dst.nv;
  if (dst.nv + src.nv > dst.cap) dst._alloc(Math.max(dst.cap * 2, dst.nv + src.nv));
  dst.u.set(src.u.subarray(0, src.nv * 8), b * 8);
  dst.nv += src.nv;
  if (dst.ni + src.ni > dst.idx.length) {
    const n = new Uint32Array(Math.max(dst.idx.length * 2, dst.ni + src.ni));
    n.set(dst.idx);
    dst.idx = n;
  }
  for (let i = 0; i < src.ni; i++) dst.idx[dst.ni + i] = src.idx[i] + b;
  dst.ni += src.ni;
  return dst;
}

export function hold(g, v, x, y) {
  g.f[v * 8 + 4] = x;
  g.f[v * 8 + 5] = y;
  g.s[v * 32 + 15] = -62;
  g.b[v * 32 + 24] |= 32;
  return v;
}

export function tris(m, pred) {
  const { f, idx, ni, b } = m.geo,
    out = [];
  let cur = null;
  for (let i = 0; i < ni; i += 3) {
    const a = idx[i] * 8,
      c = idx[i + 1] * 8,
      d = idx[i + 2] * 8;
    if (
      pred(
        (f[a] + f[c] + f[d]) / 3,
        (f[a + 1] + f[c + 1] + f[d + 1]) / 3,
        (f[a + 2] + f[c + 2] + f[d + 2]) / 3,
        b[idx[i] * 32 + 24] & 31,
        idx[i],
      )
    ) {
      if (cur && cur.i1 === i) cur.i1 = i + 3;
      else out.push((cur = { mesh: m, i0: i, i1: i + 3 }));
    }
  }
  return out;
}

const ap = (M, x, y, z) => [
  M[0] * x + M[1] * y + M[2] * z + M[3],
  M[4] * x + M[5] * y + M[6] * z + M[7],
  M[8] * x + M[9] * y + M[10] * z + M[11],
];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function finish(s, m, id) {
  s.id = id;
  s.mesh = m;
  s.hide = { mesh: m, i0: s.i0, i1: s.i1 };
  const g = s.geo;
  let best = s.v0;
  for (let v = s.v0; v < s.v1; v++) if (g.b[v * 32 + 31] > g.b[best * 32 + 31]) best = v;
  s.attr = vertAttr(m, best);
  if (s.attr.held) {
    let jx = 0,
      jy = 0;
    for (let v = s.v0; v < s.v1; v++) {
      jx = Math.max(jx, Math.abs(g.f[v * 8 + 4]));
      jy = Math.max(jy, Math.abs(g.f[v * 8 + 5]));
    }
    s.attr.jx = jx;
    s.attr.jy = jy;
  }
  if (s.kind === 'block') {
    const M = s.M;
    s.sx = Math.hypot(M[0], M[4], M[8]);
    s.sy = Math.hypot(M[1], M[5], M[9]);
    s.sz = Math.hypot(M[2], M[6], M[10]);
    s.U = nrm([M[0], M[4], M[8]]);
    s.V = nrm([M[1], M[5], M[9]]);
    s.N = nrm([M[2], M[6], M[10]]);
    s.lohi = s.proto.invB ||= s.proto.geo.bounds();
    const [lo, hi] = s.lohi;
    if (s.o) {
      s.w = s.o.w * s.sx;
      s.h = s.o.h * s.sy;
      s.d = (s.o.d ?? 0.35) * s.sz;
      s.c = ap(M, 0, s.o.h / 2, 0);
    } else {
      s.w = (hi[0] - lo[0]) * s.sx;
      s.h = (hi[1] - lo[1]) * s.sy;
      s.d = (hi[2] - lo[2]) * s.sz;
      s.c = ap(M, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
    }
  } else {
    const [A, B, C, D] = s.q;
    s.c = [0, 1, 2].map((k) => (A[k] + B[k] + C[k] + D[k]) / 4);
    const u = [0, 1, 2].map((k) => (B[k] - A[k] + C[k] - D[k]) / 2),
      v = [0, 1, 2].map((k) => (D[k] - A[k] + C[k] - B[k]) / 2);
    s.w = Math.hypot(...u);
    s.h = Math.hypot(...v);
    s.U = nrm(u);
    s.V = nrm(v);
    let n = nrm(cross(u, v));
    if (n[0] * s.out[0] + n[1] * s.out[1] + n[2] * s.out[2] < 0) n = n.map((x) => -x);
    s.N = n;
    s.d = s.o.dep ? Math.max(...s.o.dep) : s.S.dep;
  }
  s.r = Math.hypot(s.w, s.h) / 2;
  return s;
}

export function makeCtx(world, view, o = {}) {
  const byName = new Map(),
    byGeo = new Map();
  for (const m of world.meshes) {
    if (!byName.has(m.name)) byName.set(m.name, m);
    byGeo.set(m.geo, m);
  }
  const stones = [];
  for (const s of R.stones) {
    const m = byGeo.get(s.geo);
    if (m) stones.push(finish(s, m, stones.length));
  }
  const quality = o.quality ?? 1;
  return {
    world,
    layout: LAYOUT,
    report: {},
    bold: +(o.params?.bold || 0),
    opts: o.opts || {},
    quality,
    params: o.params || {},
    mesh: (n) => byName.get(n),
    meshes: (re) => world.meshes.filter((m) => (re instanceof RegExp ? re.test(m.name || '') : m.name === re)),
    stones,
    extra: R.extra,
    cams: view.cams,
    shots: view.shots,
    seen: view.seen,
    look: view.look,
    edge: (fp) => Math.max(0.04, (1.5 * fp) / Math.sqrt(quality)),
    Geo,
    MAT,
    IDENT,
    vertAttr,
    copyBase,
    append,
    hold,
    tris,
    ground: o.ground || ((x, z) => -50),
  };
}

export function checkPieces(list, part, ctx) {
  const out = [];
  for (const p of list || []) {
    if (!p || !p.levels?.length) continue;
    p.part = part;
    p.hide = (p.hide || [])
      .map((h) => ({ ...h, mesh: typeof h.mesh === 'string' ? ctx.mesh(h.mesh) : h.mesh }))
      .filter((h) => h.mesh);
    for (const h of p.hide) {
      if (h.all) {
        if (h.mesh.inst) h.instAll = true;
        h.i0 = 0;
        h.i1 = h.mesh.geo.ni;
      } else if (h.inst !== undefined) {
        h.i0 = 0;
        h.i1 = h.mesh.geo.ni;
      }
    }
    p.levels = p.levels.filter((l) => l && l.geo);
    if (!p.levels.length) continue;
    if (!p.c || !p.r) {
      const g = p.levels.find((l) => l.geo.nv)?.geo;
      if (!g) continue;
      const [lo, hi] = g.bounds();
      p.c ||= lo.map((x, k) => (x + hi[k]) / 2);
      p.r ||= Math.max(0.1, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
    }
    if (p.inst === undefined) {
      const h = p.hide[0];
      p.inst = !!(h && h.mesh.inst && h.mesh.inst[12] >= 0);
    }
    p.levels.forEach((l, i) => {
      if (l.err === undefined || !Number.isFinite(l.err)) l.err = i === 0 ? 0 : 0.1 * 2 ** (i - 1);
      if (i) l.err = Math.max(l.err, p.levels[i - 1].err);
    });
    if (p.far && p.hide.length) {
      const g = new Geo(256);
      for (const h of p.hide) {
        const n = h.instAll ? h.mesh.inst.length / 16 : 1;
        for (let k = 0; k < n; k++) copyBase(g, h.mesh, h.i0, h.i1, h.inst ?? k);
      }
      p.levels.push({ geo: g, err: Math.max(p.far, p.levels[p.levels.length - 1].err) });
    }
    out.push(p);
  }
  return out;
}
