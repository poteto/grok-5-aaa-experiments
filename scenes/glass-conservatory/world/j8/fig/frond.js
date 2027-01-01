import {
  TAU,
  clamp,
  mix,
  ss,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix3,
  perp,
  turn,
  rng,
  noise,
  Mesh,
  spline,
  unflat,
  VF,
} from './kit.js';

export const FROND = {
  fill: 1.02,
  pitch: 0.66,
  lap: 1.0,
  form: 1.0,
  fold: 0.2,
  twist: 0.55,
  cup: 0.09,
  shingle: 0.1,
  keep: 1.0,
  cover: 1.04,
  depth: 0.12,
  gain: 1.0,
};

export function bindAt(ids, n, u, par) {
  const f = clamp(u) * n - 0.5,
    i = Math.floor(f);
  if (i < 0) return [ids[0], par, Math.min(1, f + 1 + (par ? 0.3 : 0))];
  if (i >= n - 1) return [ids[n - 1], ids[n - 1], 1];
  return [ids[i + 1], ids[i], f - i];
}

const NB = 6;
const near = (a, b) => Math.abs(a - b) < 0.003;

function fit(g) {
  const V = unflat(g.src, 10),
    X = g.X,
    Y0 = perp(g.up, X),
    Z0 = cross(X, Y0),
    L = g.pl;
  let nr = 0;
  while (nr + 1 < V.length && near(V[nr][6], 0.62) && near(V[nr + 1][6], 0.66)) nr += 2;
  const rib = [];
  for (let i = 0; i < nr; i += 2)
    rib.push({
      p: mix3(V[i], V[i + 1], 0.5),
      w: len(sub(V[i], V[i + 1])) / 2,
      g: V[i][8],
      ao: V[i][9],
      n: norm(V[i].slice(3, 6)),
    });
  const B = V.slice(nr),
    own = B.length > 20 && near(B[0][7], 0.05);
  let Q = B.map((v) => {
    const d = sub(v, g.base);
    return { a: dot(d, X) / L, y: dot(d, Y0), z: dot(d, Z0), v };
  });
  let my = 0,
    mz = 0;
  const mid = Q.filter((q) => q.a > 0.15 && q.a < 0.85),
    M = mid.length > 8 ? mid : Q;
  for (const q of M) {
    my += q.y / M.length;
    mz += q.z / M.length;
  }
  let yy = 0,
    zz = 0,
    yz = 0;
  for (const q of M) {
    const y = q.y - my,
      z = q.z - mz;
    yy += y * y;
    zz += z * z;
    yz += y * z;
  }
  let th = 0.5 * Math.atan2(2 * yz, zz - yy);
  th = clamp(th, -0.7, 0.7);
  const S = norm(add(mul(Z0, Math.cos(th)), mul(Y0, Math.sin(th)))),
    N = cross(S, X);
  const loc = (v) => {
    const d = sub(v, g.base);
    return { a: dot(d, X) / L, y: dot(d, N), z: dot(d, S), v };
  };
  Q = B.map(loc);
  const bin = (a) => clamp((a * NB) | 0, 0, NB - 1);
  const sm = (A, a) => {
    const f = clamp(a * NB - 0.5, 0, NB - 1),
      i = Math.min(NB - 2, f | 0);
    return A[i] + (A[i + 1] - A[i]) * (f - i);
  };
  let cy, cz;
  if (rib.length >= 2) {
    const R = rib.map((r) => loc(r.p));
    R[0].a = Math.min(R[0].a, 0.02);
    const tip = loc(B[B.length - 4]);
    if (tip.a > R[R.length - 1].a + 0.02) R.push(tip);
    const sp = spline(R.map((r) => [r.y, r.z, 0])),
      at2 = (a) => {
        let i = 0;
        while (i < R.length - 2 && R[i + 1].a < a) i++;
        return sp((i + clamp((a - R[i].a) / Math.max(1e-4, R[i + 1].a - R[i].a))) / (R.length - 1));
      };
    cy = (a) => at2(a)[0];
    cz = (a) => at2(a)[1];
  } else {
    const Y = new Float64Array(NB),
      Z = new Float64Array(NB),
      c = new Float64Array(NB);
    for (const q of Q) {
      const b = bin(q.a);
      Y[b] += q.y;
      Z[b] += q.z;
      c[b]++;
    }
    for (const A of [Y, Z]) {
      let last = null;
      for (let b = 0; b < NB; b++) {
        if (c[b]) {
          A[b] /= c[b];
          if (last == null) for (let k = 0; k < b; k++) A[k] = A[b];
          last = A[b];
        } else if (last != null) A[b] = last;
      }
    }
    cy = (a) => sm(Y, a) * ss(0, 0.25, a);
    cz = (a) => sm(Z, a) * ss(0, 0.25, a);
  }
  const at = (a) => mad(mad(mad(g.base, X, a * L), N, cy(a)), S, cz(a));
  const W = [new Float64Array(NB), new Float64Array(NB)];
  let xy = 0,
    xx = 0;
  for (const q of Q) {
    q.z -= cz(q.a);
    q.y -= cy(q.a);
    const s = q.z >= 0 ? 0 : 1,
      b = bin(q.a);
    W[s][b] = Math.max(W[s][b], Math.abs(q.z));
    if (q.a > 0.15 && q.a < 0.8) {
      xy += Math.abs(q.z) * q.y;
      xx += q.z * q.z;
    }
  }
  const roof = rib.length >= 2 && xx > 0 ? clamp(xy / xx, -0.6, 0.4) : 0;
  for (let s = 0; s < 2; s++)
    for (let b = 0; b < NB; b++) {
      const o = W[1 - s][b];
      if (!W[s][b]) W[s][b] = o || (b ? W[s][b - 1] : g.half[1]);
      W[s][b] = clamp(W[s][b], 0.003, L * 0.4);
    }
  for (let b = 0; b < NB; b++) {
    const m = (W[0][b] + W[1][b]) / 2;
    W[0][b] = mix(W[0][b], m, 0.25);
    W[1][b] = mix(W[1][b], m, 0.25);
  }
  for (const A of W) {
    const C = A.slice();
    for (let b = 1; b < NB - 1; b++) A[b] = Math.max(0.92 * C[b], 0.6 * C[b] + 0.2 * (C[b - 1] + C[b + 1]));
  }
  const reach = (a, s) => sm(W[s > 0 ? 0 : 1], a);
  const NA = 5,
    F = new Float64Array(NA * 2 * 10);
  for (const q of Q) {
    q.x = clamp(Math.abs(q.z) / reach(q.a, q.z || 1));
    q.n = norm(q.v.slice(3, 6));
    q.f = [q.n[0], q.n[1], q.n[2], q.v[8], q.v[9]];
  }
  for (let i = 0; i < NA; i++)
    for (let s = 0; s < 2; s++) {
      const a = (i + 0.5) / NA,
        o = (i * 2 + s) * 10;
      let w = 0,
        mx = 0,
        vx = 0;
      const m = [0, 0, 0, 0, 0],
        cv = [0, 0, 0, 0, 0];
      const each = (fn) => {
        for (const q of Q) {
          if (q.x > 0.12 && q.z >= 0 !== (s === 0)) continue;
          const da = (q.a - a) / 0.25;
          fn(q, Math.exp(-da * da) + 1e-4);
        }
      };
      each((q, k) => {
        w += k;
        mx += k * q.x;
        for (let c = 0; c < 5; c++) m[c] += k * q.f[c];
      });
      mx /= w;
      for (let c = 0; c < 5; c++) m[c] /= w;
      each((q, k) => {
        const d = q.x - mx;
        vx += k * d * d;
        for (let c = 0; c < 5; c++) cv[c] += k * d * (q.f[c] - m[c]);
      });
      for (let c = 0; c < 5; c++) {
        const sl = cv[c] / (vx + 0.01 * w);
        F[o + c] = m[c] - sl * mx;
        F[o + 5 + c] = sl;
      }
    }
  const field = (a, x, out) => {
    const fa = clamp(a * NA - 0.5, 0, NA - 1),
      i = Math.min(NA - 2, fa | 0),
      u = fa - i,
      o = (i * 2 + (x >= 0 ? 0 : 1)) * 10,
      t = clamp(Math.abs(x));
    for (let k = 0; k < 5; k++) out[k] = mix(F[o + k] + F[o + 5 + k] * t, F[o + 20 + k] + F[o + 25 + k] * t, u);
    return out;
  };
  let wmax = 0;
  for (let b = 0; b < NB; b++) wmax = Math.max(wmax, (W[0][b] + W[1][b]) / 2);
  let us = 0;
  for (const q of Q) us += q.z * (q.v[6] - 0.5);
  return {
    X,
    N,
    S,
    at,
    reach,
    field,
    wmax,
    roof,
    own,
    rib: rib.length >= 2 ? { w: rib[0].w, g: rib[1].g, ao: rib[1].ao } : null,
    us: us < 0 ? -1 : 1,
  };
}

