//
//
//
//
import { clamp, smooth, lerp } from './math.js';

export const PRESS = {
  spread: 0.7, //
  keep: 0.75, //
  couple: 0.975, //
  give: 0.2, //
  giveMax: 0.008,
  glove: 0.06, //
  maxDent: 0.05,
  bulgeMax: 0.012,
  recover: 0.5, //
};

export function volume(P, I) {
  let v = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    v +=
      P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) +
      P[a + 1] * (P[b + 2] * P[c] - P[b] * P[c + 2]) +
      P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return v / 6;
}

function blur(A, tmp, W, H, it, w = 1) {
  for (let t = 0; t < it; t++) {
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i,
          l = i > 0 ? k - 1 : k,
          r = i < W - 1 ? k + 1 : k,
          d = j > 0 ? k - W : k,
          u = j < H - 1 ? k + W : k;
        tmp[k] = A[k] + w * ((A[l] + A[r] + A[d] + A[u]) * 0.25 - A[k]);
      }
    A.set(tmp);
  }
  return A;
}
function draw(A, S, tmp, W, H, it, k0) {
  S.set(A);
  for (let t = 0; t < it; t++) {
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        tmp[k] = Math.max(
          A[k],
          S[k],
          k0 * Math.max(S[i > 0 ? k - 1 : k], S[i < W - 1 ? k + 1 : k], S[j > 0 ? k - W : k], S[j < H - 1 ? k + W : k]),
        );
      }
    S.set(tmp);
  }
  return S;
}

/*                                                         */
function shellOf(lat) {
  const [nx, ny, nz] = lat.n,
    I = [];
  const quad = (a, b, c, d, flip) => (flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d));
  for (let i = 0; i < nx - 1; i++)
    for (let j = 0; j < ny - 1; j++) {
      quad(lat.id(i, j, nz - 1), lat.id(i + 1, j, nz - 1), lat.id(i + 1, j + 1, nz - 1), lat.id(i, j + 1, nz - 1), 0);
      quad(lat.id(i, j, 0), lat.id(i + 1, j, 0), lat.id(i + 1, j + 1, 0), lat.id(i, j + 1, 0), 1);
    }
  for (let j = 0; j < ny - 1; j++)
    for (let k = 0; k < nz - 1; k++) {
      quad(lat.id(nx - 1, j, k), lat.id(nx - 1, j + 1, k), lat.id(nx - 1, j + 1, k + 1), lat.id(nx - 1, j, k + 1), 0);
      quad(lat.id(0, j, k), lat.id(0, j + 1, k), lat.id(0, j + 1, k + 1), lat.id(0, j, k + 1), 1);
    }
  for (let i = 0; i < nx - 1; i++)
    for (let k = 0; k < nz - 1; k++) {
      quad(lat.id(i, ny - 1, k), lat.id(i, ny - 1, k + 1), lat.id(i + 1, ny - 1, k + 1), lat.id(i + 1, ny - 1, k), 0);
      quad(lat.id(i, 0, k), lat.id(i, 0, k + 1), lat.id(i + 1, 0, k + 1), lat.id(i + 1, 0, k), 1);
    }
  return Int32Array.from(I);
}

