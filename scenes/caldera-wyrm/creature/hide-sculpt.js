import { BONES, BI } from './rig.js';
import { add, sub, mul, mad, norm, len, dot, cross, mix3, lerp, clamp, ss, noise1, keys, reject, TAU } from './m.js';

export const K_SPIKE = 17,
  K_PLATE = 18;

export const SHAPE = {
  chest: 0.75,
  withers: 0.9,
  waist: 1.0,
  hips: 0.0,
  neck: 0.85,
  folds: 1.2,
  muscle: 0.8,
  limbs: 0.6,
  legs: 1.0,
  head: 1.3,
  snout: 1.0,
  horns: 0.85,
  spines: 0.65,
  plates: 1.0,
};

export const G = (x, c, w) => {
  const t = (x - c) / w;
  return Math.exp(-t * t);
};
export const rng = (s) => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
const h3 = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const INV32 = 1 / 4294967296;
export function n3(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const xi0 = Math.imul(i, 374761393),
    xi1 = (xi0 + 374761393) | 0;
  const yj0 = Math.imul(j, 668265263),
    yj1 = (yj0 + 668265263) | 0;
  const zk0 = Math.imul(k, 1274126177),
    zk1 = (zk0 + 1274126177) | 0;
  let h;
  h = xi0 ^ yj0 ^ zk0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c000 = ((h ^ (h >>> 16)) >>> 0) * INV32;
  h = xi1 ^ yj0 ^ zk0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c100 = ((h ^ (h >>> 16)) >>> 0) * INV32;
  h = xi0 ^ yj1 ^ zk0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c010 = ((h ^ (h >>> 16)) >>> 0) * INV32;
  h = xi1 ^ yj1 ^ zk0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c110 = ((h ^ (h >>> 16)) >>> 0) * INV32;
  h = xi0 ^ yj0 ^ zk1;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c001 = ((h ^ (h >>> 16)) >>> 0) * INV32;
  h = xi1 ^ yj0 ^ zk1;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c101 = ((h ^ (h >>> 16)) >>> 0) * INV32;
  h = xi0 ^ yj1 ^ zk1;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c011 = ((h ^ (h >>> 16)) >>> 0) * INV32;
  h = xi1 ^ yj1 ^ zk1;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const c111 = ((h ^ (h >>> 16)) >>> 0) * INV32;
  const a0 = c000 + (c100 - c000) * u,
    a1 = c010 + (c110 - c010) * u,
    a = a0 + (a1 - a0) * v;
  const b0 = c001 + (c101 - c001) * u,
    b1 = c011 + (c111 - c011) * u,
    b = b0 + (b1 - b0) * v;
  return a + (b - a) * w;
}

const SZ = -8.7,
  SY = 0.62,
  SL = 1.7,
  KX = 0.1 * SHAPE.snout,
  KY = 0.1 * SHAPE.snout,
  KZ = 0.16 * SHAPE.snout,
  KD = 0.08 * SHAPE.snout;
export function headWarp(x, y, z) {
  if (z > SZ || Math.abs(x) > 3) return [x, y, z];
  const d = SZ - z,
    t = ss(0, SL, d);
  return [x * (1 - KX * t), SY + (y - SY) * (1 - KY * t) - KD * t, SZ - d * (1 + KZ * t)];
}
const f4 = (v) => v.toFixed(4);
export const SNOUT_WGSL = `fn snoutT(d: f32) -> f32 { return smoothstep(0.0, ${f4(SL)}, d); }
fn snoutUndo(p: vec3f) -> vec3f {
  if (p.z > ${f4(SZ)} || abs(p.x) > 3.0) { return p; }
  let e = ${f4(SZ)} - p.z; var d = e;
  for (var i = 0; i < 8; i++) { d = e / (1.0 + ${f4(KZ)} * snoutT(d)); }
  let t = snoutT(d);
  return vec3f(p.x / (1.0 - ${f4(KX)} * t), ${f4(SY)} + (p.y + ${f4(KD)} * t - ${f4(SY)}) / (1.0 - ${f4(KY)} * t), ${f4(SZ)} - d);
}`;

const CLS = BONES.map((b) => {
  const n = b.name;
  return /^(head|eye)/.test(n)
    ? 1
    : n === 'jaw'
      ? 2
      : n.startsWith('humerus')
        ? 3
        : n.startsWith('forearm')
          ? 4
          : /^(wrist|claw|f\d)/.test(n)
            ? 5
            : n.startsWith('thigh')
              ? 6
              : n.startsWith('shin')
                ? 7
                : /^(foot|toes)/.test(n)
                  ? 8
                  : 0;
});
const seg = (n) => {
  const b = BONES[BI[n]],
    d = sub(b.tail, b.head),
    L = len(d);
  return { a: b.head, u: mul(d, 1 / L), L };
};
const LIMB = { 3: seg('humerusR'), 4: seg('forearmR'), 6: seg('thighR'), 7: seg('shinR') };

const Z0 = -11,
  DZ = 0.2,
  NZ = 140;
function profile(P, n, cls) {
  const lo = new Float32Array(NZ).fill(9),
    hi = new Float32Array(NZ).fill(-9),
    wd = new Float32Array(NZ);
  for (let i = 0; i < n; i++) {
    if (cls[i] > 2) continue;
    const k = Math.round((P[i * 3 + 2] - Z0) / DZ);
    if (k < 0 || k >= NZ) continue;
    const x = Math.abs(P[i * 3]),
      y = P[i * 3 + 1];
    if (x < 0.35) {
      if (y < lo[k]) lo[k] = y;
      if (y > hi[k]) hi[k] = y;
    }
    if (x > wd[k]) wd[k] = x;
  }
  const fill = (A, bad) => {
    let last = -1;
    for (let k = 0; k < NZ; k++) {
      if (bad(A[k])) continue;
      if (last < 0) A.fill(A[k], 0, k);
      else for (let j = last + 1; j < k; j++) A[j] = lerp(A[last], A[k], (j - last) / (k - last));
      last = k;
    }
    A.fill(A[last], last);
  };
  fill(lo, (v) => v > 8);
  fill(hi, (v) => v < -8);
  fill(wd, (v) => v <= 0);
  const sm = (A) => {
    const o = new Float32Array(NZ);
    for (let k = 0; k < NZ; k++) {
      let s = 0,
        w = 0;
      for (let j = -3; j <= 3; j++) {
        const q = clamp(k + j, 0, NZ - 1),
          g = 4 - Math.abs(j);
        s += A[q] * g;
        w += g;
      }
      o[k] = s / w;
    }
    return o;
  };
  return { lo: sm(lo), hi: sm(hi), wd: sm(wd) };
}
const at = (A, z) => {
  const f = clamp((z - Z0) / DZ, 0, NZ - 1.001),
    k = f | 0;
  return A[k] + (A[k + 1] - A[k]) * (f - k);
};

