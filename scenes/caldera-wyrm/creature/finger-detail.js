import { WING } from './rig.js';

export const FINGER_CHEAP = false;

const N = 512,
  TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const G = (x, c, w) => {
  const d = (x - c) / w;
  return Math.exp(-d * d);
};
function rng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NT = 256;
let TAB = null;
function tables() {
  if (TAB) return TAB;
  const R = rng(9173),
    mk = (base, oct) => {
      const o = new Float32Array(NT * NT);
      let amp = 1,
        tot = 0;
      for (let k = 0, P = base; k < oct; k++, P *= 2, amp *= 0.5) {
        const g = new Float32Array(P * P);
        for (let i = 0; i < g.length; i++) g[i] = R();
        const sc = P / NT;
        tot += amp;
        const ix = new Int32Array(NT),
          i1 = new Int32Array(NT),
          wu = new Float32Array(NT);
        for (let x = 0; x < NT; x++) {
          const fx = x * sc,
            i = fx | 0,
            u = fx - i;
          ix[x] = i;
          i1[x] = (i + 1) % P;
          wu[x] = u * u * (3 - 2 * u);
        }
        const rowv = new Float32Array(P * NT);
        for (let j = 0; j < P; j++)
          for (let x = 0; x < NT; x++) {
            const a = g[j * P + ix[x]];
            rowv[j * NT + x] = amp * (a + (g[j * P + i1[x]] - a) * wu[x]);
          }
        for (let y = 0; y < NT; y++) {
          const r0 = ix[y] * NT,
            r1 = i1[y] * NT,
            w = wu[y],
            o0 = y * NT;
          for (let x = 0; x < NT; x++) o[o0 + x] += rowv[r0 + x] + (rowv[r1 + x] - rowv[r0 + x]) * w;
        }
      }
      let m = 0,
        s = 0;
      for (let i = 0; i < o.length; i++) m += o[i] / tot;
      m /= o.length;
      for (let i = 0; i < o.length; i++) {
        o[i] = o[i] / tot - m;
        s += o[i] * o[i];
      }
      s = Math.sqrt(s / o.length);
      for (let i = 0; i < o.length; i++) o[i] = clamp(o[i] / (s * 2.2), -1, 1);
      return o;
    };
  TAB = { a: mk(8, 4), b: mk(8, 4), c: mk(16, 3), d: mk(32, 2) };
  return TAB;
}

function nz(T, x, y) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = x - ix,
    fy = y - iy,
    x0 = ix & 255,
    x1 = (ix + 1) & 255,
    y0 = (iy & 255) << 8,
    y1 = ((iy + 1) & 255) << 8;
  const a = T[y0 + x0] + (T[y0 + x1] - T[y0 + x0]) * fx,
    b = T[y1 + x0] + (T[y1 + x1] - T[y1 + x0]) * fx;
  return a + (b - a) * fy;
}

const nn = (T, x, y) => T[(((y + 4096) & 255) << 8) | ((x + 4096) & 255)];

const GUT = 8;
const FPARTS = 2,
  FH = 128 - 2 * GUT,
  FW = 512 * FPARTS;
const AH = 256 - 2 * GUT,
  AW = 512;
const NLAY = FINGER_CHEAP ? 3 : 7;
const SMAX = 1.6;

class Canvas {
  constructor(W, H, L, girth) {
    this.W = W;
    this.H = H;
    this.L = L;
    this.dx = L / W;
    const n = W * H;
    this.h = new Float32Array(n);
    this.mel = new Float32Array(n);
    this.pale = new Float32Array(n);
    this.grit = new Float32Array(n);
    this.gloss = new Float32Array(n);
    this.g = new Float32Array(W);
    for (let x = 0; x < W; x++) this.g[x] = girth((x + 0.5) / W);
  }
  gi(x) {
    return this.g[clamp(x | 0, 0, this.W - 1)];
  }
  stamp(u, c, ru, rv, fn) {
    const W = this.W,
      H = this.H,
      cx = u / this.dx,
      g = this.gi(cx),
      dy = g / H;
    const x0 = Math.max(0, Math.floor(cx - ru / this.dx)),
      x1 = Math.min(W - 1, Math.ceil(cx + ru / this.dx));
    const ry = Math.min(H >> 1, Math.ceil(rv / dy)),
      cy = c * H,
      iy = Math.floor(cy);
    for (let j = -ry; j <= ry; j++) {
      const y = iy + j,
        row = (((y % H) + H) % H) * W,
        dv = (y + 0.5 - cy) * dy;
      for (let x = x0; x <= x1; x++) fn(row + x, (x + 0.5 - cx) * this.dx, dv);
    }
  }
  stroke(u, c, du, dv, wid, fn, bend = 0, reach = 2.5) {
    const len = Math.hypot(du, dv) || 1e-4,
      ex = du / len,
      ey = dv / len,
      g = this.gi(u / this.dx),
      r = wid * reach + Math.abs(bend);
    this.stamp(u + du / 2, c + dv / 2 / g, Math.abs(du) / 2 + r, Math.abs(dv) / 2 + r, (i, a, b) => {
      const t = (a * ex + b * ey) / len + 0.5;
      if (t <= 0 || t >= 1) return;
      const s = (-a * ey + b * ex - bend * 4 * t * (1 - t)) / wid;
      if (s > reach || s < -reach) return;
      fn(i, t, s);
    });
  }
  crease(u, c, du, dv, wid, dep, bend = 0) {
    const h = this.h,
      gl = this.gloss;
    this.stroke(
      u,
      c,
      du,
      dv,
      wid,
      (i, t, s) => {
        const e = Math.sin(Math.PI * t),
          q = Math.abs(s) / (0.5 + 0.5 * e),
          v = Math.exp(-q * q * 0.7),
          b = G(q, 2.0, 1.0);
        h[i] += dep * e * e * (0.2 * b - v);
        gl[i] -= 0.35 * v * e;
      },
      bend,
      3.2,
    );
  }
  scar(u, c, du, dv, wid, dep, R) {
    const h = this.h,
      p = this.pale,
      m = this.mel,
      ph = R() * 9;
    this.stroke(
      u,
      c,
      du,
      dv,
      wid,
      (i, t, s) => {
        const e = Math.sqrt(Math.sin(Math.PI * t)),
          k = s + 0.5 * Math.sin(t * 11 + ph),
          q = Math.abs(k) / (0.3 + 0.7 * e),
          v = Math.exp(-q * q),
          rim = G(q, 1.8, 0.7);
        h[i] += dep * e * (v - 0.5 * rim);
        p[i] = Math.max(p[i], v * e * 0.9);
        m[i] += 0.15 * rim * e;
      },
      (R() - 0.5) * wid * 5,
      3.5,
    );
  }
  scratches(u, c, ang, len, wid, n, R) {
    const g = this.gi(u / this.dx),
      ex = Math.cos(ang),
      ey = Math.sin(ang),
      h = this.h,
      p = this.pale,
      gl = this.gloss;
    for (let k = 0; k < n; k++) {
      const o = (k - n / 2) * wid * (3 + 3 * R()),
        l = len * (0.5 + 0.7 * R()),
        a = (R() - 0.3) * len * 0.4,
        w = wid * (0.7 + 0.6 * R());
      this.stroke(
        u + ex * a - ey * o,
        c + (ey * a + ex * o) / g,
        ex * l,
        ey * l,
        w,
        (i, t, s) => {
          const e = Math.sqrt(Math.sin(Math.PI * t)) * (0.7 + 0.3 * Math.sin(t * 17 + k)),
            q = s / (0.4 + 0.6 * e),
            v = Math.exp(-q * q);
          h[i] -= w * 0.25 * v * e;
          p[i] = Math.max(p[i], 0.7 * v * e);
          gl[i] -= 0.3 * v;
        },
        (R() - 0.5) * len * 0.12,
      );
    }
  }
  scute(u, c, ru, rv, dep, tone, keel = 0.4) {
    const h = this.h,
      m = this.mel,
      gl = this.gloss;
    this.stamp(u, c, ru * 1.3, rv * 1.3, (i, a, b) => {
      const x = a / ru,
        y = b / rv,
        d = Math.sqrt(x * x * (x > 0 ? 0.8 : 1.1) + y * y * (1 + 0.5 * x));
      if (d > 1.35) return;
      const body = ss(1.15, 0.55, d),
        ramp = 0.5 + 0.5 * ss(-1, 0.7, x),
        k = keel * Math.exp(-y * y * 8) * body,
        gp = G(d, 1.12, 0.2);
      h[i] += dep * (body * ramp + k - 0.2 * gp);
      m[i] += tone * body + 0.25 * gp;
      gl[i] += 0.35 * body * ramp - 0.25 * gp;
    });
  }
  blob(u, c, ru, rv, fn, T, off) {
    this.stamp(u, c, ru * 1.4, rv * 1.4, (i, a, b) => {
      const x = a / ru,
        y = b / rv,
        d0 = x * x + y * y;
      if (d0 > 2.2) return;
      const d = Math.sqrt(d0) + 0.45 * nn(T, (a / ru) * 14 + off, (b / rv) * 14 + off);
      if (d < 1.2) fn(i, d);
    });
  }
}

