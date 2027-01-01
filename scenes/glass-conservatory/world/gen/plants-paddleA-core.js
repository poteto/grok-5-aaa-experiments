import {
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  anyPerp,
  makeRng,
  clamp,
  mix,
  ss,
  noise,
  UP,
  TAU,
  resample,
} from './plants-flora.js';

export const g1 = (r) => clamp(r.gauss(), -2.2, 2.2);
export const hz = (a) => [Math.cos(a), 0, Math.sin(a)];
export const angDiff = (a, b) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
export const orth = (v, t) => {
  const o = madd(v, t, -dot(v, t));
  const l = len(o);
  return l < 1e-5 ? anyPerp(t) : scale(o, 1 / l);
};
export const leafCol = (c, k) => scale(c, k);

export function context(B, S, dflt) {
  const h = clamp(Number.isFinite(S.h) ? S.h : 2, 0.15, 20),
    r = clamp(Number.isFinite(S.r) && S.r > 0 ? S.r : h * 0.45, h * 0.08, h * 2);
  const f = (v, d) => clamp(Number.isFinite(v) ? v : d);
  const q = f(S.q, 0.5),
    cap = Number.isFinite(S.cap) && S.cap > 0 ? S.cap : dflt(h, q);
  const rng = makeRng((((S.seed ?? 1) * 2246822519) ^ 0x51ed27) >>> 0 || 3);
  let L = S.L && Number.isFinite(S.L[0] + S.L[1] + S.L[2]) && len(S.L) > 1e-4 ? norm(S.L) : UP;
  if (L[1] < 0.25) L = norm([L[0], 0.25 * Math.max(0.3, len([L[0], 0, L[2]])), L[2]]);
  const side = Math.hypot(L[0], L[2]),
    laz = Math.atan2(L[2], L[0]);
  let off = S.off && Number.isFinite(S.off[0] + S.off[1]) ? [S.off[0], S.off[1]] : [0, 0];
  const ol = Math.hypot(off[0], off[1]),
    om = Math.max(0.75 * r, 0.45 * h);
  if (ol > om) off = [(off[0] * om) / ol, (off[1] * om) / ol];
  const env = B.env,
    p = [B.p[0], B.p[1], B.p[2]];
  const C = {
    B,
    S,
    env,
    boost: S.hero ? 1.3 : 1 + 0.25 * ss(0.7, 0.9, q),
    p,
    h,
    r,
    q,
    cap,
    rng,
    L,
    side,
    laz,
    off,
    I: f(S.I, 0.6),
    age: f(S.age, 0.6),
    stress: f(S.stress, 0.15),
    care: f(S.care, 0.3),
    moist: f(S.moist, 0.6),
    hero: !!S.hero,
    discs: [],
    cols: [],
    perch: 0,
    maxPerch: 3,
    maxNodes: 60,
  };
  const f0 = Math.min(env.free(p[0], p[1] + 0.1 * h, p[2]), env.free(p[0], p[1] + 0.3 * h, p[2]));
  C.slack = f0 < 0.06 * h ? 0.06 * h - f0 : 0;
  C.f0 = f0;
  C.open = env.kind === 'open';
  C.free = (x, y, z) => {
    return (
      env.free(x, y, z) +
      C.slack * (1 - 0.5 * ss(0.1 * h, 0.8 * Math.max(h, r), Math.hypot(x - p[0], y - p[1], z - p[2])))
    );
  };
  C.ground = (x, z) => {
    const g = env.ground(x, z);
    return Number.isFinite(g) ? Math.max(g, env.water > -50 ? env.water + 0.03 : -1e9) : p[1];
  };
  let top = h;
  for (let k = 3; k <= 12; k++) {
    const yy = (h * k) / 12;
    if (C.free(p[0], p[1] + yy, p[2]) < 0.02 * h) {
      top = Math.max(0.35 * h, (h * (k - 1)) / 12);
      break;
    }
  }
  C.H = top;
  let ax = 0,
    az = 0;
  const yy = p[1] + 0.6 * top;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    let m = 0;
    for (const s of [0.4, 0.8, 1.1])
      m += clamp(
        C.free(p[0] + off[0] * 0.5 + Math.cos(a) * r * s, yy, p[2] + off[1] * 0.5 + Math.sin(a) * r * s) / (0.3 * r),
        -1,
        1,
      );
    ax += (m * Math.cos(a)) / 3;
    az += (m * Math.sin(a)) / 3;
  }
  C.away = Math.atan2(az, ax);
  C.awayK = clamp(Math.hypot(ax, az) / 5);
  C.toward = (a, k) => a + Math.sin(clamp(angDiff(laz, a), -2.6, 2.6) * 1.2) * clamp(k * side * 1.3, 0, 0.7);
  C.wild = clamp(0.25 + 0.75 * (1 - C.care) + 0.5 * C.stress);
  C.node = (parent, kind, pts, o) => {
    if (B.nodes.length >= C.maxNodes) {
      B.bind(parent);
      return parent;
    }
    return B.node(parent, kind, pts.length > 10 ? resample(pts, 7) : pts, o);
  };
  C.perch1 = (pos, up, rad, sway) => {
    if (C.perch < C.maxPerch) {
      C.perch++;
      B.anchor('perch', pos, up, rad, sway);
    }
  };
  return C;
}

export function chroma(B, col, age, amt = 0.1) {
  const r = B.rng,
    v = 1 + (r() - 0.5) * 2 * amt,
    y = clamp(1 - age / 0.3),
    o = clamp((age - 0.55) / 0.45),
    h = (r() - 0.5) * amt * 0.8;
  return [
    col[0] * B.tint[0] * v * (1.04 + 0.14 * y + 0.12 * o + h),
    col[1] * B.tint[1] * v * (1.01 + 0.14 * y),
    col[2] * B.tint[2] * v * (0.98 + 0.06 * y),
  ];
}

