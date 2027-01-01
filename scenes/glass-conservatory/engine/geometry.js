import { X, add, sub, scale, cross, dot, norm, len, anyPerp, rotateAxis, madd } from './math.js';

export class MeshBuilder {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.w = [];
    this.e = [];
    this.i = [];
    this.count = 0;
    this.xf = null;
    this.nxf = null;
    this.stack = [];
    this.color = [1, 1, 1, 1];
    this.wind = [0, 0, 0, 0];
    this.extra = [0, 0, 0, 0];
  }
  get vertexCount() {
    return this.count;
  }
  push(xf) {
    this.stack.push(this.xf);
    this.setTransform(this.xf ? X.mul(this.xf, xf) : xf);
    return this;
  }
  pop() {
    this.setTransform(this.stack.pop());
    return this;
  }
  setTransform(xf) {
    this.xf = xf;
    if (!xf) {
      this.nxf = null;
      return this;
    }
    const a = xf[0],
      b = xf[1],
      c = xf[2],
      d = xf[4],
      e = xf[5],
      f = xf[6],
      g = xf[8],
      h = xf[9],
      k = xf[10];
    const A = e * k - f * h,
      B = -(d * k - f * g),
      C = d * h - e * g;
    const det = a * A + b * B + c * C || 1e-12;
    this.nxf = [
      A / det,
      B / det,
      C / det,
      -(b * k - c * h) / det,
      (a * k - c * g) / det,
      -(a * h - b * g) / det,
      (b * f - c * e) / det,
      -(a * f - c * d) / det,
      (a * e - b * d) / det,
    ];
    this.flip = det < 0;
    return this;
  }
  vertex(p, n, uv = [0, 0], color = this.color, wind = this.wind, extra = this.extra) {
    if (this.xf) {
      p = X.apply(this.xf, p);
      const m = this.nxf;
      n = norm([
        m[0] * n[0] + m[1] * n[1] + m[2] * n[2],
        m[3] * n[0] + m[4] * n[1] + m[5] * n[2],
        m[6] * n[0] + m[7] * n[1] + m[8] * n[2],
      ]);
    }
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    this.uv.push(uv[0], uv[1]);
    this.c.push(color[0], color[1], color[2], color[3] ?? 1);
    this.w.push(wind[0], wind[1], wind[2], wind[3]);
    this.e.push(extra[0], extra[1], extra[2], extra[3]);
    return this.count++;
  }
  tri(a, b, c) {
    if (this.xf && this.flip) this.i.push(a, c, b);
    else this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  append(g, xf) {
    if (g instanceof MeshBuilder) g = g.build();
    const prev = this.xf;
    if (xf) this.push(xf);
    const base = this.count,
      n = g.position.length / 3;
    for (let k = 0; k < n; k++) {
      this.vertex(
        [g.position[k * 3], g.position[k * 3 + 1], g.position[k * 3 + 2]],
        [g.normal[k * 3], g.normal[k * 3 + 1], g.normal[k * 3 + 2]],
        g.uv ? [g.uv[k * 2], g.uv[k * 2 + 1]] : [0, 0],
        g.color ? Array.from(g.color.subarray(k * 4, k * 4 + 4)) : this.color,
        g.wind ? Array.from(g.wind.subarray(k * 4, k * 4 + 4)) : this.wind,
        g.extra ? Array.from(g.extra.subarray(k * 4, k * 4 + 4)) : this.extra,
      );
    }
    for (let k = 0; k < g.index.length; k += 3)
      this.tri(base + g.index[k], base + g.index[k + 1], base + g.index[k + 2]);
    if (xf) this.pop();
    else this.setTransform(prev);
    return this;
  }
  build() {
    return {
      position: new Float32Array(this.p),
      normal: new Float32Array(this.n),
      uv: new Float32Array(this.uv),
      color: new Float32Array(this.c),
      wind: new Float32Array(this.w),
      extra: new Float32Array(this.e),
      index: new Uint32Array(this.i),
    };
  }
}

