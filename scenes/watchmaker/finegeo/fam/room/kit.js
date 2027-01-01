import {
  TAU,
  D2R,
  clamp,
  mix,
  sstep,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  T,
  RX,
  RY,
  RZ,
  SC,
  mm,
} from '../../core/mesh.js';
import { lathe, fillet, smoothPath, box, prism, tube, orient, norms2 } from '../../core/forms.js';
export {
  TAU,
  D2R,
  clamp,
  mix,
  sstep,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  T,
  RX,
  RY,
  RZ,
  SC,
  mm,
  lathe,
  fillet,
  smoothPath,
  box,
  prism,
  tube,
  orient,
  norms2,
};

export const chain = (...m) => m.reduce(mm);
export const up = (c, fn) => {
  for (let q = c.up; q; q = q.up) if (q.fn === fn) return q;
  return null;
};
export const owner = (c) => {
  for (let q = c.up; q; q = q.up)
    if (
      !/^(goods\.own|shop\.shaded|shop\.fixed|more\.quiet|join\.(slab|slabZY|around|rectIn|rectOut)|f\.slabXY)$/.test(
        q.fn,
      )
    )
      return q.fn;
  return '';
};
export const kids = (c, fn) => (c.kids || []).filter((k) => !fn || k.fn === fn);
export function find(c, fn, out = []) {
  for (const k of c.kids || []) {
    if (k.fn === fn) out.push(k);
    else find(k, fn, out);
  }
  return out;
}
export const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
export const tint = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

export const arc = (cx, cy, r, a0, a1, n = 4, e = 0.5, ao = 1, ry = r) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = mix(a0, a1, i / n) * D2R;
    return [cx + r * Math.cos(a), cy + ry * Math.sin(a), e, ao];
  });

export const ogee = (x0, y0, x1, y1, n = 6, e = 0.2, ao0 = 1, ao1 = 1) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [mix(x0, x1, 0.5 - 0.5 * Math.cos(t * Math.PI)), mix(y0, y1, t), e, mix(ao0, ao1, t)];
  });

export const ogeeX = (x0, y0, x1, y1, n = 6, e = 0.2, ao0 = 1, ao1 = 1) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [mix(x0, x1, t), mix(y0, y1, 0.5 - 0.5 * Math.cos(t * Math.PI)), e, mix(ao0, ao1, t)];
  });
export const cove = (x0, y0, x1, y1, n = 5, ao0 = 0.7, ao1 = 1) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      a = (t * Math.PI) / 2;
    return [mix(x0, x1, 1 - Math.cos(a)), mix(y0, y1, Math.sin(a)), 0, mix(ao0, ao1, t)];
  });
export const curve = (pts, k = 4) => {
  const P = pts.map((p) => [p[0], p[1], p[2] || 0, p[3] ?? 1]);
  return smoothPath(P, k, { crease: 179 });
};
export const clean = (P) => {
  const o = [];
  for (const p of P) {
    const q = o[o.length - 1];
    if (q && Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-4) {
      if ((p[2] || 0) > (q[2] || 0)) o[o.length - 1] = p;
      continue;
    }
    o.push(p);
  }
  return o;
};