export function measure(B, n, reuse) {
  let W, cls, limb, arm;
  if (reuse) {
    ({ W, cls, limb, arm } = reuse);
  } else {
    W = new Float32Array(n * 9);
    cls = new Uint8Array(n);
    limb = new Float32Array(n);
    arm = new Float32Array(n);
    const wt = B.weights,
      bn = B.bones;
    for (let i = 0; i < n; i++) {
      const i4 = i * 4,
        i9 = i * 9;
      let w0 = wt[i4];
      if (w0 > 0) W[i9 + CLS[bn[i4]]] += w0;
      let w1 = wt[i4 + 1];
      if (w1 > 0) W[i9 + CLS[bn[i4 + 1]]] += w1;
      let w2 = wt[i4 + 2];
      if (w2 > 0) W[i9 + CLS[bn[i4 + 2]]] += w2;
      let w3 = wt[i4 + 3];
      if (w3 > 0) W[i9 + CLS[bn[i4 + 3]]] += w3;
      let best = 0,
        bv = W[i9];
      for (let c = 1; c < 9; c++) {
        const v = W[i9 + c];
        if (v > bv) {
          bv = v;
          best = c;
        }
      }
      cls[i] = best;
      const lm = clamp(1 - W[i9] - W[i9 + 1] - W[i9 + 2]);
      limb[i] = lm;
      arm[i] = lm > 0 && W[i9 + 3] + W[i9 + 4] + W[i9 + 5] > 0.5 * lm ? 1 : 0;
    }
  }
  const pr = profile(B.pos, n, cls),
    o = { v: 0, u: 0, wd: 1, hh: 1 };
  return {
    W,
    cls,
    limb,
    arm,
    pr,
    at(x, y, z) {
      const lo = at(pr.lo, z),
        hi = at(pr.hi, z);
      o.hh = Math.max(0.1, 0.5 * (hi - lo));
      o.wd = Math.max(0.1, at(pr.wd, z));
      o.v = clamp((y - 0.5 * (lo + hi)) / o.hh, -1.2, 1.2);
      o.u = clamp(Math.abs(x) / o.wd, 0, 1.3);
      return o;
    },
  };
}

function foldField(x, y, z) {
  const ax = Math.abs(x),
    s = x < 0 ? 3.1 : 0;
  const warp = 2.2 * n3(ax * 0.8 + s, y * 0.7, z * 0.6) + 0.7 * n3(ax * 2 + s, y * 1.8, z * 1.5 + 9);
  const u = (z + 0.45 * y + 0.3 * ax + 0.25 * y * y) * 1.9 + warp + 1.2 * n3(z * 0.8, 4.0, s);
  const f = u - Math.floor(u),
    d = Math.abs(f - 0.5) * 2;
  const id = Math.floor(u + 0.5);
  const env = ss(0.35, 0.7, n3(id * 1.37 + s, y * 1.1 + ax * 0.8, 7.0));
  const wid = 8 + 14 * h3(id, 3, 1);
  const crease = Math.exp(-((1 - d) * (1 - d)) * wid);
  return (0.5 * Math.sin(Math.PI * f) * 0.6 - 1.0 * crease) * env;
}

