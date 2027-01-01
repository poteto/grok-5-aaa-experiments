export const STONE = 0,
  WOOD = 1,
  GRASS = 2,
  LEAF = 3,
  LITTER = 4,
  CHAR = 5;

export class Mesh {
  constructor() {
    this.cap = 1 << 16;
    this.n = 0;
    this.f = new Float32Array(this.cap * 8);
    this.u = new Uint32Array(this.f.buffer);
    this.idx = new Uint32Array(this.cap * 4);
    this.ni = 0;
    this.probe = 0;
    this.probes = [];
  }
  grow() {
    this.cap *= 2;
    const f = new Float32Array(this.cap * 8);
    f.set(this.f);
    this.f = f;
    this.u = new Uint32Array(f.buffer);
  }
  addProbe(x, y, z, flex, n, wrap, phase = 0, lift = 0, lit = -1) {
    this.probe = this.probes.length / 12;
    this.probes.push(x, y, z, flex, n[0], n[1], n[2], wrap, phase, lift, lit < 0 ? this.probe : lit, 0);
    return this.probe;
  }
  v(x, y, z, nx, ny, nz, ao, col, kind, sway = 0, k = 1, u = 0, w = 0) {
    if (this.n >= this.cap) this.grow();
    const o = this.n * 8,
      F = this.f,
      U = this.u,
      l = 1 / (Math.hypot(nx, ny, nz) || 1);
    F[o] = x;
    F[o + 1] = y;
    F[o + 2] = z;
    U[o + 3] = this.probe;
    U[o + 4] =
      (b8(nx * l * 0.5 + 0.5) | (b8(ny * l * 0.5 + 0.5) << 8) | (b8(nz * l * 0.5 + 0.5) << 16) | (b8(ao) << 24)) >>> 0;
    U[o + 5] =
      (b8(Math.sqrt(col[0] * k)) |
        (b8(Math.sqrt(col[1] * k)) << 8) |
        (b8(Math.sqrt(col[2] * k)) << 16) |
        (kind << 24)) >>>
      0;
    U[o + 6] = (b8(sway) | (b8(u) << 8) | (b8(w) << 16)) >>> 0;
    return this.n++;
  }
  t(a, b, c) {
    if (this.ni + 3 > this.idx.length) {
      const q = new Uint32Array(this.idx.length * 2);
      q.set(this.idx);
      this.idx = q;
    }
    this.idx[this.ni++] = a;
    this.idx[this.ni++] = b;
    this.idx[this.ni++] = c;
  }
  q(a, b, c, d) {
    this.t(a, b, c);
    this.t(a, c, d);
  }
}
const b8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const TAU = 6.2831853;

export function stoneKit(R, count = 14) {
  const kit = [];
  for (let s = 0; s < count; s++) {
    const ico = icosphere(s % 3 === 0 ? 0 : 1),
      P = ico.P,
      cuts = [];
    const nc = 5 + ((R() * 7) | 0);
    for (let i = 0; i < nc; i++) {
      const n = nrm([R() * 2 - 1, R() * 2 - 1, R() * 2 - 1]);
      cuts.push([n, 0.55 + R() * 0.35]);
    }
    const flat = 0.4 + R() * 0.4,
      el = 0.65 + R() * 0.35,
      rough = s % 2 ? 0.22 : 0.08;
    const V = P.map((p) => {
      let r = 1;
      for (const [n, d] of cuts) {
        const c = n[0] * p[0] + n[1] * p[1] + n[2] * p[2];
        if (c > 0.1) r = Math.min(r, d / c);
      }
      r *= 1 + (R() - 0.5) * rough;
      return [p[0] * r, p[1] * r * flat, p[2] * r * el];
    });
    kit.push({ V, I: ico.I, flat });
  }
  return kit;
}
function icosphere(sub) {
  const t = (1 + Math.sqrt(5)) / 2;
  const P = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map(nrm);
  let I = [
    0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2,
    3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
  ];
  for (let s = 0; s < sub; s++) {
    const m = new Map(),
      O = [];
    const mid = (a, b) => {
      const k = a < b ? a * 999 + b : b * 999 + a;
      if (m.has(k)) return m.get(k);
      P.push(nrm(mix3(P[a], P[b], 0.5)));
      m.set(k, P.length - 1);
      return P.length - 1;
    };
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i],
        b = I[i + 1],
        c = I[i + 2],
        ab = mid(a, b),
        bc = mid(b, c),
        ca = mid(c, a);
      O.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    I = O;
  }
  return { P, I };
}

