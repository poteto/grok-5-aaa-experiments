//
//
//
//
//
//
import { clamp, mix, ss, rng, n2, fbm, blur, norm, mix3, mul3, hash } from './util.js';
import { Geo } from './geo.js';
import { blockKit, lay } from './flint-cliff-block.js';
import { FANS, HEROES, BOX, fanAt } from './flint-cliff-fans.js';
import { SEAM_X, CREST_Y } from './flint-cliff-keep.js';

//
export const LEDGES = [
  //
  [-60, -66, 72, 8, 7, 1.4],
  [-53, -68, 70, 7, 6, 1.2],
  [-45, -76, 67, 7, 6, 1.2],
  [-39, -67, 53, 6, 5, 1.0],
];
const TONE = 0.86; //
const STEEP = 1.25; //

export function rockfall(E) {
  const { S, room, wet, clear, L, seed = 7, dens = 1, ground, waterAt, keep, cams = [], kit = null } = E;
  const r = rng(seed + 101),
    t0 = performance.now();
  const G = new Geo(1 << 16, { ext: true, bent: true }),
    BG = new Geo(1 << 14, { ext: true });
  G.L = L;
  G.rough = 0.9;
  BG.rough = 0.95;
  G.ax[0] = 0;
  G.ax[1] = 0;
  G.ax[2] = 1;
  G.ax[3] = 0;
  const K = blockKit(seed + 5, kit);
  const mean = S.mean[1] > 0.03 ? S.mean : [0.17, 0.166, 0.158];
  const info = { fans: [], heroes: [], blocks: 0, big: 0, out: 0, ledge: 0, bounces: 0, run: [0, 0, 0, 0] };
  const H0 = S.H0,
    gh = (x, z) => (S.inside(x, z, 1.5) ? Math.max(S.samp(H0, x, z), ground(x, z)) : ground(x, z));
  const grey = (c, t = 0.7) => {
    const l = (c[0] + c[1] + c[2]) / 3;
    return mix3(c, [l * 1.03, l, l * 0.96], t * 0.6);
  };
  const parent = (x, z, rad = 8) => {
    const a = [0, 0, 0];
    let n = 0;
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        const X = x + (i * rad) / 3,
          Z = z + (j * rad) / 3;
        if (!S.inside(X, Z, 1)) continue;
        const k = S.cell(X, Z);
        if (S.rock[k] === 1) {
          for (let e = 0; e < 3; e++) a[e] += S.col[k * 3 + e];
          n++;
        }
      }
    return grey(n > 4 ? mix3(mean, mul3(a, 1 / n), 0.6) : mean);
  };
  const stone = (body, age) => {
    const q = r();
    const c =
      q < 0.2
        ? mul3(body, r.range(0.62, 0.78))
        : q > 0.8
          ? mul3(body, r.range(1.15, 1.35))
          : mul3(body, mix(1.08, 0.86, clamp(age + r.g() * 0.4)));
    const w = r.g() * 0.09;
    return [c[0] * TONE * (1 + w), c[1] * TONE, c[2] * TONE * (1 - w * 1.2)];
  };
  //
  const varied = (T) => {
    const q = r();
    return {
      ...T,
      vary:
        q < 0.3
          ? [1.15, r.range(0.55, 0.75), r.range(0.85, 1.05)]
          : q < 0.6
            ? [r.range(1.15, 1.35), r.range(0.8, 1.0), r.range(0.65, 0.8)]
            : q < 0.8
              ? [0.9, r.range(1.1, 1.3), 0.95]
              : [1, 1, 1],
    };
  };
  //
  const group = (x, z) => {
    const a = (x * 0.9 + z * 0.44) / 16,
      b = (-x * 0.44 + z * 0.9) / 7;
    return ss(-0.2, 0.2, fbm(a + 11.3, b + 4.1, 2));
  };
  //
  const tongue = (x, z) => {
    let m = 0;
    for (let i = 0; i < FANS.length; i++) {
      const f = FANS[i],
        h = HEROES[i] && HEROES[i][0];
      if (!h) continue;
      const dx = h[0] - f[0],
        dz = h[1] - f[1],
        l = Math.hypot(dx, dz),
        al = ((x - f[0]) * dx + (z - f[1]) * dz) / l,
        sd = Math.abs((x - f[0]) * dz - (z - f[1]) * dx) / l;
      const w = 3 + 0.16 * Math.max(0, al);
      m = Math.max(m, (1 - ss(w * 0.6, w * 1.3, sd + 2.5 * n2(x / 6, z / 6))) * (1 - ss(l + 4, l + 14, al)));
    }
    return m;
  };
  const fgroup = (x, z) => ss(0.25, 0.75, 0.55 * group(x, z) + 0.6 * tongue(x, z));
  const tone = (x, z) => mix(0.65, 1.12, fgroup(x, z));
  //
  const g = 0.9,
    x0 = BOX[0],
    z0 = BOX[1],
    nx = Math.ceil((BOX[2] - x0) / g),
    nz = Math.ceil((BOX[3] - z0) / g),
    N = nx * nz;
  const X = (k) => x0 + (k % nx) * g,
    Z = (k) => z0 + ((k / nx) | 0) * g;
  const at = (x, z) => {
    const i = Math.round((x - x0) / g),
      j = Math.round((z - z0) / g);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const smp = (A, x, z) => {
    const fx = clamp((x - x0) / g, 0, nx - 1.001),
      fz = clamp((z - z0) / g, 0, nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + nx] * (1 - u) + A[k + nx + 1] * u) * v;
  };
  const G0 = new Float32Array(N),
    D = new Float32Array(N).fill(9),
    U = new Float32Array(N),
    V = new Float32Array(N),
    O = new Int8Array(N).fill(-1),
    RM = new Float32Array(N);
  const fo = [0, 0, 0];
  for (let k = 0; k < N; k++) {
    const x = X(k),
      z = Z(k);
    G0[k] = gh(x, z);
    for (let f = 0; f < FANS.length; f++) {
      fanAt(FANS[f], x, z, fo);
      if (fo[0] < D[k]) {
        D[k] = fo[0];
        U[k] = fo[1];
        V[k] = fo[2];
        O[k] = f;
      }
    }
  }
  //
  {
    const st = 3,
      cw = Math.ceil(nx / st) + 1,
      ch = Math.ceil(nz / st) + 1,
      A = new Float32Array(cw * ch),
      Wt = new Float32Array(cw * ch);
    for (let j = 0; j < ch; j++)
      for (let i = 0; i < cw; i++) {
        const k = Math.min(nz - 1, j * st) * nx + Math.min(nx - 1, i * st),
          x = X(k),
          z = Z(k);
        A[j * cw + i] = keep(x, z, G0[k]);
        const w = waterAt ? waterAt(x, z) : null;
        Wt[j * cw + i] = w != null && w > G0[k] - 0.6 ? 0 : 30;
      }
    for (let p = 0; p < 2; p++)
      for (let q = 0; q < cw * ch; q++) {
        const k = p ? cw * ch - 1 - q : q,
          d = p ? 1 : -1;
        if ((k % cw) + d >= 0 && (k % cw) + d < cw) Wt[k] = Math.min(Wt[k], Wt[k + d] + st * g);
        const e = k + d * cw;
        if (e >= 0 && e < cw * ch) Wt[k] = Math.min(Wt[k], Wt[e] + st * g);
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = Math.min(cw - 2, (i / st) | 0),
          b = Math.min(ch - 2, (j / st) | 0),
          u = i / st - a,
          v = j / st - b,
          q = b * cw + a,
          bl = (B) => (B[q] * (1 - u) + B[q + 1] * u) * (1 - v) + (B[q + cw] * (1 - u) + B[q + cw + 1] * u) * v;
        RM[j * nx + i] = Math.min(bl(A), bl(Wt) - 3.5, x0 + i * g - SEAM_X);
      }
  }
  const GB = blur(G0, nx, nz, 2);
  const slope = new Float32Array(N);
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      slope[k] = Math.hypot(GB[k + 1] - GB[k - 1], GB[k + nx] - GB[k - nx]) / (2 * g);
    }
  //
  const fans = FANS.map((f, fi) => {
    let s = f[4] * 0.6,
      y = gh(f[0] + f[2] * s, f[1] + f[3] * s);
    const toeY = gh(f[0] + f[2] * f[4], f[1] + f[3] * f[4]);
    for (; s > -4; s -= 1) {
      const h = gh(f[0] + f[2] * (s - 2), f[1] + f[3] * (s - 2)),
        h0 = gh(f[0] + f[2] * s, f[1] + f[3] * s);
      y = h0;
      if (h > f[9] || (h - h0 > 5 && h0 > f[9] - 6)) break;
    }
    s = clamp(s, -4, f[4] * 0.4);
    const ax = f[0] + f[2] * s,
      az = f[1] + f[3] * s;
    const ch = Array.from({ length: 4 }, (_, i) => [
      (i - 1.5) * 0.42 + r.g() * 0.1,
      r.range(1.2, 2.2),
      r() * 9,
      r.range(0.5, 0.95),
    ]);
    return {
      f,
      fi,
      s,
      ax,
      az,
      ay: y,
      toeY,
      ch,
      body: fi < 4 ? parent(ax - f[2] * 8, az - f[3] * 8, 10) : mul3(grey(mean, 0.9), 1.2),
      cells: [],
      run: [],
    };
  });
  //
  const on = new Uint8Array(N),
    stack = [];
  for (const F of fans)
    for (let t = 0.5; t <= 1.0; t += 0.1)
      for (let v = -0.5; v <= 0.5; v += 0.25) {
        const f = F.f,
          x = f[0] + f[2] * f[4] * t - f[3] * f[6] * v,
          z = f[1] + f[3] * f[4] * t + f[2] * f[6] * v,
          k = at(x, z);
        if (k >= 0 && !on[k] && slope[k] < 1.2 && RM[k] > 0) {
          on[k] = 1;
          stack.push(k);
        }
      }
  const NB = [1, -1, nx, -nx],
    NB8 = [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1];
  while (stack.length) {
    const k = stack.pop(),
      i = k % nx,
      j = (k / nx) | 0;
    if (i < 2 || j < 2 || i > nx - 3 || j > nz - 3) continue;
    for (const d of NB) {
      const q = k + d;
      if (on[q] || D[q] > 1.6 || RM[q] < -1) continue;
      if (slope[q] > 1.5 || Math.abs(G0[q] - G0[k]) > g * 2.6 || G0[q] > fans[O[q]].f[9]) continue;
      on[q] = 1;
      stack.push(q);
    }
  }
  //
  const nblur = (A, rad) => {
    const a = new Float32Array(N),
      w = new Float32Array(N);
    for (let k = 0; k < N; k++)
      if (on[k]) {
        a[k] = A[k];
        w[k] = 1;
      }
    const A1 = blur(blur(a, nx, nz, rad), nx, nz, rad),
      W1 = blur(blur(w, nx, nz, rad), nx, nz, rad);
    for (let k = 0; k < N; k++) A1[k] = W1[k] > 1e-3 ? A1[k] / W1[k] : A[k];
    return A1;
  };
  const FL = nblur(G0, 4);
  //
  const WD = new Float32Array(N).fill(60);
  for (let k = nx; k < N - nx; k++) if (on[k]) for (const d of NB) if (!on[k + d] && G0[k + d] > G0[k] + 0.8) WD[k] = 0;
  for (let p = 0; p < 2; p++) {
    for (let k = nx + 1; k < N - nx - 1; k++)
      WD[k] = Math.min(WD[k], WD[k - 1] + g, WD[k - nx] + g, WD[k - nx - 1] + g * 1.41, WD[k - nx + 1] + g * 1.41);
    for (let k = N - nx - 2; k > nx; k--)
      WD[k] = Math.min(WD[k], WD[k + 1] + g, WD[k + nx] + g, WD[k + nx + 1] + g * 1.41, WD[k + nx - 1] + g * 1.41);
  }
  const C = new Float32Array(N),
    TH = new Float32Array(N),
    RL = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    if (!on[k]) continue;
    const x = X(k),
      z = Z(k);
    let th = 0,
      cv = 0,
      rl = 0;
    for (const F of fans) {
      const f = F.f;
      fanAt(f, x, z, fo);
      if (fo[0] > 1.3) continue;
      const c = 1 - ss(0.45, 1.1, fo[0]);
      const al = fo[1] * f[4] - F.s,
        sd = fo[2] * f[6],
        rr = Math.hypot(Math.max(0, al), sd * 0.9) / (f[4] - F.s);
      const ang = Math.atan2(sd, Math.max(2, al + 4));
      //
      let rill = 0.35 * n2(ang * 9 + f[8] * 10, al * 0.06),
        rel = 0;
      const side = -(x - f[0]) * f[3] + (z - f[1]) * f[2],
        along = (x - f[0]) * f[2] + (z - f[1]) * f[3];
      for (const [a0, w0, ph, end] of F.ch) {
        const uu = along / f[4];
        if (uu > end + 0.12) continue;
        const off = side - (a0 * (along + 4) * 0.9 + 1.5 * n2(along / 9, ph)),
          w = w0 * (0.7 + uu),
          e = Math.abs(off) / w,
          fade = ss(-0.05, 0.15, uu) * (1 - ss(end - 0.15, end + 0.05, uu));
        const trough = (1 - ss(0.3, 1.1, e)) * fade,
          levee = ss(0.7, 1.3, e) * (1 - ss(1.4, 2.6, e)) * fade,
          lobe = 1 - ss(0.5, 2.5, Math.hypot(e * 0.8, ((uu - end) * f[4]) / (w * 1.5)));
        rel += 0.7 * levee + 0.8 * lobe - 0.7 * trough;
        rill += levee + lobe - trough;
      }
      rill = clamp(rill, -1, 1);
      const cone = f[7] * Math.pow(clamp(1 - rr * 1.1), 1.8);
      const wedge = f[7] * 0.45 * Math.pow(clamp(1 - WD[k] / 11), 1.6) * (1 - ss(0.3, 0.8, fo[1]));
      const t =
        Math.max(0, Math.max(cone, wedge) * (1 + 0.15 * n2(x / 5, z / 5)) + clamp(rel, -1, 1.2) * 0.9) * ss(0, 0.6, c);
      if (t > th) th = t;
      if (c > cv) {
        cv = c;
        rl = rill;
      }
    }
    cv *= ss(0, 9, RM[k]);
    C[k] = cv;
    TH[k] = th * ss(0, 6, RM[k]);
    RL[k] = rl;
  }
  const TB = nblur(TH, 1);
  const Y = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    Y[k] = G0[k];
    if (!on[k]) continue;
    const t = TB[k],
      fill = clamp(FL[k] - G0[k] + 0.3, 0, 3) * ss(0.1, 0.6, C[k]);
    Y[k] = G0[k] + Math.max(t, 0.25 * C[k]) + fill + mix(-0.25, 0.14, ss(0.02, 0.3, C[k]));
  }
  {
    const Ys = nblur(Y, 1);
    for (let k = 0; k < N; k++) if (on[k] && C[k] > 0.3) Y[k] = Math.max(G0[k] + 0.1, mix(Y[k], Ys[k], 0.5));
  }
  //
  const P = Float32Array.from(Y);
  const surf = (x, z) => {
    const k = at(x, z);
    return k < 0 ? gh(x, z) : smp(P, x, z);
  };
  for (let k = 0; k < N; k++)
    if (on[k] && RM[k] > 2) {
      if (C[k] > 0.08) fans[O[k]].cells.push(k);
      else if (U[k] > 0.55 && D[k] < 1.4 && Math.abs(V[k]) < 0.8 && slope[k] < 0.5) fans[O[k]].run.push(k);
    }
  const placed = [];
  const farCam = (x, y, z) => cams.every((e) => Math.hypot(x - e[0], y - e[1], z - e[2]) > 15);
  const heroes = [];
  const stamp = (k, R, top, hh) => {
    const e3 = Math.ceil(R / g),
      ci = k % nx,
      cj = (k / nx) | 0;
    for (let j = -e3; j <= e3; j++)
      for (let i = -e3; i <= e3; i++) {
        const q = (cj + j) * nx + ci + i;
        if (q < 0 || q >= N) continue;
        const dd = (Math.hypot(i, j) * g) / R;
        if (dd > 1) continue;
        const v = top - dd * dd * hh * 0.5;
        if (v > P[q]) P[q] = v;
      }
  };
  const inHero = (x, z, R) => {
    for (const H of heroes) if (Math.hypot(x - H.x, z - H.z) < H.R * 0.8 + R * 0.6) return H;
    return null;
  };
  const put = (F, x, z, R, k, sink, outside, lean, tn) => {
    if (inHero(x, z, R)) return;
    const Tm = varied(r.pick(R > 1.5 ? K.big : R > 0.9 ? K.mid : R > 0.6 ? K.chip : K.small)),
      hh = Tm.h * R * Tm.vary[1],
      e = Math.max(0.6, R * 0.7);
    const a = smp(Y, x + e, z),
      b = smp(Y, x - e, z),
      c = smp(Y, x, z + e),
      d = smp(Y, x, z - e),
      h = smp(Y, x, z);
    const lift = clamp(P[k] - Y[k], 0, 0.45 * R + 0.15);
    const gx = clamp((a - b) / (2 * e), -0.9, 0.9),
      gz = clamp((c - d) / (2 * e), -0.9, 0.9);
    const y0 = Math.max(Math.min(h, (a + b + c + d) / 4), G0[k] - 0.1) + lift - hh * sink;
    if (!farCam(x, y0, z)) return;
    let lx = clamp(smp(P, x + e, z) - smp(Y, x + e, z) - (smp(P, x - e, z) - smp(Y, x - e, z)), -1, 1) * 0.35,
      lz = clamp(smp(P, x, z + e) - smp(Y, x, z + e) - (smp(P, x, z - e) - smp(Y, x, z - e)), -1, 1) * 0.35;
    if (lean) {
      lx = lean[0];
      lz = lean[1];
    } else if (R > 1) {
      lx += r.g() * 0.22;
      lz += r.g() * 0.22;
    }
    placed.push({
      T: Tm,
      x,
      y: y0,
      z,
      R,
      yaw: r() * 6.283,
      gx: gx * 0.7 + lx,
      gz: gz * 0.7 + lz,
      sink,
      F,
      outside,
      u: U[k],
      tn,
    });
    stamp(k, R, y0 + hh * 0.85, hh);
  };
  //
  let hi = 0;
  const hr = rng(seed + 977);
  for (const F of fans) {
    const f = F.f;
    F.heroes = [];
    for (const [hx, hz, R00] of HEROES[F.fi] || []) {
      const R0 = R00 * 0.8;
      //
      let k = -1,
        bs = 1e9;
      for (let j = -8; j <= 8; j++)
        for (let i = -8; i <= 8; i++) {
          const q = at(hx + i * g, hz + j * g);
          if (q < 0 || !on[q] || RM[q] < R0 + 1) continue;
          const sc = Math.hypot(i, j) * g + slope[q] * 6 + Math.max(0, R0 - WD[q]) * 2 + (C[q] < 0.3 ? 4 : 0);
          if (sc < bs) {
            bs = sc;
            k = q;
          }
        }
      if (k < 0) continue;
      const x = X(k),
        z = Z(k),
        R = R0,
        T0 = K.hero[hi++ % K.hero.length],
        Tm = {
          ...T0,
          vary: [
            [1.2, 0.7, 1],
            [1.05, 1.05, 0.9],
            [1.3, 0.8, 0.7],
            [1.15, 0.85, 1.05],
            [0.95, 1.2, 0.9],
          ][hi % 5],
        },
        hh = Tm.h * R * Tm.vary[1],
        e = R * 0.7;
      const hs = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const q = at(x + Math.cos(i * 0.785) * e, z + Math.sin(i * 0.785) * e);
        return q >= 0 && on[q] ? Y[q] : Y[k];
      });
      const gx = clamp((hs[0] - hs[4]) / (2 * e), -0.7, 0.7) * 0.5,
        gz = clamp((hs[2] - hs[6]) / (2 * e), -0.7, 0.7) * 0.5;
      const base = Math.min(Y[k], hs.reduce((a, b) => a + b) / 8),
        sink = 0.2;
      const y0 = Math.max(base - hh * sink, Math.min(base - hh * sink + 0.5, Math.min(...hs) - 0.3));
      //
      const yaw = Math.atan2(f[2], -f[3]) + hr.g() * 0.4;
      const H = {
        T: Tm,
        x,
        y: y0,
        z,
        R,
        yaw,
        gx: gx + hr.g() * 0.2,
        gz: gz + hr.g() * 0.2,
        sink,
        F,
        outside: 0,
        u: U[k],
        hero: true,
        tn: [1.12, 1.15, 0.85, 1.0, 1.2, 0.95, 0.8][hi % 7],
      };
      heroes.push(H);
      F.heroes.push(H);
      placed.push(H);
      stamp(k, R * 0.9, y0 + hh * 0.85, hh);
      info.heroes.push([Math.round(x), Math.round(y0), Math.round(z), +(R * 2).toFixed(1)]);
    }
  }
  for (const H of heroes) {
    const F = H.F,
      f = F.f,
      back = Math.atan2(-f[3], -f[2]),
      side = r() < 0.5 ? 1 : -1,
      tn = r.range(0.95, 1.12);
    //
    const n = Math.round(H.R * 11 * dens),
      list = [];
    for (let i = 0; i < n; i++) {
      const R =
        i < 1
          ? H.R * r.range(0.5, 0.62)
          : i < 3
            ? H.R * r.range(0.32, 0.42)
            : i < 6
              ? H.R * r.range(0.18, 0.28)
              : 0.3 * Math.pow(1 - r() * 0.8, -1 / 1.8);
      list.push(R);
    }
    list.sort((a, b) => b - a);
    list.forEach((R, i) => {
      for (let t = 0; t < 8; t++) {
        const big = i < 6,
          a = i < 3 ? back + side * (0.7 + i * 0.6) + r.g() * 0.3 : r() < 0.7 ? back + r.g() * 1.3 : r() * 6.283;
        const d = H.R * 0.85 + R * 0.7 + (big ? r() * 1.2 + t * 0.3 : Math.abs(r.g()) * H.R * 1.1 + t * 0.3);
        const cx = Math.cos(a),
          cz = Math.sin(a),
          x = H.x + cx * d,
          z = H.z + cz * d,
          k = at(x, z);
        if (k < 0 || !on[k] || RM[k] < R + 1 || inHero(x, z, R) || P[k] - Y[k] > 0.4 + R * 0.6) continue;
        const lean = d < H.R + R * 1.3 ? [-cx * 0.45, -cz * 0.45] : null;
        put(F, x, z, R, k, r.range(0.25, 0.4), 0, lean, tn * (big ? 1.08 : 1));
        break;
      }
    });
  }
  for (const F of fans) {
    const f = F.f,
      cells = F.cells;
    if (cells.length < 20) continue;
    const area = cells.length * g * g,
      nb = Math.round(area * (F.fi < 3 ? 0.2 : 0.1) * dens),
      rmin = F.fi < 4 ? 0.3 : 0.5,
      rmax = 3.0,
      list = [];
    const kk = 1 - Math.pow(rmin / rmax, 1.25);
    for (let i = 0; i < nb; i++) {
      const R = rmin * Math.pow(1 - r() * kk, -1 / 1.25);
      list.push([R * (0.5 + r()), R, 0]);
    }
    for (let i = 0; i < Math.round(area / 110); i++) {
      const R = r.range(1.3, 2.8);
      list.push([R * 2, R, 0]);
    }
    //
    for (let i = 0; i < area * (F.fi < 3 ? 0.3 : 0.12) * dens; i++) {
      const R = 0.26 * Math.pow(1 - r() * 0.85, -1 / 2.2);
      list.push([R * (0.5 + r()), R, 0]);
    }
    //
    const hubs = [];
    for (let i = 0; i < area / 170; i++) {
      const q = r.pick(cells);
      if (C[q] > 0.3 && !inHero(X(q), Z(q), 6)) hubs.push(q);
    }
    for (const H of F.heroes) {
      const q = at(H.x - f[2] * (H.R + 4), H.z - f[3] * (H.R + 4));
      if (q >= 0 && on[q] && C[q] > 0.1) hubs.push(q, q);
    }
    if (F.run.length > 10)
      for (let i = 0; i < 3; i++) {
        const R = r.range(1.2, 2.8);
        list.push([10, R, 1]);
      }
    list.sort((a, b) => b[0] - a[0]);
    const umin = F.s / f[4];
    //
    const src = [];
    for (let i = 0; i < 12; i++) {
      const b = r.range(4, 14),
        sd = r.g() * f[5];
      const x = F.ax - f[2] * b - f[3] * sd,
        z = F.az - f[3] * b + f[2] * sd;
      src.push([x, Math.min(gh(x, z), F.ay + 30) + 1, z]);
    }
    const outs = [];
    for (const [, R, outside] of list) {
      const big = clamp((R - rmin) / (rmax - rmin));
      let goal = -1;
      if (outside) {
        for (let t = 0; t < 20; t++) {
          const q = r.pick(F.run);
          if (RM[q] > R + 2 && outs.every((o) => Math.hypot(o[0] - X(q), o[1] - Z(q)) > 9) && !inHero(X(q), Z(q), 6)) {
            goal = q;
            break;
          }
        }
        if (goal < 0) continue;
        outs.push([X(goal), Z(goal)]);
      } else {
        const want = mix(umin, 1.0, clamp(-0.05 + 0.9 * Math.sqrt(big) + r.g() * 0.22));
        let bs = -1e9;
        const hub = hubs.length && r() < 0.7;
        for (let t = 0; t < 6; t++) {
          let q = hub ? r.pick(hubs) : r.pick(cells);
          if (hub) {
            const al = r.g() * 4,
              sd = r.g() * 2,
              e = at(X(q) + f[2] * al - f[3] * sd, Z(q) + f[3] * al + f[2] * sd);
            if (e >= 0 && on[e] && C[e] > 0.1) q = e;
          }
          if (r() > C[q] * 1.3 && t < 5) continue;
          const sc = -Math.abs(U[q] - want) - Math.max(0, P[q] - Y[q] - 0.5) * 0.5 + 0.35 * RL[q];
          if (sc > bs) {
            bs = sc;
            goal = q;
          }
        }
        if (goal < 0) continue;
        if (R > 1.5) hubs.push(goal);
      }
      const tx = X(goal) + r.g() * 0.4,
        tz = Z(goal) + r.g() * 0.4,
        sp = r.pick(src);
      let x = sp[0],
        y = sp[1],
        z = sp[2],
        vx = f[2] * 4,
        vy = 0,
        vz = f[3] * 4;
      const mu = mix(0.95, 0.4, Math.sqrt(big)) * r.range(0.85, 1.15),
        dt = 0.12;
      let still = 0;
      for (let it = 0; it < 80; it++) {
        const gx = tx - x,
          gz = tz - z,
          gd = Math.hypot(gx, gz) || 1,
          k = at(x, z),
          w = k < 0 ? 0 : C[k];
        const pull = w > 0.1 ? 4 : 12;
        vx += (gx / gd) * pull * dt;
        vz += (gz / gd) * pull * dt;
        vy -= 9.81 * dt;
        const hs = Math.hypot(vx, vz);
        if (hs > 14) {
          vx *= 14 / hs;
          vz *= 14 / hs;
        }
        x += vx * dt;
        y += vy * dt;
        z += vz * dt;
        const h = surf(x, z) + R * 0.4;
        if (y <= h) {
          y = h;
          const e1 = 1,
            ax = clamp((surf(x + e1, z) - surf(x - e1, z)) / 2, -3, 3),
            az = clamp((surf(x, z + e1) - surf(x, z - e1)) / 2, -3, 3);
          const nn = norm([-ax, 1, -az]),
            vn = vx * nn[0] + vy * nn[1] + vz * nn[2];
          if (vn < 0) {
            const ux = vx - vn * nn[0],
              uy = vy - vn * nn[1],
              uz = vz - vn * nn[2];
            if (vn < -3) {
              info.bounces++;
              const kt = w > 0.1 ? 0.6 : 0.8,
                b = -vn * 0.3;
              vx = ux * kt + nn[0] * b + r.g();
              vy = uy * kt + nn[1] * b;
              vz = uz * kt + nn[2] * b + r.g();
            } else {
              const s2 = Math.hypot(ux, uy, uz),
                fr = 9.81 * nn[1] * mu * (w > 0.1 ? 1 : 0.4) + (gd < 2 + R ? 10 : 0),
                q = s2 > 1e-4 ? Math.max(0, s2 - fr * dt) / s2 : 0;
              vx = ux * q;
              vy = uy * q;
              vz = uz * q;
              still = s2 * q < 0.5 ? still + 1 : 0;
            }
          }
        }
        if (still > 2) {
          if (gd < 6 && w > 0.1) break;
          still = 0;
          vx = (gx / gd) * 5;
          vz = (gz / gd) * 5;
          vy = 1;
        }
        if (gd < 0.8 + R * 0.5 && y <= h + 0.4) break;
      }
      let k = at(x, z);
      if (outside || k < 0 || !on[k] || C[k] < 0.08 || Math.hypot(x - tx, z - tz) > 5) {
        x = tx;
        z = tz;
        k = goal;
      }
      if (!outside)
        for (let s = 0; s < 5; s++) {
          let bk = k,
            bv = P[k];
          const full = P[k] - Y[k] > 0.5 + R * 0.5;
          if (!full) break;
          for (const d of NB8) {
            const q = k + d;
            if (on[q] && C[q] > 0.1 && P[q] < bv) {
              bv = P[q];
              bk = q;
            }
          }
          if (bk === k) break;
          x += ((bk % nx) - (k % nx)) * g;
          z += (((bk / nx) | 0) - ((k / nx) | 0)) * g;
          k = bk;
        }
      if (RM[k] < R + 1) continue;
      if (!outside) {
        const uu = clamp((U[k] - umin) / (1 - umin));
        if (big > 0.4) {
          info.run[0] += uu;
          info.run[1]++;
        } else if (big < 0.1) {
          info.run[2] += uu;
          info.run[3]++;
        }
      }
      put(F, x, z, R, k, outside ? r.range(0.3, 0.42) : R > 1.3 ? r.range(0.25, 0.38) : r.range(0.3, 0.48), outside);
    }
    info.fans.push([Math.round(F.ax), Math.round(F.ay), Math.round(F.az), Math.round(area)]);
  }
  const Pb = blur(P, nx, nz, 2);
  const occ = (x, y, z) => {
    const k = at(x, z);
    if (k < 0) return 1;
    return ss(-0.9, 0.5, y - Math.max(Math.min(Pb[k], P[k] + 0.8), Y[k] - 0.2));
  };
  //
  const ul = Math.hypot(L[0], L[2]) || 1,
    ux = L[0] / ul,
    uz = L[2] / ul;
  const shade = (x, z) => {
    let m = 1;
    for (const H of heroes) {
      const rx = x - H.x,
        rz = z - H.z;
      if (Math.abs(rx) > 16 || Math.abs(rz) > 16) continue;
      const d = Math.hypot(rx, rz) / H.R,
        al = -(rx * ux + rz * uz) / H.R,
        sd = Math.abs(rx * uz - rz * ux) / H.R;
      m = Math.min(
        m,
        mix(0.45, 1, ss(0.7, 1.9, d)),
        1 - 0.4 * ss(0, 0.8, al) * (1 - ss(1.2, 3.2, al)) * (1 - ss(0.5, 1.1, sd)),
      );
    }
    return m;
  };
  for (const b of placed) {
    const age = 0.35 + 0.4 * clamp(b.u);
    G.sky = 0.9;
    G.bent0 = norm([b.F.f[2] * 0.4, 1, b.F.f[3] * 0.4]);
    G.ax[3] = b.outside ? 0.7 : age * r.range(0.3, 1.0);
    if (b.hero) {
      const col = mul3(b.F.body, TONE * b.tn);
      G.ax[0] = 1;
      G.ax[3] = b.tn < 1 ? 0.65 : 0.3;
      G.sky = 0.95;
      lay(G, r, b.T, b.x, b.y, b.z, b.R, b.yaw, b.gx, b.gz, col, col, 1, null, b.sink);
      G.ax[0] = 0;
    } else {
      const grp = b.tn ? mix(b.tn, tone(b.x, b.z), 0.4) : tone(b.x, b.z),
        col = mul3(stone(b.F.body, b.outside ? 0.9 : age), grp * mix(0.6, 1, shade(b.x, b.z)));
      G.ax[0] = b.T.mesh ? mix(0.5, 0.9, ss(1, 2.5, b.R)) : 0;
      lay(
        G,
        r,
        b.T,
        b.x,
        b.y,
        b.z,
        b.R,
        b.yaw,
        b.gx,
        b.gz,
        col,
        mul3(col, 0.85),
        r.range(0.92, 1.08),
        b.outside ? null : occ,
        b.sink,
      );
      G.ax[0] = 0;
    }
    info.blocks++;
    if (b.R > 1.3) info.big++;
    if (b.outside) info.out++;
  }
  //
  const vid = new Int32Array(N).fill(-1),
    BY = Float32Array.from(Y),
    BC = Float32Array.from(C),
    BS = new Int32Array(N).fill(-1);
  for (let k = 0; k < N; k++) if (on[k] && C[k] > 0.01) BS[k] = k;
  //
  for (let pass = 0; pass < 2; pass++) {
    const add = [];
    for (let j = 1; j < nz - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (BS[k] >= 0) continue;
        let b = -1;
        for (const d of NB8) {
          const q = k + d;
          if (BS[q] >= 0 && (b < 0 || BY[q] > BY[b])) b = q;
        }
        if (b < 0) continue;
        if (!on[k] && G0[k] > BY[b] - 0.2) add.push([k, BS[b], BY[b] + g * 0.6, BC[b]]);
        else if (pass === 0) add.push([k, BS[b], on[k] ? G0[k] - 0.3 : Math.max(G0[k] - 0.3, BY[b] - g * 0.8), 0]);
      }
    for (const [k, s, y, c] of add) {
      BS[k] = s;
      BY[k] = y;
      BC[k] = c;
    }
  }
  const vert = (k) => {
    if (vid[k] >= 0) return vid[k];
    const q = BS[k],
      F = fans[O[q]],
      y = BY[k],
      hb = (e) => (BS[e] >= 0 ? BY[e] : y);
    const a = (hb(k + 1) - hb(k - 1)) / (2 * g),
      b = (hb(k + nx) - hb(k - nx)) / (2 * g),
      u = clamp(U[q]);
    BG.u = X(k);
    BG.w = Z(k);
    BG.ax[0] = clamp(0.25 + u * 0.5 + RL[q] * 0.35 + (F.fi > 3 ? 0.3 : 0), 0.05, 1);
    BG.ax[1] = clamp(BC[k] * 1.1);
    BG.ax[2] = 0;
    const gr = fgroup(X(k), Z(k));
    BG.ax[3] = clamp(
      0.06 + (1 - BC[k]) * 0.4 + u * 0.08 + RL[q] * 0.12 + (1 - gr) * 0.45 + (F.fi === 3 ? 0.06 : F.fi > 3 ? -0.1 : 0),
    );
    const o = clamp(1 - (Pb[k] - Y[k]) * 0.5, 0.55, 1) * shade(X(k), Z(k));
    BG.sky = 0.85 - 0.15 * clamp(-RL[q]);
    BG.cav = 0.9 - 0.2 * clamp(-RL[q]);
    return (vid[k] = BG.v(
      X(k),
      y,
      Z(k),
      -a,
      1,
      -b,
      mul3(F.body, TONE * 0.8),
      o * (1 - 0.25 * RL[q]) * mix(0.6, 1.12, gr),
      1,
      mix(0.5, 1, o),
    ));
  };
  const tri = (a, b, c) => {
    if (BS[a] < 0 || BS[b] < 0 || BS[c] < 0) return;
    if (Math.max(BC[a], BC[b], BC[c]) < 0.05) return;
    const ux = X(b) - X(a),
      uy = BY[b] - BY[a],
      uz = Z(b) - Z(a),
      vx = X(c) - X(a),
      vy = BY[c] - BY[a],
      vz = Z(c) - Z(a);
    const ny = uz * vx - ux * vz,
      nX = uy * vz - uz * vy,
      nZ = ux * vy - uy * vx;
    if (Math.hypot(nX, nZ) > STEEP * Math.abs(ny)) return;
    BG.t(vert(a), vert(b), vert(c));
  };
  for (let j = 1; j < nz - 2; j++)
    for (let i = 1; i < nx - 2; i++) {
      const a = j * nx + i,
        b = a + 1,
        d = a + nx,
        e = d + 1;
      tri(a, d, b);
      tri(b, d, e);
    }
  info.fanMs = Math.round(performance.now() - t0);
  //
  const { c, nx: sx, nz: sz, N: SN, rest } = S;
  const LW = new Float32Array(SN),
    LT = new Float32Array(SN),
    hAt = (x, z) => S.samp(H0, x, z);
  const outOf = (k) => {
    const l = S.bs[k] || 1;
    return l > 0.05 ? S.toW(-S.bx[k] / l, -S.bz[k] / l) : [S.F.nx, S.F.nz];
  };
  //
  const tread = (k, lim = 0.9) => {
    let same = 0;
    const h = H0[k];
    for (let b = -2; b <= 2; b++)
      for (let a = -2; a <= 2; a++) {
        const e = k + b * sx + a;
        if (Math.abs(H0[e] - h) < lim * c * Math.hypot(a, b) + 0.2) same++;
      }
    return same;
  };
  const free = (k) => {
    const q = at(S.X(k), S.Z(k));
    return S.rock[k] && S.X(k) > SEAM_X + 2 && H0[k] < CREST_Y - 1 && !wet[k] && room[k] > 4 && !(q >= 0 && on[q]);
  };
  const cand = [],
    heads = [];
  //
  for (const [lx, ly, lz, len, wid, dep] of LEDGES) {
    if (!S.inside(lx, lz, 12)) continue;
    const k0 = S.cell(lx, lz),
      e = S.cm(5),
      mine = [];
    let best = -1,
      bw = -1e9;
    for (let b = -e; b <= e; b++)
      for (let a = -e; a <= e; a++) {
        const k = k0 + b * sx + a;
        if (!free(k) || rest[k] > 1.3 || Math.abs(H0[k] - ly) > 6) continue;
        const w =
          tread(k) * 0.3 - rest[k] * 3 - Math.hypot(a, b) * c * 0.5 - Math.abs(H0[k] - ly) * 0.5 + S.gully[k] * 2;
        if (w > bw) {
          bw = w;
          best = k;
        }
      }
    if (best < 0) continue;
    const [ox, oz] = outOf(best),
      hx = S.X(best) - ox * 1.5,
      hz = S.Z(best) - oz * 1.5,
      hy = H0[best],
      ph = r() * 40;
    const seen = new Set([best]),
      st = [best];
    let n = 0;
    while (st.length) {
      const k = st.pop(),
        x = S.X(k),
        z = S.Z(k),
        rx = x - hx,
        rz = z - hz,
        al = rx * ox + rz * oz,
        sd = -rx * oz + rz * ox,
        u = al / len;
      const hw = wid * mix(0.35, 1, ss(0, 0.8, u)),
        d = Math.max(Math.abs(sd) / hw, u, -u * 2) + 0.25 * n2(x / 3 + ph, z / 3);
      if (d > 1.05 && k !== best) continue;
      const w = clamp(1 - ss(0.45, 1.05, d), 0.1, 1);
      if (w > LW[k]) {
        if (!LW[k]) {
          cand.push([k, ox, oz, 1 + Math.max(0, al), 1]);
          if (w > 0.6) mine.push(k);
        }
        LW[k] = w;
        LT[k] = 0.15 + dep * w * Math.pow(clamp(1 - u), 1.3);
      }
      n++;
      for (const dd of [1, -1, sx, -sx]) {
        const q = k + dd;
        if (seen.has(q)) continue;
        seen.add(q);
        if (
          !free(q) ||
          Math.abs(H0[q] - H0[k]) > c * 1.8 ||
          rest[q] > (hy > -45 ? 1.7 : 1.5) ||
          H0[q] > hy + 3 ||
          H0[q] < hy - len * 1.1
        )
          continue;
        st.push(q);
      }
    }
    info.perched = (info.perched || 0) + 1;
    if (mine.length > 6) heads.push({ mine, ox, oz, len });
  }
  //
  for (let j = 3; j < sz - 3; j++)
    for (let i = 3; i < sx - 3; i++) {
      const k = j * sx + i;
      if (LW[k] || S.rock[k] !== 1 || rest[k] > 1.1 || S.rimJ[i] < 0 || S.imp[k] < 0.3) continue;
      const h = H0[k];
      if (h > -60 || h > S.rimY[i] - 6 || h < S.footY[i] + 8 || S.rise[k] < 4 || !free(k)) continue;
      const x = S.X(k),
        z = S.Z(k),
        [ox, oz] = outOf(k);
      let back = 9;
      for (let d = 0.75; d <= 6; d += 0.75)
        if (hAt(x - ox * d, z - oz * d) > h + 1.0 + d * 0.6) {
          back = d;
          break;
        }
      if (back > 6 || hAt(x + ox, z + oz) < h - 1.4 || tread(k) < 14) continue;
      const w =
        (1 - ss(2, 6.5, back)) *
        ss(-0.05, 0.3, fbm(x / 5 + 3.1, z / 5 + h / 7, 2) + S.gully[k] * 0.25) *
        (1 - ss(0.8, 1.2, rest[k]));
      if (w < 0.1) continue;
      LW[k] = w;
      LT[k] = 0.12 + 0.8 * w * (1 - ss(0.5, 4, back));
      cand.push([k, ox, oz, back, 0]);
    }
  //
  const lv = new Map(),
    lh = new Map();
  const lheight = (k) => {
    if (lh.has(k)) return lh.get(k);
    let v;
    if (LW[k] > 0) v = [H0[k] + LT[k], k, LW[k]];
    else {
      let b = -1;
      for (const d of [1, -1, sx, -sx, sx + 1, sx - 1, -sx + 1, -sx - 1]) {
        const q = k + d;
        if (LW[q] > 0 && (b < 0 || H0[q] + LT[q] > H0[b] + LT[b])) b = q;
      }
      const yb = H0[b] + LT[b];
      v = H0[k] > yb ? [yb + c * 0.5, b, LW[b]] : [Math.max(H0[k] - 0.1, yb - c), b, 0];
    }
    lh.set(k, v);
    return v;
  };
  const lcol = (k) =>
    mul3(grey(mix3(mean, [S.col[k * 3], S.col[k * 3 + 1], S.col[k * 3 + 2]], 0.5)), mix(1, 0.8, ss(-55, -75, H0[k])));
  const lvert = (k) => {
    let v = lv.get(k);
    if (v !== undefined) return v;
    const x = S.X(k),
      z = S.Z(k),
      [y, q, w] = lheight(k);
    const a = (H0[q + 1] - H0[q - 1]) / (2 * c),
      b = (H0[q + sx] - H0[q - sx]) / (2 * c),
      [gx, gz] = S.toW(clamp(a, -1.2, 1.2), clamp(b, -1.2, 1.2));
    BG.u = x;
    BG.w = z;
    BG.ax[0] = 0.55;
    BG.ax[1] = clamp(w * 1.3);
    BG.ax[2] = 0;
    BG.ax[3] = 0.1;
    BG.sky = 0.9;
    BG.cav = 0.9;
    v = BG.v(x, y, z, -gx, 1, -gz, mul3(lcol(q), TONE * 0.85 * mix(0.8, 1.1, group(x, z))), 1, 1);
    lv.set(k, v);
    return v;
  };
  const ltri = (a, b, d) => {
    const p = [a, b, d].map((k) => [S.X(k), lheight(k)[0], S.Z(k)]);
    const u = [0, 1, 2].map((i) => p[1][i] - p[0][i]),
      v = [0, 1, 2].map((i) => p[2][i] - p[0][i]);
    const nX = u[1] * v[2] - u[2] * v[1],
      ny = u[2] * v[0] - u[0] * v[2],
      nZ = u[0] * v[1] - u[1] * v[0];
    if (Math.hypot(nX, nZ) > STEEP * Math.abs(ny)) return;
    if (ny > 0) BG.t(lvert(a), lvert(b), lvert(d));
    else BG.t(lvert(a), lvert(d), lvert(b));
  };
  const done = new Set();
  for (const [k] of cand)
    for (const a of [k, k - 1, k - sx, k - sx - 1]) {
      if (done.has(a)) continue;
      done.add(a);
      ltri(a, a + sx, a + 1);
      ltri(a + 1, a + sx, a + sx + 1);
    }
  //
  for (const { mine, ox, oz, len } of heads) {
    const R0 = clamp(len * 0.26, 1.5, 2.6);
    let best = -1,
      bs = -1e9;
    for (const k of mine) {
      const x = S.X(k),
        z = S.Z(k),
        h = H0[k],
        e = R0 * 0.8;
      if (!clear(x, h, z, R0, R0)) continue;
      const drop = h - Math.min(hAt(x + ox * e, z + oz * e), hAt(x - oz * e, z + ox * e), hAt(x + oz * e, z - ox * e));
      if (drop > e * 1.1 + 0.3) continue;
      const sc = tread(k) - drop * 4 + r() * 3;
      if (sc > bs) {
        bs = sc;
        best = k;
      }
    }
    if (best < 0) continue;
    const bx = S.X(best),
      bz = S.Z(best),
      body = lcol(best),
      tn = r.range(1.1, 1.25) * (1 - 0.25 * clamp(S.lit[best]));
    G.sky = 0.95;
    G.bent0 = norm([ox * 0.5, 1, oz * 0.5]);
    G.ax[3] = 0.2;
    for (let i = 0; i < 4; i++) {
      const R = i ? R0 * r.range(0.25, 0.6) : R0,
        a = r() * 6.283,
        d = i ? R0 + R * r.range(0.3, 1.5) : 0,
        x = bx + Math.cos(a) * d,
        z = bz + Math.sin(a) * d;
      if (!S.inside(x, z, 3)) continue;
      const k = S.cell(x, z),
        h = hAt(x, z);
      if (i && (!LW[k] || Math.abs(h - H0[best]) > 2.5 || !clear(x, h, z, R, R))) continue;
      const e = R * 0.8,
        fr = hAt(x + ox * e, z + oz * e);
      if (i && fr < h - e * 1.2 - 0.2) continue;
      const Tm = varied(r.pick(R > 1.2 ? K.big : K.mid)),
        sink = 0.3,
        sl = clamp((fr - h) / e, -1, 0.3) * 0.5,
        col = mul3(body, TONE * tn * (i ? r.range(0.85, 1) : 1.05));
      G.ax[0] = Tm.mesh ? 0.6 : 0;
      lay(
        G,
        r,
        Tm,
        x,
        Math.min(h, (h + fr) / 2 + 0.1) + LT[k] * 0.6 - Tm.h * R * sink,
        z,
        R,
        r() * 6.283,
        ox * sl,
        oz * sl,
        col,
        mul3(col, 0.85),
        1,
        null,
        sink,
      );
      info.ledge++;
      info.blocks++;
      if (R > 1.3) info.big++;
    }
    G.ax[0] = 0;
  }
  for (const [k, ox, oz, back, auth] of cand) {
    const w = LW[k],
      n = c * c * w * (auth ? (H0[k] > -45 ? 2.0 : 1.0) : 0.6) * dens;
    let m = Math.floor(n) + (r() < n % 1 ? 1 : 0);
    const body = lcol(k);
    G.sky = 0.9;
    G.bent0 = norm([ox * 0.5, 1, oz * 0.5]);
    G.ax[3] = 0.2;
    while (m-- > 0) {
      let R = 0.4 * Math.pow(1 - r() * 0.95, -1 / 1.4);
      R = Math.min(R * (auth && H0[k] > -45 ? 1.2 : 1), auth ? mix(1.2, 2.0, ss(1, 6, back)) : back < 3 ? 1.5 : 1.0);
      const x = S.X(k) + r.range(-0.5, 0.5) * c,
        z = S.Z(k) + r.range(-0.5, 0.5) * c,
        h = hAt(x, z);
      if (Math.abs(h - H0[k]) > 0.9 || !clear(x, h, z, R, R)) continue;
      //
      const e = Math.max(0.4, R * 0.8),
        fr = hAt(x + ox * e, z + oz * e),
        s1 = hAt(x - oz * e, z + ox * e),
        s2 = hAt(x + oz * e, z - ox * e);
      if (fr < h - e * 1.2 - 0.2 || Math.abs(s1 - h) > e * 1.3 + 0.3 || Math.abs(s2 - h) > e * 1.3 + 0.3) continue;
      const Tm = r.pick(R > 1.6 ? K.big : R > 1.25 ? K.mid : R > 0.7 ? K.chip : r() < 0.35 ? K.flat : K.small),
        sink = r.range(0.25, 0.4),
        sl = clamp((fr - h) / e, -1, 0.3) * 0.6;
      const col = mul3(
        stone(body, 0.35),
        (H0[k] > -45 ? 1.22 : 1.12) * (1 - 0.25 * clamp(S.lit[k])) * mix(0.8, 1.15, group(x, z)),
      );
      G.ax[0] = Tm.mesh ? 0.6 : 0;
      lay(
        G,
        r,
        Tm,
        x,
        Math.min(h, (h + fr) / 2 + 0.1) + LT[k] * 0.8 - Tm.h * R * sink,
        z,
        R,
        r() * 6.283,
        ox * sl,
        oz * sl,
        col,
        mul3(col, 0.85),
        r.range(0.88, 1.12),
        null,
        sink,
      );
      info.ledge++;
      info.blocks++;
    }
  }
  info.ledgeArea = Math.round(cand.length * c * c);
  info.run = [+(info.run[0] / (info.run[1] || 1)).toFixed(2), +(info.run[2] / (info.run[3] || 1)).toFixed(2)];
  info.ms = Math.round(performance.now() - t0);
  info.tris = (G.m + BG.m) / 3;
  return { G, BG, info };
}
