import {
  VF,
  add,
  sub,
  mad,
  dot,
  cross,
  len,
  norm,
  scale,
  clamp,
  lerp,
  smooth,
  makeRng,
  frame,
  noise3,
} from '../../core/geo.js';

export function poly(g, P, n, uv, ao) {
  if (P.length < 3) return;
  let e = [0, 0, 0];
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    e[0] += (a[1] - b[1]) * (a[2] + b[2]);
    e[1] += (a[2] - b[2]) * (a[0] + b[0]);
    e[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  if (!n) n = norm(e);
  const b = g.nv,
    a0 = g.ao;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      t = typeof uv === 'function' ? uv(p, i) : uv ? uv[i] : [p[0] + p[2], p[1]];
    if (ao) g.ao = ao[i];
    g.vert(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]);
  }
  g.ao = a0;
  const fw = dot(e, n) >= 0;
  for (let i = 1; i < P.length - 1; i++) fw ? g.tri(b, b + i, b + i + 1) : g.tri(b, b + i + 1, b + i);
}

export function sweep(g, prof, s0, s1, at, o = {}) {
  const n = prof.length,
    closed = o.closed ?? true,
    E = closed ? n : n - 1;
  let ca = 0,
    cb = 0;
  for (const p of prof) {
    ca += p[0];
    cb += p[1];
  }
  ca /= n;
  cb /= n;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const p = prof[i],
      q = prof[(i + 1) % n];
    area += p[0] * q[1] - q[0] * p[1];
  }
  const sg = (area > 0 ? 1 : -1) * (o.flip ? -1 : 1);
  const A = (s, p) => at(typeof s === 'function' ? s(p[0], p[1]) : s, p[0], p[1]);
  const segs = o.segs || 1,
    e0 = g.ext,
    ao0 = g.ao;
  const O = at(0, 0, 0),
    da = sub(at(0, 1, 0), O),
    db = sub(at(0, 0, 1), O),
    ds = norm(sub(at(1, 0, 0), O));
  const nrm = (i) => {
    const p = prof[i],
      q = prof[(i + 1) % n],
      x = q[0] - p[0],
      y = q[1] - p[1];
    const na = y * sg,
      nb = -x * sg;
    return norm([da[0] * na + db[0] * nb, da[1] * na + db[1] * nb, da[2] * na + db[2] * nb]);
  };
  const S = (k, p) => {
    const a = typeof s0 === 'function' ? s0(p[0], p[1]) : s0,
      b = typeof s1 === 'function' ? s1(p[0], p[1]) : s1;
    return a + ((b - a) * k) / segs;
  };
  let acc = 0;
  for (let i = 0; i < E; i++) {
    const p = prof[i],
      q = prof[(i + 1) % n],
      w = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (w < 1e-6 || (o.skip && o.skip.includes(i))) {
      acc += w;
      continue;
    }
    const N = nrm(i);
    let N0 = N,
      N1 = N;
    if (o.smooth) {
      const blend = (j) => {
        const M = nrm((j + n) % n);
        return dot(M, N) > 0.6 ? norm(add(M, N)) : N;
      };
      if (closed || i > 0) N0 = blend(i - 1);
      if (closed || i < E - 1) N1 = blend(i + 1);
    }
    g.ext = o.uv ? e0 : w / 2;
    const v0 = o.uv ? acc : -w / 2,
      v1 = o.uv ? acc + w : w / 2;
    acc += w;
    const ae = o.ao ? (o.ao[i] ?? 1) : 1;
    const b = g.nv;
    for (let k = 0; k <= segs; k++) {
      const sa = S(k, p),
        sb = S(k, q),
        P = at(sa, p[0], p[1]),
        Q = at(sb, q[0], q[1]);
      g.ao = ao0 * ae * (o.aoAt ? o.aoAt(sa, p) : 1);
      g.vert(P[0], P[1], P[2], N0[0], N0[1], N0[2], sa, v0);
      g.ao = ao0 * ae * (o.aoAt ? o.aoAt(sb, q) : 1);
      g.vert(Q[0], Q[1], Q[2], N1[0], N1[1], N1[2], sb, v1);
    }
    const P0 = at(S(0, p), p[0], p[1]),
      P1 = at(S(0, q), q[0], q[1]),
      P2 = at(S(1, p), p[0], p[1]);
    const fw = dot(cross(sub(P1, P0), sub(P2, P0)), N) >= 0;
    for (let k = 0; k < segs; k++) {
      const v = b + k * 2;
      fw ? g.quadI(v, v + 1, v + 3, v + 2) : g.quadI(v, v + 2, v + 3, v + 1);
    }
  }
  g.ao = ao0;
  g.ext = 0;
  if (closed && o.caps !== false) {
    const cap = (s, d) => {
      const P = prof.map((p) => A(s, p));
      let N = norm(cross(sub(P[1], P[0]), sub(P[Math.floor(n / 2)], P[0])));
      if (dot(N, d) < 0) N = scale(N, -1);
      if (len(N) < 0.5) N = d;
      poly(
        g,
        P,
        N,
        prof.map((p) => [p[0], p[1]]),
      );
    };
    if (o.caps !== 1) cap(s0, scale(ds, -1));
    if (o.caps !== 0) cap(s1, ds);
  }
  g.ext = e0;
}