function frame(n, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  let X = nrm(cross(n, [s, 0, c]));
  const Z = cross(X, n);
  return [X, n, Z];
}

export function stone(M, K, x, y, z, r, n, R, col, o = {}) {
  const tilt = nrm([n[0] + (R() - 0.5) * 0.6, n[1], n[2] + (R() - 0.5) * 0.6]),
    [X, Y, Z] = frame(tilt, R() * TAU);
  const sink = r * K.flat * (o.sink ?? 0.25),
    bl = o.blend ?? 0.3,
    dust = o.dust,
    lichen = o.lichen;
  const W = (p) => [
    x + (X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2]) * r - Y[0] * sink,
    y + (X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2]) * r - Y[1] * sink,
    z + (X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]) * r - Y[2] * sink,
  ];
  const I = K.I;
  if (K.V.length <= 12) {
    const base = M.n;
    for (const p of K.V) {
      const w = W(p),
        h = p[1] / K.flat,
        l = Math.hypot(p[0], p[1] / K.flat, p[2]) || 1,
        a = p[0] / l,
        b = h / l,
        c = p[2] / l;
      const nx = X[0] * a + Y[0] * b + Z[0] * c,
        ny = X[1] * a + Y[1] * b + Z[1] * c,
        nz = X[2] * a + Y[2] * b + Z[2] * c;
      M.v(
        w[0],
        w[1],
        w[2],
        nx * (1 - bl) + n[0] * bl,
        ny * (1 - bl) + n[1] * bl,
        nz * (1 - bl) + n[2] * bl,
        0.45 + 0.55 * Math.min(1, Math.max(0, h * 0.8 + 0.5)),
        dust && h > 0.5 ? mix3(col, dust, 0.3) : col,
        STONE,
        0,
        0.8 + R() * 0.4,
      );
    }
    for (let i = 0; i < I.length; i += 3) {
      if ((K.V[I[i]][1] + K.V[I[i + 1]][1] + K.V[I[i + 2]][1]) / 3 < -0.2 * K.flat) continue;
      M.t(base + I[i], base + I[i + 1], base + I[i + 2]);
    }
    return;
  }
  const V = K.V.map(W);
  for (let i = 0; i < I.length; i += 3) {
    const a = V[I[i]],
      b = V[I[i + 1]],
      c = V[I[i + 2]];
    const f = nrm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    const up = f[0] * n[0] + f[1] * n[1] + f[2] * n[2];
    if (up < -0.5) continue;
    let cc = col;
    const k = 0.85 + R() * 0.3;
    if (dust && up > 0.6) cc = mix3(cc, dust, (0.35 * (up - 0.6)) / 0.4);
    if (lichen && up > 0.2 && R() < o.lichenK) cc = mix3(cc, lichen, 0.75);
    const id = [0, 1, 2].map((j) => {
      const p = V[I[i + j]],
        h = K.V[I[i + j]][1] / K.flat;
      return M.v(
        p[0],
        p[1],
        p[2],
        f[0] * (1 - bl) + n[0] * bl,
        f[1] * (1 - bl) + n[1] * bl,
        f[2] * (1 - bl) + n[2] * bl,
        0.45 + 0.55 * Math.min(1, Math.max(0, h * 0.8 + 0.5)),
        cc,
        STONE,
        0,
        k,
      );
    });
    M.t(id[0], id[1], id[2]);
  }
}