export class Em {
  constructor(B, m) {
    this.B = B;
    this.m = m;
    this.c = [0.05, 0.08, 0.03];
    this.ao = 1;
    this.sw = 0;
    this.fl = 0;
    this.ex = [0, 0.4, 0.5, 0.6];
    this.ph = B.phase;
    this.st = 0.5;
    this.sync();
  }
  sync() {
    this.st = clamp(this.B.stiff + this.B.var);
  }
  mat(mode, dmg, age, rnd, tr) {
    this.ex = [mode + clamp(dmg, 0, 0.98) * 0.99, clamp(age), rnd, clamp(tr)];
  }
  v(x, y, z, u, v) {
    const c = this.c;
    return this.put(x, y, z, u, v, c[0], c[1], c[2]);
  }
  put(x, y, z, u, v, r, g, b) {
    const m = this.m;
    if (m.n >= m.cap) m.grow();
    const d = m.d,
      o = m.n * 20;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = z;
    d[o + 3] = 0;
    d[o + 4] = 1;
    d[o + 5] = 0;
    d[o + 6] = u;
    d[o + 7] = v;
    d[o + 8] = r;
    d[o + 9] = g;
    d[o + 10] = b;
    d[o + 11] = this.ao < 0.85 ? 0.85 : this.ao > 1 ? 1 : this.ao;
    d[o + 12] = this.sw < 0 ? 0 : this.sw > 1 ? 1 : this.sw;
    d[o + 13] = this.ph;
    d[o + 14] = (this.fl < 0 ? 0 : this.fl > 1 ? 1 : this.fl) * 0.5;
    d[o + 15] = this.st;
    const e = this.ex;
    d[o + 16] = e[0];
    d[o + 17] = e[1];
    d[o + 18] = e[2];
    d[o + 19] = e[3];
    return m.n++;
  }
  mesh(b, nu, nv, flip = false, alt = false) {
    const m = this.m,
      w = nu + 1;
    while (m.ni + nu * nv * 6 + 12 > m.idx.length) {
      const i = new Uint32Array(m.idx.length * 2);
      i.set(m.idx);
      m.idx = i;
    }
    const I = m.idx,
      D = m.d,
      d2 = (i, j) => (D[i] - D[j]) ** 2 + (D[i + 1] - D[j + 1]) ** 2 + (D[i + 2] - D[j + 2]) ** 2;
    let n = m.ni;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = b + j * w + i,
          c = a + w;
        let sw = false;
        if (alt === 2) sw = d2(a * 20, c * 20 + 20) > d2(a * 20 + 20, c * 20);
        else if (alt) sw = ((i + j) & 1) === 1;
        if (sw) {
          if (flip) {
            I[n++] = a;
            I[n++] = c;
            I[n++] = a + 1;
            I[n++] = a + 1;
            I[n++] = c;
            I[n++] = c + 1;
          } else {
            I[n++] = a;
            I[n++] = a + 1;
            I[n++] = c;
            I[n++] = a + 1;
            I[n++] = c + 1;
            I[n++] = c;
          }
        } else if (flip) {
          I[n++] = a;
          I[n++] = c;
          I[n++] = c + 1;
          I[n++] = a;
          I[n++] = c + 1;
          I[n++] = a + 1;
        } else {
          I[n++] = a;
          I[n++] = a + 1;
          I[n++] = c + 1;
          I[n++] = a;
          I[n++] = c + 1;
          I[n++] = c;
        }
      }
    m.ni = n;
  }
}
export function smoothN(m, v0, i0) {
  const d = m.d,
    I = m.idx;
  for (let o = v0 * 20, e = m.n * 20; o < e; o += 20) {
    d[o + 3] = 0;
    d[o + 4] = 0;
    d[o + 5] = 0;
  }
  for (let t = i0; t < m.ni; t += 3) {
    const a = I[t] * 20,
      b = I[t + 1] * 20,
      c = I[t + 2] * 20,
      ux = d[b] - d[a],
      uy = d[b + 1] - d[a + 1],
      uz = d[b + 2] - d[a + 2],
      vx = d[c] - d[a],
      vy = d[c + 1] - d[a + 1],
      vz = d[c + 2] - d[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    d[a + 3] += nx;
    d[a + 4] += ny;
    d[a + 5] += nz;
    d[b + 3] += nx;
    d[b + 4] += ny;
    d[b + 5] += nz;
    d[c + 3] += nx;
    d[c + 4] += ny;
    d[c + 5] += nz;
  }
  for (let o = v0 * 20 + 3, e = m.n * 20; o < e; o += 20) {
    const l = Math.sqrt(d[o] * d[o] + d[o + 1] * d[o + 1] + d[o + 2] * d[o + 2]);
    if (l < 1e-20) {
      d[o] = 0;
      d[o + 1] = 1;
      d[o + 2] = 0;
      continue;
    }
    d[o] /= l;
    d[o + 1] /= l;
    d[o + 2] /= l;
  }
}
export function patch(E, nu, nv, fn, flip = false) {
  const m = E.m,
    b = m.n,
    i0 = m.ni;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = fn(i, j);
      E.v(p[0], p[1], p[2], p[3], p[4]);
    }
  E.mesh(b, nu, nv, flip, 2);
  smoothN(m, b, i0);
  return b;
}

