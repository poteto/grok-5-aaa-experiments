//
//
import {
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  lerp,
  clamp,
  sstep,
  ap,
  apT,
  mm,
  m4,
  mul4,
  inv4,
  p4,
  raxis,
  toQ,
  partR,
  ID3,
  tr,
} from './math.js';
import {
  ALL,
  DIGITS,
  NC,
  CUP,
  fi,
  chain,
  SLIM,
  TUCK,
  TUCK2,
  DRAW,
  digitRadius,
  palmUnder,
  objFrame,
  seat,
  fitGrip,
} from './rig.js';
import { B_DIG, B_WR, computeNormals } from './mesh.js';
import { shells, field } from './solid.js';
import { powerWrap, thumbWrap } from './toolfit.js';
import {
  gloveBody,
  deepest,
  dent,
  exactBody,
  poseExact,
  exactPoints,
  exactIn,
  liftOut,
  gatherCloud,
  boxOf,
  thinCloud,
} from './clear.js';
import { depthGrid, intoGrid } from './volume.js';
import { gather } from './wind.js';
import { fitHold, release } from './hold.js';
import { FPS, pack, quant, player, same, alike, maskOf, FITS } from './baked.js';

/*                                                                                                       */
export const LAYERS = {
  close: {
    'B.L': { wrapTool: true, cap: 0.004 },
    'B.R': { pass: 0.003, skip: 0.006, arrive: { most: 0.02, k: 6, until: 0.5, peaks: [0.3], leads: [0.3] } },
  },
  work: { 'A.R': {}, 'A.L': {}, 'B.L': {}, 'B.R': {} },
  'work-2': {
    'A.L': { arrive: { most: 0.03, k: 6, until: 0.5, peaks: [0.4], leads: [0.2, 0.5] } },
    'A.R': {},
    'B.L': {},
    'B.R': { leave: true },
    'C.R': {},
    'C.L': {},
  },
  wide: { 'A.R': {}, 'A.L': {}, 'B.L': {}, 'B.R': {}, 'C.R': {}, 'C.L': {} },
};
const RAIL = 0.0012,
  LIMIT = 0.0015,
  MOST = 0.02,
  HZ = 10;
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const val = (v, t) => (typeof v === 'function' ? v(t) : v);

function kindOf(id, meta) {
  const m = meta?.contact;
  if (m) {
    const k = typeof m === 'string' ? m : m.kind;
    if (k) return k === 'ignore' || k === 'frame' ? null : k;
  }
  if (/^ship-rails/.test(id)) return 'rail';
  if (/^ship-rim/.test(id)) return 'rim';
  if (/^ship-unit/.test(id) || /^soft\.cargo/.test(id)) return 'unit';
  if (/^soft\.tool\b/.test(id)) return 'bag';
  if (/^astro\.\w+\.(tool|socket)/.test(id)) return 'tool';
  return null;
}

//
function surface(id, kind, P, I, M, more = {}) {
  const s = { id, kind, P, I, M, fields: [], ...more };
  let S = null;
  const sheets = kind === 'unit' || kind === 'bag' || kind === 'handle';
  s.solid = () => (S ||= shells(P, I, { cap: kind !== 'rim', rings: kind === 'rim', sheets }));
  let E = null;
  s.exact = (t) => {
    E ||= exactBody(P, I, { cap: kind !== 'rim', rings: kind === 'rim', sheets });
    return s.at ? poseExact(E, s.at(t), t) : E;
  };
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < I.length; i++) {
    const v = I[i] * 3;
    for (let k = 0; k < 3; k++) {
      const x = P[v + k];
      if (x < b[k]) b[k] = x;
      if (x > b[k + 3]) b[k + 3] = x;
    }
  }
  s.box = b;
  return s;
}
const isM = (m) => m && m.length === 16;

/*                                                                                                               */
function finest(m) {
  const lv = (p) => {
    const d = p?.dense;
    if (!d || d.add || d.bind) return null;
    const l = Array.isArray(d.levels) ? d.levels[0] : d.mesh;
    const q = l?.mesh?.positions ? l.mesh : l;
    return q?.positions && q.indices ? q : null;
  };
  if (!m.parts?.some(lv)) return m;
  const P0 = m.mesh.positions,
    I0 = m.mesh.indices,
    P = [],
    I = [],
    parts = [];
  for (const p of m.parts) {
    const q = lv(p),
      start = I.length,
      o = P.length / 3;
    if (q) {
      if (q.indices.length > 3) {
        for (let i = 0; i < q.positions.length; i++) P.push(q.positions[i]);
        for (let i = 0; i < q.indices.length; i++) I.push(q.indices[i] + o);
      }
    } else {
      const map = new Map();
      for (let i = p.start; i < p.start + p.count; i++) {
        const v = I0[i];
        let w = map.get(v);
        if (w === undefined) {
          w = P.length / 3;
          map.set(v, w);
          P.push(P0[v * 3], P0[v * 3 + 1], P0[v * 3 + 2]);
        }
        I.push(w);
      }
    }
    parts.push({ name: p.name, group: p.group, start, count: I.length - start });
  }
  return { ...m, mesh: { positions: Float32Array.from(P), indices: Uint32Array.from(I) }, parts };
}

/*                                                        */
export function surfacesOf(C) {
  const out = [],
    T = C.duration || C.dur || 5;
  for (const it of C.items || []) {
    let m = Array.isArray(it.model) ? it.model[0] : it.model;
    if (!m?.mesh?.indices?.length || it.skip) continue;
    const kind = kindOf(String(it.id), m.meta);
    if (!kind) continue;
    if (!it.o?.deform && (kind === 'unit' || kind === 'tool' || kind === 'handle')) m = finest(m);
    const I = m.mesh.indices,
      P0 = m.mesh.positions,
      o = it.o || {};
    const M = it.moving
      ? (t) => {
          const w = C._world(it, t);
          return w ? Array.from(w) : null;
        }
      : (
          (w) => () =>
            w
        )(Array.from(C._world(it, 0) || ID));
    const d = Array.isArray(o.deform) ? o.deform[0] : o.deform,
      fn = typeof d === 'function' ? d : d?.fn || d?.apply;
    if (fn && !d.parts) {
      const nv = P0.length / 3,
        seen = new Uint8Array(nv),
        order = [];
      for (const v of I)
        if (!seen[v]) {
          seen[v] = 1;
          order.push(v);
        }
      const buf = new Float32Array(order.length * 3),
        rest = new Float32Array(order.length * 3);
      order.forEach((v, i) => {
        rest[i * 3] = P0[v * 3];
        rest[i * 3 + 1] = P0[v * 3 + 1];
        rest[i * 3 + 2] = P0[v * 3 + 2];
      });
      const at = (t) => {
        buf.set(rest);
        fn(t, buf, rest, { rest });
        const P = Float32Array.from(P0);
        for (let i = 0; i < order.length; i++) {
          const v = order[i] * 3;
          P[v] = buf[i * 3];
          P[v + 1] = buf[i * 3 + 1];
          P[v + 2] = buf[i * 3 + 2];
        }
        return P;
      };
      try {
        const A = at(0.5 * T);
        let dev = 0;
        for (const u of [0.05, 0.25, 0.75, 0.95]) {
          const B = at(u * T);
          for (let i = 0; i < A.length; i += 7) dev = Math.max(dev, Math.abs(A[i] - B[i]));
        }
        out.push(surface(it.id, kind, A, I, M, dev > 0.001 ? { at, dev } : {}));
      } catch (e) {
        console.warn('[hands] surface skipped', it.id, e?.message);
      }
      continue;
    }
    if (typeof o.groups === 'function' && m.parts) {
      const G = {};
      for (const p of m.parts) (G[p.group || 'root'] ||= []).push(p);
      for (const [g, L] of Object.entries(G)) {
        const J = [];
        for (const p of L) for (let i = p.start; i < p.start + p.count; i++) J.push(I[i]);
        const gm =
          g === 'root'
            ? M
            : (t) => {
                const w = M(t);
                if (!w) return null;
                const q = o.groups(t, t / T)?.[g];
                return isM(q) ? Array.from(mul4(w, q)) : w;
              };
        out.push(surface(g === 'root' ? it.id : `${it.id}:${g}`, kind, P0, Uint32Array.from(J), gm, { obj: it.id }));
      }
      continue;
    }
    out.push(surface(it.id, kind, P0, I, M));
  }
  return out;
}
/*                                        */
function given(q, xf) {
  if (!q || q.soft) return null;
  const W = xf || ID;
  if (typeof q.sdf === 'function')
    return { id: q.id || 'surface', kind: q.kind || 'handle', sdf: q.sdf, M: () => Array.from(W) };
  if (!q.positions || !q.indices) return null;
  const M = (t) => {
    const m = val(q.matrix, t);
    return isM(m) ? Array.from(mul4(W, m)) : Array.from(W);
  };
  return surface(
    q.id || 'surface',
    q.kind || 'handle',
    q.at ? q.at(0) : q.positions,
    q.indices,
    M,
    q.at ? { at: q.at, dev: 1 } : {},
  );
}