const wrapd = (a, b) => {
  let d = a - b;
  d -= Math.round(d);
  return d;
};

function paintFinger(f, L, joints, girth, seed) {
  const T = tables(),
    R = rng(seed),
    C = new Canvas(FW, FH, L, girth),
    { W, H, h, mel, pale, grit, gloss } = C;
  const lead = f === 0,
    o = R() * 200,
    D = (u) => C.gi(u / C.dx) / Math.PI;
  const cords = [
    [0.5 + (R() - 0.5) * 0.06, 0.07, 1],
    [0.0 + (R() - 0.5) * 0.06, 0.075, 1],
    [0.5 + 0.14 + R() * 0.04, 0.045, 0.6],
    [-0.13 - R() * 0.04, 0.045, 0.6],
  ];
  if (lead) cords.push([0.25, 0.08, 0.8]);
  const CA = new Float32Array(H),
    SA = new Float32Array(H),
    pc = new Float32Array(H),
    pg = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    CA[y] = Math.cos(((y + 0.5) / H) * TAU);
    SA[y] = Math.sin(((y + 0.5) / H) * TAU);
  }
  const grain = new Float32Array(W * H);
  const seg = [0, joints[0], joints[1], L];
  const vph = R() * 6,
    vc = (R() < 0.5 ? 0.86 : 0.66) + (R() - 0.5) * 0.04,
    vc2 = 0.36 + (R() - 0.5) * 0.04;
  const calm = R() * 100;
  for (let x = 0; x < W; x += 2) {
    const u = (x + 0.5) * C.dx,
      t = u / L,
      g = C.g[x],
      d = g / Math.PI;
    const k = u < seg[1] ? 0 : u < seg[2] ? 1 : 2,
      s = (u - seg[k]) / (seg[k + 1] - seg[k]);
    const dj = Math.min(Math.abs(u - seg[1]), Math.abs(u - seg[2])) / d;
    const shaft = ss(0.6, 3.0, dj) * (k === 0 ? ss(0.02, 0.2, s) : 1) * (k === 2 ? 1 - 0.6 * ss(0.5, 1, s) : 1);
    const amp = d * 0.085;
    pc.fill(0);
    pg.fill(0);
    for (let q = 0; q < cords.length; q++) {
      const cc = cords[q][0] + 0.025 * nz(T.a, u * 9 + o + q * 40, q * 31),
        wd = cords[q][1] * (1 + 0.3 * nz(T.c, u * 8 + q * 20, 5));
      const st = cords[q][2] * shaft * ss(-0.5, 0.4, nz(T.b, u * 16 + o + q * 50, q * 17 + 90)) * 1.1 + 0.15 * shaft;
      const c0 = Math.round(cc * H),
        rw = Math.ceil(wd * 4 * H);
      for (let j = -rw; j <= rw; j++) {
        const e = (c0 + j + 0.5 - cc * H) / H / wd,
          y = (((c0 + j) % H) + H) % H;
        pc[y] += Math.exp(-e * e) * st;
        pg[y] += G(Math.abs(e), 1.9, 0.9) * st;
      }
    }
    const v1 = vc + 0.035 * Math.sin(u * 2.3 + vph) + 0.03 * nz(T.a, u * 20 + o, 200),
      v2 = vc2 + 0.03 * Math.sin(u * 1.9 + vph * 2) + 0.03 * nz(T.b, u * 20 + o, 120);
    const va = (1 - ss(0.55, 0.85, t)) * ss(0.03, 0.12, t),
      vb = va * ss(-0.2, 0.3, nz(T.c, u * 6 + o, 50));
    const vw = g / (d * 0.08 + 0.006);
    const zone = 0.5 + 0.7 * ss(-0.35, 0.35, nz(T.a, u * 7 + calm, 77));
    const broad = nz(T.b, u * 6 + o, 33),
      tipd = 0.4 * ss(0.6, 1, t),
      joint = G(dj, 0, 2.6);
    for (let y = 0; y < H; y++) {
      const c = (y + 0.5) / H,
        i = y * W + x,
        ca = CA[y],
        sa = SA[y];
      const n1 = nz(T.a, u * 26 + o + ca * 26, sa * 26 + ca * 9 + o),
        n2 = nn(T.c, u * 45 + ca * 34 + o, sa * 34 + 60),
        n3 = nn(T.d, u * 70 + ca * 45, sa * 45 + o);
      const crest = Math.min(pc[y], 1.2),
        groove = Math.min(pg[y], 1);
      const fib = nn(T.c, u * 10 + o, c * 256);
      const e1 = wrapd(c, v1) * vw,
        e2 = wrapd(c, v2) * vw;
      const vein =
        (e1 < 3 && e1 > -3 ? Math.exp(-e1 * e1) * va : 0) + (e2 < 3 && e2 > -3 ? Math.exp(-e2 * e2) * vb : 0);
      const seam = lead && sa > 0 ? 0 : ss(0.72, 0.97, Math.abs(sa) + 0.12 * n2);
      h[i] = amp * (crest - 0.5 * groove + 0.2 * fib * zone * shaft + 0.4 * vein + 0.2 * n2);
      mel[i] =
        0.8 * broad +
        0.8 * n1 * zone +
        0.6 * n2 +
        0.3 * n3 +
        0.4 * groove -
        0.25 * crest +
        0.8 * vein +
        0.45 * seam +
        tipd +
        0.1 * fib +
        0.7 * joint * (0.7 + 0.5 * n2);
      gloss[i] = 0.8 * crest - 0.4 * groove + 0.5 * n1 + 0.2 * n2 - 0.3 * seam;
      grain[i] = n3;
    }
  }
  for (const F of [h, mel, gloss, grain])
    for (let y = 0; y < H; y++)
      for (let x = 1; x < W; x += 2) {
        const i = y * W + x;
        F[i] = 0.5 * (F[i - 1] + F[x + 1 < W ? i + 1 : i - 1]);
      }
  for (const side of lead ? [0.75] : [0.25, 0.75])
    for (const ju of joints)
      for (let k = 0; k < 3; k++) {
        const d = D(ju),
          g = d * Math.PI,
          u = ju + (R() - 0.5) * d * 5,
          l = g * (0.05 + 0.07 * R());
        C.crease(
          u,
          side - l / g / 2,
          (R() - 0.5) * l * 1.5,
          l,
          Math.max(0.02, d * 0.1),
          d * 0.015,
          (R() - 0.5) * d * 0.2,
        );
      }
  const reachS = lead ? 0.62 : 0.2 + 0.08 * R();
  for (const face of lead ? [0.5, 0.0, 0.25] : [0.5]) {
    let row = 0;
    for (let u = 0.15; u < L * reachS; row++) {
      const d = D(u),
        t = u / L,
        fade = 1 - ss(reachS * (lead ? 0.2 : 0.35), reachS, t + 0.1 * nz(T.a, u * 10, face * 90 + o));
      const sz = Math.max(0.06, d * 0.2) * (0.7 + 0.3 * fade),
        ncol = 3;
      for (let j = 0; j < ncol; j++) {
        if (R() > fade * 1.1) continue;
        const cc = face + ((j - 1 + (row & 1 ? 0.25 : -0.25)) * sz * 1.6) / (d * Math.PI) + (R() - 0.5) * 0.015;
        C.scute(
          u + (R() - 0.5) * sz * 0.6,
          cc,
          sz * (0.9 + 0.4 * R()),
          sz * (0.75 + 0.3 * R()),
          d * (lead ? 0.035 : 0.05) * (0.4 + 0.6 * fade),
          (R() - 0.5) * 0.7 * (0.4 + 0.6 * fade),
          lead ? 0.4 : 0.25,
        );
      }
      u += sz * (1.5 + 0.5 * R());
    }
  }
  for (const [ju, w] of [
    [0.4 + R() * 0.2, 0.6],
    [joints[0], 1],
    [joints[1], 0.9],
  ]) {
    const d = D(ju),
      g = d * Math.PI;
    if (w > 0.7)
      for (const face of lead ? [0.5, 0.0, 0.25] : [0.5, 0.02]) {
        const cu = ju + (R() - 0.5) * d * 0.4,
          cc = face + (R() - 0.5) * 0.08,
          ru = d * (1.0 + 0.5 * R()),
          rv = g * (0.13 + 0.06 * R()),
          st = 0.75 + 0.35 * R();
        C.blob(
          cu,
          cc,
          ru,
          rv,
          (i, q) => {
            const core = ss(1.1, 0.3, q);
            pale[i] = Math.max(pale[i], core * st * clamp(0.6 + 0.7 * grain[i]));
            h[i] += d * 0.02 * core;
            mel[i] += 0.25 * G(q, 1.05, 0.25);
            gloss[i] -= 0.5 * core;
          },
          T.c,
          R() * 200,
        );
      }
    for (const dir of w > 0.7 ? [-1, 1] : [1]) {
      let a = d * (w > 0.7 ? 0.5 : 0.2);
      const n = 3 + ((R() * 3) | 0);
      for (let k = 0; k < n; k++) {
        a += Math.max(0.07, d * (0.25 + 0.45 * R()));
        const fall = (1 - k / (n + 0.5)) * w,
          arcs = 1 + ((R() * 2.5) | 0);
        for (let m = 0; m < arcs; m++) {
          const c0 = R(),
            l = g * (0.14 + 0.16 * R());
          C.crease(
            ju + dir * a + (R() - 0.5) * d * 0.3,
            c0,
            (R() - 0.5) * l * 0.6,
            l,
            Math.max(0.025, d * (0.1 + 0.06 * R())),
            d * (0.05 + 0.03 * R()) * fall + 0.001,
            (R() - 0.5) * d * 0.5,
          );
        }
      }
    }
    if (w > 0.7)
      for (const side of [0.75, 0.25]) {
        if (lead && side < 0.5) continue;
        if (R() < 0.3) continue;
        const from = side > 0.5 ? vc : vc2,
          dv = wrapd(side, from) * g;
        C.stroke(
          ju - d * 0.8,
          from,
          d * 1.8,
          dv,
          d * 0.08,
          (i, t, s) => {
            const v = Math.exp(-s * s) * (1 - 0.6 * t);
            h[i] += d * 0.015 * v;
            mel[i] += 0.35 * v;
          },
          d * 0.4,
        );
      }
  }
  const faces = lead ? [0.25, 0.5, 0.0, 0.2] : [0.5, 0.0, 0.15];
  for (let k = 0; k < (lead ? 7 : 3); k++) {
    const u = L * (0.08 + 0.8 * R()),
      d = D(u),
      c = faces[(R() * faces.length) | 0] + (R() - 0.5) * 0.08,
      st = 0.35 + 0.3 * R();
    C.blob(
      u,
      c,
      d * (1.2 + 2.2 * R()),
      d * Math.PI * (0.06 + 0.07 * R()),
      (i, q) => {
        const v = ss(1.1, 0.3, q) * st * clamp(0.6 + 0.8 * grain[i]);
        pale[i] = Math.max(pale[i], v);
        gloss[i] -= 0.3 * v;
      },
      T.c,
      R() * 200,
    );
  }
  for (let k = 0; k < 16; k++) {
    const u = L * R(),
      d = D(u),
      sg = (R() < 0.6 ? 0.7 : -0.55) * (0.5 + R());
    C.blob(
      u,
      R(),
      d * (0.7 + 2.5 * R()),
      d * (0.25 + 0.6 * R()),
      (i, q) => {
        mel[i] += sg * ss(1.2, 0.1, q) * (0.7 + 0.5 * grain[i]);
      },
      T.c,
      R() * 200,
    );
  }
  const ns = lead ? 3 : 1 + ((R() * 1.6) | 0);
  for (let k = 0; k < ns; k++) {
    const u = L * (0.1 + 0.65 * R()),
      d = D(u),
      c = faces[(R() * faces.length) | 0] - 0.06,
      l = Math.max(0.2, d * (1.0 + 1.4 * R())),
      an = (0.35 + 0.8 * R()) * (R() < 0.5 ? 1 : -1);
    C.scar(u, c, Math.cos(an) * l, Math.sin(an) * l * 0.7, Math.max(0.022, d * 0.09), d * 0.03, R);
  }
  for (let k = 0; k < (lead ? 5 : 2); k++) {
    const u = L * (0.08 + 0.75 * R()),
      d = D(u),
      c = faces[(R() * faces.length) | 0] + (R() - 0.5) * 0.1;
    C.scratches(
      u,
      c,
      (R() - 0.5) * 1.4,
      Math.max(0.18, d * (1 + 1.5 * R())),
      Math.max(0.016, d * 0.055),
      2 + ((R() * 2) | 0),
      R,
    );
  }
  finish(
    C,
    grain,
    R,
    T,
    o,
    (u) => 0.35 + 0.65 * (1 - ss(0.1, 0.7, u / L)) + 0.6 * G(u, joints[0], 0.5) + 0.4 * G(u, joints[1], 0.4),
  );
  return C;
}

