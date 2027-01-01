import { clamp, sat, ss, mix, KMap } from './field.js';

export const VS = 40,
  XS = 32;

export function leafIndices(h) {
  const D = h.data,
    U = new Uint32Array(D.buffer, D.byteOffset, D.length);
  let n = 0;
  for (let c = 0; c < h.count; c++) if (D[c * 16 + 12] === 0) n += U[c * 16 + 15];
  const I = new Uint32Array(n);
  n = 0;
  for (let c = 0; c < h.count; c++)
    if (D[c * 16 + 12] === 0) {
      const f = U[c * 16 + 14],
        k = U[c * 16 + 15];
      I.set(h.indices.subarray(f, f + k), n);
      n += k;
    }
  return I;
}

export function prepare(src) {
  const { nv, seat } = src,
    F = new Float32Array(src.vb),
    B = new Uint8Array(src.vb),
    S8 = new Int8Array(src.vb),
    XF = new Float32Array(src.xb),
    XB = new Uint8Array(src.xb),
    XI = new Int8Array(src.xb);
  const dead = src.part === 'dead',
    lying = src.kind === 'log';
  const toW = (p) => [
    seat.x + (p[0] * seat.c - p[2] * seat.sn) * seat.s,
    seat.y + p[1] * seat.s,
    seat.z + (p[0] * seat.sn + p[2] * seat.c) * seat.s,
  ];
  const mat = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) mat[i] = B[i * VS + 15];
  const top = 4.2,
    I0 = src.I,
    take = [],
    rest = [];
  for (let t = 0; t < I0.length; t += 3) {
    const a = I0[t],
      b = I0[t + 1],
      c = I0[t + 2],
      m = mat[a];
    let ok = m !== 6 && m !== 4;
    if (ok && !lying)
      ok =
        Math.max(F[a * 10 + 1], F[b * 10 + 1], F[c * 10 + 1]) - seat.y < top &&
        Math.max(F[a * 10 + 1], F[b * 10 + 1], F[c * 10 + 1]) - seat.y > -0.25;
    (ok ? take : rest).push(a, b, c);
  }
  const I = Uint32Array.from(take),
    nt = I.length / 3;
  const wid = new Int32Array(nv).fill(-1),
    wsrc = [];
  const tabs = [0, 1, 2, 3, 4, 5, 6, 7].map((m) => new KMap(m === 0 ? nv : 1024));
  const q = (v) => Math.round(v * 4000);
  for (let t = 0; t < I.length; t++) {
    const i = I[t];
    if (wid[i] >= 0) continue;
    const k =
      (((q(F[i * 10] - seat.x) + 65536) & 0x1ffff) * 131072 + ((q(F[i * 10 + 1] - seat.y) + 65536) & 0x1ffff)) *
        131072 +
      ((q(F[i * 10 + 2] - seat.z) + 65536) & 0x1ffff);
    const tab = tabs[mat[i] <= 1 ? 0 : mat[i] & 7];
    let w = tab.get(k);
    if (w === undefined) {
      w = wsrc.length;
      wsrc.push(i);
      tab.set(k, w);
    }
    wid[i] = w;
  }
  const nw = wsrc.length,
    P = new Float32Array(nw * 3),
    N = new Float32Array(nw * 3),
    WM = new Uint8Array(nw);
  for (let w = 0; w < nw; w++) {
    const i = wsrc[w];
    P[w * 3] = F[i * 10];
    P[w * 3 + 1] = F[i * 10 + 1];
    P[w * 3 + 2] = F[i * 10 + 2];
    WM[w] = mat[i];
  }
  const deg = new Int32Array(nw + 1);
  for (let t = 0; t < I.length; t += 3) {
    const a = wid[I[t]] * 3,
      b = wid[I[t + 1]] * 3,
      c = wid[I[t + 2]] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const o of [a, b, c]) {
      N[o] += x;
      N[o + 1] += y;
      N[o + 2] += z;
      deg[o / 3 + 1] += 2;
    }
  }
  for (let w = 0; w < nw; w++) deg[w + 1] += deg[w];
  const adj = new Int32Array(deg[nw]),
    fillp = deg.slice(0, nw);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = wid[I[t + k]];
      adj[fillp[a]++] = wid[I[t + ((k + 1) % 3)]];
      adj[fillp[a]++] = wid[I[t + ((k + 2) % 3)]];
    }
  const norm = (A) => {
    for (let i = 0; i < A.length; i += 3) {
      const l = Math.hypot(A[i], A[i + 1], A[i + 2]);
      if (l > 1e-12) {
        A[i] /= l;
        A[i + 1] /= l;
        A[i + 2] /= l;
      } else A[i + 1] = 1;
    }
    return A;
  };
  norm(N);
  const smooth = (A, n, it, only) => {
    let a = A,
      b = new Float32Array(A.length);
    for (let s = 0; s < it; s++) {
      for (let w = 0; w < nw; w++) {
        const d0 = deg[w],
          d1 = deg[w + 1];
        for (let k = 0; k < n; k++) {
          let v = a[w * n + k];
          if (d1 > d0 && (!only || only(w))) {
            let acc = 0;
            for (let e = d0; e < d1; e++) acc += a[adj[e] * n + k];
            v = 0.5 * v + (0.5 * acc) / (d1 - d0);
          }
          b[w * n + k] = v;
        }
      }
      const t = a;
      a = b;
      b = t;
    }
    return a;
  };
  const SH = nw + 1,
    ecount = new KMap(nt * 2),
    EK = (a, b) => (a < b ? a * SH + b : b * SH + a);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const e = EK(wid[I[t + k]], wid[I[t + ((k + 1) % 3)]]);
      ecount.set(e, (ecount.get(e) || 0) + 1);
    }
  const open = new Uint8Array(nw);
  ecount.each((e, c) => {
    if (c === 1) {
      open[Math.floor(e / SH)] = 1;
      open[e % SH] = 1;
    }
  });
  const pin = new Float32Array(nw).fill(1);
  if (rest.length) {
    const R = new Set();
    for (const i of rest) if (mat[i] !== 6) R.add(q(F[i * 10]) + ',' + q(F[i * 10 + 1]) + ',' + q(F[i * 10 + 2]));
    for (let w = 0; w < nw; w++)
      if (open[w] && R.has(q(P[w * 3]) + ',' + q(P[w * 3 + 1]) + ',' + q(P[w * 3 + 2]))) pin[w] = 0;
    if (!lying) for (let w = 0; w < nw; w++) pin[w] = Math.min(pin[w], ss(top, top - 0.5, P[w * 3 + 1] - seat.y));
    const fixed = Uint8Array.from(pin, (v) => (v === 0 ? 1 : 0));
    pin.set(smooth(pin, 1, 6, (w) => !fixed[w]));
  }
  const stems = [];
  for (const c of src.cols || []) {
    if (!lying && src.cols.length > 2 && c.r > 0.3) continue;
    const a = toW(c.a),
      b = toW(c.b),
      last = stems[stems.length - 1];
    if (
      last &&
      Math.hypot(
        last.pts[last.pts.length - 1][0] - a[0],
        last.pts[last.pts.length - 1][1] - a[1],
        last.pts[last.pts.length - 1][2] - a[2],
      ) < 1e-3
    ) {
      last.pts.push(b);
      last.r.push(c.r * seat.s);
    } else stems.push({ pts: [a, b], r: [c.r * seat.s, c.r * seat.s] });
  }
  if (!stems.length) stems.push({ pts: [toW([0, 0, 0]), toW([0, 3, 0])], r: [0.2, 0.2] });
  const FR = new Float32Array(nw * 8);
  const AX = new Float32Array(nw * 3),
    SID = new Uint8Array(nw);
  const fit = () => {
    for (const st of stems) {
      if (!st.line) {
        st.line = [];
        st.rad = [];
        for (let i = 0; i + 1 < st.pts.length; i++) {
          const a = st.pts[i],
            b = st.pts[i + 1],
            L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
            n = Math.max(1, Math.ceil(L / 0.25));
          for (let k = i ? 1 : 0; k <= n; k++) {
            st.line.push([0, 1, 2].map((j) => mix(a[j], b[j], k / n)));
            st.rad.push(mix(st.r[i], st.r[i + 1], k / n));
          }
        }
        if (!lying) {
          const a = st.line[0],
            b = st.line[1],
            d = [0, 1, 2].map((j) => b[j] - a[j]);
          st.line.unshift(a.map((v, j) => v - d[j] * 2));
          st.rad.unshift(st.rad[0]);
          let e = st.line[st.line.length - 1],
            f = st.line[st.line.length - 2];
          const g = [0, 1, 2].map((j) => e[j] - f[j]);
          while (e[1] - seat.y < top + 0.5) {
            e = e.map((v, j) => v + g[j]);
            st.line.push(e);
            st.rad.push(st.rad[st.rad.length - 1]);
          }
        }
      }
      st.acc = [0];
      for (let i = 1; i < st.line.length; i++)
        st.acc.push(
          st.acc[i - 1] +
            Math.hypot(
              st.line[i][0] - st.line[i - 1][0],
              st.line[i][1] - st.line[i - 1][1],
              st.line[i][2] - st.line[i - 1][2],
            ),
        );
      st.len = st.acc[st.acc.length - 1];
      const a = st.line[0],
        b = st.line[st.line.length - 1];
      let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l = Math.hypot(...d) || 1;
      d = d.map((v) => v / l);
      let u = Math.abs(d[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
      const dd = u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
      u = u.map((v, j) => v - d[j] * dd);
      const ul = Math.hypot(...u);
      u = u.map((v) => v / ul);
      st.d = d;
      st.u = u;
      st.v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      st.R = st.rad.reduce((s, v) => s + v, 0) / st.rad.length;
    }
  };
  const project = (st, x, y, z, o, i0 = 0, i1 = 1e9) => {
    let best = 1e9;
    const L = st.line;
    for (let i = Math.max(0, i0), e = Math.min(L.length - 1, i1); i < e; i++) {
      const a = L[i],
        b = L[i + 1],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        dz = b[2] - a[2],
        l2 = dx * dx + dy * dy + dz * dz || 1e-9;
      let t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / l2;
      const tc = clamp(t, 0, 1);
      const ex = x - a[0] - dx * tc,
        ey = y - a[1] - dy * tc,
        ez = z - a[2] - dz * tc,
        d = ex * ex + ey * ey + ez * ez;
      if (d < best) {
        best = d;
        if (!((i === 0 && t < 0) || (i === L.length - 2 && t > 1))) t = tc;
        const l = Math.sqrt(l2);
        o.s = st.acc[i] + t * l;
        o.cx = a[0] + dx * t;
        o.cy = a[1] + dy * t;
        o.cz = a[2] + dz * t;
        o.ax = dx / l;
        o.ay = dy / l;
        o.az = dz / l;
        o.r = mix(st.rad[i], st.rad[i + 1], tc);
        o.i = i;
        o.t = tc;
      }
    }
    return Math.sqrt(best);
  };
  fit();
  const o = {},
    o2 = {};
  let again = false;
  const assign = () => {
    for (let w = 0; w < nw; w++) {
      const x = P[w * 3],
        y = P[w * 3 + 1],
        z = P[w * 3 + 2];
      let best = 1e9,
        bi = 0;
      if (again) {
        bi = SID[w];
        const j = FR[w * 8 + 6] | 0;
        project(stems[bi], x, y, z, o, j - 2, j + 3);
      } else
        for (let k = 0; k < stems.length; k++) {
          const d = project(stems[k], x, y, z, o2) / o2.r;
          if (d < best) {
            best = d;
            bi = k;
            Object.assign(o, o2);
          }
        }
      const st = stems[bi];
      let rx = x - o.cx,
        ry = y - o.cy,
        rz = z - o.cz;
      const r = Math.hypot(rx, ry, rz) || 1e-6;
      rx /= r;
      ry /= r;
      rz /= r;
      SID[w] = bi;
      const f = w * 8;
      FR[f] = o.s;
      FR[f + 1] = Math.atan2(rx * st.v[0] + ry * st.v[1] + rz * st.v[2], rx * st.u[0] + ry * st.u[1] + rz * st.u[2]);
      FR[f + 2] = r;
      FR[f + 3] = rx;
      FR[f + 4] = ry;
      FR[f + 5] = rz;
      FR[f + 6] = o.i + o.t;
      FR[f + 7] = o.r;
      AX[w * 3] = o.ax;
      AX[w * 3 + 1] = o.ay;
      AX[w * 3 + 2] = o.az;
    }
    again = true;
  };
  assign();
  for (let it = 0; it < (lying ? 1 : 3); it++) {
    const acc = stems.map((st) => new Float32Array(st.line.length * 5));
    for (let w = 0; w < nw; w++) {
      if (WM[w] !== 0) continue;
      const f = w * 8,
        st = stems[SID[w]],
        j = Math.round(FR[f + 6]);
      if (FR[f + 2] > FR[f + 7] * 2.2) continue;
      const A = acc[SID[w]],
        r = FR[f + 2];
      A[j * 5] += FR[f + 3] * r;
      A[j * 5 + 1] += FR[f + 4] * r;
      A[j * 5 + 2] += FR[f + 5] * r;
      A[j * 5 + 3] += r;
      A[j * 5 + 4]++;
    }
    stems.forEach((st, k) => {
      const A = acc[k],
        n = st.line.length;
      let lastD = null;
      const D = [];
      for (let j = 0; j < n; j++) {
        let s = [0, 0, 0, 0, 0];
        for (let e = -1; e <= 1; e++) {
          const jj = j + e;
          if (jj < 0 || jj >= n) continue;
          for (let c = 0; c < 5; c++) s[c] += A[jj * 5 + c];
        }
        D.push(s[4] > 20 ? s.map((v) => v / s[4]) : null);
      }
      for (let j = 0; j < n; j++) {
        let d = D[j];
        if (!d) {
          for (let e = 1; e < n && !d; e++) d = D[j - e] || D[j + e];
        }
        if (!d) continue;
        lastD = d;
        const g = lying ? 0.5 : 0.9;
        for (let c = 0; c < 3; c++) st.line[j][c] += d[c] * g;
        if (!lying) st.rad[j] = mix(st.rad[j], d[3], 0.7);
      }
    });
    fit();
    assign();
  }
  let Q = P;
  if (dead) {
    const isS = (w) => WM[w] === 2 && !open[w];
    for (let i = 0; i < 3; i++) {
      const A = smooth(Q, 3, 2, isS);
      const Bq = smooth(A, 3, 2, isS);
      const C = new Float32Array(Q.length);
      for (let k = 0; k < Q.length; k++) C[k] = A[k] + (A[k] - Bq[k]) * 1.05;
      Q = C;
    }
  }
  const SN = norm(smooth(N.slice(), 3, dead ? 4 : 3));
  const MK = new Float32Array(nw * 6);
  for (let w = 0; w < nw; w++) {
    const i = wsrc[w],
      m = WM[w],
      f = w * 8;
    const onStem = ss(2.0, 1.5, FR[f + 2] / FR[f + 7]);
    if (m === 0) {
      if (dead) {
        MK[w * 6] = B[i * VS + 28] / 255;
        MK[w * 6 + 1] = B[i * VS + 29] / 255;
      } else {
        const lead = sat((Math.abs(S8[i * VS + 35]) / 127 - 0.2) * 2.5),
          hag = (XB[i * XS + 17] / 255) * 2;
        const old = (B[i * VS + 28] / 255) * ss(0.9, 0.3, hag) * (1 - lead);
        MK[w * 6] = XF[i * 8 + 6] > 400 ? Math.max(B[i * VS + 36] / 255, old) : B[i * VS + 28] / 255;
        MK[w * 6 + 1] = B[i * VS + 29] / 255;
      }
    } else if (m === 1) MK[w * 6 + 1] = 1;
    else if (m === 2) MK[w * 6 + 3] = XB[i * XS + 19] / 255;
    MK[w * 6 + 4] = pin[w] * (m === 2 ? 1 : onStem) * (m <= 2 ? 1 : 0);
    MK[w * 6 + 5] = onStem;
  }
  if (dead) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let w = 0; w < nw; w++)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], P[w * 3 + k]);
        hi[k] = Math.max(hi[k], P[w * 3 + k]);
      }
    const cs = Math.max(0.03, Math.cbrt(((hi[0] - lo[0] + 0.1) * (hi[1] - lo[1] + 0.1) * (hi[2] - lo[2] + 0.1)) / 4e6)),
      ic = 1 / cs;
    const gx = Math.ceil((hi[0] - lo[0]) * ic) + 1,
      gy = Math.ceil((hi[1] - lo[1]) * ic) + 1,
      gz = Math.ceil((hi[2] - lo[2]) * ic) + 1,
      grid = new Uint8Array(gx * gy * gz);
    const key = (x, y, z) => {
      const i = Math.floor((x - lo[0]) * ic),
        j = Math.floor((y - lo[1]) * ic),
        k = Math.floor((z - lo[2]) * ic);
      return i < 0 || j < 0 || k < 0 || i >= gx || j >= gy || k >= gz ? -1 : (j * gz + k) * gx + i;
    };
    const mark = (x, y, z, v) => {
      const k = key(x, y, z);
      if (k >= 0) grid[k] |= v;
    };
    for (let t = 0; t < I.length; t += 3) {
      const a = wid[I[t]],
        b = wid[I[t + 1]],
        c = wid[I[t + 2]],
        m = WM[a];
      if (m > 2) continue;
      const v = m === 2 ? 1 : 2;
      for (let s = 0; s < 4; s++) {
        const u = s === 0 ? 1 : s === 3 ? 0.34 : 0,
          vv = s === 1 ? 1 : s === 3 ? 0.33 : 0,
          ww = 1 - u - vv;
        mark(
          P[a * 3] * u + P[b * 3] * vv + P[c * 3] * ww,
          P[a * 3 + 1] * u + P[b * 3 + 1] * vv + P[c * 3 + 1] * ww,
          P[a * 3 + 2] * u + P[b * 3 + 2] * vv + P[c * 3 + 2] * ww,
          v,
        );
      }
    }
    const hit = (x, y, z) => {
      const k = key(x, y, z);
      return k < 0 ? 0 : grid[k];
    };
    for (let w = 0; w < nw; w++) {
      const x = P[w * 3],
        y = P[w * 3 + 1],
        z = P[w * 3 + 2],
        f = w * 8;
      if (WM[w] <= 1) {
        let c = 0;
        for (let d = 0.0; d <= 0.3; d += 0.025)
          if (hit(x + FR[f + 3] * d, y + FR[f + 4] * d, z + FR[f + 5] * d) & 1) {
            c = 1;
            break;
          }
        if (!c)
          for (let d = 0.02; d <= 0.12; d += 0.025)
            if (hit(x, y + d, z) & 1) {
              c = 0.6;
              break;
            }
        MK[w * 6 + 2] = c;
      } else if (WM[w] === 2) {
        let dmin = 0.2;
        for (let d = 0; d < 0.2; d += 0.02)
          if (hit(x - FR[f + 3] * d, y - FR[f + 4] * d, z - FR[f + 5] * d) & 2 || hit(x, y - d, z) & 2) {
            dmin = d;
            break;
          }
        MK[w * 6 + 2] = dmin / 0.2;
      }
    }
  }
  const MS = smooth(MK, 6, 2);
  for (let w = 0; w < nw; w++) {
    MS[w * 6 + 4] = Math.min(MK[w * 6 + 4], MS[w * 6 + 4] * 1.0 + (MK[w * 6 + 4] > 0 ? 0 : 0));
    if (pin[w] === 0) MS[w * 6 + 4] = 0;
  }
  let LIP = null;
  if (lying) {
    LIP = stems.map((st, k) => {
      const ds = 0.04,
        s0 = -0.5,
        n = Math.ceil((st.len + 1) / ds) + 1,
        A = new Float32Array(n * 2 * 4),
        top = new Float32Array(n).fill(-9);
      for (let i = 0; i < n * 2; i++) A[i * 4] = -9;
      for (let w = 0; w < nw; w++) {
        if (WM[w] !== 2 || SID[w] !== k) continue;
        const f = w * 8,
          i = Math.round((FR[f] - s0) / ds);
        if (i < 0 || i >= n) continue;
        const r = FR[f + 2],
          x = Math.sin(FR[f + 1]) * r,
          y = Math.cos(FR[f + 1]) * r;
        if (y < -0.05) continue;
        if (y > top[i]) top[i] = y;
        const o = (i * 2 + (x > 0 ? 1 : 0)) * 4,
          ax = Math.abs(x);
        if (ax > A[o]) {
          A[o] = ax;
          A[o + 1] = y;
          A[o + 2] = FR[f + 7];
        }
      }
      const out = new Float32Array(n * 8);
      for (let i = 0; i < n; i++)
        for (let sd = 0; sd < 2; sd++) {
          let sx = 0,
            sy = 0,
            sr = 0,
            st_ = 0,
            c = 0;
          for (let e = -3; e <= 3; e++) {
            const j = i + e;
            if (j < 0 || j >= n) continue;
            const o = (j * 2 + sd) * 4;
            if (A[o] < -1) continue;
            sx += A[o];
            sy += A[o + 1];
            sr += A[o + 2];
            st_ += top[j];
            c++;
          }
          const o = (i * 2 + sd) * 4;
          if ((c && A[o] > -1) || c > 3) {
            out[o] = sx / c;
            out[o + 1] = sy / c;
            out[o + 2] = sr / c;
            out[o + 3] = st_ / c;
          }
        }
      return { ds, s0, n, A: out };
    });
  }
  const UV = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    UV[i * 4] = F[i * 10 + 4];
    UV[i * 4 + 1] = F[i * 10 + 5];
    UV[i * 4 + 2] = XF[i * 8 + 6];
    UV[i * 4 + 3] = XF[i * 8 + 7];
  }
  relaxUV(UV, I, F, mat, nv);
  const TS = 0.6,
    tiles = [],
    tmap = new Map(),
    tof = new Int32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = wid[I[t * 3]] * 3,
      b = wid[I[t * 3 + 1]] * 3,
      c = wid[I[t * 3 + 2]] * 3;
    const x = (P[a] + P[b] + P[c]) / 3,
      y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
      z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    const k = Math.floor(x / TS) + ',' + Math.floor(y / TS) + ',' + Math.floor(z / TS);
    let id = tmap.get(k);
    if (id === undefined) {
      id = tiles.length;
      tmap.set(k, id);
      tiles.push({ id, tris: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], area: 0 });
    }
    const T = tiles[id];
    T.tris.push(t);
    tof[t] = id;
    for (const v of [a, b, c])
      for (let j = 0; j < 3; j++) {
        if (P[v + j] < T.lo[j]) T.lo[j] = P[v + j];
        if (P[v + j] > T.hi[j]) T.hi[j] = P[v + j];
      }
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    T.area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  const etile = new KMap(nt * 2),
    seam = new Uint8Array(nt * 3);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const e = EK(wid[I[t * 3 + k]], wid[I[t * 3 + ((k + 1) % 3)]]),
        p = etile.get(e);
      if (p === undefined) etile.set(e, t * 3 + k);
      else if (tof[(p / 3) | 0] !== tof[t]) {
        seam[p] = 1;
        seam[t * 3 + k] = 1;
      }
    }
  for (const T of tiles) {
    T.c = T.lo.map((v, j) => (v + T.hi[j]) / 2);
    T.r = Math.hypot(T.hi[0] - T.lo[0], T.hi[1] - T.lo[1], T.hi[2] - T.lo[2]) / 2;
    T.tris = Uint32Array.from(T.tris);
  }
  const keepBark = lying && !src.bared;
  return {
    src,
    dead,
    lying,
    keepBark,
    F,
    B,
    S8,
    XF,
    XB,
    XI,
    nv,
    I,
    rest: Uint32Array.from(rest),
    mat,
    wid,
    wsrc: Int32Array.from(wsrc),
    nw,
    P,
    Q,
    N,
    SN,
    WM,
    FR,
    AX,
    SID,
    MS,
    UV,
    stems,
    tiles,
    seam,
    open,
    project,
    LIP,
  };
}

