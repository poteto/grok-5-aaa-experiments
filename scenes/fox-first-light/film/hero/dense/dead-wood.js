import {
  TAU,
  PI,
  clamp,
  sat,
  lerp,
  sstep,
  angd,
  rng,
  add,
  sub,
  mul,
  dot,
  cross,
  len,
  norm,
  mix3,
  UP,
  perp,
  noise3,
  ihash,
  MAT,
  grid,
} from '../gen/core.js';
import { radial, thetaOf, WOOD_AVG, gridNormals, centerline } from '../gen/mesh.js';
import { fracture, woodTint } from '../gen/parts.js';
import { UV_M } from '../gen/shade.js';

const wv = (M, p, c, ao, u, v, rot = 0.5, rad = 0, face = 0, snow = 0) =>
  M.v(p[0], p[1], p[2], c[0], c[1], c[2], 0.88, ao, MAT.WOOD, u, v, rot, rad, snow, face);

export function woodField(A, wins, cam, seed, K = 1, o = {}) {
  const R = rng(seed * 71 + 3),
    r0 = A.C.at(A.L * 0.4).r,
    circ = TAU * r0,
    sd = seed * 3.1;
  const arc = (th) => ((((th / TAU) % 1) + 1) % 1) * circ;
  const da = (a, b) => {
    const d = a - b;
    return d - circ * Math.round(d / circ);
  };
  const W = wins.map((w) => ({ ...w, a: arc(w.th), sd: R() * 40 }));
  const splits = [];
  const split = (s, a, l, w, d, end = 0) =>
    splits.push({
      end,
      s0: s - l / 2,
      s1: s + l / 2,
      a,
      w,
      d: d * K,
      sd: R() * 50,
      drift: R.gauss() * 0.04,
      step: R.gauss() * 0.009 * K,
    });
  const solid = o.solid || 0;
  if (solid) {
    for (const w of W)
      for (let i = 0; i < Math.max(1, Math.round(w.w / 0.04)); i++)
        split(
          w.s + R.gauss() * w.l * 0.15,
          w.a + R.range(-0.6, 0.6) * w.w,
          w.l * R.range(0.7, 1.2),
          R.range(0.01, 0.016),
          R.range(0.015, 0.03),
        );
    for (let i = 0; i < 3; i++) {
      const l = R.range(0.12, 0.25);
      if (A.start === 'break') split(l / 2 - 0.04, R() * circ, l, R.range(0.01, 0.016), R.range(0.015, 0.025), 1);
    }
    for (let i = 0; i < 3; i++) {
      const l = R.range(0.15, 0.35);
      if (A.end === 'break') split(A.L - l / 2 + 0.04, R() * circ, l, R.range(0.008, 0.014), R.range(0.012, 0.022));
    }
  } else {
    for (const w of W) {
      const n = Math.max(1, Math.round(w.w / 0.03));
      for (let i = 0; i < n; i++)
        split(
          w.s + R.gauss() * w.l * 0.3,
          w.a + R.range(-0.8, 0.8) * w.w,
          w.l * R.range(1.0, 1.8),
          R.range(0.011, 0.02),
          R.range(0.02, 0.045),
        );
    }
    for (let i = 0; i < 3; i++) {
      const l = R.range(0.25, 0.6);
      split(l / 2 - 0.05, R() * circ, l, R.range(0.013, 0.024), R.range(0.03, 0.05), 1);
    }
    for (let i = 0; i < 2; i++) {
      const l = R.range(0.2, 0.6);
      split(A.L - l / 2 + 0.05, R() * circ, l, R.range(0.008, 0.016), R.range(0.015, 0.03));
    }
  }
  const ca = arc(cam);
  if (!solid)
    for (let i = 0; i < Math.round(A.L * 0.3); i++)
      split(
        R.range(0.3, A.L - 0.3),
        ca + R.gauss() * 0.1,
        R.range(0.25, 0.5),
        R.range(0.011, 0.016),
        R.range(0.02, 0.03),
        1,
      );
  const tears = [];
  for (let i = 0; i < A.L * (solid ? 1.5 : 2.5); i++)
    tears.push({
      s: R.range(solid ? 0.4 : 0, A.L),
      a: ca + R.gauss() * 0.2,
      l: R.range(0.04, 0.11),
      h: R.range(0.006, 0.012) * K * (solid ? 0.8 : 1),
      dir: R.sign(),
      run: R.range(0.04, 0.09),
      sk: R.gauss() * 0.5,
    });
  const bs = 0.1,
    nb = Math.ceil(A.L / bs) + 2,
    bins = Array.from({ length: nb }, () => ({ w: [], s: [], t: [] }));
  const put = (key, it, s0, s1) => {
    for (let b = Math.max(0, Math.floor(s0 / bs)); b <= Math.min(nb - 1, Math.floor(s1 / bs)); b++)
      bins[b][key].push(it);
  };
  for (const w of W) put('w', w, w.s - w.l * 1.5, w.s + w.l * 1.5);
  for (const q of splits) put('s', q, q.s0, q.s1);
  for (const t of tears) put('t', t, t.s - 0.2, t.s + 0.2);
  const rag = o.rag || 0,
    bold = o.bold ?? 1,
    pitch = (o.pitch ?? 0.032) * (bold > 1 ? 1.4 : 1),
    ng = Math.max(8, Math.round(circ / pitch));
  const res = { d: 0, bare: 0, cav: 0, rim: 0, hi: 0 };
  const winQ = (w, s, a) => {
    const e = (s - w.s) / w.l;
    if (e < -1.5 || e > 1.5) return 9;
    const x = da(a, w.a) / w.w;
    if (x < -1.7 || x > 1.7) return 9;
    const n = solid
      ? 0.22 * noise3(s * 4, x * 2, w.sd) +
        0.08 * noise3(s * 12, a * 30, w.sd + 1) +
        0.06 * (ihash(Math.floor(a / 0.04), w.sd | 0, 3) - 0.5)
      : 0.32 * noise3(s * 5, x * 2.5, w.sd) +
        0.16 * noise3(s * 14, a * 40, w.sd + 1) +
        0.12 * (ihash(Math.floor(a / 0.03), w.sd | 0, 3) - 0.5);
    return Math.pow(Math.abs(e) ** 2.4 + Math.abs(x) ** 2.2, 0.43) + n;
  };
  res.at = (s, th, loss0 = 0) => {
    const a = arc(th),
      B = bins[clamp(Math.floor(s / bs), 0, nb - 1)];
    let bare = 0,
      rim = 0,
      d = 0,
      cav = 0,
      deep = 0;
    for (const w of B.w) {
      const q = winQ(w, s, a);
      if (q > 1.4) continue;
      const m = sstep(1.03, 0.95, q);
      if (m > bare) bare = m;
      rim = Math.max(rim, sstep(1.35, 1.03, q) * (1 - m));
      deep = Math.max(deep, w.d * sstep(1.0, 0.5, q));
    }
    const wood = Math.max(bare, sstep(0.6, 0.95, loss0) * (solid ? 0.3 * bold : 0.5));
    d -= (solid ? 0.009 : 0.013) * Math.min(bold, 1.4) * K * bare + deep;
    d += (solid ? 0.004 : 0.006) * K * rim * rim;
    let hi = 0;
    if (wood > 0.01) {
      const g =
        (a / circ) * ng +
        1.2 * noise3(s * 1.5, a * 6, sd) +
        0.3 * noise3(s * 6, a * 20, sd + 2) +
        (rag ? 1.6 * noise3(s * 2.2, a * 9, sd + 20) + 0.5 * noise3(s * 9, a * 14, sd + 21) : 0);
      const gi = Math.floor(g),
        gf = g - gi,
        gk = ((gi % ng) + ng) % ng;
      const amp =
        (0.3 + 0.9 * ihash(gk, 1, seed)) *
        sstep(-0.2, 0.4, noise3(s * 3, gk * 1.7, sd + 5)) *
        lerp(0.35, 1.3, sstep(-0.3, 0.3, noise3(s * 1.6, a * 3, sd + 12)));
      const ridge = sstep(0.0, 0.35, gf) * sstep(1.0, 0.6, gf);
      d += (ridge - 0.6) * (solid ? 0.007 : 0.01) * bold * amp * wood * K;
      cav = Math.max(cav, (1 - ridge) * 0.45 * amp * wood);
      hi = ridge * amp * wood;
      const rot = (o.rot ?? 1) * sstep(0.3, 0.6, noise3(s * 1.8, a * 4, sd + 9)) * wood;
      if (rot > 0.01) {
        const lane = Math.floor(a / 0.045),
          cl = 0.05 + 0.06 * ihash(lane, 2, seed),
          cs = s / cl + ihash(lane, 3, seed) * 7 + 0.3 * noise3(a * 20, s * 3, sd);
        const ci = Math.floor(cs),
          cf = cs - ci,
          e = Math.min(cf, 1 - cf) * cl;
        const cut = sstep(0.014, 0.003, e) * rot * (ihash(lane, Math.round(cs), seed + 8) < 0.6 ? 1 : 0);
        d += (ihash(lane, ci, seed + 4) - 0.5) * 0.012 * rot * K - cut * 0.014 * K;
        cav = Math.max(cav, cut * 0.8);
      }
    }
    for (const q of B.s) {
      if (s < q.s0 || s > q.s1) continue;
      const t = (s - q.s0) / (q.s1 - q.s0),
        x0 = da(a, q.a);
      if (x0 > 0.08 || x0 < -0.08) continue;
      const x =
        x0 -
        q.drift * (s - q.s0) -
        (rag ? 0.02 * noise3(s * 6, q.sd, 1) + 0.006 * noise3(s * 20, q.sd, 3) : 0.008 * noise3(s * 7, q.sd, 1));
      const tp = Math.sin(t * PI) ** 0.6,
        w = (q.w * (0.4 + 0.6 * tp) + 0.003) * (1 + 0.45 * noise3(s * 5, q.sd, 7));
      const k = ((q.end ? (solid ? 0.4 : 0.6) : solid ? 0 : 0.1) * (1 - wood) + wood) * tp;
      const g = sat(1 - Math.abs(x) / (w * (x > 0 ? 1.9 : 1.2)));
      d -= q.d * g * k * (bold > 1 ? 1 + 0.4 * (bold - 1) * wood : 1) * (rag ? 0.6 + 0.6 * noise3(s * 8, q.sd, 9) : 1);
      d += q.step * (solid ? 0.4 : 1) * k * sstep(0.06, 0.0, Math.abs(x)) * Math.sign(x);
      cav = Math.max(cav, g * Math.min(1, k * 1.4));
    }
    if (wood < 0.9)
      for (const t of B.t) {
        const x = da(a, t.a);
        if (Math.abs(x) > t.l) continue;
        const y = (s - t.s - t.sk * x) * t.dir;
        if (y < -0.02 || y > t.run) continue;
        const k = (1 - (x / t.l) ** 2) * (1 - wood);
        const lift = y >= 0 ? (1 - y / t.run) ** 1.5 : sstep(-0.02, 0, y) * 0.8;
        d += t.h * (lift * 0.5 - 0.6 * sstep(0.03, 0.0, Math.abs(y + 0.012))) * k;
        cav = Math.max(cav, sstep(0.022, 0.004, Math.abs(y + 0.012)) * (solid ? 0.35 : 0.6) * k);
      }
    res.d = d;
    res.bare = bare;
    res.cav = cav;
    res.rim = rim;
    res.hi = hi;
    return res;
  };
  res.wins = W;
  res.splits = splits;
  res.circ = circ;
  res.arc = arc;
  return res;
}