export function layoutFrond(F, fi, K = FROND, sun = [0, 1, 0], eye = [0, 0.6, 2.4]) {
  const r = rng(300 + fi * 17),
    P = unflat(F.P);
  let rach = spline(P);
  if (F.rings) {
    const G = unflat(F.rings, 4),
      sp = spline(G.map((g) => g.slice(1)));
    rach = (u) => {
      let i = 0;
      while (i < G.length - 2 && G[i + 1][0] < u) i++;
      return sp((i + clamp((u - G[i][0]) / Math.max(1e-6, G[i + 1][0] - G[i][0]))) / (G.length - 1));
    };
  }
  const radius = (u) => mix(F.r0, F.r1, u);
  const list = F.pinnae.filter((g) => g.src);
  let gs = 0,
    gn = 0;
  for (const g of list)
    for (let i = 8; i < g.src.length; i += 10) {
      gs += g.src[i];
      gn++;
    }
  const gMean = gs / Math.max(1, gn);
  const struckAt = list.filter((g) => g.hit >= 0).map((g) => mad(g.base, g.X, g.pl * 0.5));
  const count = { 1: 0, '-1': 0 };
  let leads = 0;
  const pinnae = list.map((g) => {
    const f = fit(g),
      L = g.pl,
      side = g.side < 0 ? -1 : 1,
      k = count[side]++;
    const shift = sub(rach(g.u), f.at(0));
    let near = 1;
    const c = f.at(0.5);
    for (const s of struckAt) near = Math.min(near, len(sub(s, c)));
    const calm = g.hit >= 0 ? 0.15 : mix(0.4, 1, ss(0.05, 0.14, near));
    const lead = (k + (side > 0 ? 0 : 1) + fi) % 3 === 1 && L > 0.07,
      amp = K.form * calm * (lead ? 1.3 : 0.6) * r.range(0.9, 1.1);
    const toEye = norm(sub(eye, c)),
      face0 = dot(f.N, toEye),
      seen = (a) => {
        const d = dot(turn(f.N, f.X, a), toEye);
        return face0 < 0 ? -d : d;
      };
    let sgn = (k % 2 ? 1 : -1) * (r() < 0.2 ? -1 : 1);
    let tw = K.twist * amp * r.range(0.8, 1.15);
    const lit0 = dot(f.N, sun),
      lit = (a) => dot(turn(f.N, f.X, a), sun) * (lit0 < 0 ? -1 : 1);
    if (lead) {
      const up = lit(tw) > lit(-tw) ? 1 : -1;
      sgn = leads++ % 2 ? -up : up;
    }
    const floor = Math.min(Math.abs(face0) * 0.6, 0.22),
      low = Math.min(Math.abs(lit0) * 0.4, 0.1),
      ok = (a) => seen(a) >= floor && lit(a) >= low;
    if (!ok(sgn * tw) && ok(-sgn * tw)) sgn = -sgn;
    while (tw > 0.05 && !ok(sgn * tw)) tw *= 0.8;
    const twist = sgn * tw,
      roll = sgn * 0.1 * amp;
    const kind = r();
    const fold = -K.fold * amp * mix(0.8, 1.2, kind);
    const cup =
      (lead ? (r() < 0.5 ? 0.8 : -1) : r() < 0.5 ? 0.4 : -0.6) *
      K.cup *
      amp *
      r.range(0.85, 1.2) *
      (1 - 0.6 * ss(0.7, 0.92, g.u));
    const NF = 24,
      FR = [];
    for (let i = 0; i <= NF; i++) {
      const a = i / NF,
        t = norm(sub(f.at(Math.min(1, a + 0.1)), f.at(Math.max(0, a - 0.1))));
      const ang = roll * ss(0, 0.3, a) + twist * ss(0.05, 0.95, a),
        N0 = perp(f.N, t),
        N = turn(N0, t, ang);
      const lift = cup * L * ss(0.3, 1.1, a) ** 1.4 - cup * L * 0.3 * Math.sin(Math.PI * Math.min(1, a * 1.2));
      const o0 = mad(f.at(a), shift, 1 - ss(0, 0.3, a)),
        o = mad(o0, N0, lift);
      FR.push({ o, o0, t, N, S: cross(t, N), N0, S0: cross(t, N0) });
    }
    const frame = (a) => FR[clamp(Math.round(a * NF), 0, NF)];
    const centre = (a) => {
      const x = clamp(a) * NF,
        i = Math.min(NF - 1, x | 0);
      return mix3(FR[i].o, FR[i + 1].o, x - i);
    };
    const env = (a, s) => f.reach(a, s) * K.fill * (a < 0.75 ? 1 : Math.max(0.05, 1 - ((a - 0.75) / 0.29) ** 1.6));
    const surf = (a, x, h, out, plain) => {
      const q = clamp(a) * NF,
        i = Math.min(NF - 1, q | 0),
        u = q - i,
        A = FR[i],
        B = FR[i + 1];
      const ax = Math.abs(x),
        w = f.wmax,
        e = ss(0, 0.2, a),
        over = a > 1 ? (a - 1) * L : 0;
      const bend =
        f.roof * ax * ss(0, 0.1, a) + (plain ? 0 : fold * e * (ax * 0.9 + (0.25 * ax * ax) / w - 0.35 * w * e)) + h;
      const AS = plain ? A.S0 : A.S,
        BS = plain ? B.S0 : B.S,
        AN = plain ? A.N0 : A.N,
        BN = plain ? B.N0 : B.N,
        AO = plain ? A.o0 : A.o,
        BO = plain ? B.o0 : B.o;
      for (let c = 0; c < 3; c++)
        out[c] =
          mix(AO[c], BO[c], u) + mix(A.t[c], B.t[c], u) * over + mix(AS[c], BS[c], u) * x + mix(AN[c], BN[c], u) * bend;
      return out;
    };
    const pin = {
      g,
      f,
      L,
      frame,
      centre,
      env,
      surf,
      fold,
      twist,
      cup,
      amp,
      lead,
      leaves: [],
      hmax: f.wmax * K.fill,
      seed: g.seed,
    };
    const simple = L < 0.04,
      stop = 0.84,
      ph = r() * 40,
      slim = 1 - ss(0.012, 0.022, f.wmax);
    let a = Math.max(0.03, (radius(g.u) + 0.001) / L),
      n = 0;
    if (!simple)
      while (a < stop) {
        const hw = (env(a, 1) + env(a, -1)) / 2,
          pitch = clamp(hw * K.pitch * (1 - 0.15 * slim), 0.0055, 0.016);
        for (const sd of [1, -1]) {
          const aa = a + (sd > 0 ? 0 : (0.4 * pitch) / L);
          if (aa > stop) continue;
          const ang = mix(1.15, 0.8, ss(0.1, 0.9, aa)) - 0.1 * slim + r.g() * 0.03,
            h2 = env(Math.min(1, aa + (0.3 * hw) / L), sd);
          const len_ =
            (h2 / Math.sin(ang)) * 1.02 * r.range(0.97, 1.03) * (1 + 0.08 * (noise(aa * 3 + ph, sd + 5, 1) - 0.5));
          const wid = pitch * Math.sin(ang) * 0.5 * K.lap * r.range(0.95, 1.05);
          pin.leaves.push({
            a: aa,
            sd,
            ca: Math.cos(ang),
            sa: Math.sin(ang),
            L: len_,
            W: wid,
            sh: K.shingle * r.range(0.85, 1.15),
            arch: r.range(0.04, 0.06),
            slim,
          });
        }
        a += (pitch / L) * r.range(0.93, 1.07);
        n++;
      }
    const a0 = simple ? 0 : stop - 0.08;
    pin.leaves.push({
      a: a0,
      sd: 0,
      ca: 1,
      sa: 0,
      L: (1.02 - a0) * L,
      W: Math.max(0.002, ((env(a0 + 0.04, 1) + env(a0 + 0.04, -1)) / 2) * (simple ? 1 : 0.7)),
      sh: 0,
      arch: 0.03,
      tip: true,
    });
    pin.stop = simple ? 0.2 : stop;
    pin.n = n;
    return pin;
  });
  let drift = [0, 0, 0],
    wsum = 0;
  for (const p of pinnae)
    for (let i = 0; i < 6; i++)
      for (const s of [-0.6, 0.6]) {
        const a = 0.1 + i * 0.15;
        drift = mad(drift, added(p, a, s * p.env(a, s), Math.sign(s)), p.g.area);
        wsum += p.g.area;
      }
  drift = mul(drift, 1 / Math.max(1e-9, wsum));
  return { F, fi, rach, radius, pinnae, K, gMean, sun, drift };
}