function computeNormals(P, I, n, N = new Float32Array(n * 3), lim = n) {
  for (let t = 0; t < I.length; t += 3) {
    if (I[t] >= lim) continue;
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    N[a] += nx;
    N[a + 1] += ny;
    N[a + 2] += nz;
    N[b] += nx;
    N[b + 1] += ny;
    N[b + 2] += nz;
    N[c] += nx;
    N[c + 1] += ny;
    N[c + 2] += nz;
  }
  for (let i = 0; i < n * 3; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

function makeField(pr) {
  const S = SHAPE;
  return (x, y, z, nx, ny, nz, W, out) => {
    const sg = x < 0 ? -1 : 1,
      ax = Math.abs(x);
    let dx = 0,
      dy = 0,
      dz = 0,
      rel = 0,
      dn = 0;
    const lo = at(pr.lo, z),
      hi = at(pr.hi, z),
      cy = 0.5 * (lo + hi),
      hh = Math.max(0.1, 0.5 * (hi - lo)),
      wd = Math.max(0.1, at(pr.wd, z));
    const v = clamp((y - cy) / hh, -1.2, 1.2),
      u = clamp(ax / wd, 0, 1.3);
    const wt = W[0];
    if (wt > 0.001 && z > -8.5) {
      let tx = 0,
        ty = 0,
        tz = 0,
        tn = 0,
        tr = 0;
      const pin = ss(-3.6, -3.0, z) * ss(3.2, 2.6, z) * G(y, 0.5, 0.55) * ss(0.6, 1.1, ax);
      const free = 1 - 0.9 * pin;
      const ch = G(z, -1.7, 1.6) * S.chest,
        low = ss(0.1, -0.8, v);
      ty += 0.62 * ch * low;
      tx -= 0.28 * ch * G(v, -0.45, 0.45) * ss(0.2, 0.9, u) * free;
      tz += 0.25 * G(z, -3.1, 0.8) * G(v, -0.6, 0.45) * S.chest;
      const wi = G(z, -2.3, 1.3) * S.withers * ss(0.35, 0.9, v);
      ty += 0.25 * wi * (1 - 0.6 * ss(0.3, 0.9, u));
      tx += 0.14 * wi * G(u, 0.55, 0.35);
      ty -= 0.12 * G(z, -2.6, 1.0) * ss(0.5, 1, v) * S.chest;
      const wa = G(z, 1.1, 1.4) * S.waist;
      ty -= 0.26 * wa * low;
      tx += 0.3 * wa * G(v, -0.15, 0.7) * ss(0.2, 0.9, u);
      ty += 0.12 * G(z, 0.6, 1.2) * ss(0.4, 1, v) * S.waist;
      const hp = G(z, 2.1, 0.9) * S.hips;
      tx -= 0.16 * hp * G(v, -0.2, 0.5) * ss(0.4, 0.9, u) * free;
      const tr0 = G(z, 5.0, 2.6) * S.waist;
      tx += 0.24 * tr0 * u;
      ty += 0.16 * tr0 * ss(0, 1, v);
      const nk = ss(-8.2, -7.2, z) * ss(-2.4, -3.6, z) * S.neck;
      ty += 0.42 * nk * low * (0.8 + 0.4 * G(z, -5.2, 1.2));
      tx -= (0.06 * G(z, -6.7, 0.8) * nk * ax) / 0.9;
      ty -= 0.16 * nk * ss(0.4, 1, v);
      const ang = Math.atan2(ax / wd, v);
      const strap = ss(-7.4, -6.6, z) * ss(-3.0, -3.8, z) * S.muscle;
      const m1 =
        0.09 * G(ang, 0.75, 0.28) -
        0.07 * G(ang, 1.25, 0.16) +
        0.1 * G(ang, 1.75 + 0.12 * (z + 5), 0.3) -
        0.05 * G(ang, 2.3 + 0.1 * (z + 5), 0.18);
      tn += m1 * strap;
      tr += m1 * strap * 6;
      const tl = ss(3.0, 4.5, z) * ss(13, 9, z) * S.muscle;
      const m2 = (0.08 * G(ang, 0.8, 0.3) - 0.07 * G(ang, 1.45, 0.16) + 0.08 * G(ang, 2.0, 0.3)) * Math.min(1, hh);
      tn += m2 * tl;
      tr += m2 * tl * 7;
      tx += 0.1 * G(z, 4.2, 1.5) * G(v, 0.1, 0.6) * u * S.muscle;
      const rb = G(z, -0.6, 1.3) * G(v, -0.25, 0.35) * ss(0.5, 0.8, u) * S.muscle * free;
      if (rb > 0.01) {
        const r = Math.sin((z - 0.5 * y) * 11 + 1.5 * n3(ax, y, z));
        tn += 0.018 * r * rb;
        tr += 0.3 * r * rb;
      }
      const fz = ss(-7.6, -6.9, z) * ss(-2.4, -3.4, z) * ss(0.55, -0.1, v) * S.folds;
      const fw = fz * free;
      if (fw > 0.01) {
        const f = foldField(x, y, z);
        tn += 0.045 * f * fw;
        tr += f * fw;
      }
      if (z > 2.5) {
        const k = ss(-0.75, -0.2, v),
          k2 = lerp(1, k, ss(2.5, 5, z));
        ty *= k2;
        tn *= k;
        tx *= 0.5 + 0.5 * k;
      }
      dx += tx * wt;
      dy += ty * wt;
      dz += tz * wt;
      dn += tn * wt;
      rel += tr * wt;
    }
    const wh = W[1] + W[2];
    if (wh > 0.001 && z < -6.5) {
      const H = S.head,
        up = W[1] / wh;
      let hx = 0,
        hy = 0,
        hn = 0;
      const col = G(z, -7.25, 0.35) * ss(1.5, 1.8, y) * ss(0.7, 1.0, ax) * Math.min(1, S.horns);
      hx -= 0.12 * col;
      hy -= 0.08 * col;
      const eyeD = Math.hypot(ax - 0.6, y - 1.22, z + 8.35),
        keep = ss(0.2, 0.36, eyeD);
      const brow = G(z, -8.45, 0.38) * G(y, 1.5 - 0.25 * Math.max(0, -8.4 - z), 0.13) * ss(0.25, 0.5, ax);
      hx += 0.08 * brow * H;
      hy += 0.07 * brow * H;
      const ridge = G(ax, 0, 0.2) * ss(-8.6, -9.0, z) * ss(-10.4, -10.1, z) * ss(1.0, 1.2, y);
      hy += (0.02 + 0.03 * G(z, -10.0, 0.2)) * ridge * H;
      const can = G(ax, 0.42, 0.1) * ss(-8.7, -9.0, z) * ss(-10.2, -9.9, z) * ss(1.05, 1.25, y);
      hy += 0.02 * can * H;
      hx += 0.01 * can * H;
      const hol = G(z, -9.05, 0.32) * G(y, 1.08, 0.12) * ss(0.4, 0.55, ax);
      hn -= 0.07 * hol * H;
      const chk = G(z, -8.05, 0.4) * G(y, 0.93, 0.13) * ss(0.6, 0.8, ax);
      hx += 0.06 * chk * H;
      hn -= 0.06 * G(z, -7.85, 0.22) * G(y, 1.3, 0.14) * ss(0.7, 0.85, ax) * H;
      const jw = 1 - up;
      const ang = G(z, -8.0, 0.45) * ss(0.45, 0.1, y);
      const jy = -0.04 * ang * H,
        jx = 0.04 * ang * H * ss(0.4, 0.8, ax);
      const k = keep * wh;
      dx += (hx * up + jx * jw) * k;
      dy += (hy * up + jy * jw) * k;
      dn += hn * up * k;
      rel += (hx + hy) * 4 * up * k + hn * 8 * up * k;
    }
    for (const c of [3, 4, 6, 7]) {
      const w = W[c];
      if (w < 0.001) continue;
      const L = LIMB[c],
        q = [ax - L.a[0], y - L.a[1], z - L.a[2]],
        t = dot(q, L.u) / L.L,
        r = mad(q, L.u, -t * L.L),
        rl = len(r) || 1,
        rd = mul(r, 1 / rl);
      let g = 0,
        ln = 0;
      if (c === 3) {
        g = 0.18 * G(t, 0.5, 0.32) * (0.6 + 0.4 * ss(-0.5, 0.8, rd[1])) * ss(0.1, 0.35, t);
        ln = 0.05 * G(t, 0.6, 0.25) * G(rd[2], 0.7, 0.4);
      } else if (c === 4) {
        const fade = ss(0.85, 0.6, t);
        g = (0.28 * G(t, 0.3, 0.28) + 0.14 * G(t, 0.55, 0.22)) * fade;
        const sd = norm(cross([0, 1, 0], L.u)),
          a = Math.atan2(dot(rd, sd), rd[1]);
        ln = 0.04 * Math.cos(2 * a + 0.6) * G(t, 0.4, 0.3) * fade;
      } else if (c === 6) {
        const outer = ss(0.3, 0.9, rd[0]),
          fa = Math.abs(rd[2]);
        g = (0.1 + 0.16 * fa) * G(t, 0.6, 0.45) * (1 - 0.5 * outer * G(t, 0.2, 0.25)) * S.legs;
        ln = -0.03 * G(t, 0.55, 0.3) * G(rd[2], 0.0, 0.25) * outer * S.legs;
      } else {
        const back = ss(-0.2, 0.8, rd[2] + rd[1]);
        g = (0.22 + 0.22 * G(t, 0.35, 0.3) * (0.5 + 0.5 * back)) * S.legs;
      }
      if (c < 6) {
        g *= S.limbs;
        ln *= S.limbs;
      }
      dx += r[0] * g * w;
      dy += r[1] * g * w;
      dz += r[2] * g * w;
      dn += ln * w;
      rel += ln * 6 * w;
    }
    const stop = (1 - ss(6.0, 6.8, ax)) * ss(-4.3, -3.7, y) * (1 - W[5]) * (1 - 0.6 * W[8]);
    out[0] = (dx * sg + nx * dn) * stop;
    out[1] = (dy + ny * dn) * stop;
    out[2] = (dz + nz * dn) * stop;
    out[3] = rel * stop;
    return out;
  };
}

class Probe {
  constructor(P, N, n, ok) {
    this.P = P;
    this.N = N;
    this.c = 0.5;
    this.g = new Map();
    for (let i = 0; i < n; i++) {
      if (!ok(i)) continue;
      const k = this.key(
        Math.floor(P[i * 3] / this.c),
        Math.floor(P[i * 3 + 1] / this.c),
        Math.floor(P[i * 3 + 2] / this.c),
      );
      let a = this.g.get(k);
      if (!a) this.g.set(k, (a = []));
      a.push(i);
    }
  }
  key(i, j, k) {
    return (i + 200) * 160000 + (j + 200) * 400 + (k + 200);
  }
  hit(o, dir, rad = 0.12, max = 4) {
    const P = this.P;
    let best = -1,
      bt = -1e9;
    const seen = new Set();
    for (let t = 0; t <= max; t += this.c * 0.5) {
      const ci = Math.floor((o[0] + dir[0] * t) / this.c),
        cj = Math.floor((o[1] + dir[1] * t) / this.c),
        ck = Math.floor((o[2] + dir[2] * t) / this.c);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const k = this.key(ci + a, cj + b, ck + c);
            if (seen.has(k)) continue;
            seen.add(k);
            const L = this.g.get(k);
            if (!L) continue;
            for (const i of L) {
              const x = P[i * 3] - o[0],
                y = P[i * 3 + 1] - o[1],
                z = P[i * 3 + 2] - o[2],
                s = x * dir[0] + y * dir[1] + z * dir[2];
              if (s < 0 || s > max || s <= bt) continue;
              const e = x * x + y * y + z * z - s * s;
              if (e < rad * rad) {
                bt = s;
                best = i;
              }
            }
          }
    }
    return best < 0
      ? null
      : { i: best, p: mad(o, dir, bt), n: [this.N[best * 3], this.N[best * 3 + 1], this.N[best * 3 + 2]] };
  }
  near(o, rad, f) {
    const P = this.P,
      r = Math.ceil(rad / this.c),
      ci = Math.floor(o[0] / this.c),
      cj = Math.floor(o[1] / this.c),
      ck = Math.floor(o[2] / this.c);
    for (let a = -r; a <= r; a++)
      for (let b = -r; b <= r; b++)
        for (let c = -r; c <= r; c++) {
          const L = this.g.get(this.key(ci + a, cj + b, ck + c));
          if (!L) continue;
          for (const i of L) {
            const d = Math.hypot(P[i * 3] - o[0], P[i * 3 + 1] - o[1], P[i * 3 + 2] - o[2]);
            if (d < rad) f(i, d);
          }
        }
  }
}

class Geo {
  constructor() {
    this.parts = [];
    this.p = [];
    this.n = [];
    this.b = [];
    this.w = [];
    this.a0 = [];
    this.a1 = [];
    this.a2 = [];
    this.i = [];
    this.c = 0;
  }
  sweep(o) {
    const { rows, seg, path, rad, bw, kind } = o,
      base = this.c,
      seed = o.seed ?? 0.5;
    this.parts.push([base, o.pivot || path(o.t0 || 0)]);
    const pts = [];
    for (let i = 0; i <= rows; i++) pts.push(path(o.ease ? o.ease(i / rows) : i / rows));
    let side = o.side,
      acc = 0;
    const circ = o.circ || 1;
    for (let i = 0; i <= rows; i++) {
      const t = o.ease ? o.ease(i / rows) : i / rows;
      const d = norm(sub(pts[Math.min(rows, i + 1)], pts[Math.max(0, i - 1)]));
      if (i) acc += len(sub(pts[i], pts[i - 1]));
      side = norm(reject(side, d), side);
      const v = cross(d, side);
      const [rx, ry] = rad(t);
      const W = typeof bw === 'function' ? bw(t) : bw;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU + (o.twist ? o.twist * t : 0),
          ca = Math.cos(a),
          sa = Math.sin(a),
          m = o.mod ? o.mod(t, a, acc) : 1;
        const p = mad(mad(pts[i], side, ca * rx * m), v, sa * ry * m);
        this.p.push(p[0], p[1], p[2]);
        this.n.push(0, 0, 0);
        for (let j = 0; j < 4; j++) {
          this.b.push(W[j] ? W[j][0] : 0);
          this.w.push(W[j] ? W[j][1] : 0);
        }
        const tt = clamp((t - (o.t0 || 0)) / (1 - (o.t0 || 0)));
        this.a0.push(acc, (k / seg) * circ, lerp(o.ao ?? 0.55, 1, ss(0, 0.35, tt)), kind);
        this.a1.push(tt, o.wear ?? 0.3, seed, sa);
        this.a2.push(d[0], d[1], d[2], o.sub ?? 0);
        this.c++;
      }
    }
    const R = seg + 1;
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * R + k,
          b = a + 1,
          c = a + R,
          d = c + 1;
        this.i.push(a, b, c, b, d, c);
      }
    const P = this.p,
      N = this.n,
      i0 = this.i.length - rows * seg * 6;
    for (let q = i0; q < this.i.length; q += 3) {
      const a = this.i[q] * 3,
        b = this.i[q + 1] * 3,
        c = this.i[q + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      for (const j of [a, b, c]) {
        N[j] += nx;
        N[j + 1] += ny;
        N[j + 2] += nz;
      }
    }
    for (let i = 0; i <= rows; i++) {
      const a = (base + i * R) * 3,
        b = a + seg * 3;
      for (let j = 0; j < 3; j++) N[a + j] = N[b + j] = N[a + j] + N[b + j];
      for (let k = 0; k <= seg; k++) {
        const j = a + k * 3,
          l = Math.hypot(N[j], N[j + 1], N[j + 2]);
        if (l < 1e-12) {
          N[j] = this.a2[(j / 3) * 4];
          N[j + 1] = this.a2[(j / 3) * 4 + 1];
          N[j + 2] = this.a2[(j / 3) * 4 + 2];
        } else {
          N[j] /= l;
          N[j + 1] /= l;
          N[j + 2] /= l;
        }
      }
    }
  }
}
const bez = (a, b, c, d) => (t) => {
  const s = 1 - t,
    A = s * s * s,
    B = 3 * s * s * t,
    C = 3 * s * t * t,
    D = t * t * t;
  return [0, 1, 2].map((k) => A * a[k] + B * b[k] + C * c[k] + D * d[k]);
};
const bez3 = (a, b, c) => (t) => mix3(mix3(a, b, t), mix3(b, c, t), t);