//
function rigOf(g) {
  if (g.refit) return g.refit;
  const n = g.n,
    part = new Int8Array(n).fill(6),
    uniq = [],
    dup = [];
  for (const p of g.parts) {
    let k = DIGITS.findIndex((d) => p.name.includes(d));
    if (k < 0) k = /back|palm/.test(p.name) ? 5 : 6;
    for (let i = p.start; i < p.start + p.count; i++) part[g.weld[g.idx[i]]] = k;
  }
  for (let i = 0; i < n; i++) (g.weld[i] === i ? uniq : dup).push(i);
  //
  const nb = new Map(),
    W = g.weld,
    I = g.idx;
  const link = (a, b) => {
    let s = nb.get(a);
    if (!s) nb.set(a, (s = new Set()));
    s.add(b);
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = W[I[t]],
      b = W[I[t + 1]],
      c = W[I[t + 2]];
    link(a, b);
    link(b, a);
    link(b, c);
    link(c, b);
    link(a, c);
    link(c, a);
  }
  const st = new Int32Array(n + 1),
    adj = [];
  for (let i = 0; i < n; i++) {
    st[i] = adj.length;
    const s = nb.get(i);
    if (s) for (const j of s) adj.push(j);
  }
  st[n] = adj.length;
  //
  const dig = new Int8Array(n).fill(-1),
    dw = new Float32Array(n);
  for (const i of uniq) {
    const acc = [0, 0, 0, 0, 0];
    for (let j = 0; j < 4; j++) {
      const b = g.bi[i * 4 + j],
        w = g.bw[i * 4 + j];
      if (w > 0 && b >= B_DIG && b < B_WR) acc[Math.floor((b - B_DIG) / 96)] += w;
    }
    let k = 0;
    for (let q = 1; q < 5; q++) if (acc[q] > acc[k]) k = q;
    if (acc[k] > 0.5) {
      dig[i] = k;
      dw[i] = acc[k];
    }
  }
  return (g.refit = {
    part,
    uniq: Int32Array.from(uniq),
    dup: Int32Array.from(dup),
    st,
    adj: Int32Array.from(adj),
    dig,
    dw,
    lift: new Float32Array(n),
  });
}

//
function view(list) {
  //
  const L = list.map((q) => ({ ...q, A: Float64Array.from(q.X), B: Float64Array.from(q.Xi) }));
  const one = (q, x, y, z) => {
    const A = q.A;
    return q.at(
      A[0] * x + A[4] * y + A[8] * z + A[12],
      A[1] * x + A[5] * y + A[9] * z + A[13],
      A[2] * x + A[6] * y + A[10] * z + A[14],
    );
  };
  const d =
    L.length === 1
      ? (
          (q) => (x, y, z) =>
            one(q, x, y, z)
        )(L[0])
      : (x, y, z) => {
          let m = 1;
          for (let i = 0; i < L.length; i++) {
            const v = one(L[i], x, y, z);
            if (v < m) m = v;
          }
          return m;
        };
  const grad = (x, y, z, e = 0.002) => {
    const gx = d(x + e, y, z) - d(x - e, y, z),
      gy = d(x, y + e, z) - d(x, y - e, z),
      gz = d(x, y, z + e) - d(x, y, z - e),
      l = Math.hypot(gx, gy, gz);
    return l > 1e-9 ? [gx / l, gy / l, gz / l] : [0, 1, 0];
  };
  return { d, grad, L };
}

//
const DOF = [[0, 1, 3, 4], ...[0, 1, 2, 3].map((i) => [fi(i), fi(i) + 1, fi(i) + 2, fi(i) + 3])];
const RANGE = [
  [
    [-20, 25],
    [-30, 15],
    [-40, 30],
    [-40, 30],
  ],
  [
    [-10, 10],
    [-45, 30],
    [-60, 40],
    [-50, 40],
  ],
];
const ABS = [
  [
    [-10, 70],
    [-5, 80],
    [-15, 75],
    [-10, 80],
  ],
  [
    [-25, 25],
    [-25, 100],
    [-5, 115],
    [-10, 90],
  ],
];

/*                                                                                                    */
function proxy(X, R, r, P, spacing, C = null) {
  const g = X.g,
    out = { palm: [], dig: [[], [], [], [], []], vol: [[], [], [], [], []], pv: null, C },
    seen = new Set();
  const H = r.H,
    S = r.S,
    B = gloveBody(g),
    F = B.F;
  const segOf = (k, q) => {
    const ch = r.chains[k];
    let bs = 0,
      bd = 1e9;
    for (let s = 0; s < 3; s++) {
      const a = ch.P[s],
        b = ch.P[s + 1],
        e = sub(b, a),
        u = clamp(dot(sub(q, a), e) / dot(e, e)),
        dd = len(sub(q, madd(a, e, u)));
      if (dd < bd) {
        bd = dd;
        bs = s;
      }
    }
    return bs;
  };
  const take = (x, y, z, k) => {
    const key =
      (Math.floor(x / spacing) + 500) * 1e6 + (Math.floor(y / spacing) + 500) * 1e3 + Math.floor(z / spacing) + 500;
    if (seen.has(key)) return;
    seen.add(key);
    const q = apT(H, [x - S[0], y - S[1], z - S[2]]);
    if (k >= 0) {
      const bs = segOf(k, q);
      if (k || bs) {
        const ch = r.chains[k],
          l = apT(ch.R[bs], sub(q, ch.P[bs]));
        out.dig[k].push([bs, l[0], l[1], l[2], 0]);
        return;
      }
    }
    out.palm.push([q[0], q[1], q[2], 0]);
  };
  for (const i of R.uniq) if (R.part[i] !== 6) take(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], R.dig[i]);
  for (let j = 0; j < F.n; j++) {
    const a = F.T[j * 3],
      b = F.T[j * 3 + 1],
      c = F.T[j * 3 + 2];
    if (R.part[a] === 6) continue;
    const u = F.W[j * 2],
      v = F.W[j * 2 + 1],
      w = 1 - u - v;
    take(
      P[a * 3] * w + P[b * 3] * u + P[c * 3] * v,
      P[a * 3 + 1] * w + P[b * 3 + 1] * u + P[c * 3 + 1] * v,
      P[a * 3 + 2] * w + P[b * 3 + 2] * u + P[c * 3 + 2] * v,
      R.dig[a],
    );
  }
  if (!C) return out;
  gather(B.topo, P, B.V);
  B.S.update(B.V);
  //
  const segs = [];
  for (let k = 0; k < 5; k++)
    for (let s = k ? 0 : 1; s < 3; s++) {
      const ch = r.chains[k],
        a = add(S, ap(H, ch.P[s])),
        e = ap(H, sub(ch.P[s + 1], ch.P[s]));
      segs.push({ k, s, a, e, l2: dot(e, e) });
    }
  const owner = (x, y, z) => {
    let best = null,
      bd = 0.022 * 0.022;
    for (const q of segs) {
      const dx = x - q.a[0],
        dy = y - q.a[1],
        dz = z - q.a[2],
        t = (dx * q.e[0] + dy * q.e[1] + dz * q.e[2]) / q.l2;
      if ((q.s === 0 && t < 0.25) || (q.k === 0 && q.s === 1 && t < 0)) continue;
      const u = clamp(t),
        ex = dx - q.e[0] * u,
        ey = dy - q.e[1] * u,
        ez = dz - q.e[2] * u,
        d = ex * ex + ey * ey + ez * ez;
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  };
  const fr = (k, s) => {
    const ch = r.chains[k],
      Q = ch.R[s];
    return [ap(H, Q[0]), ap(H, Q[1]), ap(H, Q[2]), add(S, ap(H, ch.P[s]))];
  };
  for (const q of segs) {
    const L = Math.sqrt(q.l2),
      w = q.k ? 0.022 : 0.024;
    const G = depthGrid(
      B,
      fr(q.k, q.s),
      [-w, -w, q.s ? -0.012 : 0],
      [w, w, L + (q.s === 2 ? 0.012 : 0.012)],
      0.004,
      (x, y, z) => owner(x, y, z) === q,
    );
    if (G) out.vol[q.k].push({ s: q.s, G });
  }
  out.pv = depthGrid(
    B,
    [H[0], H[1], H[2], S],
    [-0.075, -0.06, 0.0],
    [0.09, 0.04, 0.15],
    0.004,
    (x, y, z) => !owner(x, y, z),
  );
  return out;
}

/*                                                                  */
function evalDig(k, c, pts, H, S, W, allow, acc, px = null) {
  const ch = chain(k, c);
  const F = [0, 1, 2].map((s) => {
    const R = ch.R[s],
      o = add(S, ap(H, ch.P[s]));
    return [ap(H, R[0]), ap(H, R[1]), ap(H, R[2]), o];
  });
  const mn = [1, 1, 1];
  let pen = 0,
    deep = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      [a, b, e, o] = F[p[0]],
      x = p[1],
      y = p[2],
      z = p[3];
    const d =
      W.d(
        o[0] + a[0] * x + b[0] * y + e[0] * z,
        o[1] + a[1] * x + b[1] * y + e[1] * z,
        o[2] + a[2] * x + b[2] * y + e[2] * z,
      ) - p[4];
    if (!p[5] && d < mn[p[0]]) mn[p[0]] = d;
    if (d < -allow) {
      const v = (-allow - d) * 1000;
      pen += v * v * (p[5] ? 2 : 1);
      if (v > deep) deep = v;
    }
  }
  pen = (pen / Math.max(1, pts.length)) * 20;
  if (px?.C) {
    const v = { pen: 0, deep: 0 };
    for (const q of px.vol[k]) intoGrid(q.G, F[q.s], px.C, allow, v);
    pen += v.pen * 0.4;
    if (v.deep > deep) deep = v.deep;
  }
  acc.mn = mn;
  acc.pen = pen;
  acc.deep = deep;
  acc.ch = ch;
  return acc;
}