function leafAX(p, q, v, x, o) {
  const s = v * q.L,
    w = x * q.W;
  const da = s * q.ca + w * q.sa * (q.tip ? 0 : 1),
    dx = q.tip ? w : q.sd * (s * q.sa - w * q.ca);
  o[0] = q.a + da / p.L;
  o[1] = dx;
  o[2] =
    q.L * q.arch * Math.sin(Math.PI * v * 0.85) +
    q.sh * w * ss(0, 0.4, v) +
    (q.tip ? 0.0004 : 0) +
    0.1 * Math.abs(w) * (q.tip ? 0.5 : 1);
  return o;
}
const tmp = [0, 0, 0];
export function leafPt(p, q, v, x, out) {
  leafAX(p, q, v, x, tmp);
  return p.surf(tmp[0], tmp[1], tmp[2], out);
}

const outline = (q, v) => {
  if (q.tip) return (1 - v) ** 0.8 * 1.05;
  const m = 0.4 - 0.15 * q.slim;
  return (
    (0.95 + 0.1 * ss(0, 0.2, v)) * (v < m ? 1 : Math.max(0, 1 - ((v - m) / (1 - m)) ** (1.6 - 0.4 * q.slim)) ** 0.85)
  );
};

const LV = [
  { rows: 8, cols: 2, lobe: 1 },
  { rows: 5, cols: 1, lobe: 1 },
  { rows: 3, cols: 1, lobe: 0 },
];