export function blade(M, a, b, w, th, side, c, R, o = {}) {
  const d = sub(b, a),
    L = len(d);
  if (L < 1e-3) return;
  const ax = mul(d, 1 / L),
    s1 = norm(add(side, ax, -dot(side, ax))),
    s2 = cross(ax, s1);
  const segs = o.segs ?? clamp(Math.round(L / 0.03), 3, 10),
    bend = o.bend || [0, 0, 0],
    sd = R() * 50;
  const tipK = o.tip ?? R.range(0.1, 0.45),
    tw = R.gauss() * 0.3,
    skew = R.gauss() * 0.5;
  const sec = [
    [1, 0],
    [0.55, 1],
    [-0.5, 0.9],
    [-1, 0.1],
    [-0.5, -1],
    [0.6, -0.85],
  ].map(([x, y]) => [x * R.range(0.85, 1.15), y * R.range(0.8, 1.2)]);
  const jk = o.jag ?? 1,
    jag = sec.map(([x]) => ((0.5 + 0.5 * x * Math.sign(skew || 1)) * Math.abs(skew) * 0.5 + R() * 0.12) * jk);
  const notch = R.range(0.3, 0.8),
    nside = R.sign();
  const P = [];
  for (let j = 0; j <= segs; j++) {
    const t = j / segs,
      k = lerp(1, tipK, Math.pow(t, 1.4)) * (1 + (o.rag ? 0.3 : 0.12) * noise3(t * (o.rag ? 6 : 4), sd, 0));
    const ctr = add(add(a, d, t), bend, t * t),
      an = tw * t,
      cs = Math.cos(an),
      sn = Math.sin(an);
    const e1 = add(mul(s1, cs), s2, sn),
      e2 = add(mul(s2, cs), s1, -sn);
    P.push(
      sec.map(([x, y], i) => {
        const kx = x * nside > 0 && t > notch ? (o.notch ?? 0.6) : 1;
        const back = j === segs ? -jag[i] * L : j === segs - 1 ? -jag[i] * L * 0.3 : 0;
        return add(add(add(ctr, e1, x * w * k * kx), e2, y * th * lerp(1, 0.5, t) * (0.6 + 0.4 * k)), ax, back);
      }),
    );
  }
  for (let i = 0; i < 6; i++) {
    const i2 = (i + 1) % 6,
      sh = o.even ? R.range(0.94, 1.08) : R.range(0.82, 1.15),
      out = sub(mix3(P[0][i], P[0][i2], 0.5), a);
    grid(
      M,
      1,
      segs,
      (u, v, ii, jj) => {
        const k = sh * lerp(o.even ? 0.92 : 0.8, 1.12, v);
        return wv(
          M,
          P[jj][ii ? i2 : i],
          [c[0] * k, c[1] * k, c[2] * k],
          lerp(o.ao0 ?? 0.55, 1, sat(v * 1.3)),
          ((i + u) * w * 1.2) / UV_M + sd,
          (v * L) / UV_M,
          o.rot ?? 0.45,
        );
      },
      { out },
    );
  }
  const tc = P[segs].reduce((m, p) => add(m, p, 1 / 6), [0, 0, 0]);
  const ci = wv(M, tc, c, 1, sd, sd, o.rot ?? 0.45);
  M.setN(ci, ...ax);
  const ring = P[segs].map((p) => {
    const i = wv(M, p, c, 1, sd + p[0], sd + p[1], o.rot ?? 0.45);
    M.setN(i, ...ax);
    return i;
  });
  const flip = dot(cross(sub(P[segs][0], tc), sub(P[segs][1], tc)), ax) < 0;
  for (let i = 0; i < 6; i++) flip ? M.tri(ci, ring[(i + 1) % 6], ring[i]) : M.tri(ci, ring[i], ring[(i + 1) % 6]);
}