export function rectP(a0, a1, b0, b1, c = 0) {
  if (a1 < a0) [a0, a1] = [a1, a0];
  if (b1 < b0) [b0, b1] = [b1, b0];
  c = Math.min(c, (a1 - a0) * 0.4, (b1 - b0) * 0.4);
  if (c <= 0)
    return [
      [a0, b0],
      [a1, b0],
      [a1, b1],
      [a0, b1],
    ];
  return [
    [a0 + c, b0],
    [a1 - c, b0],
    [a1, b0 + c],
    [a1, b1 - c],
    [a1 - c, b1],
    [a0 + c, b1],
    [a0, b1 - c],
    [a0, b0 + c],
  ];
}

export function boardP(a0, a1, z0, z1, c = 0.006) {
  c = Math.min(c, (a1 - a0) * 0.3, (z1 - z0) * 0.5);
  return c > 0
    ? [
        [a0, z0],
        [a1, z0],
        [a1, z1 - c],
        [a1 - c, z1],
        [a0 + c, z1],
        [a0, z1 - c],
      ]
    : [
        [a0, z0],
        [a1, z0],
        [a1, z1],
        [a0, z1],
      ];
}
export const alongX = (s, a, b) => [s, a, b];
export const alongY = (s, a, b) => [a, s, b];
export const alongZ = (s, a, b) => [a, b, s];

export function board(g, x0, y0, x1, y1, z0, z1, c = 0.006, o = {}) {
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 < y0) [y0, y1] = [y1, y0];
  if (g.lod > 0 || c <= 0) {
    g.bx(x0, y0, z0, x1, y1, z1, { skip: o.skip ?? 'z', grain: o.grain });
    return;
  }
  const vert = o.grain !== undefined ? o.grain === 1 : y1 - y0 > x1 - x0;
  const P = vert ? boardP(x0, x1, z0, z1, c) : boardP(y0, y1, z0, z1, c);
  sweep(g, P, vert ? y0 : x0, vert ? y1 : x1, vert ? alongY : alongX, {
    skip: o.back ? [] : [0],
    caps: o.caps,
    ao: [1, 0.8, 1, 1, 1, 0.8],
  });
}