export class Press {
  constructor(lat, spec, tune = {}) {
    this.lat = lat;
    this.spec = spec;
    this.tune = { ...PRESS, ...tune };
    const [W, H] = lat.n;
    this.W = W;
    this.H = H;
    this.G = W * H;
    for (const k of ['A', 'S', 'Q', 'tmp', 'lim']) this[k] = new Float32Array(this.G);
    this.area = ((2 * spec.h[0]) / (W - 1)) * ((2 * spec.h[1]) / (H - 1));
    this.I = shellOf(lat);
    this.V0 = volume(lat.R, this.I);
    this.mem = {};
    this.give = [0, 0];
  }
  vol(T) {
    return volume(T, this.I) / this.V0;
  }
  /* 
                                                                                               
                                                                                                                     
   */
  solve(T, d, side, chest, shear = 0) {
    const { lat, spec, W, H, G, A, S, Q, tmp, lim, tune } = this,
      R = lat.R,
      [hx, hy, hz] = spec.h,
      D = 2 * hz,
      sg = side || 1;
    const pad = Math.min(spec.pad, D * 0.7),
      core = hz - pad;
    if (spec.unit) return this.solvePad(T, d, chest, core, pad);
    //
    let top = 0;
    for (let k = 0; k < G; k++) {
      const x = R[k * 3],
        y = R[k * 3 + 1];
      let a = d,
        room = 0;
      if (chest) {
        const dx = x - chest.c[0],
          dy = y - chest.c[1],
          dz = hz - chest.c[2];
        const u = dx * chest.x[0] + dy * chest.x[1] + dz * chest.x[2],
          v = dx * chest.y[0] + dy * chest.y[1] + dz * chest.y[2];
        const w = dx * chest.n[0] + dy * chest.n[1] + dz * chest.n[2];
        const eu = Math.max(0, Math.abs(u) - chest.w * 0.6),
          ev = Math.max(0, Math.abs(v) - chest.h * 0.7),
          r = Math.hypot(eu, ev),
          rr = chest.w * 0.6;
        const surf = r < rr ? -(rr - Math.sqrt(rr * rr - r * r)) : -rr - (r - rr);
        //
        const over = d - (w - surf - (chest.seat || 0));
        a = clamp(over, 0, d * 1.15);
        room = clamp(-over / 0.05);
      }
      A[k] = a;
      lim[k] = room;
      if (a > top) top = a;
    }
    if (top < d * 0.5) {
      A.fill(d);
      lim.fill(0);
    }
    //
    draw(A, S, tmp, W, H, 10, tune.couple);
    blur(S, tmp, W, H, 3, 0.8);
    let moved = 0;
    for (let k = 0; k < G; k++) {
      S[k] = Math.max(A[k], S[k]);
      moved += S[k] * this.area;
    }
    moved *= tune.keep;
    //
    Q.set(S);
    blur(Q, tmp, W, H, 6, 1);
    let qs = 0;
    for (let k = 0; k < G; k++) {
      Q[k] *= lim[k];
      qs += Q[k] * this.area;
    }
    let put = 0;
    const local = moved * (1 - tune.spread);
    for (let k = 0; k < G; k++) {
      const b = qs > 1e-12 ? Math.min((local * Q[k]) / qs, tune.bulgeMax) : 0;
      Q[k] = b;
      put += b * this.area;
    }
    blur(Q, tmp, W, H, 2, 0.8);
    //
    const out = moved - put;
    //
    const prof = (a) => {
      const c = (core + pad * 0.45 + hz) / D;
      const g = Math.exp(-(((a - c) / 0.3) ** 2));
      return 0.25 + 0.75 * g;
    };
    let mean = 0;
    for (let i = 0; i < 16; i++) mean += prof((i + 0.5) / 16) / 16;
    const frac = out / Math.max(1e-6, 4 * hx * hy * D - moved);
    const g0 = (Math.sqrt(1 + frac) - 1) / mean;
    const nz = lat.n[2];
    for (let l = 0; l < nz; l++) {
      for (let k = 0; k < G; k++) {
        const q = (l * G + k) * 3,
          x = R[q],
          y = R[q + 1],
          zz = R[q + 2] * sg;
        const a = clamp((zz + hz) / D),
          u = clamp((zz - core) / pad);
        //
        const share = 0.4 * a + 0.6 * (u * u * (3 - 2 * u) * 0.4 + u * 0.6);
        const take = S[k] - Q[k];
        const g = (g0 * prof(a) * (0.6 + 0.4 * smooth(0, 0.2, a))) / 0.97;
        const ex = x / hx,
          ey = y / hy;
        //
        T[q] = x + x * g * 0.8 * (1 - 0.3 * ey * ey);
        T[q + 1] = y + y * g * 1.35 * (1 - 0.3 * ex * ex) + shear * d * (1 - a);
        T[q + 2] = (zz + d - take * share) * sg;
      }
    }
    return moved;
  }
  /* 
                                                                                                              
                                                                                      
   */
  solvePad(T, d, chest, core, pad) {
    const { lat, spec, W, H, G, A, S, Q, tmp, lim } = this,
      R = lat.R,
      [hx, hy, hz] = spec.h;
    d = Math.min(d, pad * 0.65);
    //
    let cx = 0,
      cy = 0,
      ux = [1, 0],
      uy = [0, 1],
      cw = 0.15,
      ch = 0.13,
      tilt = [0, 0];
    if (chest) {
      cx = clamp(chest.c[0], -hx * 0.45, hx * 0.45);
      cy = clamp(chest.c[1], -hy * 0.45, hy * 0.45);
      const l = Math.hypot(chest.x[0], chest.x[1]) || 1;
      ux = [chest.x[0] / l, chest.x[1] / l];
      uy = [-ux[1], ux[0]];
      cw = chest.w * 0.85;
      ch = chest.h * 0.85;
      const nz = Math.min(-0.5, chest.n[2]);
      tilt = [clamp(chest.n[0] / -nz, -0.3, 0.3), clamp(chest.n[1] / -nz, -0.3, 0.3)];
    }
    const fall = 0.11;
    let moved = 0;
    for (let k = 0; k < G; k++) {
      const x = R[k * 3] - cx,
        y = R[k * 3 + 1] - cy,
        u = x * ux[0] + y * ux[1],
        v = x * uy[0] + y * uy[1];
      const r = Math.hypot(Math.max(0, Math.abs(u) - cw * 0.55), Math.max(0, Math.abs(v) - ch * 0.55));
      const depth = clamp(d - (tilt[0] * x + tilt[1] * y) * 0.5, d * 0.6, d * 1.1);
      A[k] = depth * (1 - smooth(0.01, 0.06, r));
      //
      S[k] = Math.max(A[k], depth * Math.pow(1 - smooth(0.0, fall + 0.05, r), 1.3), d * 0.12);
      lim[k] = r;
      moved += S[k] * this.area;
    }
    blur(S, tmp, W, H, 1, 0.6);
    moved *= 0.6;
    let qs = 0;
    for (let k = 0; k < G; k++) {
      Q[k] = Math.exp(-(((lim[k] - fall - 0.07) / 0.05) ** 2));
      qs += Q[k] * this.area;
    }
    let put = 0;
    for (let k = 0; k < G; k++) {
      const b = qs > 1e-12 ? 0.008 * Math.tanh((moved * 0.3 * Q[k]) / qs / 0.008) : 0;
      Q[k] = b;
      put += b * this.area;
    }
    const thick = Math.max(pad * 0.4, pad - d * 0.6),
      per = 4 * (hx + hy);
    const sw = Math.min(0.02, ((moved - put) / (per * thick)) * 1.5);
    for (let l = 0; l < lat.n[2]; l++)
      for (let k = 0; k < G; k++) {
        const q = (l * G + k) * 3,
          x = R[q],
          y = R[q + 1],
          z = R[q + 2],
          u = clamp((z - core) / pad);
        const prof = Math.sin(Math.PI * Math.min(1, u * 0.9)),
          ex = x / hx,
          ey = y / hy;
        //
        const near = 0.5 + 0.5 * (1 - smooth(0.1, 0.35, lim[k]));
        T[q] = x + ex * sw * prof * near * (1 - 0.5 * ey * ey * ey * ey);
        T[q + 1] = y + ey * sw * prof * near * (1 - 0.5 * ex * ex * ex * ex);
        T[q + 2] = z + d - (S[k] - Q[k]) * u;
      }
    return moved;
  }
  /*                                                                                                         */
  gloves(T, dents, dt) {
    const { lat, spec, tune } = this,
      R = lat.R,
      h = spec.h,
      want = [0, 0],
      rec = Math.exp(-dt / tune.recover);
    let deepest = 0;
    for (const k in this.mem) {
      const m = this.mem[k];
      m.dep *= rec;
      if (m.dep < 2e-4) delete this.mem[k];
    }
    for (const dn of dents) {
      //
      const p = dn.p,
        e = [0, 1, 2].map((i) => Math.abs(p[i]) - h[i]);
      const ax = e[0] > e[1] ? (e[0] > e[2] ? 0 : 2) : e[1] > e[2] ? 1 : 2,
        sg = p[ax] >= 0 ? 1 : -1;
      const c = [0, 1, 2].map((i) => clamp(p[i], -h[i], h[i]));
      c[ax] = sg * h[ax];
      const b = lat.bind(c).i * 3,
        face = T[b + ax] + (c[ax] - R[b + ax]);
      let over = clamp(tune.glove - (p[ax] - face) * sg, 0, tune.maxDent) * dn.w;
      if (spec.unit) {
        if (c[2] < spec.core) continue;
        over = Math.min(over, 0.025);
      }
      if (over < 1e-4) continue;
      const give = Math.min(tune.giveMax, tune.give * over),
        dep = over - give,
        hi = dn.hand === 'L' ? 0 : 1,
        key = dn.who + dn.hand;
      want[hi] = Math.max(want[hi], give);
      const m = this.mem[key];
      if (!m || dep >= m.dep || m.ax !== ax)
        this.mem[key] = { ax, sg, c, dep: Math.max(dep, m && m.ax === ax ? m.dep : 0) };
      else m.c = c;
    }
    for (const k in this.mem) {
      const { ax, sg, c, dep } = this.mem[k];
      deepest = Math.max(deepest, dep);
      const r0 = tune.glove * 1.5,
        a1 = (ax + 1) % 3,
        a2 = (ax + 2) % 3;
      //
      const ring = dep * 0.28 * tune.keep;
      for (let q = 0; q < lat.N * 3; q += 3) {
        const depth = (h[ax] - R[q + ax] * sg) / (2 * h[ax]);
        if (depth > 0.6 || (spec.unit && R[q + 2] <= spec.core + 1e-6)) continue;
        const r = Math.hypot(R[q + a1] - c[a1], R[q + a2] - c[a2]) / r0;
        if (r > 3.2) continue;
        const fall = 1 - smooth(0, 0.6, depth);
        const m = -dep * Math.exp(-r * r * 1.3) + ring * Math.exp(-((r - 1.7) ** 2) / 0.45);
        T[q + ax] += sg * m * fall;
      }
    }
    for (let i = 0; i < 2; i++) this.give[i] += (want[i] - this.give[i]) * (want[i] > this.give[i] ? 0.5 : 0.25);
    return deepest;
  }
}
