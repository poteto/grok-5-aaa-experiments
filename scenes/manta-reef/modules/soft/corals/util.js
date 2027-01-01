import { qFromTo, qAxisAngle, qMul, qRot, qConj, qFromBasis, frameFromTangent } from '../core/skeleton.js';

export const TAU = Math.PI * 2;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const UP = [0, 1, 0];

export function perp(t) {
  const a = Math.abs(t[1]) < 0.9 ? UP : [1, 0, 0];
  return norm(cross(a, t));
}
export function rotAxis(v, ax, an) {
  const c = Math.cos(an),
    s = Math.sin(an),
    d = dot(ax, v) * (1 - c),
    x = cross(ax, v);
  return [v[0] * c + x[0] * s + ax[0] * d, v[1] * c + x[1] * s + ax[1] * d, v[2] * c + x[2] * s + ax[2] * d];
}

export function tilt(d, an, az, ref) {
  const x0 = ref ? norm(mad(ref, d, -dot(ref, d))) : perp(d);
  const x = rotAxis(x0, d, az);
  return norm(add(mul(d, Math.cos(an)), mul(x, Math.sin(an))));
}

export function orient(up, yaw = 0) {
  return qMul(qFromTo(UP, norm(up)), qAxisAngle(UP, yaw));
}

export function orientFwd(up, fwd) {
  const y = norm(up);
  let z = mad(fwd, y, -dot(fwd, y));
  if (len(z) < 1e-4) z = perp(y);
  z = norm(z);
  return qFromBasis(cross(y, z), y, z);
}
export { qFromTo, qAxisAngle, qMul, qRot, qConj, qFromBasis, frameFromTangent };

export function frames(pts, side) {
  const out = [];
  let x = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(i - 1, 0)],
      b = pts[Math.min(i + 1, pts.length - 1)];
    const t = norm(sub(b, a));
    if (!x) {
      const s = side || perp(t);
      x = mad(s, t, -dot(s, t));
      if (len(x) < 1e-4) x = perp(t);
      x = norm(x);
    } else {
      x = mad(x, t, -dot(x, t));
      if (len(x) < 1e-4) x = perp(t);
      x = norm(x);
    }
    out.push({ t, x, z: cross(x, t) });
  }
  return out;
}

const UV0 = [0, 0],
  NOATTR = {};
