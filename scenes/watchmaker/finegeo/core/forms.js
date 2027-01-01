import { TAU, D2R, clamp, mix, sstep, add, sub, mul, dot, cross, len, norm } from './mesh.js';

export function fillet(prof, r, k = 3, { closed = false, min = 0.35, concave = 0, arc0 = 0 } = {}) {
  const n = prof.length,
    out = [];
  const arc = [arc0];
  for (let i = 1; i <= n; i++) {
    const a = prof[i - 1],
      b = prof[i % n];
    arc.push(arc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  for (let i = 0; i < n; i++) {
    const p = prof[i],
      A = prof[closed ? (i + n - 1) % n : i - 1],
      B = prof[closed ? (i + 1) % n : i + 1];
    const e = p[2],
      ao = p[3] ?? 1;
    if (!A || !B) {
      out.push([p[0], p[1], e, ao, arc[i]]);
      continue;
    }
    let ax = p[0] - A[0],
      ay = p[1] - A[1],
      bx = B[0] - p[0],
      by = B[1] - p[1];
    const la = Math.hypot(ax, ay),
      lb = Math.hypot(bx, by);
    if (la < 1e-9 || lb < 1e-9) {
      out.push([p[0], p[1], e, ao, arc[i]]);
      continue;
    }
    ax /= la;
    ay /= la;
    bx /= lb;
    by /= lb;
    const turn = ax * by - ay * bx,
      d = ax * bx + ay * by;
    const rr = turn > min ? r : turn < -min ? concave : 0;
    if (!(rr > 0) || (p[0] === 0 && !closed)) {
      out.push([p[0], p[1], e ?? (turn > 0.3 ? 1 : 0), ao, arc[i]]);
      continue;
    }
    const ang = Math.acos(clamp(d, -1, 1)),
      t = Math.min(rr * Math.tan(ang / 2), la * 0.45, lb * 0.45);
    const x0 = p[0] - ax * t,
      y0 = p[1] - ay * t,
      x1 = p[0] + bx * t,
      y1 = p[1] + by * t;
    const ee = e ?? (turn > 0 ? 1 : 0);
    for (let j = 0; j <= k; j++) {
      const s = j / k,
        u = 1 - s;
      out.push([
        u * u * x0 + 2 * u * s * p[0] + s * s * x1,
        u * u * y0 + 2 * u * s * p[1] + s * s * y1,
        ee,
        ao,
        arc[i] - t + 2 * t * s,
      ]);
    }
  }
  return out;
}

export function smoothPath(pts, k = 3, { closed = false, crease = 50 } = {}) {
  const n = pts.length;
  if (n < 3 || k < 2) return pts.map((p) => p.slice());
  const lim = Math.cos(crease * D2R),
    dim = Math.min(pts[0].length, 3);
  const at = (i) => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)];
  const dir = (a, b) => {
    const d = [];
    let l = 0;
    for (let c = 0; c < dim; c++) {
      d.push(b[c] - a[c]);
      l += d[c] * d[c];
    }
    l = Math.sqrt(l) || 1;
    return d.map((v) => v / l);
  };
  const soft = pts.map((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return false;
    const a = dir(at(i - 1), p),
      b = dir(p, at(i + 1));
    let d = 0;
    for (let c = 0; c < dim; c++) d += a[c] * b[c];
    return d > lim;
  });
  const out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p1 = at(i),
      p2 = at(i + 1),
      j = (i + 1) % n;
    if (!soft[i] && !soft[j]) {
      out.push(p1.slice());
      continue;
    }
    const p0 = soft[i] ? at(i - 1) : p1.map((v, c) => 2 * v - p2[c]),
      p3 = soft[j] ? at(i + 2) : p2.map((v, c) => 2 * v - p1[c]);
    for (let s = 0; s < k; s++) {
      const t = s / k,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        p1.map((_, c) => {
          const a = p0[c] ?? 0,
            b = p1[c] ?? 0,
            d = p2[c] ?? 0,
            e = p3[c] ?? 0;
          return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (3 * b - a - 3 * d + e) * t3);
        }),
      );
    }
  }
  if (!closed) out.push(pts[n - 1].slice());
  return out;
}