export function cavity(P, ps = 1, reach = 12, k = 0.6) {
  const n = P.length,
    arcL = [0];
  for (let i = 1; i < n; i++) arcL.push(arcL[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const at = (s) => {
    s = clamp(s, 0, arcL[n - 1]);
    let i = 1;
    while (i < n - 1 && arcL[i] < s) i++;
    const t = (s - arcL[i - 1]) / (arcL[i] - arcL[i - 1] || 1);
    return [mix(P[i - 1][0], P[i][0], t), mix(P[i - 1][1], P[i][1], t)];
  };
  return P.map((p, i) => {
    let occ = 0;
    for (const r of [reach * 0.4, reach]) {
      const a = at(arcL[i] - r),
        b = at(arcL[i] + r);
      const ax = p[0] - a[0],
        ay = p[1] - a[1],
        bx = b[0] - p[0],
        by = b[1] - p[1],
        la = Math.hypot(ax, ay),
        lb = Math.hypot(bx, by);
      if (la < 1e-6 || lb < 1e-6) continue;
      const turn = ((ax * by - ay * bx) / (la * lb)) * ps,
        d = (ax * bx + ay * by) / (la * lb);
      const ang = Math.atan2(turn, d);
      occ = Math.max(occ, clamp(-ang / 1.6));
    }
    return [p[0], p[1], p[2], (p[3] ?? 1) * (1 - k * occ), p[4]];
  });
}

export function turn(O, P, o = {}) {
  P = clean(P);
  let rmax = 0,
    L = 0;
  for (let i = 0; i < P.length; i++) {
    rmax = Math.max(rmax, P[i][0]);
    if (i) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  }
  if (o.cav !== 0) P = cavity(P, 1, o.reach || clamp(rmax * 0.5, 2, 30), o.cav ?? 0.55);
  const n = o.n || O.n(rmax, o.lo || 10, o.hi || (O.fine ? 96 : 48));
  lathe(O, P, { crease: 45, uv: 'axial', rel: true, rmax: Math.max(rmax, 0.5), ...o, n });
  return n;
}

export function fluted(O, rows, count, o = {}) {
  const per = o.per || (O.fine ? 6 : 3),
    N = count * per,
    a0 = (o.a0 || 0) * D2R,
    span = ((o.a1 ?? 360) - (o.a0 || 0)) * D2R;
  const kind = o.kind || 'flute',
    depth = o.depth || 2;
  let rmax = 0;
  for (const p of rows) rmax = Math.max(rmax, p[0]);
  const shape = (f) => {
    if (kind === 'reed') {
      const x = f * 2 - 1;
      return 1 - Math.sqrt(Math.max(0, 1 - x * x));
    }
    const w = o.w || 0.72,
      x = (f - 0.5) / (w / 2);
    return Math.abs(x) >= 1 ? 0 : Math.sqrt(1 - x * x);
  };
  const offs =
    kind === 'reed'
      ? per >= 6
        ? [0, 0.12, 0.3, 0.5, 0.7, 0.88]
        : per === 4
          ? [0, 0.25, 0.5, 0.75]
          : [0, 0.33, 0.67]
      : per >= 6
        ? [0.14, 0.2, 0.34, 0.5, 0.66, 0.8, 0.86].slice(0, 7)
        : per === 4
          ? [0.14, 0.32, 0.5, 0.68, 0.86]
          : [0.1, 0.5, 0.9];
  const fs = [];
  for (let i = 0; i < count; i++) for (const f of offs) fs.push((i + f) / count);
  fs.push(1);
  const M = fs.length;
  const n0 = O.b.n,
    m0 = O.b.m;
  let prev = null,
    acc = 0;
  for (let i = 0; i < rows.length; i++) {
    const [r, y, e = 0, ao = 1, d = 1] = rows[i];
    if (i) acc += Math.hypot(r - rows[i - 1][0], y - rows[i - 1][1]);
    const A = rows[Math.max(0, i - 1)],
      B = rows[Math.min(rows.length - 1, i + 1)];
    const dr = B[0] - A[0],
      dy = B[1] - A[1],
      l = Math.hypot(dr, dy) || 1,
      nr = dy / l,
      ny = -dr / l;
    const cur = [];
    for (let k = 0; k < M; k++) {
      const t = a0 + fs[k] * span,
        f = (fs[k] * count) % 1,
        s = shape(f) * d;
      const cut = depth * s,
        rr = r - cut * nr,
        yy = y - cut * ny,
        ca = Math.cos(t),
        sa = Math.sin(t);
      const tw = (o.twist || 0) * y;
      const c2 = tw ? Math.cos(t + tw) : ca,
        s2 = tw ? Math.sin(t + tw) : sa;
      cur.push(
        O.v(
          rr * c2,
          yy,
          rr * s2,
          nr * c2,
          ny,
          nr * s2,
          acc,
          t * rmax,
          s < 0.1 ? Math.max(e, d * 0.4) : 0,
          ao * (1 - (o.dark ?? 0.55) * s),
        ),
      );
    }
    if (prev) O.strip(prev, cur);
    prev = cur;
  }
  O.renorm(n0, m0);
  void N;
}

export function sweep(O, path, prof, o = {}) {
  prof = clean(prof);
  const upv = o.up || [0, 1, 0],
    closed = !!o.closed,
    sg = o.flip ? -1 : 1;
  const P_ = closed ? [...path, path[0]] : path;
  const dirs = [];
  for (let i = 0; i < P_.length - 1; i++) dirs.push(norm(sub(P_[i + 1], P_[i])));
  const side = (d) => mul(norm(cross(d, upv)), sg);
  let area = 0;
  for (let i = 0; i < prof.length; i++) {
    const a = prof[i],
      b = prof[(i + 1) % prof.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const ps = o.ps ?? (area > 0 ? 1 : -1);
  if (o.cav) prof = cavity(prof, ps, o.reach || 10, o.cav);
  const m = prof.length,
    en = [],
    ar = [0];
  for (let i = 0; i < m - 1; i++) {
    const dx = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dx, dy) || 1;
    en.push([(dy / l) * ps, (-dx / l) * ps]);
    ar.push(ar[i] + l);
  }
  const cr = o.crease ?? 0.72;
  const vn = (i, k) => {
    const a = en[k],
      b = en[i === k ? k - 1 : k + 1];
    if (!b || a[0] * b[0] + a[1] * b[1] < cr) return a;
    const x = a[0] + b[0],
      y = a[1] + b[1],
      l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  const rows = [];
  const links = [];
  for (let k = 0; k < m - 1; k++) {
    const n0 = vn(k, k),
      n1 = vn(k + 1, k),
      last = rows[rows.length - 1];
    let a;
    if (last && last.j === k && last.n[0] === n0[0] && last.n[1] === n0[1]) a = rows.length - 1;
    else {
      a = rows.length;
      rows.push({ j: k, n: n0 });
    }
    rows.push({ j: k + 1, n: n1 });
    links.push(a);
  }
  const L = dirs.length;
  const mitre = (i) => {
    let a = dirs[i - 1],
      b = dirs[i];
    if (closed) {
      a = a || dirs[L - 1];
      b = b || dirs[0];
    }
    if (!a) return side(b);
    if (!b) return side(a);
    const sa = side(a),
      sb = side(b),
      s = norm(add(sa, sb)),
      k = 1 / Math.max(0.3, dot(s, sa));
    return mul(s, k);
  };
  const soft = (i) => {
    let a = dirs[i - 1],
      b = dirs[i];
    if (closed) {
      a = a || dirs[L - 1];
      b = b || dirs[0];
    }
    return a && b && dot(a, b) > 0.8;
  };
  const ring = (Q, M, sd, u) =>
    rows.map(({ j, n }) => {
      const q = prof[j];
      return O.v(
        Q[0] + M[0] * q[0] + upv[0] * q[1],
        Q[1] + M[1] * q[0] + upv[1] * q[1],
        Q[2] + M[2] * q[0] + upv[2] * q[1],
        sd[0] * n[0] + upv[0] * n[1],
        sd[1] * n[0] + upv[1] * n[1],
        sd[2] * n[0] + upv[2] * n[1],
        u,
        ar[j] + (o.v0 || 0),
        q[2] || 0,
        q[3] ?? 1,
      );
    });
  let acc = 0,
    prev = null,
    seg = 0;
  for (let i = 0; i < L; i++) {
    const A = P_[i],
      B = P_[i + 1],
      ma = mitre(i),
      mb = mitre(i + 1),
      sd = side(dirs[i]),
      l = len(sub(B, A));
    const sa = soft(i) ? norm(ma) : sd,
      sb = soft(i + 1) ? norm(mb) : sd;
    if (!soft(i)) seg++;
    const u0 = acc + seg * 311;
    let R0 = prev && soft(i) ? prev : ring(A, ma, sa, u0);
    const cuts = o.step ? Math.min(o.most || 12, Math.max(1, Math.ceil(l / o.step))) : 1;
    for (let c = 1; c <= cuts; c++) {
      const t = c / cuts,
        Q = c === cuts ? B : [mix(A[0], B[0], t), mix(A[1], B[1], t), mix(A[2], B[2], t)];
      const M = c === cuts ? mb : [mix(ma[0], mb[0], t), mix(ma[1], mb[1], t), mix(ma[2], mb[2], t)];
      const R1 = ring(Q, M, c === cuts ? sb : sd, u0 + l * t);
      for (const a of links) O.quad(R0[a], R1[a], R1[a + 1], R0[a + 1]);
      R0 = R1;
    }
    prev = R0;
    acc += l;
  }
  if (o.caps && !closed)
    for (const [i, s] of [
      [0, -1],
      [L, 1],
    ]) {
      const Q = P_[i],
        d = dirs[Math.min(i, L - 1)],
        sd = side(d),
        nn = mul(d, s);
      const id = prof.map((q) =>
        O.v(
          Q[0] + sd[0] * q[0] + upv[0] * q[1],
          Q[1] + sd[1] * q[0] + upv[1] * q[1],
          Q[2] + sd[2] * q[0] + upv[2] * q[1],
          nn[0],
          nn[1],
          nn[2],
          q[0],
          q[1],
          0.3,
          q[3] ?? 1,
        ),
      );
      const tr = O.ctx.geo.earcut(orient(prof.map((q) => [q[0], q[1]])));
      let ar2 = 0;
      for (let j = 0; j < m; j++) {
        const a = prof[j],
          b = prof[(j + 1) % m];
        ar2 += a[0] * b[1] - b[0] * a[1];
      }
      const ix = (j) => id[ar2 < 0 ? m - 1 - j : j];
      for (let j = 0; j < tr.length; j += 3) O.t(ix(tr[j]), ix(tr[j + 1]), ix(tr[j + 2]));
    }
}

export function frame(O, x0, y0, x1, y1, z, prof, o = {}) {
  prof = clean(prof);
  const m = prof.length;
  const lim = Math.min(x1 - x0, y1 - y0) / 2 - 0.01;
  const en = [];
  for (let i = 0; i < m - 1; i++) {
    const dx = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dx, dy) || 1;
    en.push([-dy / l, dx / l]);
  }
  const cr = o.crease ?? 0.7;
  const vn = (i, k) => {
    const a = en[k],
      b = en[i === k ? k - 1 : k + 1];
    if (!b || a[0] * b[0] + a[1] * b[1] < cr) return a;
    const x = a[0] + b[0],
      y = a[1] + b[1],
      l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  const rows = [],
    links = [];
  for (let k = 0; k < m - 1; k++) {
    const n0 = vn(k, k),
      n1 = vn(k + 1, k),
      last = rows[rows.length - 1];
    let a;
    if (last && last.j === k && last.n[0] === n0[0] && last.n[1] === n0[1]) a = rows.length - 1;
    else {
      a = rows.length;
      rows.push({ j: k, n: n0 });
    }
    rows.push({ j: k + 1, n: n1 });
    links.push(a);
  }
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const uv = o.uv || ((x, y) => [x - cx, y - cy]);
  const C = [
    [x0, y0, 1, 1],
    [x1, y0, -1, 1],
    [x1, y1, -1, -1],
    [x0, y1, 1, -1],
  ];
  const sides = o.sides || [0, 1, 2, 3];
  for (const s of sides) {
    const A = C[s],
      B = C[(s + 1) % 4],
      nx = s === 1 ? -1 : s === 3 ? 1 : 0,
      ny = s === 0 ? 1 : s === 2 ? -1 : 0;
    const l = Math.hypot(B[0] - A[0], B[1] - A[1]),
      cuts = o.step ? Math.min(o.most || 8, Math.max(1, Math.ceil(l / o.step))) : 1;
    let prev = null;
    for (let c = 0; c <= cuts; c++) {
      const t = c / cuts;
      const cur = rows.map(({ j, n }) => {
        const q = prof[j],
          d = Math.min(q[0], lim);
        const x = mix(A[0] + A[2] * d, B[0] + B[2] * d, t),
          y = mix(A[1] + A[3] * d, B[1] + B[3] * d, t);
        const w = uv(x, y, s, q[1]);
        return O.v(x, y, z + q[1], nx * n[0], ny * n[0], n[1], w[0], w[1], q[2] || 0, q[3] ?? 1);
      });
      if (prev) for (const a of links) O.quad(prev[a], cur[a], cur[a + 1], prev[a + 1]);
      prev = cur;
    }
  }
  if (o.fill) {
    const q = prof[m - 1],
      d = Math.min(q[0], lim);
    panel(O, x0 + d, y0 + d, x1 - d, y1 - d, z + q[1], { uv, ao: o.fillAo ?? 1, step: o.step, most: o.most });
  }
}

export function panel(O, x0, y0, x1, y1, z, o = {}) {
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    uv = o.uv || ((x, y) => [x - cx, y - cy]);
  const nu = o.step ? clamp(Math.ceil((x1 - x0) / o.step), 1, o.most || 8) : 1,
    nv = o.step ? clamp(Math.ceil((y1 - y0) / o.step), 1, o.most || 8) : 1;
  const b0 = O.b.n;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const x = mix(x0, x1, i / nu),
        y = mix(y0, y1, j / nv),
        w = uv(x, y);
      O.v(x, y, z, 0, 0, 1, w[0], w[1], o.e || 0, typeof o.ao === 'function' ? o.ao(i / nu, j / nv) : (o.ao ?? 1));
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const q = b0 + j * (nu + 1) + i;
      O.quad(q, q + 1, q + nu + 2, q + nu + 1);
    }
}

export function rim(O, poly, prof, o = {}) {
  const P = orient(poly),
    n = P.length,
    { en, vn } = norms2(P);
  prof = clean(prof);
  const m = prof.length,
    sn = [];
  for (let i = 0; i < m - 1; i++) {
    const dx = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dx, dy) || 1;
    sn.push([dy / l, dx / l]);
  }
  const cr = o.pcrease ?? 0.7;
  const pn = (i, k) => {
    const a = sn[k],
      b = sn[i === k ? k - 1 : k + 1];
    if (!b || a[0] * b[0] + a[1] * b[1] < cr) return a;
    const x = a[0] + b[0],
      y = a[1] + b[1],
      l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  const rows = [],
    links = [];
  for (let k = 0; k < m - 1; k++) {
    const n0 = pn(k, k),
      n1 = pn(k + 1, k),
      last = rows[rows.length - 1];
    let a;
    if (last && last.j === k && last.n[0] === n0[0] && last.n[1] === n0[1]) a = rows.length - 1;
    else {
      a = rows.length;
      rows.push({ j: k, n: n0 });
    }
    rows.push({ j: k + 1, n: n1 });
    links.push(a);
  }
  const crease = Math.cos((o.crease ?? 40) * D2R);
  const uv = o.uv || ((x, z) => [x, z]);
  const at = (i, d) => [P[i][0] - vn[i][0] * d * vn[i][2], P[i][1] - vn[i][1] * d * vn[i][2]];
  const col = (i, nn) =>
    rows.map(({ j, n: q }) => {
      const p = prof[j],
        [x, z] = at(i, p[0]),
        w = uv(x, z);
      return O.v(x, p[1], z, nn[0] * q[0], q[1], nn[1] * q[0], w[0], w[1] + (o.side ? p[1] : 0), p[2] || 0, p[3] ?? 1);
    });
  const sm = (i, e, other) => (e[0] * other[0] + e[1] * other[1] > crease ? vn[i] : e);
  let shared = null,
    first = null;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      e = en[i],
      na = sm(i, e, en[(i + n - 1) % n]),
      nb = sm(j, e, en[j]);
    const A = shared && na === vn[i] ? shared : col(i, na);
    if (!i && na === vn[i]) first = A;
    const B = j === 0 && first && nb === vn[0] ? first : col(j, nb);
    for (const a of links) O.quad(A[a], B[a], B[a + 1], A[a + 1]);
    shared = nb === vn[j] ? B : null;
  }
  if (o.fill) {
    const p = prof[m - 1],
      Q = P.map((_, i) => at(i, p[0]));
    const tr = O.ctx.geo.earcut(P);
    const id = Q.map(([x, z]) => {
      const w = uv(x, z);
      return O.v(x, p[1], z, 0, 1, 0, w[0], w[1], 0, o.fillAo ?? 1);
    });
    for (let i = 0; i < tr.length; i += 3) O.t(id[tr[i]], id[tr[i + 1]], id[tr[i + 2]]);
  }
}

export const XY = RX(90);
export function rimXY(O, poly, z, prof, o = {}) {
  const uv = o.uv ? (x, zz) => o.uv(x, -zz) : (x, zz) => [x, -zz];
  O.at(mm(T(0, 0, z), XY), () =>
    rim(
      O,
      poly.map(([x, y]) => [x, -y]),
      prof,
      { ...o, uv },
    ),
  );
}
export function slabXY(O, poly, z0, d, bev = 1, o = {}) {
  O.at(mm(T(0, 0, z0), XY), () =>
    prism(
      O,
      poly.map(([x, y]) => [x, -y]),
      0,
      d,
      bev,
      { k: O.fine ? 2 : 1, ...o },
    ),
  );
}

export function sheet(O, nu, nv, f, o = {}) {
  const W = nu + 1,
    pts = new Array(W * (nv + 1));
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts[j * W + i] = f(i, j);
  const g = (i, j) => pts[clamp(j, 0, nv) * W + (o.wrap ? ((i % nu) + nu) % nu : clamp(i, 0, nu))];
  const flip = o.flip ? -1 : 1;
  const emit = (sg) => {
    const b0 = O.b.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const p = pts[j * W + i],
          a = g(i - 1, j),
          b = g(i + 1, j),
          c = g(i, j - 1),
          d = g(i, j + 1);
        const ux = b[0] - a[0],
          uy = b[1] - a[1],
          uz = b[2] - a[2],
          vx = d[0] - c[0],
          vy = d[1] - c[1],
          vz = d[2] - c[2];
        let nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        if (nx * nx + ny * ny + nz * nz < 1e-14) {
          const c2 = g(i, j + (j < nv ? 1 : -1)),
            a2 = g(i - 1, j + (j < nv ? 1 : -1)),
            b2 = g(i + 1, j + (j < nv ? 1 : -1));
          void c2;
          const ex = b2[0] - a2[0],
            ey = b2[1] - a2[1],
            ez = b2[2] - a2[2];
          nx = ey * vz - ez * vy;
          ny = ez * vx - ex * vz;
          nz = ex * vy - ey * vx;
        }
        O.v(p[0], p[1], p[2], nx * sg, ny * sg, nz * sg, p[5] ?? i, p[6] ?? j, p[7] || 0, p[3] ?? 1, p[4] ?? 1);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const q = b0 + j * W + i;
        O.quad(q, q + 1, q + W + 1, q + W);
      }
  };
  emit(flip);
  if (o.both) emit(-flip);
  return pts;
}

export function along(a, b, upv = [0, 1, 0]) {
  const y = norm(sub(b, a)),
    x = norm(cross(y, Math.abs(dot(y, upv)) > 0.98 ? [1, 0, 0] : upv)),
    z = cross(x, y);
  return [x[0], y[0], z[0], a[0], x[1], y[1], z[1], a[1], x[2], y[2], z[2], a[2]];
}

export function spindle(O, a, b, prof, o = {}) {
  const L = len(sub(b, a));
  O.at(along(a, b), () =>
    turn(
      O,
      prof.map((p) => [p[0], p[1] * L, p[2], p[3]]),
      o,
    ),
  );
}
export const rod = (O, a, b, r, n = 8, o = {}) =>
  spindle(
    O,
    a,
    b,
    [
      [0, 0],
      [r, 0],
      [r, 1],
      [0, 1],
    ],
    { n, cav: 0, ...o },
  );

export function screw(O, x, y, z, r = 2, o = {}) {
  O.at(mm(T(x, y, z), XY), () =>
    turn(
      O,
      O.fine
        ? [
            [r, 0, 0, 0.6],
            [r, r * 0.15, 0.6, 0.8],
            [r * 0.8, r * 0.4, 0.8],
            [r * 0.45, r * 0.52, 0.8],
            [0, r * 0.55, 0.6],
          ]
        : [
            [r, 0, 0.5, 0.7],
            [r * 0.7, r * 0.4, 0.8],
            [0, r * 0.5],
          ],
      { n: o.n || (O.fine ? 10 : 6), cav: 0 },
    ),
  );
}
export function ball(O, r, n = 12, sy = 1) {
  const k = Math.max(4, n >> 1),
    p = [];
  for (let i = 0; i <= k; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / k;
    p.push([i === 0 || i === k ? 0 : r * Math.cos(a), r * sy * Math.sin(a)]);
  }
  lathe(O, p, { n, uv: 'axial' });
}

export function pipe(O, pts, r, o = {}) {
  tube(O, o.k ? smoothPath(pts, o.k, { crease: 80 }) : pts, r, o);
}

export function resample(pts, n) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + len(sub(pts[i], pts[i - 1])));
  const L = acc[acc.length - 1],
    out = [];
  let j = 1;
  for (let i = 0; i <= n; i++) {
    const s = (L * i) / n;
    while (j < pts.length - 1 && acc[j] < s) j++;
    const t = clamp((s - acc[j - 1]) / (acc[j] - acc[j - 1] || 1));
    out.push(pts[j - 1].map((v, c) => mix(v, pts[j][c], t)));
  }
  return out;
}