function fitDig(k, c, c0, pts, H, S, W, o) {
  const dof = DOF[k],
    rg = o.range?.[k ? 1 : 0] || RANGE[k ? 1 : 0],
    ab = ABS[k ? 1 : 0],
    acc = {};
  const ref = o.ref || c0,
    prior = o.prior ?? 0.15,
    pull = o.pull || 0,
    allow = o.allow;
  const lo = dof.map((j, i) => Math.min(c0[j], Math.max(ab[i][0], c0[j] + rg[i][0]))),
    hi = dof.map((j, i) => Math.max(c0[j], Math.min(ab[i][1], c0[j] + rg[i][1])));
  const cost = () => {
    evalDig(k, c, pts, H, S, W, allow, acc, o.px);
    let e = acc.pen * 4 + acc.deep * acc.deep * 2;
    for (let i = 0; i < 4; i++) {
      const v = c[dof[i]] - ref[dof[i]];
      e += prior * v * v * (i === 0 && k ? 3 : 1);
    }
    if (pull) {
      const m = Math.min(acc.mn[1], acc.mn[2]) * 1000;
      if (m > 0) e += pull * (m < 8 ? m * m : 64 + 16 * (m - 8));
      if (k && o.wrap) {
        const m1 = acc.mn[1] * 1000,
          m2 = acc.mn[2] * 1000;
        e += pull * 0.5 * (Math.min(Math.max(m1, 0), 20) ** 2 + Math.min(Math.max(m2, 0), 20) ** 2);
      }
    }
    if (o.extra) e += o.extra(k, acc, c);
    return e;
  };
  let best = cost();
  for (const s of o.steps || [12, 6, 3, 1.5]) {
    for (let it = 0; it < 6; it++) {
      let moved = false;
      for (let i = 0; i < 4; i++) {
        if (o.skip?.[k ? 1 : 0]?.includes(i)) continue;
        const j = dof[i],
          v0 = c[j];
        for (const sg of [-1, 1]) {
          c[j] = clamp(v0 + sg * s, lo[i], hi[i]);
          if (c[j] === v0) continue;
          const e = cost();
          if (e < best - 1e-6) {
            best = e;
            moved = true;
            break;
          }
          c[j] = v0;
        }
      }
      //
      if (k)
        for (const [a, b] of [
          [1, 1],
          [1, -1],
        ]) {
          const j1 = dof[1],
            j2 = dof[2],
            v1 = c[j1],
            v2 = c[j2];
          let ok = false;
          for (const sg of [-1, 1]) {
            c[j1] = clamp(v1 + sg * a * s, lo[1], hi[1]);
            c[j2] = clamp(v2 + sg * b * s, lo[2], hi[2]);
            const e = cost();
            if (e < best - 1e-6) {
              best = e;
              moved = ok = true;
              break;
            }
            c[j1] = v1;
            c[j2] = v2;
          }
          if (ok) break;
        }
      if (!moved) break;
    }
  }
  return best;
}

function palmCost(pts, H, S, W, allow, px = null) {
  let pen = 0,
    deep = 0,
    mn = 1;
  for (const p of pts) {
    const q = ap(H, p),
      d = W.d(q[0] + S[0], q[1] + S[1], q[2] + S[2]) - p[3];
    if (d < mn && !p[4]) mn = d;
    if (d < -allow) {
      const v = (-allow - d) * 1000;
      pen += v * v;
      if (v > deep) deep = v;
    }
  }
  pen = (pen / Math.max(1, pts.length)) * 80;
  if (px?.pv) {
    const v = intoGrid(px.pv, [H[0], H[1], H[2], S], px.C, allow, { pen: 0, deep: 0 });
    pen += v.pen * 0.6;
    if (v.deep > deep) deep = v.deep;
  }
  return { e: pen + deep * deep * 2, mn, deep };
}

/*                                          */
function shiftPalm(pts, H, S, W, allow, most, t0 = [0, 0, 0], extra, px = null) {
  let t = t0.slice();
  const cost = (v) => {
    const l = len(v);
    if (l > most + 1e-6) return 1e12;
    return palmCost(pts, H, add(S, v), W, allow, px).e + 0.3 * (l * 1000) ** 2 + (extra ? extra(v) : 0);
  };
  let best = cost(t);
  if (!extra && palmCost(pts, H, add(S, t), W, allow, px).deep <= 0) return t;
  //
  if (px?.pv)
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          if (!x && !y && !z) continue;
          const d = norm([x, y, z]);
          for (const m of [0.005, 0.01, 0.015, 0.02]) {
            const v = madd(t0, d, m),
              e = cost(v);
            if (e < best) {
              best = e;
              t = v;
            }
          }
        }
  //
  if (!extra) {
    let g = [0, 0, 0],
      deep = 0;
    for (const p of pts) {
      const q = add(add(S, t), ap(H, p)),
        d = W.d(q[0], q[1], q[2]) - p[3];
      if (d < -allow) {
        g = madd(g, W.grad(q[0], q[1], q[2], 0.004), -d);
        deep = Math.max(deep, -d - allow);
      }
    }
    if (len(g) > 0) {
      g = norm(g);
      for (const f of [0.5, 1, 1.5]) {
        let v = madd(t, g, deep * f);
        const l = len(v);
        if (l > most) v = mul(v, most / l);
        const e = cost(v);
        if (e < best) {
          best = e;
          t = v;
        }
      }
    }
  }
  for (const s of [0.008, 0.004, 0.002, 0.001])
    for (let it = 0; it < 5; it++) {
      let moved = false;
      for (let a = 0; a < 3; a++)
        for (const sg of [-1, 1]) {
          const v = t.slice();
          v[a] += sg * s;
          const e = cost(v);
          if (e < best - 1e-6) {
            best = e;
            t = v;
            moved = true;
            break;
          }
        }
      if (!moved) break;
    }
  return t;
}

//
/*                                                                                        */
function wrapTool(X, R, st, r, W, px, cam, tune, cloudOf) {
  const G = st.contact,
    O = G.out || G.F,
    def = G.def || {};
  const roll0 = def.give?.roll ?? def.roll ?? 0,
    tilt0 = (def.tilt || 0) + (def.give?.tilt || 0);
  const c = Float64Array.from(st.c);
  c[TUCK] = tune.tuck ?? 0.08;
  c[TUCK2] = tune.tuck2 ?? 0.02;
  c[SLIM] = tune.slim ?? 0.03;
  c[DRAW] = 0;
  c[CUP] = 0;
  const place = (roll, z, tilt) => {
    const I = seat(objFrame([tune.x ?? 0.004, -0.04, z], tilt, roll, def.pitch || 0), G.shape, tune.seat ?? 0.006);
    const H = mm(O.R, tr(I.R)),
      S = sub(O.o, ap(H, I.o));
    const dist = (p) => {
      const q = add(S, ap(H, p));
      return W.d(q[0], q[1], q[2]);
    };
    return {
      I,
      H,
      S,
      dist,
      roll,
      z,
      tilt,
      moved: len(sub(add(S, ap(H, [0, -0.02, 0.065])), add(r.S, ap(r.H, [0, -0.02, 0.065])))),
    };
  };
  const opt = {
    press: tune.press ?? 0.004,
    goal: tune.goal ?? 250,
    curl: 0.8,
    reach: tune.reach ?? 5,
    room: tune.room ?? 0.034,
    pip: tune.pip ?? 90,
    pipW: tune.pipW ?? 1.5,
    tie: 0.25,
    spread: tune.spread || [-5, -1, 3, 10],
  };
  const tilt = tune.tilt ?? clamp(tilt0, 6, 14);
  let best = null;
  for (const dr of tune.rolls || [-12, -6, 0, 6])
    for (const z of tune.zs || [0.08]) {
      const P = place(roll0 + dr, z, tilt);
      if (P.moved > 0.022 && best) continue;
      const o = { ...opt, cam: cam && apT(P.H, cam) };
      const k = powerWrap(Float64Array.from(c), P.I, P.dist, o, [1, 2, 3], true) + 2 * (P.moved * 1000) ** 2;
      if (!best || k < best.k) best = { ...P, k, o };
    }
  const { I, H, S, dist } = best;
  powerWrap(c, I, dist, best.o);
  //
  {
    const a = fi(0),
      b = fi(1);
    c[a] = Math.max(c[a], c[b] - 3);
    c[a + 1] = Math.max(c[a + 1], c[b + 1] - 8);
    c[a + 2] = Math.max(c[a + 2], c[b + 2] - 5);
    c[a + 3] = Math.min(c[a + 3], 0.8 * c[a + 2]);
  }
  thumbWrap(c, I, dist, {
    ang: tune.ang ?? 240,
    along: tune.along ?? 0.04,
    lo: [10, 40, 40, 15, 30, -30],
    hi: [55, 70, 80, 65, 75, 30],
  });
  //
  const Rr = mm(H, tr(r.H)),
    t0 = sub(S, ap(Rr, r.S));
  const skin = (cc, t) =>
    X.skin({ ...st, c: Float64Array.from(cc), key: null, fit: { R: Rr, t: add(t0, t), raw: true, post: () => {} } });
  skin(c, [0, 0, 0]);
  const f = fitHold(X, R, { ...st, c, contact: { ...G, F: I } }, skin, cloudOf(X.sk.cP), W, {
    most: 0.01,
    allow: tune.allow ?? 0.0012,
    prior: tune.prior ?? 0.3,
    spread: 6,
    tries: 8,
    curl: 0.3,
    index: 22,
    give: tune.give ?? 0.003,
    ...(tune.hold || {}),
  });
  c.set(f.c);
  const S2 = add(S, f.t);
  //
  const t = sub(S2, ap(Rr, r.S));
  return { c, R: Rr, t, info: { roll: best.roll, tilt, z: best.z, moved: best.moved, after: f.deep / 1000 } };
}