export function extrude(g, out, s0, s1, at, o = {}) {
  sweep(g, out, s0, s1, at, { caps: false, smooth: o.smooth, skip: o.skip, ao: o.ao, aoAt: o.aoAt });
  const T = ears(out),
    O = at(0, 0, 0),
    ds = norm(sub(at(1, 0, 0), O));
  let ca = 0,
    cb = 0,
    lo = 1e9,
    hi = -1e9;
  for (const p of out) {
    ca += p[0];
    cb += p[1];
  }
  ca /= out.length;
  cb /= out.length;
  const gu = o.grain ?? 0;
  for (const p of out) {
    lo = Math.min(lo, p[1 - gu]);
    hi = Math.max(hi, p[1 - gu]);
  }
  const e0 = g.ext,
    a0 = g.ao;
  g.ext = (hi - lo) / 2;
  for (const [s, d] of [
    [s0, -1],
    [s1, 1],
  ]) {
    const N = scale(ds, d),
      b = g.nv;
    for (const p of out) {
      const P = at(s, p[0], p[1]);
      if (o.aoAt) g.ao = a0 * o.aoAt(s, p);
      g.vert(P[0], P[1], P[2], N[0], N[1], N[2], p[gu], p[1 - gu] - (lo + hi) / 2);
    }
    for (const [i, j, k] of T) {
      const A = at(s, ...out[i]),
        B = at(s, ...out[j]),
        C = at(s, ...out[k]);
      dot(cross(sub(B, A), sub(C, A)), N) >= 0 ? g.tri(b + i, b + j, b + k) : g.tri(b + i, b + k, b + j);
    }
  }
  g.ext = e0;
  g.ao = a0;
}
export function ears(P) {
  let area = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    area += p[0] * q[1] - q[0] * p[1];
  }
  const idx = P.map((_, i) => i);
  if (area < 0) idx.reverse();
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const out = [];
  let guard = 0;
  while (idx.length > 3 && guard++ < 500) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length],
        ib = idx[i],
        ic = idx[(i + 1) % idx.length],
        a = P[ia],
        b = P[ib],
        c = P[ic];
      if (cr(a, b, c) <= 1e-10) continue;
      let inside = false;
      for (const k of idx) {
        if (k === ia || k === ib || k === ic) continue;
        const p = P[k];
        if (cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0) {
          inside = true;
          break;
        }
      }
      if (inside) continue;
      out.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  for (let i = 1; i < idx.length - 1; i++) out.push([idx[0], idx[i], idx[i + 1]]);
  return out;
}

function boxSolid(hx, hy, hz) {
  const c = (i, j, k) => [i * hx, j * hy, k * hz];
  return [
    { n: [1, 0, 0], p: [c(1, -1, 1), c(1, -1, -1), c(1, 1, -1), c(1, 1, 1)] },
    { n: [-1, 0, 0], p: [c(-1, -1, -1), c(-1, -1, 1), c(-1, 1, 1), c(-1, 1, -1)] },
    { n: [0, 1, 0], p: [c(-1, 1, 1), c(1, 1, 1), c(1, 1, -1), c(-1, 1, -1)] },
    { n: [0, -1, 0], p: [c(-1, -1, -1), c(1, -1, -1), c(1, -1, 1), c(-1, -1, 1)] },
    { n: [0, 0, 1], p: [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)] },
    { n: [0, 0, -1], p: [c(1, -1, -1), c(-1, -1, -1), c(-1, 1, -1), c(1, 1, -1)] },
  ];
}
function clip(F, n, d) {
  const out = [],
    cut = [];
  for (const f of F) {
    const P = f.p,
      Q = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        da = dot(a, n) - d,
        db = dot(b, n) - d;
      if (da <= 0) Q.push(a);
      if (da <= 0 !== db <= 0) {
        const t = da / (da - db),
          m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        Q.push(m);
        cut.push(m);
      }
    }
    if (Q.length >= 3) out.push({ n: f.n, p: Q });
  }
  if (cut.length >= 3) {
    const c = [0, 0, 0];
    for (const p of cut) {
      c[0] += p[0];
      c[1] += p[1];
      c[2] += p[2];
    }
    c[0] /= cut.length;
    c[1] /= cut.length;
    c[2] /= cut.length;
    const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
      v = cross(n, u);
    const L = cut
      .map((p) => {
        const q = sub(p, c);
        return [Math.atan2(dot(q, v), dot(q, u)), p];
      })
      .sort((a, b) => a[0] - b[0]);
    const P = [];
    for (const [, p] of L) {
      const l = P[P.length - 1];
      if (!l || Math.abs(l[0] - p[0]) + Math.abs(l[1] - p[1]) + Math.abs(l[2] - p[2]) > 1e-5) P.push(p);
    }
    if (P.length > 3) {
      const a = P[0],
        b = P[P.length - 1];
      if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-5) P.pop();
    }
    if (P.length >= 3) out.push({ n, p: P });
  }
  return out;
}

