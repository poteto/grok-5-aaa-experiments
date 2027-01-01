import {
  TAU,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  nrm,
  mix,
  mix3,
  clamp,
  ss,
  rot,
  perp,
  rng,
  tab,
  hash,
  fract,
} from './core.js';
import { ageOf } from './read.js';

const OVATE = tab(
  [0, 0.04, 0.1, 0.2, 0.32, 0.45, 0.6, 0.72, 0.84, 0.93, 1],
  [0.12, 0.5, 0.76, 0.94, 1, 0.96, 0.82, 0.64, 0.42, 0.2, 0],
);
let OMEAN = 0;
for (let i = 0; i < 64; i++) OMEAN += OVATE((i + 0.5) / 64) / 64;

export const GRADES = [
  [40, 8],
  [26, 5],
  [14, 3],
  [8, 2],
  [5, 1],
];
export const leafCost = (g) => [1500, 640, 250, 64, 20][g];
const COLS = [
  [0, 0.06, 0.17, 0.31, 0.46, 0.61, 0.76, 0.9, 1],
  [0, 0.14, 0.38, 0.62, 0.86, 1],
  [0, 0.35, 0.7, 1],
  [0, 0.5, 1],
  [0, 1],
];
const FIT = [0.9, 0.9, 0.93, 1.02, 1.12];

const SWEEP = [0.08, 0.16, 0];
function veins(z, sx) {
  const lr = fract(z),
    hy = fract(lr * 7.77 + sx * 0.31 + 0.4),
    hz = fract(lr * 5.13 + sx * 0.57 + 0.63),
    c = Math.min(2, Math.floor(hy * 3));
  return { off: lr * 5 + Math.floor(hz * 16), sweep: SWEEP[c], s: c + 1 };
}

function phase(V, a, v) {
  const ph = v * 9 - a * 2.2 - a * a * 0.8 + V.off - V.sweep * a * a * a;
  return ph + 0.12 * Math.sin((ph * TAU * 3) / 16 + V.s);
}
const shift = (V, a) => (a * 2.2 + a * a * 0.8 + V.sweep * a * a * a) / 9;

function along(S, t) {
  let i = 0;
  while (i < S.length - 2 && S[i + 1].t < t) i++;
  const a = S[i],
    b = S[i + 1];
  return [a, b, clamp((t - a.t) / (b.t - a.t || 1))];
}

function spline(S, t) {
  let i = 0;
  while (i < S.length - 2 && S[i + 1].t < t) i++;
  const b = S[i],
    c = S[i + 1],
    a = S[Math.max(0, i - 1)],
    d = S[Math.min(S.length - 1, i + 2)],
    h = c.t - b.t || 1,
    u = clamp((t - b.t) / h),
    u2 = u * u,
    u3 = u2 * u,
    o = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const m1 = ((c.p[k] - a.p[k]) / (c.t - a.t || 1)) * h,
      m2 = ((d.p[k] - b.p[k]) / (d.t - b.t || 1)) * h;
    o[k] = (2 * u3 - 3 * u2 + 1) * b.p[k] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * c.p[k] + (u3 - u2) * m2;
  }
  return o;
}