//
function flatten(X, R, P, N, W, gap, most) {
  const g = X.g,
    U = R.uniq,
    lift = R.lift;
  const D = (R.D ||= new Float32Array(g.n * 3)),
    E = (R.E ||= new Float32Array(g.n * 3)),
    hit = (R.hit ||= new Uint8Array(g.n));
  D.fill(0);
  hit.fill(0);
  let any = 0,
    worst = 0;
  for (let q = 0; q < U.length; q++) {
    const i = U[q],
      o = i * 3,
      x = P[o],
      y = P[o + 1],
      z = P[o + 2],
      want = gap + lift[i] * 0.8,
      d = W.d(x, y, z) - want;
    if (d >= 0) continue;
    let gr = W.grad(x, y, z, 0.0015);
    //
    const nx = N[o],
      ny = N[o + 1],
      nz = N[o + 2],
      nl = Math.hypot(nx, ny, nz) || 1;
    const facing = -(gr[0] * nx + gr[1] * ny + gr[2] * nz) / nl;
    if (facing < -0.2 && d < -0.003) {
      //
      const bx = -nx / nl,
        by = -ny / nl,
        bz = -nz / nl;
      let s = 0.002;
      for (; s < most; s += 0.002) if (W.d(x + bx * s, y + by * s, z + bz * s) >= want) break;
      if (s < most) {
        D[o] = bx * s;
        D[o + 1] = by * s;
        D[o + 2] = bz * s;
        hit[i] = 1;
        any++;
        continue;
      }
    }
    const m = Math.min(-d, most);
    D[o] = gr[0] * m;
    D[o + 1] = gr[1] * m;
    D[o + 2] = gr[2] * m;
    hit[i] = 1;
    any++;
    if (-d > worst) worst = -d;
  }
  //
  const F = gloveBody(g).F,
    vd = (R.vd ||= new Float32Array(g.n));
  for (let q = 0; q < U.length; q++) {
    const i = U[q],
      o = i * 3;
    vd[i] = W.d(P[o], P[o + 1], P[o + 2]);
  }
  for (let j = 0; j < F.n; j++) {
    const a = F.T[j * 3],
      b = F.T[j * 3 + 1],
      c = F.T[j * 3 + 2];
    if (vd[a] > 0.012 && vd[b] > 0.012 && vd[c] > 0.012) continue;
    const u = F.W[j * 2],
      v = F.W[j * 2 + 1],
      w = 1 - u - v,
      A = a * 3,
      B = b * 3,
      C = c * 3;
    const x = P[A] * w + P[B] * u + P[C] * v,
      y = P[A + 1] * w + P[B + 1] * u + P[C + 1] * v,
      z = P[A + 2] * w + P[B + 2] * u + P[C + 2] * v,
      d = W.d(x, y, z) - gap;
    if (d >= 0) continue;
    const gr = W.grad(x, y, z, 0.0015),
      m = Math.min(-d, most);
    for (const i of [a, b, c]) {
      const o = i * 3;
      if (hit[i] && Math.hypot(D[o], D[o + 1], D[o + 2]) >= m) continue;
      D[o] = gr[0] * m;
      D[o + 1] = gr[1] * m;
      D[o + 2] = gr[2] * m;
      hit[i] = 1;
      any++;
    }
  }
  if (!any) return 0;
  //
  for (let pass = 0; pass < 2; pass++) {
    E.set(D);
    for (let q = 0; q < U.length; q++) {
      const i = U[q];
      if (hit[i] === 1) continue;
      const a = R.st[i],
        b = R.st[i + 1];
      if (a === b) continue;
      let x = 0,
        y = 0,
        z = 0,
        c = 0;
      for (let j = a; j < b; j++) {
        const v = R.adj[j];
        if (hit[v]) {
          x += E[v * 3];
          y += E[v * 3 + 1];
          z += E[v * 3 + 2];
          c++;
        }
      }
      if (c) {
        const k = 0.8 / (b - a);
        D[i * 3] = x * k;
        D[i * 3 + 1] = y * k;
        D[i * 3 + 2] = z * k;
        hit[i] = 2;
      }
    }
  }
  for (let q = 0; q < U.length; q++) {
    const i = U[q];
    if (!hit[i]) continue;
    const o = i * 3;
    P[o] += D[o];
    P[o + 1] += D[o + 1];
    P[o + 2] += D[o + 2];
    if (hit[i] === 1)
      for (let it = 0; it < 2; it++) {
        const want = gap + lift[i] * 0.8,
          d = W.d(P[o], P[o + 1], P[o + 2]) - want;
        if (d >= -0.0002) break;
        const gr = W.grad(P[o], P[o + 1], P[o + 2], 0.0015);
        const m = Math.min(-d, 0.004);
        P[o] += gr[0] * m;
        P[o + 1] += gr[1] * m;
        P[o + 2] += gr[2] * m;
      }
  }
  for (const i of R.dup) {
    const w = g.weld[i] * 3;
    P[i * 3] = P[w];
    P[i * 3 + 1] = P[w + 1];
    P[i * 3 + 2] = P[w + 2];
  }
  if (!X.cheap) {
    const N2 = (R.N2 ||= new Float32Array(g.n * 3));
    N2.set(N);
    computeNormals(g, P, N2);
    for (let i = 0; i < g.nSoft; i++)
      if (hit[g.weld[i]]) {
        N[i * 3] = N2[i * 3];
        N[i * 3 + 1] = N2[i * 3 + 1];
        N[i * 3 + 2] = N2[i * 3 + 2];
      }
  }
  return worst;
}

