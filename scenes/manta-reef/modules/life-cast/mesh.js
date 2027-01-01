const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function curve(K) {
  const n = K.length,
    d = [],
    m = [];
  for (let i = 0; i < n - 1; i++) d.push((K[i + 1][1] - K[i][1]) / (K[i + 1][0] - K[i][0]));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  m.push(d[n - 2]);
  return (x) => {
    if (x <= K[0][0]) return K[0][1];
    if (x >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (K[i + 1][0] < x) i++;
    const h = K[i + 1][0] - K[i][0],
      t = (x - K[i][0]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * K[i][1] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (3 * t2 - 2 * t3) * K[i + 1][1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}

export function path(P) {
  const n = P.length - 1;
  return (u) => {
    const f = clamp(u, 0, 1) * n,
      i = Math.min(Math.floor(f), n - 1),
      t = f - i;
    const a = P[Math.max(i - 1, 0)],
      b = P[i],
      c = P[i + 1],
      e = P[Math.min(i + 2, n)];
    return [0, 1].map(
      (k) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - e[k]) * t * t +
          (3 * b[k] - a[k] - 3 * c[k] + e[k]) * t * t * t),
    );
  };
}

export function bodyShape(S) {
  const top = curve(S.top),
    bot = curve(S.bot),
    wid = curve(S.wid);
  const gillS = (h) => S.gill.s + S.gill.bulge * (1 - (h + 0.15) ** 2) - 0.01 * h;
  function at(s, th) {
    const T = top(s),
      B = bot(s),
      W = wid(s);
    const h = Math.cos(th),
      sn = Math.sin(th);
    const M = mix(B, T, S.mid);
    const y = h >= 0 ? M + (T - M) * h : M + (M - B) * h;
    const n = h >= 0 ? S.nTop : S.nBot;
    let x = W * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(h), n)), 1 / n);
    const g = s - gillS(h),
      gm = sstep(0.75, 0.2, h) * sstep(-0.95, -0.5, h);
    const plate = sstep(0.012, -0.006, g) * sstep(-0.12, -0.01, g);
    x *= 1 + S.gill.amp * plate * gm - 0.05 * gm * Math.exp(-((g - 0.015) ** 2) / 0.0002);
    const de = Math.hypot(s - S.eye.s, y - S.eye.y) / S.eye.r;
    x -= S.eye.r * 0.28 * sstep(1.25, 0.6, de) * sstep(0.2, 0.6, sn);
    const mo = S.mouth,
      my = mix(mo.y0, mo.y1, clamp(s / mo.s1, 0, 1)),
      dm = (y - my) / mo.lip,
      mk = sstep(mo.s1 * 1.1, mo.s1 * 0.7, s);
    x *= 1 - 0.18 * mk * Math.exp(-dm * dm * 2);
    x *= 1 + 0.08 * mk * Math.exp(-((Math.abs(dm) - 1.3) ** 2));
    if (S.keel)
      x += S.keel * sstep(S.end - 0.2, S.end - 0.05, s) * sstep(S.end + 0.01, S.end - 0.02, s) * Math.exp(-h * h * 8);
    return { x, y, h, g: plate * gm };
  }
  const xAt = (s, y) => {
    const T = top(s),
      B = bot(s),
      M = mix(B, T, S.mid);
    const h = clamp(y >= M ? (y - M) / (T - M) : (y - M) / (M - B), -1, 1);
    return at(s, Math.acos(h)).x;
  };
  const hAt = (s, y) => {
    const T = top(s),
      B = bot(s),
      M = mix(B, T, S.mid);
    return y >= M ? (y - M) / Math.max(T - M, 1e-4) : (y - M) / Math.max(M - B, 1e-4);
  };
  return { top, bot, wid, at, xAt, hAt, gillS };
}

class B {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  add(p, n, uv, c, e) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], c[0], c[1], c[2], c[3], e[0], e[1], e[2], e[3]);
    return this.n++;
  }
  grid(nu, nv, fn, { wrap = false, flip = false } = {}) {
    const base = this.n,
      P = [];
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const r = fn(i, j);
        P.push(r[0]);
        this.add(r[0], [0, 1, 0], r[1], r[2], r[3]);
      }
    const id = (i, j) => i * (nv + 1) + j;
    const N = P.map(() => [0, 0, 0]);
    const tri = (a, b, c) => {
      if (flip) [b, c] = [c, b];
      const n = cross(sub(P[b], P[a]), sub(P[c], P[a]));
      for (const k of [a, b, c]) {
        N[k][0] += n[0];
        N[k][1] += n[1];
        N[k][2] += n[2];
      }
      this.i.push(base + a, base + b, base + c);
    };
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        tri(id(i, j), id(i + 1, j), id(i + 1, j + 1));
        tri(id(i, j), id(i + 1, j + 1), id(i, j + 1));
      }
    if (wrap)
      for (let i = 0; i <= nu; i++) {
        const a = N[id(i, 0)],
          b = N[id(i, nv)];
        for (let k = 0; k < 3; k++) a[k] = b[k] = a[k] + b[k];
      }
    N.forEach((n, k) => {
      const q = norm(n),
        o = (base + k) * 16 + 3;
      this.v[o] = q[0];
      this.v[o + 1] = q[1];
      this.v[o + 2] = q[2];
    });
    return base;
  }
}

