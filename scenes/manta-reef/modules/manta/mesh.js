import { FORM, WRAP } from './body-form.js';
import {
  HALF,
  DW,
  ZF,
  MOUTH_HALF,
  zOf,
  leadingZ,
  trailingZ,
  bodyHeights,
  headWeight,
  smooth,
  mix,
  clamp,
} from './shape.js';

export const PART = { BODY: 0, MOUTH: 1, CEPH: 2, EYE: 3, DORSAL: 4, PELVIC: 5, TAIL: 6 };

export const TEX = { x0: -1.85, x1: 1.85, z0: -1.05, z1: 0.85 };
export const texUV = (x, z) => [(x - TEX.x0) / (TEX.x1 - TEX.x0), (TEX.z1 - z) / (TEX.z1 - TEX.z0)];

export class Geo {
  constructor() {
    this.v = [];
    this.i = [];
    this.n = 0;
  }
  vert(p, uv, col, ext) {
    this.v.push(
      p[0],
      p[1],
      p[2],
      0,
      1,
      0,
      uv[0],
      uv[1],
      col[0],
      col[1],
      col[2],
      col[3],
      ext[0],
      ext[1],
      ext[2],
      ext[3],
    );
    return this.n++;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
  normals() {
    const v = this.v,
      F = 16;
    const key = new Map();
    const rep = new Int32Array(this.n);
    for (let k = 0; k < this.n; k++) {
      const side =
        v[k * F + 8] === 0 || v[k * F + 8] === 5 ? (v[k * F + 10] > 0.5 ? 1 : v[k * F + 10] < 0.5 ? -1 : 0) : 0;
      if (v[k * F + 8] === PART.CEPH) {
        rep[k] = k;
        continue;
      }
      const kk =
        (((Math.round(v[k * F] * 4e3) + 8192) * 16384 + Math.round(v[k * F + 2] * 4e3) + 11000) * 2048 +
          Math.round(v[k * F + 1] * 4e3) +
          1024) *
          24 +
        v[k * F + 8] * 3 +
        side +
        1;
      const r = key.get(kk);
      if (r === undefined) {
        key.set(kk, k);
        rep[k] = k;
      } else rep[k] = r;
    }
    const acc = new Float64Array(this.n * 3);
    for (let t = 0; t < this.i.length; t += 3) {
      const a = this.i[t] * F,
        b = this.i[t + 1] * F,
        c = this.i[t + 2] * F;
      const e1x = v[b] - v[a],
        e1y = v[b + 1] - v[a + 1],
        e1z = v[b + 2] - v[a + 2];
      const e2x = v[c] - v[a],
        e2y = v[c + 1] - v[a + 1],
        e2z = v[c + 2] - v[a + 2];
      const nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x;
      for (let q = 0; q < 3; q++) {
        const r = rep[this.i[t + q]] * 3;
        acc[r] += nx;
        acc[r + 1] += ny;
        acc[r + 2] += nz;
      }
    }
    for (let k = 0; k < this.n; k++) {
      const r = rep[k] * 3;
      const l = Math.hypot(acc[r], acc[r + 1], acc[r + 2]) || 1;
      v[k * F + 3] = acc[r] / l;
      v[k * F + 4] = acc[r + 1] / l;
      v[k * F + 5] = acc[r + 2] / l;
    }
  }
}

function stations(n, x0, x1, density) {
  const M = 4000;
  const acc = [0];
  for (let i = 1; i <= M; i++) acc.push(acc[i - 1] + density(x0 + ((i - 0.5) / M) * (x1 - x0)));
  const out = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const target = (k / n) * acc[M];
    while (j < M - 1 && acc[j + 1] < target) j++;
    const f = (target - acc[j]) / Math.max(1e-12, acc[j + 1] - acc[j]);
    out.push(x0 + ((j + clamp(f, 0, 1)) / M) * (x1 - x0));
  }
  out[n] = x1;
  return out;
}

const MW = MOUTH_HALF * FORM.mouthW;
export const mouthOpen = (x) => 1 - smooth(MW - 0.08, MW, Math.abs(x));

export const GILLS = (() => {
  const X = [0.08, 0.106, 0.132, 0.159, 0.185],
    Yi = [0.053, 0.047, 0.041, 0.035, 0.029],
    L = [0.095, 0.103, 0.102, 0.092, 0.073];
  return X.map((x0, i) => {
    const a = ((7 + 3 * i) * Math.PI) / 180;
    const xi = Yi[i] * DW,
      zi = zOf(x0) + 0.01,
      len = L[i] * 0.95 * DW;
    return [xi, zi, xi + Math.cos(a) * len, zi - Math.sin(a) * len];
  });
})();