//
function layerFor(glove, fn, Mw, surfs, T, cfg, log) {
  const X = glove.inner,
    ctx = glove.bound.ctx,
    R = rigOf(X.g),
    body = ctx.body,
    side = glove.side;
  const C2O = Array.from(m4(X.C2O, [0, 0, 0]));
  const n = Math.round(T * HZ) + 1,
    ts = Array.from({ length: n }, (_, i) => Math.min(T, i / HZ));
  const world = (t) => {
    const m = Mw(t);
    return m ? Array.from(mul4(m, C2O)) : null;
  };
  const contacts = (body.perf?.contacts || []).filter(
    (k) => k && k.hand === ctx.i && Number.isFinite(k.t0) && Number.isFinite(k.t1),
  );
  const off = (t) => contacts.some((k) => k.surface === false && t >= k.t0 - 0.3 && t <= k.t1 + 0.3);
  //
  const G = ts.map(world);
  const mine = [];
  for (const s of surfs) {
    if (s.sdf) {
      mine.push({ s, F: null });
      continue;
    }
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (!G[i]) continue;
      const M = s.M(ts[i]);
      if (!M) continue;
      const c = p4(mul4(inv4(M), G[i]), [0, -0.03, 0.08]),
        b = s.box,
        r = 0.17;
      if (
        c[0] < b[0] - r ||
        c[1] < b[1] - r ||
        c[2] < b[2] - r ||
        c[0] > b[3] + r ||
        c[1] > b[4] + r ||
        c[2] > b[5] + r
      )
        continue;
      pts.push({ c, i });
    }
    if (!pts.length) continue;
    //
    const groups = [];
    for (const p of pts) {
      let gq = groups.find((q) => len(sub(q.c, p.c)) < 0.12 && (!s.at || Math.abs(ts[q.i] - ts[p.i]) < 1.5));
      if (!gq) groups.push((gq = { c: p.c, i: p.i, lo: p.c.slice(), hi: p.c.slice(), L: [] }));
      gq.L.push(p);
      for (let k = 0; k < 3; k++) {
        gq.lo[k] = Math.min(gq.lo[k], p.c[k]);
        gq.hi[k] = Math.max(gq.hi[k], p.c[k]);
      }
    }
    for (const q of groups) {
      const r = 0.15,
        lo = q.lo.map((v, k) => Math.max(v - r, s.box[k] - 0.03)),
        hi = q.hi.map((v, k) => Math.min(v + r, s.box[k + 3] + 0.03));
      if (lo.some((v, k) => v >= hi[k])) continue;
      const vol = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]);
      const h = Math.max(0.003, Math.cbrt(vol / 700000));
      const tm = ts[q.L[q.L.length >> 1].i];
      const S = s.at
        ? shells(s.at(tm), s.I, {
            cap: s.kind !== 'rim',
            rings: s.kind === 'rim',
            sheets: s.kind === 'unit' || s.kind === 'bag' || s.kind === 'handle',
          })
        : s.solid();
      //
      const F = field(S, lo, hi, h, s.kind === 'rail' && X.live ? { grow: RAIL } : {});
      if (!F) continue;
      mine.push({ s, F, c: q.c, tm });
    }
  }
  if (!mine.length) return null;
  const viewAt = (t) => {
    const Gm = world(t);
    if (!Gm) return null;
    const Gi = inv4(Gm),
      L = [],
      used = new Map();
    for (const m of mine) {
      const M = m.s.M(t);
      if (!M) continue;
      const Xm = Array.from(mul4(inv4(M), Gm));
      if (m.s.sdf) {
        L.push({ X: Xm, Xi: Array.from(mul4(Gi, M)), at: (x, y, z) => m.s.sdf(x, y, z, t), m });
        continue;
      }
      const c = p4(Xm, [0, -0.03, 0.08]),
        dd = len(sub(c, m.c)) + (m.s.at ? Math.abs(t - m.tm) * 0.05 : 0);
      if (len(sub(c, m.c)) > 0.2) continue;
      const u = used.get(m.s);
      if (!u || dd < u.dd) used.set(m.s, { dd, X: Xm, Xi: Array.from(mul4(Gi, M)), at: m.F.at, m });
    }
    for (const u of used.values()) L.push(u);
    return L.length ? view(L) : null;
  };
  const state = (t) => {
    const inp = fn(t),
      st = X.resolve(inp);
    st.key = null;
    return { inp, st };
  };
  const FS = gloveBody(X.g).F,
    vd = new Float32Array(X.g.n);
  const depth = (P, W, step = 1) => {
    let mn = 1;
    const per = [1, 1, 1, 1, 1, 1, 1];
    for (let q = 0; q < R.uniq.length; q += step) {
      const i = R.uniq[q],
        d = W.d(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      vd[i] = d;
      const k = R.part[i];
      if (d < per[k]) per[k] = d;
      if (d < mn) mn = d;
    }
    if (step === 1 && mn < 0.012)
      for (let j = 0; j < FS.n; j++) {
        const a = FS.T[j * 3],
          b = FS.T[j * 3 + 1],
          c = FS.T[j * 3 + 2];
        if (vd[a] > 0.012 && vd[b] > 0.012 && vd[c] > 0.012) continue;
        const u = FS.W[j * 2],
          v = FS.W[j * 2 + 1],
          w = 1 - u - v,
          d = W.d(
            P[a * 3] * w + P[b * 3] * u + P[c * 3] * v,
            P[a * 3 + 1] * w + P[b * 3 + 1] * u + P[c * 3 + 1] * v,
            P[a * 3 + 2] * w + P[b * 3 + 2] * u + P[c * 3 + 2] * v,
          );
        const k = R.part[a];
        if (d < per[k]) per[k] = d;
        if (d < mn) mn = d;
      }
    return { mn, per };
  };
  //
  const body1 = gloveBody(X.g);
  const around = (P, W, pad = 0.002) => {
    const [lo, hi] = boxOf(P, R, pad);
    return gatherCloud(
      W.L.filter((q) => q.m.F).map((q) => ({ G: q.m.F.G, B: q.B })),
      lo,
      hi,
    );
  };
  const back = (P, N, W) => deepest(body1, P, around(P, W));
  //
  const S = ts.map((t) => {
    const W = off(t) ? null : viewAt(t);
    if (!W) return { t, W: null, d: 0 };
    const { inp, st } = state(t);
    X.skin(st);
    const m = depth(X.sk.cP, W);
    let d = Math.max(0, -m.mn);
    if (m.mn < 0.015 && d < 0.006 && (Math.round(t * HZ) % 2 === 0 || d > 0.0005))
      d = Math.max(d, back(X.sk.cP, X.sk.cN, W));
    return { t, W, inp, st, d, m };
  });
  const before = Math.max(0, ...S.map((s) => s.d));
  if (before < LIMIT && !cfg.wrapTool) return { before, idle: true };
  //
  if (Math.max(0, ...S.map((s) => (s.W ? -s.m.mn : 0))) > 0.035) return { before, idle: true, deep: true };
  const allow = 0.0012,
    spacing = 0.006;
  const pose = (s, t = [0, 0, 0], c = s.st.c) => {
    const st = { ...s.st, c: Float64Array.from(c), key: null, fit: { t, raw: true, post: () => {} } };
    const r = X.skin(st);
    return {
      r: { ...r, S: sub(r.S, t) },
      px: proxy(X, R, r, X.sk.cP, spacing, (s.C ||= thinCloud(around(X.sk.cP, s.W, 0.03)))),
    };
  };
  const fix = S.map(() => ({ dc: new Float64Array(NC), t: [0, 0, 0], R: null }));
  const isFlat = (st) => st.contact?.shape?.kind === 'plane' || st.contact?.shape?.kind === 'solid';
  const solve = (s, o = {}) => {
    let { r, px } = pose(s);
    const c0 = s.st.c,
      c = Float64Array.from(c0),
      held = s.st.cw > 0.5,
      flat = isFlat(s.st),
      most = cfg.most ?? MOST;
    const narrow =
      held &&
      !flat &&
      s.W.L.some((q) => q.m.s.kind === 'unit' || q.m.s.kind === 'handle') &&
      !/rail/.test(s.st.contact?.def?.base || s.st.contact?.name || '');
    if (o.seed) for (let j = 0; j < NC; j++) c[j] += o.seed.dc[j];
    const ref = o.seed ? Float64Array.from(c) : c0;
    let t = shiftPalm(px.palm, r.H, r.S, s.W, allow, most, o.seed ? o.seed.t : [0, 0, 0], null, px);
    const fo = {
      allow,
      ref,
      prior: o.seed ? 0.3 : 0.08,
      pull: held ? (flat ? 1.5 : 2) : 0,
      wrap: held && !flat,
      steps: o.seed ? [6, 3, 1.5] : [12, 6, 3, 1.5],
      px,
    };
    if (held && narrow) {
      fo.skip = [null, [0]];
    }
    if (!held)
      fo.range = [
        [
          [-20, 25],
          [-30, 15],
          [-40, 20],
          [-40, 20],
        ],
        [
          [-8, 8],
          [-45, 20],
          [-60, 25],
          [-50, 20],
        ],
      ];
    const ev = (k, v = t) => evalDig(k, c, px.dig[k], r.H, add(r.S, v), s.W, allow, {}, px);
    const run = () => {
      fo.px = px;
      for (const k of [2, 1, 3, 4, 0]) {
        const a = ev(k);
        if (!held && a.deep <= 0 && !o.seed) continue;
        if (held && a.deep <= 0 && Math.min(a.mn[1], a.mn[2]) > 0.02) continue;
        fitDig(k, c, c0, px.dig[k], r.H, add(r.S, t), s.W, fo);
      }
    };
    run();
    //
    const left = () => {
      let d = palmCost(px.palm, r.H, add(r.S, t), s.W, allow, px).deep;
      for (let k = 0; k < 5; k++) d = Math.max(d, ev(k).deep);
      return d;
    };
    const shift = () => {
      const ex = (v) => {
        const q = add(t, v);
        let e = palmCost(px.palm, r.H, add(r.S, q), s.W, allow, px).e;
        for (let k = 0; k < 5; k++) {
          const a = ev(k, q);
          e += a.pen * 4 + a.deep * a.deep * 2;
        }
        return e + 0.3 * (len(q) * 1000) ** 2;
      };
      let v = [0, 0, 0],
        best = ex(v);
      for (const st of [0.006, 0.003, 0.0015])
        for (let it = 0; it < 4; it++) {
          let mv = false;
          for (let a = 0; a < 3; a++)
            for (const sg of [-1, 1]) {
              const w = v.slice();
              w[a] += sg * st;
              if (len(add(t, w)) > most) continue;
              const e = ex(w);
              if (e < best) {
                best = e;
                v = w;
                mv = true;
                break;
              }
            }
          if (!mv) break;
        }
      if (len(v) > 0) {
        t = add(t, v);
        run();
      }
    };
    if (left() > 1.5 && !o.quick) shift();
    //
    if (!o.quick && !o.seed)
      for (let k = 0; k < 2; k++) {
        ({ r, px } = pose(s, t, c));
        fo.steps = [6, 3, 1.5];
        fo.prior = 0.15;
        fo.ref = Float64Array.from(c);
        if (left() > 1.5) shift();
        run();
      }
    return { dc: c.map((v, j) => v - c0[j]), t, R: null };
  };
  //
  const spans = [];
  for (let i = 0; i < n; i++) {
    const s = S[i];
    if (!s.W || !s.st.contact || s.st.cw < 0.97) continue;
    const z = spans[spans.length - 1];
    if (z && z.b === i - 1 && z.name === s.st.contact.name) z.b = i;
    else spans.push({ a: i, b: i, name: s.st.contact.name });
  }
  const done = new Uint8Array(n),
    clean = new Uint8Array(n),
    info = [];
  for (const sp of spans) {
    let worst = 0,
      gapMax = 0;
    for (let i = sp.a; i <= sp.b; i++) {
      worst = Math.max(worst, S[i].d);
      gapMax = Math.max(gapMax, S[i].m.mn);
    }
    const mid = (sp.a + sp.b) >> 1,
      s = S[mid],
      tool = cfg.wrapTool && /tool/.test(sp.name);
    if (worst < LIMIT && !tool) {
      sp.clean = true;
      for (let i = sp.a; i <= sp.b; i++) done[i] = clean[i] = 1;
      continue;
    }
    let f;
    if (tool) {
      const { r, px } = pose(s);
      let cam = null;
      try {
        const cm = cfg.cam?.(s.t)?.position;
        if (cm) cam = norm(p4(inv4(G[mid]), Array.from(cm)));
      } catch {}
      const w = wrapTool(X, R, s.st, r, s.W, px, cam, globalThis.__tune || {}, (P) =>
        thinCloud(around(P, s.W, 0.03), 0.0035),
      );
      f = { dc: w.c.map((v, j) => v - s.st.c[j]), t: w.t, R: w.R, abs: w.c };
      info.push({ name: sp.name, ...w.info });
      for (let i = sp.a; i <= sp.b; i++) {
        //
        const dc = w.c.map(
          (v, j) => v - S[i].st.c[j] + (j < CUP && (j < 6 || j > 10) ? 0.3 * (S[i].st.c[j] - s.st.c[j]) : 0),
        );
        fix[i] = { dc, t: w.t, R: w.R };
        done[i] = 1;
      }
      sp.f = f;
      sp.still = true;
      continue;
    }
    const bar = !isFlat(s.st) && s.st.contact.F && cfg.hold !== false;
    let held = null;
    const holdAt = (q, seed) => {
      const skin = (c, t) =>
        X.skin({ ...q.st, c: Float64Array.from(c), key: null, fit: { t, raw: true, post: () => {} } });
      skin(q.st.c, [0, 0, 0]);
      const C = thinCloud(around(X.sk.cP, q.W, 0.04), 0.0035);
      const r = fitHold(X, R, q.st, skin, C, q.W, {
        most: cfg.most ?? 0.022,
        ...(cfg.hold || {}),
        ...(seed ? { seed: { c: q.st.c.map((v, j) => v + seed.dc[j]), t: seed.t }, px: held.px } : {}),
      });
      held ||= r;
      sp.px = held.px;
      return { dc: r.c.map((v, j) => v - q.st.c[j]), t: r.t, R: null, deep: r.deep };
    };
    f = bar ? holdAt(s) : solve(s);
    //
    const rel = (i) => {
      const q = S[i].W.L[0];
      return q.X;
    };
    const A = rel(mid);
    let drift = 0;
    for (let i = sp.a; i <= sp.b; i++) {
      const B = rel(i);
      drift = Math.max(drift, len(sub(p4(A, [0, -0.04, 0.1]), p4(B, [0, -0.04, 0.1]))));
    }
    sp.f = f;
    info.push({
      name: sp.name,
      t0: ts[sp.a],
      t1: ts[sp.b],
      before: worst,
      drift,
      shift: len(f.t),
      ...(f.deep != null ? { after: f.deep / 1000 } : {}),
    });
    sp.still = drift < 0.0015 && !s.W.L.some((q) => q.m.s.at);
    //
    if (drift < 0.004)
      for (let i = sp.a; i <= sp.b; i++) {
        fix[i] = { dc: f.dc.map((v, j) => (j < CUP ? v - 0.7 * (S[i].st.c[j] - s.st.c[j]) : v)), t: f.t, R: null };
        done[i] = 1;
      }
    else {
      const keys = [];
      for (let i = sp.a; i <= sp.b; i += bar ? 8 : 5) keys.push(i);
      if (keys[keys.length - 1] !== sp.b) keys.push(sp.b);
      sp.keys = keys;
      let K = keys.map((i) => (i === mid ? f : bar ? holdAt(S[i], f) : solve(S[i], { seed: f, quick: true })));
      //
      if (bar && K.length > 2)
        K = K.map((q, j) => {
          const A = K[Math.max(0, j - 1)],
            B = K[Math.min(K.length - 1, j + 1)];
          return {
            dc: q.dc.map((v, m) => 0.5 * v + 0.25 * (A.dc[m] + B.dc[m])),
            t: q.t.map((v, m) => 0.5 * v + 0.25 * (A.t[m] + B.t[m])),
            R: null,
          };
        });
      for (let j = 0; j < keys.length - 1 || (j === 0 && keys.length === 1); j++) {
        const a = keys[j],
          b = keys[j + 1] ?? a;
        for (let i = a; i <= b; i++) {
          const u = b > a ? (i - a) / (b - a) : 0,
            A1 = K[j],
            B1 = K[j + 1] || A1;
          fix[i] = {
            dc: A1.dc.map((v, q) => lerp(v, B1.dc[q], u)),
            t: A1.t.map((v, q) => lerp(v, B1.t[q], u)),
            R: null,
          };
          done[i] = 1;
        }
      }
    }
  }
  //
  if (cfg.leave)
    for (const sp of spans) {
      if (!sp.f || !sp.px || sp.b >= n - 3) continue;
      const fr = [];
      for (let i = sp.b + 1; i < Math.min(n, sp.b + 13); i++) fr.push(i);
      const out = release(
        X,
        R,
        fr.map((i) => {
          const { st } = S[i].st ? S[i] : state(ts[i]);
          return { st, W: S[i].W || viewAt(ts[i]) };
        }),
        fix[sp.b],
        S[sp.b].st,
        sp.px,
        (P, W) => thinCloud(around(P, W, 0.06), 0.006),
        { most: cfg.out },
      );
      fr.forEach((i, k) => {
        fix[i] = { ...out[k], R: null };
        done[i] = 1;
      });
    }
  //
  if (cfg.arrive)
    for (const sp of spans) {
      if (!sp.f || !sp.px || sp.a < 3) continue;
      const fr = [];
      for (let i = sp.a - 1; i >= Math.max(0, sp.a - 18); i--) {
        if (done[i]) break;
        fr.push(i);
      }
      const out = release(
        X,
        R,
        fr.map((i) => {
          const { st } = S[i].st ? S[i] : state(ts[i]);
          return { st, W: S[i].W || viewAt(ts[i]) };
        }),
        fix[sp.a],
        S[sp.a].st,
        sp.px,
        (P, W) => thinCloud(around(P, W, 0.06), 0.006),
        cfg.arrive,
      );
      fr.forEach((i, k) => {
        fix[i] = { ...out[k], R: null };
        done[i] = 1;
      });
    }
  //
  for (let i = 0; i < n; i++) {
    if (done[i]) continue;
    const s = S[i];
    if (!s.W) continue;
    let seed = null;
    if (s.st.contact) {
      const sp = spans
        .filter((q) => q.f && q.name === s.st.contact.name)
        .sort(
          (p, q) => Math.min(Math.abs(p.a - i), Math.abs(p.b - i)) - Math.min(Math.abs(q.a - i), Math.abs(q.b - i)),
        )[0];
      if (sp) {
        const w = sstep(0, 1, s.st.cw),
          f = fix[i < sp.a ? sp.a : sp.b];
        seed = { dc: f.dc.map((v) => v * w), t: mul(f.t, f.R ? w : sstep(0, 0.7, s.st.cw)), R: f.R };
      }
    }
    if (seed?.R) {
      fix[i] = seed;
      continue;
    }
    if (s.d < 0.0008 && !seed) continue;
    fix[i] = solve(s, seed ? { seed } : {});
  }
  //
  const K = 3;
  let cur = fix.map((f) => ({ dc: Float64Array.from(f.dc), t: f.t.slice(), R: f.R }));
  for (let pass = 0; pass < 2; pass++) {
    cur = cur.map((f, i) => {
      if (done[i]) return f;
      const dc = new Float64Array(NC),
        t = [0, 0, 0];
      let w = 0;
      for (let j = -K; j <= K; j++) {
        const q = cur[clamp(i + j, 0, n - 1)],
          k = K + 1 - Math.abs(j);
        w += k;
        for (let m = 0; m < NC; m++) dc[m] += q.dc[m] * k;
        for (let m = 0; m < 3; m++) t[m] += q.t[m] * k;
      }
      return { dc: dc.map((v) => v / w), t: t.map((v) => v / w), R: f.R };
    });
  }
  //
  const more = cur.map(() => null);
  for (let i = 0; i < n; i++) {
    if (done[i] || !S[i].W || cur[i].R) continue;
    const s = S[i],
      f = cur[i];
    const st = { ...s.st, c: s.st.c.map((v, j) => v + f.dc[j]), key: null, fit: { t: f.t, raw: true, post: () => {} } };
    X.skin(st);
    {
      const m = depth(X.sk.cP, s.W).mn;
      if (m > -0.004 && (m > 0.012 || back(X.sk.cP, null, s.W) < 0.005)) continue;
    }
    more[i] = solve(s, { seed: f, quick: true });
  }
  if (more.some(Boolean)) {
    const base = cur;
    cur = base.map((f, i) => {
      if (done[i]) return f;
      const dc = Float64Array.from(f.dc),
        t = f.t.slice();
      let w = 0;
      const ad = new Float64Array(NC),
        at = [0, 0, 0];
      for (let j = -2; j <= 2; j++) {
        const q = clamp(i + j, 0, n - 1),
          k = 3 - Math.abs(j);
        w += k;
        const m = more[q];
        if (!m) continue;
        for (let a = 0; a < NC; a++) ad[a] += (m.dc[a] - base[q].dc[a]) * k;
        for (let a = 0; a < 3; a++) at[a] += (m.t[a] - base[q].t[a]) * k;
      }
      for (let a = 0; a < NC; a++) dc[a] += (ad[a] / w) * 1.3;
      for (let a = 0; a < 3; a++) t[a] += (at[a] / w) * 1.3;
      return { dc, t, R: f.R };
    });
  }
  //
  for (const sp of spans) {
    if (!sp.f || sp.f.R) continue;
    for (const [e, dir] of [
      [sp.a, -1],
      [sp.b, 1],
    ])
      for (let k = 1; k <= 3; k++) {
        const i = e + dir * k;
        if (i < 0 || i >= n || done[i] || cur[i].R) continue;
        const w = [0, 0.8, 0.5, 0.2][k],
          A = cur[e],
          f = cur[i];
        cur[i] = { dc: f.dc.map((v, j) => lerp(v, A.dc[j], w)), t: f.t.map((v, j) => lerp(v, A.t[j], w)), R: null };
      }
  }
  //
  for (let pass = 0; pass < 2; pass++)
    cur = cur.map((f, i) => {
      if (done[i] || i === 0 || i === n - 1) return f;
      const A = cur[i - 1],
        B = cur[i + 1];
      return {
        dc: f.dc.map((v, j) => 0.5 * v + 0.25 * (A.dc[j] + B.dc[j])),
        t: f.t.map((v, j) => 0.5 * v + 0.25 * (A.t[j] + B.t[j])),
        R: f.R,
      };
    });
  //
  const near = S.map((s, i) => {
    for (let j = -2; j <= 2; j++) {
      const q = S[clamp(i + j, 0, n - 1)];
      if (q.W && q.m.mn < 0.03 && !clean[clamp(i + j, 0, n - 1)]) return true;
    }
    return false;
  });
  const active = cur.map((f, i) => near[i] || len(f.t) > 1e-5 || f.dc.some((v) => Math.abs(v) > 1e-4));
  let moved = 0;
  for (const f of cur) {
    const p = [0, -0.02, 0.065],
      q = add(f.t, f.R ? ap(f.R, p) : p);
    moved = Math.max(moved, len(sub(q, p)));
  }
  const gap = 0.0004,
    CAP = cfg.cap ?? (X.cheap ? 0.01 : 0.005);
  const railAt = (W) => X.live && W.L.some((q) => q.m.s.kind === 'rail');
  const push = { dent: 0, all: 0, t: 0, ta: 0, left: 0, tl: 0, raw: 0, tr: 0 };
  const reach = X.cheap ? 0.014 : 0.011;
  const note = (P1) => {
    const P = X.sk.cP;
    for (const v of R.uniq) {
      const o = v * 3,
        d = Math.hypot(P[o] - P1[o], P[o + 1] - P1[o + 1], P[o + 2] - P1[o + 2]);
      if (d > push.dent) {
        push.dent = d;
        push.t = push.now;
      }
    }
  };
  const clear = (P, N, W, pts, o = {}) => {
    flatten(X, R, P, N, W, gap, 0.012);
    const P1 = P.slice();
    if (dent(X.g, R, body1, P, pts, W, { gap: gap + 0.0004, reach, ...o }) > 0) {
      note(P1);
      flatten(X, R, P, N, W, gap, 0.008);
    }
  };
  //
  const mask = new Float32Array(X.g.n);
  const touchMask = (P, W) => {
    for (const v of R.uniq) {
      const d = W.d(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
      const m = sstep(0.02, 0.01, d);
      if (m > mask[v]) mask[v] = m;
    }
  };
  let bakedOut = null;
  {
    const stride = cfg.bake ? 1 : 3;
    const nf = Math.round(T * FPS) + 1,
      frames = new Array(nf).fill(null),
      shift = new Array(nf).fill(null),
      g = X.g,
      P = X.sk.cP,
      Nn = X.sk.cN;
    const at = (f) => Math.min(T, f / FPS);
    const exactAt = (W, t) => W.L.filter((q) => q.m.s.exact).map((q) => ({ E: q.m.s.exact(t), A: q.A, B: q.B }));
    const base = (f) => {
      const t = at(f),
        u = clamp(t * HZ, 0, n - 1),
        i = Math.min(n - 2, Math.floor(u)),
        w = u - i,
        A = cur[i],
        B = cur[i + 1];
      const { st } = state(t);
      for (let j = 0; j < NC; j++) st.c[j] += A.dc[j] + (B.dc[j] - A.dc[j]) * w;
      return {
        t,
        i,
        st,
        tt: A.t.map((v, j) => v + (B.t[j] - v) * w),
        R: A.R || B.R,
        W: (near[i] || near[i + 1]) && !off(t) ? viewAt(t) : null,
      };
    };
    const skinAt = (b) => X.skin({ ...b.st, key: null, fit: { t: b.tt, R: b.R, raw: true, post: () => {} } });
    const weld = () => {
      for (const v of R.dup) {
        const o = g.weld[v] * 3;
        P[v * 3] = P[o];
        P[v * 3 + 1] = P[o + 1];
        P[v * 3 + 2] = P[o + 2];
      }
    };
    const mag = (D, v) => Math.hypot(D[v * 3], D[v * 3 + 1], D[v * 3 + 2]);
    const diff = (P0) => {
      const D = new Float32Array(g.n * 3),
        cap = capNow;
      for (const v of R.uniq) {
        for (let k = 0; k < 3; k++) D[v * 3 + k] = P[v * 3 + k] - P0[v * 3 + k];
        const l = mag(D, v);
        if (l > cap) for (let k = 0; k < 3; k++) D[v * 3 + k] *= cap / l;
      }
      return D;
    };
    const put = (D) => {
      for (const v of R.uniq) for (let k = 0; k < 3; k++) P[v * 3 + k] += D[v * 3 + k];
      weld();
    };
    const grab = (D) => {
      const idx = [],
        O = [];
      for (const v of R.uniq) {
        const l = mag(D, v);
        if (l > 3e-5) {
          idx.push(v);
          O.push(D[v * 3], D[v * 3 + 1], D[v * 3 + 2]);
          if (l > push.all) {
            push.all = l;
            push.ta = push.now;
          }
        }
      }
      return { idx, D: quant(O) };
    };
    const hits = [];
    const left = (L, pts) => {
      let d = deepest(body1, P, pts);
      for (const h of exactIn(L, P, R, Math.max(0.0003, d), hits, FS)) if (h.d > d) d = h.d;
      return d;
    };
    //
    const over = (L, pts, W) => (railAt(W) ? Math.max(left(L, pts), 0.001 - depth(P, W).mn) : left(L, pts));
    const finish = (L, pts, W, o = {}) => {
      if (railAt(W)) {
        flatten(X, R, P, Nn, W, -0.0002, 0.008);
        flatten(X, R, P, Nn, W, -0.0002, 0.004);
      }
      for (let k = 0; k < 3; k++) {
        liftOut(g, R, L, P, { tol: 0.0005, gap: 0.0005, F: FS, passes: 2 });
        const P1 = P.slice();
        const d = dent(g, R, body1, P, pts, W, { tol: 0.0007, gap: gap + 0.0005 + k * 0.0004, reach, passes: 3, ...o });
        note(P1);
        if (!d) break;
      }
      liftOut(g, R, L, P, { tol: 0.0008, gap: 0.0004, F: FS, passes: 2 });
    };
    const B = Array.from({ length: nf }, (_, f) => (f % stride && f < nf - 1 ? null : base(f)));
    const spanOf = (f) =>
      spans.find(
        (sp) =>
          sp.f && sp.a <= B[f].i && (B[f].i + 1 <= sp.b || (B[f].i === sp.b && Math.abs(B[f].t - ts[sp.b]) < 1e-6)),
      );
    let capNow = CAP;
    const D = new Array(nf).fill(null),
      P0s = new Array(nf).fill(null),
      skip = new Uint8Array(nf);
    const frame = (f) => {
      const b = B[f];
      push.now = b.t;
      capNow = lerp(Math.min(CAP, cfg.pass ?? 0.004), CAP, sstep(0.3, 0.95, b.st.cw || 0));
      skinAt(b);
      if (!P0s[f]) {
        P0s[f] = P.slice();
        if (X.live && f % 3 === 0) touchMask(P, b.W);
      }
      return exactAt(b.W, b.t);
    };
    const mark = (d) => {
      if (d > push.left) {
        push.left = d;
        push.tl = push.now;
      }
      if (d > 0.0018) (push.over ||= []).push([+push.now.toFixed(2), +(d * 1000).toFixed(1)]);
    };
    const settle = (f, L, pts) => {
      const Q = diff(P0s[f]);
      P.set(P0s[f]);
      put(Q);
      mark(left(L, pts));
      return Q;
    };
    //
    for (const sp of spans) {
      if (!sp.f) continue;
      const F = [];
      for (let f = 0; f < nf; f++) if (B[f]?.W && spanOf(f) === sp) F.push(f);
      if (!F.length) continue;
      const mid = F[F.length >> 1];
      let L = frame(mid),
        pts = exactPoints(L, P, R);
      const d0 = left(L, pts);
      if (d0 > push.raw) {
        push.raw = d0;
        push.tr = push.now;
      }
      if (over(L, pts, B[mid].W) > 0.001) {
        clear(P, Nn, B[mid].W, pts);
        finish(L, pts, B[mid].W);
      }
      const E = diff(P0s[mid]),
        E0 = E.slice();
      const order = [...F.filter((_, k) => k % 4 === 0), F[F.length - 1]];
      for (let round = 0; round < 2; round++)
        for (const f of order) {
          L = frame(f);
          put(E);
          pts = exactPoints(L, P, R);
          if (over(L, pts, B[f].W) <= 0.001) continue;
          finish(L, pts, B[f].W);
          const D2 = diff(P0s[f]);
          for (const v of R.uniq) {
            const o = v * 3,
              x = D2[o] - E0[o],
              y = D2[o + 1] - E0[o + 1],
              z = D2[o + 2] - E0[o + 2],
              l = Math.hypot(x, y, z),
              k = l > 0.004 ? 0.004 / l : 1;
            E[o] = E0[o] + x * k;
            E[o + 1] = E0[o + 1] + y * k;
            E[o + 2] = E0[o + 2] + z * k;
          }
        }
      const G1 = grab(E);
      for (const f of F) {
        L = frame(f);
        put(E);
        pts = exactPoints(L, P, R);
        const d = over(L, pts, B[f].W);
        if (d <= 0.0013) {
          D[f] = E;
          frames[f] = G1;
          mark(railAt(B[f].W) ? 0 : d);
          continue;
        }
        finish(L, pts, B[f].W);
        D[f] = diff(P0s[f]);
      }
    }
    //
    for (let f = 0; f < nf; f++) {
      const b = B[f];
      if (!b?.W || D[f]) continue;
      const L = frame(f),
        pts = exactPoints(L, P, R),
        d0 = left(L, pts);
      //
      if (d0 > (cfg.skip ?? 0.01) && !(b.st.cw > 0.5)) {
        skip[f] = 1;
        (push.skip ||= []).push(+b.t.toFixed(2));
        mark(d0);
        continue;
      }
      if (d0 > push.raw) {
        push.raw = d0;
        push.tr = push.now;
      }
      if (d0 <= 0.0008 && depth(P, b.W).mn > (railAt(b.W) ? -0.0003 : gap)) {
        D[f] = new Float32Array(g.n * 3);
        continue;
      }
      clear(P, Nn, b.W, pts);
      finish(L, pts, b.W);
      D[f] = diff(P0s[f]);
    }
    //
    const S2 = D.map((A, f) => {
      if (!A || frames[f]) return A;
      const O = A.slice();
      for (let j = -6; j <= 6; j++) {
        const Q = D[f + j];
        if (!j || !Q) continue;
        const w = sstep(7, 0, Math.abs(j)) * (frames[f + j] ? 1 : 0.85);
        if (!w) continue;
        for (const v of R.uniq) {
          const o = v * 3;
          if (!Q[o] && !Q[o + 1] && !Q[o + 2]) continue;
          if (mag(Q, v) * w > mag(O, v)) {
            O[o] = Q[o] * w;
            O[o + 1] = Q[o + 1] * w;
            O[o + 2] = Q[o + 2] * w;
          }
        }
      }
      return O;
    });
    for (let f = 0; f < nf; f++) {
      if (!S2[f] || frames[f]) continue;
      const L = frame(f);
      put(S2[f]);
      const pts = exactPoints(L, P, R),
        d = over(L, pts, B[f].W);
      if (d > 0.0012) {
        finish(L, pts, B[f].W);
        S2[f] = settle(f, L, pts);
      } else mark(railAt(B[f].W) ? 0 : d);
      frames[f] = grab(S2[f]);
    }
    for (let f = 0; f < nf; f++) if (skip[f]) frames[f] = { idx: [], D: [] };
    if (stride > 1)
      for (let f = 0; f < nf; f++)
        if (!B[f]) frames[f] = frames[Math.min(nf - 1, Math.round(f / stride) * stride)] || frames[f - (f % stride)];
    if (X.live) {
      //
      for (const p of g.parts)
        if (/pad|palm/.test(p.name)) for (let i = p.start; i < p.start + p.count; i++) mask[g.weld[g.idx[i]]] = 1;
      for (let k = 0; k < 2; k++) {
        const M0 = mask.slice();
        for (const v of R.uniq)
          for (let j = R.st[v]; j < R.st[v + 1]; j++) mask[v] = Math.max(mask[v], M0[R.adj[j]] * 0.6);
      }
    }
    const K = pack({ hz: HZ, cur, active, frames, shift, mask: X.live ? mask : null });
    bakedOut = { K, apply: player(K, X, R, cfg.flat !== false), push };
  }
  //
  const touches = [];
  for (const sp of spans) {
    if (sp.clean) continue;
    const i = (sp.a + sp.b) >> 1,
      s = S[i],
      st = { ...s.st, c: Float64Array.from(s.st.c) };
    bakedOut.apply(s.t, st);
    st.key = null;
    X.skin(st);
    const m = depth(X.sk.cP, s.W);
    let k = 1;
    for (let j = 0; j < 5; j++) if (m.per[j] < m.per[k]) k = j;
    const K0 = contacts.find((c) => c.t0 <= s.t && c.t1 >= s.t);
    let on = null,
      bd = 1;
    for (const q of s.W.L) {
      const v = view([q]);
      const d = depth(X.sk.cP, v, 3).mn;
      if (d < bd) {
        bd = d;
        on = String(q.m.s.obj || q.m.s.id).replace(/\.socket.*/, '.tool');
      }
    }
    touches.push({
      who: ctx.who,
      hand: side,
      on,
      t0: Math.max(0, K0 ? K0.t0 : ts[sp.a]),
      t1: Math.min(T, K0 ? K0.t1 : ts[sp.b]),
      finger: DIGITS[k],
    });
  }
  return { apply: bakedOut.apply, before, moved, info, touches, baked: bakedOut, mask: X.live ? mask : null };
}

/*                                                                                                                 */
function shapeNear(s, c) {
  const P = s.P,
    I = s.I,
    R = 0.12,
    acc = new Float64Array(27 * 2);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      d = I[t + 2] * 3;
    const ax = P[a] - c[0],
      ay = P[a + 1] - c[1],
      az = P[a + 2] - c[2],
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[d] - P[a],
      vy = P[d + 1] - P[a + 1],
      vz = P[d + 2] - P[a + 2];
    if (
      Math.min(ax, ax + ux, ax + vx) > R ||
      Math.max(ax, ax + ux, ax + vx) < -R ||
      Math.min(ay, ay + uy, ay + vy) > R ||
      Math.max(ay, ay + uy, ay + vy) < -R ||
      Math.min(az, az + uz, az + vz) > R ||
      Math.max(az, az + uz, az + vz) < -R
    )
      continue;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      area = Math.hypot(nx, ny, nz) / 2;
    if (area <= 0) continue;
    const n = Math.min(
        40,
        Math.max(1, Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)) / 0.01)),
      ),
      w = (area / (n * n)) * 1e4;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++)
        for (let h = 0; h < (i + j < n - 1 ? 2 : 1); h++) {
          const u = (i + (h ? 2 : 1) / 3) / n,
            v = (j + (h ? 2 : 1) / 3) / n,
            x = ax + ux * u + vx * v,
            y = ay + uy * u + vy * v,
            z = az + uz * u + vz * v;
          if (Math.abs(x) >= R || Math.abs(y) >= R || Math.abs(z) >= R) continue;
          const k =
            (Math.floor(((x + R) / R) * 1.5) * 3 + Math.floor(((y + R) / R) * 1.5)) * 3 +
            Math.floor(((z + R) / R) * 1.5);
          acc[k * 2] += w;
          acc[k * 2 + 1] += w * Math.hypot(x, y, z) * 1000;
        }
  }
  const out = [];
  for (let k = 0; k < 27; k++)
    out.push(Math.round(acc[k * 2]), acc[k * 2] > 0 ? Math.round((acc[k * 2 + 1] / acc[k * 2]) * 10) / 10 : 0);
  return out;
}