function horn(g, path, r, o = {}) {
  let L = 0,
    q = path(0);
  for (let i = 1; i <= 16; i++) {
    const p = path(i / 16);
    L += len(sub(p, q));
    q = p;
  }
  const seed = o.seed ?? 0.3,
    flat = o.flat ?? 0.8,
    rings = o.rings ?? 1,
    pitch = o.pitch ?? Math.max(0.12, r * 0.55),
    end = o.end ?? 1;
  const rows = o.rows ?? clamp(Math.round((L / pitch) * 5), 16, 110),
    seg = o.seg ?? (r > 0.2 ? 28 : 14);
  const taper = o.taper ?? 0.85,
    flare = o.flare ?? 0.35;
  g.sweep({
    path: (t) => path(t * end),
    rows,
    seg,
    side: o.side || [1, 0, 0],
    bw: o.bw,
    kind: o.kind ?? 10,
    seed,
    wear: o.wear ?? 0.3,
    sub: o.sub ?? 1,
    t0: o.t0 ?? 0.08,
    circ: TAU * r * 0.7,
    twist: o.twist || 0,
    ao: o.ao,
    rad: (t) => {
      const u = t * end;
      let k = Math.pow(Math.max(0, 1 - u), taper) * (1 + flare * (1 - ss(0, 0.22, u)));
      if (end < 1) k *= 1 - ss(0.97, 1, t) * 0.9;
      const rr = Math.max(r * k, 0.006);
      return [rr * flat, rr];
    },
    mod: (t, a, acc) => {
      const u = t * end,
        ph =
          (acc / pitch) * (1 + 0.3 * u) +
          2.2 * noise1(acc * 1.3, seed * 90) +
          0.4 * Math.sin(a + seed * 6) +
          0.25 * Math.sin(2 * a + acc * 2);
      const f = ph - Math.floor(ph),
        id = Math.floor(ph);
      const around = 0.1 + 0.9 * ss(-0.2, 0.9, Math.cos(a - (o.keelA ?? 1.57) + (h3(id, 5, 2) - 0.5) * 2));
      const amp = rings * (1 - ss(0.35, 0.85, u)) * (0.15 + 1.1 * h3(id, 1, (seed * 100) | 0)) * around;
      const ring = 0.085 * amp * (Math.pow(f, 2.0) * (1 - ss(0.75, 1, f)) * 1.6 - 0.4);
      const keel = (o.keel ?? 0.12) * Math.pow(Math.max(0, Math.cos(a - (o.keelA ?? 1.57))), 6);
      const flute =
        (o.flute ?? 0.035) * (n3(Math.cos(a) * 2.5 + seed * 5, Math.sin(a) * 2.5, acc * 0.7) - 0.5) * 2 * (1 - 0.5 * u);
      const lump = 0.14 * (n3(Math.cos(a) * 1.3 + seed * 9, Math.sin(a) * 1.3, acc * 1.6) - 0.5);
      const tri = 0.06 * Math.cos(3 * a + seed * 5);
      const chip = -0.12 * ss(0.72, 0.85, n3(Math.cos(a) * 2 + seed * 3, Math.sin(a) * 2, acc * 3 + 40));
      const collar =
        0.1 * G(u, (o.t0 ?? 0.08) + 0.04, 0.05) * (0.6 + 0.8 * n3(Math.cos(a) * 3, Math.sin(a) * 3, seed * 20));
      return 1 + ring + keel + flute + lump + tri + chip + collar;
    },
  });
}

