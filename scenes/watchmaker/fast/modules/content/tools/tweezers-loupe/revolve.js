export const TAU = Math.PI * 2;
export function angleSamples(n, windows = []) {
  const a = [];
  for (let i = 0; i < n; i++) a.push((i / n) * TAU);
  if (!windows.length) return a;
  for (const w of windows) {
    const k = Math.ceil((2 * w.half) / w.step);
    for (let i = 0; i <= k; i++) a.push((((w.center - w.half + (2 * w.half * i) / k) % TAU) + TAU) % TAU);
  }
  a.sort((x, y) => x - y);
  const out = [a[0]];
  for (let i = 1; i < a.length; i++) if (a[i] - out[out.length - 1] > 1e-4) out.push(a[i]);
  if (TAU - out[out.length - 1] + out[0] < 1e-4) out.pop();
  return out;
}
export class MeshSink {
  constructor(maxV, maxI) {
    this.P = new Float32Array(maxV * 3);
    this.N = new Float32Array(maxV * 3);
    this.T = new Float32Array(maxV * 4);
    this.U = new Float32Array(maxV * 2);
    this.C = new Float32Array(maxV * 4);
    this.I = new Uint32Array(maxI);
    this.nv = 0;
    this.ni = 0;
  }
  vert(x, y, z, nx, ny, nz, tx, ty, tz, tw, u, v, c) {
    const k = this.nv++,
      k3 = k * 3,
      k4 = k * 4;
    this.P[k3] = x;
    this.P[k3 + 1] = y;
    this.P[k3 + 2] = z;
    this.N[k3] = nx;
    this.N[k3 + 1] = ny;
    this.N[k3 + 2] = nz;
    this.T[k4] = tx;
    this.T[k4 + 1] = ty;
    this.T[k4 + 2] = tz;
    this.T[k4 + 3] = tw;
    this.U[k * 2] = u;
    this.U[k * 2 + 1] = v;
    if (c) {
      this.C[k4] = c[0];
      this.C[k4 + 1] = c[1];
      this.C[k4 + 2] = c[2];
      this.C[k4 + 3] = c[3];
    }
    return k;
  }
  tri(a, b, c) {
    const I = this.I;
    I[this.ni++] = a;
    I[this.ni++] = b;
    I[this.ni++] = c;
  }
  build() {
    const n = this.nv;
    return {
      positions: this.P.slice(0, n * 3),
      normals: this.N.slice(0, n * 3),
      tangents: this.T.slice(0, n * 4),
      uvs: this.U.slice(0, n * 2),
      colors: this.C.slice(0, n * 4),
      indices: this.I.slice(0, this.ni),
    };
  }
}
export function revolve(profile, angles, opts = {}) {
  const n = profile.length,
    m = angles.length;
  const cosC = Math.cos(((opts.creaseAngle ?? 40) * Math.PI) / 180);
  const refR = opts.uvRadius || 10;
  const cs = new Float64Array(m + 1),
    sn = new Float64Array(m + 1),
    uu = new Float64Array(m + 1);
  for (let j = 0; j <= m; j++) {
    const th = angles[j % m];
    cs[j] = Math.cos(th);
    sn[j] = Math.sin(th);
    uu[j] = (j < m ? th : angles[0] + TAU) * refR;
  }
  const sr = new Float64Array(n),
    sy = new Float64Array(n),
    vacc = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const a = profile[i],
      b = profile[(i + 1) % n];
    const dr = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.sqrt(dr * dr + dy * dy) || 1;
    sr[i] = dy / l;
    sy[i] = -dr / l;
    vacc[i + 1] = vacc[i] + l;
  }
  const patches = opts.patches || [];
  let ev = 0,
    ei = 0;
  for (const p of patches) {
    ev += p.cap[0];
    ei += p.cap[1];
  }
  const sink = new MeshSink((2 * n + 1) * (m + 1) + ev, n * m * 6 + ei);
  const row = (i, nr, ny, v, c) => {
    const r = profile[i][0],
      y = profile[i][1],
      base = sink.nv;
    for (let j = 0; j <= m; j++)
      sink.vert(r * cs[j], y, -r * sn[j], nr * cs[j], ny, -nr * sn[j], -sn[j], 0, -cs[j], 1, uu[j], v, c);
    return base;
  };
  const inRow = new Int32Array(n + 1),
    outRow = new Int32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const k = i % n,
      p = (k + n - 1) % n;
    const c = opts.mask ? opts.mask(k, profile[k]) : null;
    const fl = profile[k][2];
    const hard = (fl && fl.crease) || sr[p] * sr[k] + sy[p] * sy[k] < cosC;
    if (hard) {
      if (i > 0) inRow[i] = row(k, sr[p], sy[p], vacc[i], c);
      if (i < n) outRow[i] = row(k, sr[k], sy[k], vacc[i], c);
    } else {
      let nr = sr[p] + sr[k],
        ny = sy[p] + sy[k];
      const l = Math.sqrt(nr * nr + ny * ny) || 1;
      nr /= l;
      ny /= l;
      inRow[i] = outRow[i] = row(k, nr, ny, vacc[i], c);
    }
  }
  const I = sink.I;
  let ni = 0;
  for (let i = 0; i < n; i++) {
    const A = outRow[i],
      B = inRow[i + 1];
    const holes = patches.filter((p) => i >= p.i0 && i < p.i1);
    for (let j = 0; j < m; j++) {
      if (holes.length && holes.some((p) => j >= p.j0 && j < p.j1)) continue;
      const a = A + j,
        b = a + 1,
        d = B + j,
        c = d + 1;
      I[ni++] = a;
      I[ni++] = b;
      I[ni++] = c;
      I[ni++] = a;
      I[ni++] = c;
      I[ni++] = d;
    }
  }
  sink.ni = ni;
  for (const p of patches) p.build(sink, { profile, angles, vacc, inRow, outRow });
  return sink.build();
}
export function patchFill(sink, g, { i0, i1, j0, j1, nu, nv, refR, f }) {
  const { profile, angles, vacc } = g;
  const [r0, y0] = profile[i0],
    [r1, y1] = profile[i1];
  const dr = r1 - r0,
    dy = y1 - y0,
    l = Math.hypot(dr, dy);
  const nr = dy / l,
    ny = -dr / l;
  const th0 = angles[j0],
    th1 = angles[j1];
  const W = nu - 1,
    H = nv - 1;
  const D = new Float64Array((nu + 1) * (nv + 1));
  const o = [0, 0, 0, 0, 0],
    col = [0, 0, 0, 0];
  const C = new Float32Array(W * H * 4);
  for (let v = 1; v < nv; v++)
    for (let u = 1; u < nu; u++) {
      const t = v / nv;
      f(th0 + ((th1 - th0) * u) / nu, r0 + dr * t, y0 + dy * t, o);
      D[v * (nu + 1) + u] = o[0];
      const k = ((v - 1) * W + u - 1) * 4;
      C[k] = o[1];
      C[k + 1] = o[2];
      C[k + 2] = o[3];
      C[k + 3] = o[4];
    }
  const base = sink.nv;
  const du = (((th1 - th0) / nu) * (r0 + r1)) / 2,
    dv = l / nv;
  for (let v = 1; v < nv; v++) {
    const t = v / nv,
      rr = r0 + dr * t,
      yy = y0 + dy * t;
    for (let u = 1; u < nu; u++) {
      const th = th0 + ((th1 - th0) * u) / nu,
        c = Math.cos(th),
        s = Math.sin(th);
      const k = v * (nu + 1) + u,
        d = D[k];
      const gu = (D[k + 1] - D[k - 1]) / (2 * du),
        gv = (D[k + nu + 1] - D[k - nu - 1]) / (2 * dv);
      let a = nr - (gv * dr) / l,
        b = ny - (gv * dy) / l,
        e = -gu;
      const il = 1 / Math.sqrt(a * a + b * b + e * e);
      a *= il;
      b *= il;
      e *= il;
      const nx = a * c - e * s,
        nz = -a * s - e * c;
      let tx = -s,
        ty = 0,
        tz = -c;
      const dt = tx * nx + tz * nz;
      tx -= nx * dt;
      ty -= b * dt;
      tz -= nz * dt;
      const tl = 1 / Math.sqrt(tx * tx + ty * ty + tz * tz);
      const q = ((v - 1) * W + u - 1) * 4;
      col[0] = C[q];
      col[1] = C[q + 1];
      col[2] = C[q + 2];
      col[3] = C[q + 3];
      sink.vert(
        (rr + d * nr) * c,
        yy + d * ny,
        -(rr + d * nr) * s,
        nx,
        b,
        nz,
        tx * tl,
        ty * tl,
        tz * tl,
        1,
        th * refR,
        vacc[i0] + (vacc[i1] - vacc[i0]) * t,
        col,
      );
    }
  }
  const V = (u, v) => base + (v - 1) * W + (u - 1);
  for (let v = 1; v < nv - 1; v++)
    for (let u = 1; u < nu - 1; u++) {
      const a = V(u, v),
        b = V(u + 1, v),
        c = V(u + 1, v + 1),
        d = V(u, v + 1);
      sink.tri(a, b, c);
      sink.tri(a, c, d);
    }
  const zip = (O, po, L, pl) => {
    let x = 0,
      y = 0;
    while (x < O.length - 1 || y < L.length - 1) {
      if (y === L.length - 1 || (x < O.length - 1 && po[x + 1] <= pl[y + 1])) {
        sink.tri(O[x], O[x + 1], L[y]);
        x++;
      } else {
        sink.tri(O[x], L[y + 1], L[y]);
        y++;
      }
    }
  };
  const side = (outer, inner) =>
    zip(
      outer.map((e) => e[0]),
      outer.map((e) => e[1]),
      inner.map((e) => e[0]),
      inner.map((e) => e[1]),
    );
  const fu = (j) => (angles[j] - th0) / (th1 - th0),
    fv = (i) => (vacc[i] - vacc[i0]) / (vacc[i1] - vacc[i0]);
  let O = [],
    L = [];
  for (let j = j0; j <= j1; j++) O.push([g.outRow[i0] + j, fu(j)]);
  for (let u = 1; u < nu; u++) L.push([V(u, 1), u / nu]);
  side(O, L);
  O = [];
  L = [];
  for (let i = i0; i <= i1; i++) O.push([(i < i1 ? g.outRow[i] : g.inRow[i]) + j1, fv(i)]);
  for (let v = 1; v < nv; v++) L.push([V(nu - 1, v), v / nv]);
  side(O, L);
  O = [];
  L = [];
  for (let j = j1; j >= j0; j--) O.push([g.inRow[i1] + j, 1 - fu(j)]);
  for (let u = nu - 1; u >= 1; u--) L.push([V(u, nv - 1), 1 - u / nu]);
  side(O, L);
  O = [];
  L = [];
  for (let i = i1; i >= i0; i--) O.push([(i > i0 ? g.inRow[i] : g.outRow[i]) + j0, 1 - fv(i)]);
  for (let v = nv - 1; v >= 1; v--) L.push([V(1, v), 1 - v / nv]);
  side(O, L);
}
export function roundProfile(pts, segs = 3, closed = false) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i],
      rr = p[2] || 0;
    const hasPrev = closed || i > 0,
      hasNext = closed || i < n - 1;
    if (!rr || !hasPrev || !hasNext) {
      out.push([p[0], p[1], { crease: !rr && hasPrev && hasNext, tag: p[3] }]);
      continue;
    }
    const a = pts[(i - 1 + n) % n],
      b = pts[(i + 1) % n];
    let d1 = [a[0] - p[0], a[1] - p[1]],
      d2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(...d1),
      l2 = Math.hypot(...d2);
    d1 = [d1[0] / l1, d1[1] / l1];
    d2 = [d2[0] / l2, d2[1] / l2];
    const cosA = Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1]));
    const ang = Math.acos(cosA);
    if (ang > Math.PI - 1e-3) {
      out.push([p[0], p[1], { tag: p[3] }]);
      continue;
    }
    let t = rr / Math.tan(ang / 2);
    const tmax = Math.min(l1, l2) * 0.48;
    let r = rr;
    if (t > tmax) {
      t = tmax;
      r = t * Math.tan(ang / 2);
    }
    const bis = [d1[0] + d2[0], d1[1] + d2[1]],
      bl = Math.hypot(...bis);
    const cd = r / Math.sin(ang / 2);
    const c = [p[0] + (bis[0] / bl) * cd, p[1] + (bis[1] / bl) * cd];
    const s = [p[0] + d1[0] * t, p[1] + d1[1] * t],
      e = [p[0] + d2[0] * t, p[1] + d2[1] * t];
    let a0 = Math.atan2(s[1] - c[1], s[0] - c[0]),
      a1 = Math.atan2(e[1] - c[1], e[0] - c[0]);
    let da = a1 - a0;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    const k = Math.max(1, Math.ceil((segs * Math.abs(da)) / (Math.PI / 2)));
    for (let q = 0; q <= k; q++) {
      const aa = a0 + (da * q) / k;
      out.push([c[0] + Math.cos(aa) * r, c[1] + Math.sin(aa) * r, { tag: p[3] }]);
    }
  }
  return out;
}
export function dedupe(prof) {
  const out = [];
  for (const p of prof) {
    const q = out[out.length - 1];
    if (q && Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) < 2e-3) continue;
    out.push(p);
  }
  const a = out[0],
    b = out[out.length - 1];
  if (out.length > 2 && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 2e-3) out.pop();
  return out;
}