export function split(prof, step, most = 40) {
  const out = [prof[0]];
  for (let i = 1; i < prof.length; i++) {
    const a = prof[i - 1],
      b = prof[i],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      k = Math.min(most, Math.max(1, Math.ceil(L / step)));
    for (let j = 1; j < k; j++) {
      const t = j / k;
      out.push([
        mix(a[0], b[0], t),
        mix(a[1], b[1], t),
        mix(a[2] || 0, b[2] || 0, t),
        mix(a[3] ?? 1, b[3] ?? 1, t),
        a[4] !== undefined ? mix(a[4], b[4], t) : undefined,
      ]);
    }
    out.push(b);
  }
  return out;
}

export function lathe(O, prof, o = {}) {
  const m = prof.length;
  if (m < 2) return;
  let rmax = 0;
  for (const p of prof) rmax = Math.max(rmax, p[0]);
  const N = o.n || O.seg(rmax),
    a0 = (o.a0 || 0) * D2R,
    a1 = (o.a1 ?? 360) * D2R;
  const sn = [],
    arc = [prof[0][4] ?? 0];
  for (let i = 0; i < m - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dy);
    sn.push(l > 1e-9 ? [dy / l, -dr / l] : null);
    arc.push(prof[i + 1][4] ?? arc[i] + l);
  }
  for (let i = 0; i < m - 1; i++) if (!sn[i]) sn[i] = sn[i - 1] || sn.find(Boolean) || [1, 0];
  const crease = Math.cos((o.crease ?? 40) * D2R),
    mode = o.uv || 'around',
    R = o.rmax || Math.max(rmax, 0.5);
  const cs = [],
    ss = [],
    ts = [];
  for (let k = 0; k <= N; k++) {
    const t = a0 + ((a1 - a0) * k) / N;
    ts.push(t);
    cs.push(Math.cos(t));
    ss.push(Math.sin(t));
  }
  const n0 = O.b.n,
    m0 = O.b.m;
  const ring = (i, nr, ny, e) => {
    const out = new Array(N + 1),
      [r, y] = prof[i],
      ao = prof[i][3] ?? 1;
    for (let k = 0; k <= N; k++) {
      let rr = r,
        yy = y,
        a = ao,
        kk = 1;
      if (o.disp) {
        const d = o.disp(ts[k], i, r, y, arc[i], nr, ny);
        if (typeof d === 'number') {
          rr += d * nr;
          yy += d * ny;
        } else if (d) {
          rr += d[0];
          yy += d[1];
          if (d[2] !== undefined) a *= d[2];
          if (d[3] !== undefined) kk = d[3];
        }
      }
      const ca = cs[k],
        sa = ss[k];
      let u, w;
      if (o.uvr) {
        const q = o.uvr;
        u = q[0] + (q[2] - q[0]) * (1 - k / N);
        w = q[1] + ((q[3] - q[1]) * arc[i]) / arc[m - 1];
      } else if (mode === 'axial') {
        u = arc[i];
        w = (ts[k] - (o.rel ? a0 : 0)) * R;
      } else if (mode === 'flat') {
        u = rr * ca;
        w = rr * sa;
      } else {
        u = (ts[k] - (o.rel ? a0 : 0)) * R;
        w = arc[i];
      }
      out[k] = O.v(rr * ca, yy, rr * sa, nr * ca, ny, nr * sa, u, w, e, a, kk);
    }
    return out;
  };
  const info = (i, side) => {
    const A = sn[i - 1],
      B = sn[i],
      e0 = prof[i][2];
    if (!A) return [B[0], B[1], e0 ?? 0, false];
    if (!B) return [A[0], A[1], e0 ?? 0, false];
    const d = A[0] * B[0] + A[1] * B[1],
      turn = A[0] * B[1] - A[1] * B[0],
      e = e0 ?? (turn > 0.3 ? 1 : 0);
    if (d < crease) {
      const q = side ? B : A;
      return [q[0], q[1], e, true];
    }
    const x = A[0] + B[0],
      y = A[1] + B[1],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l, e, false];
  };
  let q = info(0, 1),
    prev = ring(0, q[0], q[1], q[2]);
  for (let i = 1; i < m; i++) {
    q = info(i, 0);
    const cur = ring(i, q[0], q[1], q[2]);
    for (let k = 0; k < N; k++) {
      if (prof[i - 1][0] === 0 && !o.disp) O.t(prev[k], cur[k], cur[k + 1]);
      else if (prof[i][0] === 0 && !o.disp) O.t(prev[k], prev[k + 1], cur[k]);
      else O.quad(prev[k], prev[k + 1], cur[k + 1], cur[k]);
    }
    if (q[3] && i < m - 1) {
      const w = info(i, 1);
      prev = ring(i, w[0], w[1], w[2]);
    } else prev = cur;
  }
  if (o.disp && o.renorm !== false) O.renorm(n0, m0);
}