export function tube(M, pts, rad, sides, col, kind, o = {}) {
  const n = pts.length;
  let prev = null;
  const R = o.R || Math.random;
  let side = null;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(n - 1, i + 1)],
      d = nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    if (!side) side = nrm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    else {
      const q = side[0] * d[0] + side[1] * d[1] + side[2] * d[2];
      side = nrm([side[0] - d[0] * q, side[1] - d[1] * q, side[2] - d[2] * q]);
    }
    const up = cross(side, d),
      r = Array.isArray(rad) ? rad[i] : rad,
      u = i / (n - 1),
      ring = [];
    const cc = o.colAt ? o.colAt(u) : col,
      sw = o.sway ? o.sway(u, pts[i]) : 0;
    for (let k = 0; k < sides; k++) {
      const an = (k / sides) * TAU + (o.twist || 0),
        ca = Math.cos(an),
        sa = Math.sin(an),
        nx = side[0] * ca + up[0] * sa,
        ny = side[1] * ca + up[1] * sa,
        nz = side[2] * ca + up[2] * sa;
      const rr = r * (o.rough ? 1 + (R() - 0.5) * o.rough : 1);
      const c2 = o.top && ny > 0.4 ? mix3(cc, o.top, (o.topK * (ny - 0.4)) / 0.6) : cc;
      const ao = (o.ao ?? 1) * (o.ground ? 0.5 + 0.5 * (ny * 0.5 + 0.5) : 1);
      ring.push(
        M.v(
          pts[i][0] + nx * rr,
          pts[i][1] + ny * rr,
          pts[i][2] + nz * rr,
          nx,
          ny + (o.lift || 0),
          nz,
          ao,
          c2,
          kind,
          sw,
          o.vary ? 1 + (R() - 0.5) * o.vary : 1,
          u,
          k / sides,
        ),
      );
    }
    if (prev)
      for (let k = 0; k < sides; k++) {
        const k2 = (k + 1) % sides;
        M.q(prev[k], prev[k2], ring[k2], ring[k]);
      }
    if (o.cap && (i === 0 || i === n - 1)) {
      const s = i ? 1 : -1,
        e = r * (o.jag ? 0.6 + R() * 1.5 : 0.2),
        cc3 = o.capCol || cc;
      const c0 = M.v(
        pts[i][0] + d[0] * e * s,
        pts[i][1] + d[1] * e * s,
        pts[i][2] + d[2] * e * s,
        d[0] * s,
        d[1] * s,
        d[2] * s,
        o.ao ?? 1,
        cc3,
        kind,
        sw,
      );
      for (let k = 0; k < sides; k++) M.t(ring[k], ring[(k + 1) % sides], c0);
    }
    prev = ring;
  }
}

export function stick(M, H, x, z, len, r, yaw, R, col, o = {}) {
  const kind = o.char ? CHAR : WOOD,
    seg = len < 0.2 ? 2 : Math.max(3, Math.min(6, Math.round(len / 0.14)));
  const sides = r > 0.06 ? 6 : r > 0.035 ? 4 : 3;
  let a = yaw,
    px = x - (Math.cos(yaw) * len) / 2,
    pz = z - (Math.sin(yaw) * len) / 2;
  const xz = [[px, pz]];
  const bend = (R() - 0.5) * 0.5;
  for (let i = 0; i < seg; i++) {
    a += (bend / seg) * 2 + (R() - 0.5) * (o.kink ?? 0.3);
    px += (Math.cos(a) * len) / seg;
    pz += (Math.sin(a) * len) / seg;
    xz.push([px, pz]);
  }
  const g = xz.map(([u, v]) => H(u, v));
  const ys = g.slice();
  for (let it = 0; it < 3; it++)
    for (let i = 1; i < seg; i++)
      ys[i] = Math.max(g[i], Math.min(g[i] + (o.bridge ?? 0.2), (ys[i - 1] + ys[i + 1]) / 2));
  if (seg === 1 && Math.abs(g[0] - g[1]) > len * 0.6) return null;
  if (Math.max(...g) - Math.min(...g) > len * 0.7 + 0.08) return null;
  for (let i = 0; i < seg; i++) {
    const mx = (xz[i][0] + xz[i + 1][0]) / 2,
      mz = (xz[i][1] + xz[i + 1][1]) / 2,
      d = H(mx, mz) - (ys[i] + ys[i + 1]) / 2;
    if (d < -(o.bridge ?? 0.2) - 0.05 || d > r * 2 + 0.08) return null;
  }
  const taper = o.taper ?? 0.6,
    rad = g.map((_, i) => r * (1 - taper * (i / seg)) * (0.8 + R() * 0.4));
  const pts = xz.map(([u, v], i) => [u, ys[i] + rad[i] * (o.rest ?? 0.6), v]);
  tube(M, pts, rad, sides, col, kind, {
    R,
    ground: true,
    cap: r > 0.03,
    jag: true,
    capCol: o.capCol,
    rough: o.char ? 0.4 : r > 0.05 ? 0.35 : 0.2,
    vary: 0.4,
    top: o.top,
    topK: o.topK ?? 0.5,
    colAt:
      o.colAt ||
      ((u) => {
        const k = 0.8 + R() * 0.35;
        return [col[0] * k, col[1] * k, col[2] * k];
      }),
    lift: 0,
  });
  const nb = o.twigs ?? 0;
  for (let b = 0; b < nb; b++) {
    const i = seg > 1 ? 1 + ((R() * (seg - 1)) | 0) : 1,
      p = pts[i],
      q = pts[i - 1],
      base = Math.atan2(p[2] - q[2], p[0] - q[0]);
    let an = base + (R() < 0.5 ? -1 : 1) * (0.4 + R() * 0.7);
    const L = len * (0.15 + R() * 0.3) * (o.twigL || 1),
      rise = o.rise ? R() * o.rise : 0.05;
    const tp = [p.slice()];
    let cx = p[0],
      cy = p[1],
      cz = p[2];
    const ns = L > 0.5 ? 2 : 1;
    for (let s = 1; s <= ns; s++) {
      an += (R() - 0.5) * 0.6;
      cx += (Math.cos(an) * L) / ns;
      cz += (Math.sin(an) * L) / ns;
      const gy = H(cx, cz) + 0.02;
      if (Math.abs(gy - cy) > 0.15 + L * 0.3) {
        tp.length = 0;
        break;
      }
      cy = Math.max(gy, Math.min(gy + 0.05, cy + (rise * L) / ns - 0.03));
      tp.push([cx, cy, cz]);
    }
    if (!tp.length) continue;
    const r0 = Math.max(o.minR || 0.014, rad[i] * 0.55);
    tube(M, tp, ns === 2 ? [r0, r0 * 0.75, r0 * 0.5] : [r0, r0 * 0.55], 3, o.colAt ? o.colAt(i / seg) : col, kind, {
      R,
      ground: true,
      vary: 0.3,
      lift: 0.3,
    });
    if (o.fork && ns === 2 && R() < o.fork) {
      const m = tp[1],
        a2 = an + (R() < 0.5 ? -0.7 : 0.7),
        l2 = L * 0.5,
        ex = m[0] + Math.cos(a2) * l2,
        ez = m[2] + Math.sin(a2) * l2;
      const ey = H(ex, ez) + 0.02;
      if (Math.abs(ey - m[1]) < 0.2)
        tube(M, [m, [ex, ey, ez]], [r0 * 0.7, r0 * 0.5], 3, col, kind, { R, ground: true, lift: 0.3 });
    }
  }
  return pts;
}