const NSURF = 40;
const NCAP = 40;
export const MOUTH = { gap: FORM.mouth };

const NVENT = 48;
function ventSamples(zA, zB) {
  const out = [];
  for (let k = 0; k <= NVENT; k++) {
    const t = k / NVENT;
    out.push(mix(zA, zB, mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.6)));
  }
  return out;
}

function sectionLoop(x) {
  const ax = Math.abs(x);
  const le = leadingZ(x),
    te = trailingZ(x);
  const chord = le - te;
  const hw = headWeight(x);
  const mo = mouthOpen(ax) * hw;
  const mx = clamp(ax / MW, 0, 1);
  const oval = Math.sqrt(Math.max(0, 1 - Math.pow(mx, 2.2)));
  const uF = mix(0.06, 0.12, hw);
  const surf = (u, sgn) => {
    const h = bodyHeights(x, le - chord * u);
    return [le - chord * u, sgn > 0 ? h.top : -h.bot];
  };
  const cs = (k) => uF + (1 - uF) * (0.5 - 0.5 * Math.cos(Math.PI * k));
  const dors = [],
    vent = [];
  for (let j = 0; j <= NSURF; j++) {
    const p = surf(cs(1 - j / NSURF), 1);
    dors.push([p[0], p[1], 0, 1]);
  }
  for (const z of ventSamples(le - chord * uF, te)) vent.push([z, -bodyHeights(x, z).bot, 0, 0]);
  const closed = [];
  for (let k = 0; k <= NCAP; k++) {
    const a = (k / NCAP) * Math.PI + 0.25 * hw * Math.sin(((2 * k) / NCAP) * Math.PI);
    const ca = Math.cos(a);
    const p = surf(uF * ca * ca, ca >= 0 ? 1 : -1);
    closed.push([p[0], p[1], 0]);
  }
  const yT = dors[NSURF][1],
    yB = vent[0][1];
  const hh = (yT - yB) * 0.5;
  const g = Math.max(0.004, MOUTH.gap * oval);
  const yc = FORM.mouthY - FORM.arch * mx * mx;
  const dep = FORM.mouthDepth * Math.pow(Math.max(0, 1 - mx * mx), 0.8);
  const push = 0.012 * (1 - mx * mx) * hw;
  const gs = (v, m, w) => Math.exp(-(((v - m) / w) ** 2));
  const cap = [];
  for (let k = 1; k < NCAP; k++) {
    const t = k / NCAP;
    let [z, y] = closed[k];
    const dy = y - yc,
      e = Math.abs(dy) / g;
    const slit = 1 - smooth(g * 0.4, g * 1.2 + 0.008, Math.abs(dy));
    const lips = gs(Math.abs(dy) - g, 0.016, 0.014);
    const jaw = smooth(-g, g + 0.02, -dy) * (1 - smooth(0.55, 1.0, t));
    const w = Math.min(1, oval * 1.6),
      wj = 1 - smooth(MW * 0.4, MW + 0.02, ax);
    z -= dep * slit;
    z += w * 0.002 * lips - wj * FORM.jawBack * jaw + push * Math.sin(Math.PI * t) ** 2;
    y -= wj * FORM.jaw * jaw;
    const inside = clamp(0.5 + (g + 0.008 - Math.abs(dy)) / 0.04, 0, 1) * smooth(0.25, 0.8, oval);
    const ck = smooth(0.22, 0.32, ax) * (1 - smooth(0.46, 0.62, ax));
    const wr = WRAP * smooth(0.42, 0.7, ax) * (1 - 0.6 * smooth(0.9, 1.5, ax));
    const edge = 1 - smooth(mix(0.34 + 1.4 * wr, 0.36, ck), mix(0.58 + wr, 0.5, ck), t);
    const top = mix(edge, smooth(g + 0.008, g + 0.033, dy), FORM.face * w * (1 - ck));
    cap.push([z, y, inside, top]);
  }
  return [...dors, ...cap, ...vent];
}

