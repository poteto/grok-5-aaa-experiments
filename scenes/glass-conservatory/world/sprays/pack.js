import { LEAF_F, SPRAY_F } from './kit.js';
import { toHalf } from '../../engine/half.js';

export const LW = 8,
  SW = 28,
  PW = 20;
const q8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
const s8 = (v) => q8(Math.max(-1, Math.min(1, v)) * 0.5 + 0.5);
function oct(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / l,
    b = y / l;
  if (z < 0) {
    const oa = (1 - Math.abs(b)) * (a >= 0 ? 1 : -1),
      ob = (1 - Math.abs(a)) * (b >= 0 ? 1 : -1);
    a = oa;
    b = ob;
  }
  return (Math.round((a * 0.5 + 0.5) * 4095) | (Math.round((b * 0.5 + 0.5) * 4095) << 12)) >>> 0;
}

const i11 = (f) => f * LEAF_F + 11;

export const withTails = (recs) =>
  recs.some((r) => r.tail)
    ? [
        ...recs,
        ...recs.filter((r) => r.tail).map((r) => ({ leaves: r.tail.leaves, sprays: r.tail.sprays, pals: r.pals })),
      ]
    : recs;

export function pack(recs) {
  recs = withTails(recs);
  let nl = 0,
    ns = 0;
  const pals = [],
    seen = new Map();
  for (const r of recs) {
    nl += r.leaves.length / LEAF_F;
    ns += r.sprays.length / SPRAY_F;
  }
  const L = new Uint32Array(Math.max(1, nl) * LW),
    SB = new ArrayBuffer(Math.max(1, ns) * SW * 4),
    S = new Float32Array(SB),
    SU = new Uint32Array(SB);
  let li = 0,
    si = 0,
    seed = 99;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const ord = [];
  for (const r of recs) {
    const A = r.leaves,
      B = r.sprays,
      pm = r.pals.map((p) => {
        const key = JSON.stringify(p);
        if (!seen.has(key)) {
          seen.set(key, Math.min(255, pals.length));
          pals.push(p);
        }
        return seen.get(key);
      }),
      map = new Int32Array(B.length / SPRAY_F).fill(-1);
    for (let k = 0; k < B.length / SPRAY_F; k++) {
      const b = k * SPRAY_F,
        f = B[b + 8],
        n = B[b + 9];
      map[k] = si;
      ord.length = 0;
      let nst = 0;
      for (let j = 0; j < n; j++)
        if (A[(f + j) * LEAF_F + 12] > 5) {
          ord.push(f + j);
          nst++;
        }
      for (let j = 0; j < n; j++) if (!(A[(f + j) * LEAF_F + 12] > 5)) ord.push(f + j);
      for (let j = n - 1; j > nst; j--) {
        const m = nst + Math.floor(rnd() * (j - nst + 1));
        const t = ord[j];
        ord[j] = ord[m];
        ord[m] = t;
      }
      let x0 = B[b],
        y0 = B[b + 1],
        z0 = B[b + 2],
        x1 = x0,
        y1 = y0,
        z1 = z0,
        ml = 0,
        mw = 0,
        mx = 0;
      for (const j of ord) {
        const i = j * LEAF_F;
        x0 = Math.min(x0, A[i]);
        y0 = Math.min(y0, A[i + 1]);
        z0 = Math.min(z0, A[i + 2]);
        x1 = Math.max(x1, A[i]);
        y1 = Math.max(y1, A[i + 1]);
        z1 = Math.max(z1, A[i + 2]);
        mx = Math.max(mx, A[i + 3]);
        if (!(A[i + 12] > 5)) {
          ml += A[i + 3];
          mw += A[i + 7];
        }
      }
      const ex = Math.max(x1 - x0, 1e-3),
        ey = Math.max(y1 - y0, 1e-3),
        ez = Math.max(z1 - z0, 1e-3);
      const s = si * SW,
        par = B[b + 10] >= 0 && B[b + 10] < k ? map[B[b + 10]] : -1;
      S.set([B[b], B[b + 1], B[b + 2], B[b + 3], B[b + 4], B[b + 5], B[b + 6], B[b + 7]], s);
      SU[s + 8] = li;
      SU[s + 9] = n;
      SU[s + 10] = par < 0 ? 0xffffffff : par;
      SU[s + 11] = (B[b + 13] & 255) | (nst << 8);
      const cx = (x0 + x1) / 2,
        cy = (y0 + y1) / 2,
        cz = (z0 + z1) / 2,
        nb = Math.max(1, n - nst);
      const grp =
        par >= 0
          ? S[par * SW + 27]
          : (Math.imul(
              (Math.floor(B[b] / 0.9) * 73856093) ^
                (Math.floor(B[b + 1] / 1.5) * 19349663) ^
                (Math.floor(B[b + 2] / 0.9) * 83492791) ^
                A[i11(f)],
              2654435761,
            ) >>>
              27) &
            31;
      S.set(
        [
          x0,
          y0,
          z0,
          B[b + 11],
          ex,
          ey,
          ez,
          B[b + 12],
          cx,
          cy,
          cz,
          Math.hypot(ex, ey, ez) / 2 + mx + 0.05,
          n > nst ? ml / nb : 0.03,
          n > nst ? mw / nb : 0.01,
          mx,
          grp,
        ],
        s + 12,
      );
      for (const j of ord) {
        const i = j * LEAF_F,
          o = li * LW,
          stem = A[i + 12] > 5;
        L[o] = Math.round(((A[i] - x0) / ex) * 65535) | (Math.round(((A[i + 1] - y0) / ey) * 65535) << 16);
        L[o + 1] = Math.round(((A[i + 2] - z0) / ez) * 65535) | (toHalf(A[i + 3]) << 16);
        L[o + 2] = (oct(A[i + 4], A[i + 5], A[i + 6]) | (pm[A[i + 11]] << 24)) >>> 0;
        L[o + 3] = (oct(A[i + 8], A[i + 9], A[i + 10]) | ((stem ? 255 : Math.min(254, s8(A[i + 12]))) << 24)) >>> 0;
        L[o + 4] = toHalf(A[i + 7]) | (q8(A[i + 13]) << 16) | ((stem ? q8(A[i + 14] * 0.5) : s8(A[i + 14])) << 24);
        L[o + 5] = (si | (q8(A[i + 15]) << 24)) >>> 0;
        li++;
      }
      if (r.hidden?.[k] && n) {
        SU[s + 9] = 0;
        SU[s + 11] &= 255;
        for (let o = (li - n) * LW; o < li * LW; o += LW) {
          L[o + 1] &= 0xffff;
          L[o + 3] = (L[o + 3] | 0xff000000) >>> 0;
          L[o + 4] = 0;
        }
      }
      si++;
    }
  }
  const P = new Float32Array(256 * PW);
  pals
    .slice(0, 256)
    .forEach((p, i) =>
      P.set(
        [
          ...p.col,
          p.gloss,
          ...p.back,
          p.trans,
          ...p.young,
          p.cup,
          p.shape,
          p.veins,
          p.vary,
          p.petal,
          ...gains(p.shape),
          0,
        ],
        i * PW,
      ),
    );
  return { L, S, SU, P, nl, ns, np: pals.length };
}