function finish(C, grain, R, T, o, where) {
  const { W, H, h, grit, pale, gloss } = C,
    cav = new Float32Array(W * H),
    bl = new Float32Array(W * H),
    tmp = new Float32Array(W * H),
    r = 6;
  for (let y = 0; y < H; y++) {
    let acc = 0;
    const row = y * W;
    for (let x = -r; x <= r; x++) acc += h[row + clamp(x, 0, W - 1)];
    for (let x = 0; x < W; x++) {
      tmp[row + x] = acc / (2 * r + 1);
      acc += h[row + Math.min(W - 1, x + r + 1)] - h[row + Math.max(0, x - r)];
    }
  }
  const rv = 4;
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -rv; y <= rv; y++) acc += tmp[((y + H) % H) * W + x];
    for (let y = 0; y < H; y++) {
      bl[y * W + x] = acc / (2 * rv + 1);
      acc += tmp[((y + rv + 1) % H) * W + x] - tmp[((y - rv + H) % H) * W + x];
    }
  }
  const CA = new Float32Array(H),
    SA = new Float32Array(H);
  for (let y = 0; y < H; y++) {
    CA[y] = 20 * Math.cos(((y + 0.5) / H) * TAU);
    SA[y] = 20 * Math.sin(((y + 0.5) / H) * TAU);
  }
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) * C.dx,
      d = C.g[x] / Math.PI,
      sc = 1 / (d * 0.06 + 0.003),
      wh = where(u);
    for (let y = 0; y < H; y++) {
      const i = y * W + x,
        v0 = (h[i] - bl[i]) * sc,
        v = v0 / (1 + 0.6 * Math.abs(v0));
      cav[i] = v;
      const smear = ss(0.1, 0.55, nn(T.a, u * 9 + o + 130 + CA[y], SA[y] + 170)) * wh;
      const g = clamp(smear * (ss(0.05, -0.4, v) * 1.3 + 0.35 * ss(0.2, 0.8, grain[i])) * (0.7 + 0.6 * grain[i]));
      grit[i] = g;
      gloss[i] = clamp(gloss[i] * 0.5 + 0.5 + 0.25 * v - 0.6 * g - 0.3 * pale[i]);
    }
  }
  C.cav = cav;
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  len3 = (a) => Math.hypot(a[0], a[1], a[2]),
  nrm3 = (a) => {
    const l = len3(a);
    return a.map((v) => v / l);
  };