export class MeshB {
  constructor() {
    this.verts = [];
    this.idx = [];
  }
  get count() {
    return this.verts.length;
  }
  v(p, n, skin, o = {}) {
    this.verts.push({
      p,
      n,
      uv: o.uv || UV0,
      node: skin.node,
      node2: skin.node2 ?? skin.node,
      w: skin.w || 0,
      along: clamp(o.along ?? 0, 0, 1),
      ao: clamp(o.ao ?? 1, 0, 1),
      var: clamp(o.var ?? 0.5, 0, 1),
      radMM: clamp(o.radMM ?? 3, 0.2, 60),
      mat: o.mat,
      thin: o.thin || null,
      thinR: o.thin ? o.thinR : 0,
    });
    return this.verts.length - 1;
  }
  tri(a, b, c) {
    this.idx.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.idx.push(a, b, c, a, c, d);
  }
  tube(pts, rad, skin, o = {}) {
    const sides = o.sides || 6;
    const F = o.frames || frames(pts, o.side);
    const n = pts.length;
    const base = this.verts.length;
    const L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + dist(pts[i], pts[i - 1]));
    const tot = L[n - 1] || 1;
    for (let i = 0; i < n; i++) {
      const f = L[i] / tot;
      const r = rad(i, f);
      const sk = skin(i, f);
      const fr = F[i];
      const i0 = Math.max(i - 1, 0),
        i1 = Math.min(i + 1, n - 1);
      const drds = (rad(i1, L[i1] / tot) - rad(i0, L[i0] / tot)) / Math.max(L[i1] - L[i0], 1e-6);
      const flat = typeof o.flat === 'function' ? o.flat(i, f) : (o.flat ?? 1);
      const thin = o.thin !== false && r > 1e-6,
        thinR = r * Math.min(1, flat);
      const node = sk.node,
        node2 = sk.node2 ?? sk.node,
        sw = sk.w || 0;
      const pi = pts[i];
      for (let j = 0; j <= sides; j++) {
        const th = (j / sides) * TAU + (o.phase || 0);
        const c = Math.cos(th),
          s = Math.sin(th);
        const rm = o.ruffle ? o.ruffle(th, i, f) : 1;
        const rx = r * flat * rm,
          rz = r * rm;
        const ox = fr.x[0] * c * rx + fr.z[0] * s * rz,
          oy = fr.x[1] * c * rx + fr.z[1] * s * rz,
          oz = fr.x[2] * c * rx + fr.z[2] * s * rz;
        let nx = (fr.x[0] * c) / flat + fr.z[0] * s,
          ny = (fr.x[1] * c) / flat + fr.z[1] * s,
          nz = (fr.x[2] * c) / flat + fr.z[2] * s;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx = nx / nl - fr.t[0] * drds;
        ny = ny / nl - fr.t[1] * drds;
        nz = nz / nl - fr.t[2] * drds;
        const nl2 = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const at = o.attr ? o.attr(i, f, th) : NOATTR;
        this.verts.push({
          p: [pi[0] + ox, pi[1] + oy, pi[2] + oz],
          n: [nx / nl2, ny / nl2, nz / nl2],
          uv: [j / sides, at.v ?? f],
          node,
          node2,
          w: sw,
          along: clamp(at.along ?? f, 0, 1),
          ao: clamp(at.ao ?? 1, 0, 1),
          var: clamp(at.var ?? 0.5, 0, 1),
          radMM: clamp(at.radMM ?? Math.max(r * 1000, 0.3), 0.2, 60),
          mat: at.mat,
          thin: thin ? [ox, oy, oz] : null,
          thinR: thin ? thinR : 0,
        });
      }
    }
    const W = sides + 1;
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < sides; j++) {
        const a = base + i * W + j,
          b = a + 1,
          c = a + W,
          d = c + 1;
        this.idx.push(a, c, b, b, c, d);
      }
    if (o.capEnd)
      this._cap(pts[n - 1], F[n - 1], rad(n - 1, 1), base + (n - 1) * W, sides, skin(n - 1, 1), o, 1, n - 1);
    if (o.capStart) this._cap(pts[0], F[0], rad(0, 0), base, sides, skin(0, 0), o, -1, 0);
    return this;
  }
  _cap(p, fr, r, ring, sides, sk, o, dir, i) {
    const at = o.attr ? o.attr(i, dir > 0 ? 1 : 0, 0) : {};
    const tip = this.v(mad(p, fr.t, dir * r * (o.capLen ?? 0.8)), mul(fr.t, dir), sk, {
      uv: [0.5, dir > 0 ? 1 : 0],
      along: at.along ?? (dir > 0 ? 1 : 0),
      ao: at.ao ?? 1,
      var: at.var ?? 0.5,
      radMM: at.radMM ?? Math.max(r * 1000, 0.3),
      mat: at.mat,
    });
    if (o.thin !== false && r > 1e-6) {
      this.verts[tip].thin = [0, 0, 0];
      this.verts[tip].thinR = r;
    }
    for (let j = 0; j < sides; j++) {
      if (dir > 0) this.idx.push(ring + j, tip, ring + j + 1);
      else this.idx.push(ring + j, ring + j + 1, tip);
    }
  }
  blob(c, ax, skin, o = {}) {
    const nu = o.nu || 8,
      nv = o.nv || 6;
    const base = this.verts.length;
    const lx = len(ax[0]),
      ly = len(ax[1]),
      lz = len(ax[2]);
    const ix = 1 / (lx * lx),
      iy = 1 / (ly * ly),
      iz = 1 / (lz * lz);
    const A = ax[0],
      B = ax[1],
      C = ax[2];
    for (let i = 0; i <= nv; i++) {
      const ph = (i / nv) * Math.PI;
      const sy = Math.cos(ph),
        sr = Math.sin(ph);
      for (let j = 0; j <= nu; j++) {
        const th = (j / nu) * TAU;
        const d = [sr * Math.cos(th), sy, sr * Math.sin(th)];
        const m = o.lump ? o.lump(d, i, j) : 1;
        const p = [
          c[0] + (A[0] * d[0] + B[0] * d[1] + C[0] * d[2]) * m,
          c[1] + (A[1] * d[0] + B[1] * d[1] + C[1] * d[2]) * m,
          c[2] + (A[2] * d[0] + B[2] * d[1] + C[2] * d[2]) * m,
        ];
        const nn = norm([
          A[0] * ix * d[0] + B[0] * iy * d[1] + C[0] * iz * d[2],
          A[1] * ix * d[0] + B[1] * iy * d[1] + C[1] * iz * d[2],
          A[2] * ix * d[0] + B[2] * iy * d[1] + C[2] * iz * d[2],
        ]);
        const at = o.attr ? o.attr(d, i / nv, j / nu) : NOATTR;
        const sk = typeof skin === 'function' ? skin(p, d) : skin;
        this.verts.push({
          p,
          n: nn,
          uv: [j / nu, i / nv],
          node: sk.node,
          node2: sk.node2 ?? sk.node,
          w: sk.w || 0,
          along: clamp(at.along ?? 0.5, 0, 1),
          ao: clamp(at.ao ?? 1, 0, 1),
          var: clamp(at.var ?? 0.5, 0, 1),
          radMM: clamp(at.radMM ?? 3, 0.2, 60),
          mat: at.mat,
          thin: null,
          thinR: 0,
        });
      }
    }
    if (o.thin !== false) {
      const rr = Math.min(len(ax[0]), len(ax[1]), len(ax[2]));
      if (rr < 0.02) markBlob(this, base, c, rr);
    }
    const W = nu + 1;
    for (let i = 0; i < nv; i++)
      for (let j = 0; j < nu; j++) {
        const a = base + i * W + j,
          b = a + 1,
          c2 = a + W,
          d = c2 + 1;
        if (i > 0) this.idx.push(a, b, c2);
        if (i < nv - 1) this.idx.push(b, d, c2);
      }
    return this;
  }
  smoothNormals(from = 0, ifrom = 0) {
    const V = this.verts;
    for (let i = from; i < V.length; i++) V[i].n = [0, 0, 0];
    for (let t = ifrom; t < this.idx.length; t += 3) {
      const a = V[this.idx[t]],
        b = V[this.idx[t + 1]],
        c = V[this.idx[t + 2]];
      const n = cross(sub(b.p, a.p), sub(c.p, a.p));
      for (const v of [a, b, c]) {
        v.n[0] += n[0];
        v.n[1] += n[1];
        v.n[2] += n[2];
      }
    }
    for (let i = from; i < V.length; i++) V[i].n = norm(V[i].n);
  }
  fixWinding(ifrom = 0) {
    const V = this.verts,
      I = this.idx;
    for (let t = ifrom; t < I.length; t += 3) {
      const a = V[I[t]],
        b = V[I[t + 1]],
        c = V[I[t + 2]];
      const ux = b.p[0] - a.p[0],
        uy = b.p[1] - a.p[1],
        uz = b.p[2] - a.p[2];
      const vx = c.p[0] - a.p[0],
        vy = c.p[1] - a.p[1],
        vz = c.p[2] - a.p[2];
      const s =
        (uy * vz - uz * vy) * (a.n[0] + b.n[0] + c.n[0]) +
        (uz * vx - ux * vz) * (a.n[1] + b.n[1] + c.n[1]) +
        (ux * vy - uy * vx) * (a.n[2] + b.n[2] + c.n[2]);
      if (s < 0) {
        const tmp = I[t + 1];
        I[t + 1] = I[t + 2];
        I[t + 2] = tmp;
      }
    }
  }
  emit(kit, mat, o = {}) {
    if (!this.idx.length) return null;
    this.fixWinding();
    return kit.mesh(this.verts, this.idx, mat, o);
  }
}