export function orient(P) {
  let a = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      q = P[(i + 1) % P.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a < 0 ? P.slice().reverse() : P.slice();
}
export function norms2(P) {
  const n = P.length,
    en = P.map((a, i) => {
      const b = P[(i + 1) % n],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz) || 1;
      return [dz / l, -dx / l];
    });
  const vn = P.map((_, i) => {
    const a = en[(i + n - 1) % n],
      b = en[i];
    const x = a[0] + b[0],
      z = a[1] + b[1],
      l = Math.hypot(x, z) || 1;
    const k = 1 / Math.max(0.5, (x / l) * a[0] + (z / l) * a[1]);
    return [x / l, z / l, Math.min(k, 2)];
  });
  return { en, vn };
}

export function prism(O, poly, y0, y1, bev, o = {}) {
  const P = orient(poly),
    n = P.length,
    { en, vn } = norms2(P);
  bev = Math.min(bev, (y1 - y0) * 0.45);
  const k = bev > 0 ? o.k || 3 : 0,
    both = !!o.both && k > 0;
  const ins = (d) => P.map((p, i) => [p[0] - vn[i][0] * d * vn[i][2], p[1] - vn[i][1] * d * vn[i][2]]);
  const tris = o.tris || O.ctx.geo.earcut(P);
  const uv = o.uvf || (o.swap ? (p) => [p[1], p[0]] : (p) => [p[0], p[1]]);
  const cap = (Q, y, s) => {
    const id = Q.map((p) => {
      const [u, w] = uv(p);
      return O.v(p[0], y, p[1], 0, s, 0, u, w, o.capE || 0, o.ao ?? 1);
    });
    for (let i = 0; i < tris.length; i += 3) O.t(id[tris[i]], id[tris[i + 1]], id[tris[i + 2]]);
  };
  const Q = k ? ins(bev) : P;
  cap(Q, y1, 1);
  if (o.bottom) cap(both ? Q : P, y0, -1);
  const rows = [];
  if (both)
    for (let j = k; j >= 0; j--) {
      const a = ((j / k) * Math.PI) / 2;
      rows.push([bev * (1 - Math.cos(a)), y0 + bev * (1 - Math.sin(a)), Math.cos(a), -Math.sin(a), 1, 1]);
    }
  else rows.push([0, y0, 1, 0, o.e0 ?? 0.2, o.aoB ?? 1]);
  if (k)
    for (let j = 0; j <= k; j++) {
      const a = ((j / k) * Math.PI) / 2;
      rows.push([bev * (1 - Math.cos(a)), y1 - bev * (1 - Math.sin(a)), Math.cos(a), Math.sin(a), j ? 1 : 0.5, 1]);
    }
  else rows.push([0, y1, 1, 0, 0.6, 1]);
  const crease = Math.cos((o.crease ?? 38) * D2R);
  const sm = (i, e, other) => (e[0] * other[0] + e[1] * other[1] > crease ? vn[i] : e);
  let acc = 0,
    shared = null;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      e = en[i],
      L = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]);
    const na = sm(i, e, en[(i + n - 1) % n]),
      nb = sm(j, e, en[j]);
    const col = (q, nn, u) =>
      rows.map(([d, y, nh, ny, ee, ao]) =>
        O.v(
          P[q][0] - vn[q][0] * d * vn[q][2],
          y,
          P[q][1] - vn[q][1] * d * vn[q][2],
          nn[0] * nh,
          ny,
          nn[1] * nh,
          u,
          y,
          ee,
          ao,
        ),
      );
    const A = shared && na === vn[i] ? shared : col(i, na, acc),
      B = col(j, nb, acc + L);
    O.strip(A, B);
    shared = nb === vn[j] ? B : null;
    acc += L;
  }
}