export function buildBody(g, NS = 120) {
  const half = stations(
    NS,
    0,
    HALF,
    (x) =>
      1 +
      3.0 * Math.exp(-(((x - 0.4) / 0.07) ** 2)) +
      1.5 * Math.exp(-(((x - MOUTH_HALF) / 0.03) ** 2)) +
      1.2 * Math.exp(-(((x - 0.2) / 0.1) ** 2)) +
      2.5 * smooth(1.55, 1.8, x),
  );
  const xs = [];
  for (let i = NS; i >= 1; i--) xs.push(-half[i]);
  for (let i = 0; i <= NS; i++) xs.push(half[i]);
  const rows = [];
  let L = 0;
  for (const x of xs) {
    const loop = sectionLoop(x);
    L = loop.length;
    const row = [];
    const le = leadingZ(x),
      te = trailingZ(x);
    for (let k = 0; k < L; k++) {
      const [z, y, inside, top] = loop[k];
      const h = bodyHeights(x, clamp(z, te, le));
      row.push(g.vert([x, y, z], texUV(x, z), [PART.BODY, 1, top, inside], [0, 0, 0, h.top + h.bot]));
    }
    rows.push(row);
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let k = 0; k < L - 1; k++) {
      const k2 = k + 1;
      const a = rows[i][k],
        b = rows[i + 1][k],
        c = rows[i + 1][k2],
        d = rows[i][k2];
      g.quad(a, d, c, b);
    }
  }
  for (const [ri, sgn] of [
    [0, -1],
    [rows.length - 1, 1],
  ]) {
    const r = rows[ri];
    let cz = 0;
    for (const k of r) cz += g.v[k * 16 + 2];
    cz /= L;
    const x = xs[ri];
    const c = g.vert([x + sgn * 0.012, 0, cz - 0.006], texUV(x, cz), [PART.BODY, 1, 0.5, 0], [0, 0, 0, 0]);
    for (let k = 0; k < L; k++) {
      const a = r[k],
        b = r[(k + 1) % L];
      if (sgn > 0) g.tri(a, b, c);
      else g.tri(b, a, c);
    }
  }
  return { xs, rows };
}