const SA = [0, 0, 0],
  SB = [0, 0, 0],
  SC = [0, 0, 0],
  SD = [0, 0, 0];
function slope(p, a, x, side, plain) {
  const e = 0.004,
    ea = e / p.L,
    x0 = side * Math.max(0.0005, Math.abs(x) - e),
    x1 = x0 + side * 2 * e;
  p.surf(a - ea, x, 0, SA, plain);
  p.surf(a + ea, x, 0, SB, plain);
  p.surf(a, x0, 0, SC, plain);
  p.surf(a, x1, 0, SD, plain);
  const fr = p.frame(a),
    n = norm(cross(sub(SD, SC), sub(SB, SA)));
  return dot(n, plain ? fr.N0 : fr.N) < 0 ? mul(n, -1) : n;
}
const added = (p, a, x, side) => sub(slope(p, a, x, side, false), slope(p, a, x, side, true));

function emitter(Lo, M, p) {
  const g = p.g,
    fl = new Float64Array(8);
  return (a, x, side, pt, tilt, uv, sh, tone = 0) => {
    const xr = side ? side * Math.max(1e-3, Math.abs(x) / p.f.reach(a, side)) : 1e-3;
    p.f.field(a, xr, fl);
    const fr = p.frame(a),
      old = norm([fl[0], fl[1], fl[2]]),
      dn = sub(side ? added(p, a, x, side) : mul(add(added(p, a, 0.004, 1), added(p, a, -0.004, -1)), 0.5), Lo.drift);
    const nn = norm(add(mad(mix3(fr.N0, old, Lo.K.keep), dn, Lo.K.gain), tilt));
    M.bind = bindAt(g.ids, g.n, dot(sub(pt, g.base), g.X) / g.pl, g.par);
    const k = (tone || fl[3]) / Lo.gMean;
    M.w = 1 + sh;
    return M.v(pt, nn, uv[0], uv[1], [0.027 * k, 0.05 * k, 0.019 * k], fl[4], 1, 0.3 + 4 * (Lo.fi + 1), p.seed, 0.5);
  };
}