const FAX = nrm3(sub3(WING.W, WING.E)),
  FL = len3(sub3(WING.W, WING.E));
const FBACK = [FAX[2] * -1, 0, FAX[0]];
const HAX = nrm3(sub3(WING.E, WING.S)),
  HBACK = [-HAX[2], 0, HAX[0]];
const A0 = -1.8,
  A1 = FL + 1.3;
const armR = (a) => 0.72 - 0.3 * ss(1.2, 3.4, a) + 0.05 * G(a, FL, 0.4);

function paintArm(seed) {
  const T = tables(),
    R = rng(seed),
    L = A1 - A0,
    C = new Canvas(AW, AH, L, (t) => TAU * armR(A0 + t * L)),
    { W, H, h, mel, pale, gloss } = C;
  const o = R() * 200,
    grain = new Float32Array(W * H),
    U = (a) => a - A0;
  const cords = [
    [0.44, 0.035, 1],
    [0.56, 0.03, 0.8],
    [0.06, 0.04, 1],
    [0.93, 0.03, 0.8],
    [0.27, 0.045, 0.9],
    [0.68, 0.03, 0.6],
  ];
  for (let x = 0; x < W; x++) {
    const u = (x + 0.5) * C.dx,
      a = u + A0,
      g = C.g[x],
      tend = ss(0.8, 2.6, a) * (1 - ss(FL - 0.3, FL + 0.3, a));
    const wob = cords.map((q, i) => q[0] + 0.015 * nz(T.a, u * 12 + o + i * 40, i * 31));
    const v1 = 0.62 + 0.04 * Math.sin(u * 2.1 + o) + 0.03 * nz(T.b, u * 25 + o, 10),
      v2 = 0.15 + 0.04 * Math.sin(u * 1.7 + o) + 0.03 * nz(T.a, u * 25 + o, 90);
    for (let y = 0; y < H; y++) {
      const c = (y + 0.5) / H,
        i = y * W + x,
        an = c * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const n1 = nz(T.a, u * 30 + o + ca * 40, sa * 40 + o),
        n2 = nn(T.c, u * 50 + ca * 60 + o, sa * 60),
        n3 = nn(T.d, u * 90 + ca * 90, sa * 90 + o);
      let crest = 0,
        groove = 0;
      for (let q = 0; q < cords.length && tend > 0; q++) {
        const e = wrapd(c, wob[q]) / cords[q][1];
        if (e > 4 || e < -4) continue;
        crest += Math.exp(-e * e) * cords[q][2];
        groove += G(Math.abs(e), 1.7, 0.6) * cords[q][2];
      }
      crest = Math.min(1.2, crest) * tend;
      groove = Math.min(1, groove) * tend;
      const e1 = (wrapd(c, v1) * g) / 0.035,
        e2 = (wrapd(c, v2) * g) / 0.03,
        vein =
          ((Math.abs(e1) < 3 ? Math.exp(-e1 * e1) : 0) + (Math.abs(e2) < 3 ? Math.exp(-e2 * e2) : 0)) *
          ss(0.2, 1, a) *
          (1 - ss(FL - 0.5, FL, a));
      const seam = ss(0.8, 1.0, -sa + 0.1 * n2) * (1 - ss(FL - 0.4, FL, a));
      h[i] = 0.07 * (crest - 0.8 * groove) + 0.02 * vein + 0.012 * n2;
      mel[i] = 0.6 * n1 + 0.3 * n2 + 0.6 * groove - 0.2 * crest + 0.8 * vein + 0.6 * seam;
      gloss[i] = 0.6 * crest - 0.5 * groove + 0.3 * n1;
      grain[i] = n3;
    }
  }
  for (const F of [h, mel, gloss, grain])
    for (let y = 0; y < H; y++)
      for (let x = 1; x < W; x += 2) {
        const i = y * W + x;
        F[i] = 0.5 * (F[i - 1] + F[x + 1 < W ? i + 1 : i - 1]);
      }
  let row = 0;
  for (let u = 0.05; u < L; row++) {
    const a = u + A0,
      g = C.gi(u / C.dx),
      base = lerp(0.11, 0.07, ss(0, FL + 0.5, a)),
      n = Math.round(g / (base * 1.9));
    for (let j = 0; j < n; j++) {
      const c = (j + (row & 1) * 0.5 + (R() - 0.5) * 0.3) / n,
        an = c * TAU,
        sa = Math.sin(an),
        ca = Math.cos(an);
      const expo = clamp(0.55 + 0.45 * sa + 0.2 * Math.abs(ca)),
        zone = nz(T.b, u * 25 + o + ca * 30, sa * 30);
      if (zone < -0.6 + 0.5 * (1 - expo) || R() < 0.06) continue;
      const big = 1 + 0.6 * ss(0.6, 1, sa) * (R() < 0.7 ? 1 : 0.3),
        sz = base * big * (0.8 + 0.4 * R());
      C.scute(
        u + (R() - 0.5) * base * 0.5,
        c,
        sz * 1.15,
        sz * 0.95,
        0.03 * big * (0.6 + 0.6 * expo),
        (R() - 0.5) * 0.8,
        0.2 + 0.5 * expo,
      );
    }
    u += base * 1.7;
  }
  for (let k = 0; k < 10; k++) {
    const a = -0.6 + k * 0.16 + R() * 0.08,
      g = C.gi(U(a) / C.dx),
      l = g * (0.08 + 0.12 * R());
    C.crease(U(a), 0.2 + (R() - 0.5) * 0.3, (R() - 0.5) * 0.25, l, 0.03 + 0.015 * R(), 0.05, -0.08);
  }
  for (let k = 0; k < 9; k++) {
    const a = FL - 1.0 + k * 0.12 + R() * 0.05,
      g = C.gi(U(a) / C.dx),
      l = g * (0.2 + 0.25 * R());
    C.crease(U(a), R(), (R() - 0.5) * 0.15, l, 0.022, 0.05, 0.06);
  }
  const pad = (a, c, ru, rv) => {
    C.blob(
      U(a),
      c,
      ru,
      rv,
      (i, q) => {
        const core = ss(1.0, 0.5, q);
        pale[i] = Math.max(pale[i], core * (0.7 + 0.4 * grain[i]));
        h[i] = h[i] * (1 - 0.6 * core) + 0.03 * core;
        mel[i] += 0.7 * G(q, 1.0, 0.2);
        gloss[i] -= 0.6 * core;
      },
      T.c,
      R() * 200,
    );
    const g = C.gi(U(a) / C.dx);
    for (let k = 0; k < 12; k++) {
      const an = R() * TAU,
        l = 0.1 + 0.2 * R();
      C.crease(
        U(a) + (R() - 0.5) * ru * 1.4,
        c + ((R() - 0.5) * rv * 1.4) / g,
        Math.cos(an) * l,
        Math.sin(an) * l,
        0.016,
        0.04,
      );
    }
  };
  pad(-0.1, 0.75, 0.5, 0.45);
  pad(0.0, 0.55, 0.35, 0.3);
  pad(0.05, 0.95, 0.35, 0.3);
  pad(FL, 0.3, 0.3, 0.3);
  pad(FL + 0.05, 0.0, 0.3, 0.3);
  pad(FL, 0.55, 0.25, 0.25);
  for (let k = 0; k < 6; k++) {
    const a = 0.3 + k * 0.7 + R() * 0.4,
      w = 0.1 + 0.15 * R();
    C.blob(
      U(a),
      R(),
      w,
      0.8 + R(),
      (i, q) => {
        mel[i] += 0.6 * ss(1.1, 0.4, q);
      },
      T.c,
      R() * 200,
    );
  }
  for (let k = 0; k < 10; k++) {
    const a = R() * FL,
      c = [0.25, 0.5, 0.0, 0.3][k & 3] + (R() - 0.5) * 0.1;
    C.blob(
      U(a),
      c,
      0.2 + 0.4 * R(),
      0.1 + 0.15 * R(),
      (i, q) => {
        pale[i] = Math.max(pale[i], ss(1.1, 0.4, q) * 0.6 * clamp(0.5 + grain[i] + h[i] * 20));
      },
      T.c,
      R() * 200,
    );
  }
  for (let k = 0; k < 6; k++) {
    const a = 0.2 + R() * (FL - 0.4),
      c = [0.2, 0.45, 0.95, 0.3, 0.6, 0.1][k],
      l = 0.4 + 0.5 * R(),
      an = (0.5 + 0.8 * R()) * (R() < 0.5 ? 1 : -1);
    C.scar(U(a), c, Math.cos(an) * l, Math.sin(an) * l, 0.03 + 0.015 * R(), 0.04, R);
  }
  for (let k = 0; k < 12; k++)
    C.scratches(
      U(R() * FL),
      [0.25, 0.5, 0.0, 0.35][k & 3] + (R() - 0.5) * 0.12,
      (R() - 0.5) * 1.6,
      0.25 + 0.4 * R(),
      0.016,
      2 + ((R() * 3) | 0),
      R,
    );
  for (let k = 0; k < 20; k++) {
    const r = 0.04 + 0.06 * R();
    C.blob(
      U(R() * FL),
      R(),
      r,
      r,
      (i, q) => {
        mel[i] += 0.6 * ss(1.1, 0.3, q);
      },
      T.d,
      R() * 200,
    );
  }
  finish(C, grain, R, T, o, (u) => {
    const a = u + A0;
    return 0.5 + 0.6 * G(a, 0, 0.8) + 0.6 * G(a, FL, 0.7);
  });
  return C;
}

