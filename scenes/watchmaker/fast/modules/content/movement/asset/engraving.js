const { min, max, abs, sin, cos, atan2, sqrt, PI, floor, ceil, round, pow } = Math;
const b0 = (a, b) => sqrt(a * a + b * b);
const v1 = PI * 2;
const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const o0 = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => {
  const t = cl((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const A0 = 0.25;
function l3(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function fill(m, w, h, x0, y0, c, poly, s3) {
  const n = poly.length;
  const xs = [];
  for (let j = 0; j < h; j++) {
    const y = y0 + (j + 0.5) * c;
    xs.length = 0;
    for (let i = 0, k = n - 1; i < n; k = i++) {
      const a = poly[k],
        b = poly[i];
      if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const s = max(0, ceil((xs[i] - x0) / c - 0.5)),
        e = min(w, ceil((xs[i + 1] - x0) / c - 0.5));
      if (e > s) m.fill(s3, j * w + s, j * w + e);
    }
  }
}
function t3(f, w, h) {
  const n = max(w, h),
    v = new Int32Array(n),
    z = new Float64Array(n + 1),
    g = new Float64Array(n),
    d = new Float64Array(n);
  const A2 = (len) => {
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < len; q++) {
      let s;
      do {
        const p = v[k];
        s = (g[q] + q * q - g[p] - p * p) / (2 * q - 2 * p);
      } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      d[q] = (q - p) * (q - p) + g[p];
    }
  };
  for (let i = 0; i < w; i++) {
    for (let j = 0; j < h; j++) g[j] = f[j * w + i];
    A2(h);
    for (let j = 0; j < h; j++) f[j * w + i] = d[j];
  }
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) g[i] = f[j * w + i];
    A2(w);
    for (let i = 0; i < w; i++) f[j * w + i] = sqrt(d[i]);
  }
  return f;
}
function m3(ax, ay, bx, by, cx, cy, dx, dy, step = 0.06) {
  const L = b0(bx - ax, by - ay) + b0(cx - bx, cy - by) + b0(dx - cx, dy - cy);
  const n = max(4, ceil(L / step)),
    o = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t,
      a = u * u * u,
      b = 3 * u * u * t,
      c = 3 * u * t * t,
      d = t * t * t;
    o.push(a * ax + b * bx + c * cx + d * dx, a * ay + b * by + c * cy + d * dy);
  }
  return o;
}
function J0(p, step = 0.05) {
  const n = p.length / 2,
    o = [];
  if (n < 3) return d0(p, step);
  const G = (i, c) => (i < 0 ? 2 * p[c] - p[2 + c] : i >= n ? 2 * p[2 * n - 2 + c] - p[2 * n - 4 + c] : p[2 * i + c]);
  for (let i = 0; i < n - 1; i++) {
    const m = max(3, ceil(b0(G(i + 1, 0) - G(i, 0), G(i + 1, 1) - G(i, 1)) / step));
    for (let k = i ? 1 : 0; k <= m; k++)
      for (let q = 0; q < 2; q++) {
        const t = k / m,
          a = G(i - 1, q),
          b = G(i, q),
          c = G(i + 1, q),
          d = G(i + 2, q);
        o.push(0.5 * (2 * b + t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * b - a - 3 * c + d)))));
      }
  }
  return o;
}
function z1(p) {
  let L = 0;
  for (let i = 2; i < p.length; i += 2) L += b0(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return L;
}
function d0(p, step) {
  if (p.length < 4) return p.slice();
  const L = z1(p);
  if (L <= 1e-9) return p.slice(0, 4);
  const n = max(1, ceil(L / step)),
    d = L / n,
    o = [p[0], p[1]];
  let i = 2,
    acc = 0;
  for (let k = 1; k < n; k++) {
    const t = k * d;
    let sl;
    while (i < p.length - 2 && acc + (sl = b0(p[i] - p[i - 2], p[i + 1] - p[i - 1])) < t) {
      acc += sl;
      i += 2;
    }
    sl = b0(p[i] - p[i - 2], p[i + 1] - p[i - 1]) || 1e-9;
    const u = cl((t - acc) / sl);
    o.push(o0(p[i - 2], p[i], u), o0(p[i - 1], p[i + 1], u));
  }
  o.push(p[p.length - 2], p[p.length - 1]);
  return o;
}
function h0(X0) {
  const M1 = [0];
  for (let i = 2; i < X0.length; i += 2) M1.push(M1[M1.length - 1] + b0(X0[i] - X0[i - 2], X0[i + 1] - X0[i - 1]));
  const len = M1[M1.length - 1];
  return {
    len,
    at(s) {
      let lo = 0,
        hi = max(0, M1.length - 2);
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (M1[m] <= s) lo = m;
        else hi = m - 1;
      }
      const i = lo * 2,
        sl = M1[lo + 1] - M1[lo] || 1e-9;
      const dx = (X0[i + 2] - X0[i]) / sl,
        dy = (X0[i + 3] - X0[i + 1]) / sl,
        u = s - M1[lo];
      return [X0[i] + dx * u, X0[i + 1] + dy * u, dx, dy];
    },
  };
}
function e2(W, H, x0, y0, ppm) {
  const N = W * H,
    px = 1 / ppm;
  const cut = new Float32Array(N),
    body = new Float32Array(N);
  let l1 = null;
  function B2(ax, ay, bx, by, ra, rb, da, db, gilt, e0) {
    ax = (ax - x0) * ppm - 0.5;
    bx = (bx - x0) * ppm - 0.5;
    ay = (ay - y0) * ppm - 0.5;
    by = (by - y0) * ppm - 0.5;
    ra *= ppm;
    rb *= ppm;
    const mr = 0.75;
    if (ra < mr) {
      da *= max(0, ra) / mr;
      ra = mr;
    }
    if (rb < mr) {
      db *= max(0, rb) / mr;
      rb = mr;
    }
    if (da <= 0.003 && db <= 0.003) return;
    const R = max(ra, rb) + 0.8;
    const i0 = max(0, floor(min(ax, bx) - R)),
      i1 = min(W - 1, ceil(max(ax, bx) + R));
    const j0 = max(0, floor(min(ay, by) - R)),
      j1 = min(H - 1, ceil(max(ay, by) + R));
    const ex = bx - ax,
      ey = by - ay,
      l2 = ex * ex + ey * ey,
      inv = l2 > 1e-9 ? 1 / l2 : 0;
    if (gilt && !l1) l1 = new Float32Array(N);
    const G = gilt ? l1 : null;
    for (let j = j0; j <= j1; j++) {
      const qy = j - ay;
      for (let i = i0, k = j * W + i0; i <= i1; i++, k++) {
        const qx = i - ax;
        let t = (qx * ex + qy * ey) * inv;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = qx - ex * t,
          dy = qy - ey * t,
          r = ra + (rb - ra) * t,
          rr = r + 0.6;
        const d2 = dx * dx + dy * dy;
        if (d2 > rr * rr) continue;
        const dist = sqrt(d2),
          dep = da + (db - da) * t;
        let u = 1 - dist / (r + 0.5);
        if (u <= 0) continue;
        let v = e0 ? dep * (u > 0.55 ? 1 : u / 0.55) : dep * (u * (1.25 - 0.25 * u));
        if (v > cut[k]) cut[k] = v;
        if (G) {
          const c = cl(r + 0.5 - dist);
          if (c > G[k]) G[k] = c;
        }
      }
    }
  }
  function stroke(p, wf, dep, gilt, e0) {
    const n = p.length / 2;
    if (n < 2) return;
    const f = typeof wf === 'number' ? () => wf : wf;
    const dd = (r) => dep ?? cl(0.35 + r * 9);
    let ra = f(0),
      da = dd(ra);
    for (let i = 1; i < n; i++) {
      const rb = f(i / (n - 1)),
        db = dd(rb);
      B2(p[2 * i - 2], p[2 * i - 1], p[2 * i], p[2 * i + 1], ra, rb, da, db, gilt, e0);
      ra = rb;
      da = db;
    }
  }
  function strokeA(p, w, gilt, A1 = 1, e0) {
    const n = p.length / 2;
    for (let i = 1; i < n; i++) {
      const a = w[i - 1],
        b = w[i];
      B2(
        p[2 * i - 2],
        p[2 * i - 1],
        p[2 * i],
        p[2 * i + 1],
        a,
        b,
        min(1, (0.4 + a * 8) * A1),
        min(1, (0.4 + b * 8) * A1),
        gilt,
        e0,
      );
    }
  }
  const z2 = new Float32Array(N);
  const v0 = [];
  function strip(p, wl, wr, rim = 0) {
    const n = p.length / 2,
      rp = max(2, rim * ppm);
    for (let s = 1; s < n; s++) {
      const ax = (p[2 * s - 2] - x0) * ppm - 0.5,
        ay = (p[2 * s - 1] - y0) * ppm - 0.5;
      const bx = (p[2 * s] - x0) * ppm - 0.5,
        by = (p[2 * s + 1] - y0) * ppm - 0.5;
      const la = wl[s - 1] * ppm,
        lb = wl[s] * ppm,
        ra = wr[s - 1] * ppm,
        rb = wr[s] * ppm;
      const R = max(la, lb, ra, rb) + 1;
      const i0 = max(0, floor(min(ax, bx) - R)),
        i1 = min(W - 1, ceil(max(ax, bx) + R));
      const j0 = max(0, floor(min(ay, by) - R)),
        j1 = min(H - 1, ceil(max(ay, by) + R));
      const ex = bx - ax,
        ey = by - ay,
        l2 = ex * ex + ey * ey || 1e-9;
      for (let j = j0; j <= j1; j++)
        for (let i = i0, k = j * W + i0; i <= i1; i++, k++) {
          if (rim ? z2[k] > rp * 2 : body[k] >= 1) continue;
          const qx = i - ax,
            qy = j - ay;
          let t = (qx * ex + qy * ey) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = qx - ex * t,
            dy = qy - ey * t;
          const r = ex * qy - ey * qx > 0 ? la + (lb - la) * t : ra + (rb - ra) * t;
          const d2 = dx * dx + dy * dy;
          if (d2 > (r + 0.8) * (r + 0.8) || r <= 0.01) continue;
          const d = r - sqrt(d2);
          if (rim) {
            const v = d + 1;
            if (v > z2[k]) {
              if (!z2[k]) v0.push(k);
              z2[k] = v;
            }
          } else {
            const c = cl(d * 0.8 + 0.5);
            if (c > body[k]) body[k] = c;
          }
        }
    }
    for (let q = 0; q < v0.length; q++) {
      const k = v0[q],
        d = z2[k] - 1,
        old = body[k];
      z2[k] = 0;
      const c = cl(d * 0.8 + 0.5);
      if (old > 0.3) {
        cut[k] = max(cut[k] * (1 - c), 0.62 * old * max(0, 1 - abs(d - rp * 0.3) / (rp * 0.8)));
      }
      if (c > old) body[k] = c;
    }
    v0.length = 0;
  }
  return { cut, body, stroke, strokeA, strip, gilt: () => l1 };
}
const g2 = {
  A: '54|H 6 0 26 60;T 27.5 57 47 0;H 25.5 60 29.5 59;F 13 40 19;F 0 15 0;F 39 54 0',
  B: '48|I 10 0 60 3;D 10 20 31 60 18;D 10 22 0 31 20',
  C: '52|O 30 30 24 30 50 318;W 45 60 45 44',
  D: '56|I 10 0 60 3;D 10 22 0 60 28',
  E: '46|I 10 0 60 3;F 10 40 60;W 40 60 40 46;F 10 32 31;V 32 24 38;F 10 42 0;W 42 0 42 16',
  F: '44|I 10 0 60 3;F 10 41 60;W 41 60 41 46;F 10 33 30;V 33 23 37',
  G: '56|O 30 30 24 30 50 318;W 45 60 45 44;T 47 25 47 9;F 39 55 26',
  H: '58|I 10 0 60 3;I 48 0 60 3;F 10 48 31',
  I: '26|I 13 0 60 3',
  J: '32|I 23 16 60 2;O 13 17 10 17 0 -160 22;B 4.5 12 9',
  K: '54|I 10 0 60 3;H 12 25 44 60;T 21 34 46 0;F 37 52 60;F 38 54 0',
  L: '44|I 10 0 60 3;F 10 42 0;W 42 0 42 17',
  M: '68|H 10 0 10 60;T 11 60 34 0;H 34 0 56 60;T 57 60 57 0;F 2 18 0;F 2 12 60;F 49 66 0;F 56 66 60',
  N: '56|H 10 0 10 58;T 11 60 46 0;H 46 0 46 60;F 2 19 0;F 1 11 60;F 38 54 60',
  O: '58|O 29 30 23.5 30 0 360',
  P: '47|I 10 0 60 3;D 10 22 28 60 20',
  Q: '58|O 29 30 23.5 30 0 360;C 24 28 4 36 -2 46 -8 58 -8',
  R: '52|I 10 0 60 3;D 10 22 30 60 20;T 25 30 45 0;F 39 52 0',
  S: '44|C 27 36 54 30 59 21 60 12 57 8 49 11 40 22 31 33 23 37 13 33 4 24 0 13 2 7 8;W 37 60 37 45;W 6 0 6 15',
  T: '50|I 25 0 60 1;F 3 47 60;W 3 60 3 46;W 47 60 47 46',
  U: '56|T 10 60 10 22;O 28 23 18 23 180 360 24 -20;H 46 22 46 60;F 2 19 60;F 38 54 60',
  V: '54|T 7 60 27 0;H 27 -1 48 60;F 0 16 60;F 40 54 60',
  W: '74|T 7 60 22 0;H 22 0 37 56;T 36 60 52 0;H 52 0 67 60;F 0 16 60;F 29 44 60;F 60 74 60',
  X: '54|T 9 60 45 0;H 9 0 45 60;F 1 18 60;F 37 53 60;F 1 17 0;F 36 53 0',
  Y: '52|T 8 60 26 28;H 44 60 26 28;I 26 0 29 1;F 0 17 60;F 37 52 60',
  Z: '48|F 6 43 60;W 6 60 6 46;T 42 59 7 1;F 5 44 0;W 44 0 44 16',
  0: '44|O 22 30 16 30 0 360 22',
  1: '36|I 20 0 60 1;F 9 31 0;H 20 60 8 51',
  2: '44|C 23 8 47 13 56 22 60 31 56 35 47 32 36 23 25 13 13 7 3;M 7 2 38 2;W 38 0 38 13;B 10 45',
  3: '44|C 20 9 51 14 58 22 60 30 57 33 49 29 40 17 34;C 24 17 34 30 30 36 18 32 6 22 0 12 3 7 10;B 10 50;B 9 12',
  4: '46|M 30 59 4 18;F 4 43 18;I 30 0 60 1;F 21 39 0',
  5: '44|M 12 58 36 58;W 36 60 36 52;H 12 60 11 33;C 23 11 33 21 38 31 34 36 21 32 7 22 0 12 3 7 10;B 9 12',
  6: '44|O 22 18.5 14.5 18.5 0 360 21;C 22 7.5 18 10 38 18 53 28 60 35 55;B 34 53',
  7: '44|M 6 58 39 58;W 6 60 6 47;C 30 39 59 30 42 23 24 21 0',
  8: '44|O 22 46 12.5 14 0 360 17;O 22 16 15 16 0 360 21',
  9: '44|O 22 41.5 14.5 18.5 0 360 21;C 22 36.5 42 34 22 26 7 16 0 9 5;B 10 7',
  '.': '16|B 8 4 11',
  ',': '16|B 8 5 11;H 11 4 10 -5 5 -11',
  '-': '30|M 6 26 24 26',
  '&': '58|K 30 52 1 44 6 34 18 26 30;C 18 27 29 32 37 35 48 32 57 25 60 18 57 16 50 19 41 27 29;C 26 52 28 48 18 40 7 31 1 21 0 12 4 7 14 9 24 20 33;F 44 57 29',
  ':': '14|B 7 8 10;B 7 40 10',
  "'": '12|T 6 62 6 48',
  '/': '30|H 3 -6 27 64',
  '°': '24|O 12 50 8 10 0 360 12',
  _n: '26|O 13 44 9 12 0 360 14;F 3 23 26',
};
const Y0 = {};
function V1(ch) {
  if (Y0[ch]) return Y0[ch];
  const src = g2[ch];
  if (!src) return null;
  const [adv, Y2] = src.split('|'),
    out = [];
  const TH = 4.3,
    HR = 1.75;
  const Q0 = (p, w, C2) => {
    const q = d0(p, 3),
      n = q.length / 2,
      ws = [];
    for (let i = 0; i < n; i++) ws.push(C2 ? o0(HR * 0.7, w, sin((PI * i) / (n - 1)) ** 0.8) : w);
    out.push([q, ws]);
  };
  const I0 = (q, w, ph = 0, Z2) => {
    q = d0(q, 2.5);
    const n = q.length / 2,
      ws = [];
    for (let i = 0; i < n; i++) {
      const a = max(0, i - 1) * 2,
        b = min(n - 1, i + 1) * 2;
      const w1 = atan2(q[b + 1] - q[a + 1], q[b] - q[a]) - ph;
      const s = abs(sin(w1));
      ws.push(Z2 ? w : HR + (w - HR) * s ** 2.2);
    }
    out.push([q, ws]);
  };
  const h2 = (x0, x1, y) => Q0([x0, y, x1, y], HR * 0.95);
  for (const c of Y2.split(';')) {
    const t = c.trim().split(' '),
      o = t[0],
      a = t.slice(1).map(Number);
    if (o === 'I') {
      const [x, y0, y1, f] = a;
      Q0([x, y0, x, y1], TH);
      const sp = 8.5;
      if (f & 1) {
        h2(x - sp, x + sp, y0);
        Q0([x - 5.5, y0 + 1.2, x + 5.5, y0 + 1.2], 1.3);
      }
      if (f & 2) {
        h2(x - sp, x + sp, y1);
        Q0([x - 5.5, y1 - 1.2, x + 5.5, y1 - 1.2], 1.3);
      }
    } else if (o === 'T') Q0(a, TH * 0.95);
    else if (o === 'H') Q0(a, HR);
    else if (o === 'M') Q0(a, 2.8);
    else if (o === 'F') h2(a[0], a[1], a[2]);
    else if (o === 'V') Q0([a[0], a[1], a[0], a[2]], 2.0, 1);
    else if (o === 'W') {
      const q = d0(a, 2.5),
        n = q.length / 2;
      out.push([q, Array.from({ length: n }, (_, i) => o0(3.4, 1.3, i / (n - 1)))]);
    } else if (o === 'K') I0(J0(a.slice(1), 2), a[0] / 8, 0, 1);
    else if (o === 'D') {
      const [xa, xb, y0, y1, rx] = a,
        q = [xa, y1],
        cy = (y0 + y1) / 2,
        ry = (y1 - y0) / 2;
      for (let i = 0; i <= 30; i++) {
        const g = PI / 2 - (i / 30) * PI;
        q.push(xb + rx * cos(g), cy + ry * sin(g));
      }
      q.push(xa, y0);
      I0(q, TH * 1.02);
    } else if (o === 'B') out.push([[a[0], a[1], a[0], a[1] + 0.1], [(a[2] || 9) * 0.55, (a[2] || 9) * 0.55], 1]);
    else if (o === 'C') I0(J0(a.slice(1), 2), (TH * a[0]) / 26);
    else if (o === 'O') {
      const [cx, cy, rx, ry, a0, a1, w = 28, ph = 0] = a,
        q = [],
        n = max(8, ceil(abs(a1 - a0) / 6));
      for (let i = 0; i <= n; i++) {
        const g = (o0(a0, a1, i / n) * PI) / 180;
        q.push(cx + rx * cos(g), cy + ry * sin(g));
      }
      I0(q, (TH * w) / 26, (ph * PI) / 180);
    }
  }
  return (Y0[ch] = { adv: +adv, out });
}
function Z0(str) {
  const gl = [];
  let x = 0;
  const B1 = 7;
  const C1 = [...String(str)];
  for (let i = 0; i < C1.length; i++) {
    let ch = C1[i];
    if (ch === ' ') {
      x += 24;
      continue;
    }
    if ((ch === 'o' || ch === 'º' || ch === '°') && C1[i - 1] === 'N') {
      gl.push({ g: V1('_n'), x: x - 4 });
      x += 26 + B1;
      continue;
    }
    let acc = 0;
    if (!g2[ch]) {
      const d = ch.normalize('NFD');
      ch = d[0].toUpperCase();
      if (d.length > 1) acc = d.charCodeAt(1);
      if (!g2[ch]) {
        x += 24;
        continue;
      }
    }
    const g = V1(ch);
    gl.push({ g, x, acc });
    x += g.adv + B1;
  }
  return { gl, len: max(0, x - B1) };
}
function m1(p) {
  const n = p.length / 2,
    o = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = max(0, i - 1) * 2,
      b = min(n - 1, i + 1) * 2,
      dx = p[b] - p[a],
      dy = p[b + 1] - p[a + 1],
      l = sqrt(dx * dx + dy * dy) || 1;
    o[2 * i] = -dy / l;
    o[2 * i + 1] = dx / l;
  }
  return o;
}
function u0(p, nm, f, i0 = 0, i1 = p.length / 2 - 1) {
  const o = [],
    n = p.length / 2;
  i0 = cl(round(i0), 0, n - 1);
  i1 = cl(round(i1), 0, n - 1);
  for (let i = i0; i <= i1; i++) {
    const d = f(i, (i - i0) / max(1, i1 - i0));
    o.push(p[2 * i] + nm[2 * i] * d, p[2 * i + 1] + nm[2 * i + 1] * d);
  }
  return o;
}
const B0 = (t, a = 0.7) => pow(max(0, sin(PI * cl(t))), a);
const b1 = (t) => B0(0.15 + 0.85 * t, 0.8);
const K0 = (n, f) => Float32Array.from({ length: n }, (_, i) => f(i / max(1, n - 1), i));
const W1 = (fr) => (fr < 0.78 ? o0(0.62, 1.15, sin(((fr / 0.78) * PI) / 2)) : o0(1.15, 0.58, ss(0.78, 1, fr)));
function a3(cv, p, wd, out = 1, b3 = 0.35) {
  const L = z1(p);
  if (L < 0.3) return;
  p = d0(p, 0.04);
  const n = p.length / 2,
    nm = m1(p);
  const S0 = L < 0.75 || wd < 0.13 ? 0 : cl(round(L / max(0.42, wd * 1.7)), 2, 6);
  const O1 = K0(n, (t) => max(wd * pow(max(0, sin(PI * pow(t, 0.8))), 0.8), t < 0.4 ? wd * b3 : 0));
  const T_ = (c) => 0.1 + (c / S0) * 0.82;
  const wo = K0(n, (t, i) => {
    if (!S0) return O1[i];
    const c = ((t - 0.1) / 0.82) * S0;
    return O1[i] * o0(1, W1(c - floor(c)), ss(0.08, 0.25, t) * (1 - ss(0.82, 0.93, t)));
  });
  const wi = O1.map((b) => b * (S0 ? 0.7 : 0.9)),
    rim = wd > 0.2 ? 0.028 : 0;
  cv.strip(p, out > 0 ? wo : wi, out > 0 ? wi : wo, rim);
  const I = (t) => cl(round(t * (n - 1)), 0, n - 1);
  const c1 = (t0, t1, f, sd, w, pr = b1, dep) => {
    const i0 = I(t0),
      i1 = I(t1);
    if (i1 - i0 > 1)
      cv.stroke(
        u0(p, nm, (i, u) => sd * f(i, u), i0, i1),
        (u) => w * pr(u),
        dep,
      );
  };
  c1(0, 0.9, () => 0, 1, cl(wd * 0.17, 0.022, 0.06));
  for (let k = 0; k < S0; k++) {
    const u3 = T_(k + 0.74),
      tn = T_(k + 0.93);
    c1(max(0.03, T_(k - 0.35)), u3, (i, u) => 0.02 + wo[i] * 0.82 * pow(u, 1.1), out, cl(wd * 0.1, 0.02, 0.034));
    if (tn < 0.83)
      c1(
        T_(k + 0.45),
        tn,
        (i, u) => o0(O1[i] * 0.4, wo[I(tn)] + 0.01, (u * u + u) / 2),
        out,
        0.03,
        (u) => u,
      );
    if (wd > 0.24) c1(T_(k + 0.05), T_(k + 0.5), (i, u) => wo[i] * o0(0.35, 0.78, u), out, 0.02, undefined, 0.5);
    if (wd > 0.36) c1(T_(k + 0.3), T_(k + 0.72), (i, u) => wo[i] * o0(0.2, 0.45, u), out, 0.02, undefined, 0.45);
  }
  if (wd > 0.24)
    for (let k = 0; k < 4; k++) {
      const t0 = 0.12 + k * 0.14;
      c1(
        t0,
        t0 + 0.24,
        (i, u) => wi[i] * o0(0.9, 0.3 + 0.1 * (k % 2), u),
        -out,
        0.023,
        (u) => 1 - 0.8 * u,
        0.55,
      );
    }
  else if (wd > 0.12) c1(0.1, 0.72, (i, u) => wi[i] * o0(0.7, 0.3, u), -out, 0.024);
}
const R0 = 0.84,
  P1 = (r) => cl(r * 0.19, 0.07, 0.34);