function blade(Lo, M, p, q, sl, lv, wide, emit) {
  const S = LV[sl],
    rows = Math.max(2, Math.round(S.rows * clamp(q.L / 0.02, 0.6, 1.3))),
    cols = S.cols,
    W = cols * 2 + 1,
    base = M.n,
    pt = [0, 0, 0],
    o = [0, 0, 0];
  const fr = p.frame(q.a),
    D = norm(add(mul(fr.t, q.ca), mul(fr.S, q.sd * q.sa))),
    Bx = q.tip ? fr.S : norm(mad(mul(fr.t, q.sa), fr.S, -q.sd * q.ca));
  const sh = q.shade || [0, 0];
  const put = (v, x) => {
    leafAX(p, q, v, x, o);
    p.surf(o[0], o[1], o[2], pt);
    const tilt = mad(mul(Bx, -0.1 * x - q.sh * 0.5), D, (v - 0.45) * 0.2);
    const xr = clamp(o[1] / p.f.reach(o[0], o[1] || 1), -1.05, 1.05);
    const uv = q.tip
      ? [0.5 + 0.4 * x, 0.1 + 0.85 * v]
      : p.f.own
        ? [0.5 + 0.42 * x * q.sd, 0.05 + 0.85 * v]
        : [0.5 + 0.46 * xr * p.f.us, clamp(0.15 + 0.55 * o[0], 0.05, 0.95)];
    emit(o[0], o[1], q.sd || Math.sign(x), pt, tilt, uv, mix(sh[0], sh[1], v));
  };
  for (let j = 0; j < rows; j++) {
    const v = (j / rows) * 0.97,
      e = outline(q, v) * wide;
    for (let i = -cols; i <= cols; i++) {
      const s = i / cols;
      let k = e;
      if (S.lobe && Math.abs(i) === cols && j > 0 && (q.tip || (sl === 0 && q.L > 0.018)))
        k *= 1 - Lo.K.depth * (q.tip ? 2 : 1) * ((j + (i < 0 ? 1 : 0)) % (q.tip ? 2 : 3) === 1 ? 1 : 0);
      put(v, s * k);
    }
  }
  put(1, 0);
  const V = M.V,
    a = (base + cols) * VF,
    b = (base + cols + 1) * VF,
    c = (base + W + cols) * VF;
  const n = cross(
      [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]],
      [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]],
    ),
    flip = dot(n, fr.N) < 0;
  M.gridIdx(base, W - 1, rows - 1, lv, 1, 1, flip);
  const last = base + (rows - 1) * W,
    tip = M.n - 1;
  for (let i = 0; i < W - 1; i++)
    flip ? M.tri(last + i, tip, last + i + 1, lv) : M.tri(last + i, last + i + 1, tip, lv);
}