const B8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function pack(C, x0, A, Bc, y0, gain) {
  const { W, H, h, cav, mel, pale, grit, gloss } = C;
  for (let x = 0; x < 512; x++) {
    const X = x0 + x,
      xl = Math.max(0, X - 1),
      xr = Math.min(W - 1, X + 1),
      kx = gain / ((xr - xl) * C.dx),
      ky = gain / ((2 * C.g[X]) / H);
    for (let j = -GUT; j < H + GUT; j++) {
      const y = (j + H) % H,
        i = y * W + X,
        q = ((y0 + GUT + j) * N + x) * 4;
      const su = clamp(-(h[y * W + xr] - h[y * W + xl]) * kx, -SMAX, SMAX),
        sv = clamp(-(h[((y + 1) % H) * W + X] - h[((y + H - 1) % H) * W + X]) * ky, -SMAX, SMAX);
      let tone = -0.3 * mel[i];
      if (!Bc) tone += 0.25 * cav[i] + 0.4 * pale[i] + 0.2 * grit[i];
      A[q] = B8(0.5 + (0.5 * su) / SMAX);
      A[q + 1] = B8(0.5 + (0.5 * sv) / SMAX);
      A[q + 2] = B8(0.5 + tone);
      A[q + 3] = B8(gloss[i]);
      if (Bc) {
        Bc[q] = B8(0.5 + 0.5 * cav[i]);
        Bc[q + 1] = B8(grit[i]);
        Bc[q + 2] = B8(pale[i]);
        Bc[q + 3] = B8((su * su + sv * sv) / (SMAX * SMAX));
      }
    }
  }
}