function relaxUV(UV, I, F, mat, nv) {
  const U0 = UV.slice();
  const J = new Float32Array(nv * 12),
    W = new Float32Array(nv);
  const list = [];
  for (let t = 0; t < I.length; t += 3) if (mat[I[t]] <= 1) list.push(t);
  const T = Int32Array.from(list);
  for (let pass = 0; pass < 1; pass++) {
    J.fill(0);
    W.fill(0);
    for (const t of T) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2];
      const e1 = [F[b * 10] - F[a * 10], F[b * 10 + 1] - F[a * 10 + 1], F[b * 10 + 2] - F[a * 10 + 2]],
        e2 = [F[c * 10] - F[a * 10], F[c * 10 + 1] - F[a * 10 + 1], F[c * 10 + 2] - F[a * 10 + 2]];
      const d11 = e1[0] ** 2 + e1[1] ** 2 + e1[2] ** 2,
        d12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2],
        d22 = e2[0] ** 2 + e2[1] ** 2 + e2[2] ** 2,
        det = d11 * d22 - d12 * d12;
      if (det < 1e-14) continue;
      const ar = Math.sqrt(det);
      const g1 = e1.map((v, k) => (v * d22 - e2[k] * d12) / det),
        g2 = e2.map((v, k) => (v * d11 - e1[k] * d12) / det);
      for (let ch = 0; ch < 4; ch++) {
        const u1 = UV[b * 4 + ch] - UV[a * 4 + ch],
          u2 = UV[c * 4 + ch] - UV[a * 4 + ch];
        for (let k = 0; k < 3; k++) {
          const g = clamp(g1[k] * u1 + g2[k] * u2, -6, 6) * ar;
          J[a * 12 + ch * 3 + k] += g;
          J[b * 12 + ch * 3 + k] += g;
          J[c * 12 + ch * 3 + k] += g;
        }
      }
      W[a] += ar;
      W[b] += ar;
      W[c] += ar;
    }
    for (let i = 0; i < nv; i++) if (W[i] > 0) for (let k = 0; k < 12; k++) J[i * 12 + k] /= W[i];
    const acc = new Float32Array(nv * 12),
      cnt = new Float32Array(nv);
    for (let s = 0; s < 2; s++) {
      acc.set(J);
      cnt.fill(1);
      for (const t of T)
        for (let k = 0; k < 3; k++) {
          const a = I[t + k],
            b = I[t + ((k + 1) % 3)];
          cnt[a]++;
          for (let j = 0; j < 12; j++) acc[a * 12 + j] += J[b * 12 + j];
        }
      for (let i = 0; i < nv; i++) if (W[i] > 0) for (let j = 0; j < 12; j++) J[i * 12 + j] = acc[i * 12 + j] / cnt[i];
    }
    const A = new Float64Array(nv * 4);
    for (let s = 0; s < 4; s++) {
      A.fill(0);
      cnt.fill(0);
      for (const t of T)
        for (let k = 0; k < 3; k++) {
          const a = I[t + k],
            b = I[t + ((k + 1) % 3)];
          const dx = F[a * 10] - F[b * 10],
            dy = F[a * 10 + 1] - F[b * 10 + 1],
            dz = F[a * 10 + 2] - F[b * 10 + 2];
          cnt[a]++;
          for (let ch = 0; ch < 4; ch++) {
            const j = a * 12 + ch * 3;
            A[a * 4 + ch] += UV[b * 4 + ch] + J[j] * dx + J[j + 1] * dy + J[j + 2] * dz;
          }
        }
      for (let i = 0; i < nv; i++)
        if (cnt[i])
          for (let ch = 0; ch < 4; ch++) {
            const o = i * 4 + ch,
              lim = 0.006;
            UV[o] = clamp(mix(A[o] / cnt[i], U0[o], 0.08), U0[o] - lim, U0[o] + lim);
          }
    }
  }
}