export function surface(b, nu, nv, fn, opts = {}) {
  const { closeU = false, closeV = false, flip = false } = opts;
  const cu = closeU ? nu : nu + 1,
    cv = closeV ? nv : nv + 1;
  const pts = [];
  for (let j = 0; j < cv; j++) for (let i = 0; i < cu; i++) pts.push(fn(i / nu, j / nv, i, j));
  const P = (i, j) => {
    if (closeU) i = (i + nu) % nu;
    else i = Math.max(0, Math.min(nu, i));
    if (closeV) j = (j + nv) % nv;
    else j = Math.max(0, Math.min(nv, j));
    return pts[j * cu + i].p;
  };
  const base = b.count;
  for (let j = 0; j < cv; j++)
    for (let i = 0; i < cu; i++) {
      const s = pts[j * cu + i];
      let n = s.n;
      if (!n) {
        const du = sub(P(i + 1, j), P(i - 1, j)),
          dv = sub(P(i, j + 1), P(i, j - 1));
        n = cross(du, dv);
        if (len(n) < 1e-12) n = cross(sub(P(i + 1, j + 1), P(i - 1, j - 1)), sub(P(i - 1, j + 1), P(i + 1, j - 1)));
        n = norm(n);
        if (flip) n = scale(n, -1);
      }
      b.vertex(s.p, n, s.uv || [i / nu, j / nv], s.c || b.color, s.w || b.wind, s.e || b.extra);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const i1 = closeU ? (i + 1) % nu : i + 1,
        j1 = closeV ? (j + 1) % nv : j + 1;
      const a = base + j * cu + i,
        bb = base + j * cu + i1,
        c = base + j1 * cu + i1,
        d = base + j1 * cu + i;
      if (flip) b.quad(a, d, c, bb);
      else b.quad(a, bb, c, d);
    }
  return b;
}

export function box(b, c, s, opts = {}) {
  const [hx, hy, hz] = [s[0] / 2, s[1] / 2, s[2] / 2];
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0], hx, hz, hy],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0], hx, hz, hy],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1], hy, hx, hz],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1], hy, hx, hz],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0], hz, hx, hy],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0], hz, hx, hy],
  ];
  for (const [n, u, v, hn, hu, hv] of faces) {
    if (opts.skip && opts.skip(n)) continue;
    const o = madd(c, n, hn),
      base = b.count;
    const cs = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [su, sv] of cs) {
      const p = madd(madd(o, u, su * hu), v, sv * hv);
      b.vertex(p, n, [su * hu + (opts.uvOffset || 0), sv * hv]);
    }
    b.quad(base, base + 1, base + 2, base + 3);
  }
  return b;
}

export function bevelBox(b, c, s, r, seg = 2) {
  const h = [s[0] / 2 - r, s[1] / 2 - r, s[2] / 2 - r];
  const faces = [
    [
      [1, 0, 0],
      [0, 0, -1],
      [0, 1, 0],
    ],
    [
      [-1, 0, 0],
      [0, 0, 1],
      [0, 1, 0],
    ],
    [
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, -1],
    ],
    [
      [0, -1, 0],
      [1, 0, 0],
      [0, 0, 1],
    ],
    [
      [0, 0, 1],
      [1, 0, 0],
      [0, 1, 0],
    ],
    [
      [0, 0, -1],
      [-1, 0, 0],
      [0, 1, 0],
    ],
  ];
  const N = seg * 2 + 1;
  for (const [n, u, v] of faces) {
    const hn = Math.abs(dot(n, h)),
      hu = Math.abs(dot(u, h)),
      hv = Math.abs(dot(v, h));
    const coord = (k, hh) => {
      if (k <= seg) {
        const a = (seg - k) / seg;
        return [-(hh + (r * Math.sin((a * Math.PI) / 4)) / Math.cos((a * Math.PI) / 4)), 0];
      }
      const a = (k - seg - 1) / seg;
      return [hh + r * Math.tan((a * Math.PI) / 4), 0];
    };
    surface(b, N, N, (uu, vv, i, j) => {
      const x = coord(i, hu)[0],
        y = coord(j, hv)[0];
      const q = add(add(scale(n, hn + r), scale(u, x)), scale(v, y));
      const inner = [
        Math.max(-h[0], Math.min(h[0], q[0])),
        Math.max(-h[1], Math.min(h[1], q[1])),
        Math.max(-h[2], Math.min(h[2], q[2])),
      ];
      const d = norm(sub(q, inner));
      const p = add(c, madd(inner, d, r));
      return { p, n: d, uv: [x, y] };
    });
  }
  return b;
}