export function box(O, cx, cy, cz, sx, sy, sz, b, o = {}) {
  const h = [sx / 2, sy / 2, sz / 2],
    c = [cx, cy, cz];
  b = Math.min(b, Math.min(sx, sy, sz) * 0.45);
  const g = o.grain ?? (sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2);
  const seg = b <= 0 ? 0 : o.seg || 3,
    band = o.band ?? Math.min(Math.max(b * 2.5, 0.8), 14),
    skip = o.skip || '';
  const n0 = O.b.n,
    m0 = O.b.m;
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      if (skip.includes((s > 0 ? '+' : '-') + 'xyz'[a])) continue;
      let u = (a + 1) % 3,
        w = (a + 2) % 3;
      if (w === g || (u !== g && h[w] > h[u])) [u, w] = [w, u];
      const axis = (k) => {
        const H = h[k],
          inn = H - b,
          out = [];
        for (let i = seg; i >= 1; i--) out.push([-inn, -i / seg]);
        out.push([-inn, 0]);
        const bd = Math.min(band, inn * 0.8);
        let lo = -inn,
          hi = inn;
        if (seg && o.bands !== false && inn > bd * 1.3) {
          lo = -inn + bd;
          hi = inn - bd;
          out.push([lo, 0, 1]);
        }
        const cuts = o.cuts ? o.cuts(k, a, s, lo, hi) : null;
        if (cuts)
          for (const x of cuts) {
            if (x > lo + 1e-6 && x < hi - 1e-6) out.push([x, 0, 1]);
          }
        else if (o.cut) {
          const sp = Array.isArray(o.cut) ? o.cut[k] : o.cut;
          const m = Math.min(o.most || 48, Math.ceil((hi - lo) / sp));
          for (let i = 1; i < m; i++) out.push([lo + ((hi - lo) * i) / m, 0, 1]);
        }
        if (hi < inn) out.push([hi, 0, 1]);
        out.push([inn, 0]);
        for (let i = 1; i <= seg; i++) out.push([inn, i / seg]);
        return out;
      };
      const A = axis(u),
        B = axis(w),
        idx = [];
      for (let j = 0; j < B.length; j++)
        for (let i = 0; i < A.length; i++) {
          const p = [0, 0, 0],
            n = [0, 0, 0];
          p[a] = h[a] - b;
          n[a] = 1;
          p[u] = A[i][0];
          p[w] = B[j][0];
          n[u] = Math.tan((A[i][1] * Math.PI) / 4);
          n[w] = Math.tan((B[j][1] * Math.PI) / 4);
          const l = Math.hypot(n[0], n[1], n[2]);
          n[0] /= l;
          n[1] /= l;
          n[2] /= l;
          p[a] *= s;
          n[a] *= s;
          const P = [c[0] + p[0] + n[0] * b, c[1] + p[1] + n[1] * b, c[2] + p[2] + n[2] * b];
          const edge = A[i][1] || B[j][1];
          const e = seg === 0 ? 0 : edge ? 1 : A[i][2] && B[j][2] ? 0 : 0.7;
          const tu = P[u] - c[u] + n[u] * b * 0.5,
            tv = P[w] - c[w] + n[w] * b * 0.5 + a * 137 + s * 61;
          let ao = o.ao ?? 1,
            kk = 1;
          if (o.disp) {
            const d = o.disp(P, n, a, s, !!edge);
            const dd = typeof d === 'number' ? d : d[0];
            if (typeof d !== 'number') {
              if (d[1] !== undefined) ao *= d[1];
              if (d[2] !== undefined) kk = d[2];
            }
            P[0] += n[0] * dd;
            P[1] += n[1] * dd;
            P[2] += n[2] * dd;
          }
          idx.push(O.v(P[0], P[1], P[2], n[0], n[1], n[2], tu, tv, e, ao, kk));
        }
      const na = A.length;
      for (let j = 0; j < B.length - 1; j++)
        for (let i = 0; i < na - 1; i++) {
          const q = j * na + i;
          O.quad(idx[q], idx[q + 1], idx[q + na + 1], idx[q + na]);
        }
    }
  if (o.disp && o.renorm !== false) O.renorm(n0, m0);
}