function microTile() {
  const T = tables(),
    R = rng(77),
    M = 256,
    Hh = new Float32Array(M * M),
    I = new Float32Array(M * M),
    CX = 8,
    CY = 16,
    pts = new Float32Array(CX * CY * 3);
  for (let i = 0; i < pts.length; i++) pts[i] = R();
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) {
      const q = y * M + x,
        gx = (x / M) * CX + T.a[q] * 0.4 + CX,
        gy = (y / M) * CY + T.b[q] * 0.4 + CY,
        cx = gx | 0,
        cy = gy | 0;
      let d1 = 9,
        d2 = 9,
        id = 0;
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const k = ((((cy + j) & 15) << 3) + ((cx + i) & 7)) * 3;
          const dx = cx + i + 0.15 + 0.7 * pts[k] - gx,
            dy = cy + j + 0.15 + 0.7 * pts[k + 1] - gy,
            d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            d1 = d;
            id = pts[k + 2];
          } else if (d < d2) d2 = d;
        }
      Hh[q] = ss(0, 0.45, Math.sqrt(d2) - Math.sqrt(d1)) * (0.6 + 0.4 * id);
      I[q] = id;
    }
  const o = new Uint8Array(N * N * 4),
    at = (x, y) => Hh[(y & 255) * M + (x & 255)];
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) {
      const q = (y * N + x) * 4,
        i = y * M + x;
      o[q] = B8(0.5 - 1.5 * (at(x + 1, y) - at(x - 1, y)));
      o[q + 1] = B8(0.5 - 1.5 * (at(x, y + 1) - at(x, y - 1)));
      o[q + 2] = B8(Hh[i]);
      o[q + 3] = B8(0.5 + 0.35 * T.c[i] + 0.3 * (I[i] - 0.5));
    }
  for (let y = 0; y < M; y++) {
    o.copyWithin((y * N + M) * 4, y * N * 4, (y * N + M) * 4);
  }
  o.copyWithin(N * M * 4, 0, N * M * 4);
  return o;
}

const RING = 13,
  NR = 73,
  PER = 4 * RING * NR + 15 * 17;
function readFingers(S) {
  if (!S || S.count < PER * 2) throw new Error('finger-detail: unexpected spar mesh');
  const P = (i) => [S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]],
    out = [];
  for (let f = 0; f < 8; f++) {
    const b = (f >> 2) * PER + (f & 3) * RING * NR,
      arc = [],
      gir = [];
    if (Math.abs(S.attr0[b * 4] - 0.4) > 1e-3 || Math.abs(S.attr0[(b + 72 * RING) * 4] - 1) > 1e-3)
      throw new Error('finger-detail: spar layout changed');
    for (let r = 0; r < NR; r++) {
      arc.push(S.attr0[(b + r * RING) * 4 + 2] - 7.5);
      let g = 0;
      for (let k = 0; k < 12; k++) g += len3(sub3(P(b + r * RING + k), P(b + r * RING + k + 1)));
      gir.push(g);
    }
    const mid = 30 * RING,
      c3 = sub3(P(b + mid + 3), P(b + mid + 9)),
      fi = f & 3,
      side = f >> 2 ? 1 : -1;
    const nb = fi < 3 ? WING.F[fi + 1][0] : WING.E,
      me = WING.F[fi][0],
      inward = [(nb[0] - me[0]) * side, 0, nb[2] - me[2]];
    const flip = c3[0] * inward[0] + c3[2] * inward[2] > 0;
    out.push({ b, arc, gir, L: arc[NR - 1], flip });
  }
  return out;
}

let CACHE = null;
export function bakeFingers(S) {
  const F = readFingers(S),
    t0 = performance.now();
  const layers = Array.from({ length: FINGER_CHEAP ? 3 : 6 }, () => new Uint8Array(N * N * 4));
  for (let f = 0; f < 4; f++) {
    const q = F[4 + f],
      sm = q.gir.map((_, r) => {
        let a = 0;
        for (let k = -3; k <= 3; k++) a += q.gir[clamp(r + k, 0, NR - 1)];
        return a / 7;
      });
    const girth = (t) => {
      const u = t * q.L;
      let r = 1;
      while (r < NR - 1 && q.arc[r] < u) r++;
      const w = clamp((u - q.arc[r - 1]) / Math.max(1e-5, q.arc[r] - q.arc[r - 1]));
      return Math.max(0.12, lerp(sm[r - 1], sm[r], w));
    };
    const C = paintFinger(f, q.L, [q.arc[24], q.arc[48]], girth, 101 + f * 7919);
    for (let p = 0; p < FPARTS; p++) {
      const s = f * FPARTS + p;
      pack(C, p * 512, layers[s >> 2], layers[3 + (s >> 2)], (s & 3) * 128, 1.2);
    }
  }
  pack(paintArm(555), 0, layers[2], layers[5], 0, 1.0);
  for (const l of [layers[2], layers[5]]) if (l) l.copyWithin(N * 256 * 4, 0, N * 256 * 4);
  if (!FINGER_CHEAP) layers.push(microTile());
  CACHE = { layers, ms: performance.now() - t0 };
  return CACHE;
}

export function fingerSkin(K, S, opts) {
  const F = readFingers(S);
  let M = null,
    first = -1;
  for (const m of K.meshes) {
    for (let i = 0; i + S.count <= m.count; i++)
      if (
        m.attr0[i * 4 + 3] === 20 &&
        m.pos[i * 3] === S.pos[0] &&
        m.pos[i * 3 + 1] === S.pos[1] &&
        m.pos[i * 3 + 2] === S.pos[2]
      ) {
        M = m;
        first = i;
        break;
      }
    if (M) break;
  }
  if (!M) throw new Error('finger-detail: finger vertices not found in the skin mesh');
  if (!K.tex || K.tex[0].length !== N * N * 4) throw new Error('finger-detail: unexpected detail texture');
  F.forEach((q, f) => {
    for (let r = 0; r < NR; r++)
      for (let k = 0; k < RING; k++) {
        const j = (first + q.b + r * RING + k) * 4,
          c = k / 12;
        M.attr0[j] = q.arc[r] / q.L;
        M.attr0[j + 1] = q.flip ? 1 - c : c;
        M.attr0[j + 2] = q.gir[r];
        M.attr1[j + 3] = (f & 3) + (f >> 2) * 4;
        M.attr2[j + 3] = q.flip ? -1 : 1;
      }
  });
  for (let s = 0; s < 2; s++)
    for (let r = 0; r < 15; r++)
      for (let k = 0; k < 17; k++) {
        const v = s * PER + 4 * RING * NR + r * 17 + k,
          j = (first + v) * 4;
        M.attr0[j] = 0.02 + 0.1 * (r / 14);
        M.attr0[j + 1] = k / 16;
        M.attr0[j + 2] = 1.6;
        M.attr1[j + 3] = 1 + s * 4;
        M.attr2[j + 3] = 1;
      }
  if (!opts?.skipProceduralTex) K.tex = [...K.tex, ...(CACHE || bakeFingers(S)).layers];
  return K;
}