export function lathe(b, profile, segs = 32, opts = {}) {
  const { start = 0, end = Math.PI * 2, smooth = true } = opts;
  const closed = Math.abs(end - start - Math.PI * 2) < 1e-6;
  let vl = [0];
  for (let k = 1; k < profile.length; k++)
    vl.push(vl[k - 1] + Math.hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
  if (smooth) {
    return surface(
      b,
      segs,
      profile.length - 1,
      (u, v, i, j) => {
        const a = start + (end - start) * u,
          [r, y] = profile[j];
        return {
          p: [Math.cos(a) * r, y, -Math.sin(a) * r],
          uv: [u * (end - start) * Math.max(r, 0.05), vl[j]],
          ...(opts.fn ? opts.fn(u, j, r, y) : {}),
        };
      },
      { closeU: closed },
    );
  }
  for (let k = 0; k < profile.length - 1; k++) {
    const [r0, y0] = profile[k],
      [r1, y1] = profile[k + 1];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1,
      nr = (y1 - y0) / l,
      ny = -(r1 - r0) / l;
    surface(
      b,
      segs,
      1,
      (u, v, i, j) => {
        const a = start + (end - start) * u,
          r = j ? r1 : r0,
          y = j ? y1 : y0;
        return {
          p: [Math.cos(a) * r, y, -Math.sin(a) * r],
          n: [Math.cos(a) * nr, ny, -Math.sin(a) * nr],
          uv: [u * (end - start) * Math.max(r, 0.05), vl[k + j]],
        };
      },
      { closeU: closed },
    );
  }
  return b;
}

export function cylinder(b, r0, r1, h, segs = 16, caps = true) {
  lathe(
    b,
    [
      [r0, 0],
      [r1, h],
    ],
    segs,
    { smooth: true },
  );
  if (caps) {
    if (r1 > 0) disc(b, [0, h, 0], r1, segs, 1);
    if (r0 > 0) disc(b, [0, 0, 0], r0, segs, -1);
  }
  return b;
}
export function disc(b, c, r, segs = 24, dir = 1) {
  const ctr = b.vertex(c, [0, dir, 0], [0, 0]);
  const base = b.count;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    b.vertex([c[0] + Math.cos(a) * r, c[1], c[2] - Math.sin(a) * r], [0, dir, 0], [Math.cos(a) * r, Math.sin(a) * r]);
  }
  for (let i = 0; i < segs; i++) dir > 0 ? b.tri(ctr, base + i, base + i + 1) : b.tri(ctr, base + i + 1, base + i);
  return b;
}
export function sphere(b, c, r, nu = 16, nv = 10, sy = 1) {
  return surface(
    b,
    nu,
    nv,
    (u, v) => {
      const th = u * Math.PI * 2,
        ph = v * Math.PI;
      const n = [Math.sin(ph) * Math.cos(th), -Math.cos(ph), -Math.sin(ph) * Math.sin(th)];
      return {
        p: [c[0] + n[0] * r, c[1] + n[1] * r * sy, c[2] + n[2] * r],
        n: norm([n[0], n[1] / sy, n[2]]),
        uv: [u, v],
      };
    },
    { closeU: true },
  );
}