export function cone(M, x, y, z, len, yaw, R, col, n) {
  const [X, Y, Z] = frame(n, yaw),
    rings = 4,
    sides = 5,
    W = len * 0.3;
  const at = (u, a, rr) => {
    const c = Math.cos(a) * rr,
      s = Math.sin(a) * rr,
      l = (u - 0.5) * len;
    return [
      x + X[0] * l + Y[0] * (c + W * 0.7) + Z[0] * s,
      y + X[1] * l + Y[1] * (c + W * 0.7) + Z[1] * s,
      z + X[2] * l + Y[2] * (c + W * 0.7) + Z[2] * s,
    ];
  };
  const dir = (a, t) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    return [Y[0] * c + Z[0] * s + X[0] * t, Y[1] * c + Z[1] * s + X[1] * t, Y[2] * c + Z[2] * s + X[2] * t];
  };
  for (let i = 0; i < rings; i++) {
    const u = i / rings,
      prof = Math.sin(Math.PI * (0.15 + 0.8 * u)) * (1.15 - 0.5 * u);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU + i * 0.55,
        w = (TAU / sides) * 0.6;
      if (Math.cos(a) < -0.6) continue;
      const p0 = at(u, a - w, W * prof * 0.6),
        p1 = at(u, a + w, W * prof * 0.6),
        p2 = at(u + 0.36, a, W * prof * 1.15),
        d = dir(a, 0.5);
      const ao = 0.55 + 0.45 * (Math.cos(a) * 0.5 + 0.5);
      M.t(
        M.v(...p0, ...d, ao * 0.6, col, WOOD, 0, 0.6),
        M.v(...p1, ...d, ao * 0.6, col, WOOD, 0, 0.6),
        M.v(...p2, ...d, ao, col, WOOD, 0, 1.25),
      );
    }
  }
}