function spike(g, root, up, back, h, L, T, o = {}) {
  const seed = o.seed ?? 0.5,
    lean = o.lean ?? 0.55,
    hook = o.hook ?? 0.35,
    side = norm(cross(up, back)),
    bend = o.bend ?? 0;
  const a = mad(root, up, -h * 0.3 - 0.08),
    b = mad(mad(mad(root, up, h * 0.7), back, h * lean * 0.25), side, bend * h * 0.5),
    c = mad(mad(mad(root, up, h), back, h * (lean + hook)), side, bend * h);
  const end = o.end ?? 1,
    path = bez3(a, b, c),
    tp = o.taper ?? 1.0,
    sd = seed * 13;
  g.sweep({
    path: (t) => path(t * end),
    rows: o.rows ?? 12,
    seg: o.seg ?? 12,
    side,
    bw: o.bw,
    kind: K_SPIKE,
    seed,
    wear: o.wear ?? 0.4,
    sub: 0,
    t0: 0.2,
    circ: (L + T) * 1.2,
    ao: 0.6,
    rad: (t) => {
      const u = t * end;
      let k = Math.pow(Math.max(0, 1 - u), tp);
      if (end < 1) k *= 1 - 0.8 * ss(0.9, 1, t);
      const fl = 1 + 0.9 * (1 - ss(0.15, 0.45, u));
      return [Math.max(0.008, T * 0.5 * Math.pow(k, 0.85) * fl), Math.max(0.008, L * 0.5 * k * (1 + 0.4 * (fl - 1)))];
    },
    mod: (t, an) => {
      const ca = Math.cos(an),
        sa = Math.sin(an),
        edge = Math.abs(sa);
      const chip = end < 1 ? 0.25 * ss(0.8, 1, t) * (n3(ca * 2 + sd, sa * 2, 1) - 0.3) : 0;
      return (
        1 +
        0.25 * Math.pow(edge, 6) -
        0.1 * ca * ca +
        0.24 * (n3(ca * 1.5 + sd, sa * 1.5, t * 3) - 0.5) +
        0.08 * Math.sin(t * 18 + sd + 2 * ca) * (1 - t) +
        chip
      );
    },
  });
}