const sin = Math.sin,
  pw = Math.pow,
  P = Math.PI;
function prof(k, x) {
  x = Math.min(1, Math.max(0, x));
  switch (k) {
    case 1:
      return pw(Math.max(0, sin(P * pw(x, 0.8))), 0.9);
    case 2: {
      const y = x * 2 - 1;
      return Math.sqrt(Math.max(0, 1 - y * y));
    }
    case 3:
      return pw(Math.max(0, sin(P * pw(x, 1.5))), 0.7);
    case 4:
      return x > 0.72 ? Math.sqrt(Math.max(0, 1 - (x - 0.72) ** 2 / 0.0784)) : pw(x / 0.72, 0.8);
    case 5:
      return pw(Math.max(0, sin(P * pw(x, 0.7))), 0.8) * (0.72 + 0.28 * Math.cos(x * 25));
    case 6:
      return Math.min(1, x * 8) * pw(1 - x, 0.45) * 1.08;
    case 7:
      return pw(Math.max(0, sin(P * pw(x, 1.7))), 0.6);
    case 8:
      return pw(Math.max(0, sin(P * pw(x, 0.55))), 0.75);
    case 9:
      return Math.min(1, x * 10) * (1 - x ** 3);
    case 10:
      return pw(Math.max(0, sin(P * pw(x, 0.8))), 0.8) * (0.88 + 0.12 * sin(x * 44));
    case 11:
      return 1;
    default:
      return pw(Math.max(0, sin(P * pw(x, 0.72))), 0.8);
  }
}
function gains(k) {
  let I = 0;
  for (let i = 0; i < 64; i++) I += prof(k, (i + 0.5) / 64) / 64;
  const g = (n) => {
    let A = 0.5 * (prof(k, 0) + prof(k, 1));
    for (let i = 1; i < n; i++) A += prof(k, i / n);
    return Math.min(1.6, Math.max(0.8, (I * n) / A));
  };
  return [I * 2, g(4), g(8)];
}