function midrib(Lo, M, p, lv, n, emit) {
  const R = p.f.rib;
  if (!R || p.L < 0.05) return;
  const base = M.n,
    pt = [0, 0, 0],
    fr = p.frame(0.5),
    w0 = clamp(R.w, 0.0006, 0.0014) * 0.8;
  for (let k = 0; k <= n; k++) {
    const a = (0.9 * k) / n,
      w = w0 * (1 - (0.8 * k) / n);
    for (const s of [-1, 1]) {
      p.surf(a, s * w, 0.0009, pt);
      emit(a, s * w, 0, pt, [0, 0, 0], [0.64 + 0.02 * s, 0.3 + 0.42 * a], p.sh(a, 0), R.g);
    }
  }
  M.gridIdx(base, 1, n, lv, 1, 1, M.faces(base, 1, n, fr.N));
}

function card(Lo, M, p, lv, teeth, wide, emit) {
  const base = M.n,
    n = teeth ? clamp(p.n * 2, 4, 24) : clamp(Math.round(p.L / 0.03), 3, 6),
    pt = [0, 0, 0],
    fr = p.frame(0.5);
  const put = (a, x) => {
    p.surf(a, x, 0.0005, pt);
    const xr = clamp(x / p.f.reach(a, x || 1), -1.05, 1.05);
    emit(
      a,
      x,
      Math.sign(x),
      pt,
      mul(fr.t, 0.05),
      [0.5 + 0.46 * xr * p.f.us, clamp(0.15 + 0.55 * a, 0.05, 0.95)],
      p.sh(a, xr),
    );
  };
  for (let k = 0; k <= n; k++) {
    const a = mix(0.02, 0.95, k / n),
      t = teeth && k % 2 ? 0.7 : 1,
      lead = (p.hmax * 0.4) / p.L;
    put(a + lead, -p.env(a + lead * 0.5, -1) * wide * t);
    put(a, 0);
    put(a + lead, p.env(a + lead * 0.5, 1) * wide * (teeth && !(k % 2) ? 0.7 : 1));
  }
  put(1.02, 0);
  const flip = M.faces(base, 2, n, fr.N);
  M.gridIdx(base, 2, n, lv, 1, 1, flip);
  const last = base + n * 3,
    tip = M.n - 1;
  for (let i = 0; i < 2; i++) flip ? M.tri(last + i, tip, last + i + 1, lv) : M.tri(last + i, last + i + 1, tip, lv);
}