export function planLeaf(g, l, o) {
  const r = rng(o.seed),
    age = clamp(ageOf(l.ex[1]));
  const t0 = l.mid[0].t,
    t1 = l.mid[l.mid.length - 1].t,
    nt = (t) => (t - t0) / (t1 - t0 || 1);
  const mid = l.mid.map((e) => ({ t: nt(e.t), p: e.p, v: e.v }));
  const ax = nrm(sub(l.tip, l.base));
  const flip = l.n[1] < -0.2,
    up = flip ? mul(l.n, -1) : l.n;
  const sides = [l.L, l.R].map((S) => {
    const E = S.map((e) => {
      const t = nt(e.t),
        m = spline(mid, t);
      return { t, d: sub(e.p, m), v: e.v };
    });
    let w = 0,
      mean = [0, 0, 0];
    for (const e of E) {
      const q = len(e.d);
      w = Math.max(w, q);
      mean = add(mean, e.d);
    }
    return { E, w, dir: nrm(mean) };
  });
  if (sides[0].w < 1e-4 || sides[1].w < 1e-4) return null;
  const L = l.len,
    wsum = sides[0].w + sides[1].w,
    k = clamp((l.area * (o.area ?? 1)) / (L * wsum * OMEAN * 1.02), 0.8, 1.35);
  const old = ss(0.2, 0.7, age);
  const P = {
    l,
    g,
    mid,
    sides,
    L,
    k,
    up,
    flip,
    ax,
    age,
    seed: o.seed,
    V: [veins(l.ex[2], -1), veins(l.ex[2], 1)],
    vee: mix(0.4, 0.26, old) * r.r(0.8, 1.2) * (o.vee ?? 1),
    quilt: (o.quilt ?? 1) * r.r(0.8, 1.25),
    twist: r.s(0.6) * (o.twist ?? 1),
    sag: mix(0.04, 0.12, old) * r.r(0.6, 1.4) * (o.sag ?? 1),
    waves: r.r(1.6, 2.8),
    wamp: mix(0.02, 0.04, old) * r.r(0.7, 1.3) * (o.wave ?? 1),
    wph: [r() * TAU, r() * TAU],
    roll: mix(-0.15, 0.5, old) * r.r(0.6, 1.3),
    asym: r.s(0.06),
    notch:
      r() < (o.notch ?? 0.1) + old * 0.1
        ? { s: r() < 0.5 ? 0 : 1, t: r.r(0.3, 0.75), w: r.r(0.06, 0.1), d: r.r(0.15, 0.28) }
        : null,
    tone: o.tone || [1, 1, 1],
    gain: o.gain || 0,
    o,
  };
  let top = -1e9;
  for (let v = l.lo; v <= l.hi; v++) top = Math.max(top, g.position[v * 3 + 1]);
  P.top = top;
  return P;
}