export function elastica(el0, k0, K, W) {
  const n = k0.length,
    th = new Float64Array(n),
    x = new Float64Array(n + 1),
    M = new Float64Array(n),
    ds = 1 / n;
  let a = el0,
    totW = 0;
  for (let i = 0; i < n; i++) {
    a += k0[i];
    th[i] = a;
    totW += W[i];
  }
  const steps = totW > 6 ? 4 : totW > 2 ? 2 : 1,
    rel = clamp(1.6 / (1 + (totW * 0.35) / Math.max(0.3, K[n >> 1])), 0.18, 0.7);
  for (let st = 1; st <= steps; st++) {
    const lam = st / steps;
    for (let it = 0; it < 12; it++) {
      x[0] = 0;
      for (let i = 0; i < n; i++) x[i + 1] = x[i] + Math.cos(th[i]) * ds;
      let sw = 0,
        swx = 0;
      for (let i = n - 1; i >= 0; i--) {
        sw += W[i];
        swx += W[i] * 0.5 * (x[i] + x[i + 1]);
        M[i] = swx - sw * x[i];
      }
      a = el0;
      for (let i = 0; i < n; i++) {
        a += k0[i] - clamp(((lam * M[i]) / K[i]) * ds, -0.6, 0.6);
        if (a < -1.62) a = -1.62;
        if (a > 1.75) a = 1.75;
        th[i] += (a - th[i]) * rel;
      }
    }
  }
  return th;
}

export function lift(p, az, th, L, yaw = 0) {
  const n = th.length,
    ds = L / n,
    pts = [p.slice()];
  let c = p;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n,
      A = az + yaw * t ** 1.5,
      ce = Math.cos(th[i]) * ds;
    c = [c[0] + Math.cos(A) * ce, c[1] + Math.sin(th[i]) * ds, c[2] + Math.sin(A) * ce];
    pts.push(c);
  }
  return pts;
}

export class Spine {
  constructor(pts, az, roll = 0, twist = 0, twistFrom = 0, tw0 = 0.6) {
    const n = pts.length - 1;
    this.n = n;
    this.P = pts;
    this.T = [];
    this.N = [];
    const side = cross(UP, [Math.cos(az), 0, Math.sin(az)]);
    let S0 = side;
    const A = (this.A = new Float64Array((n + 1) * 12));
    this.seg = len(sub(pts[1], pts[0]));
    for (let i = 0; i <= n; i++) {
      const T = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
      S0 = orth(S0, T);
      const t = i / n,
        a =
          roll * ss(0, Math.max(0.05, twistFrom + 0.15), t) +
          twist * ss(twistFrom * tw0, tw0 > 0.7 ? Math.min(1, twistFrom + 0.35) : 1, t);
      let N = cross(T, S0),
        S = S0;
      if (a) {
        const c = Math.cos(a),
          s = Math.sin(a);
        S = [S0[0] * c + N[0] * s, S0[1] * c + N[1] * s, S0[2] * c + N[2] * s];
        N = cross(T, S);
      }
      this.T.push(T);
      this.N.push(N);
      const b = i * 12,
        p = pts[i];
      for (let k = 0; k < 3; k++) {
        A[b + k] = p[k];
        A[b + 3 + k] = T[k];
        A[b + 6 + k] = S[k];
        A[b + 9 + k] = N[k];
      }
    }
  }
  at(t, o = new Float64Array(12)) {
    const n = this.n;
    let f = t * n,
      ext = 0;
    if (f < 0) {
      ext = f;
      f = 0;
    } else if (f > n) {
      ext = f - n;
      f = n;
    }
    const i = Math.min(n - 1, f | 0),
      u = f - i,
      A = this.A,
      b = i * 12;
    for (let k = 0; k < 12; k++) o[k] = A[b + k] + (A[b + k + 12] - A[b + k]) * u;
    if (ext) {
      const e = ext * this.seg;
      o[0] += o[3] * e;
      o[1] += o[4] * e;
      o[2] += o[5] * e;
    }
    return o;
  }
}

export function hitDiscs(C, x, y, z, rad, skip = 0, GR = C.grp) {
  let pen = 0;
  const D = C.discs;
  for (let gi = 0, gn = GR ? GR.length : 1; gi < gn; gi++) {
    let i0 = 0,
      i1 = D.length;
    if (GR) {
      const b = GR[gi],
        R = b.r + rad,
        dx = x - b.x,
        dy = y - b.y,
        dz = z - b.z;
      if (dx * dx + dy * dy + dz * dz >= R * R || (skip && b.g === skip)) continue;
      i0 = b.a;
      i1 = b.e;
    }
    for (let i = i0; i < i1; i++) {
      const d = D[i],
        R = d.r + rad,
        dx = x - d.x;
      if (dx > R || dx < -R) continue;
      const dz = z - d.z;
      if (dz > R || dz < -R) continue;
      const dy = y - d.y,
        l2 = dx * dx + dy * dy + dz * dz;
      if (l2 >= R * R || (d.g === skip && skip)) continue;
      const dn = Math.abs(dx * d.nx + dy * d.ny + dz * d.nz),
        th = d.t + rad * 0.45;
      if (dn < th) pen += (1 - dn / th) * (1 - Math.sqrt(l2) / R);
    }
  }
  for (const c of C.cols) {
    if (c.g === skip) continue;
    if (y < c.a[1] || y > c.b[1] + rad * 0.5) continue;
    const t = clamp((y - c.a[1]) / (c.b[1] - c.a[1]));
    const dd = Math.hypot(x - mix(c.a[0], c.b[0], t), z - mix(c.a[2], c.b[2], t)) - c.r - rad;
    if (dd < 0) pen += (-dd / (c.r + rad)) * 3;
  }
  return pen;
}
export function occupy(C, sp, t0, wfn, k = 6, g = 0, thick = 0.3) {
  const o = new Float64Array(12),
    a = C.discs.length;
  for (let i = 0; i < k; i++) {
    const t = mix(t0, 1, (i + 0.5) / k);
    sp.at(t, o);
    const w = wfn((t - t0) / (1 - t0));
    if (w <= 0) continue;
    C.discs.push({ x: o[0], y: o[1], z: o[2], nx: o[9], ny: o[10], nz: o[11], r: w, t: Math.max(w * thick, 0.01), g });
  }
  const D = C.discs,
    e = D.length;
  if (e === a) return;
  const c = D[(a + e) >> 1];
  let r = 0;
  for (let i = a; i < e; i++) r = Math.max(r, Math.hypot(D[i].x - c.x, D[i].y - c.y, D[i].z - c.z) + D[i].r);
  (C.grp ||= []).push({ x: c.x, y: c.y, z: c.z, r, a, e, g });
}
export function merit(C, pts, t0, wfn, skip = 0, pad = 0.55, sx = 0, sz = 0) {
  const n = pts.length - 1;
  let GR = C.grp;
  if (GR && GR.length > 6) {
    const p0 = pts[Math.floor(t0 * n * 0.9)],
      p1 = pts[n],
      cx = (p0[0] + p1[0]) / 2,
      cy = (p0[1] + p1[1]) / 2,
      cz = (p0[2] + p1[2]) / 2;
    let R0 = 0;
    const r1 = (v) => {
      const d = (v[0] - cx) ** 2 + (v[1] - cy) ** 2 + (v[2] - cz) ** 2;
      if (d > R0) R0 = d;
    };
    for (let i = 0; i <= n; i += 2) r1(pts[i]);
    R0 = Math.sqrt(R0) + wfn(0.45) * 1.5;
    GR = GR.filter((b) => (b.x - cx) ** 2 + (b.y - cy) ** 2 + (b.z - cz) ** 2 < (b.r + R0) ** 2);
  }
  let env = 0,
    hit = 0;
  const step = Math.max(1, Math.floor(n / 7));
  for (let i = Math.max(1, Math.floor(t0 * n * 0.4)); i <= n; i += step) {
    const q = pts[i],
      t = i / n,
      w = t < t0 ? 0 : wfn((t - t0) / (1 - t0));
    {
      const d = C.free(q[0], q[1], q[2]) - (w * pad + 0.01 * C.h);
      if (d < 0 && i > 1) env += -d;
    }
    const gy = C.ground(q[0], q[2]) + w * 0.4 + 0.01 * C.h;
    if (q[1] < gy && t > t0 * 0.7) env += (gy - q[1]) * 1.5;
    if (t >= t0) {
      hit += hitDiscs(C, q[0], q[1], q[2], w * 0.6, skip, GR) * 0.7;
      if (sx !== 0 || sz !== 0)
        hit +=
          0.5 *
          (hitDiscs(C, q[0] + sx * w * 0.6, q[1], q[2] + sz * w * 0.6, w * 0.35, skip, GR) +
            hitDiscs(C, q[0] - sx * w * 0.6, q[1], q[2] - sz * w * 0.6, w * 0.35, skip, GR));
    }
  }
  const q = pts[n];
  const d = C.free(q[0], q[1], q[2]);
  if (d < 0) env -= d * 2;
  return { env, hit };
}

