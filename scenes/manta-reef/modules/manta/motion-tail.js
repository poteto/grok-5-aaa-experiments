import { zOf } from './shape.js';
import { NL, DT, OPEN, tOf, idx, angleOf, wrapI, frameOf, pitchOf, smooth, soft } from './motion-loop.js';

const TAU = Math.PI * 2,
  K = 12;
const T = {
  trail: 0.55,
  settle: 0.25,
  live: 1.1,
  w0: 12,
  w1: 6,
  zeta: 0.75,
  wake: 0.24,
  wl: 0.25,
  side: 0.09,
  gust: 0.05,
  sag: 0.08,
  keep: 0.55,
  max: 0.45,
  bend: 0.045,
};

export function solveTail({ state, wave, n, len }) {
  const z0 = zOf(0.425),
    ds = len / K;
  const F = [];
  for (let i = 0; i < NL; i++) {
    const t = tOf(i),
      S = state(t),
      fw = 1 - S.glide,
      p = pitchOf(S.phase, fw),
      B = frameOf(S.forward, S.bank);
    const hv = -0.04 * wave(S.phase - 0.1, S.hold) * fw;
    const ry = hv - z0 * Math.sin(p),
      rz = z0 * Math.cos(p);
    F.push({
      B,
      p,
      fw,
      ph: S.phase,
      v: S.speed,
      bank: S.bank,
      r: S.position.map((x, j) => x + ry * B.u[j] + rz * B.f[j]),
    });
  }
  const arc = new Float64Array(NL + 1);
  for (let i = 0; i < NL; i++) {
    const a = F[i].r,
      b = F[wrapI(i + 1)].r;
    arc[i + 1] = arc[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  const W = 2 * K,
    trail = new Float64Array(NL * W);
  const I0 = OPEN ? Math.round(3 / DT) : 0;
  for (let i = I0; i < NL; i++) {
    const G = F[i],
      { l, u, f } = G.B;
    let j = i,
      back = 0,
      px = 0,
      py = 0,
      pz = 0;
    const pt = (jj) => F[wrapI(jj)].r;
    for (let k = 0; k < K; k++) {
      const want = (k + 1) * ds;
      let a, b, seg;
      for (;;) {
        a = pt(j);
        b = pt(j - 1);
        seg = arc[wrapI(j - 1) + 1] - arc[wrapI(j - 1)];
        if (back + seg >= want || (OPEN && j <= 0)) break;
        back += seg;
        j--;
      }
      const w = (want - back) / Math.max(seg, 1e-9),
        d = [0, 1, 2].map((c) => a[c] + (b[c] - a[c]) * w - G.r[c]);
      const x = d[0] * l[0] + d[1] * l[1] + d[2] * l[2],
        y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2],
        z = -(d[0] * f[0] + d[1] * f[1] + d[2] * f[2]);
      const zz = Math.max(0.3 * ds, z - pz);
      trail[i * W + 2 * k] = (x - px) / zz;
      trail[i * W + 2 * k + 1] = (y - py) / zz;
      px = x;
      py = y;
      pz = z;
    }
  }
  for (let i = 0; i < I0; i++) trail.copyWithin(i * W, I0 * W, I0 * W + W);
  const sm = new Float64Array(NL * W),
    R = 3;
  for (let i = 0; i < NL; i++)
    for (let m = -R; m <= R; m++) {
      const o = wrapI(i + m) * W;
      for (let c = 0; c < W; c++) sm[i * W + c] += trail[o + c] / (2 * R + 1);
    }
  const slow = new Float64Array(NL * W),
    Z = 45;
  for (let c = 0; c < W; c++) {
    let acc = 0;
    for (let m = -Z; m <= Z; m++) acc += sm[wrapI(m) * W + c];
    for (let i = 0; i < NL; i++) {
      slow[i * W + c] = acc / (2 * Z + 1);
      acc += sm[wrapI(i + Z + 1) * W + c] - sm[wrapI(i - Z) * W + c];
    }
  }
  for (let c = 0; c < NL * W; c++) sm[c] = (c % 2 ? T.settle : T.trail) * slow[c] + T.live * (sm[c] - slow[c]);
  const X = new Float64Array(W),
    V = new Float64Array(W),
    rec = new Float32Array(NL * W);
  const om = Array.from({ length: K }, (_, k) => T.w0 * (T.w1 / T.w0) ** ((k + 0.5) / K));
  const sub = 2,
    h = DT / sub;
  let end = null;
  for (let step = OPEN ? I0 : -Math.round(12 / DT); step <= NL; step++) {
    if (step === NL) {
      end = X.slice();
      break;
    }
    const i = wrapI(step),
      G = F[i],
      N = F[wrapI(i + 1)],
      ang = angleOf(tOf(i));
    if (step >= 0) rec.set(X, step * W);
    const db = N.bank - G.bank;
    const dyaw = N.B.f[0] * G.B.l[0] + N.B.f[1] * G.B.l[1] + N.B.f[2] * G.B.l[2];
    const dpit = N.B.f[0] * G.B.u[0] + N.B.f[1] * G.B.u[1] + N.B.f[2] * G.B.u[2];
    for (let k = 0; k < K; k++) {
      const q = smooth(0.05, 0.7, (k + 0.5) / K) * T.keep,
        c = Math.cos(db * q),
        s = Math.sin(db * q),
        x = X[2 * k],
        y = X[2 * k + 1];
      X[2 * k] = c * x + s * y + dyaw * q;
      X[2 * k + 1] = c * y - s * x + dpit * q;
    }
    const sx = -G.B.l[1] * T.sag,
      sy = -G.B.u[1] * T.sag;
    for (let m = 0; m < sub; m++) {
      let px = 0,
        py = -Math.tan(G.p);
      for (let k = 0; k < K; k++) {
        const q = (k + 0.5) / K,
          o = 2 * k,
          late = (q * len) / Math.max(G.v, 0.6);
        const mixT = 0.3 * smooth(0.02, 0.45, q);
        px += mixT * (sm[i * W + o] - px) + (sx * 1.5) / K;
        py += mixT * (sm[i * W + o + 1] - py) + (sy * 1.5) / K;
        const give = smooth(0.03, 0.6, q) * (0.55 + 0.45 * q),
          pw = TAU * (G.ph - T.wl * late);
        const tilt = 0.35 + 0.8 * Math.sin(3 * ang + 0.5);
        const tx =
          px +
          give *
            (T.wake * G.fw * Math.sin(tilt) * Math.sin(pw + 0.9) +
              T.side * (Math.sin(19 * ang - 3.3 * late + 1) + 0.5 * Math.sin(29 * ang - 5 * late + 2.2)));
        const ty =
          py +
          give * (T.wake * G.fw * Math.cos(0.7 * tilt) * Math.sin(pw) + T.gust * Math.sin(23 * ang - 4 * late + 0.4));
        const w = om[k];
        V[o] += (w * w * (tx - X[o]) - 2 * T.zeta * w * V[o]) * h;
        V[o + 1] += (w * w * (ty - X[o + 1]) - 2 * T.zeta * w * V[o + 1]) * h;
        X[o] += V[o] * h;
        X[o + 1] += V[o + 1] * h;
      }
      for (let k = K - 1; k > 0; k--)
        for (let c = 0; c < 2; c++) {
          const o = 2 * k + c,
            d = X[o] - X[o - 2],
            e = V[o] - V[o - 2],
            g = h * 4;
          V[o] -= g * (12 * d + e) * 0.5;
          V[o - 2] += g * (12 * d + e) * 0.5;
        }
    }
  }
  if (!OPEN)
    for (let c = 0; c < W; c++) {
      const e = end[c] - rec[c];
      for (let i = 0; i < NL; i++) rec[i * W + c] -= (e * i) / NL;
    }
  const Q = new Float64Array(W),
    cr = (a, b, c, d, u) => b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
  const seg = len / (n - 1);
  return (out, off, t, pitch) => {
    const f = idx(t),
      i = Math.floor(f),
      u = f - i;
    const o0 = wrapI(i - 1) * W,
      o1 = wrapI(i) * W,
      o2 = wrapI(i + 1) * W,
      o3 = wrapI(i + 2) * W;
    for (let c = 0; c < W; c++) Q[c] = cr(rec[o0 + c], rec[o1 + c], rec[o2 + c], rec[o3 + c], u);
    const ca = Math.cos(pitch),
      sa = Math.sin(pitch);
    let x = 0,
      y = 0,
      z = 0,
      o = off,
      bx = 0,
      by = 0;
    for (let m = 0; m < n; m++) {
      out[o++] = x;
      out[o++] = ca * y - sa * z;
      out[o++] = sa * y + ca * z + m * seg;
      out[o++] = 0;
      const g = Math.min(K - 1, Math.max(0, ((m + 0.5) / (n - 1)) * K - 0.5)),
        k = Math.min(K - 2, Math.floor(g)),
        s = g - k,
        root = smooth(-0.02, 0.12, (m + 0.5) / (n - 1));
      bx += soft(soft(Q[2 * k] + (Q[2 * k + 2] - Q[2 * k]) * s, T.max) - bx, T.bend);
      by += soft(soft(Q[2 * k + 1] + (Q[2 * k + 3] - Q[2 * k + 1]) * s + Math.tan(pitch), T.max) - by, T.bend);
      const ax = bx * root,
        ay = -Math.tan(pitch) + by * root;
      const l = seg / Math.hypot(ax, ay, 1);
      x += ax * l;
      y += ay * l;
      z -= l;
    }
  };
}