export function frames(path, upHint) {
  const n = path.length,
    T = [],
    N = [],
    B = [];
  for (let i = 0; i < n; i++) T.push(norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
  let n0 = upHint ? norm(sub(upHint, scale(T[0], dot(upHint, T[0])))) : anyPerp(T[0]);
  if (len(n0) < 1e-6 || !isFinite(n0[0])) n0 = anyPerp(T[0]);
  N.push(n0);
  B.push(cross(T[0], n0));
  for (let i = 1; i < n; i++) {
    const axis = cross(T[i - 1], T[i]),
      s = len(axis);
    let nn = N[i - 1];
    if (s > 1e-8) nn = rotateAxis(nn, scale(axis, 1 / s), Math.atan2(s, dot(T[i - 1], T[i])));
    nn = norm(sub(nn, scale(T[i], dot(nn, T[i]))));
    N.push(nn);
    B.push(cross(T[i], nn));
  }
  return { T, N, B };
}

export function tube(b, path, radius, segs = 8, opts = {}) {
  const n = path.length;
  if (n < 2) return b;
  const F = opts.frames || frames(path, opts.up);
  const rf = typeof radius === 'function' ? radius : () => radius;
  const prof =
    opts.profile ||
    Array.from({ length: segs }, (_, k) => [Math.cos((k / segs) * Math.PI * 2), Math.sin((k / segs) * Math.PI * 2)]);
  const pc = prof.length,
    closedProf = opts.closedProfile ?? true;
  let L = [0];
  for (let i = 1; i < n; i++) L.push(L[i - 1] + len(sub(path[i], path[i - 1])));
  const total = L[n - 1] || 1;
  const base = b.count;
  const cols = closedProf ? pc + 1 : pc;
  for (let i = 0; i < n; i++) {
    const t = L[i] / total,
      r = rf(t, i);
    for (let k = 0; k < cols; k++) {
      const q = prof[k % pc];
      const off = add(scale(F.N[i], q[0] * r), scale(F.B[i], q[1] * r));
      let nn;
      if (opts.profileNormals) nn = opts.profileNormals[k % pc];
      else if (!opts.profile) nn = q;
      else {
        const a = prof[(k + 1) % pc],
          c = prof[(k - 1 + pc) % pc];
        const tx = a[0] - c[0],
          ty = a[1] - c[1];
        nn = [ty, -tx];
      }
      const nrm = norm(add(scale(F.N[i], nn[0]), scale(F.B[i], nn[1])));
      const ex = opts.fn ? opts.fn(t, k / pc, i) : {};
      b.vertex(
        add(path[i], off),
        ex.n || nrm,
        ex.uv || [(k / pc) * (opts.uScale || 1), L[i] * (opts.vScale || 1)],
        ex.c || b.color,
        ex.w || b.wind,
        ex.e || b.extra,
      );
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < cols - 1; k++) {
      const a = base + i * cols + k,
        c = a + 1,
        d = a + cols,
        e = d + 1;
      b.quad(a, c, e, d);
    }
  if (opts.caps) {
    for (const [i, s] of [
      [0, -1],
      [n - 1, 1],
    ]) {
      const t = L[i] / total,
        r = rf(t, i);
      if (r <= 0) continue;
      const ctr = b.vertex(path[i], scale(F.T[i], s), [0.5, 0.5]);
      const cb = b.count;
      for (let k = 0; k < pc; k++) {
        const q = prof[k];
        b.vertex(add(path[i], add(scale(F.N[i], q[0] * r), scale(F.B[i], q[1] * r))), scale(F.T[i], s), [
          q[0] * 0.5 + 0.5,
          q[1] * 0.5 + 0.5,
        ]);
      }
      for (let k = 0; k < pc; k++) {
        const k1 = (k + 1) % pc;
        s > 0 ? b.tri(ctr, cb + k, cb + k1) : b.tri(ctr, cb + k1, cb + k);
      }
    }
  }
  return b;
}

export function ribbon(b, path, width, sideFn, opts = {}) {
  const across = opts.across || 2,
    n = path.length;
  let L = [0];
  for (let i = 1; i < n; i++) L.push(L[i - 1] + len(sub(path[i], path[i - 1])));
  const total = L[n - 1] || 1;
  return surface(
    b,
    across,
    n - 1,
    (u, v, i, j) => {
      const t = L[j] / total,
        w = typeof width === 'function' ? width(t) : width;
      const side = sideFn(t, j),
        s = (u - 0.5) * 2;
      let p = madd(path[j], side, s * w * 0.5);
      const ex = opts.fn ? opts.fn(t, s, j, p) : {};
      if (ex.p) p = ex.p;
      return { p, uv: [u, t], n: ex.n, c: ex.c, w: ex.w, e: ex.e };
    },
    { flip: opts.flip },
  );
}

export function extrude(b, profile, path, opts = {}) {
  if (opts.flat) {
    const F = frames(path, opts.up);
    for (let k = 0; k < profile.length; k++) {
      const a = profile[k],
        c = profile[(k + 1) % profile.length];
      const ex = c[0] - a[0],
        ey = c[1] - a[1],
        l = Math.hypot(ex, ey) || 1;
      const n2 = [ey / l, -ex / l];
      tube(b, path, 1, 0, { profile: [a, c], profileNormals: [n2, n2], closedProfile: false, frames: F, fn: opts.fn });
    }
    return b;
  }
  return tube(b, path, 1, 0, { ...opts, profile });
}

export function computeNormals(g, weld = true) {
  const n = g.position.length / 3,
    acc = new Float32Array(n * 3);
  const key = (i) =>
    weld
      ? `${Math.round(g.position[i * 3] * 1e4)},${Math.round(g.position[i * 3 + 1] * 1e4)},${Math.round(g.position[i * 3 + 2] * 1e4)}`
      : i;
  const map = new Map(),
    id = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = key(i);
    if (!map.has(k)) map.set(k, map.size);
    id[i] = map.get(k);
  }
  const wacc = new Float32Array(map.size * 3);
  for (let t = 0; t < g.index.length; t += 3) {
    const a = g.index[t],
      b = g.index[t + 1],
      c = g.index[t + 2];
    const pa = g.position.subarray(a * 3, a * 3 + 3),
      pb = g.position.subarray(b * 3, b * 3 + 3),
      pc = g.position.subarray(c * 3, c * 3 + 3);
    const e1 = sub(pb, pa),
      e2 = sub(pc, pa),
      fn = cross(e1, e2);
    for (const v of [a, b, c]) {
      wacc[id[v] * 3] += fn[0];
      wacc[id[v] * 3 + 1] += fn[1];
      wacc[id[v] * 3 + 2] += fn[2];
    }
  }
  for (let i = 0; i < n; i++) {
    const v = norm([wacc[id[i] * 3], wacc[id[i] * 3 + 1], wacc[id[i] * 3 + 2]]);
    acc.set(v, i * 3);
  }
  g.normal = acc;
  return g;
}

export function bounds(g) {
  const P = g.position,
    n = P.length;
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < n; i += 3) {
    const x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const mn = [x0, y0, z0],
    mx = [x1, y1, z1];
  const c = scale(add(mn, mx), 0.5),
    cx = c[0],
    cy = c[1],
    cz = c[2];
  let r = 0,
    skip = 0;
  for (let i = 0; i < n; i += 3) {
    const dx = P[i] - cx,
      dy = P[i + 1] - cy,
      dz = P[i + 2] - cz;
    if (dx * dx + dy * dy + dz * dz < skip) continue;
    r = Math.max(r, Math.hypot(dx, dy, dz));
    skip = r < 1e100 && r > 1e-100 ? r * r * 0.999999 : 0;
  }
  return { center: c, radius: r, min: mn, max: mx };
}

export function merge(geos) {
  const b = new MeshBuilder();
  for (const g of geos) b.append(g.geometry || g, g.xf);
  return b.build();
}

export function packInstances(list) {
  const a = new Float32Array(list.length * 16);
  list.forEach((it, k) => {
    a.set(it.xf, k * 16);
    a.set(it.params || [0, 0, 0, 0], k * 16 + 12);
  });
  return a;
}