export function crease(M, v0, i0, deg = 45) {
  const v1 = M.n,
    i1 = M.ni,
    nv = v1 - v0,
    nt = (i1 - i0) / 3,
    lim = Math.cos((deg * PI) / 180);
  const FN = new Float32Array(nt * 3),
    FA = new Float32Array(nt),
    cnt = new Int32Array(nv + 1);
  const P = M.P,
    I = M.I;
  for (let t = 0; t < nt; t++) {
    const a = I[i0 + t * 3] * 3,
      b = I[i0 + t * 3 + 1] * 3,
      c = I[i0 + t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.hypot(x, y, z);
    FA[t] = l;
    if (l > 0) {
      FN[t * 3] = x / l;
      FN[t * 3 + 1] = y / l;
      FN[t * 3 + 2] = z / l;
    }
    for (let k = 0; k < 3; k++) cnt[I[i0 + t * 3 + k] - v0 + 1]++;
  }
  for (let v = 0; v < nv; v++) cnt[v + 1] += cnt[v];
  const fill = cnt.slice(0, nv),
    list = new Int32Array(nt * 3);
  for (let c = 0; c < nt * 3; c++) list[fill[I[i0 + c] - v0]++] = c;
  const copy = (v) => {
    const w = M.v(
      M.P[v * 3],
      M.P[v * 3 + 1],
      M.P[v * 3 + 2],
      M.C[v * 3],
      M.C[v * 3 + 1],
      M.C[v * 3 + 2],
      M.R[v],
      M.AO[v],
      M.M[v],
      M.UV[v * 2],
      M.UV[v * 2 + 1],
      M.X[v * 4],
      M.X[v * 4 + 1],
      M.X[v * 4 + 2],
      M.X[v * 4 + 3],
    );
    M.B.copyWithin(w * 3, v * 3, v * 3 + 3);
    M.W[w] = M.W[v];
    M.K[w] = M.K[v];
    return w;
  };
  for (let v = 0; v < nv; v++) {
    const cs = Array.from(list.subarray(cnt[v], cnt[v + 1])).sort((p, q) => FA[(q / 3) | 0] - FA[(p / 3) | 0]);
    const G = [];
    for (const c of cs) {
      const t = (c / 3) | 0,
        x = FN[t * 3],
        y = FN[t * 3 + 1],
        z = FN[t * 3 + 2],
        w = FA[t];
      let best = null,
        bd = -3;
      for (const g of G) {
        const l = Math.hypot(g[0], g[1], g[2]) || 1,
          d = w > 0 ? (g[0] * x + g[1] * y + g[2] * z) / l : 1;
        if (d > bd) {
          bd = d;
          best = g;
        }
      }
      if (!best || (bd < lim && G.length < 3)) {
        best = [0, 0, 0, G.length ? copy(v0 + v) : v0 + v];
        G.push(best);
      }
      best[0] += x * w;
      best[1] += y * w;
      best[2] += z * w;
      M.I[i0 + c] = best[3];
    }
    for (const g of G) {
      const l = Math.hypot(g[0], g[1], g[2]);
      if (l > 1e-20) M.setN(g[3], g[0] / l, g[1] / l, g[2] / l);
      else M.setN(g[3], 0, 1, 0);
    }
  }
}

export function denseBreak(M, ring, sg, seed, o = {}, edge = 0.008, K = 1) {
  const f = ring.f,
    R = rng(seed),
    r = f.r,
    d = mul(f.d, sg);
  const fall = o.dir ? thetaOf(f, o.dir) : R() * TAU;
  const T = o.T || fracture(seed, r, { fall, ...o });
  const age = o.age ?? 0.5;
  const ns = ring.sides,
    shell = new Float32Array(ns + 1);
  for (let k = 0; k <= ns; k++) {
    const i = (ring.v + k) * 3;
    shell[k] = len([M.P[i] - f.p[0], M.P[i + 1] - f.p[1], M.P[i + 2] - f.p[2]]);
  }
  const sm = new Float32Array(ns + 1),
    bw = Math.max(1, Math.round(ns / 60));
  for (let k = 0; k < ns; k++) {
    let m = 0;
    for (let q = -bw; q <= bw; q++) m += shell[(k + q + ns) % ns];
    sm[k] = m / (2 * bw + 1);
  }
  sm[ns] = sm[0];
  const sh = (th) => {
    let x = (th / TAU) % 1;
    if (x < 0) x += 1;
    x *= ns;
    const i = Math.min(ns - 1, x | 0);
    return lerp(sm[i], sm[i + 1], x - i);
  };
  const map = (x, y, e) => {
    const k = sh(Math.atan2(y, x));
    return [
      f.p[0] + (f.u[0] * x + f.v[0] * y) * k + d[0] * e,
      f.p[1] + (f.u[1] * x + f.v[1] * y) * k + d[1] * e,
      f.p[2] + (f.u[2] * x + f.v[2] * y) * k + d[2] * e,
    ];
  };
  const lift = o.lift ?? r * 0.25;
  const shards = [];
  for (let i = 0; i < (o.shards || 0); i++)
    shards.push({
      a: fall + PI + (i ? R.gauss() * 1.1 : R.gauss() * 0.3),
      w: R.range(0.25, 0.6),
      h: T.rise * (i ? R.range(0.5, 1.1) : 1.3),
      sl: R.gauss() * 0.5,
      d: R.range(0.25, 0.45),
    });
  const shard = (x, y) => {
    let v = 0;
    const th = Math.atan2(y, x),
      rad = Math.hypot(x, y);
    for (const q of shards) {
      const e = angd(th, q.a) / q.w + 0.15 * noise3(th * 6, q.a, 1);
      if (Math.abs(e) < 1 && rad > 1 - q.d)
        v = Math.max(
          v,
          q.h * (1 + q.sl * e) * (0.9 + 0.2 * noise3(e * 3, q.a, 5)) * sstep(1 - q.d, 1 - q.d + 0.12, rad),
        );
    }
    return v;
  };
  const sd = R() * 10,
    Q = rng(seed + 4242),
    isd = seed % 997;
  const bwid = clamp(0.022 / r, 0.08, 0.3),
    blen = bwid * 2.6;
  const checks = [];
  for (let i = 0; i < 5; i++) checks.push([Q() * TAU, Q.range(0.1, 0.5), Q.range(0.7, 1.1), Q.range(0.15, 0.3)]);
  let cav = 0;
  const H = (x, y) => {
    let h = Math.max(T.H(x, y) + lift, shards.length ? shard(x, y) : -1);
    const s = (x * T.ux + y * T.uy) / bwid,
      t = (-x * T.uy + y * T.ux) / blen;
    const sw = s + 0.4 * noise3(t * 0.8, sd, 3),
      si = Math.floor(sw),
      sf = sw - si;
    const tw = t + ihash(si, 1, isd) * 5,
      ti = Math.floor(tw),
      tf = tw - ti;
    const hb = ihash(si, ti, isd + 1) - 0.5,
      tilt = (ihash(si, ti, isd + 2) - 0.5) * 1.5;
    const e = Math.min(Math.min(sf, 1 - sf) * bwid, Math.min(tf, 1 - tf) * blen) * r;
    const seam = sstep(edge * 1.6, edge * 0.3, e);
    h += (hb * 0.35 + tilt * (tf - 0.5) * 0.3) * r * K - seam * r * 0.12 * K;
    cav = seam * 0.7 + sat(-hb * 2) * 0.4;
    const rad = Math.hypot(x, y),
      an = Math.atan2(y, x);
    for (const [ca, c0, c1, cd] of checks)
      if (rad > c0 && rad < c1) {
        const q = (rad - c0) / (c1 - c0),
          w = 0.012 * Math.sin(q * PI) + edge * 0.5,
          g = sstep(w * 1.5, w * 0.3, Math.abs(angd(an, ca + 0.1 * noise3(rad * 4, ca, 2))) * rad * r);
        h -= g * cd * r * K;
        cav = Math.max(cav, g);
      }
    return h;
  };
  const na = clamp(Math.round((TAU * r) / edge), 12, 200),
    nr = clamp(Math.round(r / edge), 4, 40),
    W = na + 1;
  const E = new Float32Array(W);
  for (let i = 0; i <= na; i++) {
    const th = ((i % na) / na) * TAU;
    E[i] = Math.max(0.004, H(Math.cos(th) * 0.97, Math.sin(th) * 0.97));
  }
  let emax = 0;
  for (const e of E) emax = Math.max(emax, e);
  const rows = clamp(Math.round(emax / (edge * 2)), 3, 24),
    barkK = o.bark ?? 0.6,
    v0 = M.n;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= na; i++) {
      const th = ((i % na) / na) * TAU,
        t = j / rows,
        e = E[i] * t - (j === 0 ? 0.012 : 0);
      const src = ring.v + Math.round(((i % na) / na) * ns);
      const gr = ((noise3(Math.cos(th) * r * 40, Math.sin(th) * r * 40, e * 6) * 0.006 * K) / r) * t;
      const inset = 1 - 0.04 * t - (j === 0 ? 0.015 : 0) + gr;
      const p = map(Math.cos(th) * inset, Math.sin(th) * inset, e);
      const vi = M.v(
        p[0],
        p[1],
        p[2],
        M.C[src * 3],
        M.C[src * 3 + 1],
        M.C[src * 3 + 2],
        Math.max(M.R[src], 0.6 + 0.4 * t),
        M.AO[src] * (1 + gr * r * 30),
        M.M[src],
        M.UV[src * 2],
        M.UV[src * 2 + 1] + (e * sg) / UV_M,
        M.X[src * 4],
        Math.max(M.X[src * 4 + 1], sat((1 - barkK) * 0.6 + t * t * 0.8 * (1.2 - barkK))),
        0,
        M.X[src * 4 + 3],
      );
      if (i === na) M.UV[vi * 2] = M.UV[(ring.v + ns) * 2];
      M.W[vi] = M.W[src];
      M.K[vi] = M.K[src];
      for (let c = 0; c < 3; c++) M.B[vi * 3 + c] = M.B[src * 3 + c];
    }
  const i0 = M.ni;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < na; i++) {
      const a = v0 + j * W + i;
      if (sg > 0) M.quad(a, a + 1, a + W + 1, a + W);
      else M.quad(a, a + W, a + W + 1, a + 1);
    }
  gridNormals(M, v0, rows + 1, na);
  if (sg < 0) for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
  const n = clamp(Math.round((2 * r) / edge), 6, 64),
    G = [];
  let hmin = 1e9,
    hmax = -1e9;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1,
        v = (j / n) * 2 - 1,
        s = u * Math.sqrt(1 - (v * v) / 2) * 0.975,
        t = v * Math.sqrt(1 - (u * u) / 2) * 0.975;
      const x = s * T.ux - t * T.uy,
        y = s * T.uy + t * T.ux;
      let e = H(x, y);
      const c = cav;
      if (i === 0 || j === 0 || i === n || j === n) {
        let q = ((Math.atan2(y, x) / TAU + 1) % 1) * na;
        const k = Math.min(na - 1, q | 0);
        e = lerp(E[k], E[k + 1], q - k);
      }
      G.push([x, y, e, c, s, t]);
      hmin = Math.min(hmin, e);
      hmax = Math.max(hmax, e);
    }
  const fv0 = M.n,
    fi0 = M.ni;
  grid(
    M,
    n,
    n,
    (u, v, i, j) => {
      const [x, y, e, c, s, t] = G[j * (n + 1) + i],
        p = map(x, y, e),
        rad = Math.hypot(x, y),
        rel = (e - hmin) / (hmax - hmin + 1e-6);
      const col = woodTint(
        sat(age + (1 - rad) * 0.35 - rel * 0.2 + 0.15 * noise3(s * 4, t * 2, sd)),
        (0.85 + 0.3 * noise3(s * 9, t * 3, sd + 2)) * (1 - 0.4 * c),
      );
      return wv(
        M,
        p,
        col,
        lerp(0.5, 1, sat(rel * 1.3 + rad * 0.3)) * (1 - 0.5 * c),
        (t * r) / UV_M + sd,
        (s * r + e) / UV_M,
        age,
        rad,
        1,
        (o.snow || 0) * sstep(0.3, 0.8, d[1]) * (1 - rel),
      );
    },
    { out: d },
  );
  crease(M, fv0, fi0, 50);
  const side = norm(sub(map(-T.uy, T.ux, 0), f.p));
  const flen = Math.min(o.flen ?? 0.8, 1.2),
    nf = Math.round((o.fibres ?? 10) * 1.5 * clamp(r / 0.12, 0.35, 1.3) * (o.more ?? 1));
  for (let i = 0; i < nf; i++) {
    const big = i < nf * 0.25;
    const s = lerp(-0.9, o.spread ?? 0.5, Q() ** 1.5),
      tm = Math.sqrt(Math.max(0, 0.86 - s * s)),
      t = Q.range(-tm, tm);
    const x = s * T.ux - t * T.uy,
      y = s * T.uy + t * T.ux,
      e = H(x, y);
    const rg = o.rag ? 1 : 0,
      L =
        r *
        flen *
        (big ? Q.range(0.8, 1.35) : 0.2 + 0.8 * Q() ** 2) *
        lerp(0.7, 1, sat(K)) *
        (rg ? Q.range(0.6, 1.0) : 1);
    const a = map(x, y, e - r * 0.25),
      outw = norm(sub(map(x, y, 0), f.p));
    let b = add(add(a, d, L + r * 0.25), outw, L * Q.range(-0.06, 0.16) + (o.splay || 0) * L);
    if (rg) b = add(add(b, side, L * Q.gauss() * 0.15), outw, L * Q.range(0, 0.15));
    const w = r * (big ? Q.range(0.13, 0.24) : Q.range(0.05, 0.13));
    const col = woodTint(sat(age + Q.range(-0.25, 0.12) + 0.15 * rg), Q.range(0.9, 1.15) * (rg ? 0.8 : 1));
    const sd2 = norm(add(side, cross(d, side), Q.gauss() * (rg ? 0.7 : 0.3)));
    blade(M, a, b, w, w * Q.range(0.3, 0.55), sd2, col, Q, {
      bend: mul(outw, L * Q.range(0, rg ? 0.2 : 0.1)),
      segs: big ? 8 : 4,
      rag: rg,
    });
    if (big)
      for (let k = 0; k < 2; k++) {
        const m = mix3(a, b, Q.range(0.4, 0.7));
        blade(
          M,
          m,
          add(add(m, d, L * Q.range(0.3, 0.6)), norm(add(outw, sd2, Q.gauss())), L * Q.range(0.08, 0.25)),
          w * 0.35,
          w * 0.2,
          sd2,
          col,
          Q,
          { segs: 3, tip: 0.1 },
        );
      }
  }
  return { T, map, H, d };
}

