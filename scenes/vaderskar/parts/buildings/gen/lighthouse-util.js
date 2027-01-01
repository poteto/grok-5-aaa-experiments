import { sub, mad, cross, dot, len, clamp, lerp, smooth, hash1, frame, RY, T, chain } from '../core/geo.js';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const pol = (r, a, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
export const wrapA = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

export const onRing = (r, a, y) => chain(T(Math.sin(a) * r, y, Math.cos(a) * r), RY(a));

export function n1(x, s = 0) {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return lerp(hash1(i, s), hash1(i + 1, s), u);
}

export function grid(g, nu, nv, fn, flip = false) {
  const base = g.nv,
    o = { p: [0, 0, 0], n: [0, 1, 0], u: 0, v: 0 };
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      fn(i / nu, j / nv, o, i, j);
      g.vert(o.p[0], o.p[1], o.p[2], o.n[0], o.n[1], o.n[2], o.u, o.v);
    }
  const W = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = base + j * W + i;
      if (flip) g.quadI(a, a + W, a + W + 1, a + 1);
      else g.quadI(a, a + 1, a + W + 1, a + W);
    }
  return base;
}

export function poly3(g, P, n) {
  const b = g.nv,
    e = cross(sub(P[1], P[0]), sub(P[2], P[0]));
  for (const p of P) g.vert(p[0], p[1], p[2], n[0], n[1], n[2], p[0] + p[2] * 0.7, p[1] + p[2] * 0.7);
  const fw = dot(e, n) >= 0;
  for (let i = 1; i < P.length - 1; i++) fw ? g.tri(b, b + i, b + i + 1) : g.tri(b, b + i + 1, b + i);
}

export function rod(g, a, b, r, seg = 6, caps = false) {
  g.tube([a, b], r, { seg, caps });
}

export function blk(g, x0, y0, z0, x1, y1, z1, bev = 0.006, skip = '') {
  if (g.lod === 0 && bev > 0) {
    const sk = [];
    for (const ch of skip) sk.push((ch === ch.toUpperCase() ? '+' : '-') + ch.toLowerCase());
    g.rboxAt(
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      Math.abs(x1 - x0),
      Math.abs(y1 - y0),
      Math.abs(z1 - z0),
      bev,
      Infinity,
      { bs: 1, skip: sk },
    );
  } else g.bx(x0, y0, z0, x1, y1, z1, { skip });
}

export function facets(g, corners, prof, opt = {}) {
  const N = corners.length,
    nu = opt.nu || 1;
  for (let k = 0; k < N; k++) {
    if (opt.skip && opt.skip(k)) continue;
    const a0 = corners[k],
      a1 = corners[(k + 1) % N] + (k === N - 1 ? TAU : 0),
      am = (a0 + a1) / 2;
    let acc = 0;
    for (let s = 0; s < prof.length - 1; s++) {
      const [r0, y0] = prof[s],
        [r1, y1] = prof[s + 1];
      const A = pol(r0, a0, y0),
        B = pol(r0, a1, y0),
        C = pol(r1, a1, y1),
        D = pol(r1, a0, y1);
      const ch = Math.cos((a1 - a0) / 2);
      const dr = (r1 - r0) * ch,
        dy = y1 - y0,
        L = Math.hypot(dr, dy) || 1e-6;
      const nr = dy / L,
        ny = -dr / L,
        n = [Math.sin(am) * nr, ny, Math.cos(am) * nr];
      const nv = opt.nv ? Math.max(1, Math.round(L / opt.nv)) : 1;
      const w = len(sub(B, A));
      if (opt.pre) opt.pre(k, s, am);
      grid(g, nu, nv, (u, t, o) => {
        for (let c = 0; c < 3; c++) o.p[c] = lerp(lerp(A[c], B[c], u), lerp(D[c], C[c], u), t);
        o.n[0] = n[0];
        o.n[1] = n[1];
        o.n[2] = n[2];
        o.u = u * w + k * 3.1;
        o.v = acc + t * L;
        if (opt.fn) opt.fn(k, u, t, o, s, am, w);
      });
      acc += L;
    }
  }
}

export function revolve(g, prof, seg, fn = null, a0 = 0, a1 = TAU) {
  g.lathe(
    prof,
    seg,
    fn ? (r, y, ang, o, idx) => fn(r, y, ang + Math.PI / 2, o, idx) : null,
    a0 - Math.PI / 2,
    a1 - Math.PI / 2,
  );
}