const UPRO = [
  [-1, 0.55],
  [-0.95, -0.25],
  [-0.5, -0.85],
  [0, -1],
  [0.5, -0.85],
  [0.95, -0.25],
  [1, 0.55],
  [0.62, 0.4],
  [0, -0.15],
  [-0.62, 0.4],
  [-1, 0.55],
];
const UMID = [
  [-1, 0.5],
  [-0.8, -0.55],
  [0, -1],
  [0.8, -0.55],
  [1, 0.5],
  [0, -0.2],
  [-1, 0.5],
];
const TRI = [
  [-1, 0.4],
  [0, -1],
  [1, 0.4],
  [-1, 0.4],
];
const KITE = [
  [-0.9, 0.4],
  [-0.6, -0.85],
  [0.6, -0.85],
  [0.9, 0.4],
  [-0.9, 0.4],
];
export function stalk(E, sp, t0, t1, nv, det, rfn, st, yoff = 0, deep = 1, tj = 0.3, jw = 0.5, lip) {
  const P = det > 0.6 ? UPRO : det > 0.4 ? UMID : det > 0.25 ? KITE : TRI,
    nu = P.length - 1,
    m = E.m,
    b = m.n,
    i0 = m.ni,
    o = new Float64Array(12),
    nj = clamp(Math.round(nv * jw), 1, nv - 1);
  for (let j = 0; j <= nv; j++) {
    const t = j <= nj ? mix(t0, tj, j / nj) : mix(tj, t1, (j - nj) / (nv - nj));
    sp.at(t, o);
    const r = rfn(t);
    st(t);
    const c0 = E.c,
      lk = lip ? lip(t) : 0;
    for (let i = 0; i <= nu; i++) {
      const a = P[i][0] * r,
        c = P[i][1] * r * mix(deep, 1, ss(tj, tj + 0.08, t)) + yoff * r;
      if (lk) E.c = Math.abs(P[i][0]) > 0.85 && P[i][1] > 0.3 ? mix3(c0, [0.085, 0.055, 0.035], lk) : c0;
      E.v(
        o[0] + o[6] * a + o[9] * c,
        o[1] + o[7] * a + o[10] * c,
        o[2] + o[8] * a + o[11] * c,
        0.6 + (0.25 * i) / nu,
        0.15 + 0.5 * t,
      );
    }
  }
  E.mesh(b, nu, nv, false, 2);
  smoothN(m, b, i0);
  return 2 * nu * nv;
}