export function tube(O, pts, r, o = {}) {
  const m = pts.length;
  if (m < 2) return;
  const R = typeof r === 'number' ? () => r : r;
  const N = o.sec ? o.sec.length : o.n || O.seg(R(0.5), 6, 48);
  const sec = o.sec || Array.from({ length: N }, (_, k) => [Math.cos((TAU * k) / N), Math.sin((TAU * k) / N)]);
  let t0 = norm(sub(pts[1], pts[0]));
  let nx = norm(cross(t0, o.up || (Math.abs(t0[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])));
  let acc = 0,
    prev = null,
    first = null,
    last = null;
  const n0 = O.b.n,
    m0 = O.b.m;
  for (let i = 0; i < m; i++) {
    let t = norm(sub(pts[Math.min(m - 1, i + 1)], pts[Math.max(0, i - 1)]));
    if (o.closed && (i === 0 || i === m - 1)) t = norm(sub(pts[1], pts[m - 2]));
    nx = norm(sub(nx, mul(t, dot(nx, t))));
    const ny = cross(t, nx);
    if (i) acc += len(sub(pts[i], pts[i - 1]));
    const s = R(i / (m - 1)),
      cur = [];
    for (let k = 0; k <= N; k++) {
      const q = sec[k % N];
      let ex = q[0],
        ey = q[1];
      if (o.sec) {
        const p0 = sec[(k + N - 1) % N],
          p1 = sec[(k + 1) % N];
        ex = p1[1] - p0[1];
        ey = -(p1[0] - p0[0]);
        const l = Math.hypot(ex, ey) || 1;
        ex /= l;
        ey /= l;
      }
      let f = 1,
        ao = 1;
      if (o.disp) {
        const d = o.disp(i / (m - 1), (TAU * k) / N, acc);
        if (typeof d === 'number') f = 1 + d;
        else {
          f = 1 + d[0];
          ao = d[1] ?? 1;
        }
      }
      const P = [0, 1, 2].map((c) => pts[i][c] + (nx[c] * q[0] + ny[c] * q[1]) * s * f);
      cur.push(
        O.v(
          P[0],
          P[1],
          P[2],
          nx[0] * ex + ny[0] * ey,
          nx[1] * ex + ny[1] * ey,
          nx[2] * ex + ny[2] * ey,
          acc,
          (k / N) * 6.28 * s * (o.sec ? 0.2 : 1),
          q[2] || 0,
          ao,
        ),
      );
    }
    if (prev) O.strip(prev, cur);
    else first = { t, s, nx, ny };
    prev = cur;
    last = { t, s, nx, ny };
  }
  if (o.disp && o.renorm !== false) O.renorm(n0, m0);
  if (o.caps !== false && !o.closed)
    for (const [i, F, sg] of [
      [0, first, -1],
      [m - 1, last, 1],
    ]) {
      const c = pts[i],
        nn = mul(F.t, sg),
        ci = O.v(c[0], c[1], c[2], ...nn, 0, 0);
      const ring = sec.map((q) =>
        O.v(
          ...[0, 1, 2].map((k) => c[k] + (F.nx[k] * q[0] + F.ny[k] * q[1]) * F.s),
          ...nn,
          q[0] * F.s,
          q[1] * F.s,
          0.5,
        ),
      );
      for (let k = 0; k < N; k++) O.t(ci, ring[k], ring[(k + 1) % N]);
    }
}

export function grid(O, nu, nv, f, o = {}) {
  const pts = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
  const g = (i, j) => pts[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)];
  const su = o.su ?? len(sub(g(nu, 0), g(0, 0))),
    sv = o.sv ?? len(sub(g(0, nv), g(0, 0))),
    flip = o.flip ? -1 : 1,
    base = O.b.n;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = g(i, j),
        u = i / nu,
        v = j / nv;
      const n = o.n
        ? o.n(u, v, p)
        : mul(norm(cross(sub(g(i + 1, j), g(i - 1, j)), sub(g(i, j + 1), g(i, j - 1)))), flip);
      const uv = o.uvr
        ? [mix(o.uvr[0], o.uvr[2], u), mix(o.uvr[1], o.uvr[3], v)]
        : o.uv
          ? o.uv(u, v, p)
          : [u * su, v * sv];
      O.v(
        p[0],
        p[1],
        p[2],
        n[0],
        n[1],
        n[2],
        uv[0],
        uv[1],
        o.e ? o.e(u, v) : 0,
        (o.ao ? o.ao(u, v, p) : 1) * (p[3] ?? 1),
        p[4] ?? 1,
      );
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const q = base + j * (nu + 1) + i;
      O.quad(q, q + 1, q + nu + 2, q + nu + 1);
    }
}