export function bodyTopY(x, z) {
  const h = bodyHeights(x, z);
  return h.mid + h.top;
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function gridSurface(g, ni, nj, fn, wrapJ) {
  const base = g.n,
    ibase = g.i.length;
  const J = wrapJ ? nj : nj + 1;
  const ctrs = [];
  for (let i = 0; i <= ni; i++)
    for (let j = 0; j < J; j++) {
      const r = fn(i / ni, j / nj);
      g.vert(r.p, r.uv, r.col, r.ext);
      ctrs.push(r.ctr);
    }
  for (let i = 0; i < ni; i++)
    for (let j = 0; j < nj; j++) {
      const j2 = wrapJ ? (j + 1) % nj : j + 1;
      const a = base + i * J + j,
        b = base + (i + 1) * J + j,
        c = base + (i + 1) * J + j2,
        d = base + i * J + j2;
      g.quad(a, b, c, d);
    }
  const P = (k) => [g.v[k * 16], g.v[k * 16 + 1], g.v[k * 16 + 2]];
  for (let t = ibase; t < g.i.length; t += 6) {
    let merit = 0;
    for (let q = 0; q < 6; q += 3) {
      const a = P(g.i[t + q]),
        b = P(g.i[t + q + 1]),
        c = P(g.i[t + q + 2]);
      const n = cross3(sub3(b, a), sub3(c, a));
      const fc = mul3(add3(add3(a, b), c), 1 / 3);
      merit += dot3(n, sub3(fc, ctrs[g.i[t + q] - base]));
    }
    if (merit < 0)
      for (let q = 0; q < 6; q += 3) {
        const tmp = g.i[t + q + 1];
        g.i[t + q + 1] = g.i[t + q + 2];
        g.i[t + q + 2] = tmp;
      }
  }
  return base;
}

function ellipsoid(g, c, r, col, ext, nu = 28, nv = 18) {
  gridSurface(
    g,
    nv,
    nu,
    (v, u) => {
      const th = v * Math.PI,
        ph = u * Math.PI * 2;
      const p = [
        c[0] + Math.sin(th) * Math.cos(ph) * r[0],
        c[1] + Math.cos(th) * r[1],
        c[2] + Math.sin(th) * Math.sin(ph) * r[2],
      ];
      return { p, uv: [u, v], col, ext, ctr: c };
    },
    true,
  );
}

export const CEPH = { len: 0.35, x: 0.292, y: -0.004, z: ZF + 0.02, embed: 0.12 };
export function buildCephalic(g, side) {
  const NI = 56,
    NJ = 44;
  const loop = [];
  const tt = (j) => {
    const b = j / NJ;
    return b + 0.35 * (0.5 - 0.5 * Math.cos(Math.PI * b) - b);
  };
  for (let j = 0; j <= NJ; j++) loop.push([tt(j), j === 0 || j === NJ ? 0 : 1]);
  for (let j = NJ - 1; j > 0; j--) loop.push([tt(j), -1]);
  const J = loop.length,
    base = g.n;
  for (let i = 0; i <= NI; i++) {
    const a = i / NI,
      s = a + 0.6 * (1 - Math.pow(1 - a, 1.4) - a);
    for (const [t, fc] of loop)
      g.vert([side * CEPH.x, CEPH.y, CEPH.z + s * 0.3], [s, t], [PART.CEPH, 1, 0, fc], [s, t, i === NI ? 0 : fc, side]);
  }
  for (let i = 0; i < NI; i++)
    for (let j = 0; j < J; j++) {
      const a = base + i * J + j,
        b = base + i * J + ((j + 1) % J);
      g.quad(a, a + J, b + J, b);
    }
}

export const EYE = { r: 0.0065 * DW, X: 0.03 };
function headSideX(X) {
  let lo = 0.08 * DW,
    hi = 0.2 * DW;
  for (let i = 0; i < 40; i++) {
    const m = 0.5 * (lo + hi);
    if ((ZF - leadingZ(m)) / DW < X) lo = m;
    else hi = m;
  }
  return lo;
}
export function buildEyes(g) {
  const z = zOf(EYE.X);
  const xs = headSideX(EYE.X);
  for (const side of [1, -1]) {
    const x = side * (xs - EYE.r * 0.55);
    ellipsoid(g, [x, 0.022, z], [EYE.r * 0.8, EYE.r, EYE.r * 1.05], [PART.EYE, 1, side, 0], [0, 0, 0, 0]);
  }
}

export const TAIL = { len: 0.44 * DW, z0: zOf(0.425), y0: 0.004 };
const tailZ = (s) => TAIL.z0 - s * (TAIL.len + 0.02 * DW);
function tailRadii(s) {
  const u = Math.min(1, s / FORM.tail),
    k = Math.pow(1 - u, 1.1) * (0.72 + 0.28 * Math.exp(-u * 10)),
    tip = 0.0018 * (1 - u ** 6);
  return [0.0043 * DW * k + tip, 0.0048 * DW * k + tip];
}

export function buildTail(g) {
  gridSurface(
    g,
    64,
    12,
    (s, u) => {
      const z = tailZ(s),
        [rw, rh] = tailRadii(s);
      const a = u * Math.PI * 2;
      return {
        p: [Math.cos(a) * rw, TAIL.y0 + Math.sin(a) * rh, z],
        uv: [s, u],
        col: [PART.TAIL, 1, Math.sin(a) > 0 ? 1 : 0, s],
        ext: [s, u, 0, 1],
        ctr: [0, TAIL.y0, z],
      };
    },
    true,
  );
}

export function buildTailStrip(g, N = 96) {
  const base = g.n;
  for (let i = 0; i <= N; i++) {
    const s = i / N,
      [rw, rh] = tailRadii(s);
    for (const side of [-1, 1]) g.vert([0, TAIL.y0, tailZ(s)], [s, side], [PART.TAIL, 1, 0, s], [s, rw, rh, 0]);
    if (i < N) {
      const a = base + 2 * i;
      g.quad(a, a + 1, a + 3, a + 2);
    }
  }
}

export function buildDorsal(g) {
  const zlen = 0.07 * DW,
    H = 0.032 * DW;
  const zb = zOf(0.372);
  gridSurface(
    g,
    28,
    20,
    (u, vv) => {
      const up = vv < 0.5;
      const v = up ? vv * 2 : (1 - vv) * 2;
      const rise = Math.pow(Math.sin(0.5 * Math.PI * Math.min(1, u / 0.68)), 1.3);
      const fall = Math.pow(Math.max(0, Math.cos(0.5 * Math.PI * clamp((u - 0.68) / 0.32, 0, 1))), 1.5);
      const hgt = H * rise * fall;
      const zbase = zb - u * zlen;
      const ybase = Math.max(bodyTopY(0, Math.max(zbase, trailingZ(0) + 0.01)), TAIL.y0 + 0.008) - 0.02;
      const z = zbase - v * hgt * 0.7;
      const y = ybase + v * (hgt + 0.02);
      const along = Math.sqrt(Math.max(0, Math.sin(Math.PI * u)));
      const th =
        (0.016 * Math.pow(1 - v, 1.6) * along + 0.003 * Math.sqrt(Math.max(0, 1 - v * v)) * along + 0.0005) *
        (up ? 1 : -1);
      return { p: [th, y, z], uv: [u, v], col: [PART.DORSAL, 1, 1, v], ext: [0, 0, 0, 0.004], ctr: [0, y, z] };
    },
    true,
  );
}

export function buildPelvic(g) {
  for (const side of [1, -1]) {
    gridSurface(
      g,
      24,
      20,
      (u, vv) => {
        const top = vv < 0.5;
        const v = top ? vv * 2 : (1 - vv) * 2;
        const th0 = mix(-0.9, 2.75, u);
        const cx = 0.014 * DW,
          cz = zOf(0.4);
        const rx = 0.03 * DW,
          rz = 0.058 * DW;
        const ex = Math.sin(th0) * (th0 < 0 ? 0.012 * DW : rx),
          ez = -Math.cos(th0) * rz;
        const x = cx + v * ex,
          z = cz + v * ez;
        const prof = Math.sqrt(Math.max(0, 1 - v * v));
        const th = (0.007 * prof + 0.0003) * (top ? 1 : -1);
        const yc = -0.004 * v;
        return {
          p: [side * x, yc + th, z],
          uv: [u, v],
          col: [PART.PELVIC, 1, top ? 1 : 0, u],
          ext: [0, 0, 0, 0.004],
          ctr: [side * x, yc, z],
        };
      },
      true,
    );
  }
}

export function bakeVentralAO(g, rows) {
  const v = g.v;
  const NX = 200,
    NZ = 128;
  const x0 = -HALF,
    x1 = HALF,
    z0 = TEX.z0,
    z1 = TEX.z1;
  const cx = (x1 - x0) / (NX - 1),
    cz = (z1 - z0) / (NZ - 1);
  const B = new Float32Array(NX * NZ).fill(-1);
  const LE = new Float32Array(NX),
    TE = new Float32Array(NX);
  for (let i = 0; i < NX; i++) {
    const x = x0 + i * cx;
    LE[i] = leadingZ(x);
    TE[i] = trailingZ(x);
    for (let j = Math.max(0, Math.ceil((TE[i] - z0) / cz)); j < NZ && z0 + j * cz <= LE[i]; j++)
      B[j * NX + i] = bodyHeights(x, z0 + j * cz).bot;
  }
  const ND = 10,
    STEPS = [0.015, 0.03, 0.05, 0.08, 0.12, 0.17, 0.24, 0.33, 0.45];
  const NS = STEPS.length,
    OFF = new Int32Array(ND * NS),
    DX = [],
    DZ = [];
  const PAD = 40,
    PW = NX + 2 * PAD,
    HP = new Float32Array(PW * (NZ + 2 * PAD)).fill(-1);
  for (let j = 0; j < NZ; j++) HP.set(B.subarray(j * NX, j * NX + NX), (j + PAD) * PW + PAD);
  for (let d = 0; d < ND; d++) {
    const a = (d / ND) * Math.PI * 2;
    DX.push(Math.cos(a));
    DZ.push(Math.sin(a));
    for (let q = 0; q < NS; q++)
      OFF[d * NS + q] = Math.round((DZ[d] * STEPS[q]) / cz) * PW + Math.round((DX[d] * STEPS[q]) / cx);
  }
  const A = new Float32Array(NX * NZ).fill(-1);
  const cell = (i, j) => {
    const k = j * NX + i;
    if (A[k] >= 0) return A[k];
    const h0 = B[k],
      kp = (j + PAD) * PW + i + PAD;
    const nb = (ok, o) => (ok && B[k + o] >= 0 ? B[k + o] : h0);
    const gx = (nb(i < NX - 1, 1) - nb(i > 0, -1)) / (2 * cx),
      gz = (nb(j < NZ - 1, NX) - nb(j > 0, -NX)) / (2 * cz);
    const lim = Math.max(1, Math.sqrt(gx * gx + gz * gz) / 3.2);
    let occ = 0,
      cav = 0,
      cw = 0;
    for (let d = 0; d < ND; d++) {
      const tan = (gx * DX[d] + gz * DZ[d]) / lim;
      let hz = 0;
      for (let q = 0; q < NS; q++) {
        const o = OFF[d * NS + q],
          h = HP[kp + o];
        if (h < 0) continue;
        const r = STEPS[q],
          sl = (h - h0) / r - tan;
        if (sl > hz) hz = sl;
        if (q >= 2 && q <= 6) {
          const hb = HP[kp - o];
          if (hb >= 0) {
            cav += (h + hb - 2 * h0) / (2 * r);
            cw += 1;
          }
        }
      }
      occ += (hz * hz) / (1 + hz * hz);
    }
    cav = cw > 0 ? cav / cw : 0;
    const z = z0 + j * cz;
    const edgeFade = smooth(0.0, 0.05, Math.min(LE[i] - z, z - TE[i]));
    return (A[k] = 1 - (occ / ND) * edgeFade);
  };
  const HZ4 = new Float32Array(NX * NZ * 4).fill(-1),
    FAR = [0.03, 0.06, 0.1, 0.15, 0.22, 0.3, 0.4, 0.55, 0.7];
  const hor = (i, j) => {
    const k = j * NX + i;
    if (HZ4[k * 4] >= 0) return k * 4;
    const h0 = B[k],
      z = z0 + j * cz,
      fade = smooth(0.0, 0.06, Math.min(LE[i] - z, z - TE[i]));
    for (let d = 0; d < 4; d++) {
      let m = 0;
      for (const r of FAR)
        for (const o of [-0.35, 0, 0.35]) {
          const an = (d * Math.PI) / 2 + o,
            a = i + Math.round((Math.cos(an) * r) / cx),
            b = j + Math.round((Math.sin(an) * r) / cz);
          if (a < 0 || b < 0 || a >= NX || b >= NZ || B[b * NX + a] < 0) continue;
          m = Math.max(m, (B[b * NX + a] - h0) / r);
        }
      HZ4[k * 4 + d] = (m / Math.sqrt(1 + m * m)) * fade;
    }
    return k * 4;
  };
  const pk = (a, b) => Math.round(clamp(a, 0, 1) * 1023) * 1024 + Math.round(clamp(b, 0, 1) * 1023);
  for (const row of rows) {
    const xr = v[row[0] * 16],
      le = leadingZ(xr),
      Y = Math.abs(xr) / DW;
    const root = 0.12 * Math.exp(-(((Y - 0.08) / 0.018) ** 2));
    for (const k of row) {
      const o = k * 16;
      if (v[o + 8] !== PART.BODY || v[o + 10] > 0.3) continue;
      const x = v[o],
        z = v[o + 2];
      const fi = clamp((x - x0) / cx, 0, NX - 1.001),
        fj = clamp((z - z0) / cz, 0, NZ - 1.001);
      const i = Math.floor(fi),
        j = Math.floor(fj),
        u = fi - i,
        w = fj - j;
      let sum = 0,
        ws = 0;
      for (let q = 0; q < 4; q++) {
        const a = i + (q & 1),
          b = j + (q >> 1);
        if (B[b * NX + a] < 0) continue;
        const wt = (q & 1 ? u : 1 - u) * (q >> 1 ? w : 1 - w) + 1e-4;
        sum += cell(a, b) * wt;
        ws += wt;
      }
      let ao = ws > 0 ? mix(1, sum / ws, smooth(0.3, 0.7, -v[o + 4])) : 1;
      if (Math.abs(x) < 1.4) {
        const H = [0, 0, 0, 0];
        let hw = 0;
        for (let q = 0; q < 4; q++) {
          const a = i + (q & 1),
            b = j + (q >> 1);
          if (B[b * NX + a] < 0) continue;
          const wt = (q & 1 ? u : 1 - u) * (q >> 1 ? w : 1 - w) + 1e-4,
            h = hor(a, b);
          for (let d = 0; d < 4; d++) H[d] += HZ4[h + d] * wt;
          hw += wt;
        }
        if (hw > 0) {
          const k4 = (smooth(0.3, 0.7, -v[o + 4]) * (1 - smooth(1.1, 1.4, Math.abs(x)))) / hw;
          v[o + 13] = pk(H[0] * k4, H[1] * k4);
          v[o + 14] = pk(H[2] * k4, H[3] * k4);
        }
      }
      if (root > 0.002) ao *= 1 - root * (1 - smooth(0.0, 0.05, (le - z) / DW));
      v[o + 9] *= clamp(ao, 0.35, 1);
    }
  }
}