const cache = new Map();

export function stoneShape(kind, seed, fine) {
  const key = kind + seed + (fine ? 'f' : 'c');
  let F = cache.get(key);
  if (F) return F;
  const R = makeRng(seed * 977 + kind.length * 31);
  F = boxSolid(1, 1, 1);
  const cut = (d, k) => {
    const n = norm(d);
    const s = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]);
    F = clip(F, n, s * (1 - k));
  };
  const sg = () => (R() < 0.5 ? -1 : 1);
  if (kind === 'field') {
    cut([R.jit(0.15), 1, R.jit(0.15)], R.range(0.04, 0.1));
    for (const d of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1],
    ])
      cut([d[0] + R.jit(0.35), d[1] + R.range(0.0, 0.4), d[2] + R.jit(0.35)], 0.1 + R() * 0.14);
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        for (const k of [-1, 1])
          cut(
            [i * R.range(0.6, 1.3), j * R.range(0.5, 1.2), k * R.range(0.6, 1.3)],
            j > 0 ? R.range(0.24, 0.4) : R.range(0.14, 0.26),
          );
    for (let e = 0; e < (fine ? 4 : 2); e++) {
      const a = R() * 6.28,
        y = R.range(0.1, 1.0);
      cut([Math.cos(a), y, Math.sin(a)], R.range(0.16, 0.28));
    }
    if (fine)
      for (let e = 0; e < 8; e++) {
        const a = R() * 6.28,
          y = R.range(-0.2, 1.3);
        cut([Math.cos(a), y, Math.sin(a)], R.range(0.16, 0.24));
      }
  } else {
    const slab = kind === 'slab';
    cut([R.jit(0.2), R.jit(0.25), 1], R.range(0.04, 0.12));
    cut([R.jit(0.1), 1, R.jit(0.12)], R.range(0.02, slab ? 0.03 : 0.07));
    cut([1, R.jit(0.25), R.jit(0.3)], R.range(0.03, 0.12));
    cut([-1, R.jit(0.25), R.jit(0.3)], R.range(0.03, 0.12));
    if (!slab) cut([R.jit(0.12), -1, R.jit(0.2)], R.range(0.02, 0.08));
    const nc = 2 + Math.floor(R() * 3);
    for (let e = 0; e < nc; e++)
      cut([sg() * R.range(0.5, 1.2), sg() * R.range(0.5, 1.2), R.range(0.2, 1.2)], R.range(0.1, slab ? 0.18 : 0.26));
    if (R() < 0.75) cut([sg() * R.range(0.5, 0.9), R.jit(0.7), 1], R.range(0.1, 0.22));
    if (fine) {
      for (const [i, j] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        cut([i + R.jit(0.2), j + R.jit(0.2), R.range(0.7, 1.4)], R.range(0.05, 0.12));
      for (let e = 0; e < 3; e++) cut([sg(), sg() * R.range(0.3, 1), R.range(-0.2, 0.8)], R.range(0.08, 0.18));
    } else cut([R.jit(0.2), 1, 1], R.range(0.06, 0.12));
  }
  cache.set(key, F);
  return F;
}