export function mat(M, H, x, z, rx, rz, yaw, thick, R, colA, colB, o = {}) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    ph = R() * 6,
    y0 = H(x, z);
  const g = (px, pz) => H(px, pz);
  const ns = o.strands ?? 30;
  for (let i = 0; i < ns; i++) {
    const an = R() * TAU,
      u = Math.pow(R(), 0.8) * (1 + 0.3 * Math.sin(an * 2 + ph) + 0.2 * Math.sin(an * 5 + ph * 2)) * 1.1;
    const lx = Math.cos(an) * rx * u,
      lz = Math.sin(an) * rz * u,
      qx = x + lx * c - lz * s,
      qz = z + lx * s + lz * c;
    const a = R() * TAU,
      L = (o.len || 0.16) * (0.5 + R() * 1.0),
      w = (o.w || 0.018) * (0.7 + R() * 0.9),
      dx = Math.cos(a) * L,
      dz = Math.sin(a) * L;
    const lf = thick * Math.max(0, 1 - u * u) + 0.03 + R() * 0.03,
      y1 = g(qx, qz) + lf,
      y2 = g(qx + dx, qz + dz) + lf + R() * 0.03;
    if (Math.abs(y2 - y1) > L) continue;
    const ox = (-dz / L) * w,
      oz = (dx / L) * w;
    const cc = mix3(colA, colB, R() * R()),
      k = 0.6 + R() * 0.8,
      nx = (R() - 0.5) * 0.8,
      nz = (R() - 0.5) * 0.8;
    const v0 = M.v(qx + ox, y1, qz + oz, nx, 1, nz, 1, cc, LITTER, 0, k),
      v1 = M.v(qx - ox, y1, qz - oz, nx, 1, nz, 1, cc, LITTER, 0, k);
    M.t(v0, v1, M.v(qx + dx, y2, qz + dz, nx, 1, nz, 1, cc, LITTER, 0, k));
    M.t(
      v0,
      v1,
      M.v(qx + dx * 0.9 - dz * 0.4, y2 + 0.02, qz + dz * 0.9 + dx * 0.4, nx, 1, nz, 1, cc, LITTER, 0, k * 0.9),
    );
  }
}

export function tuft(M, x, y, z, h, R, pal, o = {}) {
  const nb = o.blades || Math.round(18 + h * 40),
    w0 = o.w || 0.022,
    spread = (o.spread || 0.2 * h) * (0.6 + R() * 1.0),
    lean = o.lean || [0, 0];
  const habit = 0.7 + R() * 0.6,
    side = R() * TAU,
    lop = R() * 0.6,
    tone = 0.8 + R() * 0.35,
    oldK = (o.old ?? 0.3) * (0.5 + R());
  const lx = lean[0] + Math.cos(side) * lop * 0.4,
    lz = lean[1] + Math.sin(side) * lop * 0.4;
  for (let i = 0; i < nb; i++) {
    const a = R() < lop ? side + (R() - 0.5) * 2.5 : R() * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      r0 = spread * Math.sqrt(R());
    const old = R() < oldK,
      L = h * (0.45 + R() * 0.7) * (old ? 0.8 : 1),
      out = (old ? 0.9 + R() * 0.5 : 0.15 + R() * 0.7 + (r0 / spread) * 0.35) * habit;
    const bx = x + c * r0,
      bz = z + s * r0,
      w = w0 * (0.7 + R() * 0.6),
      tw = (R() - 0.5) * 1.6,
      sx = -Math.sin(a + tw) * w,
      sz = Math.cos(a + tw) * w;
    const col = old ? pal.old : mix3(pal.a, pal.b, R()),
      k = (0.65 + R() * 0.6) * tone;
    const droop = Math.min(1, old ? 0.8 : 0.2 + out * 0.55);
    const pt = (u) => {
      const d = L * out * u * (0.6 + 0.6 * u),
        yy = L * u * (1 - droop * u * 0.7) - 0.02;
      return [bx + c * d + lx * L * u * u, y + yy, bz + s * d + lz * L * u * u];
    };
    const nx = c * 0.7 + (R() - 0.5) * 0.6,
      nz = s * 0.7 + (R() - 0.5) * 0.6,
      ny = 0.8;
    const p0 = pt(0),
      p2 = pt(1),
      p1 = pt(0.5);
    const v0 = M.v(p0[0], p0[1] - 0.05, p0[2], nx, ny, nz, 0.35, pal.base, GRASS, 0, k);
    const v2 = M.v(p1[0] - sx, p1[1], p1[2] - sz, nx, ny, nz, 0.8, col, GRASS, 0.35, k),
      v3 = M.v(p1[0] + sx, p1[1], p1[2] + sz, nx, ny, nz, 0.8, col, GRASS, 0.35, k);
    const v4 = M.v(p2[0], p2[1], p2[2], nx, ny, nz, 1, mix3(col, pal.tip, 0.6), GRASS, 1, k * 1.1);
    M.t(v0, v2, v3);
    M.t(v2, v4, v3);
  }
  const ns = o.seeds ?? 0;
  for (let i = 0; i < ns; i++) {
    const a = R() * TAU,
      c = Math.cos(a),
      s = Math.sin(a),
      L = h * (1.0 + R() * 0.35),
      d = L * (0.3 + R() * 0.5),
      w = w0 * 0.5;
    const tx = x + c * d + lean[0] * L,
      ty = y + L * 0.9,
      tz = z + s * d + lean[1] * L,
      mx = x + (tx - x) * 0.8,
      my = y + L * 0.78,
      mz = z + (tz - z) * 0.8;
    const v0 = M.v(x - s * w, y - 0.05, z + c * w, c, 0.8, s, 0.5, pal.a, GRASS, 0),
      v1 = M.v(x + s * w, y - 0.05, z - c * w, c, 0.8, s, 0.5, pal.a, GRASS, 0);
    const v2 = M.v(mx, my, mz, c, 0.8, s, 1, pal.tip, GRASS, 0.8);
    M.t(v0, v1, v2);
    const hw = w0 * 0.7,
      hx = (mx + tx) / 2,
      hy = (my + ty) / 2,
      hz = (mz + tz) / 2;
    M.q(
      v2,
      M.v(hx - s * hw, hy, hz + c * hw, c, 0.8, s, 1, pal.seed, GRASS, 0.9),
      M.v(tx, ty, tz, c, 0.8, s, 1, pal.seed, GRASS, 1),
      M.v(hx + s * hw, hy, hz - c * hw, c, 0.8, s, 1, pal.seed, GRASS, 0.9),
    );
  }
}

