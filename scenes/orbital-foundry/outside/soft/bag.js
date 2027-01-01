import * as __L1 from '../../lib/l1snap.js';

import { add, sub, mul, mad, dot, len, dist, norm, clamp, smooth, lerp, toW, toL, dirL, dirW, quatOf } from './math.js';
import { handsOf, chestPoint } from './path.js';
import { Press } from './press.js';
export const HZ = 60;
export class Lattice {
  constructor(spec) {
    const [nx, ny, nz] = (this.n = spec.grid),
      h = (this.h = spec.h);
    this.N = nx * ny * nz;
    this.spec = spec;
    this.R = new Float64Array(this.N * 3);
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const q = this.id(i, j, k) * 3;
          this.R[q] = ((i / (nx - 1)) * 2 - 1) * h[0];
          this.R[q + 1] = ((j / (ny - 1)) * 2 - 1) * h[1];
          this.R[q + 2] = ((k / (nz - 1)) * 2 - 1) * h[2];
        }
    const L = [];
    const link = (a, b, s) => L.push(a, b, s);
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
          const a = this.id(i, j, k);
          if (i < nx - 1) link(a, this.id(i + 1, j, k), 1);
          if (j < ny - 1) link(a, this.id(i, j + 1, k), 1);
          if (k < nz - 1) link(a, this.id(i, j, k + 1), 1);
          if (i < nx - 1 && j < ny - 1) {
            link(a, this.id(i + 1, j + 1, k), 0.4);
            link(this.id(i + 1, j, k), this.id(i, j + 1, k), 0.4);
          }
          if (i < nx - 1 && k < nz - 1) {
            link(a, this.id(i + 1, j, k + 1), 0.4);
            link(this.id(i + 1, j, k), this.id(i, j, k + 1), 0.4);
          }
          if (j < ny - 1 && k < nz - 1) {
            link(a, this.id(i, j + 1, k + 1), 0.4);
            link(this.id(i, j + 1, k), this.id(i, j, k + 1), 0.4);
          }
        }
    this.links = Float64Array.from(L);
  }
  id(i, j, k) {
    return (k * this.n[1] + j) * this.n[0] + i;
  }
  /*                                    */
  bind(p) {
    const c = [0, 0, 0],
      f = [0, 0, 0];
    for (let a = 0; a < 3; a++) {
      const m = this.n[a] - 1,
        x = clamp((p[a] / this.h[a] + 1) / 2) * m;
      c[a] = Math.min(m - 1, x | 0);
      f[a] = x - c[a];
    }
    return { i: this.id(c[0], c[1], c[2]), f };
  }
  get strides() {
    return [1, this.n[0], this.n[0] * this.n[1]];
  }
  /*                                                         */
  sample(D, p, off = 0) {
    const { i, f } = this.bind(p),
      [sx, sy, sz] = this.strides,
      o = [0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const w = (c & 1 ? f[0] : 1 - f[0]) * (c & 2 ? f[1] : 1 - f[1]) * (c & 4 ? f[2] : 1 - f[2]),
        q = off + (i + (c & 1) * sx + ((c >> 1) & 1) * sy + ((c >> 2) & 1) * sz) * 3;
      o[0] += D[q] * w;
      o[1] += D[q + 1] * w;
      o[2] += D[q + 2] * w;
    }
    return o;
  }
}
/* 
                                                                                                                             
                                                                                                                  
 */