function D2(v) {
  v.T = cl(1.0 + v.r * 0.36, 1.15, 1.7);
  v.eye = max(0.1, v.r * 0.22);
  return v;
}
function C0(v, th) {
  const u = cl(th / (v.T * v1)),
    r0 = v.r * R0;
  return v.eye + (r0 - v.eye) * (1 - u) * (1 - 0.25 * u);
}
function D1(v, th, dr = 0) {
  const rr = C0(v, th) + dr,
    g = v.a + v.dir * th;
  return [v.x + rr * cos(g), v.y + rr * sin(g)];
}
function E1(v, c3) {
  const tot = min(v.T, c3 || v.T) * v1,
    n = max(16, ceil((tot * v.r * 0.6) / 0.05)),
    o = [];
  for (let i = 0; i <= n; i++) o.push(...D1(v, (tot * i) / n));
  return o;
}
function i2(cv, v) {
  const { x, y, r, dir } = v,
    tot = v.T * v1,
    w0 = P1(r),
    n = max(24, ceil((tot * r * 0.6) / 0.045));
  const d3 = C0(v, 0) - C0(v, v1);
  const E2 = (th) => {
    const rr = C0(v, th);
    const e = min(d3, rr * 1.05),
      g = o0(rr - C0(v, th + v1), e, ss(tot - v1 - 1.5, tot - v1 + 0.5, th));
    return max(0.035, min(w0 * (1 - (0.45 * th) / tot), g * 0.46));
  };
  const j2 = (th) => {
    const g = C0(v, max(0, th - v1)) - C0(v, max(v1, th));
    return max(
      0.035,
      min(w0 * 0.85 * (1 - (0.4 * th) / tot), max(r * 0.12, g * 0.42) * o0(1.15, 1, ss(v1 - 1, v1 + 0.5, th))),
    );
  };
  const X2 = r > 0.8 ? round(2.5 + r) : 0,
    lobEnd = 2.9;
  const P = [],
    WI = [],
    WO = [];
  let m = 0;
  if (v.lead && v.lead.length > 2) {
    const l = d0(v.lead, 0.05),
      lw = v.w0 ?? w0 * 0.7;
    m = l.length / 2 - 1;
    for (let i = 0; i < m; i++) {
      const u = ss(0, 1, i / m);
      P.push(l[2 * i], l[2 * i + 1]);
      WI.push(o0(lw, E2(0), u));
      WO.push(o0(lw, j2(0), u));
    }
  }
  for (let i = 0; i <= n; i++) {
    const th = (tot * i) / n;
    P.push(...D1(v, th));
    WI.push(E2(th));
    const c = (th / lobEnd) * X2;
    WO.push(
      j2(th) * (X2 && th < lobEnd ? o0(1, W1(c - floor(c)) * 1.3, ss(0, 0.7, th) * (1 - ss(2.2, lobEnd, th))) : 1),
    );
  }
  if (dir > 0) cv.strip(P, WI, WO);
  else cv.strip(P, WO, WI);
  const nm = m1(P),
    idx = (th) => m + round((th / tot) * n),
    cutw = cl(r * 0.08, 0.03, 0.09);
  const n1 = (a, b, f, w, d = (i, c) => max(0, WI[i] - c - 0.045), sd = dir) => {
    const c = (u) => {
      const i = round(o0(a, b, u));
      return min(max(0, WI[i] * 0.6), w * f(u));
    };
    cv.stroke(
      u0(P, nm, (i, u) => sd * d(i, c(u)), a, b),
      c,
    );
  };
  if (m > 14) n1(round(m * (v.ch ? 0.12 : 0.35)), m - 1, B0, cutw * 0.8);
  if (m > 50 && w0 > 0.14) {
    for (let i = 12; i < m * 0.7; i += 5)
      cv.stroke(
        u0(P, nm, (j, u) => -dir * WO[j] * 0.6 * u, i, i + 5),
        (u) => 0.022 * (1 - 0.6 * u),
        0.5,
      );
  }
  n1(m, m + round(n * 0.95), (u) => B0(0.04 + 0.96 * pow(u, 0.75)), cutw);
  if (w0 > 0.13)
    n1(
      m > 20 ? round(m * 0.4) : idx(0.2),
      idx(2.6),
      (u) => B0(u),
      cl(r * 0.022, 0.02, 0.035),
      (i) => min(WO[i] * 0.55, w0 * 0.35),
      -dir,
    );
  for (let k = 0; k < X2 - 1; k++) {
    const d = lobEnd / X2,
      c0 = (k + 0.4) * d;
    cv.stroke(
      u0(P, nm, (i, u) => -dir * o0(w0 * 0.5, WO[i] * 0.85, u), idx(c0), idx(c0 + d * 0.95)),
      (u) => 0.027 * b1(u),
    );
    if (r > 1.2)
      cv.stroke(
        u0(P, nm, (i, u) => -dir * o0(w0 * 0.55, WO[i] * 0.8, u), idx(c0 - d * 0.2), idx(c0 + d * 0.55)),
        (u) => 0.02 * b1(u),
        0.5,
      );
  }
  if (r > 1.0)
    for (let k = 0; k < 8; k++) {
      const th = 3.0 + k * 0.2;
      cv.stroke(
        u0(P, nm, (i, u) => dir * o0(-WO[i] * 0.8, WI[i] * (0.2 - k * 0.08) - WO[i] * 0.1, u), idx(th), idx(th + 0.45)),
        (u) => 0.022 * (1 - 0.75 * u),
        0.55,
      );
    }
  if (r > 1.5)
    n1(
      idx(4.9),
      idx(7.2),
      (u) => B0(u),
      0.03,
      (i) => WO[i] * 0.5,
      -dir,
    );
  const er = max(0.07, r * 0.16),
    [mx, my] = D1(v, tot, j2(tot) - er);
  cv.strip([mx, my, mx, my], [er, er], [er, er]);
  cv.stroke([mx, my, mx + 0.001, my], max(0.025, er * 0.4), 0.75);
}
function d1(g, g0) {
  const { gw, gh, gc, gx0, gy0, om } = g;
  let e0 = [];
  if (g0.spine?.length > 1) e0 = g0.spine.flatMap((p) => [p[0], p[1]]);
  else {
    let mx = 0,
      my = 0,
      xx = 0,
      xy = 0,
      yy = 0,
      s0 = 1e9,
      s1 = -1e9,
      wa = 0;
    const m2 = (f) => om.forEach((o, k) => o && f(k % gw, (k - (k % gw)) / gw));
    let c = 0;
    m2((i, j) => {
      mx += i;
      my += j;
      xx += i * i;
      xy += i * j;
      yy += j * j;
      c++;
    });
    c ||= 1;
    mx /= c;
    my /= c;
    const w1 = 0.5 * atan2(2 * (xy / c - mx * my), xx / c - mx * mx - yy / c + my * my),
      ux = cos(w1),
      uy = sin(w1);
    const Q1 = 24,
      bd = Array.from({ length: Q1 }, () => [1e9, -1e9]);
    const proj = (i, j) => [(i - mx) * ux + (j - my) * uy, -(i - mx) * uy + (j - my) * ux];
    m2((i, j) => {
      const s = proj(i, j)[0];
      s0 = min(s0, s);
      s1 = max(s1, s);
    });
    m2((i, j) => {
      const [s, t] = proj(i, j),
        q = bd[floor(((s - s0) / (s1 - s0 + 1e-6)) * Q1)];
      q[0] = min(q[0], t);
      q[1] = max(q[1], t);
    });
    bd.forEach((q, b) => {
      wa += (b < 12 ? 1 : -1) * max(0, q[1] - q[0]);
    });
    for (let b = 0; b < Q1; b++) {
      let acc = 0,
        cnt = 0;
      for (let d = -2; d <= 2; d++) {
        const q = bd[b + d];
        if (q && q[1] > q[0]) {
          acc += (q[0] + q[1]) / 2;
          cnt++;
        }
      }
      if (!cnt) continue;
      const s = o0(s0, s1, (b + 0.5) / Q1),
        t = acc / cnt;
      e0.push(gx0 + (mx + ux * s - uy * t + 0.5) * gc, gy0 + (my + uy * s + ux * t + 0.5) * gc);
    }
    if (wa < -0.5 / gc) {
      const r = [];
      for (let i = e0.length - 2; i >= 0; i -= 2) r.push(e0[i], e0[i + 1]);
      e0 = r;
    }
  }
  if (e0.length < 4 || z1(e0) < 0.1)
    e0 = [gx0 + gw * gc * 0.4, gy0 + (gh * gc) / 2, gx0 + gw * gc * 0.6, gy0 + (gh * gc) / 2];
  let p = h0(e0.length > 4 ? J0(e0, 0.2) : e0);
  const L = p.len,
    ext = max(gw, gh) * gc,
    step = 0.25,
    S = [];
  for (let s = -ext; s <= L + ext; s += step) {
    const c = p.at(s),
      a = p.at(s - 1),
      b = p.at(s + 1);
    let dx = b[0] - a[0],
      dy = b[1] - a[1];
    const l = b0(dx, dy) || 1;
    S.push({ s, x: c[0], y: c[1], tx: dx / l, ty: dy / l });
  }
  return {
    at(s) {
      const f = cl((s + ext) / step, 0, S.length - 1.001),
        i = floor(f),
        u = f - i,
        A = S[i],
        B = S[i + 1];
      let tx = o0(A.tx, B.tx, u),
        ty = o0(A.ty, B.ty, u);
      const l = b0(tx, ty);
      return { s, x: o0(A.x, B.x, u), y: o0(A.y, B.y, u), tx: tx / l, ty: ty / l };
    },
    pt(s, t) {
      const c = this.at(s);
      return [c.x - c.ty * t, c.y + c.tx * t];
    },
    proj(x, y) {
      let best = 1e9,
        bi = 0;
      for (let i = 0; i < S.length; i += 8) {
        const c = S[i],
          d = (c.x - x) ** 2 + (c.y - y) ** 2;
        if (d < best) {
          best = d;
          bi = i;
        }
      }
      for (let i = max(0, bi - 9), e = min(S.length - 1, bi + 9); i <= e; i++) {
        const c = S[i],
          d = (c.x - x) ** 2 + (c.y - y) ** 2;
        if (d < best) {
          best = d;
          bi = i;
        }
      }
      const q = S[bi];
      const dx = x - q.x,
        dy = y - q.y;
      return [q.s + dx * q.tx + dy * q.ty, -dx * q.ty + dy * q.tx];
    },
  };
}
function e1(a, k) {
  return a.map((_, i) => {
    let s = 0,
      w = 0;
    for (let d = -k; d <= k; d++) {
      const j = i + d;
      if (j >= 0 && j < a.length) {
        const q = k + 1 - abs(d);
        s += a[j] * q;
        w += q;
      }
    }
    return s / w;
  });
}
function f1(cv, g, fm, g0, R1) {
  const { gw, gh, gc, gx0, gy0, GN } = g;
  const Fd = g.dist(fm);
  const cx = (i) => gx0 + (i + 0.5) * gc,
    cy = (j) => gy0 + (j + 0.5) * gc;
  let n2 = 0,
    sMin = 1e9,
    sMax = -1e9,
    tMax = 0;
  for (let i = 0; i < GN; i++) n2 = max(n2, Fd[i]);
  if (n2 < 0.5) return false;
  const sp = d1(g, g0),
    F = (x, y) => g.get(Fd, x, y);
  const o2 = Fd.slice(),
    O = (x, y) => g.get(o2, x, y);
  const S1 = (x, y, r, F2 = 1.6) => {
    const R = r + F2,
      i0 = max(0, floor((x - R - gx0) / gc)),
      i1 = min(gw - 1, ceil((x + R - gx0) / gc)),
      j0 = max(0, floor((y - R - gy0) / gc)),
      j1 = min(gh - 1, ceil((y + R - gy0) / gc));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * gw + i;
        if (!o2[k]) continue;
        const a = cx(i) - x,
          b = cy(j) - y,
          d2 = a * a + b * b,
          o = o2[k] + r;
        if (d2 < o * o) o2[k] = max(0.001, sqrt(d2) - r);
      }
  };
  const D0 = (p, r) => {
    if (!p || p.length < 4) return;
    const q = d0(p, max(0.15, r * 0.8));
    for (let i = 0; i < q.length; i += 2) S1(q[i], q[i + 1], r, 0.9);
  };
  const F0 = [];
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      if (Fd[k] < 0.22) continue;
      const [s, t] = sp.proj(cx(i), cy(j));
      F0.push({ x: cx(i), y: cy(j), s, t, k });
      sMin = min(sMin, s);
      sMax = max(sMax, s);
      tMax = max(tMax, abs(t));
    }
  if (!F0.length) return false;
  F0.sort((a, b) => a.s - b.s);
  tMax += 0.4;
  const ds = 0.2,
    X = [];
  for (let s = sMin - 0.2; s <= sMax + 0.3; s += ds) {
    const f = sp.at(s),
      runs = [];
    let a = null;
    for (let t = -tMax; t <= tMax + 0.1; t += 0.1) {
      const on = t <= tMax && F(f.x - f.ty * t, f.y + f.tx * t) > 0;
      if (on && a === null) a = t;
      if (!on && a !== null) {
        runs.push([a, t - 0.1]);
        a = null;
      }
    }
    const p2 = (lo, hi) => {
      let b = null;
      for (const r of runs) {
        const l = max(lo, r[0]),
          h = min(hi, r[1]);
        if (h > l && (!b || h - l > b[1] - b[0])) b = [l, h];
      }
      return b;
    };
    X.push({ s, f, all: p2(-99, 99), L: p2(0, 99), R: p2(-99, 0) });
  }
  const N1 = (r) => (r ? r[1] - r[0] : 0),
    cell = (c, r) => ({ s: c.s, t: (r[0] + r[1]) / 2, h: N1(r) / 2 + 0.1 });
  let n3 = 0,
    tot = 0;
  for (const c of X) {
    if (N1(c.all) < 1) continue;
    tot++;
    if (c.L && c.R && abs(c.L[1] + c.R[0]) < 0.35 && abs(c.L[0] + c.R[1]) < 0.45) n3++;
  }
  const f0 = tot > 0 && n3 / tot > 0.7;
  let T0 = X.map((c) => {
    const hw = min(N1(c.L), N1(c.R));
    if (!f0 || hw < 1.7) return 0;
    return (c.L[0] > 0.15 && c.R[1] < -0.15) || N1(c.all) > 5.4 ? 1 : 0;
  });
  T0 = e1(T0, 10).map((m, i) => (m > 0.25 && min(N1(X[i].L), N1(X[i].R)) > 1.5 ? 1 : 0));
  {
    const f = T0.indexOf(1);
    if (f > 0 && f < 16) for (let i = 0; i < f; i++) if (X[i].L && X[i].R) T0[i] = 1;
  }
  const G2 = g0.scrollSize || 2.1;
  const H2 = (G, mir) => {
    const ts = e1(
        G.map((q) => q.t),
        5,
      ),
      hs = e1(
        G.map((q) => q.h),
        3,
      );
    T1(
      G.map((q, k) => ({ s: q.s, t: ts[k], h: hs[k] })),
      mir,
    );
  };
  const F1 = [],
    stems = [],
    leaves = [],
    net = [];
  const G1 = (p, src) => {
    if (!p || p.length < 4) return;
    const q = d0(p, 0.2);
    for (let i = 0; i + 3 < q.length; i += 2) {
      const dx = q[i + 2] - q[i],
        dy = q[i + 3] - q[i + 1],
        l = b0(dx, dy) || 1;
      net.push({ x: q[i], y: q[i + 1], tx: dx / l, ty: dy / l, src });
    }
  };
  const U0 = (v, a = v.a, dir = v.dir) => {
    const c = cos(a),
      s = sin(a);
    return { x: v.x + R0 * v.r * c, y: v.y + R0 * v.r * s, tx: -s * dir, ty: c * dir };
  };
  const e3 = (p, u) => {
    const [x, y, tx, ty] = p.at(p.len * u);
    return { x, y, tx, ty };
  };
  const U1 = (A, E, k = 0.45, k2 = k) => {
    const d = b0(E.x - A.x, E.y - A.y);
    return m3(
      A.x,
      A.y,
      A.x + A.tx * d * k,
      A.y + A.ty * d * k,
      E.x - E.tx * d * k2,
      E.y - E.ty * d * k2,
      E.x,
      E.y,
      0.08,
    );
  };
  const k0 = (p, ...skip) => {
    let c = 0;
    const n = p.length / 2;
    for (let i = 1; i < n - 1; i++) {
      const x = p[2 * i],
        y = p[2 * i + 1],
        f = F(x, y);
      if (f < 0.06) c += 1;
      for (const v of F1) if (abs(v.x - x) < v.r && !skip.includes(v) && b0(v.x - x, v.y - y) < v.r * 0.8) c += 1;
    }
    return (c * 10) / n;
  };
  const L0 = (p, v, k) => {
    let c = 0;
    for (let i = 0; i < p.length; i += 2) if (b0(v.x - p[i], v.y - p[i + 1]) < v.r * k) c++;
    return c;
  };
  const r2 = (v) => {
    const [s, t] = sp.proj(v.x, v.y),
      [x, y] = sp.pt(s, -t),
      f = sp.at(s);
    return { ...v, x, y, s, t: -t, dir: -v.dir, a: 2 * atan2(f.ty, f.tx) - v.a };
  };
  const l0 = (p) => {
    const o = [];
    for (let i = 0; i < p.length; i += 2) {
      const [s, t] = sp.proj(p[i], p[i + 1]);
      o.push(...sp.pt(s, -t));
    }
    return o;
  };
  const g1 = (v) => {
    D2(v);
    F1.push(v);
    S1(v.x, v.y, v.r * 0.97, 2.4);
  };
  const h1 = (v) => {
    G1(v.lead);
    D0(v.lead, (v.w0 || 0.1) * 0.9);
    G1(E1(v, 0.55), v);
  };
  function M0(v, G0, s2, f3) {
    const f = sp.at(v.s),
      fa = atan2(f.ty, f.tx);
    G0 = G0 || (v.t >= 0 ? 1 : -1);
    let src = net.filter((a) => {
      const d = b0(a.x - v.x, a.y - v.y);
      return d > v.r * 0.9 && d < v.r * 2.6 + 1.5 && !(v.mir && sp.proj(a.x, a.y)[1] < 0.15);
    });
    src = src.filter((_, i) => i % ceil(src.length / 30) === 0);
    let best = null;
    for (const dir of f3 ? [G0] : [G0, -G0])
      for (const da of [0, -0.5, 0.5, -1, 1, -1.6]) {
        const a = fa - dir * (PI / 2 + 0.35) + dir * da,
          E = U0(v, a, dir);
        for (const A of src) {
          const dx = E.x - A.x,
            dy = E.y - A.y,
            d = b0(dx, dy);
          if (d < max(0.3, v.r * 0.6)) continue;
          const q1 = (dx * A.tx + dy * A.ty) / d,
            q2 = (dx * E.tx + dy * E.ty) / d;
          if (q1 < 0.5 || q2 < 0.45) continue;
          let c = d * 0.4 + (2 - q1 - q2) * 2 + (dir === G0 ? 0 : 0.7) + abs(da) * 0.3 + (A.src ? 0.4 : 0);
          if (best && c > best.c) continue;
          const p = U1(A, E, 0.5),
            b = k0(p, v, A.src);
          if (b > 0.5 || (A.src && L0(p, A.src, 0.6))) continue;
          c += b;
          if (!best || c < best.c) best = { c, p, a, dir };
        }
      }
    if (best && best.c < 5) {
      Object.assign(v, { a: best.a, dir: best.dir, lead: best.p, w0: P1(v.r) * 0.6 });
      return true;
    }
    if (s2) return false;
    v.dir = G0;
    v.a = fa - G0 * (PI / 2 + 0.4);
    v.lead = null;
    const E = U0(v);
    for (const l of [2, 1.4, 0.9]) {
      const L = v.r * l,
        nx = -E.ty * G0,
        ny = E.tx * G0;
      const A = {
        x: E.x - E.tx * L + nx * L * 0.45,
        y: E.y - E.ty * L + ny * L * 0.45,
        tx: E.tx * 0.7 - nx * 0.7,
        ty: E.ty * 0.7 - ny * 0.7,
      };
      const p = U1(A, E, 0.4);
      if (k0(p, v) < 0.5) {
        v.lead = p;
        v.w0 = 0.02;
        break;
      }
    }
    return true;
  }
  function T1(G, mir) {
    const at = (s) => {
      const f = cl((s - G[0].s) / ds, 0, G.length - 1.001),
        i = floor(f),
        u = f - i;
      return [o0(G[i].t, G[i + 1].t, u), o0(G[i].h, G[i + 1].h, u)];
    };
    const s0 = G[0].s,
      s1 = G[G.length - 1].s,
      hMax = max(...G.map((q) => q.h));
    const p1 = (x, y, s, t) => (mir ? min(O(x, y), t + 0.02, O(...sp.pt(s, -t))) : O(x, y));
    const t2 = (q) => !(mir && q.t <= 0) && abs(q.t - at(q.s)[0]) <= at(q.s)[1] + 0.25;
    let N0 = mir ? 1 : R1() < 0.5 ? 1 : -1,
      prev = null,
      cur = s0;
    const H1 = (v, A) => {
      const f = sp.at(v.s),
        fa = atan2(f.ty, f.tx);
      let best = null;
      for (const o3 of [-0.35, -0.1, 0.15, 0.4, 0.65]) {
        const a = fa - v.dir * (PI / 2 + o3),
          E = U0(v, a, v.dir),
          dx = E.x - A.x,
          dy = E.y - A.y,
          d = b0(dx, dy);
        if (d < v.r * 0.6) continue;
        const q1 = (dx * A.tx + dy * A.ty) / d,
          q2 = (dx * E.tx + dy * E.ty) / d;
        if (q1 < 0.55 || q2 < 0.55) continue;
        const p = U1(A, E, 0.42),
          b = k0(p, v, A.src);
        if (b > 0.3 || L0(p, v, 0.8) || (A.src && L0(p, A.src, 0.8))) continue;
        let g3 = 0;
        if (A.src)
          for (let i = (p.length >> 2) & ~1; i < p.length; i += 2)
            g3 = max(g3, 1 - b0(p[i] - A.src.x, p[i + 1] - A.src.y) / A.src.r);
        const c = (2 - q1 - q2) * 2 + abs(o3 - 0.1) * 0.6 + (d / v.r) * 0.2 + g3 * 8;
        if (!best || c < best.c) best = { c, a, p };
      }
      return best;
    };
    for (let X1 = 0; X1 < 200 && cur < s1 - 0.4; X1++) {
      const hH = at(min(s1, cur + 0.8))[1];
      const I2 = prev ? 0.34 : max(0.36, min(0.75, hMax * 0.5));
      const I1 = [];
      const u2 = min(G2, max(0.35, hH * 0.84));
      const h3 = prev ? prev.s + (prev.r + u2 * 0.8) * 1.05 : cur,
        sHi = prev ? prev.s + (prev.r + u2) * 1.8 : s1;
      const H0 = [];
      for (const q of F0) {
        if (q.s < h3) continue;
        if (q.s > sHi) break;
        if (o2[q.k] < I2 || !t2(q)) continue;
        H0.push(q);
      }
      if (!prev && H0.length) {
        const e = H0[0].s + max(1, u2 * 1.2);
        while (H0.length && H0[H0.length - 1].s > e) H0.pop();
      }
      const J2 = max(1, floor(H0.length / 400));
      const k1 = [];
      for (let i = 0; i < H0.length; i += J2) {
        const q = H0[i],
          [gt, h] = at(q.s),
          c = p1(q.x, q.y, q.s, q.t);
        let r = min(c * 0.97, G2, max(0.35, h * (mir ? 0.88 : 0.72)));
        if (prev) {
          const d = b0(q.x - prev.x, q.y - prev.y) - prev.r - 0.25;
          r = min(r, d);
        }
        if (r < I2) continue;
        const v3 = cl(((q.t - gt) * N0) / max(0.3, h), -0.6, 0.6);
        const K2 = prev ? prev.s + (prev.r + r) * 1.25 : h3;
        k1.push({
          q,
          r,
          gt,
          sc: r + v3 * r * (mir && !prev ? 0 : 0.6) - (prev ? abs(q.s - K2) * 0.18 : (q.s - h3) * 0.3),
        });
      }
      k1.sort((a, b) => b.sc - a.sc);
      let pick = null;
      for (const c of k1) {
        if (I1.some((l) => b0(l.x - c.q.x, l.y - c.q.y) < c.r * 0.4)) continue;
        I1.push(c.q);
        if (I1.length > 8) break;
        let { x, y, s, t } = c.q,
          r = c.r * (mir ? 0.98 : 0.95 + 0.05 * R1());
        for (let k = 0; k < 10; k++) {
          const nt = t + N0 * 0.05,
            [nx, ny] = sp.pt(s, nt);
          if ((nt - c.gt) * N0 > r * 0.6 || p1(nx, ny, s, nt) < r) break;
          x = nx;
          y = ny;
          t = nt;
        }
        const v = { x, y, r, s, t, dir: N0, mir };
        if (!prev) {
          pick = v;
          break;
        }
        const rt = H1(v, prev.out) || (prev.alt && H1(v, prev.alt));
        if (rt) {
          v.a = rt.a;
          v.lead = rt.p;
          v.w0 = min(0.19, P1(min(v.r, prev.r * 1.2)) * 0.62);
          v.ch = 1;
          pick = v;
          break;
        }
      }
      if (!pick) {
        if (prev) {
          cur = prev.s + prev.r * 0.5;
          prev = null;
          N0 = mir ? 1 : N0;
          continue;
        }
        break;
      }
      const v = pick;
      if (!prev) {
        let ok = net.length > 0 && M0(v, v.dir, true, true);
        if (!ok) {
          const V0 = [];
          for (const J1 of [1.5, 1.9, 1.1, 0.8])
            for (const lt of mir ? [1, 0.6] : [0.5, 0.2]) {
              const rs = v.s - v.r * J1 - 0.2,
                [gt, h] = at(rs),
                f2 = sp.at(rs);
              const rt = mir ? max(0.1, gt - h * lt * 0.95) : gt - N0 * h * lt;
              const [rx, ry] = sp.pt(rs, rt),
                tl = mir ? 0.6 : N0 * 0.25;
              let tx = f2.tx - f2.ty * tl,
                ty = f2.ty + f2.tx * tl;
              const l = b0(tx, ty);
              if (F(rx, ry) > 0.06) V0.push({ x: rx, y: ry, tx: tx / l, ty: ty / l, rt });
            }
          for (const A of V0) {
            const rt = H1(v, A);
            if (rt) {
              v.a = rt.a;
              v.lead = rt.p;
              v.w0 = mir && A.rt < 0.4 ? P1(v.r) * 0.45 : 0.012;
              ok = true;
              break;
            }
          }
          if (!ok) M0(v, v.dir, false, true);
        }
      }
      const E = U0(v);
      v.out = { ...E, src: v };
      const lp = v.lead && h0(v.lead);
      v.alt = lp && lp.len > 0.8 && { ...e3(lp, 0.6), src: v };
      g1(v);
      h1(v);
      if (mir) L2(v);
      prev = v;
      cur = v.s;
      N0 = -v.dir;
    }
  }
  function L2(v) {
    const m = r2(v);
    m.lead = v.lead ? l0(v.lead) : null;
    if (m.lead && v.sec && k0(m.lead, m, v) > 1.5 && !M0(m, m.dir, true)) return;
    m.r *= 0.97 + 0.03 * R1();
    if (m.lead) {
      const e = U0(m);
      m.lead[m.lead.length - 2] = e.x;
      m.lead[m.lead.length - 1] = e.y;
    }
    g1(m);
    h1(m);
  }
  for (let i = 0; i < X.length;) {
    let j = i;
    while (
      j + 1 < X.length &&
      T0[j + 1] === T0[i] &&
      X[j + 1].all &&
      X[i].all &&
      (T0[i] || (X[j + 1].all[0] < X[j].all[1] && X[j + 1].all[1] > X[j].all[0]))
    )
      j++;
    const B2 = X.slice(i, j + 1).filter((c) => c.all);
    if (B2.length > 5) {
      const mir = T0[i] === 1;
      const w3 = (c) => (mir ? c.L : c.all);
      H2(
        B2.map((c) => cell(c, w3(c))),
        mir,
      );
    }
    i = j + 1;
  }
  if (!f0) {
    let G = [],
      last = null;
    const Y1 = () => {
      if (G.length > 12) H2(G, false);
      G = [];
      last = null;
    };
    for (const c of X) {
      let a = null,
        b = null;
      for (let t = -tMax; t <= tMax + 0.15; t += 0.15) {
        const on = t <= tMax && O(c.f.x - c.f.ty * t, c.f.y + c.f.tx * t) > 0.12;
        if (on && a === null) a = t;
        if (!on && a !== null) {
          const r = [a, t - 0.15];
          if (N1(r) > 1.2 && (!last || (r[0] < last[1] && r[1] > last[0])) && N1(r) > N1(b)) b = r;
          a = null;
        }
      }
      if (b) {
        G.push(cell(c, b));
        last = b;
      } else Y1();
    }
    Y1();
  }
  for (let it = 0; it < 14; it++) {
    let b = null,
      bd = 0.6;
    for (const q of F0) {
      const c = o2[q.k];
      if (c > bd && !q.skip) {
        bd = c;
        b = q;
      }
    }
    if (!b) break;
    let r = min(bd * 0.92, 1.5);
    const v = { x: b.x, y: b.y, r, s: b.s, t: b.t, sec: 1 };
    let mp = null;
    if (f0 && abs(b.t) > r) {
      mp = sp.pt(b.s, -b.t);
      const c2 = O(...mp);
      if (c2 > bd * 0.7) v.r = min(r, c2 * 0.95);
      else mp = null;
    }
    if (!M0(v, 0, bd < 0.9)) {
      for (const q of F0) if (b0(q.x - v.x, q.y - v.y) < bd) q.skip = 1;
      continue;
    }
    if (mp) v.mir = 1;
    g1(v);
    h1(v);
    if (mp) L2(v);
  }
  const I0 = (x, y, w1, i3, L) => {
    const o = [x, y],
      n = max(8, ceil(L / 0.1)),
      d = L / n;
    let a = w1,
      sum = 0,
      cnt = 0,
      wall = 9;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      a += (i3 / n) * (0.3 + 2.1 * u * u);
      x += cos(a) * d;
      y += sin(a) * d;
      o.push(x, y);
      const wf = F(x, y) - 0.1;
      if (u > 0.2 && wf < 0.03) return null;
      if (u > 0.3) wall = min(wall, wf / max(0.35, sin(PI * u)));
      const c = O(x, y);
      if (u > 0.35) {
        if (c < 0.06) return null;
        sum += min(c, 0.7);
        cnt++;
      }
    }
    return { p: o, c: min(sum / cnt, wall * 1.15) };
  };
  const M2 = (p, w, out, o) => {
    const n = p.length / 2;
    for (let i = ceil(n * 0.35); i < n * 0.85; i++)
      w = min(w, ((F(p[2 * i], p[2 * i + 1]) - 0.05) * 1.25) / sin((PI * i) / n));
    if (w < 0.1) return;
    leaves.push({ p, w, out, o });
    D0(p, w * 0.92);
  };
  function v2(A, j3, L, wd, mir) {
    const w1 = atan2(A.ty, A.tx);
    let best = null;
    for (const op of [0.15, 0.4, 0.7, 1.0])
      for (const lf of [1.2, 0.9, 0.65])
        for (const cu of [0.7, 1.4, -0.6, -1.2]) {
          const r = I0(A.x, A.y, w1 + j3 * op, j3 * cu, L * lf);
          if (!r) continue;
          const w = min(wd, r.c * 1.05);
          const sc = w * 1.5 + w * L * lf * 0.8 - (cu < 0 ? 0.05 : 0) - op * 0.08;
          if (!best || sc > best.sc) best = { ...r, sc, w, b: j3 * cu };
        }
    if (!best || best.w < 0.13) return;
    const out = best.b > 0 ? -1 : 1;
    M2(best.p, best.w, out);
    if (mir) {
      const m = l0(best.p);
      let sm = 0,
        n = m.length / 2;
      for (let i = ceil(n * 0.4); i < n; i++) {
        if (F(m[2 * i], m[2 * i + 1]) < 0.12) sm = -99;
        sm += min(0.6, O(m[2 * i], m[2 * i + 1]));
      }
      if (sm > n * 0.6 * best.w * 0.5) M2(m, best.w, -out);
    }
  }
  const N2 = F1.slice().sort((a, b) => b.r * (b.t >= 0 || !f0 ? 1 : 0.3) - a.r * (a.t >= 0 || !f0 ? 1 : 0.3));
  for (const v of N2) {
    if (v.r < 0.45) continue;
    const L = cl(v.r * 1.8, 0.9, 3.2),
      w = cl(v.r * 0.36, 0.17, 0.6),
      mir = f0 && v.t > 0 && v.mir;
    if (v.lead) {
      const lp = h0(v.lead);
      for (const u of lp.len > 1.8 ? [0.15, 0.5] : lp.len > 0.7 ? [0.3] : []) {
        const A = e3(lp, u);
        v2(A, -v.dir, L, w * (0.9 + 0.2 * R1()), mir);
        v2(A, v.dir, L, w, mir);
      }
    }
    const x3 = h0(E1(v, 0.4));
    for (const u of [0.4, 0.95]) v2(e3(x3, u), -v.dir, L * 0.85, w * 0.9, mir);
  }
  const O2 = new Uint8Array(F0.length),
    addStem = (p) => {
      if (p) {
        stems.push(p);
        D0(p, 0.07);
      }
    };
  for (let it = 0; it < 60; it++) {
    let bi = -1,
      bd = 0.25;
    for (let i = 0; i < F0.length; i++) {
      const c = o2[F0[i].k];
      if (c > bd && !O2[i]) {
        bd = c;
        bi = i;
      }
    }
    if (bi < 0) break;
    const q = F0[bi],
      f = sp.at(q.s);
    let A = null,
      ac = 1e9;
    for (const a of net) {
      const dx = q.x - a.x,
        dy = q.y - a.y,
        d = b0(dx, dy);
      if (d < 0.35 || d > 3) continue;
      const fw = (dx * a.tx + dy * a.ty) / d;
      if (fw < 0.25) continue;
      const c = d + (1 - fw) * 1.5 + abs(d - bd * 3) * 0.5;
      if (c < ac) {
        ac = c;
        A = a;
      }
    }
    let ok = false;
    if (A) {
      let ex = q.x - A.x,
        ey = q.y - A.y;
      const d = b0(ex, ey);
      ex /= d;
      ey /= d;
      const cr = A.tx * ey - A.ty * ex,
        sg = cr > 0 ? 1 : -1;
      let tx = ex * 0.6 + f.tx * 0.3 - ey * sg * 0.4,
        ty = ey * 0.6 + f.ty * 0.3 + ex * sg * 0.4;
      const tl = b0(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      for (const rr of [1.6, 1.1, 0.6]) {
        const p = U1(A, { x: q.x + tx * bd * rr, y: q.y + ty * bd * rr, tx, ty }, 0.5, 0.35);
        if (k0(p, A.src) > 0.6 || F(p[p.length - 2], p[p.length - 1]) < 0.15 || (A.src && L0(p, A.src, 0.55))) continue;
        const L = z1(p),
          w = cl(bd * 0.85, 0.11, 0.55),
          n = p.length / 2,
          keep = ceil((min(L, max(0.9, w * 6)) / L) * n);
        const lp = keep < n - 4 ? p.slice(2 * (n - keep)) : p,
          ld = keep < n - 4 ? p.slice(0, 2 * (n - keep + 4)) : null;
        if (L < 0.45) continue;
        addStem(ld);
        M2(lp, w, -sg);
        S1(q.x, q.y, 0.01 + w * 0.6);
        if (f0 && q.t > 0.4) {
          const m = sp.pt(q.s, -q.t);
          if (O(...m) > bd * 0.6) {
            const ml = l0(lp);
            if (k0(ml, ...F1) < 1) {
              addStem(ld && l0(ld));
              M2(ml, w, sg);
            }
          }
        }
        ok = true;
        break;
      }
    }
    if (!ok && bd > 0.36) {
      const Z1 = (w1, L) => {
        const o = [q.x, q.y];
        let x = q.x,
          y = q.y,
          a = w1;
        for (let d = 0; d < L; d += 0.1) {
          let ba = null,
            bc = 0.07;
          for (const da of [-0.35, -0.15, 0, 0.15, 0.35]) {
            const b = a + da,
              c = O(x + cos(b) * 0.25, y + sin(b) * 0.25) - abs(da) * 0.08;
            if (c > bc) {
              bc = c;
              ba = b;
            }
          }
          if (ba === null) break;
          a += (ba - a) * 0.6;
          x += cos(a) * 0.1;
          y += sin(a) * 0.1;
          o.push(x, y);
        }
        return o;
      };
      let best = null;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * v1,
          fw = Z1(a, min(1.6, bd * 3.5)),
          bw = Z1(a + PI, min(1.2, bd * 2.5));
        const sc = fw.length + bw.length + 6 * (cos(a) * f.tx + sin(a) * f.ty);
        if (!best || sc > best.sc) best = { sc, fw, bw };
      }
      const X0 = [];
      for (let i = best.bw.length - 2; i >= 2; i -= 6) X0.push(best.bw[i], best.bw[i + 1]);
      for (let i = 0; i < best.fw.length; i += 6) X0.push(best.fw[i], best.fw[i + 1]);
      if (X0.length >= 8) {
        const p = J0(X0, 0.08),
          n = p.length / 2,
          h = (n >> 1) * 2;
        const cr = (p[h] - p[0]) * (p[2 * n - 1] - p[1]) - (p[h + 1] - p[1]) * (p[2 * n - 2] - p[0]);
        M2(p, cl(bd * 0.9, 0.14, 0.5), cr > 0 ? 1 : -1, 0.1);
        ok = true;
      }
    }
    O2[bi] = 1;
    if (!ok) S1(q.x, q.y, bd * 0.6, 0.3);
  }
  for (const s of stems) {
    const p = d0(s, 0.05),
      w = K0(p.length / 2, (t) => o0(0.085, 0.05, t));
    cv.strip(p, w, w);
  }
  for (const l of leaves) a3(cv, l.p, l.w, l.out, l.o);
  for (const v of F1) i2(cv, v);
  const P2 = new Uint8Array(GN);
  for (let i = 0; i < GN; i++) P2[i] = Fd[i] > 0.4 ? 0 : 1;
  const J1 = g.dist(P2);
  for (let i = 0; i < GN; i++) J1[i] = 0.7 - J1[i];
  return J1;
}
export function engrave(g0) {
  const outline = g0.outline,
    ppm = g0.pxPerMm || 80,
    px = 1 / ppm,
    style = g0.style || 'scroll';
  const seed = (g0.seed === undefined ? 1 : g0.seed) | 0;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of outline) {
    x0 = min(x0, p[0]);
    y0 = min(y0, p[1]);
    x1 = max(x1, p[0]);
    y1 = max(y1, p[1]);
  }
  const W = max(1, ceil((x1 - x0) * ppm - 1e-6)),
    H = max(1, ceil((y1 - y0) * ppm - 1e-6));
  x1 = x0 + W * px;
  y1 = y0 + H * px;
  const N = W * H,
    keep = g0.keepOut || [];
  const cv = e2(W, H, x0, y0, ppm);
  const border = g0.border ?? true;
  const w2 = 0.95;
  const K1 = new Uint8Array(N);
  fill(K1, W, H, x0, y0, px, outline, 1);
  const a2 = [outline];
  for (const k of keep)
    if (k.poly) {
      fill(K1, W, H, x0, y0, px, k.poly, 0);
      a2.push(k.poly);
    }
  const O0 = new Float32Array(N).fill(w2),
    split = border && style !== 'scroll' && keep.length;
  let o1 = O0;
  a2.forEach((poly, pi) => {
    if (pi === 1 && split) o1 = O0.slice();
    for (let i = 0, n = poly.length; i < n; i++) {
      const A = poly[i],
        B = poly[(i + 1) % n];
      const ax = (A[0] - x0) * ppm - 0.5,
        ay = (A[1] - y0) * ppm - 0.5,
        bx = (B[0] - x0) * ppm - 0.5,
        by = (B[1] - y0) * ppm - 0.5;
      const R = w2 * ppm,
        ex = bx - ax,
        ey = by - ay,
        l2 = ex * ex + ey * ey || 1e-9,
        L = sqrt(l2);
      const j0 = max(0, floor(min(ay, by) - R)),
        j1 = min(H - 1, ceil(max(ay, by) + R));
      const iA = max(0, floor(min(ax, bx) - R)),
        iB = min(W - 1, ceil(max(ax, bx) + R));
      const k3 = abs(ey) > 1e-6 ? (R * L) / abs(ey) : 1e9;
      for (let j = j0; j <= j1; j++) {
        let i0 = iA,
          i1 = iB;
        if (k3 < 1e8) {
          const xc = ax + ((j - ay) * ex) / ey;
          i0 = max(iA, floor(xc - k3));
          i1 = min(iB, ceil(xc + k3));
        }
        const qy = j - ay;
        for (let q = i0, k = j * W + i0; q <= i1; q++, k++) {
          if (!K1[k]) continue;
          const qx = q - ax;
          let t = (qx * ex + qy * ey) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = qx - ex * t,
            dy = qy - ey * t,
            d2 = dx * dx + dy * dy;
          if (d2 < (O0[k] * ppm) ** 2) O0[k] = sqrt(d2) * px;
        }
      }
    }
  });
  if (split && o1 === O0) o1 = O0.slice();
  for (const k of keep)
    if (!k.poly) {
      const R = k.r + w2,
        cx = (k.x - x0) * ppm - 0.5,
        cy = (k.y - y0) * ppm - 0.5,
        Rp = R * ppm;
      for (let j = max(0, floor(cy - Rp)); j <= min(H - 1, ceil(cy + Rp)); j++)
        for (let i = max(0, floor(cx - Rp)); i <= min(W - 1, ceil(cx + Rp)); i++) {
          const idx = j * W + i,
            d = b0(i - cx, j - cy) * px - k.r;
          if (d <= 0) K1[idx] = 0;
          else if (d < O0[idx]) O0[idx] = d;
        }
    }
  const ext = max(x1 - x0, y1 - y0),
    gc = max(0.07, ext / 320);
  const gw = ceil((x1 - x0) / gc) + 4,
    gh = ceil((y1 - y0) / gc) + 4,
    gx0 = x0 - 2 * gc,
    gy0 = y0 - 2 * gc,
    GN = gw * gh;
  const gm = new Uint8Array(GN);
  fill(gm, gw, gh, gx0, gy0, gc, outline, 1);
  const om = gm.slice();
  for (const k of keep) {
    if (k.poly) fill(gm, gw, gh, gx0, gy0, gc, k.poly, 0);
    else
      for (let j = 0; j < gh; j++)
        for (let i = 0; i < gw; i++)
          if (b0(gx0 + (i + 0.5) * gc - k.x, gy0 + (j + 0.5) * gc - k.y) < k.r + gc * 0.3) gm[j * gw + i] = 0;
  }
  const dist = (m) => {
    const f = new Float32Array(GN);
    for (let i = 0; i < GN; i++) f[i] = m[i] ? 1e9 : 0;
    t3(f, gw, gh);
    for (let i = 0; i < GN; i++) f[i] = max(0, (f[i] - 0.5) * gc);
    return f;
  };
  const p0 = {
    gw,
    gh,
    gc,
    gx0,
    gy0,
    GN,
    om,
    gm,
    dist,
    idx: (x, y) => {
      const i = floor((x - gx0) / gc),
        j = floor((y - gy0) / gc);
      return i < 0 || j < 0 || i >= gw || j >= gh ? 0 : j * gw + i;
    },
    get(f, x, y) {
      const u = (x - gx0) / gc - 0.5,
        v = (y - gy0) / gc - 0.5,
        i = floor(u),
        j = floor(v);
      if (i < 0 || j < 0 || i >= gw - 1 || j >= gh - 1) return 0;
      const a = u - i,
        b = v - j,
        k = j * gw + i;
      return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + gw] * (1 - a) + f[k + gw + 1] * a) * b;
    },
  };
  p0.D = dist(gm);
  const n0 = new Float32Array(GN).fill(1);
  const z0 = (x, y, r) => {
    const R = r + 1,
      i0 = max(0, floor((x - R - gx0) / gc)),
      i1 = min(gw - 1, ceil((x + R - gx0) / gc));
    const j0 = max(0, floor((y - R - gy0) / gc)),
      j1 = min(gh - 1, ceil((y + R - gy0) / gc));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * gw + i;
        n0[k] = min(n0[k], b0(gx0 + (i + 0.5) * gc - x, gy0 + (j + 0.5) * gc - y) - r);
      }
  };
  const E0 = A0 + 0.09;
  const b2 = border ? E0 + (style === 'scroll' ? 0.17 : 0.1) : A0 + 0.08;
  function q0(str, P0, size, align = 'center', gilt = false, p3 = true) {
    if (!str || !P0 || P0.length < 2) return;
    let e0 = [];
    for (const p of P0) e0.push(p[0], p[1]);
    if (z1(e0) < 1e-6) e0 = [e0[0], e0[1], e0[0] + 1e-3, e0[1]];
    const path = h0(e0),
      lay = Z0(str);
    let sc = size / 60;
    if (p3 && lay.len * sc > path.len && path.len > size * 0.5) sc = path.len / lay.len;
    const L = lay.len * sc;
    const s0 =
      align === 'left' || align === 'start'
        ? 0
        : align === 'right' || align === 'end'
          ? path.len - L
          : (path.len - L) / 2;
    const cap = sc * 60,
      minH = max(0.021, px * 0.9),
      frame = (s) => {
        const c = path.at(s),
          a = path.at(s - cap * 0.4),
          b = path.at(s + cap * 0.4);
        let dx = b[0] - a[0],
          dy = b[1] - a[1];
        const l = b0(dx, dy) || 1;
        return [c[0], c[1], dx / l, dy / l];
      };
    for (const { g, x, acc } of lay.gl) {
      const Q2 = g.adv / 2,
        [fx, fy, tx, ty] = frame(s0 + (x + Q2) * sc);
      const map = (u, v) => {
        u = (u - Q2) * sc;
        v *= sc;
        return [fx + tx * u - ty * v, fy + ty * u + tx * v];
      };
      const x2 = (q, ws, y2) => {
        const p = [],
          w = [];
        for (let i = 0; i < ws.length; i++) {
          p.push(...map(q[2 * i], q[2 * i + 1]));
          w.push(max(minH, ws[i] * sc * (cap < 1 ? 1.08 : 1)));
        }
        cv.strokeA(p, w, gilt, 1.25, y2);
      };
      for (const [q, ws, y2] of g.out) x2(q, ws, y2);
      if (acc) {
        const A =
          acc === 0x300
            ? [4, 68, -6, 80]
            : acc === 0x302
              ? [-9, 68, 0, 78, 9, 68]
              : acc === 0x327
                ? [0, 0, 4, -8, -4, -13]
                : acc === 0x308
                  ? null
                  : [-4, 68, 6, 80];
        if (A) {
          const q = d0(
            A.map((v, i) => (i & 1 ? v : v + Q2)),
            3,
          );
          x2(q, Array.from(K0(q.length / 2, (t) => (A.length > 4 ? 2.3 : 1.8 + 2 * t))));
        } else for (const o of [-9, 9]) x2([Q2 + o, 72, Q2 + o, 72.1], [4.5, 4.5], 1);
      }
    }
    if (p3 && style !== 'scale')
      for (let s = min(0.3 * cap, L / 2); s <= max(L / 2, L - 0.3 * cap); s += min(0.1, cap * 0.15)) {
        const [fx, fy, tx, ty] = frame(s0 + s);
        z0(fx - (ty * cap) / 2, fy + (tx * cap) / 2, 0.65 * cap + 0.2);
      }
  }
  if (g0.scale) u1(g0.scale, cv, p0, q0, z0, g0);
  if (style !== 'scale')
    for (const t of [].concat(g0.text || [])) q0(t.str, t.path, t.size || 1, t.align, !!(t.gilt ?? g0.gilt));
  if (style === 'border' && g0.corners !== false) corners(outline, cv, p0, n0, E0);
  let m0 = false,
    fm = null,
    ink = null;
  if (style === 'scroll') {
    fm = new Uint8Array(GN);
    for (let i = 0; i < GN; i++) fm[i] = gm[i] && n0[i] > 0 && p0.D[i] > b2 * 0.75 ? 1 : 0;
    ink = cv.cut.slice();
    m0 = f1(cv, p0, fm, g0, l3(seed));
    if (!m0) ink = null;
  }
  const data = new Uint8Array(N * 4),
    cut = cv.cut,
    body = cv.body,
    G = cv.gilt();
  let lipD = n0;
  if (m0) {
    lipD = n0.slice();
    for (let i = 0; i < GN; i++) n0[i] = min(n0[i], m0[i]);
    for (let it = 0; it < 2; it++) {
      const o = n0.slice();
      for (let i = gw + 1; i < GN - gw - 1; i++) n0[i] = (o[i] * 2 + o[i - 1] + o[i + 1] + o[i - gw] + o[i + gw]) / 6;
    }
  }
  const bw = style === 'border' ? 0.035 : 0.042;
  const sp = 0.085;
  let tile;
  if (m0) {
    tile = new Float32Array(65536);
    const R1 = l3(seed + 11);
    for (let n = 0; n < 1900; n++) {
      const X = R1() * 256,
        Y = R1() * 256,
        R = 3 + 2.2 * R1(),
        D = 0.55 + 0.45 * R1();
      for (let v = floor(Y - R); v <= Y + R; v++)
        for (let u = floor(X - R); u <= X + R; u++) {
          const q = (1 - ((u - X) ** 2 + (v - Y) ** 2) / (R * R)) * D,
            k = (v & 255) * 256 + (u & 255);
          if (q > tile[k]) tile[k] = q;
        }
    }
  }
  const ts = (8 / sp) * px,
    tg = px / gc;
  for (let j = 0; j < H; j++) {
    const v = (j + 0.5) * tg + 1.5,
      gj = floor(v),
      fv = v - gj,
      row = (floor(j * ts) & 255) * 256;
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!K1[k]) continue;
      const e = O0[k];
      if (e <= A0) continue;
      let c = cut[k],
        b = 0,
        r,
        lip = 0;
      let f = 0,
        gr = 0;
      if (m0) {
        const fd = e - b2;
        if (fd > -px) {
          const u = (i + 0.5) * tg + 1.5,
            gi = floor(u),
            fu = u - gi,
            q = gj * gw + gi;
          const rd =
            (n0[q] * (1 - fu) + n0[q + 1] * fu) * (1 - fv) + (n0[q + gw] * (1 - fu) + n0[q + gw + 1] * fu) * fv - 0.08;
          const ff = min(fd, rd);
          f = cl(ff / (px * 1.6) + 0.5);
          if (lipD[q] < 0.9 && abs(rd) < 0.2)
            lip = 0.6 * cl((fd - 0.05) / 0.1) * cl((0.9 - lipD[q]) * 5) * (1 - abs(rd + 0.1) / (0.03 + px * 0.5));
          if (f > 0) {
            b = f * (1 - body[k]);
            if (b > 0) {
              const st = tile[row + (floor(i * ts) & 255)];
              gr = 0.58 + 0.3 * st + 0.1 * (1 - cl(ff / 0.07));
            }
          }
        }
      }
      if (ink) c = max(c * f, ink[k]);
      let g = cl(c * 4) * (1 - b);
      r = max(gr * b, c * (1 - b));
      if (lip > r) {
        r = lip;
        g = max(g, cl(lip * 4));
      }
      if (border) {
        const u = 1 - abs(o1[k] - E0) / (bw + px * 0.5);
        if (u > 0) {
          const v = 0.75 * u * cl((e - A0) / 0.05);
          if (v > r) {
            r = v;
            b = 0;
          }
          g = max(g, cl(v * 4));
        }
      }
      const o = k * 4;
      data[o] = cl(r) * 255 + 0.5;
      data[o + 1] = g * 255 + 0.5;
      data[o + 2] = b * 255 + 0.5;
      if (G) data[o + 3] = G[k] * 255 + 0.5;
    }
  }
  return { width: W, height: H, data, rect: [x0, y0, x1, y1] };
}
function u1(S, cv, p0, q0, z0, g0) {
  const [cx, cy] = Array.isArray(S.center) ? S.center : [S.center.x, S.center.y];
  const r0 = min(S.r0, S.r1),
    r1 = max(S.r0, S.r1),
    a0 = S.a0,
    a1 = S.a1;
  const n = max(2, S.ticks | 0 || 11),
    span = a1 - a0,
    len = r1 - r0,
    sg = span < 0 ? -1 : 1,
    rm = (r0 + r1) / 2,
    am = (a0 + a1) / 2;
  const P = (r, a) => [cx + r * cos(a), cy + r * sin(a)];
  const R2 = (abs(span) * rm) / (n - 1);
  const hw = cl(R2 * 0.14, 0.022, 0.045);
  const S2 = (n - 1) / 2;
  for (let i = 0; i < n; i++) {
    const a = o0(a0, a1, i / (n - 1)),
      major = i === round(S2) || (n >= 15 && abs(i - S2) % 5 === 0);
    const T2 = major ? r0 : r0 + len * (n >= 7 ? 0.35 : 0);
    const p = d0([...P(T2, a), ...P(r1, a)], 0.05);
    cv.stroke(p, (t) => hw * (major ? 1.5 : 1) * (0.55 + 0.45 * t), major ? 1 : 0.85, !!S.gilt);
  }
  const q3 = [],
    m = max(8, ceil((abs(span) * r1) / 0.08));
  for (let i = 0; i <= m; i++) q3.push(...P(r1, o0(a0, a1, i / m)));
  cv.stroke(q3, max(0.022, hw * 0.7), 0.7, !!S.gilt);
  const L1 = (lo, hi, y3) => {
    if ((g0.style || 'scroll') !== 'scroll') return;
    const wall = (r, k) => {
      for (let e = 0; e < 1.2; e += 0.1) if (p0.get(p0.D, ...P(r + k * (e + 0.35), am)) < 0.45) return r + k * e;
      return r;
    };
    lo = wall(lo, -1);
    hi = wall(hi, 1);
    const c = (lo + hi) / 2,
      H = (hi - lo) / 2 + 0.35,
      R = min(H, 0.9),
      A = abs(span) * rm,
      p = max(-A / 2, y3 - R * 0.6);
    for (let d = -p; d <= A + p + 1e-6; d += 0.08)
      for (let o = R - H; o <= H - R + 0.3; o += 0.3) {
        const r = c + min(o, H - R),
          m = cl(d, 0, max(A, 0));
        z0(...P(r, a0 + sg * (m / rm + (d - m) / r)), R);
      }
  };
  const labels = S.labels || ['A', 'R'];
  if (!labels.length) return L1(r0, r1, 0.4);
  let cap = S.labelSize || cl(len * 0.8, 0.6, 1.2);
  const ok = (x, y, c) => {
    for (let q = 0; q < 8; q++)
      if (p0.get(p0.D, x + cos(q * 0.785) * c * 0.62, y + sin(q * 0.785) * c * 0.62) < A0 + 0.12) return false;
    return true;
  };
  const W0 = (c) =>
    [
      [a0, -sg],
      [a1, sg],
    ].map(([a, d]) => [
      [rm, a + (d * (c * 0.75 + 0.25)) / rm],
      [r1 + c * 0.6 + 0.2, a],
      [r0 - c * 0.6 - 0.2, a],
    ]);
  let chosen = null;
  for (let V0 = 0; V0 < 4 && !chosen; V0++) {
    const o = W0(cap);
    for (let q = 0; q < 3; q++)
      if (o.every((l) => l[q][0] > 0 && ok(...P(...l[q]), cap))) {
        chosen = o.map((l) => l[q]);
        break;
      }
    if (!chosen) cap *= 0.85;
  }
  if (!chosen) {
    cap = S.labelSize || cl(len * 0.8, 0.6, 1.2);
    chosen = W0(cap).map((l) => l[0]);
  }
  L1(
    min(r0 + 0.1, chosen[0][0] - cap * 0.55),
    max(r1 - 0.1, chosen[0][0] + cap * 0.55),
    abs(chosen[0][1] - a0) * rm + cap * 0.6 + 0.3,
  );
  const U2 = sin(am) < -0.2 ? -1 : 1;
  chosen.forEach(([r, a], i) => {
    if (!labels[i]) return;
    const [x, y] = P(r, a),
      ux = cos(a) * U2,
      uy = sin(a) * U2,
      tx = uy,
      ty = -ux;
    const bx = x - (ux * cap) / 2,
      by = y - (uy * cap) / 2;
    q0(
      labels[i],
      [
        [bx - tx * cap, by - ty * cap],
        [bx + tx * cap, by + ty * cap],
      ],
      cap,
      'center',
      !!(S.gilt ?? g0.gilt),
      false,
    );
  });
}
function corners(outline, cv, p0, n0, at) {
  const p = outline.slice(),
    n = p.length;
  if (
    p.reduce((A, a, i) => {
      const b = p[(i + 1) % n];
      return A + a[0] * b[1] - b[0] * a[1];
    }, 0) < 0
  )
    p.reverse();
  const e0 = [...p, p[0]].flatMap((q) => [q[0], q[1]]);
  const path = h0(e0),
    L = path.len,
    wrap = (s) => path.at(((s % L) + L) % L);
  let s = 0,
    last = -10;
  const d = 0.25;
  for (let i = 0; i < n; i++) {
    const a = wrap(s - d),
      b = wrap(s + d);
    let V2 = atan2(a[2] * b[3] - a[3] * b[2], a[2] * b[2] + a[3] * b[3]);
    if (V2 > 0.9 && s - last > 1) {
      last = s;
      let bx = -a[3] - b[3],
        by = a[2] + b[2];
      const l = b0(bx, by);
      bx /= l;
      by /= l;
      const W2 = (PI - V2) / 2,
        [X, Y] = p[i];
      const r3 = (at + 0.12) / sin(W2),
        ox = X + bx * r3,
        oy = Y + by * r3;
      const sz = 0.7;
      let p1 = p0.get(p0.D, ox + bx * sz, oy + by * sz) > 0.5;
      for (let q = 0; q <= 1 && p1; q += 0.25)
        if (n0[p0.idx(ox + bx * q * sz * 1.2, oy + by * q * sz * 1.2)] < 0) p1 = false;
      if (p1) {
        const w1 = atan2(by, bx),
          pt = (u, v) => [ox + bx * u - by * v, oy + by * u + bx * v];
        cv.stroke(d0([...pt(0, 0), ...pt(sz * 0.8, 0)], 0.04), (t) => 0.05 * B0(t));
        for (const k of [-1, 1]) {
          const g = w1 + k * (W2 - 0.12),
            c = cos(g),
            d = sin(g),
            P = (u, v) => [ox + c * u + d * k * v, oy + d * u - c * k * v];
          cv.stroke(
            m3(...P(0.08, 0), ...P(0.9, 0), ...P(0.75, 0.35), ...P(0.55, 0.22), 0.03),
            (t) => 0.01 + 0.03 * B0(t),
          );
        }
      }
    }
    const nx = p[(i + 1) % n];
    s += b0(nx[0] - p[i][0], nx[1] - p[i][1]);
  }
}
