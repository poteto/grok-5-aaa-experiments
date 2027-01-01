import { BONES, BI, WING } from './rig.js';
import { NX, pre } from './skel.js';
import {
  add,
  sub,
  mul,
  mad,
  norm,
  len,
  dist,
  dot,
  cross,
  mix3,
  lerp,
  clamp,
  ss,
  noise1,
  qrot,
  qmul,
  qBetween,
  qAlign,
  qslerp,
  qn,
  reject,
} from './m.js';
import { catmull } from './mesh.js';
import { applySecondary, NSOFT } from './secondary.js';
import { hashGatherInputs } from '../fast/creature/gather-cache.js';

export const GATHER = {
  curves: [
    [
      [-1.3, 0.4, 1.9],
      [-2.5, 0.3, 3.85],
      [-3.3, -0.2, 5.05],
      [-4.4, -0.95, 5.6],
      [-6.3, -1.75, 5.65],
      [-8.3, -2.3, 5.3],
      [-9.9, -2.6, 4.75],
    ],
    [
      [-1.45, 0.52, 1.8],
      [-2.8, 0.45, 3.55],
      [-3.85, -0.02, 4.6],
      [-5.15, -0.75, 5.1],
      [-7.1, -1.55, 5.12],
      [-9.1, -2.12, 4.8],
      [-10.5, -2.45, 4.35],
    ],
    [
      [-1.6, 0.64, 1.65],
      [-3.1, 0.6, 3.1],
      [-4.45, 0.18, 3.95],
      [-5.95, -0.52, 4.4],
      [-7.9, -1.3, 4.42],
      [-9.7, -1.95, 4.1],
    ],
    [
      [-1.75, 0.76, 1.5],
      [-3.4, 0.75, 2.7],
      [-4.9, 0.38, 3.4],
      [-6.5, -0.3, 3.8],
      [-8.2, -1.05, 3.88],
      [-9.2, -1.5, 3.78],
    ],
  ],
  length: [1.12, 1.12, 1.15, 1.2],
  clear: 0.65,
  stack: 0.15,
  hug: 0.75,
  girth: [1.05, 1.05, 1.05, 1.0],
  drop: [0.18, 0.32, 0.28],
  bulge: [0.45, 0.58, 0.52],
  fold: 0.22,
  scallop: [0.04, 0.055, 0.05],
  curtain: 0.65,
  sway: 1.0,
};

const NS = 64;
const NU = 24,
  NV = 52;
const IU = 30,
  IV = 48;
const TAU = Math.PI * 2;

const getQ = (X, b) => [X[b * 8], X[b * 8 + 1], X[b * 8 + 2], X[b * 8 + 3]];
const at = (X, b, p) => {
  const r = qrot(getQ(X, b), pre(X, b, p)),
    j = b * 8;
  return [r[0] + X[j + 4], r[1] + X[j + 5], r[2] + X[j + 6]];
};
const head = (X, b) => at(X, b, BONES[b].head),
  tail = (X, b) => at(X, b, BONES[b].tail);
const G = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

function resample(pts, n, total) {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + dist(pts[i], pts[i - 1]));
  const T = total || c[c.length - 1],
    out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const d = (T * i) / n;
    while (k < c.length - 2 && c[k + 1] < d) k++;
    out.push(mix3(pts[k], pts[k + 1], (d - c[k]) / Math.max(1e-9, c[k + 1] - c[k])));
  }
  return out;
}
const arc = (pts) => {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i], pts[i - 1]);
  return l;
};

function rigCurve(J, smooth) {
  const L = [dist(J[0], J[1]), dist(J[1], J[2]), dist(J[2], J[3])],
    T = L[0] + L[1] + L[2];
  const d = [0, 1, 2].map((i) => mul(sub(J[i + 1], J[i]), 1 / L[i]));
  const tg = [d[0], norm(add(d[0], d[1])), norm(add(d[1], d[2])), norm(mad(d[2], sub(d[2], d[1]), 0.5))];
  const out = [];
  for (let i = 0; i <= NS; i++) {
    let s = (T * i) / NS,
      k = 0;
    while (k < 2 && s > L[k]) {
      s -= L[k];
      k++;
    }
    const u = s / L[k],
      a = J[k],
      b = J[k + 1],
      lin = mix3(a, b, u);
    if (smooth <= 0) {
      out.push(lin);
      continue;
    }
    const u2 = u * u,
      u3 = u2 * u,
      h00 = 2 * u3 - 3 * u2 + 1,
      h10 = u3 - 2 * u2 + u,
      h01 = -2 * u3 + 3 * u2,
      h11 = u3 - u2,
      l = L[k];
    const p = [0, 1, 2].map((c) => h00 * a[c] + h10 * l * tg[k][c] + h01 * b[c] + h11 * l * tg[k + 1][c]);
    out.push(mix3(lin, p, smooth));
  }
  return out;
}

function hash(i, j, s) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967296) * 2 - 1;
}
function n2(x, y, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
}

function sampleCurve(C, s, o) {
  const x = clamp(s) * NS,
    i = Math.min(NS - 1, x | 0),
    f = x - i,
    a = i * 3;
  o[0] = C[a] + (C[a + 3] - C[a]) * f;
  o[1] = C[a + 1] + (C[a + 4] - C[a + 1]) * f;
  o[2] = C[a + 2] + (C[a + 5] - C[a + 2]) * f;
  return o;
}
const flat = (pts) => {
  const F = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => F.set(p, i * 3));
  return F;
};