function leaves(M, cx, cy, cz, r, ox, oy, oz, R, col, ao, sw, n, size) {
  for (let i = 0; i < n; i++) {
    const d = nrm([R() * 2 - 1, R() * 1.6 - 0.6, R() * 2 - 1]),
      q = r * (0.3 + 0.7 * R()),
      px = cx + d[0] * q,
      py = cy + d[1] * q * 0.8,
      pz = cz + d[2] * q;
    const t = nrm(cross(d, [R() - 0.5, 1, R() - 0.5])),
      L = size * (0.7 + R() * 0.8),
      w = L * 0.45;
    const nx = ox + d[0] * 0.8,
      ny = oy + d[1] * 0.8 + 0.3,
      nz = oz + d[2] * 0.8,
      k = 0.65 + R() * 0.65,
      a2 = ao * (0.75 + 0.25 * (q / r));
    const b = M.v(
      px - d[0] * L * 0.4 - t[0] * w * 0.7,
      py - d[1] * L * 0.4 - t[1] * w * 0.7,
      pz - d[2] * L * 0.4 - t[2] * w * 0.7,
      nx,
      ny,
      nz,
      a2 * 0.7,
      col,
      LEAF,
      sw,
      k * 0.8,
    );
    const l = M.v(
      px + t[0] * w - d[0] * L * 0.3,
      py + t[1] * w + w * 0.3 - d[1] * L * 0.3,
      pz + t[2] * w - d[2] * L * 0.3,
      nx + t[0] * 0.5,
      ny,
      nz + t[2] * 0.5,
      a2,
      col,
      LEAF,
      sw,
      k,
    );
    const e = M.v(
      px + d[0] * L * 0.6,
      py + d[1] * L * 0.6,
      pz + d[2] * L * 0.6,
      nx,
      ny,
      nz,
      a2,
      col,
      LEAF,
      sw,
      k * 1.15,
    );
    M.t(b, l, e);
  }
}