export function emitLeaf(M, P, grade) {
  const { l, g, L, o } = P,
    [nv, nu] = GRADES[grade],
    s = M.st,
    C = g.color,
    W = g.wind,
    G = g.gain;
  const cav = o.cav ?? 0.14,
    v0 = M.n,
    i0 = M.ni;
  M.leaf = true;
  M.ex(l.ex[0], l.ex[1], l.ex[2], l.ex[3]);
  const NS = 16;
  if (!P.rib) {
    const rib = (P.rib = []),
      fr = (P.fr = []),
      B = (P.B = new Float64Array((NS + 1) * 9));
    for (let i = 0; i <= NS; i++) {
      const t = i / NS,
        p = spline(P.mid, t);
      rib.push([p[0], p[1] - P.sag * L * t * t * t, p[2]]);
    }
    for (let i = 0; i <= NS; i++) {
      const t = i / NS,
        T = nrm(sub(rib[Math.min(NS, i + 1)], rib[Math.max(0, i - 1)]));
      const N = rot(perp(P.up, T), T, P.twist * t * t),
        A = cross(N, T);
      fr.push({ T, N, A });
      B.set([...rib[i], ...A, ...N], i * 9);
    }
  }
  const { rib, fr, B } = P;
  const at = (t) => {
    const x = clamp(t) * NS,
      i = Math.min(NS - 1, x | 0),
      w = x - i;
    return {
      p: mix3(rib[i], rib[i + 1], w),
      T: fr[i].T,
      N: nrm(mix3(fr[i].N, fr[i + 1].N, w)),
      A: nrm(mix3(fr[i].A, fr[i + 1].A, w)),
    };
  };
  const attr = (t) => {
    const [a, b, w] = along(P.mid, t);
    for (let c = 0; c < 3; c++) s[c] = mix(C[a.v * 4 + c], C[b.v * 4 + c], w) * P.tone[c];
    s[3] = mix(G[a.v], G[b.v], w) + P.gain;
    s[4] = mix(W[a.v * 4], W[b.v * 4], w);
    s[5] = W[a.v * 4 + 1];
    s[6] = mix(W[a.v * 4 + 2], W[b.v * 4 + 2], w);
    s[7] = W[a.v * 4 + 3];
    s[12] = a.v;
  };
  const span = L / 9;
  const qh = span * 0.11 * P.quilt * (grade <= 1 ? 1 : grade === 2 ? 0.8 : 0);
  const cols = COLS[grade],
    tr0 = l.ex[3];
  const shear = grade <= 2 ? 1 : 0;
  const teeth = grade === 0 ? 2 : grade === 1 ? 1 : 0;
  P.sides.forEach((S, si) => {
    const V = P.V[si],
      sg = dot(S.dir, fr[NS >> 1].A) >= 0 ? 1 : -1,
      wmax = S.w * P.k * FIT[grade] * (1 + (si ? P.asym : -P.asym));
    const lean = clamp(dot(S.dir, fr[NS >> 1].N), -0.5, 0.5);
    const per = grade === 0 ? 4 : grade === 1 ? 3 : 2;
    const rows = [];
    if (shear) {
      const lo = -shift(V, 1);
      const st = 1 / (9 * per),
        ph0 = fract(-V.off) / 9;
      for (let v = lo - ((((lo - ph0) % st) + st) % st); v < 1 + st; v += st) rows.push(v);
    } else if (grade === 4) rows.push(0, 0.12, 0.32, 0.55, 0.8, 1);
    else
      for (let j = 0; j <= nv; j++)
        rows.push(grade === 3 ? [0, 0.07, 0.18, 0.32, 0.47, 0.62, 0.76, 0.89, 1][j] : j / nv);
    const b = M.n,
      W1 = cols.length,
      sh = cols.map((a) => shear * shift(V, a) * (grade === 2 ? 0.8 : 1)),
      notch = P.notch && P.notch.s === si && grade <= 2 ? P.notch : null;
    for (let j = 0; j < rows.length; j++) {
      const vr = rows[j];
      attr(clamp(vr + 0.1));
      for (let i = 0; i < W1; i++) {
        const a = cols[i],
          t = clamp(vr + sh[i]);
        const ph = shear ? phase(V, a, t) : 0,
          pid = Math.floor(ph),
          fp = ph - pid;
        let w = OVATE(t) * wmax;
        if (teeth && a > 0.85) {
          const q = fract(ph * teeth + 0.25),
            d = q < 0.7 ? q / 0.7 : (1 - q) / 0.3;
          w *=
            1 + (d - 0.5) * (teeth > 1 ? 0.09 : 0.06) * ss(0.1, 0.25, t) * (1 - ss(0.85, 1, t)) * (a > 0.99 ? 1 : 0.3);
        }
        if (notch) {
          const d = Math.abs(t - notch.t) / notch.w;
          if (d < 1) w *= 1 - notch.d * (1 - d * d) * (1 - d * d * 0.5);
        }
        const x = a * w;
        let h = x * (lean * 0.6 + P.vee) - x * a * (P.vee * 0.9 + 0.12);
        h +=
          P.wamp *
          L *
          Math.sin(t * P.waves * TAU + P.wph[si] - a * 1.2) *
          a *
          a *
          ss(0.05, 0.3, t) *
          (1 - ss(0.85, 1, t));
        if (a > 0.85) h -= ((P.roll * (a - 0.85)) / 0.15) * w * 0.12;
        let c = 0;
        if (qh) {
          const pv = 0.55 + 0.9 * hash(pid, si, P.seed);
          c = Math.pow(Math.sin(Math.PI * fp), 0.8) * pv;
          if (grade === 0) {
            const rq = fract(a * 3.2 + hash(pid, 7, P.seed) + fp * 0.3);
            c *= 0.72 + 0.28 * Math.sin(Math.PI * rq);
          }
          const env =
            ss(0.02, 0.25, a) *
            (1 - 0.85 * ss(0.5 + 0.2 * hash(pid, 3, P.seed), 1, a)) *
            ss(0, 0.1, t) *
            (1 - ss(0.8, 1, t));
          c *= env;
          h += qh * c;
        }
        if (qh && a > 0.6)
          h += qh * 0.6 * Math.cos(TAU * (fp - 0.5)) * ss(0.6, 1, a) * ss(0.1, 0.3, t) * (1 - ss(0.8, 1, t));
        if (grade <= 1 && i === 0) h -= span * 0.08 * (1 - t);
        const q = t * NS,
          qi = q < NS - 1 ? q | 0 : NS - 1,
          u = q - qi,
          e = qi * 9,
          xs = sg * x;
        const px =
          B[e] +
          (B[e + 9] - B[e]) * u +
          (B[e + 3] + (B[e + 12] - B[e + 3]) * u) * xs +
          (B[e + 6] + (B[e + 15] - B[e + 6]) * u) * h;
        const py =
          B[e + 1] +
          (B[e + 10] - B[e + 1]) * u +
          (B[e + 4] + (B[e + 13] - B[e + 4]) * u) * xs +
          (B[e + 7] + (B[e + 16] - B[e + 7]) * u) * h;
        const pz =
          B[e + 2] +
          (B[e + 11] - B[e + 2]) * u +
          (B[e + 5] + (B[e + 14] - B[e + 5]) * u) * xs +
          (B[e + 8] + (B[e + 17] - B[e + 8]) * u) * h;
        const onRib = grade <= 1 && i === 0;
        s[11] = tr0 * (onRib ? 0.7 : 1) * (qh ? 0.97 + 0.08 * c : 1.0);
        M.v(
          px,
          py,
          pz,
          B[e + 6],
          B[e + 7],
          B[e + 8],
          si ? 0.5 + 0.5 * a : 0.5 - 0.5 * a,
          t,
          1,
          cav * 0.6 * (c - 0.4) * (qh ? 1 : 0) + cav * 0.5 * (a - 0.5),
        );
      }
    }
    for (let j = 0; j < rows.length - 1; j++)
      for (let i = 0; i < W1 - 1; i++) {
        const a = b + j * W1 + i,
          c = a + W1;
        if (M.d[a * 21 + 7] === M.d[c * 21 + 7] && M.d[(a + 1) * 21 + 7] === M.d[(c + 1) * 21 + 7]) continue;
        M.q(a, a + 1, c + 1, c);
      }
    S.edge = { b, W1, n: rows.length, sg };
  });
  M.renorm(v0, i0, null, grade >= 3 ? 0.4 : 0.12);
  if (grade === 0) {
    const th = Math.max(0.0004, L * 0.008);
    M.leaf = false;
    for (const S of P.sides) {
      const { b, W1, n, sg } = S.edge;
      let pa = -1,
        pb = -1;
      for (let j = 0; j < n; j++) {
        const v = (b + j * W1 + W1 - 1) * 21,
          u = (b + j * W1 + W1 - 2) * 21,
          d = M.d;
        if (j && d[v + 7] === d[v - W1 * 21 + 7]) continue;
        let ox = d[v] - d[u],
          oy = d[v + 1] - d[u + 1],
          oz = d[v + 2] - d[u + 2];
        const m = Math.hypot(ox, oy, oz) || 1;
        ox /= m;
        oy /= m;
        oz /= m;
        for (let c = 0; c < 13; c++) s[c] = d[v + 8 + c];
        const nx = d[v + 3],
          ny = d[v + 4],
          nz = d[v + 5],
          X = d[v],
          Y = d[v + 1],
          Z = d[v + 2],
          uu = d[v + 6],
          vv = d[v + 7];
        const A = M.v(X, Y, Z, ox + nx * 0.5, oy + ny * 0.5, oz + nz * 0.5, uu, vv),
          B = M.v(
            X - nx * th - ox * th * 0.5,
            Y - ny * th - oy * th * 0.5,
            Z - nz * th - oz * th * 0.5,
            ox - nx * 0.3,
            oy - ny * 0.3,
            oz - nz * 0.3,
            uu,
            vv,
          );
        if (pa >= 0) M.q(pa, pb, B, A);
        pa = A;
        pb = B;
      }
    }
    M.leaf = true;
  }
  if (grade <= 1) {
    M.leaf = false;
    const n = grade === 0 ? 10 : 5,
      r0 = L * 0.016;
    let pa = -1;
    s[11] = l.ex[3] * 0.4;
    for (let j = -1; j <= n; j++) {
      const t = Math.max(0, (j / n) * 0.85),
        f = at(t);
      attr(t);
      s[11] = l.ex[3] * 0.4;
      const r = r0 * (1 - t * 0.95),
        p = j < 0 ? mad(mad(f.p, f.T, -L * 0.1), f.N, -L * 0.03) : mad(f.p, f.N, -r * 0.2);
      const dn = mul(f.N, -1),
        A = M.v(...mad(p, f.A, -r), ...mad(mul(f.A, -1), dn, 0.5), 0.48, t, 1.1);
      M.v(...mad(p, dn, r * 1.3), ...dn, 0.5, t, 1.1);
      M.v(...mad(p, f.A, r), ...mad(f.A, dn, 0.5), 0.52, t, 1.1);
      if (pa >= 0) {
        M.q(pa, pa + 1, A + 1, A);
        M.q(pa + 1, pa + 2, A + 2, A + 1);
      }
      pa = A;
    }
    M.leaf = true;
  }
  if (P.flip) M.turn(v0, i0);
}