export const plain = {
  'K.lathe'(O, c, prof, n, o = {}) {
    if (o.lobes || o.wob || o.uvr || prof.length < 2) return false;
    let rmax = 0,
      L = 0;
    for (let i = 0; i < prof.length; i++) {
      rmax = Math.max(rmax, prof[i][0]);
      if (i) L += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]);
    }
    const N0 = n
      ? Math.max(5, Math.round(n * Math.min(1.3, Math.max(0.5, c.lod))))
      : clamp(Math.round((10 + Math.sqrt(rmax) * 5) * c.lod), 6, 64);
    if (N0 <= 8 && n) return false;
    const r = Math.min(rmax * 0.06, L * 0.03);
    const P = fillet(
      smoothPath(
        prof.map((p) => [p[0], p[1], p[2] ?? -1, p[3] ?? 1]),
        O.fine ? 3 : 2,
        { crease: o.crease ?? 42 },
      ).map((p) => [Math.max(0, p[0]), p[1], p[2] < 0 ? undefined : p[2], p[3]]),
      r,
      O.fine ? 3 : 1,
    );
    lathe(O, P, {
      n: Math.max(N0, O.seg(rmax)),
      a0: o.a0,
      a1: o.a1,
      crease: 50,
      uv: o.axial !== false ? 'axial' : 'around',
      rel: true,
    });
    O.dev(Math.max(r * 0.4, rmax * (1 - Math.cos(Math.PI / N0))));
  },
  'K.box'(O, c, cx, cy, cz, sx, sy, sz, bev = 1, o = {}) {
    if (o.pull) return false;
    const b = Math.min(Math.max(bev, Math.min(sx, sy, sz) * 0.04), Math.min(sx, sy, sz) * 0.45);
    if (b * O.scale < O.tol) return false;
    box(O, cx, cy, cz, sx, sy, sz, b, { ...o, seg: O.fine ? 3 : 2 });
    O.dev(b * 0.5);
  },
  'K.tube'(O, c, pts, r, n = 8, o = {}) {
    if (o.sec || pts.length < 2) return false;
    const R = typeof r === 'number' ? r : r(0.5);
    tube(O, smoothPath(pts, O.fine ? 3 : 2, { crease: 60 }), r, { ...o, n: Math.max(n, O.seg(R, 8, 40)) });
    O.dev(R * (1 - Math.cos(Math.PI / n)) + R * 0.1);
  },
  'K.extrude'(O, c, poly, h, bev = 0, o = {}) {
    if (o.tris || poly.length > 400) return false;
    const y0 = o.y0 || 0,
      b = bev || h * 0.08;
    prism(O, poly, y0, y0 + h, b, {
      k: O.fine ? 3 : 1,
      both: o.both,
      bottom: o.bottom !== false,
      swap: o.swap,
      uvf: o.uvf,
      crease: o.crease ?? 40,
      capE: o.capE,
      e0: 0.3,
    });
    O.dev(b * 0.4);
  },
};