/*                                                                                                                             */
function printOf(glove, fn, Mw, surfs, T, centres = null) {
  const used = [];
  const X = glove.inner,
    out = [X.g.n, X.cheap ? 1 : 0, X.live ? 1 : 0, T],
    r = (v) => Math.round(v * 1e4) / 1e4,
    shape = [],
    done = new Set();
  const C2O = Array.from(m4(X.C2O, [0, 0, 0]));
  for (let i = 0; i <= 10; i++) {
    const t = (T * i) / 10,
      st = X.resolve(fn(t)),
      m = Mw(t);
    out.push(st.contact?.name || '', r(st.cw || 0));
    for (let j = 0; j < NC; j++) out.push(r((st.c[j] || 0) * 0.005));
    if (!m) {
      out.push('-');
      continue;
    }
    const G = Array.from(mul4(m, C2O));
    for (const s of surfs) {
      const M = s.M(t);
      if (!M) continue;
      const Xm = mul4(inv4(M), G),
        c = p4(Xm, [0, -0.03, 0.08]),
        b = s.box;
      if (
        b &&
        (c[0] < b[0] - 0.17 ||
          c[1] < b[1] - 0.17 ||
          c[2] < b[2] - 0.17 ||
          c[0] > b[3] + 0.17 ||
          c[1] > b[4] + 0.17 ||
          c[2] > b[5] + 0.17)
      )
        continue;
      out.push(s.id, r(c[0]), r(c[1]), r(c[2]));
      const e = p4(Xm, [0.05, 0, 0.15]);
      out.push(r(e[0]), r(e[1]), r(e[2]));
      if (b && !done.has(s) && (st.cw > 0.9 || i >= 8)) {
        done.add(s);
        const at = centres ? centres[shape.length] : c.map((v) => Math.round(v * 100) / 100);
        if (at) {
          used.push(at);
          shape.push(shapeNear(s, at));
        }
      }
    }
  }
  return { at: out, shape, c: used };
}