export function clasp(E, stem, sp, att, out, drop, rise, R, w0, w1, nv, nu, lay, swf) {
  const fr = new Float64Array(12),
    g = new Float64Array(12);
  stem.at(att, fr);
  sp.at(0, g);
  const a0 = Math.atan2(
    out[0] * fr[9] + out[1] * fr[10] + out[2] * fr[11],
    out[0] * fr[6] + out[1] * fr[7] + out[2] * fr[8],
  );
  const c0 = -Math.sin(a0),
    d0 = Math.cos(a0),
    sg =
      (fr[6] * c0 + fr[9] * d0) * g[6] + (fr[7] * c0 + fr[10] * d0) * g[7] + (fr[8] * c0 + fr[11] * d0) * g[8] < 0
        ? -1
        : 1;
  const m = E.m,
    b = m.n,
    i0 = m.ni,
    sw0 = swf(att);
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      t = att - drop * (1 - v);
    stem.at(t, fr);
    sp.at((rise * Math.max(0, v - 0.4)) / 0.6, g);
    const r = R(clamp(t)) * lay * (1 - 0.2 * (1 - ss(0, 0.3, v)));
    E.sw = v < 0.5 ? swf(t) : sw0;
    const k = ss(0.35, 1, v),
      half = w0 * (1 - 0.5 * v),
      wr = w1 * mix(1.3, 1.1, v);
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1,
        a = a0 + u * half,
        c = Math.cos(a) * r,
        d = Math.sin(a) * r,
        pa = u * 2.0 * sg,
        px = Math.sin(pa) * wr,
        py = -Math.cos(pa) * wr - w1 * 0.5;
      const X = fr[0] + fr[6] * c + fr[9] * d,
        Y = fr[1] + fr[7] * c + fr[10] * d,
        Z = fr[2] + fr[8] * c + fr[11] * d;
      E.v(
        X + (g[0] + g[6] * px + g[9] * py - X) * k,
        Y + (g[1] + g[7] * px + g[10] * py - Y) * k,
        Z + (g[2] + g[8] * px + g[11] * py - Z) * k,
        0.62 + (0.2 * i) / nu,
        0.1 + 0.2 * v,
      );
    }
  }
  E.mesh(b, nu, nv, false, 2);
  smoothN(m, b, i0);
  return 2 * nu * nv;
}

export function pipe(E, pts, seg, rfn, st) {
  const m = E.m,
    n = pts.length - 1,
    b = m.n;
  let N = null,
    L = 0;
  for (let i = 0; i <= n; i++) {
    const T = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
    N = N ? orth(N, T) : anyPerp(T);
    const Bv = cross(T, N);
    if (i) L += len(sub(pts[i], pts[i - 1]));
    const t = i / n,
      r = rfn(t, i);
    st(t, i);
    const c = pts[i];
    for (let k = 0; k <= seg; k++) {
      const a = ((k % seg) / seg) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a),
        dx = N[0] * ca + Bv[0] * sa,
        dy = N[1] * ca + Bv[1] * sa,
        dz = N[2] * ca + Bv[2] * sa;
      const id = E.v(c[0] + dx * r, c[1] + dy * r, c[2] + dz * r, (k / seg) * TAU * r, L) * 20;
      m.d[id + 3] = dx;
      m.d[id + 4] = dy;
      m.d[id + 5] = dz;
    }
  }
  E.mesh(b, seg, n);
}

const lat0 = (a) => (5 * a + 3 * a * a) / 90,
  lat = (a, v) => lat0(a) * (0.7 + 0.6 * v);

const _th = new Float64Array(32),
  _px = new Float64Array(32),
  _py = new Float64Array(32),
  _mm = new Float64Array(32);
function stripBend(out, K, th0, kap, G, gS, gN) {
  const th = _th,
    ds = 1 / K;
  let a = th0;
  for (let k = 0; k < K; k++) {
    a += kap[k];
    th[k] = a;
  }
  for (let pass = 0; pass < 2; pass++) {
    let x = 0,
      y = 0;
    for (let k = 0; k < K; k++) {
      _px[k] = x;
      _py[k] = y;
      x += Math.cos(th[k]) * ds;
      y += Math.sin(th[k]) * ds;
    }
    let w = 0,
      wx = 0,
      wy = 0;
    for (let k = K - 1; k >= 0; k--) {
      w += ds;
      wx += (_px[k] + Math.cos(th[k]) * ds * 0.5) * ds;
      wy += (_py[k] + Math.sin(th[k]) * ds * 0.5) * ds;
      _mm[k] = (wx - w * _px[k]) * gN - (wy - w * _py[k]) * gS;
    }
    a = th0;
    for (let k = 0; k < K; k++) {
      a += kap[k] + clamp(((G * _mm[k]) / (1 - (0.55 * k) / K)) * ds, -0.5, 0.5);
      th[k] += (a - th[k]) * (pass ? 0.75 : 0.85);
    }
  }
  for (let k = 0; k < K; k++) out[k] = th[k];
  return out;
}

const ENDS = (v) => (v < 0.15 ? 1.8 : v > 0.78 ? 2.0 : 1);
const DENS = (() => {
  const T = [0];
  for (let i = 0; i < 100; i++) T.push(T[i] + ENDS(i / 100 + 0.005));
  return T;
})();
const densAt = (v) => {
  const f = clamp(v) * 100,
    i = Math.min(99, f | 0);
  return DENS[i] + (DENS[i + 1] - DENS[i]) * (f - i);
};
const densInv = (d) => {
  let i = 0,
    j = 100;
  while (j - i > 1) {
    const k = (i + j) >> 1;
    if (DENS[k] < d) i = k;
    else j = k;
  }
  return (i + (d - DENS[i]) / (DENS[j] - DENS[i])) / 100;
};
let TILT = new Float32Array(4096 * 4);