export function fillet(P, r, n = 3) {
  if (P.length < 3) return P;
  const out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = sub(P[i - 1], P[i]),
      b = sub(P[i + 1], P[i]);
    const la = len(a),
      lb = len(b),
      d = Math.min(r, la * 0.45, lb * 0.45);
    const A = mad(P[i], a, d / la),
      B = mad(P[i], b, d / lb);
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        s = 1 - t;
      out.push([0, 1, 2].map((c) => s * s * A[c] + 2 * s * t * P[i][c] + t * t * B[c]));
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

export function bolt(g, x, y, z, r = 0.012) {
  const b = g.nv,
    h = r * 0.7;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU,
      c = Math.cos(a),
      s = Math.sin(a);
    g.vert(x + c * r, y + s * r, z, c, s, 0.3, i * 0.01, 0);
    g.vert(x + c * r * 0.8, y + s * r * 0.8, z + h, c * 0.5, s * 0.5, 1, i * 0.01, h);
  }
  for (let i = 0; i < 6; i++) {
    const i0 = b + i * 2,
      i1 = b + ((i + 1) % 6) * 2;
    g.quadI(i0, i1, i1 + 1, i0 + 1);
  }
  for (let i = 1; i < 5; i++) g.tri(b + 1, b + i * 2 + 1, b + i * 2 + 3);
}

export class Weather {
  constructor(seed, wrap = 0) {
    this.seed = seed;
    this.wrap = wrap;
    this.runs = [];
    this.spots = [];
  }
  run(u, v, len, w, k, kind = 0) {
    this.runs.push({ u, v, len, w, k, kind, ph: this.runs.length * 1.37 + this.seed });
    return this;
  }
  spot(u, v, ru, rv, k, kind = 0) {
    this.spots.push({ u, v, ru, rv, k, kind });
    return this;
  }
  du(a, b) {
    let d = a - b;
    if (this.wrap) {
      d = (((d % this.wrap) + this.wrap * 1.5) % this.wrap) - this.wrap / 2;
    }
    return d;
  }
  at(u, v, out, soft = 0) {
    out[0] = out[1] = out[2] = 0;
    for (const r of this.runs) {
      const d = r.v - v;
      if (d < -r.w || d > r.len) continue;
      let x = this.du(u, r.u);
      if (Math.abs(x) > r.w * 4 + soft + 0.1) continue;
      const t = Math.max(d, 0) / r.len;
      x -= (n1(d * 3 + r.ph, 5) - 0.5) * r.w * 1.6 * t;
      const w = r.w * (0.7 + 0.9 * t) + soft;
      const q = Math.abs(x) / w;
      if (q > 1.6) continue;
      const head = d < 0 ? 1 + d / r.w : 1;
      const f = (1 - smooth(0.2, 1.6, q)) * Math.pow(1 - t, 1.3) * head * r.k * ((r.w / w) * 0.6 + 0.4);
      out[r.kind] = Math.max(out[r.kind], f);
    }
    for (const s of this.spots) {
      const x = this.du(u, s.u) / s.ru,
        y = (v - s.v) / s.rv,
        q = x * x + y * y;
      if (q < 1) out[s.kind] = Math.max(out[s.kind], (1 - q) * s.k);
    }
    return out;
  }
}

export const RUST = [0.3, 0.13, 0.05],
  RUSTD = [0.16, 0.065, 0.03],
  GRIME = [0.36, 0.34, 0.3],
  SALT = [0.62, 0.62, 0.6];

export function stain(base, w, out = [0, 0, 0]) {
  let r = base[0],
    g = base[1],
    b = base[2];
  const gr = clamp(w[1]);
  r *= 1 - gr * 0.55;
  g *= 1 - gr * 0.58;
  b *= 1 - gr * 0.64;
  const ru = clamp(w[0]);
  r = lerp(r, r * 0.62 + 0.06, ru);
  g = lerp(g, g * 0.36 + 0.03, ru);
  b = lerp(b, b * 0.2 + 0.015, ru);
  const sa = clamp(w[2]);
  r = lerp(r, SALT[0], sa);
  g = lerp(g, SALT[1], sa);
  b = lerp(b, SALT[2], sa);
  out[0] = r;
  out[1] = g;
  out[2] = b;
  return out;
}