/*                                                                       */
export function refitHands(C, opts = {}) {
  const shot = C.shot || C.id,
    table = LAYERS[shot];
  if (!table) return [];
  const T = C.duration || C.dur || 5,
    t0 = performance.now();
  const surfs = surfacesOf(C),
    out = [],
    touches = [];
  for (const it of C.items) {
    const f = it.o?.deform,
      glove = f?.glove;
    if (!glove?.bound?.ctx || !f.input) continue;
    const ctx = glove.bound.ctx,
      key = `${ctx.who}.${glove.side}`,
      cfg = table[key];
    if (!cfg) continue;
    if (opts.only && !opts.only.includes(key)) continue;
    try {
      const extra = [
        ...(ctx.surfaces || []),
        ...(ctx.more?.surfaces || []),
        ...(ctx.body.perf?.contacts || [])
          .filter((k) => k?.hand === ctx.i && k.surface && typeof k.surface === 'object')
          .flatMap((k) => k.surface),
      ]
        .map((q) => given(q, it.xf))
        .filter(Boolean);
      const ids = new Set(extra.map((s) => s.id));
      const list = [...surfs.filter((s) => !ids.has(s.id) && !ids.has(s.obj)), ...extra];
      const Mw = (t) => C._world(it, t),
        X = glove.inner;
      const print = () => printOf(glove, f.input, Mw, list, T);
      const all =
        !opts.bake && !opts.live && FITS[shot]?.[key] ? [].concat(FITS[shot][key]).filter((q) => q.print?.at) : [];
      let K = null,
        pr = null;
      for (const q of all) {
        pr = printOf(glove, f.input, Mw, list, T, q.print.c);
        if (same(q.print.at, pr.at) && alike(q.print.shape, pr.shape)) {
          K = q;
          break;
        }
      }
      //
      //
      let near = false;
      if (!K && pr && !opts.refit) {
        K =
          all.find((q) => q.print.at.slice(0, 4).every((v, i) => v === pr.at[i]) && alike(q.print.shape, pr.shape)) ||
          null;
        near = !!K;
      }
      let L;
      if (K)
        L = K.none
          ? null
          : K.idle
            ? { before: K.before, idle: true, stored: true }
            : {
                apply: player(K.k, X, rigOf(X.g), opts.flat !== false),
                before: K.before,
                moved: K.moved,
                info: K.info,
                touches: K.touches,
                stored: true,
                mask: maskOf(K.k),
              };
      else if (!opts.bake && !opts.live && !opts.refit) {
        console.warn('[hands] no stored fit for', shot, key);
        out.push({ shot, hand: key, before: 0, moved: 0, idle: true, info: [], stored: false, missing: true });
        continue;
      } else {
        L = layerFor(glove, f.input, Mw, list, T, { ...cfg, cam: C.cam, bake: opts.bake, flat: opts.flat });
        if (opts.bake && !L) opts.bake[key] = { print: print(), idle: true, none: true, before: 0 };
        if (opts.bake && L)
          opts.bake[key] = L.idle
            ? { print: print(), idle: true, before: L.before }
            : {
                print: print(),
                before: L.before,
                moved: L.moved,
                info: L.info,
                touches: L.touches,
                push: L.baked.push,
                k: L.baked.K,
              };
        if (L && !L.idle)
          L = { apply: L.apply, before: L.before, moved: L.moved, info: L.info, touches: L.touches, mask: L.mask };
      }
      if (!L) continue;
      const rec = {
        shot,
        hand: key,
        before: L.before,
        moved: L.moved || 0,
        idle: !!L.idle,
        info: L.info || [],
        stored: !!L.stored,
        ...(opts.flat === false ? { flat: false } : {}),
        ...(near ? { near: true } : {}),
      };
      out.push(rec);
      if (L.idle) continue;
      Object.defineProperty(glove, 'layer', { value: L.apply, writable: true, configurable: true });
      Object.defineProperty(glove, 'refit', { value: L, writable: true, configurable: true });
      if (L.mask && X.settle) X.settle(L.mask, [].concat(it.model || [], it.o?.model || []));
      touches.push(...L.touches);
      glove.inner.flush();
    } catch (e) {
      console.warn('[hands] contact layer skipped for', key, e?.stack || e);
    }
  }
  if (C.built?.hands) C.built.hands.touches = touches;
  if (!opts.bake)
    for (const it of C.items) {
      const g = it.o?.deform?.glove?.inner?.g;
      if (g?.clearBody) g.clearBody = null;
    }
  (globalThis.__handsContact ||= {})[shot] = { ms: Math.round(performance.now() - t0), hands: out, touches };
  return out;
}