function plate(g, root, nrm, back, L, Wd, H, o = {}) {
  const seed = o.seed ?? 0.5,
    f = norm(reject(back, nrm)),
    side = norm(cross(nrm, f));
  const a = mad(root, nrm, -H * 0.8 - 0.06),
    c = mad(mad(root, nrm, H), f, L * (o.shift ?? 0.3));
  const b = mad(mad(root, nrm, H * 0.45), f, L * 0.1);
  const base = g.c,
    rows = 6,
    seg = 14;
  g.parts.push([base, root]);
  const R = seg + 1,
    bw = o.bw;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows,
      ctr = bez3(a, b, c)(t);
    const prof = [1, 0.97, 0.78, 0.58, 0.4, 0.22, 0.05][i];
    for (let j = 0; j <= seg; j++) {
      const an = (j / seg) * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const wob = 1 + 0.1 * (n3(ca * 1.7 + seed * 11, sa * 1.7, 3) - 0.5) * 2;
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 1.5) * Wd * 0.5 * prof * wob * (1 - 0.6 * t),
        sy = sa * L * 0.5 * Math.max(prof, 0.8 - 0.45 * t) * (i === rows ? 0.6 : 1) * wob;
      const p = mad(mad(ctr, side, sx), f, sy);
      g.p.push(...p);
      g.n.push(0, 0, 0);
      for (let q = 0; q < 4; q++) {
        g.b.push(bw[q] ? bw[q][0] : 0);
        g.w.push(bw[q] ? bw[q][1] : 0);
      }
      g.a0.push(sy + L, sx + Wd, lerp(0.5, 1, ss(0.1, 0.6, t)), K_PLATE);
      g.a1.push(clamp((t - 0.15) / 0.85), o.wear ?? 0.5, seed, sa);
      g.a2.push(f[0], f[1], f[2], 0);
      g.c++;
    }
  }
  const flip = dot(cross(f, nrm), side) < 0;
  const i0 = g.i.length;
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < seg; j++) {
      const p = base + i * R + j,
        q = p + 1,
        r = p + R,
        s = r + 1;
      if (flip) g.i.push(p, r, q, q, r, s);
      else g.i.push(p, q, r, q, s, r);
    }
  const P = g.p,
    N = g.n;
  for (let q = i0; q < g.i.length; q += 3) {
    const A = g.i[q] * 3,
      B = g.i[q + 1] * 3,
      C = g.i[q + 2] * 3;
    const ux = P[B] - P[A],
      uy = P[B + 1] - P[A + 1],
      uz = P[B + 2] - P[A + 2],
      vx = P[C] - P[A],
      vy = P[C + 1] - P[A + 1],
      vz = P[C + 2] - P[A + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (const j of [A, B, C]) {
      N[j] += nx;
      N[j + 1] += ny;
      N[j + 2] += nz;
    }
  }
  for (let i = 0; i <= rows; i++) {
    const A = (base + i * R) * 3,
      B = A + seg * 3;
    for (let j = 0; j < 3; j++) N[A + j] = N[B + j] = N[A + j] + N[B + j];
    for (let k = 0; k <= seg; k++) {
      const j = A + k * 3,
        l = Math.hypot(N[j], N[j + 1], N[j + 2]);
      if (l < 1e-12) {
        N[j] = nrm[0];
        N[j + 1] = nrm[1];
        N[j + 2] = nrm[2];
      } else {
        N[j] /= l;
        N[j + 1] /= l;
        N[j + 2] /= l;
      }
    }
  }
}