export function solidBreak(M, ring, sg, seed, o = {}, edge = 0.008, K = 1) {
  const f = ring.f,
    R = rng(seed),
    r = f.r,
    d = mul(f.d, sg);
  const fall = o.dir ? thetaOf(f, o.dir) : R() * TAU;
  const T0 = fracture(seed, r, { fall, ...o });
  const kp = o.keep ?? 0,
    T = fracture(seed, r, {
      fall,
      ...o,
      hollow: (o.hollow ?? 0.2) * lerp(0.4, 1, kp),
      block: (o.block ?? 1) * lerp(0.7, 1, kp),
      rough: (o.rough ?? 1) * lerp(0.8, 1, kp),
      rise: T0.rise * lerp(0.9, 1, kp),
    });
  const age = o.age ?? 0.5,
    tone = o.tone ?? 1.1;
  const ns = ring.sides,
    shell = new Float32Array(ns + 1);
  for (let k = 0; k <= ns; k++) {
    const i = (ring.v + k) * 3;
    shell[k] = len([M.P[i] - f.p[0], M.P[i + 1] - f.p[1], M.P[i + 2] - f.p[2]]);
  }
  const sm = new Float32Array(ns + 1),
    bw = Math.max(1, Math.round(ns / 40));
  for (let k = 0; k < ns; k++) {
    let m = 0;
    for (let q = -bw; q <= bw; q++) m += shell[(k + q + ns) % ns];
    sm[k] = m / (2 * bw + 1);
  }
  sm[ns] = sm[0];
  const sh = (th) => {
    let x = (th / TAU) % 1;
    if (x < 0) x += 1;
    x *= ns;
    const i = Math.min(ns - 1, x | 0);
    return lerp(sm[i], sm[i + 1], x - i);
  };
  const map = (x, y, e) => {
    const k = sh(Math.atan2(y, x));
    return [
      f.p[0] + (f.u[0] * x + f.v[0] * y) * k + d[0] * e,
      f.p[1] + (f.u[1] * x + f.v[1] * y) * k + d[1] * e,
      f.p[2] + (f.u[2] * x + f.v[2] * y) * k + d[2] * e,
    ];
  };
  const lift = o.lift ?? r * 0.25;
  const shards = [];
  for (let i = 0; i < (o.shards || 0); i++)
    shards.push({
      a: fall + PI + (i ? R.gauss() * 1.1 : R.gauss() * 0.3),
      w: R.range(0.25, 0.6) * lerp(1.25, 1, kp),
      h: T.rise * (i ? R.range(0.5, 1.1) : 1.3) * lerp(0.85, 1, kp),
      sl: R.gauss() * 0.5 * lerp(0.6, 1, kp),
      d: R.range(0.25, 0.45) + 0.08 * (1 - kp),
    });
  const shard = (x, y) => {
    let v = 0;
    const th = Math.atan2(y, x),
      rad = Math.hypot(x, y);
    for (const q of shards) {
      const e = angd(th, q.a) / q.w + 0.1 * noise3(th * 4, q.a, 1);
      if (Math.abs(e) < 1 && rad > 1 - q.d)
        v = Math.max(
          v,
          q.h * (1 + q.sl * e) * (0.92 + 0.12 * noise3(e * 2, q.a, 5)) * sstep(1 - q.d, 1 - q.d + 0.15, rad),
        );
    }
    return v;
  };
  const sd = R() * 10,
    Q = rng(seed + 777),
    isd = seed % 997;
  // how far the old break reached
  let reach = 0;
  for (let i = 0; i < 200; i++) {
    const a = i * 2.4,
      q = Math.sqrt((i + 0.5) / 200) * 0.95;
    reach = Math.max(reach, T0.H(Math.cos(a) * q, Math.sin(a) * q) + lift);
  }
  reach = Math.max(reach, o.shards ? T0.rise * 1.3 : 0) + r * Math.min(o.flen ?? 0.8, 1.2) * 0.5;
  const bwid = clamp(0.045 / r, 0.2, 0.5),
    blen = bwid * 2.2;
  const checks = [];
  for (let i = 0; i < 3; i++) checks.push([Q() * TAU, Q.range(0.2, 0.5), Q.range(0.8, 1.1), Q.range(0.1, 0.16)]);
  let cav = 0,
    blk = 0;
  const H = (x, y) => {
    let h = Math.max(T.H(x, y) + lift, shards.length ? shard(x, y) : -1);
    const s = (x * T.ux + y * T.uy) / bwid,
      t = (-x * T.uy + y * T.ux) / blen;
    const sw = s + 0.25 * noise3(t * 0.8, sd, 3),
      si = Math.floor(sw),
      sf = sw - si;
    const tw = t + ihash(si, 1, isd) * 5,
      ti = Math.floor(tw),
      tf = tw - ti;
    const hb = ihash(si, ti, isd + 1) - 0.5,
      tilt = ihash(si, ti, isd + 2) - 0.5;
    const e = Math.min(Math.min(sf, 1 - sf) * bwid, Math.min(tf, 1 - tf) * blen) * r;
    const seam = sstep(edge * 1.8, edge * 0.3, e);
    h += (hb * 0.16 + tilt * (tf - 0.5) * 0.15) * r * K - seam * r * 0.06 * K;
    cav = seam * 0.5;
    blk = hb;
    const rad = Math.hypot(x, y),
      an = Math.atan2(y, x);
    for (const [ca, c0, c1, cd] of checks)
      if (rad > c0 && rad < c1) {
        const q = (rad - c0) / (c1 - c0),
          w = 0.01 * Math.sin(q * PI) + edge * 0.5,
          g = sstep(w * 1.5, w * 0.3, Math.abs(angd(an, ca + 0.1 * noise3(rad * 4, ca, 2))) * rad * r);
        h -= g * cd * r * K;
        cav = Math.max(cav, g * 0.7);
      }
    return Math.max(h, 0.004);
  };
  const na = clamp(Math.round((TAU * r) / edge), 12, 200),
    W = na + 1;
  const E = new Float32Array(W);
  for (let i = 0; i <= na; i++) {
    const th = ((i % na) / na) * TAU;
    E[i] = H(Math.cos(th) * 0.97, Math.sin(th) * 0.97);
  }
  let emax = 0;
  for (const e of E) emax = Math.max(emax, e);
  const rows = clamp(Math.round(emax / (edge * 2)), 3, 24),
    barkK = o.bark ?? 0.6,
    v0 = M.n;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= na; i++) {
      const th = ((i % na) / na) * TAU,
        t = j / rows,
        e = E[i] * t - (j === 0 ? 0.012 : 0);
      const src = ring.v + Math.round(((i % na) / na) * ns);
      const gr = ((noise3(Math.cos(th) * r * 25, Math.sin(th) * r * 25, e * 5) * 0.004 * K) / r) * t;
      const inset = 1 - 0.04 * t - (j === 0 ? 0.015 : 0) + gr;
      const p = map(Math.cos(th) * inset, Math.sin(th) * inset, e);
      const vi = M.v(
        p[0],
        p[1],
        p[2],
        M.C[src * 3],
        M.C[src * 3 + 1],
        M.C[src * 3 + 2],
        Math.max(M.R[src], 0.6 + 0.4 * t),
        M.AO[src],
        M.M[src],
        M.UV[src * 2],
        M.UV[src * 2 + 1] + (e * sg) / UV_M,
        M.X[src * 4],
        Math.max(M.X[src * 4 + 1], sat((1 - barkK) * 0.6 + t * t * 0.8 * (1.2 - barkK))),
        0,
        M.X[src * 4 + 3],
      );
      if (i === na) M.UV[vi * 2] = M.UV[(ring.v + ns) * 2];
      M.W[vi] = M.W[src];
      M.K[vi] = M.K[src];
      for (let c = 0; c < 3; c++) M.B[vi * 3 + c] = M.B[src * 3 + c];
      const ls = M.X[vi * 4 + 1];
      for (let c = 0; c < 3; c++) M.C[vi * 3 + c] = lerp(M.C[vi * 3 + c], WOOD_AVG[c], ls * 0.7);
    }
  const i0 = M.ni;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < na; i++) {
      const a = v0 + j * W + i;
      if (sg > 0) M.quad(a, a + 1, a + W + 1, a + W);
      else M.quad(a, a + W, a + W + 1, a + 1);
    }
  gridNormals(M, v0, rows + 1, na);
  if (sg < 0) for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
  const n = clamp(Math.round((2 * r) / edge), 6, 64),
    G = [];
  let hmin = 1e9,
    hmax = -1e9;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1,
        v = (j / n) * 2 - 1,
        s = u * Math.sqrt(1 - (v * v) / 2) * 0.975,
        t = v * Math.sqrt(1 - (u * u) / 2) * 0.975;
      const x = s * T.ux - t * T.uy,
        y = s * T.uy + t * T.ux;
      let e = H(x, y);
      const c = cav,
        b = blk;
      if (i === 0 || j === 0 || i === n || j === n) {
        let q = ((Math.atan2(y, x) / TAU + 1) % 1) * na;
        const k = Math.min(na - 1, q | 0);
        e = lerp(E[k], E[k + 1], q - k);
      }
      G.push([x, y, e, c, s, t, b]);
      hmin = Math.min(hmin, e);
      hmax = Math.max(hmax, e);
    }
  const fv0 = M.n,
    fi0 = M.ni;
  grid(
    M,
    n,
    n,
    (u, v, i, j) => {
      const [x, y, e, c, s, t, b] = G[j * (n + 1) + i],
        p = map(x, y, e),
        rad = Math.hypot(x, y),
        rel = (e - hmin) / (hmax - hmin + 1e-6);
      const col = woodTint(
        sat(age + (1 - rad) * 0.3 - rel * 0.2 + 0.15 * noise3(s * 4, t * 2, sd)),
        tone * (0.92 + 0.2 * noise3(s * 9, t * 3, sd + 2) + 0.15 * b) * (1 - 0.2 * c),
      );
      return wv(
        M,
        p,
        col,
        lerp(0.55, 1, sat(rel * 1.3 + rad * 0.3)) * (1 - 0.3 * c),
        (t * r) / UV_M + sd,
        (s * r + e) / UV_M,
        age,
        rad,
        1,
        (o.snow || 0) * sstep(0.3, 0.8, d[1]) * (1 - rel),
      );
    },
    { out: d },
  );
  crease(M, fv0, fi0, 50);
  const side = norm(sub(map(-T.uy, T.ux, 0), f.p)),
    flen = Math.min(o.flen ?? 0.8, 1.2),
    nb = o.blades ?? 5,
    put = [];
  for (let i = 0, tries = 0; i < nb && tries < 80; tries++) {
    const s = lerp(-0.75, 0.1, Q() ** 1.5),
      tm = Math.sqrt(Math.max(0, 0.62 - s * s)),
      t = Q.range(-tm, tm);
    if (put.some((q) => Math.hypot(q[0] - s, q[1] - t) < 0.42)) continue;
    put.push([s, t]);
    i++;
    const x = s * T.ux - t * T.uy,
      y = s * T.uy + t * T.ux,
      e = H(x, y);
    const L = Math.max(r * 0.2, Math.min(r * flen * Q.range(0.6, 1.0) * lerp(0.7, 1, sat(K)), reach - e));
    const a = map(x, y, e - r * 0.3),
      outw = norm(sub(map(x, y, 0), f.p));
    const b = add(add(a, d, L + r * 0.3), outw, L * Q.range(-0.08, 0.06));
    const w = r * Q.range(0.22, 0.34);
    const col = woodTint(sat(age + Q.range(-0.25, 0.05)), tone * Q.range(1.0, 1.12));
    const sd2 = norm(add(side, cross(d, side), Q.gauss() * 0.25));
    blade(M, a, b, w, w * Q.range(0.38, 0.55), sd2, col, Q, {
      segs: 5,
      tip: Q.range(0.45, 0.7),
      jag: 0.8,
      notch: 0.7,
      even: 1,
      ao0: 0.65,
      rot: 0.5,
    });
  }
  return { T, map, H, d, reach };
}