export function leaf(O, x, y, z, a, L, W, H, o = {}) {
  const nu = o.nu || (O.fine ? 10 : 5),
    nv = o.nv || (O.fine ? 6 : 2),
    ca = Math.cos(a),
    sa = Math.sin(a),
    bend = o.bend || 0,
    lobes = o.lobes || 0;
  sheet(O, nu, nv, (i, j) => {
    const u = i / nu,
      v = (j / nv) * 2 - 1;
    let w = W * Math.pow(Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.08)), 0.8) * (u >= 1 ? 0.02 : 1);
    if (lobes) w *= 0.78 + 0.22 * Math.cos(u * lobes * TAU);
    const off = bend * L * u * u + v * w;
    const rib = o.cup
      ? 0.55 + 0.45 * Math.abs(v) * 1.2 - (Math.abs(v) > 0.95 ? 0.9 : 0)
      : (1 - v * v) * (Math.abs(v) < 0.05 ? 0.82 : 1);
    const h =
      H *
      Math.max(0, rib) *
      Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.85)) *
      (lobes ? 0.85 + 0.15 * Math.cos(u * lobes * TAU) : 1);
    const px = u * L;
    return [
      x + ca * px - sa * off,
      y + sa * px + ca * off,
      z + h - 0.2,
      0.55 + 0.45 * clamp(h / H),
      1,
      px,
      off,
      h > H * 0.6 ? 0.6 : 0,
    ];
  });
}