const rough = new Map();
function roughShape(kind, seed) {
  const key = kind + seed;
  let out = rough.get(key);
  if (out) return out;
  const F = stoneShape(kind, seed, true),
    field = kind === 'field',
    amp = field ? 0.1 : kind === 'slab' ? 0.03 : 0.06,
    o = seed * 3.7;
  const R = makeRng(seed * 131 + 7),
    round = field ? R.range(0.25, 0.5) : 0.08;
  const crisp = new Set();
  if (field) for (let i = 0; i < 2; i++) crisp.add(Math.floor(R() * Math.min(F.length, 6)));
  const memo = new Map();
  const D = (p) => {
    const k = Math.round(p[0] * 400) + ',' + Math.round(p[1] * 400) + ',' + Math.round(p[2] * 400);
    let q = memo.get(k);
    if (q) return q;
    const l = Math.hypot(p[0], p[1], p[2]) || 1,
      u = [p[0] / l, p[1] / l, p[2] / l];
    const f = 1.5,
      g = 3.6;
    const n1 = noise3(p[0] * f + o, p[1] * f, p[2] * f) - 0.5,
      n2 = noise3(p[0] * g, p[1] * g + o, p[2] * g) - 0.5;
    const d = (n1 * 1.8 + n2 * 0.6) * amp;
    const e = 2.8,
      t = 1.02 / Math.pow(Math.abs(u[0]) ** e + Math.abs(u[1]) ** e + Math.abs(u[2]) ** e, 1 / e);
    const r2 = lerp(l, Math.min(t, l + 0.12), round) + d;
    q = [u[0] * r2, u[1] * r2, u[2] * r2];
    memo.set(k, q);
    return q;
  };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const cut = 0.8;
  const edge = (a, b) => {
    const n = Math.min(2, Math.ceil(len(sub(a, b)) / cut)),
      P = [];
    for (let i = 0; i < n; i++) {
      const t = i / n;
      P.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
    }
    return P;
  };
  out = [];
  const acc = new Map();
  F.forEach((f, fi) => {
    const P = f.p,
      c = [0, 0, 0];
    for (const p of P) {
      c[0] += p[0] / P.length;
      c[1] += p[1] / P.length;
      c[2] += p[2] / P.length;
    }
    const V = [],
      I = [],
      idx = new Map();
    const v = (p) => {
      const q = D(p);
      let i = idx.get(q);
      if (i === undefined) {
        i = V.length;
        V.push({ p: q, s: p });
        idx.set(q, i);
      }
      return i;
    };
    const ring = [];
    for (let i = 0; i < P.length; i++) ring.push(...edge(P[i], P[(i + 1) % P.length]));
    let rad = 0;
    for (const p of P) rad = Math.max(rad, len(sub(p, c)));
    const ci = v(c);
    if (rad > 1.0) {
      const inner = ring.map((p) => v(mid(p, c)));
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length,
          A = v(ring[i]),
          B = v(ring[j]);
        I.push(A, B, inner[j], A, inner[j], inner[i], inner[i], inner[j], ci);
      }
    } else for (let i = 0; i < ring.length; i++) I.push(ci, v(ring[i]), v(ring[(i + 1) % ring.length]));
    const N = V.map(() => [0, 0, 0]);
    for (let i = 0; i < I.length; i += 3) {
      const A = V[I[i]].p,
        e = cross(sub(V[I[i + 1]].p, A), sub(V[I[i + 2]].p, A));
      for (let j = 0; j < 3; j++) {
        const n = N[I[i + j]];
        n[0] += e[0];
        n[1] += e[1];
        n[2] += e[2];
        if (!crisp.has(fi)) {
          const q = V[I[i + j]].p,
            m = acc.get(q) || [0, 0, 0];
          m[0] += e[0];
          m[1] += e[1];
          m[2] += e[2];
          acc.set(q, m);
        }
      }
    }
    out.push({ n: f.n, V, I, N, crisp: crisp.has(fi) });
  });
  for (const f of out)
    f.N = f.N.map((n, i) => {
      const own = norm(n),
        m = acc.get(f.V[i].p);
      if (f.crisp || !m) return norm(add(own, scale(f.n, 1.5)));
      const sm = norm(m),
        w = field ? 0.75 : dot(sm, own) > 0.85 ? 0.6 : 0.15;
      return norm(add(scale(own, 1 - w), scale(sm, w)));
    });
  rough.set(key, out);
  return out;
}