export function shrub(M, x, y, z, h, R, pal, o = {}) {
  const ns = o.stems || 7 + ((R() * 5) | 0),
    wide = o.wide || 0.9,
    dead = o.dead ?? 0.25,
    size = o.size || 0.07,
    lean = o.lean || [0, 0];
  const sw = (u, p) => Math.min(1, Math.max(0, (p[1] - y) / h));
  const stemR = Math.max(0.012, h * 0.016),
    deadSide = R() * TAU,
    kind = o.char ? CHAR : WOOD,
    per = o.per || 10;
  const tone = mix3(pal.a, pal.b, R());
  for (let i = 0; i < ns; i++) {
    let a = (i / ns) * TAU + R() * 0.8;
    const L = h * (0.55 + R() * 0.55),
      out = wide * (0.25 + R() * 1.0);
    const isDead = o.char || R() < dead * (1 + 0.9 * Math.cos(a - deadSide));
    const pts = [[x + Math.cos(a) * 0.05, y - 0.15, z + Math.sin(a) * 0.05]];
    let yy = 0;
    for (let j = 1; j <= 4; j++) {
      const u = j / 4;
      a += (R() - 0.5) * 0.7;
      yy += (L / 4) * (0.95 - 0.6 * out * u) * (0.7 + R() * 0.6);
      const p = pts[j - 1];
      pts.push([
        p[0] + (Math.cos(a) * (L * out)) / 4 + lean[0] * h * 0.25,
        y + yy,
        p[2] + (Math.sin(a) * (L * out)) / 4 + lean[1] * h * 0.25,
      ]);
    }
    const sc = isDead ? pal.dead : [pal.stem[0] * 0.6, pal.stem[1] * 0.6, pal.stem[2] * 0.6];
    tube(
      M,
      isDead ? pts : [pts[0], pts[2], pts[4]],
      isDead
        ? [stemR * 1.4, stemR * 1.1, stemR * 0.9, stemR * 0.75, stemR * 0.6]
        : [stemR * 1.4, stemR * 0.95, stemR * 0.6],
      3,
      sc,
      kind,
      { R, ao: isDead ? 0.8 : 0.55, sway: sw, vary: 0.4, lift: 0.3 },
    );
    const nf = (o.char ? 2 : 3) + ((R() * 2) | 0),
      ends = [pts[4], pts[3], pts[2], mix3(pts[1], pts[2], 0.6)];
    for (let f = 0; f < nf; f++) {
      const j = 2 + (f % 2),
        p = pts[j],
        a2 = a + (R() - 0.5) * 2.6,
        l2 = L * (0.2 + R() * 0.3),
        up = 0.3 + R() * 0.7;
      const m = [p[0] + Math.cos(a2) * l2 * 0.5, p[1] + l2 * up * 0.4, p[2] + Math.sin(a2) * l2 * 0.5],
        e = [m[0] + Math.cos(a2 + 0.4) * l2 * 0.4, m[1] + l2 * up * 0.6, m[2] + Math.sin(a2 + 0.4) * l2 * 0.4];
      if (isDead)
        tube(
          M,
          isDead ? [p, m, e] : [p, e],
          isDead ? [stemR * 0.8, stemR * 0.65, stemR * 0.55] : [stemR * 0.8, stemR * 0.6],
          3,
          sc,
          kind,
          { R, ao: isDead ? 0.85 : 0.6, sway: sw, lift: 0.3, vary: 0.3 },
        );
      ends.push(e);
    }
    if (isDead) continue;
    for (const e of ends) {
      if (R() < 0.12) continue;
      const cr = h * (o.clump || 0.2) * (0.7 + R() * 0.7),
        ox = (e[0] - x) / h,
        oz = (e[2] - z) / h,
        oy = (e[1] - y) / h - 0.4;
      const col = mix3(tone, R() < 0.5 ? pal.a : pal.b, R() * 0.7),
        ao = 0.5 + 0.5 * Math.min(1, (e[1] - y) / h + Math.hypot(ox, oz) * 0.3);
      leaves(
        M,
        e[0],
        e[1] - cr * 0.3,
        e[2],
        cr,
        ox,
        oy,
        oz,
        R,
        col,
        ao,
        sw(0, e),
        Math.max(3, Math.round(per * 0.8)),
        size,
      );
      if (pal.flower && R() < (o.flowerK || 0.35))
        leaves(M, e[0], e[1] + cr * 0.4, e[2], cr * 0.7, ox, oy + 0.5, oz, R, pal.flower, 1, sw(0, e), 3, size * 0.55);
    }
  }
}

export function cushion(M, H, x, z, r, h, R, pal, o = {}) {
  const lobes = 4 + ((R() * 5) | 0),
    y0 = H(x, z),
    size = o.size || 0.06,
    n = o.per || 14;
  for (let i = 0; i < lobes; i++) {
    const a = R() * TAU,
      d = i ? r * (0.25 + R() * 0.7) : 0,
      cx = x + Math.cos(a) * d,
      cz = z + Math.sin(a) * d,
      lr = r * (i ? 0.25 + R() * 0.3 : 0.5),
      lh = h * (0.5 + R() * 0.6);
    const cy = Math.max(y0 - 0.4, Math.min(y0 + 0.4, H(cx, cz))),
      col = mix3(pal.a, pal.b, R());
    for (let k = 0; k < n * 1.4; k++) {
      const an = R() * TAU,
        u = Math.sqrt(R()),
        px = cx + Math.cos(an) * lr * u,
        pz = cz + Math.sin(an) * lr * u,
        top = lh * Math.sqrt(Math.max(0.05, 1 - u * u * 0.85)),
        py = cy + top * (0.3 + 0.7 * R()) - 0.03;
      const fl = pal.flower && R() < (o.flowerK || 0.3) * 0.6;
      leaves(
        M,
        px,
        py + (fl ? size * 0.6 : 0),
        pz,
        size * 0.4,
        Math.cos(an) * u,
        0.9,
        Math.sin(an) * u,
        R,
        fl ? pal.flower : col,
        0.45 + 0.55 * ((py - cy) / (lh + 1e-3)),
        0.2,
        1,
        fl ? size * 0.6 : size * 0.85,
      );
    }
  }
}