const fx = (v) => (+v).toFixed(5),
  v3 = (a) => `vec3f(${a.map(fx).join(', ')})`;
const LENS = WING.F.map((f) => {
  let p = WING.W,
    l = 0;
  for (const q of f) {
    l += len3(sub3(q, p));
    p = q;
  }
  return l;
});

export const FINGER_WGSL = /* wgsl */ `
const fd_N = ${NLAY};
fn fd_base() -> i32 { return i32(textureNumLayers(c_det)) - fd_N; }
struct FdS { s: vec2f, cav: f32, vr: f32, mel: f32, pale: f32, grit: f32, gloss: f32 };
fn fd_tap(uv: vec2f, l: i32, dx: vec2f, dy: vec2f) -> FdS {
  let b = fd_base() + l;
  let A = textureSampleGrad(c_det, skinSampClamp, uv, b, dx, dy);
  var o: FdS; o.s = (A.xy - 0.5) * ${fx(2 * SMAX)}; o.mel = (0.5 - A.z) / 0.3; o.gloss = A.w;
  ${
    FINGER_CHEAP
      ? 'o.vr = 0.03;'
      : `let B = textureSampleGrad(c_det, skinSampClamp, uv, b + 3, dx, dy);
  o.cav = B.x * 2.0 - 1.0; o.grit = B.y; o.pale = B.z; o.vr = max(B.w * ${fx(SMAX * SMAX)} - dot(o.s, o.s), 0.0);`
  }
  return o;
}

fn fd_shade(m0: HideM, d: FdS, base: vec3f, T: vec3f, Bt: vec3f, Lr: vec3f, fp: f32, gain: f32, sun: f32, k: f32) -> HideM {
  var m = m0;
  let far = smoothstep(0.012, 0.04, fp);

  let mel = clamp(d.mel - 0.15, -1.5, 2.0);
  var c = base * exp(-mel * vec3f(0.30, 0.36, 0.42) * k * (1.0 + 0.25 * far));
  var dn = (T * d.s.x + Bt * d.s.y) * gain * (1.0 + 0.4 * far);
  dn /= max(1.0, length(dn) / 0.9);
  m.dn = dn;
  let gl = sat(d.gloss);
  ${
    FINGER_CHEAP
      ? `m.alb = max(c, vec3f(0.004)); m.occ = 0.95; m.sunK = sun; m.rough = mix(0.68, 0.42, gl); m.spec = mix(0.12, 0.5, gl); m.crown = 0.4 + 0.4 * gl; m.glint = 0.0; m.sheen = 0.0; m.shadow = 1.0; m.rk = 0.0;
  return m;`
      : `let cav = d.cav * (1.0 + 0.4 * far);

  let paleC = mix(base, vec3f(luma(base)), 0.3) * vec3f(1.75, 1.65, 1.6);
  c = mix(c, paleC, sat(d.pale) * 0.8);
  c *= clamp(1.03 + 0.4 * cav, 0.6, 1.4);
  let grit = sat(d.grit);
  c = mix(c, vec3f(0.14, 0.118, 0.095), grit * 0.55);
  m.alb = max(c, vec3f(0.004));
  let hol = sat(-cav);
  m.occ = clamp(1.0 - 0.4 * hol, 0.5, 1.0);
  m.shadow = clamp(1.0 - 0.3 * hol + 0.3 * min(dot(dn, Lr), 0.0), 0.5, 1.0);
  m.sunK = sun * clamp(1.0 + 0.25 * cav, 0.75, 1.25);

  let r = mix(0.68, 0.4, gl) + 0.15 * grit; let r2 = r * r;
  m.rough = clamp(sqrt(sqrt(r2 * r2 + min(d.vr, 0.4))), 0.3, 0.95);
  m.spec = mix(0.12, 0.55, gl) * (1.0 - 0.7 * hol) * (1.0 - 0.7 * grit);
  m.crown = sat(0.4 + 0.5 * gl + 0.2 * cav);
  m.glint = 0.15 * sat((gl - 0.65) * 2.5) * (1.0 - far);
  m.sheen = 0.25 * sat(grit + d.pale * 0.5);
  m.rk = 0.0;
  return m;`
  }
}

fn fd_finger(m0: HideM, r: vec3f, n: vec3f, a0: vec4f, a1: vec4f, a2: vec4f, fp: f32, du: vec2f, dv: vec2f, Lr: vec3f) -> HideM {
  var T = a2.xyz - n * dot(a2.xyz, n); T = T / max(length(T), 0.2);
  let Bt = cross(T, n) * select(1.0, -1.0, a2.w < 0.0);
  let id = i32(a1.w + 0.5); let f = id & 3;
  let t = a1.x; let c = fract(a0.y);
  let u = clamp(a0.x, 0.0, 0.9999) * ${fx(FPARTS)};
  let part = i32(floor(u)); let s = f * ${FPARTS} + part;
  let sc = vec2f(${fx(FPARTS)}, ${fx(FH / N)});
  let uv = vec2f(clamp(fract(u), 0.001, 0.999), (f32(s & 3) * 128.0 + ${fx(GUT)} + c * ${fx(FH)}) / 512.0);
  let gx = du * sc * 0.8; let gy = dv * sc * 0.8;
  var d = fd_tap(uv, s >> 2u, gx, gy);
  let lens = array<f32, 4>(${LENS.map(fx).join(', ')}); var ln = lens; let L = ln[f];
  let girth = max(a0.z, 0.1);
  let an = c * TAU; let up = -cos(an); let lead = sin(an);
  ${
    FINGER_CHEAP
      ? ''
      : `//
  let near = 1.0 - smoothstep(0.006, 0.016, fp);
  if (near > 0.0) {
    let ms = vec2f(L / 1.6, max(1.0, round(girth / 1.6)));
    let mt = textureSampleGrad(c_det, skinSamp, vec2f(a0.x, a0.y) * ms + f32(id) * 0.37, fd_base() + 6, du * ms, dv * ms);
    let k = near * (1.0 - 0.6 * sat(d.pale));
    d.s += (mt.xy - 0.5) * 0.5 * k; d.cav += (mt.z - 0.6) * 0.3 * k; d.mel += (mt.w - 0.5) * 0.6 * k;
  }`
  }

  let fold = smoothstep(0.2, 1.0, c_u.ch.y);
  d.cav = d.cav * (0.85 + 0.2 * fold); d.s *= 1.0 + 0.15 * fold; d.grit *= 0.8;

  let jq = vec2f((t - 0.3333) / 0.04, (t - 0.6667) / 0.035); let je = exp(-jq * jq); let jn = max(je.x, je.y);
  let upk = smoothstep(0.0, 0.8, a1.y);
  var base = mix(lk_flank() * 0.6, lk_dorsal() * 1.1, upk) * vec3f(1.03, 0.97, 0.91);
  base *= 0.92 + 0.16 * fract(f32(id) * 0.618 + 0.3);

  let web = smoothstep(0.55, 0.95, abs(lead)) * select(1.0, smoothstep(0.2, -0.4, lead), f == 0);
  let webC = mix(mix(vec3f(0.062, 0.050, 0.044), vec3f(0.046, 0.040, 0.036), sat(up * 2.0 + 0.5)) * 1.3, vec3f(0.085, 0.055, 0.04), fold);
  base *= mix(vec3f(1.0), vec3f(1.1, 0.93, 0.86), jn);
  base = mix(base, webC, web * 0.5);
  base = mix(base, lk_dorsal() * 0.6, sat(a1.z * 1.5));
  var m = fd_shade(m0, d, base * 0.93, T, Bt, Lr, fp, 0.95, 0.47, 1.35);
  m.dorsal = upk; m.thin = 0.1 + 0.35 * web; m.macroOcc = 0.62 - 0.1 * web;
  m.occ *= 1.0 - 0.2 * web;
  if (g_x.z != 0.0 || g_x.w != 0.0) {
    let gw = g_x.z; let gh = sat(-gw * 1.5); m.alb *= clamp(1.0 + gw, 0.4, 1.7);
    m.alb = mix(m.alb, m.alb * vec3f(1.35, 1.3, 1.28), g_x.w * 0.6); m.occ *= 1.0 - 0.4 * gh; m.shadow *= 1.0 - 0.4 * gh;
    m.sunK *= clamp(1.0 + 0.5 * gw, 0.6, 1.4); m.rough -= 0.08 * g_x.w; m.spec *= 1.0 + 0.6 * g_x.w; m.dn *= 0.8;
  }
  return m;
}

fn fd_arm(m0: HideM, r: vec3f, n: vec3f, fp: f32, Lr: vec3f) -> HideM {
  let ax = abs(r.x);
  if (ax < 2.0 || r.y < -1.2 || g_x.y > -0.3) { return m0; }
  let sg = select(-1.0, 1.0, r.x > 0.0);
  let p = vec3f(ax, r.y, r.z) - ${v3(WING.E)};
  let D = ${v3(FAX)}; let K = ${v3(FBACK)};
  var a = dot(p, D);
  let off = 0.16 * (1.0 - smoothstep(2.2, 3.4, a));
  var q = vec2f(-dot(p, K) + off, p.y);
  var Dm = D; var Km = K;

  let Dh = ${v3(HAX)}; let Kh = ${v3(HBACK)};
  let bend = smoothstep(0.5, -0.5, dot(p, normalize(D + Dh)));
  if (bend > 0.0) {
    a = mix(a, dot(p, Dh), bend); q.x = mix(q.x, -dot(p, Kh), bend); Dm = normalize(mix(D, Dh, bend));
    Km = normalize(mix(K, Kh, bend));
  }
  let rad = length(q);

  let edge = a + 0.2 * sin(r.y * 5.0 + r.z * 3.0) * sin(r.z * 4.0 + r.x * 2.0) + 0.25 * q.x;
  let w = smoothstep(-1.6, -0.7, edge) * sat(-g_x.y * 1.5);
  if (w <= 0.001) { return m0; }
  let an = atan2(q.x, -q.y);
  let c = fract(an / TAU + 1.0);
    let span = ${fx(A1 - A0)};
  let u = clamp((a - ${fx(A0)}) / span, 0.002, 0.998);
  let uv = vec2f(u, (${fx(GUT)} + c * ${fx(AH)}) / 512.0);

  let rr = max(rad, 0.15);
  let tq = vec2f(-q.y, q.x) / rr;
  let Bm = -Km * tq.x + vec3f(0, tq.y, 0);
  let mir = vec3f(sg, 1, 1);
  let T = Dm * mir; let Bt = Bm * mir;
  let sc = vec2f(1.0 / span, ${fx(AH / N)} / (TAU * rr));
  let gx = vec2f(dot(g_dx, T), dot(g_dx, Bt)) * sc; let gy = vec2f(dot(g_dy, T), dot(g_dy, Bt)) * sc;
  var d = fd_tap(uv, 2, gx * 0.8, gy * 0.8);
  ${
    FINGER_CHEAP
      ? ''
      : `let near = 1.0 - smoothstep(0.008, 0.02, fp);
  if (near > 0.0) {
    let ms = vec2f(span / 2.4, 2.0);
    let mt = textureSampleGrad(c_det, skinSamp, vec2f(u, c) * ms, fd_base() + 6, gx / sc * vec2f(1.0 / 2.4, 2.0 / (TAU * rr)), gy / sc * vec2f(1.0 / 2.4, 2.0 / (TAU * rr)));
    d.s += (mt.xy - 0.5) * 0.5 * near; d.cav += (mt.z - 0.6) * 0.3 * near;
  }`
  }

  let hideC = mix(lk_flank(), lk_dorsal(), 0.45) * vec3f(1.08, 0.98, 0.88);
  let under = clamp(luma(m0.alb) / max(luma(hideC), 1e-3), 0.7, 1.25);

  let base = mix(m0.alb, hideC * under * 0.95, 0.6) * mix(vec3f(1.0), vec3f(0.95, 0.93, 0.92), smoothstep(1.0, ${fx(FL)}, a));
  var Tn = T - n * dot(T, n); Tn /= max(length(Tn), 0.2);
  var Bn = Bt - n * dot(Bt, n); Bn /= max(length(Bn), 0.2);
  d.cav *= 0.75; d.pale *= 0.7; d.grit *= 0.6;
  var m = fd_shade(m0, d, base, Tn, Bn, Lr, fp, 0.75, m0.sunK * 0.9, 0.95);
  m.spec *= 0.8;
  m.dn += m0.dn * 0.6;
  m.macroOcc = m0.macroOcc; m.thin = m0.thin; m.dorsal = m0.dorsal;
  let k = w * (1.0 - 0.5 * smoothstep(${fx(FL + 0.5)}, ${fx(FL + 1.2)}, a));
  var o = m0;
  o.alb = mix(m0.alb, m.alb, k); o.dn = mix(m0.dn, m.dn, k); o.occ = mix(m0.occ, m.occ, k);
  o.rough = mix(m0.rough, m.rough, k);
  o.spec = mix(m0.spec, m.spec, k); o.crown = mix(m0.crown, m.crown, k); o.shadow = mix(m0.shadow, m.shadow, k);
  o.sunK = mix(m0.sunK, m.sunK, k);
  o.glint = mix(m0.glint, m.glint, k); o.sheen = mix(m0.sheen, m.sheen, k);
  o.rk = select(m0.rk, 0.0, k > 0.3);
  return o;
}
`;