export function scroll(O, x, y, z, r, turns, dir, a0, th, o = {}) {
  const n = O.fine ? 28 : 14,
    pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = a0 + dir * t * turns * TAU,
      rr = r * (1 - 0.75 * t);
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr, z + (o.lift || 0) * t]);
  }
  tube(O, pts, (t) => th * (1 - 0.55 * t), { n: O.fine ? 8 : 5, up: [0, 0, 1] });
}

export const metal = (O, c = [0.62, 0.47, 0.28], x = 0.38) => ({
  ...O.s,
  id: 2,
  c,
  x,
  pol: 0.5,
  wear: 0.7,
  cav: 0,
  W: null,
  ao: 1,
});
export const plainM = (O, c, x = 0.7) => ({ ...O.s, id: 0, c, x, pol: 0.2, wear: 0, cav: 0, W: null });
export const as = (O, s, f) => {
  const k = O.s;
  O.s = s;
  try {
    return f();
  } finally {
    O.s = k;
  }
};

export function printOf(O, face) {
  const [p0, p1, p2, p3, o] = face.a;
  const uv = o.uv;
  return {
    w: len(sub(p1, p0)),
    h: len(sub(p3, p0)),
    at: (s, t) => [mix(uv[0][0], uv[1][0], s), mix(uv[0][1], uv[3][1], t)],
    p: [p0, p1, p2, p3],
  };
}

export function each(fn, pick = () => true, pair) {
  return (c, set) => {
    const L = c.kids;
    for (let i = 0; i < L.length; i++) {
      const ch = L[i];
      if (!pick(ch, c)) continue;
      const more = pair ? pair(ch, L[i + 1]) : null;
      const sub_ = { ...c, kids: more ? [ch, more] : [ch] };
      set(
        ch,
        (O) => {
          const M0 = O.M,
            c0 = O.c;
          O.M = c.M;
          O.c = c;
          try {
            return fn(O, sub_, ...c.a);
          } finally {
            O.M = M0;
            O.c = c0;
          }
        },
        more ? [more] : [],
      );
      if (more) i++;
    }
  };
}
export const xp2 = (m, x, y, z) => [
  m[0] * x + m[1] * y + m[2] * z + m[3],
  m[4] * x + m[5] * y + m[6] * z + m[7],
  m[8] * x + m[9] * y + m[10] * z + m[11],
];