function stem(Lo, M, lv, n, seg) {
  const F = Lo.F,
    base = M.n,
    c = [0.027, 0.05, 0.019];
  M.w = 1;
  for (let j = 0; j <= n; j++) {
    const a = j / n,
      o = Lo.rach(a),
      T = norm(sub(Lo.rach(Math.min(1, a + 0.01)), Lo.rach(Math.max(0, a - 0.01)))),
      N = perp(F.N, T),
      S = cross(T, N),
      R = Lo.radius(a);
    M.bind = bindAt(F.ids, F.n, a, 0);
    for (let i = 0; i <= seg; i++) {
      const t = ((i % seg) / seg) * TAU,
        d = add(mul(S, Math.sin(t)), mul(N, Math.cos(t)));
      M.v(mad(o, d, R), d, i / seg, a, c, F.stemAo ?? 0.86, 3, 0.3 + 4 * (Lo.fi + 1), F.stemSeed ?? 256, 0.5);
    }
  }
  const o = (base + (n >> 1) * (seg + 1) + (seg >> 1)) * VF;
  M.gridIdx(base, seg, n, lv, 1, 1, M.faces(base, seg, n, [M.V[o + 3], M.V[o + 4], M.V[o + 5]]));
}

export function area(M, lv, from = 0) {
  const V = M.V,
    I = M.I[lv].a;
  let s = 0;
  for (let t = from; t < M.I[lv].n; t += 3) {
    const a = I[t] * VF,
      b = I[t + 1] * VF,
      c = I[t + 2] * VF;
    if (V[a + 16] > 2.5) continue;
    const ux = V[b] - V[a],
      uy = V[b + 1] - V[a + 1],
      uz = V[b + 2] - V[a + 2],
      wx = V[c] - V[a],
      wy = V[c + 1] - V[a + 1],
      wz = V[c + 2] - V[a + 2];
    s += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
  }
  return s;
}