export function sheet(M, C, surf, s, th, w, h, R, o = {}) {
  const f0 = C.at(s),
    r = f0.r,
    sg = o.sg ?? R.sign(),
    sd = R() * 90;
  const nu = o.nu ?? 22,
    nv = o.nv ?? clamp(Math.round(h / 0.012), 6, 16);
  const lift = o.lift ?? R.range(0.35, 0.8),
    roll = o.roll ?? R.range(2.0, 4.5),
    thick = o.thick ?? 0.004;
  const outer = o.outer || [0.5, 0.47, 0.42],
    inner = o.inner || [0.42, 0.33, 0.25];
  const nt = R.int(2, 4),
    tongues = Array.from({ length: nt }, () => R.range(0.6, 1.05)),
    skew = R.gauss() * 0.25,
    droop = o.droop ?? 0;
  const base = surf(s, th),
    twist = R.range(-0.5, 0.5);
  const P = [],
    N = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      tq = Math.min(nt - 1e-3, v * nt),
      ti = tq | 0,
      tf = tq - ti;
    const lenK = tongues[ti] * (0.82 + 0.18 * Math.sin(tf * PI)) * (1 - 0.1 * Math.abs(noise3(v * 11, sd, 3)));
    const Wd = w * lenK,
      dl = Wd / nu,
      rk = roll * (1 + twist * (v - 0.5)) * (0.8 + 0.4 * tongues[ti]);
    let x = 0,
      y = -0.004,
      an = 0.04;
    const row = [],
      nrow = [];
    for (let i = 0; i <= nu; i++) {
      const t = i / nu;
      const along =
        (v - 0.5) * h * (1 - 0.3 * t) + skew * x + noise3(t * 5, sd, v > 0.5 ? 1 : 7) * h * 0.1 * Math.abs(v - 0.5) * 2;
      const ss = clamp(s + along, 0, C.L),
        ff = C.at(ss),
        a2 = th + (sg * x) / r,
        rd = radial(ff, a2),
        tg = mul(radial(ff, a2 + PI / 2), sg);
      const rr = Math.max(lerp(base, surf(ss, a2), 0.5), base * 0.96) + y + 0.003 + 0.002 * noise3(t * 6, v * 4, sd);
      const p = add(ff.p, rd, rr);
      p[1] -= droop * t * t * w;
      row.push(p);
      nrow.push(norm(add(mul(rd, Math.cos(an)), tg, -Math.sin(an))));
      an += (t < 0.35 ? lift / 0.35 : (rk / 0.65) * (0.6 + 0.8 * t)) / nu;
      x += Math.cos(an) * dl;
      y += Math.sin(an) * dl;
    }
    P.push(row);
    N.push(nrow);
  }
  const k = R.range(0.88, 1.05);
  const face = (inner_, off) => {
    const col = inner_ ? inner : outer,
      v0 = M.n,
      i0 = M.ni;
    grid(M, nu, nv, (u, v, i, j) => {
      const p = add(P[j][i], N[j][i], off),
        m = k * (0.88 + 0.2 * noise3(u * 7, v * 3, sd)) * (inner_ ? lerp(0.75, 1.05, u) : lerp(1, 0.88, u));
      return M.v(
        p[0],
        p[1],
        p[2],
        col[0] * m,
        col[1] * m,
        col[2] * m,
        0.6,
        lerp(0.55, 1, sat(u * 2.5)),
        MAT.PEEL,
        u * w + sd,
        v * h + sd * 0.37,
        inner_ ? 1 : 0,
        u,
        v,
        0,
      );
    });
    let q = 0;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const vi = (v0 + j * (nu + 1) + i) * 3,
          n = N[j][i];
        q += M.N[vi] * n[0] + M.N[vi + 1] * n[1] + M.N[vi + 2] * n[2];
      }
    if (q < 0 !== !!inner_) {
      for (let i = v0 * 3; i < M.n * 3; i++) M.N[i] = -M.N[i];
      for (let i = i0; i < M.ni; i += 3) {
        const t = M.I[i + 1];
        M.I[i + 1] = M.I[i + 2];
        M.I[i + 2] = t;
      }
    }
  };
  face(0, thick / 2);
  face(1, -thick / 2);
  const rim = (pts, nrm, out) =>
    grid(
      M,
      pts.length - 1,
      1,
      (u, v, i) => {
        const p = add(pts[i], nrm[i], (v - 0.5) * thick);
        return M.v(
          p[0],
          p[1],
          p[2],
          inner[0] * 0.8,
          inner[1] * 0.8,
          inner[2] * 0.8,
          0.7,
          0.8,
          MAT.PEEL,
          u * w + sd,
          v * 0.01,
          1,
          1,
          0,
          0,
        );
      },
      { out },
    );
  rim(
    P.map((r_) => r_[nu]),
    N.map((r_) => r_[nu]),
    sub(P[nv >> 1][nu], P[nv >> 1][nu - 1]),
  );
  rim(P[0], N[0], sub(P[0][nu >> 1], P[1][nu >> 1]));
  rim(P[nv], N[nv], sub(P[nv][nu >> 1], P[nv - 1][nu >> 1]));
}

export function stubAxis(p, d, r, L, R, id) {
  const P = [p.slice()],
    S = [0],
    ri = [r * 1.25],
    ro = [r * 1.25];
  let dir = norm(d),
    s = 0;
  const n = 4;
  for (let i = 1; i <= n; i++) {
    dir = norm(add(dir, [R.gauss() * 0.08, R.gauss() * 0.08, R.gauss() * 0.08]));
    const l = L / n;
    P.push(add(P[i - 1], dir, l));
    s += l;
    S.push(s);
    const rr = r * lerp(1.05, 0.85, i / n);
    ri.push(rr);
    ro.push(rr);
  }
  const A = {
    id,
    P,
    S,
    ri,
    ro,
    kids: [],
    lvl: 1,
    d: dir,
    r,
    L: s,
    parent: null,
    ps: 0,
    o: {},
    seed: R(),
    end: 'break',
    sway0: 0,
    sway1: 0,
    kind: 'limb',
    dead: 1,
    stub: 1,
    brk: { rise: r * 1.8, fibres: 8, age: 0.6, bark: 0.5, flen: 1.1 },
  };
  centerline(A, 0.02);
  return A;
}