export function stone(g, hx, hy, hz, R, o = {}) {
  const kind = o.kind || 'split',
    fine = g.lod === 0 && !o.coarse;
  const id = o.id ?? Math.floor(R() * 24);
  const fx = R() < 0.5 ? -1 : 1,
    uo = R() * 8,
    vo = R() * 8;
  const shear = kind === 'field' ? R.jit(0.15) : R.jit(0.05);
  const soft = o.soft ?? (kind === 'field' ? 0.3 : 0.1);
  const a0 = g.ao,
    aux0 = g.aux,
    r0 = g.rough;
  const rich = fine && !!o.rich;
  const F = rich ? roughShape(kind, id % 12) : stoneShape(kind, id, fine);
  const X = (p) => [(p[0] * fx + p[1] * shear) * hx, p[1] * hy, p[2] * hz];
  const XN = (n) => norm([(n[0] * fx) / hx, (n[1] - n[0] * fx * shear) / hy, n[2] / hz]);
  const deep = o.deep ?? 0.35;
  for (const f of F) {
    const n = XN(f.n);
    if (!o.back && n[2] < -0.6) continue;
    if (!o.bottom && n[1] < -0.8) continue;
    const ax = Math.abs(n[0]),
      ay = Math.abs(n[1]),
      az = Math.abs(n[2]);
    const pn =
      ay > ax * 1.1 && ay > az * 1.1
        ? [0, Math.sign(n[1]), 0]
        : ax > az * 1.2
          ? [Math.sign(n[0]), 0, 0]
          : [0, 0, Math.sign(n[2]) || 1];
    const t = norm(cross(pn[1] ? [0, 0, -1] : [0, 1, 0], pn)),
      b = cross(pn, t);
    const base = g.nv;
    const emit = (src, q, m0) => {
      const p = X(src);
      let m = m0;
      const sf = rich ? soft * 0.3 : soft;
      if (sf > 0) {
        const r = norm([(q[0] * fx) / hx, q[1] / hy, q[2] / hz]);
        m = norm([lerp(m0[0], r[0], sf), lerp(m0[1], r[1], sf), lerp(m0[2], r[2], sf)]);
      }
      let ao = o.back ? 0.7 + 0.3 * smooth(-1, 0.3, q[1]) : lerp(deep, 1, smooth(-0.5, 0.8, q[2]));
      if (o.shade) ao *= o.shade(p, n);
      g.ao = a0 * ao;
      if (o.gnd !== undefined) g.aux = clamp((p[1] - o.gnd + 1) / 4);
      if (o.top !== undefined) g.rough = clamp((o.top - p[1] + 1) / 4);
      g.vert(p[0], p[1], p[2], m[0], m[1], m[2], dot(p, t) + uo, dot(p, b) + vo);
    };
    if (rich) {
      for (let i = 0; i < f.V.length; i++) emit(f.V[i].p, f.V[i].s, XN(f.N[i]));
      const I = f.I;
      for (let i = 0; i < I.length; i += 3)
        fx > 0
          ? g.tri(base + I[i], base + I[i + 1], base + I[i + 2])
          : g.tri(base + I[i], base + I[i + 2], base + I[i + 1]);
    } else {
      for (const q of f.p) emit(q, q, n);
      for (let i = 1; i < f.p.length - 1; i++)
        fx > 0 ? g.tri(base, base + i, base + i + 1) : g.tri(base, base + i + 1, base + i);
    }
  }
  g.ao = a0;
  g.aux = aux0;
  g.rough = r0;
}