export function createGather(A, mem, skin, spars, preGather) {
  if (!A.lands || !mem?.panels) return null;
  const t0 = performance.now();
  const X0 = new Float32Array(NX),
    ch0 = new Float32Array(64),
    soft0 = new Float32Array(NSOFT);
  const tRef = A.restT + 0.6;
  const pose = (t, X, ch) => {
    A.sample(t, X, ch);
    applySecondary(A, {}, t, X, ch, soft0);
  };
  const tg0 = performance.now();
  pose(tRef, X0, ch0);
  const tgPose = performance.now();
  if (ch0[3] < 0.99) return null;
  let sparMesh = null,
    sparOff = 0,
    sFirst = -1;
  for (const m of skin.meshes) {
    for (let i = 0; i + spars.count <= m.count; i++) {
      if (
        m.attr0[i * 4 + 3] === 20 &&
        m.pos[i * 3] === spars.pos[0] &&
        m.pos[i * 3 + 1] === spars.pos[1] &&
        m.pos[i * 3 + 2] === spars.pos[2] &&
        m.pos[(i + spars.count - 1) * 3] === spars.pos[(spars.count - 1) * 3]
      ) {
        sparMesh = m;
        sFirst = i;
        break;
      }
    }
    if (sparMesh) break;
    sparOff += m.count;
  }
  const RING = 13,
    NR = 73,
    PER = 4 * RING * NR + 15 * 17;
  const sparOK = !!sparMesh && spars.count === PER * 2;
  if (!sparOK) return null;
  const frameOf = (X, si) => {
    const q = getQ(X, BI.spine),
      f = qrot(q, [0, 0, -1]),
      F = norm([f[0], 0, f[2]], [0, 0, -1]);
    const R = [-F[2], 0, F[0]],
      O = si ? R : mul(R, -1);
    return { F, O, U: [0, 1, 0] };
  };
  const toW = (fr, v) => [fr.F[0] * v[0] + fr.O[0] * v[1], v[2], fr.F[2] * v[0] + fr.O[2] * v[1]];
  const toL = (fr, v) => [v[0] * fr.F[0] + v[2] * fr.F[2], v[0] * fr.O[0] + v[2] * fr.O[2], v[1]];
  const coarse = new Float32Array(mem.count * 8);
  const tgC0 = performance.now();
  mem.solve(X0, ch0, coarse, A.gridG, 0);
  const tgC1 = performance.now();
  const body = skin.meshes[0];
  const armMask = new Uint8Array(BONES.length);
  for (const s of ['L', 'R']) for (const n of ['humerus', 'forearm', 'wrist', 'claw']) armMask[BI[n + s]] = 1;
  const bMats = new Float32Array(BONES.length * 12);
  for (let b = 0; b < BONES.length; b++) {
    const j = b * 8,
      x = X0[j],
      y = X0[j + 1],
      z = X0[j + 2],
      w = X0[j + 3],
      s = BONES.length * 8 + b * 12,
      m = b * 12;
    const r0 = 1 - 2 * (y * y + z * z),
      r1 = 2 * (x * y - z * w),
      r2 = 2 * (x * z + y * w);
    const r3 = 2 * (x * y + z * w),
      r4 = 1 - 2 * (x * x + z * z),
      r5 = 2 * (y * z - x * w);
    const r6 = 2 * (x * z - y * w),
      r7 = 2 * (y * z + x * w),
      r8 = 1 - 2 * (x * x + y * y);
    for (let c = 0; c < 4; c++) {
      const a = X0[s + c],
        bb = X0[s + 4 + c],
        d = X0[s + 8 + c];
      bMats[m + c] = r0 * a + r1 * bb + r2 * d;
      bMats[m + 4 + c] = r3 * a + r4 * bb + r5 * d;
      bMats[m + 8 + c] = r6 * a + r7 * bb + r8 * d;
    }
    bMats[m + 3] += X0[j + 4];
    bMats[m + 7] += X0[j + 5];
    bMats[m + 11] += X0[j + 6];
  }
  const bPos = body.pos,
    bWt = body.weights,
    bBn = body.bones;
  const bodyPtsX = new Float32Array((body.count >> 2) + 1),
    bodyPtsY = new Float32Array((body.count >> 2) + 1),
    bodyPtsZ = new Float32Array((body.count >> 2) + 1);
  let nBodyPts = 0;
  for (let i = 0; i < body.count; i += 4) {
    const i3 = i * 3,
      z = bPos[i3 + 2];
    if (z < -3.5 || z > 12) continue;
    const x = bPos[i3],
      y = bPos[i3 + 1],
      i4 = i * 4;
    let aw = 0,
      qx = 0,
      qy = 0,
      qz = 0,
      tot = 0;
    for (let k = 0; k < 4; k++) {
      const w = bWt[i4 + k];
      if (w <= 0) continue;
      const b = bBn[i4 + k];
      if (armMask[b]) aw += w;
      const m = b * 12;
      qx += (bMats[m] * x + bMats[m + 1] * y + bMats[m + 2] * z + bMats[m + 3]) * w;
      qy += (bMats[m + 4] * x + bMats[m + 5] * y + bMats[m + 6] * z + bMats[m + 7]) * w;
      qz += (bMats[m + 8] * x + bMats[m + 9] * y + bMats[m + 10] * z + bMats[m + 11]) * w;
      tot += w;
    }
    if (tot > 0 && aw / tot <= 0.5) {
      bodyPtsX[nBodyPts] = qx / tot;
      bodyPtsY[nBodyPts] = qy / tot;
      bodyPtsZ[nBodyPts] = qz / tot;
      nBodyPts++;
    }
  }
  const sides = [0, 1].map((si) => {
    const s = si ? 'R' : 'L',
      k = si ? 1 : -1;
    const ids = [1, 2, 3, 4].map((f) => ['a', 'b', 'c'].map((c) => BI[`f${f}${c}${s}`]));
    const joints = (X, f) => [head(X, ids[f][0]), head(X, ids[f][1]), head(X, ids[f][2]), tail(X, ids[f][2])];
    const fr = frameOf(X0, si),
      W = head(X0, ids[0][0]);
    const HF = 0.4,
      nf = 40,
      nu = 24,
      f0 = -14,
      u0 = -1,
      field = new Float32Array(nf * nu).fill(-9);
    const fx0 = fr.F[0],
      fz0 = fr.F[2],
      ox0 = fr.O[0],
      oz0 = fr.O[2],
      wx = W[0],
      wy = W[1],
      wz = W[2];
    for (let pi = 0; pi < nBodyPts; pi++) {
      const dx = bodyPtsX[pi] - wx,
        dy = bodyPtsY[pi] - wy,
        dz = bodyPtsZ[pi] - wz;
      const lf = dx * fx0 + dz * fz0,
        lo = dx * ox0 + dz * oz0;
      const a = Math.floor((lf - f0) / HF),
        b = Math.floor((dy - u0) / HF);
      if (a >= 0 && a < nf && b >= 0 && b < nu && lo > field[a * nu + b]) field[a * nu + b] = lo;
    }
    let F2 = field.slice();
    for (let a = 0; a < nf; a++)
      for (let b = 0; b < nu; b++) {
        let m = -9;
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++) {
            const x = a + i,
              y = b + j;
            if (x >= 0 && x < nf && y >= 0 && y < nu)
              m = Math.max(m, field[x * nu + y] - 0.25 * (Math.abs(i) + Math.abs(j)));
          }
        F2[a * nu + b] = Math.max(m, -4);
      }
    for (let it = 0; it < 2; it++) {
      const T = F2.slice();
      for (let a = 1; a < nf - 1; a++)
        for (let b = 1; b < nu - 1; b++) {
          const c = a * nu + b;
          T[c] = Math.max(F2[c] - 0.1, (F2[c] * 2 + F2[c - 1] + F2[c + 1] + F2[c - nu] + F2[c + nu]) / 6);
        }
      F2 = T;
    }
    const flank = (f, u) => {
      const x = clamp((f - f0) / HF - 0.5, 0, nf - 1.001),
        y = clamp((u - u0) / HF - 0.5, 0, nu - 1.001),
        a = x | 0,
        b = y | 0,
        fx = x - a,
        fy = y - b,
        c = a * nu + b;
      return lerp(lerp(F2[c], F2[c + nu], fx), lerp(F2[c + 1], F2[c + nu + 1], fx), fy);
    };
    const ref = [0, 1, 2, 3].map((f) => rigCurve(joints(X0, f), 1).map((p) => toL(fr, sub(p, W))));
    const tgt = [0, 1, 2, 3].map((f) => {
      const bind = [WING.W, ...WING.F[f]],
        want = arc(bind) * (1 + 0.14 * [1, 1, 0.9, 0.7][f]) * GATHER.length[f];
      let ctl = [[0, 0, 0], ...GATHER.curves[f].map((p) => p.slice())];
      for (let it = 0; it < 4; it++) {
        const l = arc(catmull(ctl, 160)),
          e = Math.min(0, want - l);
        ctl = ctl.map((p, i) => {
          const w = ss(3, ctl.length - 1, i);
          return [p[0] - e * w, p[1], p[2]];
        });
      }
      let C = resample(catmull(ctl, 240), NS);
      const want1 = GATHER.clear + GATHER.stack * f;
      let push = C.map((p, i) => {
        const d = flank(p[0], p[2]) + want1 - p[1];
        return (d > 0 ? d : Math.max(d, -0.6) * GATHER.hug) * ss(0.12, 0.4, i / NS);
      });
      const raw = push.slice();
      for (let it = 0; it < 30; it++) {
        const T = push.slice();
        for (let i = 1; i < NS; i++) T[i] = (push[i - 1] + push[i] * 2 + push[i + 1]) / 4;
        T[NS] = T[NS - 1];
        push = T;
      }
      for (let it = 0; it < 12; it++) {
        for (let i = 0; i <= NS; i++) if (raw[i] > 0) push[i] = Math.max(push[i], raw[i]);
        for (let i = 1; i < NS; i++) push[i] = (push[i - 1] + push[i] * 2 + push[i + 1]) / 4;
      }
      C = C.map((p, i) => [p[0], p[1] + push[i], p[2]]);
      return C;
    });
    for (let f = 1; f < 4; f++) {
      const push = tgt[f].map((p, i) => {
        let m = 0;
        for (let j = Math.max(0, i - 8); j <= Math.min(NS, i + 8); j++) {
          const q = tgt[f - 1][j];
          const d = Math.hypot(q[0] - p[0], q[2] - p[2]);
          if (d < 1.2) m = Math.max(m, q[1] + 0.18 - p[1]);
        }
        return m * ss(0.05, 0.2, i / NS);
      });
      for (let it = 0; it < 6; it++)
        for (let i = 1; i < NS; i++) push[i] = (push[i - 1] + push[i] * 2 + push[i + 1]) / 4 + 0.002 * (push[i] > 0);
      tgt[f] = tgt[f].map((p, i) => [p[0], p[1] + push[i], p[2]]);
    }
    const off = tgt.map((C, f) => C.map((p, i) => sub(p, ref[f][i])));
    const hipB = BI['thigh' + s];
    return {
      si,
      k,
      s,
      ids,
      joints,
      fr,
      W,
      ref,
      tgt,
      off,
      flank,
      F2,
      hipB,
      hip0: toL(fr, sub(head(X0, hipB), W)),
      refDir: ref.map((C) => norm(C[NS])),
      cur: [0, 1, 2, 3].map(() => new Float32Array((NS + 1) * 3)),
      panels: [],
    };
  });
  let count = mem.count;
  const index = Array.from(mem.index);
  const stats = [];
  let hb = mem.panels.reduce((m, p) => Math.max(m, p.base + p.n), 0);
  const HEM = 4;
  for (const P of mem.panels) {
    if (P.kind > 1) continue;
    const hem0 = hb;
    hb += (P.nu + 1) * 3;
    const nu = P.kind ? IU : NU,
      nv = P.kind ? IV : NV,
      n = (nu + 1) * (nv + 1);
    const D = { P, si: P.si, pid: P.pid, kind: P.kind, nu, nv, n, base: count, hem0, hem: count + n };
    count += n + (nu + 1) * HEM;
    D.map = new Float32Array(n * 3);
    D.mi = new Int32Array(n);
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const q = j * (nu + 1) + i,
          x = (i / nu) * P.nu,
          y = (j / nv) * P.nv,
          a = Math.min(P.nu - 1, x | 0),
          b = Math.min(P.nv - 1, y | 0),
          fx = x - a,
          fy = y - b;
        const c = P.base + b * (P.nu + 1) + a;
        D.mi[q] = c;
        D.map[q * 3] = fx;
        D.map[q * 3 + 1] = fy;
        const st = [];
        for (let e = 0; e < 8; e++) {
          const S = mem.stat,
            r = (P.nu + 1) * 8;
          st.push(lerp(lerp(S[c * 8 + e], S[c * 8 + 8 + e], fx), lerp(S[c * 8 + r + e], S[c * 8 + r + 8 + e], fx), fy));
        }
        stats.push(...st);
        if (i < nu && j < nv) {
          const A_ = D.base + q,
            B_ = A_ + 1,
            C_ = A_ + nu + 1,
            D_ = C_ + 1;
          if (P.si) index.push(A_, B_, C_, B_, D_, C_);
          else index.push(A_, C_, B_, B_, C_, D_);
        }
      }
    const solid = new Set();
    for (let e = 0; e < mem.index.length; e += 3) {
      const v = mem.index[e];
      if (v >= hem0 && v < hem0 + (P.nu + 1) * 3) solid.add(((v - hem0) / 3) | 0);
    }
    for (let i = 0; i <= nu; i++) {
      for (let r = 0; r < HEM; r++) {
        const src = ((nv - 1) * (nu + 1) + i) * 8 + (D.base - mem.count) * 8;
        const st = stats.slice(src, src + 8);
        st[6] = -1;
        stats.push(...st);
      }
      if (i < nu && solid.has(Math.min(P.nu - 1, Math.floor((i / nu) * P.nu))))
        for (let r = 0; r < HEM - 1; r++) {
          const a = D.hem + i * HEM + r;
          index.push(a, a + HEM, a + 1, a + 1, a + HEM, a + HEM + 1);
        }
    }
    sides[P.si].panels.push(D);
  }
  const stat = new Float32Array(count * 8);
  stat.set(mem.stat);
  stat.set(stats, mem.count * 8);
  let msDrape = 0,
    msCloth = 0,
    msOff = 0,
    msAO = 0,
    gatherHit = false;
  const curvesBySide = sides.map((S) => S.tgt.map(flat));
  const tDrape0 = performance.now();
  for (let si = 0; si < sides.length; si++) {
    const S = sides[si],
      C = curvesBySide[si],
      seed = S.si * 17 + 3;
    for (const D of S.panels) {
      const { nu, nv, n } = D,
        W1 = nu + 1;
      D.sa = new Float32Array(n);
      D.sb = new Float32Array(n);
      D.pos = new Float32Array(n * 3);
      D.off = new Float32Array(n * 3);
      D.cav = new Float32Array(n);
      D.hang = new Float32Array(n);
      D.rowW = new Float32Array(nv + 1);
      if (D.kind === 0) {
        const f = D.pid;
        for (let j = 0; j <= nv; j++)
          for (let i = 0; i <= nu; i++) {
            const u = i / nu,
              v = j / nv,
              sc = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.5) * GATHER.scallop[f] * (0.85 + 0.3 * u);
            const s = v - sc * v * v * v * v;
            D.sa[j * W1 + i] = s;
            D.sb[j * W1 + i] = s;
          }
        drapePanel(S, D, C, seed + f * 7);
      } else drapeInner(S, D, C, seed + 40);
    }
  }
  msDrape = performance.now() - tDrape0;
  const sig = preGather ? hashGatherInputs(sides, curvesBySide) : null;
  if (preGather && sig && preGather.h1 === sig.h1 && preGather.h2 === sig.h2 && preGather.totV === sig.totV) {
    gatherHit = true;
    const tOff0 = performance.now();
    let op = 0,
      oc = 0;
    for (let si = 0; si < sides.length; si++) {
      const S = sides[si],
        C = curvesBySide[si];
      for (const D of S.panels) {
        D.pos.set(preGather.posAll.subarray(op, op + D.pos.length));
        op += D.pos.length;
        D.cav.set(preGather.cavAll.subarray(oc, oc + D.cav.length));
        oc += D.cav.length;
        bakeOffsets(S, D, C);
      }
    }
    msOff = performance.now() - tOff0;
  } else {
    for (let si = 0; si < sides.length; si++) {
      const S = sides[si],
        C = curvesBySide[si];
      for (const D of S.panels) {
        const tB = performance.now();
        solveCloth(S, D);
        const tC = performance.now();
        msCloth += tC - tB;
        bakeOffsets(S, D, C);
        msOff += performance.now() - tC;
      }
      const tD = performance.now();
      bakeAO(S, C);
      msAO += performance.now() - tD;
    }
  }
  const tgSway0 = performance.now();
  function rowFrame(D, C, j, out) {
    const W1 = D.nu + 1,
      a = [0, 0, 0],
      b = [0, 0, 0],
      a2 = [0, 0, 0],
      b2 = [0, 0, 0];
    const s = D.sa[j * W1],
      s2 = s > 0.98 ? s - 0.02 : s + 0.02,
      sg = s > 0.98 ? -1 : 1;
    const fa = D.kind ? 3 : D.pid,
      fb = D.kind ? 3 : D.pid + 1;
    sampleCurve(C[fa], s, a);
    sampleCurve(C[fb], s, b);
    sampleCurve(C[fa], s2, a2);
    sampleCurve(C[fb], s2, b2);
    const t = norm(mul(add(sub(a2, a), sub(b2, b)), sg));
    return { a, b, t };
  }
  function sec(pts, x) {
    const m = pts.length - 1,
      y = clamp(x) * m,
      k = Math.min(m - 1, y | 0),
      u = y - k;
    const a = pts[Math.max(0, k - 1)],
      b = pts[k],
      c = pts[k + 1],
      d = pts[Math.min(m, k + 2)];
    return [0, 1].map(
      (j) =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * u +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
    );
  }
  function ridge(x) {
    const f = x - Math.floor(x);
    return 1 - Math.pow(Math.abs(2 * f - 1), 2.2);
  }
  function drapePanel(S, D, C, seed) {
    const { nu, nv, pid } = D,
      W1 = nu + 1;
    const A_ = [0, 0, 0],
      B_ = [0, 0, 0];
    const down = [0, 0, -1],
      outw = [0, 1, 0],
      sh = S.si ? 0 : 0.04;
    for (let j = 0; j <= nv; j++) {
      const vv = j / nv,
        v = vv - sh,
        { a, b, t } = rowFrame(D, C, j);
      const ch = sub(b, a),
        w = Math.max(len(ch), 1e-3);
      D.rowW[j] = w;
      const c = norm(ch, down);
      let nrm = norm(cross(t, c), outw);
      if (dot(nrm, outw) < 0) nrm = mul(nrm, -1);
      const g = reject(down, t),
        gl = len(g),
        gd = norm(g, c);
      const env = ss(0.05, 0.25, vv) * (1 - 0.35 * ss(0.85, 1.0, vv));
      const excess = Math.max(0, D.P.w0[Math.round(vv * D.P.nv)] - w),
        cap = clamp(excess / 1.5) * env * Math.min(1, 0.35 + w / 0.8);
      const sw = 0.5 + 0.5 * Math.sin((v * [1.1, 1.3, 1.0][pid] + [0.1, 0.55, 0.3][pid]) * TAU);
      const depth = GATHER.bulge[pid] * (0.8 + 0.35 * sw) * cap,
        sag = GATHER.drop[pid] * (0.6 + 0.6 * sw) * cap * (0.5 + 0.5 * gl);
      const uc = [0.5, 0.42, 0.55][pid] + [0.1, 0.16, -0.14][pid] * (v - 0.5) * 2 + 0.06 * Math.sin(v * 5 + pid * 2);
      const fa =
        GATHER.fold *
        [0.5, 1.0, 0.8][pid] *
        cap *
        ss(0.2, 0.45, v) *
        (1 - ss(0.8, 1.0, v)) *
        (0.7 + 0.3 * Math.sin(v * 7 + pid));
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          q = j * W1 + i;
        sampleCurve(C[pid], D.sa[q], A_);
        sampleCurve(C[pid + 1], D.sb[q], B_);
        const bell = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.7);
        const d = (u - uc) / 0.17,
          r = Math.exp(-d * d) * Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.7);
        const d2 = (u - (uc + 0.3 - 0.1 * Math.sin(v * 6))) / 0.13,
          r2 = pid === 1 ? 0.6 * Math.exp(-d2 * d2) * ss(0.4, 0.6, v) * Math.sin(Math.PI * u) : 0;
        const o = -depth * bell + fa * (r + r2),
          h = sag * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 1.2))), 1.0);
        D.pos.set(mad(mad(mix3(A_, B_, u), nrm, o), gd, h), q * 3);
        D.hang[q] = bell * cap;
      }
    }
  }
  function drapeInner(S, D, C, seed) {
    const { nu, nv } = D,
      W1 = nu + 1;
    const down = [0, 0, -1],
      outw = [0, 1, 0];
    const coarseAt = (q) => toL(S.fr, sub(coarseSample(D, q, coarse, [0, 0, 0]), S.W));
    D.att = new Float32Array(D.n);
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        D.sa[j * W1 + i] = j / nv;
        D.sb[j * W1 + i] = j / nv;
      }
    for (let j = 0; j <= nv; j++) {
      const v = j / nv,
        { a, t } = rowFrame(D, C, j);
      const gd = norm(add(mul(down, 0.7), mul(reject(down, t), 0.6)), down);
      const nrm = norm(reject(outw, t), outw);
      const x1 = clamp((v - 0.2) / 0.85),
        par = Math.pow(Math.sin(Math.PI * x1), 0.8);
      const env = ss(0.18, 0.36, v) * (1 - 0.6 * ss(0.88, 1.0, v));
      const depth = GATHER.curtain * (0.35 + 0.65 * par * (0.85 + 0.25 * Math.sin(v * 9))) * env;
      const pts = [
        [0, 0],
        [depth * 0.3, -0.14 * env],
        [depth * 0.7, -0.1 * env],
        [depth, -0.1 * env],
        [depth * 0.97, -0.24 * env],
        [depth * 0.55, -0.36 * env],
        [0.1 * depth, -0.5 * env],
      ];
      const inner = mad(mad(a, gd, 0.1 * depth), nrm, -0.5 * env);
      const pk = 0.55;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          q = j * W1 + i,
          c0 = coarseAt(q),
          r = 1 - u;
        let p,
          hg = 0;
        if (r <= pk) {
          const x = r / pk;
          let [al, o] = sec(pts, x);
          const y = x / 0.5,
            d = (y - (0.3 + 0.3 * par)) / 0.2;
          o += 0.12 * Math.exp(-d * d) * Math.sin(Math.PI * clamp(y)) * env * par;
          p = mad(mad(a, gd, al), nrm, o);
          hg = clamp(al / 0.8);
        } else {
          const z = (r - pk) / (1 - pk);
          p = mix3(inner, c0, z);
          const e = Math.sin(Math.PI * z) * env;
          p = mad(p, down, 0.25 * e);
          p = mad(p, nrm, 0.15 * (ridge(z * 2 + v) - 0.5) * e);
        }
        const keep = Math.max((1 - ss(0.0, 0.12, v)) * ss(0, 0.12, r), ss(0.8, 1, r));
        D.att[q] = keep;
        D.pos.set(p, q * 3);
        D.hang[q] = hg * (1 - keep);
      }
    }
  }
  function coarseSample(D, q, M, o) {
    const c = D.mi[q] * 8,
      r = (D.P.nu + 1) * 8,
      fx = D.map[q * 3],
      fy = D.map[q * 3 + 1];
    for (let e = 0; e < 3; e++) {
      const a = M[c + e] + (M[c + 8 + e] - M[c + e]) * fx,
        b = M[c + r + e] + (M[c + r + 8 + e] - M[c + r + e]) * fx;
      o[e] = a + (b - a) * fy;
    }
    return o;
  }
  function solveCloth(S, D) {
    const { nu, nv, n } = D,
      W1 = nu + 1,
      X = D.pos,
      X0_ = X.slice(),
      V = new Float32Array(n * 3),
      Xp = new Float32Array(n * 3);
    const free = new Uint8Array(n),
      hasAtt = !!D.att;
    if (hasAtt) {
      const att = D.att;
      for (let q = 0; q < n; q++) free[q] = att[q] > 0.5 ? 0 : 1;
    } else {
      for (let j = 1; j <= nv; j++) {
        const r = j * W1;
        for (let i = 1; i < nu; i++) free[r + i] = 1;
      }
    }
    const maxE = n * 5;
    const eA = new Int32Array(maxE),
      eB = new Int32Array(maxE);
    const eL = new Float64Array(maxE),
      eWa = new Float32Array(maxE),
      eWb = new Float32Array(maxE);
    const eDenP = new Float64Array(maxE),
      eDenN = new Float64Array(maxE);
    const dt = 1 / 240,
      invDt = 240,
      inv = 240 * 240;
    let ne = 0;
    const link = (a, b, k, s = 1) => {
      const wa = free[a],
        wb = free[b],
        ws = wa + wb;
      if (ws === 0) return;
      const a3 = a * 3,
        b3 = b * 3;
      const dx = X[a3] - X[b3],
        dy = X[a3 + 1] - X[b3 + 1],
        dz = X[a3 + 2] - X[b3 + 2];
      eA[ne] = a3;
      eB[ne] = b3;
      eL[ne] = Math.sqrt(dx * dx + dy * dy + dz * dz) * s;
      eWa[ne] = wa;
      eWb[ne] = wb;
      eDenP[ne] = ws + k * inv;
      eDenN[ne] = ws + (k === 0 ? 3e-4 : k) * inv;
      ne++;
    };
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const q = j * W1 + i;
        if (i < nu) link(q, q + 1, 0);
        if (j < nv) link(q, q + W1, 0, 1.01);
        if (i < nu && j < nv) link(q, q + W1 + 1, 2e-4);
        if (i < nu - 1) link(q, q + 2, 4e-3);
        if (j < nv - 1) link(q, q + 2 * W1, 4e-3);
      }
    const fOff = new Int32Array(n),
      fChk = new Uint8Array(n);
    let nf = 0;
    const flThr = nv * 0.25;
    for (let q = 0; q < n; q++)
      if (free[q]) {
        fOff[nf] = q * 3;
        fChk[nf] = !hasAtt && q / W1 > flThr ? 1 : 0;
        nf++;
      }
    const F2 = S.F2,
      gravDt = 9.81 * dt;
    for (let it = 0; it < 90; it++) {
      Xp.set(X);
      for (let k = 0; k < nf; k++) {
        const o = fOff[k];
        const vx = V[o] * 0.9,
          vy = V[o + 1] * 0.9,
          vz = (V[o + 2] - gravDt) * 0.9;
        V[o] = vx;
        V[o + 1] = vy;
        V[o + 2] = vz;
        X[o] += vx * dt;
        X[o + 1] += vy * dt;
        X[o + 2] += vz * dt;
      }
      for (let e = 0; e < ne; e++) {
        const a3 = eA[e],
          b3 = eB[e];
        const dx = X[b3] - X[a3],
          dy = X[b3 + 1] - X[a3 + 1],
          dz = X[b3 + 2] - X[a3 + 2];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l < 1e-6) continue;
        const C_ = l - eL[e];
        const dl = -C_ / (C_ < 0 ? eDenN[e] : eDenP[e]) / l;
        const wa = eWa[e],
          wb = eWb[e];
        if (wa) {
          X[a3] -= dx * dl;
          X[a3 + 1] -= dy * dl;
          X[a3 + 2] -= dz * dl;
        }
        if (wb) {
          X[b3] += dx * dl;
          X[b3 + 1] += dy * dl;
          X[b3 + 2] += dz * dl;
        }
      }
      for (let k = 0; k < nf; k++) {
        const o = fOff[k];
        const x0 = X0_[o],
          y0 = X0_[o + 1],
          z0 = X0_[o + 2];
        const dx = X[o] - x0,
          dy = X[o + 1] - y0,
          dz = X[o + 2] - z0;
        const l2 = dx * dx + dy * dy + dz * dz;
        let nx, ny, nz;
        if (l2 > 0.0144) {
          const s = 0.12 / Math.sqrt(l2);
          nx = x0 + dx * s;
          ny = y0 + dy * s;
          nz = z0 + dz * s;
        } else {
          nx = X[o] - dx * 0.04;
          ny = X[o + 1] - dy * 0.04;
          nz = X[o + 2] - dz * 0.04;
        }
        if (fChk[k]) {
          let fx_ = (nx + 14) * 2.5 - 0.5;
          if (fx_ < 0) fx_ = 0;
          else if (fx_ > 38.999) fx_ = 38.999;
          let fy_ = (nz + 1) * 2.5 - 0.5;
          if (fy_ < 0) fy_ = 0;
          else if (fy_ > 22.999) fy_ = 22.999;
          const a = fx_ | 0,
            b = fy_ | 0,
            tx = fx_ - a,
            ty = fy_ - b,
            c = a * 24 + b;
          const v0 = F2[c] + (F2[c + 24] - F2[c]) * tx,
            v1 = F2[c + 1] + (F2[c + 25] - F2[c + 1]) * tx;
          const fl = v0 + (v1 - v0) * ty + 0.2;
          if (ny < fl) ny += (fl - ny) * 0.3;
        }
        X[o] = nx;
        X[o + 1] = ny;
        X[o + 2] = nz;
        V[o] = (nx - Xp[o]) * invDt;
        V[o + 1] = (ny - Xp[o + 1]) * invDt;
        V[o + 2] = (nz - Xp[o + 2]) * invDt;
      }
    }
  }
  function frames(S, D, C, outHint, F, hand = 1) {
    const W1 = D.nu + 1,
      a = [0, 0, 0],
      b = [0, 0, 0],
      a2 = [0, 0, 0],
      b2 = [0, 0, 0];
    const fa = D.kind ? 3 : D.pid,
      fb = D.kind ? 3 : D.pid + 1;
    for (let j = 0; j <= D.nv; j++) {
      const s = D.sa[j * W1],
        s1 = Math.max(0, s - 0.03),
        s2 = Math.min(1, s + 0.03);
      sampleCurve(C[fa], s, a);
      sampleCurve(C[fb], s, b);
      sampleCurve(C[fa], s1, a2);
      sampleCurve(C[fa], s2, b2);
      let tx = b2[0] - a2[0],
        ty = b2[1] - a2[1],
        tz = b2[2] - a2[2];
      if (!D.kind) {
        sampleCurve(C[fb], s1, a2);
        sampleCurve(C[fb], s2, b2);
        tx += b2[0] - a2[0];
        ty += b2[1] - a2[1];
        tz += b2[2] - a2[2];
      }
      let l = Math.hypot(tx, ty, tz) || 1;
      tx /= l;
      ty /= l;
      tz /= l;
      let cx = b[0] - a[0],
        cy = b[1] - a[1],
        cz = b[2] - a[2];
      const w = Math.hypot(cx, cy, cz);
      let nx, ny, nz;
      if (!D.kind) {
        nx = ty * cz - tz * cy;
        ny = tz * cx - tx * cz;
        nz = tx * cy - ty * cx;
        const nl = Math.hypot(nx, ny, nz);
        const sg = (D.sign || 1) * hand;
        nx *= sg;
        ny *= sg;
        nz *= sg;
        const il = 1 / Math.max(nl, 0.6);
        nx = nx * il + outHint[0] * 0.6;
        ny = ny * il + outHint[1] * 0.6;
        nz = nz * il + outHint[2] * 0.6;
      } else {
        nx = outHint[0];
        ny = outHint[1];
        nz = outHint[2];
      }
      let d = nx * tx + ny * ty + nz * tz;
      nx -= tx * d;
      ny -= ty * d;
      nz -= tz * d;
      l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      cx = (ny * tz - nz * ty) * hand;
      cy = (nz * tx - nx * tz) * hand;
      cz = (nx * ty - ny * tx) * hand;
      const o = j * 10;
      F[o] = cx;
      F[o + 1] = cy;
      F[o + 2] = cz;
      F[o + 3] = nx;
      F[o + 4] = ny;
      F[o + 5] = nz;
      F[o + 6] = tx;
      F[o + 7] = ty;
      F[o + 8] = tz;
      F[o + 9] = w;
    }
  }
  function bakeOffsets(S, D, C) {
    const W1 = D.nu + 1,
      a = [0, 0, 0],
      b = [0, 0, 0],
      fa = D.kind ? 3 : D.pid,
      fb = D.kind ? 3 : D.pid + 1;
    D.F = new Float32Array((D.nv + 1) * 10);
    if (!D.kind) {
      D.sign = 1;
      const { a: p, b: q, t } = rowFrame(D, C, D.nv >> 1);
      D.sign = cross(t, sub(q, p))[1] < 0 ? -1 : 1;
    }
    frames(S, D, C, [0, 1, 0], D.F);
    for (let j = 0; j <= D.nv; j++) {
      const o = j * 10,
        F = D.F;
      D.rowW[j] = F[o + 9];
      for (let i = 0; i <= D.nu; i++) {
        const q = j * W1 + i,
          u = i / D.nu;
        sampleCurve(C[fa], D.sa[q], a);
        sampleCurve(C[fb], D.sb[q], b);
        const dx = D.pos[q * 3] - lerp(a[0], b[0], u),
          dy = D.pos[q * 3 + 1] - lerp(a[1], b[1], u),
          dz = D.pos[q * 3 + 2] - lerp(a[2], b[2], u);
        D.off[q * 3] = dx * F[o] + dy * F[o + 1] + dz * F[o + 2];
        D.off[q * 3 + 1] = dx * F[o + 3] + dy * F[o + 4] + dz * F[o + 5];
        D.off[q * 3 + 2] = dx * F[o + 6] + dy * F[o + 7] + dz * F[o + 8];
      }
    }
  }
  function bakeAO(S, C) {
    let capPts = 4 * 200 * 6;
    for (const D of S.panels) capPts += D.nu * D.nv * 9;
    const pts = new Float32Array(capPts * 3);
    let np = 0;
    for (const D of S.panels) {
      const W1 = D.nu + 1,
        P = D.pos,
        att = D.att,
        rOff = W1 * 3;
      for (let j = 0; j < D.nv; j++)
        for (let i = 0; i < D.nu; i++) {
          if (att && att[j * W1 + i] > 0.6) continue;
          const a = (j * W1 + i) * 3;
          const ax = P[a],
            ay = P[a + 1],
            az = P[a + 2];
          const bx = P[a + 3] - ax,
            by = P[a + 4] - ay,
            bz = P[a + 5] - az;
          const cx = P[a + rOff] - ax,
            cy = P[a + rOff + 1] - ay,
            cz = P[a + rOff + 2] - az;
          for (let s1 = 0; s1 < 3; s1++) {
            const x = s1 / 3,
              ox = ax + bx * x,
              oy = ay + by * x,
              oz = az + bz * x;
            for (let s2 = 0; s2 < 3; s2++) {
              const y = s2 / 3;
              pts[np] = ox + cx * y;
              pts[np + 1] = oy + cy * y;
              pts[np + 2] = oz + cz * y;
              np += 3;
            }
          }
        }
    }
    const pTmp = [0, 0, 0];
    const cos6 = [0, 1, 2, 3, 4, 5].map((k) => Math.cos(k * 1.047));
    const sin6 = [0, 1, 2, 3, 4, 5].map((k) => Math.sin(k * 1.047));
    for (let f = 0; f < 4; f++)
      for (let i = 0; i < 200; i++) {
        const s = i / 200,
          p = sampleCurve(C[f], s, pTmp),
          r = 0.15 * (1 - s) + 0.03;
        for (let k = 0; k < 6; k++) {
          pts[np] = p[0];
          pts[np + 1] = p[1] + r * cos6[k];
          pts[np + 2] = p[2] + r * sin6[k];
          np += 3;
        }
      }
    const dirs = [
      [0, 1, 0.1],
      [0.1, 0.7, 0.7],
      [0, 0.25, 1],
      [0.6, 0.7, 0.4],
      [-0.6, 0.7, 0.4],
      [0.5, 0.85, -0.2],
      [-0.5, 0.85, -0.2],
      [0, 0.8, -0.6],
    ].map((d) => norm(d));
    const wts = [1, 1.4, 1.4, 1.2, 1.2, 0.8, 0.8, 0.5],
      wt = wts.reduce((a, b) => a + b);
    const cell = 0.08,
      N = 256,
      half = (N * cell) / 2,
      cx0 = -5,
      cy0 = -0.5,
      cz0 = 3;
    for (const D of S.panels) D.cav.fill(0);
    const Z = new Float32Array(N * N);
    for (let di = 0; di < dirs.length; di++) {
      const d = dirs[di],
        dx = d[0],
        dy = d[1],
        dz = d[2];
      const ex = norm(cross(d, Math.abs(dz) < 0.9 ? [0, 0, 1] : [1, 0, 0])),
        ey = cross(d, ex);
      const ex0 = ex[0],
        ex1 = ex[1],
        ex2 = ex[2],
        ey0 = ey[0],
        ey1 = ey[1],
        ey2 = ey[2];
      Z.fill(-1e9);
      for (let i = 0; i < np; i += 3) {
        const x = pts[i] - cx0,
          y = pts[i + 1] - cy0,
          z = pts[i + 2] - cz0;
        const a = ((x * ex0 + y * ex1 + z * ex2 + half) / cell) | 0;
        const b = ((x * ey0 + y * ey1 + z * ey2 + half) / cell) | 0;
        if (a >= 0 && b >= 0 && a < N && b < N) {
          const pz = x * dx + y * dy + z * dz,
            idx = a * N + b;
          if (pz > Z[idx]) Z[idx] = pz;
        }
      }
      const wScale = wts[di] / wt / 9;
      for (const D of S.panels) {
        const P = D.pos,
          cav = D.cav,
          dn = D.n;
        for (let q = 0; q < dn; q++) {
          const q3 = q * 3,
            x = P[q3] - cx0,
            y = P[q3 + 1] - cy0,
            z = P[q3 + 2] - cz0;
          const a = ((x * ex0 + y * ex1 + z * ex2 + half) / cell) | 0;
          const b = ((x * ey0 + y * ey1 + z * ey2 + half) / cell) | 0;
          const pz = x * dx + y * dy + z * dz;
          let occ = 0;
          for (let i = -1; i <= 1; i++) {
            const gx = a + i;
            if (gx < 0 || gx >= N) continue;
            const row = gx * N;
            for (let j = -1; j <= 1; j++) {
              const gy = b + j;
              if (gy < 0 || gy >= N) continue;
              const dz_ = Z[row + gy] - pz;
              if (dz_ <= 0.12) continue;
              let t1 = (dz_ - 0.12) / 0.18;
              if (t1 > 1) t1 = 1;
              const s1 = t1 * t1 * (3 - 2 * t1);
              let s2 = 0;
              if (dz_ > 1.5) {
                let t2 = (dz_ - 1.5) / 2.5;
                if (t2 > 1) t2 = 1;
                s2 = t2 * t2 * (3 - 2 * t2);
              }
              occ += s1 * (1 - 0.5 * s2);
            }
          }
          cav[q] += wScale * occ;
        }
      }
    }
    for (const D of S.panels) {
      const { nu, nv } = D,
        W1 = nu + 1;
      let raw = D.cav.map((c, q) => clamp(c * 1.7 - 0.25) * ss(0.03, 0.2, ((q / W1) | 0) / nv));
      for (let it = 0; it < 2; it++) {
        const o = new Float32Array(D.n);
        for (let j = 0; j <= nv; j++)
          for (let i = 0; i <= nu; i++) {
            let s = 0,
              c = 0;
            for (let a = -1; a <= 1; a++)
              for (let b = -1; b <= 1; b++) {
                const w = a || b ? 1 : 2;
                s += w * raw[clamp(j + a, 0, nv) * W1 + clamp(i + b, 0, nu)];
                c += w;
              }
            o[j * W1 + i] = s / c;
          }
        raw = o;
      }
      D.cav.set(raw);
    }
  }
  const HZ = 30,
    sT0 = A.TD + 1,
    sN = Math.ceil((A.TO - sT0) * HZ) + 2,
    sway = new Float32Array(sN * 6);
  {
    const X = new Float32Array(NX),
      ch = new Float32Array(64);
    for (const S of sides) {
      const tr = [];
      for (let i = 0; i < sN; i++) {
        pose(sT0 + i / HZ, X, ch);
        tr.push(mix3(head(X, S.ids[2][2]), tail(X, S.ids[3][2]), 0.4));
      }
      const w = TAU * 1.1,
        z = 0.5;
      let x = tr[0].slice(),
        v = [0, 0, 0];
      for (let i = 0; i < sN; i++) {
        for (let k = 0; k < 4; k++) {
          const h = 1 / HZ / 4;
          for (let c = 0; c < 3; c++) {
            v[c] += (w * w * (tr[i][c] - x[c]) - 2 * z * w * v[c]) * h;
            x[c] += v[c] * h;
          }
        }
        const d = sub(x, tr[i]),
          l = len(d),
          m = 0.18;
        const g = l > 1e-6 ? (m * Math.tanh((l * 0.8) / m)) / l : 0;
        sway.set(mul(d, g * GATHER.sway), i * 6 + S.si * 3);
      }
    }
  }
  const rings = [];
  if (sparOK)
    for (const S of sides) {
      const m = (p) => [p[0] * S.k, p[1], p[2]];
      const base = S.si * PER;
      const addTube = (pts, seg, v0, f) => {
        const bind = [WING.W, ...WING.F[f]],
          cum = [0];
        for (let i = 1; i < 4; i++) cum.push(cum[i - 1] + dist(bind[i], bind[i - 1]));
        for (let r = 0; r < pts.length; r++) {
          const vi = base + v0 + r * (seg + 1),
            c = pts[r],
            d = norm(sub(pts[Math.min(pts.length - 1, r + 1)], pts[Math.max(0, r - 1)]));
          const x = (r / (pts.length - 1)) * 3,
            k = Math.min(2, x | 0),
            s = (cum[k] + (x - k) * (cum[k + 1] - cum[k])) / cum[3];
          const bw = [];
          for (let e = 0; e < 4; e++)
            if (spars.weights[vi * 4 + e] > 0) bw.push([spars.bones[vi * 4 + e], spars.weights[vi * 4 + e]]);
          rings.push({ S, f, vi, cnt: seg + 1, c, d, s, bw, u: r / (pts.length - 1) });
        }
      };
      for (let f = 0; f < 4; f++) addTube(catmull([WING.W, ...WING.F[f]].map(m), 72), 12, f * RING * NR, f);
      const ax = [
        WING.W,
        ...[0.08, 0.16, 0.24].map((u) => mix3(mix3(WING.W, WING.F[1][0], u), mix3(WING.W, WING.F[2][0], u), 0.5)),
      ];
      const pts = catmull(ax.map(m), 14),
        l0 = dist(WING.W, WING.F[1][0]) / arc([WING.W, ...WING.F[1]]);
      for (let r = 0; r < pts.length; r++) {
        const vi = base + 4 * RING * NR + r * 17,
          u = r / 14;
        rings.push({
          S,
          f: -1,
          vi,
          cnt: 17,
          c: pts[r],
          d: norm(sub(pts[Math.min(14, r + 1)], pts[Math.max(0, r - 1)])),
          s: u * 0.24 * l0,
          bw: [
            [S.ids[1][0], 0.5],
            [S.ids[2][0], 0.5],
          ],
          u,
        });
      }
    }
  const wShape = (fold) => ss(0.55, 0.98, fold),
    wSmooth = (fold) => ss(0.12, 0.6, fold),
    wDrape = (fold) => ss(0.3, 0.92, fold);
  const active = (ch) => ch[3] > 0.1;
  const hides = (ch) => (wDrape(ch[3]) >= 1 ? 2 : ss(0.1, 0.45, ch[3]) >= 1 ? 1 : 0);
  function curvesAt(S, X, fold) {
    const fr = frameOf(X, S.si),
      W = head(X, S.ids[0][0]),
      ws = wShape(fold),
      wm = wSmooth(fold);
    S.live = fr;
    S.Wl = W;
    const hip = toL(fr, sub(head(X, S.hipB), W)),
      dh = sub(hip, S.hip0);
    let handOut = [0, 0, 0];
    for (let f = 0; f < 4; f++) {
      const J = S.joints(X, f),
        R = rigCurve(J, wm),
        C = S.cur[f];
      const dl = toL(fr, norm(sub(J[3], J[0])));
      const rot = qBetween(S.refDir[f], dl);
      const refTip = S.ref[f][NS],
        moved = toL(fr, sub(J[3], W)),
        dm = sub(moved, refTip);
      const fix = [clamp(dh[0] - dm[0] * 0.5, -1, 1) * 0.3, clamp(dh[1] - dm[1], -0.2, 1.2) * 0.6, 0];
      const ex = mul(toW(fr, qrot(rot, [1, 0, 0])), ws),
        ey = mul(toW(fr, qrot(rot, [0, 1, 0])), ws),
        ez = mul(toW(fr, qrot(rot, [0, 0, 1])), ws),
        fx = mul(toW(fr, fix), ws);
      for (let i = 0; i <= NS; i++) {
        const o = S.off[f][i],
          k = ss(0.2, 0.7, i / NS);
        for (let c = 0; c < 3; c++) C[i * 3 + c] = R[i][c] + ex[c] * o[0] + ey[c] * o[1] + ez[c] * o[2] + fx[c] * k;
      }
      handOut = add(handOut, mul(qrot(getQ(X, S.ids[f][1]), [0, 1, 0]), -1));
    }
    S.outHint = norm(mix3(norm(handOut), fr.O, ws), fr.O);
  }
  for (const S of sides)
    for (const D of S.panels) {
      D.ia = new Int32Array(D.n);
      D.fa = new Float32Array(D.n);
      D.same = new Uint8Array(D.nv + 1);
      for (let q = 0; q < D.n; q++) {
        const x = clamp(D.sa[q]) * NS,
          i = Math.min(NS - 1, x | 0);
        D.ia[q] = i * 3;
        D.fa[q] = x - i;
      }
      for (let j = 0; j <= D.nv; j++) {
        let same = 1;
        for (let i = 1; i <= D.nu; i++) if (D.sa[j * (D.nu + 1) + i] !== D.sa[j * (D.nu + 1)]) same = 0;
        D.same[j] = same;
      }
    }
  for (const R of rings) {
    R.off = new Float32Array(R.cnt * 3);
    for (let e = 0; e < R.cnt; e++)
      for (let c = 0; c < 3; c++) R.off[e * 3 + c] = spars.pos[(R.vi + e) * 3 + c] - R.c[c];
  }
  const mats = new Float32Array(BONES.length * 12);
  function prepMats(X, list) {
    for (const b of list) {
      const j = b * 8,
        x = X[j],
        y = X[j + 1],
        z = X[j + 2],
        w = X[j + 3],
        s = BONES.length * 8 + b * 12,
        m = b * 12;
      const r0 = 1 - 2 * (y * y + z * z),
        r1 = 2 * (x * y - z * w),
        r2 = 2 * (x * z + y * w),
        r3 = 2 * (x * y + z * w),
        r4 = 1 - 2 * (x * x + z * z),
        r5 = 2 * (y * z - x * w),
        r6 = 2 * (x * z - y * w),
        r7 = 2 * (y * z + x * w),
        r8 = 1 - 2 * (x * x + y * y);
      for (let c = 0; c < 4; c++) {
        const a = X[s + c],
          bb = X[s + 4 + c],
          d = X[s + 8 + c];
        mats[m + c] = r0 * a + r1 * bb + r2 * d;
        mats[m + 4 + c] = r3 * a + r4 * bb + r5 * d;
        mats[m + 8 + c] = r6 * a + r7 * bb + r8 * d;
      }
      mats[m + 3] += X[j + 4];
      mats[m + 7] += X[j + 5];
      mats[m + 11] += X[j + 6];
    }
  }
  const sparBones = sides.flatMap((S) => S.ids.flat());
  for (const R of rings) {
    R.sinkK = R.f < 0 ? 1 - ss(0.1, 1, R.u * 0.24) : 1 - ss(0.1, 1, R.u * 3);
    if (R.f >= 0) {
      const x = R.u * 3,
        jk = Math.abs(x - Math.round(x)),
        kn = Math.round(x) % 3 ? 0.42 * G(jk, 0.025, 0.035) + 0.12 * G(jk, 0, 0.12) : 0;
      R.g0 = lerp(1.3, 1.15, ss(0.6, 0.72, R.u));
      R.g1 = (1 + 0.35 * kn) / (1 + kn) / (1 + (R.f === 0 ? 0.3 : 0.18) * G(R.u, 0.14, 0.13));
      R.g2 = 0.25 * ss(0.35, 0.7, R.u) - 0.3 * ss(0.88, 1, R.u);
    }
  }
  const hemUp = [],
    hemFw = [];
  for (let e = 0; e < HEM; e++) {
    const an = (e / (HEM - 1)) * Math.PI,
      up = Math.cos(an);
    hemUp.push(up);
    hemFw.push(Math.sin(an) * 1.2 - 0.6 * Math.abs(up));
  }
  for (const S of sides)
    for (const D of S.panels) D.arc = Float64Array.from({ length: D.nu + 1 }, (_, i) => Math.sin((Math.PI * i) / D.nu));
  function evalSpars(X, ch, out) {
    const fold = ch[3],
      wb = ss(0.1, 0.3, fold),
      ws = wShape(fold);
    prepMats(X, sparBones);
    const a = [0, 0, 0],
      b = [0, 0, 0],
      c = [0, 0, 0],
      c2 = [0, 0, 0];
    for (const R of rings) {
      const S = R.S,
        b0 = R.bw[0][0] * 8;
      let px = 0,
        py = 0,
        pz = 0,
        qx = 0,
        qy = 0,
        qz = 0,
        qw = 0;
      for (let n = 0; n < R.bw.length; n++) {
        const bi = R.bw[n][0],
          w = R.bw[n][1],
          m = bi * 12,
          j = bi * 8,
          x = R.c[0],
          y = R.c[1],
          z = R.c[2];
        px += w * (mats[m] * x + mats[m + 1] * y + mats[m + 2] * z + mats[m + 3]);
        py += w * (mats[m + 4] * x + mats[m + 5] * y + mats[m + 6] * z + mats[m + 7]);
        pz += w * (mats[m + 8] * x + mats[m + 9] * y + mats[m + 10] * z + mats[m + 11]);
        const sg = X[j] * X[b0] + X[j + 1] * X[b0 + 1] + X[j + 2] * X[b0 + 2] + X[j + 3] * X[b0 + 3] < 0 ? -w : w;
        qx += X[j] * sg;
        qy += X[j + 1] * sg;
        qz += X[j + 2] * sg;
        qw += X[j + 3] * sg;
      }
      let l = Math.hypot(qx, qy, qz, qw) || 1;
      qx /= l;
      qy /= l;
      qz /= l;
      qw /= l;
      py -= (ch[32 + S.si] || 0) * R.sinkK;
      let cx, cy, cz, dx, dy, dz;
      if (R.f >= 0) {
        const C = S.cur[R.f];
        sampleCurve(C, R.s, c);
        sampleCurve(C, R.s - 0.015, a);
        sampleCurve(C, R.s + 0.015, b);
        cx = c[0];
        cy = c[1];
        cz = c[2];
        dx = b[0] - a[0];
        dy = b[1] - a[1];
        dz = b[2] - a[2];
      } else {
        sampleCurve(S.cur[1], R.s, c);
        sampleCurve(S.cur[2], R.s, c2);
        sampleCurve(S.cur[1], R.s + 0.03, a);
        cx = (c[0] + c2[0]) / 2;
        cy = (c[1] + c2[1]) / 2;
        cz = (c[2] + c2[2]) / 2;
        dx = a[0] - c[0];
        dy = a[1] - c[1];
        dz = a[2] - c[2];
      }
      l = Math.hypot(dx, dy, dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
      let x = R.d[0],
        y = R.d[1],
        z = R.d[2];
      let tx = 2 * (qy * z - qz * y),
        ty = 2 * (qz * x - qx * z),
        tz = 2 * (qx * y - qy * x);
      const ex = x + qw * tx + qy * tz - qz * ty,
        ey = y + qw * ty + qz * tx - qx * tz,
        ez = z + qw * tz + qx * ty - qy * tx;
      let rx = ey * dz - ez * dy,
        ry = ez * dx - ex * dz,
        rz = ex * dy - ey * dx,
        rw = 1 + ex * dx + ey * dy + ez * dz;
      l = Math.hypot(rx, ry, rz, rw);
      if (l < 1e-6) {
        rx = ry = rz = 0;
        rw = 1;
      } else {
        rx /= l;
        ry /= l;
        rz /= l;
        rw /= l;
      }
      if (wb < 1) {
        rx *= wb;
        ry *= wb;
        rz *= wb;
        rw = 1 + (rw - 1) * wb;
        l = Math.hypot(rx, ry, rz, rw);
        rx /= l;
        ry /= l;
        rz /= l;
        rw /= l;
      }
      const QX = rw * qx + rx * qw + ry * qz - rz * qy,
        QY = rw * qy - rx * qz + ry * qw + rz * qx,
        QZ = rw * qz + rx * qy - ry * qx + rz * qw,
        QW = rw * qw - rx * qx - ry * qy - rz * qz;
      px += (cx - px) * wb;
      py += (cy - py) * wb;
      pz += (cz - pz) * wb;
      let g = R.f >= 0 ? R.g0 * lerp(1, GATHER.girth[R.f], ws) : lerp(1.2, 0.8, ws);
      if (R.f >= 0) {
        g *= lerp(1, R.g1, ws);
        g *= 1 + ws * R.g2;
      }
      const m0 = g * (1 - 2 * (QY * QY + QZ * QZ)),
        m1 = g * 2 * (QX * QY - QZ * QW),
        m2 = g * 2 * (QX * QZ + QY * QW),
        m3 = g * 2 * (QX * QY + QZ * QW),
        m4 = g * (1 - 2 * (QX * QX + QZ * QZ)),
        m5 = g * 2 * (QY * QZ - QX * QW),
        m6 = g * 2 * (QX * QZ - QY * QW),
        m7 = g * 2 * (QY * QZ + QX * QW),
        m8 = g * (1 - 2 * (QX * QX + QY * QY));
      const O = R.off;
      for (let e = 0; e < R.cnt; e++) {
        x = O[e * 3];
        y = O[e * 3 + 1];
        z = O[e * 3 + 2];
        const o = (R.vi + e) * 8;
        out[o] = px + m0 * x + m1 * y + m2 * z;
        out[o + 1] = py + m3 * x + m4 * y + m5 * z;
        out[o + 2] = pz + m6 * x + m7 * y + m8 * z;
        out[o + 4] = QX;
        out[o + 5] = QY;
        out[o + 6] = QZ;
        out[o + 7] = QW;
      }
    }
  }
  function evalMem(X, ch, M, out) {
    const fold = ch[3],
      wd = wDrape(fold),
      wpos = ss(0.1, 0.45, fold),
      t = ch[15];
    out.set(M.subarray(0, mem.count * 8));
    const sx = clamp((t - sT0) * HZ, 0, sN - 1.001),
      si0 = sx | 0,
      sf = sx - si0;
    for (const S of sides) {
      const sw = [0, 1, 2].map((c) => lerp(sway[si0 * 6 + S.si * 3 + c], sway[si0 * 6 + 6 + S.si * 3 + c], sf));
      const hand = cross(S.live.F, S.live.O)[1] < 0 ? -1 : 1;
      const floor = A.gridG(S.Wl[0], S.Wl[2]) + 2.5;
      for (const D of S.panels) {
        const { nu, nv, P, F, off, ia, fa: FA, mi, map, hang, cav } = D,
          W1 = nu + 1,
          r = (P.nu + 1) * 8;
        const CA = S.cur[D.kind ? 3 : D.pid],
          CB = S.cur[D.kind ? 3 : D.pid + 1];
        frames(S, D, S.cur, S.outHint, F, hand);
        const wn = D.kind ? wd : wpos,
          needN = wn < 1;
        for (let j = 0; j <= nv; j++) {
          const o = j * 10,
            w = F[o + 9];
          const open = D.kind ? 0 : clamp((w - D.rowW[j]) / 2.5);
          const k = wd * (1 - 0.7 * open);
          const f0 = F[o] * k,
            f1 = F[o + 1] * k,
            f2 = F[o + 2] * k,
            f3 = F[o + 3] * k,
            f4 = F[o + 4] * k,
            f5 = F[o + 5] * k,
            f6 = F[o + 6] * k,
            f7 = F[o + 7] * k,
            f8 = F[o + 8] * k;
          const s0 = sw[0] * k,
            s1 = sw[1] * k,
            s2 = sw[2] * k;
          let ax = 0,
            ay = 0,
            az = 0,
            bx = 0,
            by = 0,
            bz = 0;
          for (let i = 0; i <= nu; i++) {
            const q = j * W1 + i,
              u = i / nu,
              c = mi[q] * 8;
            if (i === 0 || !D.same[j]) {
              const e = ia[q],
                f = FA[q];
              ax = CA[e] + (CA[e + 3] - CA[e]) * f;
              ay = CA[e + 1] + (CA[e + 4] - CA[e + 1]) * f;
              az = CA[e + 2] + (CA[e + 5] - CA[e + 2]) * f;
              bx = CB[e] + (CB[e + 3] - CB[e]) * f - ax;
              by = CB[e + 1] + (CB[e + 4] - CB[e + 1]) * f - ay;
              bz = CB[e + 2] + (CB[e + 5] - CB[e + 2]) * f - az;
            }
            const oc = off[q * 3],
              on = off[q * 3 + 1],
              ot = off[q * 3 + 2],
              hg = hang[q];
            let x = ax + bx * u + f0 * oc + f3 * on + f6 * ot + s0 * hg;
            let y = ay + by * u + f1 * oc + f4 * on + f7 * ot + s1 * hg;
            let z = az + bz * u + f2 * oc + f5 * on + f8 * ot + s2 * hg;
            const bl = D.kind ? (i === nu ? Math.max(wd, wpos) : (1 - D.att[q]) * wd) : wpos;
            const O = (D.base + q) * 8;
            if (bl < 1 || needN) {
              const fx = map[q * 3],
                fy = map[q * 3 + 1],
                w00 = (1 - fx) * (1 - fy),
                w10 = fx * (1 - fy),
                w01 = (1 - fx) * fy,
                w11 = fx * fy;
              const mx = M[c] * w00 + M[c + 8] * w10 + M[c + r] * w01 + M[c + r + 8] * w11;
              const my = M[c + 1] * w00 + M[c + 9] * w10 + M[c + r + 1] * w01 + M[c + r + 9] * w11;
              const mz = M[c + 2] * w00 + M[c + 10] * w10 + M[c + r + 2] * w01 + M[c + r + 10] * w11;
              x = mx + (x - mx) * bl;
              y = my + (y - my) * bl;
              z = mz + (z - mz) * bl;
              if (needN) {
                out[O + 4] = M[c + 4] * w00 + M[c + 12] * w10 + M[c + r + 4] * w01 + M[c + r + 12] * w11;
                out[O + 5] = M[c + 5] * w00 + M[c + 13] * w10 + M[c + r + 5] * w01 + M[c + r + 13] * w11;
                out[O + 6] = M[c + 6] * w00 + M[c + 14] * w10 + M[c + r + 6] * w01 + M[c + r + 14] * w11;
              }
            }
            if (y < floor) {
              const gy = A.gridG(x, z) + 0.1;
              if (y < gy && gy - y < 6) y = gy;
            }
            out[O] = x;
            out[O + 1] = y;
            out[O + 2] = z;
            out[O + 3] = M[c + 3];
            out[O + 7] = M[c + 7] + (cav[q] - M[c + 7]) * k;
          }
        }
        let sg = P.si ? 1 : -1;
        if (D.kind) sg = -sg;
        const R8 = W1 * 8;
        for (let j = 0; j <= nv; j++) {
          const jj = D.kind ? j : Math.max(j, 2),
            r0 = (D.base + jj * W1) * 8,
            cu = (D.base + Math.max(0, jj - 1) * W1) * 8,
            cd = (D.base + Math.min(nv, jj + 1) * W1) * 8;
          for (let i = 0; i <= nu; i++) {
            const O = (D.base + j * W1 + i) * 8;
            const l = r0 + (i > 0 ? i - 1 : 0) * 8,
              rr = r0 + (i < nu ? i + 1 : nu) * 8,
              c = cu + i * 8,
              d = cd + i * 8;
            const ux = out[rr] - out[l],
              uy = out[rr + 1] - out[l + 1],
              uz = out[rr + 2] - out[l + 2],
              vx = out[d] - out[c],
              vy = out[d + 1] - out[c + 1],
              vz = out[d + 2] - out[c + 2];
            let nx = (uy * vz - uz * vy) * sg,
              ny = (uz * vx - ux * vz) * sg,
              nz = (ux * vy - uy * vx) * sg;
            const L = Math.sqrt(nx * nx + ny * ny + nz * nz);
            if (L < 1e-9) {
              if (!needN) {
                out[O + 4] = 0;
                out[O + 5] = 1;
                out[O + 6] = 0;
              }
              continue;
            }
            nx /= L;
            ny /= L;
            nz /= L;
            if (needN) {
              nx = out[O + 4] + (nx - out[O + 4]) * wn;
              ny = out[O + 5] + (ny - out[O + 5]) * wn;
              nz = out[O + 6] + (nz - out[O + 6]) * wn;
              const L2 = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
              nx /= L2;
              ny /= L2;
              nz /= L2;
            }
            out[O + 4] = nx;
            out[O + 5] = ny;
            out[O + 6] = nz;
          }
        }
        for (let i = 0; i <= nu; i++) {
          const O = (D.base + nv * W1 + i) * 8,
            I = O - 2 * R8;
          let dx = out[O] - out[I],
            dy = out[O + 1] - out[I + 1],
            dz = out[O + 2] - out[I + 2];
          const l = Math.hypot(dx, dy, dz) || 1;
          dx /= l;
          dy /= l;
          dz /= l;
          const th = lerp(0.035 * (1 - 0.6 * fold), 0.045, wd) * D.arc[i] + 0.004;
          for (let e = 0; e < HEM; e++) {
            const H = (D.hem + i * HEM + e) * 8,
              up = hemUp[e],
              fw = hemFw[e];
            out[H] = out[O] + (out[O + 4] * up + dx * fw) * th;
            out[H + 1] = out[O + 1] + (out[O + 5] * up + dy * fw) * th;
            out[H + 2] = out[O + 2] + (out[O + 6] * up + dz * fw) * th;
            out[H + 3] = out[O + 3];
            out[H + 4] = out[O + 4] * up + dx * (0.3 + fw);
            out[H + 5] = out[O + 5] * up + dy * (0.3 + fw);
            out[H + 6] = out[O + 6] * up + dz * (0.3 + fw);
            out[H + 7] = out[O + 7] * 0.5;
          }
        }
        const hide = (from, cnt) => {
          for (let q = 0; q < cnt; q++) {
            const O = (from + q) * 8;
            out[O] = S.Wl[0];
            out[O + 1] = S.Wl[1];
            out[O + 2] = S.Wl[2];
          }
        };
        hide(P.base, P.n);
        hide(D.hem0, (P.nu + 1) * 3);
      }
    }
  }
  function collapse(M, out) {
    out.set(M.subarray(0, mem.count * 8));
    const x = M[0],
      y = M[1],
      z = M[2];
    for (let i = mem.count; i < count; i++) {
      const o = i * 8;
      out[o] = x;
      out[o + 1] = y;
      out[o + 2] = z;
      out[o + 5] = 1;
    }
  }
  const slots = [0, 1].map(() => ({
    key: null,
    t: NaN,
    on: false,
    m: new Float32Array(count * 8),
    s: new Float32Array(spars.count * 8),
  }));
  let evals = 0;
  function evaluate(slot, X, ch, M) {
    slot.id = ++evals;
    slot.key = M;
    slot.t = ch[15];
    slot.on = active(ch);
    if (!slot.on) {
      collapse(M, slot.m);
      return slot;
    }
    for (const S of sides) curvesAt(S, X, ch[3]);
    if (sparOK) evalSpars(X, ch, slot.s);
    evalMem(X, ch, M, slot.m);
    return slot;
  }
  const rmem = {
    count,
    index: Uint32Array.from(index),
    stat,
    panels: mem.panels,
    solve: mem.solve,
    live: count,
    liveIndex: index.length,
  };
  function attach(E, R) {
    const up = R.upload,
      org = A.origin,
      dev = E.device;
    const nb = sparOK ? spars.count : 0,
      buf = new Float32Array(nb * 16);
    const gb = sparOK ? E.g.buf(nb * 64, GPUBufferUsage.COPY_SRC) : null;
    let on = false,
      turn = 0;
    const get = (X, ch, M, avoid) => {
      for (const s of slots) if (s.key === M && s.t === ch[15]) return s;
      let s = slots[(turn ^= 1)];
      if (s === avoid) s = slots[(turn ^= 1)];
      return evaluate(s, X, ch, M);
    };
    R.upload = (X, Xp, ch, chp, cur, prev, ...rest) => {
      const c = get(X, ch, cur, null),
        p = cur === prev ? c : get(Xp, chp, prev, c);
      on = sparOK && c.on;
      if (on) {
        const A_ = c.s,
          B_ = p.on ? p.s : c.s;
        for (let i = 0; i < nb; i++) {
          const a = i * 8,
            b = i * 16;
          buf[b] = A_[a] + org[0];
          buf[b + 1] = A_[a + 1] + org[1];
          buf[b + 2] = A_[a + 2] + org[2];
          buf[b + 4] = A_[a + 4];
          buf[b + 5] = A_[a + 5];
          buf[b + 6] = A_[a + 6];
          buf[b + 7] = A_[a + 7];
          buf[b + 8] = B_[a] + org[0];
          buf[b + 9] = B_[a + 1] + org[1];
          buf[b + 10] = B_[a + 2] + org[2];
        }
      }
      if (on) dev.queue.writeBuffer(gb, 0, buf);
      rmem.live = c.on ? count : mem.count;
      rmem.liveIndex = c.on ? rmem.index.length : mem.index.length;
      const q = p.on === c.on ? p : c;
      up(X, Xp, ch, chp, c.m, q.m, ...rest, c.id, q.id);
    };
    if (sparOK)
      E.pass({
        stage: 'pre',
        name: 'wingGather',
        order: -9,
        prof: { once: true, skip: false },
        run(enc) {
          if (on) enc.copyBufferToBuffer(gb, 0, R.caster.bind.c_out, (sparOff + sFirst) * 64, nb * 64);
        },
      });
    const dis = R.dispose;
    R.dispose = () => {
      gb?.destroy();
      dis();
    };
    return R;
  }
  (globalThis.__x ||= {}).gatherSub = {
    hit: gatherHit,
    pose: Math.round(tgPose - tg0),
    coarse: Math.round(tgC1 - tgC0),
    drape: Math.round(msDrape),
    cloth: Math.round(msCloth),
    off: Math.round(msOff),
    ao: Math.round(msAO),
    sway: Math.round(performance.now() - tgSway0),
  };
  return {
    mem: rmem,
    attach,
    hides,
    evaluate: (X, ch, M) => evaluate(slots[0], X, ch, M),
    sides,
    sparOK,
    sFirst,
    ms: performance.now() - t0,
    active,
  };
}