export function warp(spec, x, y, z, st, out, o) {
  const [hx, hy, hz] = spec.h,
    D = 2 * hz;
  let X = x,
    Y = y,
    Z = z;
  const s = st.s;
  if (s !== 0) {
    const sg = st.side || 1,
      a = clamp((hz - z * sg) / D);
    const xn = x / hx,
      yn = y / hy;
    const over = 1 - smooth(st.cw * 0.55, st.cw * 1.5 + 0.08, Math.abs(x - st.cx));
    const overY = 1 - smooth(st.ch * 0.7, st.ch * 1.6 + 0.1, Math.abs(y - st.cy));
    const load = over * overY;
    const g = a + 0.35 * a * (1 - a) * 1.6;
    let dz = s * D * g;
    dz -= (1 - load) * st.wrap * s * D * (1 - 0.45 * a);
    dz += st.skew * s * D * yn * a;
    Z = z + sg * dz;
    const bar = Math.sin(Math.PI * clamp(0.12 + a * 0.95));
    const by = st.bulge * s * (0.35 + 0.65 * bar),
      bx = st.bulge * 0.6 * s * (0.3 + 0.7 * bar);
    Y = y * (1 + by) + st.shear * a * s * D;
    X = x * (1 + bx);
    Z += sg * load * 0.12 * s * D * a * a;
  }
  if (st.q && !spec.pad) {
    const xn = x / hx,
      core = 1 - 0.5 * Math.abs(y / hy);
    X = X - x * st.q * core;
    Y *= 1 + st.q * 0.5;
    Z *= 1 + st.q * 0.5 * (1 - xn * xn * 0.5);
  }
  out[o] = X;
  out[o + 1] = Y;
  out[o + 2] = Z;
}
/*                                          */
export function solveBag(path, crew, B, o = {}) {
  if (!__L1.active('solveBag')) return solveBag__0(path, crew, B, o);
  let r0 = null;
  const g = __L1.once('solveBag', __L1.sig([path.spec, o, path.at(0).F.p, path.at(2).F.p]), () => {
    r0 = solveBag__0(path, crew, B, o);
    const { spec, lat, path: _, ...rest } = r0;
    return rest;
  });
  return r0 || { spec: path.spec, lat: new Lattice(path.spec), ...g, path };
}
function solveBag__0(path, crew, B, o = {}) {
  const spec = path.spec,
    dur = o.duration ?? 5,
    energy = o.energy ?? 1,
    E = clamp(energy, 0.2, 1.5);
  const lat = new Lattice(spec),
    N = lat.N,
    R = lat.R,
    [hx, hy, hz] = spec.h,
    D = 2 * hz;
  const frames = Math.round(dur * HZ) + 1,
    dt = 1 / HZ,
    sub_ = o.substeps ?? 4,
    h = dt / sub_;
  const rec = {
    spec,
    lat,
    frames,
    hz: HZ,
    F: [],
    D: new Float32Array(frames * N * 3),
    strain: new Float32Array(frames),
    depth: new Float32Array(frames),
    force: new Float32Array(frames),
    squeeze: new Float32Array(frames),
    dents: [],
    side: new Int8Array(frames).fill(1),
    speed: new Float32Array(frames),
    path,
  };
  const pre = 20,
    G = [];
  for (let f = -pre; f < frames; f++) G.push(path.at(Math.max(0, f * dt)));
  const vel = G.map((g, i) => {
    const a = G[Math.max(0, i - 1)].F.p,
      b = G[Math.min(G.length - 1, i + 1)].F.p;
    return mul(sub(b, a), 1 / (2 * dt));
  });
  const acc = G.map((g, i) => {
    let a = [0, 0, 0],
      w = 0;
    for (let k = -4; k <= 4; k++) {
      const j = clamp(i + k, 1, G.length - 2),
        ww = 5 - Math.abs(k);
      a = mad(a, sub(vel[j + 1], vel[j - 1]), ww / (2 * dt));
      w += ww;
    }
    a = mul(a, 1 / w);
    const l = len(a);
    return l > 25 ? mul(a, 25 / l) : a;
  });
  const X = Float64Array.from(R),
    V = new Float64Array(N * 3),
    T = new Float64Array(N * 3),
    P = new Float64Array(N * 3),
    T0 = Float64Array.from(R);
  const L = lat.links,
    nl = L.length / 3,
    rest = new Float64Array(nl);
  const omega = 2 * Math.PI * (spec.freq ?? 3.2),
    kk = omega * omega,
    cc = 2 * (spec.zeta ?? 0.42) * omega;
  const st = {
    s: 0,
    side: 1,
    q: 0,
    wrap: 0.9,
    bulge: 0.62,
    shear: 0.12,
    skew: 0.25,
    cw: B.chestHalfW,
    ch: B.chestHalfH,
    cx: 0,
    cy: 0,
  };
  let push = 0,
    pushV = 0,
    q = 0,
    qV = 0;
  const press = spec.pad ? new Press(lat, spec, spec.press) : null;
  if (press) {
    rec.give = new Float32Array(frames * 2);
    rec.volume = new Float32Array(frames).fill(1);
  }
  for (let gi = 0; gi < G.length; gi++) {
    const f = gi - pre,
      t = Math.max(0, f * dt),
      g = G[gi],
      F = g.F,
      sp = g.span;
    const aL = dirL(F, acc[gi]);
    const dents = [];
    let qT = 0,
      chest = null;
    if (sp && sp.who && sp.kind !== 'wear') {
      const J = crew.at(sp.who, t),
        hs = handsOf(sp.hands);
      const on = sp.kind === 'catch' ? smooth(sp.in - 0.05, sp.in + 0.1, t) : 1;
      for (const k of hs) {
        let hp = J['hand' + k];
        if (spec.unit && crew.grip) {
          try {
            const gq = crew.grip(sp.who, t, k);
            if (gq?.held && gq.point?.length === 3 && dist(gq.point, hp) < 0.15) hp = gq.point;
          } catch (e) {
            /* joint */
          }
        }
        const l = toL(F, hp);
        const c = [clamp(l[0], -hx, hx), clamp(l[1], -hy, hy), clamp(l[2], -hz, hz)],
          gap = dist(l, c);
        const w = on * (spec.grab ? 1 - smooth(0.14, 0.3, gap) : 1 - smooth(0.06, 0.2, gap));
        if (w > 0.01) dents.push({ p: l, c, w, hand: k, who: sp.who });
      }
      if (hs.length === 2) {
        const sep = dist(J.handL, J.handR) - 0.07;
        qT = (sep > 1.5 * hx ? clamp(0.035 + (2 * hx - sep) / (2 * hx), 0.02, 0.1) : 0.02) * (sp.squeeze ?? 1) * on;
      }
      if (sp.kind === 'catch' && (sp.against || 'chest') === 'chest' && !g.carried) {
        const cp = toL(F, chestPoint(J, B, sp));
        chest = {
          c: cp,
          n: dirL(F, J.F.z),
          x: dirL(F, J.F.x),
          y: dirL(F, J.F.y),
          w: B.chestHalfW * J.scale,
          h: B.chestHalfH * J.scale,
          seat: (spec.pillow || 0) * 0.3,
        };
        st.cx = clamp(cp[0], -hx * 0.5, hx * 0.5);
        st.cy = clamp(cp[1], -hy * 0.5, hy * 0.5);
        st.cw = chest.w;
        st.ch = chest.h;
      }
    }
    const drive = sp && sp.kind === 'hold' ? clamp(aL[2] / 14, -0.5, 1) * 0.07 * E : 0;
    for (let i = 0; i < sub_; i++) {
      pushV += ((drive - push) * 300 - pushV * 22) * h;
      push += pushV * h;
      qV += ((qT - q) * 250 - qV * 24) * h;
      q += qV * h;
    }
    st.q = q;
    if (g.depth > 0 || (sp && sp.hit)) {
      st.s = g.depth / D;
      st.side = 1;
      st.wrap = sp?.wrap ?? 1.0;
      st.shear = 0.15;
      st.skew = 0.3;
    } else {
      st.s = Math.max(0, push);
      st.side = -1;
      st.wrap = 0.2;
      st.shear = 0;
      st.skew = 0;
      st.cx = st.cy = 0;
    }
    T0.set(T);
    if (gi === 0) T0.set(R);
    if (spec.unit) {
      const dep = g.depth > 0 ? g.depth : 0;
      if (dep > 1e-4) press.solve(T, dep, 1, chest);
      else T.set(R);
      press.gloves(T, dents, dt);
      if (f < 0) continue;
      rec.F.push(F);
      for (let i = 0; i < N * 3; i++) rec.D[f * N * 3 + i] = T[i] - R[i];
      rec.strain[f] = dep / D;
      rec.depth[f] = dep;
      rec.force[f] = g.force;
      rec.side[f] = 1;
      rec.dents.push(dents);
      rec.speed[f] = len(vel[gi]);
      (rec.chest ||= []).push(chest);
      rec.give[f * 2] = press.give[0];
      rec.give[f * 2 + 1] = press.give[1];
      rec.volume[f] = press.vol(T);
      continue;
    }
    if (press) {
      if (st.s > 1e-4) press.solve(T, st.s * D, st.side, st.side > 0 ? chest : null, st.shear * 0.3);
      else T.set(R);
      press.gloves(T, dents, dt);
    } else for (let i = 0; i < N * 3; i += 3) warp(spec, R[i], R[i + 1], R[i + 2], st, T, i);
    if (!press)
      for (const d of dents) {
        const nrm = norm(sub(d.p, d.c), norm([d.c[0] / hx, d.c[1] / hy, d.c[2] / hz]));
        const amt = (spec.grabs ? 0.008 : 0.025 + 0.03 * clamp(st.s * 3)) * d.w * E;
        for (let i = 0; i < N * 3; i += 3) {
          const r2 = ((R[i] - d.c[0]) ** 2 + (R[i + 1] - d.c[1]) ** 2 + (R[i + 2] - d.c[2]) ** 2) / 0.02;
          if (r2 > 6) continue;
          const w = Math.exp(-r2) * amt;
          T[i] -= nrm[0] * w;
          T[i + 1] -= nrm[1] * w;
          T[i + 2] -= nrm[2] * w;
        }
      }
    if (gi === 0) {
      X.set(T);
      T0.set(T);
    }
    for (let l = 0; l < nl; l++) {
      const a = L[l * 3] * 3,
        b = L[l * 3 + 1] * 3;
      rest[l] = Math.hypot(T[b] - T[a], T[b + 1] - T[a + 1], T[b + 2] - T[a + 2]);
    }
    const inert = (sp?.hit ? 0.25 : 0.55) * E * (spec.give ?? (spec.pad ? 0.5 : 1));
    const held = sp && sp.kind === 'wear';
    for (let sI = 0; sI < sub_; sI++) {
      const u = (sI + 1) / sub_;
      for (let i = 0; i < N * 3; i += 3) {
        let free = 1;
        if (held) free = 0.25 + 0.75 * clamp((R[i + 2] / hz + 1) / 2) * (0.6 + 0.4 * clamp(0.5 - R[i + 1] / hy / 2));
        else if (dents.length) {
          const ax = Math.abs(R[i]) / hx;
          free = 1 - 0.6 * ax * ax * (dents.length > 1 ? 1 : 0.5);
        }
        if (st.s > 0 && st.side > 0) free *= 0.3 + 0.7 * clamp((hz - R[i + 2]) / D);
        if (spec.pad)
          free *=
            0.3 + 0.7 * clamp(Math.max(Math.abs(R[i]) / hx, Math.abs(R[i + 1]) / hy, Math.abs(R[i + 2]) / hz) ** 4);
        for (let c = 0; c < 3; c++) {
          const tg = T0[i + c] + (T[i + c] - T0[i + c]) * u,
            tv = (T[i + c] - T0[i + c]) / dt;
          const carry = ((T[i + c] - T0[i + c]) / sub_) * 0.8;
          X[i + c] += carry;
          V[i + c] += (kk * (tg - X[i + c]) - cc * (V[i + c] - 0.2 * tv) - aL[c] * inert * free) * h;
          P[i + c] = X[i + c];
          X[i + c] += V[i + c] * h;
        }
      }
      for (let l = 0; l < nl; l++) {
        const a = L[l * 3] * 3,
          b = L[l * 3 + 1] * 3,
          dx = X[b] - X[a],
          dy = X[b + 1] - X[a + 1],
          dz = X[b + 2] - X[a + 2],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
        const e = d - rest[l],
          k = (((e > 0 ? 0.5 : 0.15) * L[l * 3 + 2] * e) / d) * 0.5;
        X[a] += dx * k;
        X[a + 1] += dy * k;
        X[a + 2] += dz * k;
        X[b] -= dx * k;
        X[b + 1] -= dy * k;
        X[b + 2] -= dz * k;
      }
      if (chest) collideChest(X, N, chest, (spec.pillow || 0) * 0.3);
      for (let i = 0; i < N * 3; i++) V[i] = (X[i] - P[i]) / h;
    }
    for (let i = 0; i < N * 3; i += 3) {
      const dx = X[i] - T[i],
        dy = X[i + 1] - T[i + 1],
        dz = X[i + 2] - T[i + 2],
        d = Math.hypot(dx, dy, dz),
        m = 0.06;
      if (d > m) {
        X[i] = T[i] + (dx * m) / d;
        X[i + 1] = T[i + 1] + (dy * m) / d;
        X[i + 2] = T[i + 2] + (dz * m) / d;
      }
    }
    if (f < 0) continue;
    rec.F.push(F);
    for (let i = 0; i < N * 3; i++) rec.D[f * N * 3 + i] = X[i] - R[i];
    rec.strain[f] = st.s;
    rec.depth[f] = g.depth;
    rec.force[f] = g.force;
    rec.squeeze[f] = q;
    rec.side[f] = st.side;
    rec.dents.push(dents);
    rec.speed[f] = len(vel[gi]);
    (rec.chest ||= []).push(chest);
    if (press) {
      rec.give[f * 2] = press.give[0];
      rec.give[f * 2 + 1] = press.give[1];
      rec.volume[f] = press.vol(X);
    }
  }
  return rec;
}
/*                                                  */
function collideChest(X, N, c, pad) {
  for (let i = 0; i < N * 3; i += 3) {
    const dx = X[i] - c.c[0],
      dy = X[i + 1] - c.c[1],
      dz = X[i + 2] - c.c[2];
    const u = dx * c.x[0] + dy * c.x[1] + dz * c.x[2],
      v = dx * c.y[0] + dy * c.y[1] + dz * c.y[2],
      w = dx * c.n[0] + dy * c.n[1] + dz * c.n[2];
    const eu = Math.max(0, Math.abs(u) - c.w * 0.6),
      ev = Math.max(0, Math.abs(v) - c.h * 0.7),
      r = Math.hypot(eu, ev),
      rr = c.w * 0.5;
    if (r > rr) continue;
    const surf = pad - (rr - Math.sqrt(rr * rr - r * r)) - 0.004;
    if (w < surf && w > -0.4) {
      const d = surf - w;
      X[i] += c.n[0] * d;
      X[i + 1] += c.n[1] * d;
      X[i + 2] += c.n[2] * d;
    }
  }
}
