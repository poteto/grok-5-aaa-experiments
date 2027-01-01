import { rng, gn, tg } from './fnoise.js';
import { sat, ss } from './noise.js';
export const HR = 0.4;
export function stain(C, flow, S, seed) {
  const { w, h, t } = C,
    R = rng(seed),
    rr = (a, b) => a + (b - a) * R();
  const fingers = [
    [0, 1, 1, 1],
    [rr(-0.6, 0.6), 0.55, 1.2, 0.85],
  ];
  const nf = 4 + ((R() * 3) | 0);
  for (let i = 0; i < nf; i++) fingers.push([(R() * 2 - 1) * 1.5, rr(0.2, 0.5), rr(0.45, 1.25), rr(0.5, 0.9)]);
  const ph = R() * 100;
  for (const [off, fw, fl, fs] of fingers) {
    const len = S.len * fl,
      x0 = S.x + off * S.w,
      p = ph + R() * 50;
    const j1 = Math.min(h - 1, (S.y / t) | 0),
      j0 = Math.max(0, ((S.y - len) / t) | 0);
    for (let j = j1; j >= j0; j--) {
      const m = S.y - j * t,
        u = m / len;
      const cx = x0 + off * S.w * 0.2 * u + 0.1 * gn(m * 0.3 + p, 1.5) * (0.5 + S.w);
      const hw =
        S.w * fw * (0.6 + 0.4 * Math.min(1, u * 2.2)) * (1 - 0.65 * u * u) * (0.9 + 0.35 * gn(m * 0.7 + p, 7.7));
      const str = S.k * fs * ss(0, 0.8, m) * (1 - ss(0.55, 1, u)) * (1.35 + 0.25 * gn(m * 0.5, p));
      const i0 = Math.max(0, ((cx - hw * 1.8) / t) | 0),
        i1 = Math.min(w - 1, ((cx + hw * 1.8) / t) | 0);
      for (let i = i0; i <= i1; i++) {
        const x = i * t,
          d = (x - cx) / hw;
        const th =
          tg((x - cx) * 4 + p, m * 0.4) * 0.6 + tg((x - cx) * 11 + p, m * 1.3) * 0.35 + tg(x * 9, m * 6 + p) * 0.2;
        const e = 1.35 - Math.abs(d) + th * 0.8;
        if (e <= 0) continue;
        const v = Math.min(1, str * 1.3 * (0.95 + 0.4 * th)) * ss(0, 0.65, e);
        const k = j * w + i;
        if (v > flow[k]) flow[k] = Math.min(1, v);
      }
    }
  }
}
export function refine(P, S, M, K) {
  const { charts, out } = S,
    at = K.atlas,
    W = at.w,
    H = at.h,
    nr = at.nrm,
    fade = K.fade;
  let nv = S.n,
    ni = 0;
  for (const C of charts) {
    const n = C.sub2 || 1;
    if (n > 1) {
      nv += C.quads.length * (n * n + 1);
      ni += C.quads.length * n * n * 6;
    } else ni += C.quads.length * 6;
  }
  nv += 1024;
  let pos = new Float32Array(nv * 3),
    nrm = new Float32Array(nv * 3),
    uv = new Float32Array(nv * 2),
    col = new Uint8Array(nv * 4),
    lit = new Uint8Array(nv * 4),
    bent = new Int8Array(nv * 4);
  const grow = () => {
    const g = (A, s) => {
      const B = new A.constructor(Math.ceil((A.length * 1.3) / s) * s);
      B.set(A);
      return B;
    };
    pos = g(pos, 3);
    nrm = g(nrm, 3);
    uv = g(uv, 2);
    col = g(col, 4);
    lit = g(lit, 4);
    bent = g(bent, 4);
    nv = pos.length / 3;
  };
  pos.set(P.pos);
  nrm.set(S.nrm);
  uv.set(P.uv);
  col.set(P.col);
  lit.set(P.lit);
  bent.set(P.bent);
  const idx = new Uint32Array(ni);
  let V = S.n,
    I = 0;
  const hAt = (u, v) => {
    const fx = Math.min(W - 1.001, Math.max(0, u * W - 0.5)),
      fy = Math.min(H - 1.001, Math.max(0, v * H - 0.5)),
      i = fx | 0,
      j = fy | 0,
      a = fx - i,
      b = fy - j,
      k = (j * W + i) * 4 + 3,
      r = W * 4;
    return (
      (((nr[k] * (1 - a) + nr[k + 4] * a) * (1 - b) + (nr[k + r] * (1 - a) + nr[k + r + 4] * a) * b) / 255 - 0.5) *
      2 *
      HR
    );
  };
  const SP = S.pos,
    UV = P.uv;
  for (const C of charts) {
    const n = C.sub2 || 1;
    if (n === 1) {
      for (const q of C.quads) {
        const a = out[q * 4],
          b = out[q * 4 + 1],
          c = out[q * 4 + 2],
          d = out[q * 4 + 3];
        idx[I++] = a;
        idx[I++] = b;
        idx[I++] = c;
        idx[I++] = a;
        idx[I++] = c;
        idx[I++] = d;
      }
      continue;
    }
    const N = C.F.n,
      edge = new Map(),
      v0 = C.v0,
      key = (a, b, s) =>
        a < b ? ((a - v0) * 262144 + (b - v0)) * 8 + s : ((b - v0) * 262144 + (a - v0)) * 8 + (n - s);
    const F4 = [0, 0, 0, 0],
      Q = [0, 0, 0, 0],
      G = new Int32Array((n + 1) * (n + 1));
    const put = (o, s, t) => {
      const w0 = (1 - s) * (1 - t),
        w1 = s * (1 - t),
        w2 = s * t,
        w3 = (1 - s) * t,
        a = Q[0],
        b = Q[1],
        c = Q[2],
        d = Q[3];
      const L = (A, m, e) => A[a * m + e] * w0 + A[b * m + e] * w1 + A[c * m + e] * w2 + A[d * m + e] * w3;
      const u = L(UV, 2, 0),
        v = L(UV, 2, 1),
        f = F4[0] * w0 + F4[1] * w1 + F4[2] * w2 + F4[3] * w3,
        z = hAt(u, v) * f;
      for (let e = 0; e < 3; e++) {
        pos[o * 3 + e] = L(SP, 3, e) + N[e] * z;
        nrm[o * 3 + e] = L(S.nrm, 3, e);
      }
      uv[o * 2] = u;
      uv[o * 2 + 1] = v;
      for (let e = 0; e < 4; e++) {
        col[o * 4 + e] = L(P.col, 4, e);
        lit[o * 4 + e] = L(P.lit, 4, e);
        bent[o * 4 + e] = Math.round(L(P.bent, 4, e));
      }
    };
    for (const q of C.quads) {
      if (V + (n + 1) * (n + 1) > nv) grow();
      for (let e = 0; e < 4; e++) {
        Q[e] = out[q * 4 + e];
        F4[e] = fade[S.src[Q[e]]];
      }
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          let o;
          const ci = i === 0 || i === n,
            cj = j === 0 || j === n;
          if (ci && cj) {
            o = Q[j === 0 ? (i === 0 ? 0 : 1) : i === 0 ? 3 : 2];
            put(o, i / n, j / n);
          } else if (ci || cj) {
            const kk = cj ? key(Q[j ? 3 : 0], Q[j ? 2 : 1], i) : key(Q[i ? 1 : 0], Q[i ? 2 : 3], j);
            o = edge.get(kk);
            if (o === undefined) {
              o = V++;
              edge.set(kk, o);
              put(o, i / n, j / n);
            }
          } else {
            o = V++;
            put(o, i / n, j / n);
          }
          G[j * (n + 1) + i] = o;
        }
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = G[j * (n + 1) + i],
            b = G[j * (n + 1) + i + 1],
            c = G[(j + 1) * (n + 1) + i + 1],
            d = G[(j + 1) * (n + 1) + i];
          idx[I++] = a;
          idx[I++] = b;
          idx[I++] = c;
          idx[I++] = a;
          idx[I++] = c;
          idx[I++] = d;
        }
    }
  }
  return {
    ...P,
    pos: pos.slice(0, V * 3),
    nrm: nrm.slice(0, V * 3),
    uv: uv.slice(0, V * 2),
    col: col.slice(0, V * 4),
    lit: lit.slice(0, V * 4),
    bent: bent.slice(0, V * 4),
    idx,
  };
}