export function paddle(C, E, o) {
  const { sp, L, W, rng, t0 } = o,
    m = E.m,
    v00 = m.n,
    i00 = m.ni,
    K = 8,
    NS = o.tris > 700 ? 12 : 7,
    span = 1 - t0,
    ribT = (v) => t0 + v * span;
  const WX = W * (o.wx ?? 1.12),
    un0 = o.rolled ? 0.35 : 0;
  const nu = clamp(Math.round(Math.sqrt(o.tris / 4) * (0.27 + un0)), o.tris < 70 ? 1 : 2, 6),
    rows = Math.max(4, Math.floor(o.tris / (4 * nu)));
  const pl = rows >= 30 ? (o.pleat || 0) * ss(30, 60, rows) : 0,
    npl = Math.min(34, rows / 3.2) * rng.range(0.85, 1.1);
  E.mat(2, o.dmg || 0, o.age, o.rnd, o.tr);
  const fr = new Float64Array(12),
    A12 = sp.A,
    n = sp.n,
    col = o.col,
    fl = o.fl ?? 0.7,
    floor = o.floor ?? -1e9;
  const cc = new Float64Array((nu + 1) * 3),
    cu = new Float64Array(nu + 1);
  for (let i = 0; i <= nu; i++) {
    const u = (cu[i] = nu > 2 ? (i / nu) ** 1.1 : i / nu),
      rr = i === 0 ? 0.3 * clamp((nu - 3) / 3) : 0;
    for (let c = 0; c < 3; c++) cc[i * 3 + c] = mix(mix(col[c], o.ecol[c], u * u * 0.6), o.rcol[c], rr);
  }
  const X0 = new Float64Array(K),
    ST = new Float64Array(K),
    kap = new Float64Array(K),
    PX = new Float64Array(K + 1),
    PY = new Float64Array(K + 1);
  const cell = WX / K,
    WT = 40,
    ol = new Float64Array(65);
  const maxT = Math.min(Math.floor(rows * mix(0.8, 0.55, ss(12, 50, rows))), 22);
  for (const side of [-1, 1]) {
    const at = (v) => {
      if (v >= 1) return 0;
      const f = Math.max(0, v) * 64,
        i = f | 0;
      return ol[i] + (ol[i + 1] - ol[i]) * (f - i);
    };
    for (let i = 0; i <= 64; i++) ol[i] = Math.max(W * 0.01, Math.min(WX, o.wid(i / 64, side)));
    const wt = new Float64Array(WT + 1);
    for (let i = 0; i <= WT; i++) {
      const v = i / WT;
      let lo = 0,
        hi = WX;
      if (i === WT) {
        wt[i] = W * 0.01;
        continue;
      }
      for (let it = 0; it < 8; it++) {
        const d = (lo + hi) / 2,
          vv = v + lat(d / (1.1 * W), v);
        if (at(v < 0.3 ? v + (vv - v) * 0.6 : vv) > d) lo = d;
        else hi = d;
      }
      wt[i] = Math.max(W * 0.01, lo);
    }
    const wid = (v) => {
      const f = clamp(v) * WT,
        i = f >= WT ? WT - 1 : f | 0;
      return wt[i] + (wt[i + 1] - wt[i]) * (f - i);
    };
    const F = [],
      ph = rng() * 50,
      wn = o.waves * rng.range(0.75, 1.3),
      sk = rng.range(0.8, 1.2),
      Gs = o.G * (o.gJ ? rng.range(1 - o.gJ, 1 + o.gJ) : 1);
    for (let s = 0; s <= NS; s++) {
      const v = s / NS;
      sp.at(ribT(v), fr);
      const w = noise(ph + v * wn * 1.3, side * 3.1, 11) - 0.5,
        w2 = noise(ph * 1.7 + v * wn * 2.2, side * 5.3, 12) - 0.5;
      const th0 = o.fold(v, side) + w * o.wave * 1.5,
        cuv = o.curl(v, side) * sk + w2 * o.wave * 2,
        un = o.rolled ? o.rolled(v, side) : 0;
      for (let k = 0; k < K; k++) kap[k] = ((cuv * 1.15) / K) * (0.35 + (1.3 * (k + 0.5)) / K);
      const out = stripBend(
        new Float64Array(K),
        K,
        th0,
        kap,
        Gs * (0.6 + 0.4 * Math.min(1, wid(v) / W)),
        -fr[7] * side,
        -fr[10],
      );
      if (un > 0) {
        let a = mix(th0, 1.3, un);
        for (let k = 0; k < K; k++) {
          a += (3 * (0.6 + (1.4 * k) / K) * 1.8) / K;
          out[k] = mix(out[k], a, un);
        }
      }
      F.push(out);
    }
    const G2 = F.map((f, s) => {
      const a = F[Math.max(0, s - 1)],
        b = F[Math.min(NS, s + 1)],
        o2 = new Float64Array(K);
      for (let k = 0; k < K; k++) o2[k] = (a[k] + 2 * f[k] + b[k]) / 4;
      return o2;
    });
    const ang = (v) => {
      const f = clamp(v) * NS,
        i = f >= NS ? NS - 1 : f | 0,
        u = f - i,
        A = G2[i],
        B = G2[i + 1];
      for (let k = 0; k < K; k++) ST[k] = A[k] + (B[k] - A[k]) * u;
    };
    const want = o.fray
        ? 99
        : (o.tears || 0) *
          (side === o.weak ? 1.35 + 0.4 * (1 - ss(10, 30, rows)) : o.weak ? mix(0.3, 0.7, ss(10, 30, rows)) : 1) *
          (0.6 + 0.8 * rng()),
      nt = want < 0.3 ? 0 : Math.min(Math.floor(want + rng()), o.fray ? Math.min(14, Math.floor(rows * 0.5)) : maxT),
      tears = [];
    const gmin = Math.max(0.03, 1.1 / rows);
    if (nt > 0) {
      const P0 = [0, 0, 0],
        P1 = [0, 0, 0],
        M = 16,
        cand = [];
      const mar = (v, res) => {
        ang(v);
        sp.at(ribT(v + lat(0.8, v)), fr);
        let x = 0,
          y = 0;
        const f = (0.9 * W) / cell;
        for (let k = 0; k < K && k < f; k++) {
          const l = Math.min(1, f - k) * cell;
          x += Math.cos(ST[k]) * l;
          y += Math.sin(ST[k]) * l;
        }
        for (let c = 0; c < 3; c++) res[c] = fr[c] + fr[6 + c] * x * side + fr[9 + c] * y;
      };
      mar(0.12, P0);
      for (let i = 1; i <= M; i++) {
        const v = 0.12 + (0.68 * i) / M;
        mar(v, P1);
        const st = Math.abs(Math.hypot(P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]) / ((0.68 / M) * L) - 1);
        const hit = C.open ? 0 : clamp(1 - C.free(P1[0], P1[1], P1[2]) / (W * 1.5)),
          u1 = rng();
        cand.push({ v: v - (0.68 / M) * rng(), sc: (0.5 + 6 * st + 0.4 * v + 0.6 * hit) * (0.2 + 1.8 * u1 * u1) });
        P0[0] = P1[0];
        P0[1] = P1[1];
        P0[2] = P1[2];
      }
      cand.sort((a, b) => b.sc - a.sc);
      const D0 = o.d0 ?? 0.5,
        dep = () => clamp(D0 * (0.6 + 1.3 * rng() ** 1.3), 0.25, 0.95);
      if (o.fray) {
        const sp1 = Math.max(0.04, gmin * 1.6, 0.85 / (nt + 1));
        for (
          let v = 0.1 + 0.1 * rng();
          v < 0.84 && tears.length < nt;
          v += sp1 * (rng() < 0.12 ? 2.5 : 0.8 + 0.8 * rng() ** 1.5)
        )
          tears.push({ v, r: 0.05 + 0.12 * rng() });
      } else
        for (const c of cand) {
          if (tears.length >= nt) break;
          let v = c.v,
            d = dep();
          const run = Math.min(
            nt - tears.length,
            1 + Math.floor((o.shred || 0) * 6 * rng() ** 1.7 * Math.min(1, rows / 20)),
          );
          for (let k = 0; k < run && v < 0.82; k++) {
            if (tears.some((t) => Math.abs(t.v - v) < gmin)) {
              break;
            }
            tears.push({ v, r: 1 - d });
            v += gmin * (1 + 1.8 * rng() ** 2);
            d = clamp(d + (rng() - 0.5) * 0.3, Math.max(0.3, D0 * 0.8), 0.95);
          }
        }
      tears.sort((a, b) => a.v - b.v);
    }
    const strips = [];
    let prev = { v: 0, r: 9 },
      dsum = 0,
      spare = rows,
      drift = 0;
    for (let i = 0; i <= tears.length; i++) {
      const t = tears[i] || { v: 1, r: 9 },
        ln = t.v - prev.v;
      const s = {
        a: prev.v,
        b: t.v,
        ra: prev.r,
        rb: t.r,
        c: 0,
        gap: 0,
        k: 1,
        mn:
          prev.v === 0 || t.v === 1
            ? rows > 24
              ? 5
              : rows > 10
                ? 4
                : rows > 6
                  ? 3
                  : 2
            : ln > 0.3
              ? 3
              : ln > 0.13 && rows > 16
                ? 2
                : 1,
        dn: densAt(t.v) - densAt(prev.v),
      };
      s.r0 = Math.min(s.ra, s.rb);
      if (s.r0 < 9) {
        sp.at(ribT((s.a + s.b) / 2), fr);
        const fine = clamp(1.1 - ln * 2, 0.6, 1),
          down = -clamp(fr[10] * 1.6, -1, 1) - 0.15;
        drift = drift * 0.8 + g1(rng) * 0.3;
        const end = s.ra > 8 || s.rb > 8 ? (o.fray ? 0.8 : 0.6) : 1;
        s.c =
          end *
          (down * (o.fray ? 1.0 : 0.22 * fine) +
            drift * (o.fray ? 0.5 : 0.25 * fine) +
            (rng() - 0.5) * (o.fray ? 0.4 : 0.1)) *
          o.tearK;
        s.gap = o.gap * (0.5 + rng()) * (ln > 0.1 ? 1.0 : o.fray ? 3 : 1.3);
        s.k = o.fray ? 0.95 + 0.1 * rng() : 0.97 + 0.06 * rng();
        if (o.cut && fine > 0.8 && s.ra < 8 && s.rb < 8 && rng() < o.cut) s.cut = 0.7 + 0.2 * rng();
      }
      spare -= s.mn;
      dsum += s.dn;
      strips.push(s);
      prev = t;
    }
    let acc = 0;
    for (const s of strips) {
      const ln = s.b - s.a;
      acc += (Math.max(0, spare) * s.dn) / dsum;
      const ex = Math.floor(acc + 0.5);
      acc -= ex;
      const nr = s.mn + Math.max(0, ex);
      const dA = densAt(s.a),
        base = m.n,
        torn = s.r0 < 9,
        fine = ln < 0.1;
      const sgap = Math.min(s.gap, ln * (o.fray ? 0.16 : 0.2)),
        root = Math.min(s.r0, 0.6) * 0.5;
      for (let j = 0; j <= nr; j++) {
        const x = j / nr,
          v = j === nr ? s.b : densInv(dA + s.dn * x);
        let w = j === nr && s.b === 1 ? wt[WT] : wid(v);
        if (s.cut) w *= s.cut + 0.06 * x;
        ang(fine ? mix(v, (s.a + s.b) / 2, 0.7) : v);
        sp.at(ribT(v), fr);
        for (let k = 0; k < K; k++)
          X0[k] = torn ? ST[k] + s.c * clamp((((k + 0.5) * cell) / W - root) / 0.7, 0, 1.3) : ST[k];
        const upto = Math.min(K, Math.ceil(w / cell) + 1);
        for (let k = 0; k < upto; k++) {
          PX[k + 1] = PX[k] + Math.cos(X0[k]) * cell;
          PY[k + 1] = PY[k] + Math.sin(X0[k]) * cell;
        }
        const sx = fr[6] * side,
          sy = fr[7] * side,
          sz = fr[8] * side,
          nx = fr[9],
          ny = fr[10],
          nz = fr[11];
        const sw = o.sw0 + (o.sw1 - o.sw0) * v,
          fv = fl * clamp(v * 1.3) * (0.4 + 0.6 * v);
        const pw =
            pl && nr > 4
              ? Math.sin(v * npl * TAU + ph + 1.2 * Math.sin(v * 9 + ph)) * (0.55 + 0.45 * Math.sin(v * 6 + ph * 2))
              : 0,
          pa = pl * ss(0, 0.15, v) * (1 - ss(0.8, 1, v));
        if (m.n + nu + 2 >= m.cap) m.grow();
        if (pl && (m.n - v00 + nu + 1) * 4 > TILT.length) {
          const t2 = new Float32Array(TILT.length * 2);
          t2.set(TILT);
          TILT = t2;
        }
        for (let i = 0; i <= nu; i++) {
          const u = cu[i],
            d = u * w,
            da = d / W,
            f = d / cell,
            k = Math.min(upto - 1, f | 0),
            q = f - k;
          const cx = PX[k] + (PX[k + 1] - PX[k]) * q;
          let cy = PY[k] + (PY[k + 1] - PY[k]) * q;
          const ua = da > 1.1 ? 1 : da / 1.1,
            lv = lat(ua, v);
          let sh = lv;
          let tl = 0;
          if (pw) {
            tl = pw * pa * Math.min(1, da * 3);
            cy += tl * W * 0.04;
          }
          if (torn) {
            if (da > s.ra) sh += sgap * (0.4 + 1.1 * (da - s.ra));
            if (da > s.rb) sh -= sgap * (0.4 + 1.1 * (da - s.rb));
          }
          const ft = Math.max(0, t0 + (v + sh) * span) * n,
            ii = ft >= n ? n - 1 : ft | 0,
            uu = ft - ii,
            b = ii * 12;
          const px = A12[b] + (A12[b + 12] - A12[b]) * uu,
            py = A12[b + 1] + (A12[b + 13] - A12[b + 1]) * uu,
            pz = A12[b + 2] + (A12[b + 14] - A12[b + 2]) * uu;
          let Y = py + sy * cx + ny * cy;
          if (Y < floor) Y = floor + (floor - Y) * 0.05;
          E.ao = i ? 1 : 0.91;
          E.sw = sw + 0.03 * u * fl;
          E.fl = fv * (0.55 + 0.45 * u);
          const R = cc[i * 3] * s.k,
            G = cc[i * 3 + 1] * s.k,
            Bc = cc[i * 3 + 2] * s.k;
          if (pl) {
            const ti = (m.n - v00) * 4;
            TILT[ti] = fr[3];
            TILT[ti + 1] = fr[4];
            TILT[ti + 2] = fr[5];
            TILT[ti + 3] = tl;
          }
          const vv = Math.min(1, v + lv);
          E.put(px + sx * cx + nx * cy, Y, pz + sz * cx + nz * cy, 0.5 + side * 0.5 * ua, vv, R, G, Bc);
        }
      }
      E.mesh(base, nu, nr, side < 0);
    }
  }
  smoothN(m, v00, i00);
  if (pl) {
    const d = m.d;
    for (let i = v00; i < m.n; i++) {
      const o3 = i * 20 + 3,
        ti = (i - v00) * 4,
        t = TILT[ti + 3];
      if (!t) continue;
      const a = d[o3] + TILT[ti] * t,
        b = d[o3 + 1] + TILT[ti + 1] * t,
        c = d[o3 + 2] + TILT[ti + 2] * t,
        l = 1 / Math.hypot(a, b, c);
      d[o3] = a * l;
      d[o3 + 1] = b * l;
      d[o3 + 2] = c * l;
    }
  }
  const pe = sp.P[n],
    pm = sp.P[(n * 0.7) | 0];
  if (C.free(pe[0], pe[1], pe[2]) < W * 2 || C.free(pm[0], pm[1], pm[2]) < W * 1.5) press(C, m, v00);
}
export function press(C, m, v0, near = 0.004) {
  const d = m.d;
  let any = false;
  for (let i = v0; i < m.n; i += 5) {
    const o = i * 20;
    if (C.free(d[o], d[o + 1], d[o + 2]) < near) {
      any = true;
      break;
    }
  }
  if (!any) return;
  for (let i = v0; i < m.n; i++) {
    const o = i * 20,
      f = C.free(d[o], d[o + 1], d[o + 2]) - near;
    if (f < 0) {
      const g = C.env.grad(d[o], d[o + 1], d[o + 2], C.free, 0.1);
      const k = Math.min(-f, 0.15 * C.h);
      d[o] += g[0] * k;
      d[o + 1] += g[1] * k;
      d[o + 2] += g[2] * k;
    }
  }
}

