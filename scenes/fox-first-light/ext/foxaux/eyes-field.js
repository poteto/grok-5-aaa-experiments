export function field(half, n = 96) {
  const c = (2 * half) / n,
    H = new Float32Array(n * n).fill(NaN);
  const F = { half, n, c, H };
  F.cx = (i) => -half + (i + 0.5) * c;
  F.at = (x, y, A = H) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x + half) / c - 0.5)),
      fy = Math.min(n - 1.001, Math.max(0, (y + half) / c - 0.5));
    const i = fx | 0,
      j = fy | 0,
      u = fx - i,
      v = fy - j,
      o = j * n + i;
    return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + n] * (1 - u) + A[o + n + 1] * u) * v;
  };
  return F;
}

export function splat(F, p, q, r, A = F.H) {
  const { half, n, c } = F;
  const x0 = Math.max(0, Math.floor((Math.min(p[0], q[0], r[0]) + half) / c)),
    x1 = Math.min(n - 1, Math.ceil((Math.max(p[0], q[0], r[0]) + half) / c));
  const y0 = Math.max(0, Math.floor((Math.min(p[1], q[1], r[1]) + half) / c)),
    y1 = Math.min(n - 1, Math.ceil((Math.max(p[1], q[1], r[1]) + half) / c));
  const ar = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (Math.abs(ar) < 1e-14) return;
  for (let j = y0; j <= y1; j++)
    for (let i = x0; i <= x1; i++) {
      const x = F.cx(i),
        y = F.cx(j);
      const w1 = ((x - p[0]) * (r[1] - p[1]) - (y - p[1]) * (r[0] - p[0])) / ar,
        w2 = ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / ar,
        w0 = 1 - w1 - w2;
      if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
      const h = p[2] * w0 + q[2] * w1 + r[2] * w2,
        o = j * n + i;
      if (!(A[o] >= h)) A[o] = h;
    }
}

export function quadric(S, k) {
  const A = Array.from({ length: 6 }, () => new Float64Array(7));
  for (const [x0, y0, h, w] of S) {
    const x = x0 / k,
      y = y0 / k,
      b = [1, x, y, x * x, x * y, y * y];
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) A[i][j] += w * b[i] * b[j];
      A[i][6] += (w * b[i] * h) / k;
    }
  }
  const tr = A[0][0] || 1;
  for (let i = 3; i < 6; i++) A[i][i] += tr * 0.02;
  A[1][1] += tr * 1e-3;
  A[2][2] += tr * 1e-3;
  for (let i = 0; i < 6; i++) {
    let p = i;
    for (let j = i + 1; j < 6; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]];
    const d = A[i][i] || 1e-12;
    for (let j = i; j < 7; j++) A[i][j] /= d;
    for (let r = 0; r < 6; r++)
      if (r !== i) {
        const f = A[r][i];
        for (let j = i; j < 7; j++) A[r][j] -= f * A[i][j];
      }
  }
  const c = A.map((r) => r[6]);
  c[3] = Math.min(0.1, Math.max(-0.6, c[3]));
  c[5] = Math.min(0.1, Math.max(-0.6, c[5]));
  c[4] = Math.min(0.4, Math.max(-0.4, c[4]));
  const f = (x0, y0) => {
    const x = x0 / k,
      y = y0 / k;
    return k * (c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y);
  };
  f.c = c;
  return f;
}

export function diffuse(A, fix, n, iters = 60) {
  const free = [];
  for (let o = 0; o < n * n; o++) if (!fix[o]) free.push(o);
  for (let it = 0; it < iters; it++)
    for (const o of free) {
      const i = o % n,
        j = (o / n) | 0;
      let s = 0,
        c = 0;
      if (i > 0) {
        s += A[o - 1];
        c++;
      }
      if (i < n - 1) {
        s += A[o + 1];
        c++;
      }
      if (j > 0) {
        s += A[o - n];
        c++;
      }
      if (j < n - 1) {
        s += A[o + n];
        c++;
      }
      A[o] += 1.6 * (s / c - A[o]);
    }
  return A;
}

export function blur(A, n, it = 1) {
  let a = A.slice(),
    b = new Float32Array(a.length);
  for (let k = 0; k < it; k++) {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = j * n + i;
        b[o] =
          (0.25 * a[o] * 2) / 2 +
          0.25 * a[o] +
          0.125 * a[i > 0 ? o - 1 : o] +
          0.125 * a[i < n - 1 ? o + 1 : o] +
          0.125 * a[j > 0 ? o - n : o] +
          0.125 * a[j < n - 1 ? o + n : o];
      }
    [a, b] = [b, a];
  }
  return a;
}

export function plane(S) {
  let sw = 0,
    sx = 0,
    sy = 0,
    sh = 0;
  for (const [x, y, h, w] of S) {
    sw += w;
    sx += w * x;
    sy += w * y;
    sh += w * h;
  }
  if (sw <= 0) return [0, 0, 0];
  sx /= sw;
  sy /= sw;
  sh /= sw;
  let xx = 0,
    xy = 0,
    yy = 0,
    xh = 0,
    yh = 0;
  for (const [x, y, h, w] of S) {
    const a = x - sx,
      b = y - sy,
      c = h - sh;
    xx += w * a * a;
    xy += w * a * b;
    yy += w * b * b;
    xh += w * a * c;
    yh += w * b * c;
  }
  const det = xx * yy - xy * xy || 1e-20,
    c1 = (xh * yy - yh * xy) / det,
    c2 = (yh * xx - xh * xy) / det;
  return [sh - c1 * sx - c2 * sy, c1, c2];
}

export function soften(A, n, rad) {
  let a = A.slice(),
    b = new Float32Array(a.length);
  const R = Math.max(1, Math.round(rad));
  for (let it = 0; it < 3; it++)
    for (const st of [1, n]) {
      for (let l = 0; l < n; l++) {
        const o0 = st === 1 ? l * n : l;
        let s = 0;
        const g = (i) => a[o0 + st * (i < 0 ? 0 : i >= n ? n - 1 : i)];
        for (let i = -R; i <= R; i++) s += g(i);
        for (let i = 0; i < n; i++) {
          b[o0 + st * i] = s / (2 * R + 1);
          s += g(i + R + 1) - g(i - R);
        }
      }
      [a, b] = [b, a];
    }
  return a;
}