export function rosette(M, x, y, z, r, R, pal, o = {}) {
  const nf = o.fronds || 6 + ((R() * 5) | 0),
    w = o.w || r * 0.16;
  for (let i = 0; i < nf; i++) {
    const a = (i / nf) * TAU + R() * 0.7,
      c = Math.cos(a),
      s = Math.sin(a),
      L = r * (0.6 + R() * 0.5),
      up = (o.up || 0.9) * (0.6 + R() * 0.6);
    const col = R() < (o.old || 0.2) ? pal.old : mix3(pal.a, pal.b, R()),
      N = 7;
    const at = (u) => [x + c * L * u, y + L * up * (u * 1.3 - u * u * 0.95) - 0.05, z + s * L * u];
    for (let j = 1; j < N; j++) {
      const u = j / N,
        p = at(u),
        q = at(u + 0.6 / N),
        ww = w * Math.sin(Math.PI * (u * 0.85 + 0.12)) * 1.3,
        ao = 0.45 + 0.55 * u;
      for (const sg of [-1, 1]) {
        const ex = p[0] - s * ww * sg + c * ww * 0.6,
          ez = p[2] + c * ww * sg + s * ww * 0.6,
          k = 0.75 + R() * 0.5;
        M.t(
          M.v(p[0], p[1], p[2], c * 0.4, 1, s * 0.4, ao * 0.8, col, LEAF, u, k * 0.8),
          M.v(q[0], q[1], q[2], c * 0.4, 1, s * 0.4, ao, col, LEAF, u, k),
          M.v(ex, p[1] - ww * 0.25, ez, c * 0.4 - s * 0.5 * sg, 1, s * 0.4 + c * 0.5 * sg, ao, col, LEAF, u, k * 1.1),
        );
      }
    }
  }
}

export function sapling(M, x, y, z, h, R, pal, o = {}) {
  const sw = (u, p) => Math.min(1, Math.max(0, (p[1] - y) / h)),
    lx = (R() - 0.5) * 0.15 * h,
    lz = (R() - 0.5) * 0.15 * h;
  const at = (u) => [x + lx * u * u, y + h * u, z + lz * u * u];
  tube(
    M,
    [[x, y - 0.15, z], at(0.3), at(0.65), at(1)],
    [0.03 * h + 0.012, 0.025 * h + 0.01, 0.018 * h + 0.01, 0.012],
    4,
    pal.stem,
    WOOD,
    { R, ao: 0.7, sway: sw },
  );
  const wh = 4 + ((h * 3) | 0);
  for (let i = 0; i <= wh; i++) {
    const u = 0.25 + (0.75 * i) / wh,
      p = at(u),
      nb = i === wh ? 1 : 4 + ((R() * 3) | 0),
      L = h * 0.38 * (1.1 - u) + 0.06;
    for (let b = 0; b < nb; b++) {
      const a = (b / nb) * TAU + i * 1.3 + R() * 0.5,
        c = i === wh ? 0 : Math.cos(a),
        s = i === wh ? 0 : Math.sin(a);
      const e = [p[0] + c * L, p[1] + L * (i === wh ? 1.2 : 0.35 + R() * 0.3), p[2] + s * L],
        m = mix3(p, e, 0.6);
      const col = mix3(pal.a, pal.b, R() * 0.6 + u * 0.4),
        sz = o.size || 0.08;
      leaves(M, m[0], m[1], m[2], Math.max(0.06, L * 0.35), c, 0.4, s, R, col, 0.6 + 0.4 * u, u, 5, sz);
      leaves(M, e[0], e[1], e[2], Math.max(0.05, L * 0.25), c, 0.6, s, R, pal.b, 0.75 + 0.25 * u, u, 4, sz * 0.9);
    }
  }
}