export function chainSkin(ids, pts) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + dist(pts[i], pts[i - 1]));
  const tot = L[L.length - 1] || 1;
  return (f) => {
    const s = clamp(f, 0, 1) * tot;
    let i = 0;
    while (i < L.length - 2 && L[i + 1] < s) i++;
    const w = clamp((s - L[i]) / Math.max(L[i + 1] - L[i], 1e-9), 0, 1);
    return { node: ids[i], node2: ids[i + 1], w };
  };
}

export function branch(kit, parent, pts, o = {}) {
  return kit.chain(parent, pts, { ...o, keepBase: parent >= 0 });
}

export const shadowSupport = { proxy: false };
export function emitShadowProxy(kit, mb, mat) {
  if (!shadowSupport.proxy || !mb.idx.length) return null;
  return mb.emit(kit, mat, { lodMask: 0, shadow: true });
}

export function catmull(pts, sub = 2) {
  if (pts.length < 3 || sub < 2) return pts.map((p) => p.slice());
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)],
      p1 = pts[i],
      p2 = pts[i + 1],
      p3 = pts[Math.min(i + 2, pts.length - 1)];
    for (let k = 0; k < sub; k++) {
      const t = k / sub,
        t2 = t * t,
        t3 = t2 * t;
      out.push(
        p1.map(
          (_, c) =>
            0.5 *
            (2 * p1[c] +
              (-p0[c] + p2[c]) * t +
              (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
              (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3),
        ),
      );
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

export function bulb(mb, T, c, d, r, h, sk, sh, ph = 0, lump = 0) {
  const base = mb.verts.length;
  const x0 = perp(d),
    z0 = cross(x0, d);
  const cs = Math.cos(ph),
    sn = Math.sin(ph);
  const xx = x0[0] * cs + z0[0] * sn,
    xy = x0[1] * cs + z0[1] * sn,
    xz = x0[2] * cs + z0[2] * sn;
  const zx = z0[0] * cs - x0[0] * sn,
    zy = z0[1] * cs - x0[1] * sn,
    zz = z0[2] * cs - x0[2] * sn;
  const node = sk.node,
    node2 = sk.node2 ?? sk.node,
    w = sk.w || 0;
  const soft = sh.soft || 0,
    kr = h / r,
    thinR = sh.thin === false ? 0 : -Math.max(Math.min(r, h), 1e-5);
  const { P, N, G, I } = T;
  for (let i = 0, o = 0; i < T.n; i++, o += 3) {
    const m = lump ? 1 + lump * Math.sin(i * 2.4 + ph * 3) : 1;
    const a = P[o] * r * m,
      b = P[o + 1] * h * m,
      e = P[o + 2] * r * m;
    const ox = xx * a + d[0] * b + zx * e,
      oy = xy * a + d[1] * b + zy * e,
      oz = xz * a + d[2] * b + zz * e;
    const na = N[o] * kr,
      nb = N[o + 1] + soft,
      ne = N[o + 2] * kr;
    const l = 1 / Math.sqrt(na * na + nb * nb + ne * ne);
    const g = G[i];
    mb.verts.push({
      p: [c[0] + ox, c[1] + oy, c[2] + oz],
      n: [
        (xx * na + d[0] * nb + zx * ne) * l,
        (xy * na + d[1] * nb + zy * ne) * l,
        (xz * na + d[2] * nb + zz * ne) * l,
      ],
      uv: UV0,
      node,
      node2,
      w,
      along: clamp(mix(sh.along[0], sh.along[1], g), 0, 1),
      ao: clamp(mix(sh.ao[0], sh.ao[1], g), 0, 1),
      var: sh.var,
      radMM: mix(sh.rad[0], sh.rad[1], g),
      mat: sh.mat,
      thin: thinR ? [ox, oy, oz] : null,
      thinR,
    });
  }
  for (let t = 0; t < I.length; t++) mb.idx.push(base + I[t]);
}

export function markBlob(mb, from, c, r) {
  for (let i = from; i < mb.verts.length; i++) {
    const v = mb.verts[i];
    v.thin = [v.p[0] - c[0], v.p[1] - c[1], v.p[2] - c[2]];
    v.thinR = -Math.max(r, 1e-5);
  }
}