export function cigar(C, E, o) {
  const { sp, L, nu, nv } = o,
    fr = new Float64Array(12);
  E.mat(0, 0, 0.05, o.rnd, 0.6);
  const c0 = o.col,
    c1 = o.ecol;
  patch(E, nu, nv, (i, j) => {
    const u = i / nu,
      v = j / nv;
    sp.at(v, fr);
    const prof = Math.max(0.06, Math.sin(Math.PI * (0.15 + 0.85 * v)) ** 0.6 * (1 - 0.3 * v) * (1 - v ** 6 * 0.8)),
      R = o.R * prof;
    const lip = o.open * ss(0.55, 1, u) * Math.sin(Math.PI * clamp(v * 1.15));
    const a = u * 2.1 * TAU + v * 2.2 - lip * 1.2;
    const rad = R * (0.35 + 0.65 * u) + lip * o.R * 2.2;
    const x = Math.cos(a) * rad,
      y = Math.sin(a) * rad,
      sh = -0.04 * L * (1 - u) * (1 - v);
    const e = ss(0.7, 1, u);
    E.c = mix3(c0, c1, e);
    E.ao = mix(0.86, 1, u);
    E.sw = mix(o.sw0, o.sw1, v);
    E.fl = 0.1 * v;
    return [
      fr[0] + fr[6] * x + fr[9] * y + fr[3] * sh,
      fr[1] + fr[7] * x + fr[10] * y + fr[4] * sh,
      fr[2] + fr[8] * x + fr[11] * y + fr[5] * sh,
      0.55 + 0.4 * u,
      v,
    ];
  });
}