export function finTip(F, sh) {
  const sg = F.part === 3 ? 1 : -1,
    edge = sg > 0 ? sh.top : sh.bot,
    n = F.hs.length - 1;
  return F.hs.map((h, i) => {
    const a = i / n,
      s0 = mix(F.s0, F.s1, a);
    return [s0 + h * F.rake + F.trail * a * a, edge(s0) + sg * h];
  });
}

export function texWindow(S) {
  const sh = bodyShape(S);
  let Y = 0.1,
    X = 1.0;
  for (const F of S.fins)
    for (const [s, y] of finTip(F, sh)) {
      Y = Math.max(Y, Math.abs(y));
      X = Math.max(X, s);
    }
  for (const [s, y] of S.tail.edge) {
    Y = Math.max(Y, Math.abs(y));
    X = Math.max(X, s);
  }
  return [X + 0.03, Y + 0.03];
}

export function buildMesh(S, q = 1) {
  const sh = bodyShape(S),
    b = new B();
  const R = (n, lo = 2) => Math.max(lo, Math.round(n * q));
  const Z = (s) => 0.5 - s;
  const nu = R(72, 12),
    nv = R(40, 8);
  const sOf = (i) => {
    const u = i / nu;
    return S.end * (u * 0.75 + 0.25 * u * u * (1.6 - 0.6 * u));
  };
  b.grid(
    nu,
    nv,
    (i, j) => {
      const s = i === nu ? S.end : sOf(i);
      const th = (j / nv) * Math.PI * 2,
        side = th <= Math.PI ? 1 : -1,
        t = th <= Math.PI ? th : 2 * Math.PI - th;
      const a = sh.at(s, t);
      const cap = i === nu ? 0.35 : 1;
      const ao = 1 - 0.25 * sstep(0.7, 1, -a.h) * 0.5;
      return [
        [a.x * side * cap, a.y, Z(s)],
        [s, a.h],
        [Math.sin(t), a.g, 0, ao],
        [0, 0, side, 0],
      ];
    },
    { wrap: true, flip: true },
  );
  {
    const y0 = 0.5 * (sh.top(0) + sh.bot(0));
    const c = b.add([0, y0, Z(-0.004)], [0, 0, 1], [0, 0], [0, 0, 0, 1], [0, 0, 1, 0]);
    for (let j = 0; j < nv; j++) b.i.push(c, j + 1, j);
  }
  const E = S.eye,
    ex = sh.xAt(E.s, E.y);
  const slope = (sh.xAt(E.s + 0.02, E.y) - sh.xAt(E.s - 0.02, E.y)) / 0.04;
  const slopeY = (sh.xAt(E.s, E.y + 0.02) - sh.xAt(E.s, E.y - 0.02)) / 0.04;
  const info = { eye: [ex, E.y, Z(E.s), E.r] };
  for (const side of [1, -1]) {
    const ax = norm([side, -slopeY * 0.6, slope * 0.8 + 0.08]);
    const fw = norm(cross([0, 1, 0], ax).map((v) => -v * side));
    const up = norm(cross(ax, fw).map((v) => v * side));
    const rr = E.r * 1.25,
      c0 = [
        side * ex - ax[0] * rr * (1 - E.out * 0.8),
        E.y - ax[1] * rr * (1 - E.out * 0.8),
        Z(E.s) - ax[2] * rr * (1 - E.out * 0.8),
      ];
    const nr = R(6, 2),
      na = R(20, 6);
    const base = b.grid(
      nr,
      na,
      (i, j) => {
        const r = (i / nr) * 1.0,
          a = (j / na) * Math.PI * 2,
          u = Math.cos(a) * r,
          v = Math.sin(a) * r;
        const k = ((r * E.r) / rr) * 1.05,
          w = Math.sqrt(Math.max(0, 1 - k * k));
        const d = [0, 1, 2].map((e) => ax[e] * w + (fw[e] * u + up[e] * v) * (E.r / rr) * 1.05);
        return [[0, 1, 2].map((e) => c0[e] + d[e] * rr), [u, v], [0, 0, 0, 1], [1, 0, side, 0]];
      },
      { wrap: true, flip: side < 0 },
    );
    for (let k = base; k < b.n; k++) {
      const o = k * 16;
      const d = norm([b.v[o] - c0[0], b.v[o + 1] - c0[1], b.v[o + 2] - c0[2]]);
      b.v[o + 3] = d[0];
      b.v[o + 4] = d[1];
      b.v[o + 5] = d[2];
    }
  }
  const opaque = b.i.length;
  for (const F of S.fins) {
    const sg = F.part === 3 ? 1 : -1,
      edge = sg > 0 ? sh.top : sh.bot,
      tip = path(finTip(F, sh));
    const na = R(Math.max(16, F.hs.length * 5), 5),
      nr = R(7, 2);
    b.grid(
      na,
      nr,
      (i, j) => {
        const a = i / na,
          v = j / nr,
          s0 = mix(F.s0, F.s1, a),
          y0 = edge(s0) - sg * 0.012;
        const [s1, y1] = tip(a);
        const s = mix(s0, s1, v) - 0.08 * (s1 - s0) * Math.sin(Math.PI * v),
          y = mix(y0, y1, v);
        return [
          [0, y, Z(s)],
          [a, v],
          [a * F.rays, s0, y0, F.wave],
          [F.part, v, 0, F.fold],
        ];
      },
      { flip: sg < 0 },
    );
  }
  {
    const T = S.tail,
      half = T.edge,
      full = [
        ...half,
        ...half
          .slice(0, -1)
          .reverse()
          .map(([s, y]) => [s, -y]),
      ];
    const edge = path(full);
    const leadU = path([[T.root, T.h], ...T.lead, half[0]]);
    const na = R(36, 8),
      nr = R(10, 3);
    b.grid(na, nr, (i, j) => {
      const a = i / na,
        v = j / nr,
        c = 1 - 2 * a;
      const y0 = c * T.h,
        [s1, y1] = edge(a);
      let s = mix(T.root, s1, v),
        y = mix(y0, y1, v);
      const L = leadU(v),
        w = Math.abs(c) ** 3;
      s = mix(s, L[0], w);
      y = mix(y, Math.sign(c) * L[1], w);
      return [
        [0, y, Z(s)],
        [a, v],
        [a * T.rays, T.root, y0, 0],
        [2, v, 0, 0],
      ];
    });
  }
  const paired = (F, part, s, y, x, tilt) => {
    const edge = path(F.edge),
      na = R(16, 4),
      nr = R(8, 2);
    for (const side of [1, -1]) {
      b.grid(
        na,
        nr,
        (i, j) => {
          const a = i / na,
            v = j / nr;
          const r0 = [(a - 0.5) * F.base * tilt, (0.5 - a) * F.base * (1 - tilt * 0.6)];
          const [e0, e1] = edge(a);
          const bk = mix(r0[0], e0, v),
            up = mix(r0[1], e1, v);
          const len = Math.hypot(bk, up);
          const out = len * Math.sin(F.open) + 0.004 + 0.01 * Math.sin(Math.PI * a) * v;
          const p = [side * (x + out), y + up, Z(s + bk * Math.cos(F.open))];
          return [p, [a, v], [a * F.rays, s, y, x], [part, v, side, 0]];
        },
        { flip: side < 0 },
      );
    }
  };
  const P = S.pect,
    px = sh.xAt(P.s, P.y) * 0.97;
  paired(P, 5, P.s, P.y, px, P.tilt);
  info.pect = [px, P.y, Z(P.s), Math.max(...P.edge.map((e) => Math.hypot(...e)))];
  const V = S.pelvic,
    vy = sh.bot(V.s) + 0.012,
    vx = Math.max(0.008, sh.xAt(V.s, vy + 0.01) * 0.7);
  paired(V, 6, V.s, vy, vx, 0.9);
  info.pelvic = [vx, vy, Z(V.s), 0.1];
  if (S.streamer) {
    const Q = S.streamer,
      n = R(16, 6);
    b.grid(n, 1, (i, j) => {
      const v = i / n,
        w = (j - 0.5) * Q.w * (1 - 0.75 * v);
      const s = Q.s + Q.len * v,
        y = Q.y + 0.2 * Math.sin(v * 2.4) - 0.2 * v * v + w;
      return [
        [0, y, Z(s)],
        [j, v],
        [0, Q.s, Q.y, 0],
        [8, v, 0, 0],
      ];
    });
  }
  if (S.barbel) {
    const s = 0.05,
      y = sh.bot(s) + 0.008,
      n = R(10, 4);
    for (const side of [1, -1])
      for (const k of [0, 1])
        b.grid(n, 1, (i, j) => {
          const v = i / n,
            w = (j - 0.5) * 0.014 * (1 - 0.7 * v),
            L = S.barbel * v;
          const p = [
            side * (0.012 + 0.05 * v) + (k ? w : 0),
            y - L * 0.8 + (k ? 0 : w),
            Z(s + L * 0.6 - 0.03 * Math.sin(v * 3)),
          ];
          return [p, [j, v], [0, s, y, 0.012], [7, v, side, 0]];
        });
  }
  return { vertices: new Float32Array(b.v), indices: new Uint32Array(b.i), count: b.i.length, opaque, info };
}