function sunShade(Lo) {
  const L = norm(Lo.sun),
    X = norm(cross(L, Math.abs(L[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])),
    Y = cross(L, X),
    cell = 0.004,
    G = new Map(),
    p = [0, 0, 0];
  const key = (i, j) => (i + 2048) * 4096 + j + 2048,
    at = (q) => [Math.floor(dot(q, X) / cell), Math.floor(dot(q, Y) / cell), dot(q, L)];
  Lo.pinnae.forEach((pin, pi) => {
    const na = Math.ceil((pin.L / cell) * 1.5),
      nx = Math.max(1, Math.ceil((pin.hmax / cell) * 1.5));
    for (let i = 0; i <= na; i++)
      for (let j = -nx; j <= nx; j++) {
        const a = i / na,
          [u, v, h] = at(pin.surf(a, (j / nx) * pin.env(a, j || 1) * 0.9, 0, p)),
          k = key(u, v),
          c = G.get(k);
        if (!c) G.set(k, [h, pi]);
        else if (h > c[0]) {
          c[0] = h;
          c[1] = pi;
        }
      }
  });
  const vis = (q, pi) => {
    const [i, j, h] = at(q);
    let o = 0,
      n = 0;
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++) {
        const w = 1 / (1 + 0.5 * (a * a + b * b));
        n += w;
        const c = G.get(key(i + a, j + b));
        if (!c || c[1] === pi) continue;
        const up = c[0] - h;
        o += w * ss(0.003, 0.01, up) * (1 - 0.6 * ss(0.06, 0.2, up));
      }
    return o / n;
  };
  let sum = 0,
    n = 0;
  Lo.pinnae.forEach((pin, pi) => {
    for (const q of pin.leaves) {
      q.shade = [vis(leafPt(pin, q, 0.15, 0, p), pi), vis(leafPt(pin, q, 0.8, 0, p), pi)];
      sum += q.shade[1];
      n++;
    }
    const tab = [];
    for (let i = 0; i <= 8; i++)
      for (const x of [-0.8, 0, 0.8]) tab.push(vis(pin.surf(i / 8, x * pin.env(i / 8, x || 1), 0, [0, 0, 0]), pi));
    pin.sh = (a, x) => tab[Math.round(clamp(a) * 8) * 3 + (x < -0.3 ? 0 : x > 0.3 ? 2 : 1)];
  });
  Lo.shade = sum / Math.max(1, n);
}

export function meshFrond(Lo, M, levels = 5) {
  const F = Lo.F;
  sunShade(Lo);
  const areas = [],
    groups = [
      { c: Lo.rach(0.5), r: F.L * 0.5, lv: [] },
      ...Lo.pinnae.map((p) => ({ c: p.centre(0.5), r: p.L * 0.55 + p.hmax, lv: [] })),
    ];
  const SEG = [
    [60, 8],
    [36, 6],
    [24, 5],
    [14, 4],
    [10, 3],
  ];
  const one = (T, p, lv, w) => {
    const em = emitter(Lo, T, p);
    if (lv < 3) {
      for (const q of p.leaves) blade(Lo, T, p, q, lv, lv, w, em);
      midrib(Lo, T, p, lv, [10, 6, 4][lv], em);
    } else card(Lo, T, p, lv, lv === 3, w, em);
  };
  const sample = Lo.pinnae.filter((_, i) => i % 3 === 1),
    want = sample.reduce((s, p) => s + p.g.area, 0) * Lo.K.cover,
    wide = [];
  const trial = (lv, w) => {
    const T = new Mesh(levels, 4096);
    for (const p of sample) one(T, p, lv, w);
    return area(T, lv);
  };
  for (let lv = 0; lv < levels; lv++) {
    let w = lv < 3 ? 1 : 0.85;
    for (let it = 0; it < 2; it++)
      w = clamp((w * want * (lv < 3 ? 1 : 0.9)) / Math.max(1e-9, trial(lv, w)), lv < 3 ? 0.85 : 0.6, 1.4);
    wide.push(w);
  }
  const mark = (g, lv, from) => (groups[g].lv[lv] = [from, M.I[lv].n - from]);
  for (let lv = 0; lv < levels; lv++) {
    M.L = lv;
    const from = M.I[lv].n;
    stem(Lo, M, lv, ...SEG[lv]);
    mark(0, lv, from);
    Lo.pinnae.forEach((p, i) => {
      const s0 = M.I[lv].n;
      one(M, p, lv, wide[lv]);
      mark(i + 1, lv, s0);
    });
    areas.push(area(M, lv, from));
  }
  Lo.groups = groups;
  Lo.wide = wide;
  return areas;
}