export function sculpt(B, H, M, hide) {
  const n = B.nhide,
    P0 = B.pos,
    N0 = B.nrm;
  const { W, cls, pr } = measure(B, n),
    field = makeField(pr);
  let Ns = Float32Array.from(N0.subarray(0, n * 3));
  {
    const I = B.index;
    for (let it = 0; it < 6; it++) {
      const A = Float32Array.from(Ns);
      for (let t = 0; t < I.length; t += 3) {
        if (I[t] >= n) continue;
        for (let e = 0; e < 3; e++) {
          const a = I[t + e] * 3,
            b = I[t + ((e + 1) % 3)] * 3;
          A[a] += Ns[b];
          A[a + 1] += Ns[b + 1];
          A[a + 2] += Ns[b + 2];
        }
      }
      for (let i = 0; i < n * 3; i += 3) {
        const l = Math.hypot(A[i], A[i + 1], A[i + 2]) || 1;
        A[i] /= l;
        A[i + 1] /= l;
        A[i + 2] /= l;
      }
      Ns = A;
    }
  }
  const P = new Float32Array(n * 3),
    relief = new Float32Array(n),
    o = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const j = i * 3;
    field(P0[j], P0[j + 1], P0[j + 2], Ns[j], Ns[j + 1], Ns[j + 2], W.subarray(i * 9, i * 9 + 9), o);
    const mouth = B.ch[i * 13 + 2] > 0.5 ? 0.3 : 1;
    P[j] = P0[j] + o[0] * mouth;
    P[j + 1] = P0[j + 1] + o[1] * mouth;
    P[j + 2] = P0[j + 2] + o[2] * mouth;
    relief[i] = o[3];
  }
  const g = new Geo(),
    R = rng(20261229),
    anchors = [];
  const bwOf = (i) => {
    const r = [];
    for (let k = 0; k < 4; k++) if (B.weights[i * 4 + k] > 0) r.push([B.bones[i * 4 + k], B.weights[i * 4 + k]]);
    return r;
  };
  const outer = (i) => B.ch[i * 13 + 2] < 0.3;
  const trunkP = new Probe(P, Ns, n, (i) => cls[i] <= 2 && outer(i));
  const allP = new Probe(P, Ns, n, outer);
  const HEAD = [[BI.head, 1]];
  const top = (x, z) => {
    const cy = 0.5 * (at(pr.lo, z) + at(pr.hi, z));
    return trunkP.hit([x, cy, z], [0, 1, 0], 0.1, 4);
  };
  const radial = (z, ang, sg = 1) => {
    const cy = 0.5 * (at(pr.lo, z) + at(pr.hi, z));
    return trunkP.hit([0, cy, z], norm([Math.sin(ang) * sg, Math.cos(ang), 0]), 0.1, 4);
  };
  const anchor = (p, r, lift = 0) => anchors.push([p, r, lift]);
  const HS = SHAPE.horns;
  if (HS > 0)
    for (const s of [1, -1]) {
      const m = (x, y, z) => [x * s, y, z],
        sd = s > 0 ? 0.21 : 0.67,
        asym = s > 0 ? 1 : 0.96;
      const root = m(0.6, 1.55, -7.75);
      const rel = (x, y, z) => add(root, mul([x * s, y, z], HS * asym));
      horn(
        g,
        bez(m(0.48, 1.42, -8.0), rel(0.3, 0.7, 0.4), rel(0.6, 0.85, 1.2), rel(0.7, 1.3, 2.0)),
        0.3 * Math.sqrt(HS),
        {
          bw: HEAD,
          seed: sd,
          side: [s, 0, 0],
          flat: 0.8,
          keel: 0.14,
          pitch: 0.2,
          taper: 0.8,
          flare: 0.3,
          t0: 0.14,
          twist: 0.3 * s,
          rings: 0.9,
          rows: 80,
          seg: 28,
          wear: s > 0 ? 0.35 : 0.28,
        },
      );
      anchor(m(0.78, 1.75, -7.5), 0.45, 0.05);
      const h = trunkP.hit([0, 0.85, -7.75], [s, 0, 0], 0.08, 2);
      if (h) {
        const a = mad(h.p, [s, 0, 0], -0.12),
          d = norm([0.6 * s, -0.1, 1]),
          l = 0.5 * HS;
        horn(g, bez3(a, mad(a, d, l * 0.6), add(mad(a, d, l), [0, 0.05, 0.05])), 0.12, {
          bw: bwOf(h.i),
          seed: R(),
          side: [0, 1, 0],
          flat: 0.75,
          rings: 0.4,
          pitch: 0.12,
          rows: 12,
          seg: 12,
          t0: 0.2,
          sub: 2,
          taper: 1.0,
          flare: 0.5,
        });
        anchor(h.p, 0.2);
      }
    }
  const SP = [
    [-7.0, 0.18],
    [-6.0, 0.3],
    [-4.5, 0.7],
    [-2.8, 1.15],
    [-1.4, 0.95],
    [0.3, 0.6],
    [1.8, 0.95],
    [3.5, 0.85],
    [6, 0.7],
    [9, 0.52],
    [12, 0.36],
    [14.8, 0.14],
  ];
  if (SHAPE.spines > 0) {
    let z = -6.95,
      run = 0,
      left = 0;
    while (z < 14.8) {
      if (left <= 0) {
        left = run = 2 + ((R() * 3) | 0);
      }
      const base = keys(SP, z) * SHAPE.spines,
        step = 1.1 - 0.35 * ((run - left) / run);
      left--;
      const h = base * step * (0.85 + 0.3 * R()) * (0.85 + 0.3 * noise1(z * 0.7, 5));
      const broken = R() < 0.08 && z > -5.5 && z < 10;
      const q = top((R() - 0.5) * 0.1 * Math.min(1, base * 1.5), z);
      const tail = ss(3, 8, z);
      const L = Math.max(0.18, (0.55 * h + 0.45 * base) * lerp(0.8, 1.05, tail) * (0.85 + 0.35 * R()));
      if (q) {
        const up = norm([(R() - 0.5) * 0.12, 1, 0]);
        spike(g, q.p, up, [0, 0, 1], h, L, Math.max(0.1, L * (0.42 + 0.22 * R())), {
          bw: bwOf(q.i),
          seed: R(),
          lean: 0.4 + 0.35 * R() + 0.3 * tail,
          hook: 0.15 + 0.3 * R(),
          bend: (R() - 0.5) * 0.15,
          taper: 0.7 + 0.6 * R(),
          end: broken ? 0.5 + 0.25 * R() : 1,
          wear: R(),
          rows: h > 0.6 ? 16 : 10,
          seg: h > 0.6 ? 14 : 10,
        });
        anchor(q.p, L * 0.7, 0.12 * h);
      }
      z += Math.max(L, base * 0.6) * (0.9 + 0.5 * R() + (left === 0 ? 0.3 * R() : 0));
    }
    for (const s of [1, -1]) {
      let zz = 1.2 + R() * 0.3;
      while (zz < 12) {
        const base = keys(SP, zz) * SHAPE.spines,
          h = base * (0.32 + 0.25 * R()) * ss(0.8, 2.5, zz);
        const q = radial(zz, lerp(0.45, 0.75, ss(2, 8, zz)) + (R() - 0.5) * 0.12, s);
        if (q && h > 0.08 && R() > 0.3) {
          const L = Math.max(0.2, h * 1.6);
          spike(g, q.p, norm(add(q.n, [0, 0.6, 0])), [0, 0, 1], h, L, Math.max(0.09, L * 0.5), {
            bw: bwOf(q.i),
            seed: R(),
            lean: 0.6 + 0.4 * R(),
            hook: 0.2,
            taper: 0.9,
            wear: R(),
            rows: 8,
            seg: 10,
          });
          anchor(q.p, L * 0.6, 0.1 * h);
        }
        zz += Math.max(0.35, base * (0.9 + 0.7 * R()));
      }
    }
    for (const s of [1, -1])
      for (let j = 0; j < 5; j++) {
        const zz = 12.2 + j * 0.55 + (R() - 0.5) * 0.1,
          q = radial(zz, 1.45, s);
        if (!q) continue;
        const h = [0.2, 0.32, 0.4, 0.34, 0.22][j] * SHAPE.spines * (0.8 + 0.4 * R());
        spike(g, q.p, norm([s, 0.35, 0]), [0, 0, 1], h, 0.55, 0.12, {
          bw: bwOf(q.i),
          seed: R(),
          lean: 0.8 + 0.3 * R(),
          hook: 0.3,
          rows: 10,
          seg: 10,
        });
      }
  }
  if (SHAPE.plates > 0) {
    const rowsA = [[1.1, 0.8, 3.2, 10.0]];
    rowsA.forEach(([ang, sc, za, zb], r) => {
      for (const s of [1, -1]) {
        let z = za + r * 0.2 + R() * 0.2;
        while (z < zb) {
          const girth = clamp(at(pr.wd, z) / 1.6, 0.3, 1.1),
            edge = ss(za, za + 1.2, z) * ss(zb, zb - 1.5, z);
          const L = 0.62 * sc * (0.55 + 0.6 * girth) * (0.75 + 0.5 * R()) * (0.5 + 0.5 * edge);
          const drop = 0.4 + 0.4 * (noise1(z * 0.8 + r * 5, s + 3) - 0.5);
          if (R() > drop) {
            const q = radial(z, ang + (R() - 0.5) * 0.14, s);
            if (q) {
              const nn = norm(add(q.n, [Math.sin(ang) * s, Math.cos(ang), 0]));
              plate(
                g,
                q.p,
                nn,
                norm([(R() - 0.5) * 0.3, 0, 1]),
                L,
                L * (0.6 + 0.2 * R()),
                L * (0.22 + 0.14 * R()) * SHAPE.plates,
                { bw: bwOf(q.i), seed: R(), wear: R() },
              );
              anchor(q.p, L * 0.55);
            }
          }
          z += L * (1.0 + 0.5 * R());
        }
      }
    });
    for (const s of [1, -1]) {
      const F = LIMB[4],
        Hm = LIMB[3],
        mir = (p) => [p[0] * s, p[1], p[2]];
      const out = norm(sub(Hm.u, F.u));
      const e = allP.hit(mir(F.a), mir(out), 0.12, 1.5);
      if (e) {
        const a = mad(e.p, mir(out), -0.15),
          d = mir(norm(add(add(out, [0, 0.3, 0]), mul(Hm.u, 0.6))));
        horn(g, bez3(a, mad(a, d, 0.4), add(mad(a, d, 0.65), [0, 0.1, 0])), 0.15, {
          bw: bwOf(e.i),
          seed: R(),
          side: [0, 1, 0],
          flat: 0.7,
          rings: 0.6,
          rows: 16,
          seg: 12,
          t0: 0.15,
          sub: 2,
        });
        anchor(e.p, 0.3);
      }
      for (let j = 0; j < 4; j++) {
        const t = 0.15 + j * 0.12,
          c = mir(mad(F.a, F.u, t * F.L)),
          d = mir(norm([0, 1, 0.15]));
        const q = allP.hit(c, d, 0.1, 1.5);
        if (!q) continue;
        const L = 0.42 - j * 0.035;
        plate(g, q.p, q.n, mir(F.u), L, L * 0.7, L * 0.2, { bw: bwOf(q.i), seed: R(), wear: R() });
        anchor(q.p, L * 0.5);
      }
      const Sh = LIMB[7];
      for (let j = 0; j < 3; j++) {
        const t = 0.2 + j * 0.2,
          c = mir(mad(Sh.a, Sh.u, t * Sh.L)),
          d = mir(norm([0.8, 0, -0.6]));
        const q = allP.hit(c, d, 0.1, 1.5);
        if (!q) continue;
        const L = 0.36 - j * 0.04;
        plate(g, q.p, q.n, mir(Sh.u), L, L * 0.75, L * 0.2, { bw: bwOf(q.i), seed: R(), wear: R() });
      }
    }
  }
  const occ = new Float32Array(n).fill(1),
    lift = new Float32Array(n);
  for (const [p, r, l] of anchors)
    allP.near(p, r * 1.5, (i, d) => {
      const v = 0.72 + 0.28 * ss(r * 0.5, r * 1.5, d);
      if (v < occ[i]) occ[i] = v;
      if (l > 0) {
        const q = l * (1 - ss(r * 0.2, r * 1.4, d));
        if (q > lift[i]) lift[i] = q;
      }
    });
  for (let i = 0; i < n; i++) if (lift[i] > 0) for (let k = 0; k < 3; k++) P[i * 3 + k] += Ns[i * 3 + k] * lift[i];
  const warp = (A, cnt) => {
    for (let i = 0; i < cnt * 3; i += 3) {
      if (A[i + 2] > -6.6 || Math.abs(A[i]) > 3) continue;
      const q = headWarp(A[i], A[i + 1], A[i + 2]);
      A[i] = q[0];
      A[i + 1] = q[1];
      A[i + 2] = q[2];
    }
  };
  warp(P, n);
  g.parts.forEach(([b, pv], j) => {
    const end = j + 1 < g.parts.length ? g.parts[j + 1][0] : g.c;
    if (pv[2] > -6.6 || Math.abs(pv[0]) > 3) return;
    const q = headWarp(...pv),
      k = 1;
    for (let i = b * 3; i < end * 3; i += 3) for (let c = 0; c < 3; c++) g.p[i + c] = q[c] + (g.p[i + c] - pv[c]) * k;
  });
  const N1 = computeNormals(P, B.index, n);
  const src = hide.bake.A.src;
  for (let j = 0; j < H.count; j++) {
    const i = src[j];
    if (i >= n) continue;
    let nx = H.nrm[j * 3] + N1[i * 3] - N0[i * 3],
      ny = H.nrm[j * 3 + 1] + N1[i * 3 + 1] - N0[i * 3 + 1],
      nz = H.nrm[j * 3 + 2] + N1[i * 3 + 2] - N0[i * 3 + 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    H.nrm[j * 3] = nx / l;
    H.nrm[j * 3 + 1] = ny / l;
    H.nrm[j * 3 + 2] = nz / l;
    H.pos[j * 3] = P[i * 3];
    H.pos[j * 3 + 1] = P[i * 3 + 1];
    H.pos[j * 3 + 2] = P[i * 3 + 2];
    H.attr0[j * 4 + 2] *= occ[i];
    H.attr2[j * 4 + 1] = clamp(H.attr2[j * 4 + 1] * 0.8 + relief[i] * 0.8, -1, 1);
  }
  const na = B.count - n,
    drop = (k) => (k === 10 && HS > 0) || (k === 14 && SHAPE.spines > 0);
  for (let j = 0; j < na; j++) {
    const k = B.kind[n + j];
    if (k === 12 || k === 13) M.pos.set(headWarp(M.pos[j * 3], M.pos[j * 3 + 1], M.pos[j * 3 + 2]), j * 3);
  }
  const total = M.count + g.c,
    O = { count: total };
  for (const [k, w, arr] of [
    ['pos', 3, g.p],
    ['nrm', 3, g.n],
    ['bones', 4, g.b],
    ['weights', 4, g.w],
    ['soft', 2, null],
    ['attr0', 4, g.a0],
    ['attr1', 4, g.a1],
    ['attr2', 4, g.a2],
  ]) {
    O[k] = new M[k].constructor(total * w);
    O[k].set(M[k]);
    if (arr) O[k].set(arr, M.count * w);
  }
  const idx = [];
  for (let t = 0; t < M.index.length; t += 3) {
    const a = M.index[t];
    if (a < na && drop(B.kind[n + a])) continue;
    idx.push(a, M.index[t + 1], M.index[t + 2]);
  }
  for (const i of g.i) idx.push(i + M.count);
  O.index = Uint32Array.from(idx);
  return { M: O };
}
