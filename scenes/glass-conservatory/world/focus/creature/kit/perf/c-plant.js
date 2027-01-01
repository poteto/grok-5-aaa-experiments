import { clamp, fin, add, sub, mul, mad, dot, cross, len, norm, v3, smooth, TAU } from '../motion/util.js';

const ZETA = { stem: 0.18, petiole: 0.13, leaf: 0.12, head: 0.18, floret: 0.2, petal: 0.2 };
const radii = (r) =>
  typeof r === 'number' && r > 0 ? [r, r] : r && r.length && r[0] > 0 ? [r[0], r[1] > 0 ? r[1] : r[0]] : null;

function tree(plant) {
  const src = plant.bones || [],
    nb = src.length,
    F = () => new Float64Array(nb);
  const S = {
    nb,
    par: new Int32Array(nb),
    head: [],
    axis: [],
    com: [],
    kind: [],
    L: F(),
    m: F(),
    M: F(),
    area: F(),
    ownI: F(),
    I: F(),
    K: F(),
    tw: F().fill(1),
    beta: F(),
    zeta: F(),
    EI: F(),
    given: new Uint8Array(nb),
  };
  for (let i = 0; i < nb; i++) {
    const b = src[i] || {};
    S.par[i] = Number.isInteger(b.parent) && b.parent >= 0 && b.parent < i ? b.parent : -1;
    const h = v3(b.head, S.par[i] >= 0 ? S.head[S.par[i]] : [0, 0, 0]),
      d = sub(v3(b.tail, h), h);
    S.head.push(h);
    S.L[i] = Math.max(len(d), 0.004);
    S.axis.push(norm(d));
    S.kind.push(b.kind in ZETA ? b.kind : 'stem');
    S.area[i] = clamp(fin(b.area, 0), 0, 1);
    S.m[i] =
      fin(b.mass, 0) > 0
        ? clamp(b.mass, 1e-6, 50)
        : 0.0002 + S.area[i] * 0.25 + (S.kind[i] === 'stem' ? S.L[i] * 0.008 : 0);
    S.com.push(mad(h, S.axis[i], S.L[i] / 2));
    S.ownI[i] = S.L[i] ** 2 / 12 + Math.min(S.area[i], 0.05) / 24 + 1e-5;
    S.zeta[i] = clamp(fin(b.damp, 0) || ZETA[S.kind[i]], 0.05, 0.6);
  }
  S.M.set(S.m);
  S.desc = Array.from({ length: nb }, (_, i) => [i]);
  for (let i = nb - 1; i >= 0; i--) {
    const c = sub(S.com[i], S.head[i]);
    S.I[i] += S.m[i] * (dot(c, c) + S.ownI[i]);
    for (let p = S.par[i]; p >= 0; p = S.par[p]) {
      const q = sub(S.com[i], S.head[p]);
      S.I[p] += S.m[i] * (dot(q, q) + S.ownI[i]);
    }
    const p = S.par[i];
    if (p >= 0) {
      S.M[p] += S.M[i];
      for (const j of S.desc[i]) S.desc[p].push(j);
    }
  }
  return S;
}

const give = (S, i, q) => {
  const a = S.axis[i],
    e = (S.tw[i] - 1) * dot(q, a);
  return [(q[0] + e * a[0]) / S.K[i], (q[1] + e * a[1]) / S.K[i], (q[2] + e * a[2]) / S.K[i]];
};
export function staticPose(S, loads) {
  const th = new Float64Array(S.nb * 3);
  for (const l of loads)
    for (let i = l.bone; i >= 0 && i < S.nb; i = S.par[i]) {
      const q = give(S, i, cross(sub(l.pos, S.head[i]), l.f));
      for (let a = 0; a < 3; a++) th[i * 3 + a] += q[a];
    }
  return th;
}
export function dispAt(S, th, off, i, p) {
  let x = 0,
    y = 0,
    z = 0;
  for (; i >= 0; i = S.par[i]) {
    const H = S.head[i],
      o = off + i * 3,
      a = th[o],
      b = th[o + 1],
      c = th[o + 2],
      rx = p[0] - H[0],
      ry = p[1] - H[1],
      rz = p[2] - H[2];
    x += b * rz - c * ry;
    y += c * rx - a * rz;
    z += a * ry - b * rx;
  }
  return [x, y, z];
}

function mode(S, root, free, init = null, iters = 14) {
  const desc = S.desc[root],
    th = new Float64Array(S.nb * 3),
    isF = new Uint8Array(S.nb);
  for (const i of free) {
    isF[i] = 1;
    th.set(init ? [init[i * 3], init[i * 3 + 1], init[i * 3 + 2]] : [1, 0.3, 0.7], i * 3);
  }
  let w2 = 0,
    me = 0;
  for (let it = 0; it <= iters; it++) {
    const tq = new Float64Array(S.nb * 3);
    let T = 0,
      um = 0;
    for (const j of desc) {
      let u = [0, 0, 0],
        a = [0, 0, 0];
      const ch = [];
      for (let i = j; ; i = S.par[i]) {
        if (isF[i]) {
          const t = [th[i * 3], th[i * 3 + 1], th[i * 3 + 2]];
          u = add(u, cross(t, sub(S.com[j], S.head[i])));
          a = add(a, t);
          ch.push(i);
        }
        if (i === root) break;
      }
      const f = mul(u, S.m[j]),
        mo = mul(a, S.m[j] * S.ownI[j]);
      T += dot(f, u) + dot(mo, a);
      um = Math.max(um, dot(u, u));
      for (const i of ch) {
        const q = add(cross(sub(S.com[j], S.head[i]), f), mo);
        for (let k = 0; k < 3; k++) tq[i * 3 + k] += q[k];
      }
    }
    let E = 0;
    if (it === 0 && init && iters === 0) {
      for (const i of free) {
        const o = i * 3,
          v = [th[o], th[o + 1], th[o + 2]],
          s = dot(v, S.axis[i]);
        E += S.K[i] * (dot(v, v) - (1 - 1 / S.tw[i]) * s * s);
      }
    } else
      for (const i of free) {
        const o = i * 3,
          q = [tq[o], tq[o + 1], tq[o + 2]],
          v = give(S, i, q);
        th.set(v, o);
        E += dot(v, q);
      }
    if (!(E > 1e-40) || !(T > 0)) return null;
    w2 = it === 0 && init && iters === 0 ? E / T : T / E;
    me = T / Math.max(um, 1e-30);
    const sc = 1 / Math.sqrt(E);
    for (const i of free) for (let k = 0; k < 3; k++) th[i * 3 + k] *= sc;
  }
  return { w: Math.sqrt(w2), meff: me };
}

export function makePlant(plant, perch, weight, { twist = 1 } = {}) {
  const S = tree(plant),
    src = plant.bones || [],
    { nb, par, K, kind } = S;
  for (let i = 0; i < nb; i++) {
    const b = src[i] || {},
      r = radii(b.r),
      E = fin(b.E, fin(plant.E, 0)),
      kk = fin(b.k, 0);
    if (kk > 0) {
      K[i] = kk;
      S.EI[i] = fin(b.EI, 0) > 0 ? b.EI : kk * S.L[i];
      S.given[i] = 1;
    } else if (r && E > 0) {
      let c = 0;
      for (let k = 0; k < 6; k++) c += 1 / ((E * Math.PI * (r[0] + ((r[1] - r[0]) * (k + 0.5)) / 6) ** 4) / 4);
      S.EI[i] = (6 / c) * Math.max(1, fin(b.n, 1));
      K[i] = S.EI[i] / S.L[i];
      S.given[i] = 1;
    } else {
      const hz = clamp(fin(b.hz, 0) || (kind[i] === 'stem' ? 2.5 : 5), 1, 30);
      K[i] = S.I[i] * (hz * TAU) ** 2;
      S.beta[i] = (2 * S.zeta[i]) / (hz * TAU);
    }
  }
  const pb = perch && perch.bone >= 0 && perch.bone < nb ? perch.bone : -1;
  const chain = [];
  for (let i = pb; i >= 0; i = par[i]) chain.push(i);
  const inChain = new Uint8Array(nb);
  for (const i of chain) inChain[i] = 1;
  const derived = chain.some((i) => S.given[i]);
  const structural = (i) => kind[i] === 'stem' || kind[i] === 'head' || inChain[i] === 1;
  const nkids = new Int32Array(nb);
  for (let i = 0; i < nb; i++) if (par[i] >= 0 && kind[i] === 'stem') nkids[par[i]]++;
  const crown = (i) => par[i] < 0 && (nkids[i] > 1 || S.m[i] >= 0.04);
  const done = new Uint8Array(nb),
    groups = [];
  for (let i = 0; i < nb; i++) {
    if (done[i]) continue;
    if (crown(i)) {
      done[i] = 1;
      if (!S.given[i]) K[i] = S.I[i] * (15 * TAU) ** 2;
      S.beta[i] = 0.6 / (15 * TAU);
      continue;
    }
    const st = structural(i),
      fam = (j) => (st ? structural(j) : kind[j] === kind[i] || (kind[i] === 'petiole' && kind[j] === 'leaf'));
    const free = S.desc[i].filter((j) => !done[j] && fam(j) && (j === i || fam(par[j])));
    for (const j of free) done[j] = 1;
    groups.push({ root: i, free, st });
  }
  const setW = (g, w) => {
    g.w = w;
    for (const j of g.free) S.beta[j] = (2 * S.zeta[j]) / w;
  };
  for (const g of groups) {
    const guessed = g.free.filter((j) => !S.given[j]);
    let m = mode(S, g.root, g.free);
    if (guessed.length && m) {
      const lo = g.st ? 1.8 : kind[g.root] === 'leaf' || kind[g.root] === 'petiole' ? 2.5 : 8,
        hi = g.st ? 4 : 20;
      const want = clamp(fin(src[g.root].hz, 0) || lo * 1.3, lo, hi) * TAU;
      if (guessed.length === g.free.length) {
        const q = (want / m.w) ** 2;
        for (const j of g.free) K[j] *= q;
        m = { w: want, meff: m.meff };
      }
    }
    setW(g, m ? clamp(m.w, 0.5 * TAU, 40 * TAU) : 5 * TAU);
  }
  for (let i = 0; i < nb; i++)
    if (!S.given[i]) {
      if (kind[i] === 'head') K[i] = Math.max(K[i], (weight * Math.max(S.L[i], 0.02)) / 0.1);
      if (kind[i] === 'floret' || kind[i] === 'petal') K[i] = Math.max(K[i], ((weight / 6) * S.L[i] ** 2) / 0.003);
    }
  const info = { derived, guard: 1, k: 0, kV: 0, f: 0, fLoaded: 0, z: 0, held: 0, heldV: 0, EI: 0, meff: 0, mass: 0 };
  if (pb >= 0) {
    const p = perch.pos,
      shape = () => staticPose(S, [{ bone: pb, pos: p, f: [0, -weight, 0] }]),
      sag = () => dispAt(S, shape(), 0, pb, p);
    const d0 = sag();
    if (twist > 1) for (const i of chain) if (kind[i] === 'stem' && !crown(i)) S.tw[i] = twist;
    let d = sag();
    info.heldIso = -d0[1];
    const g = groups.find((g) => g.free.includes(pb)) || { root: pb, free: [pb] };
    const scale = (q) => {
      for (const j of g.free) K[j] *= q;
      info.guard *= q;
      d = sag();
    };
    if (!derived && len(d) > 0.0077) scale(len(d) / 0.007);
    const m = mode(S, g.root, g.free);
    const th = shape();
    let best = -1,
      main = pb;
    for (const i of chain) {
      const c = len(cross([th[i * 3], th[i * 3 + 1], th[i * 3 + 2]], sub(p, S.head[i])));
      if (c > best && kind[i] !== 'head') {
        best = c;
        main = i;
      }
    }
    const ml = mode(S, g.root, g.free, th, 0);
    if (m) setW(g, clamp((ml || m).w, 0.5 * TAU, 40 * TAU));
    Object.assign(info, {
      held: len(d),
      heldV: -d[1],
      k: weight / Math.max(len(d), 1e-9),
      kV: weight / Math.max(-d[1], 1e-9),
      f: m ? m.w / TAU : 0,
      fLoaded: ml ? ml.w / TAU : 0,
      z: S.zeta[main],
      EI: S.EI[main] || K[main] * S.L[main],
      meff: (ml || m || { meff: 0 }).meff,
      mass: S.M[g.root],
      free: g.free,
    });
  }
  return { S, info, chain };
}

const skew = (v) => [0, -v[2], v[1], v[2], 0, -v[0], -v[1], v[0], 0];
function factor(S, h, beta) {
  const { nb, par, head, m, com, K } = S;
  const I = new Float64Array(nb * 36),
    Dinv = new Float64Array(nb * 9),
    Gm = new Float64Array(nb * 18),
    D = new Float64Array(nb * 3),
    U = new Float64Array(18),
    T = new Float64Array(36),
    T2 = new Float64Array(36);
  for (let i = 0; i < nb; i++) {
    const c = sub(com[i], head[i]),
      mm = m[i],
      o = i * 36,
      cc = dot(c, c),
      sk = skew(mul(c, mm));
    for (let r = 0; r < 3; r++) {
      I[o + (r + 3) * 6 + r + 3] = mm;
      for (let q = 0; q < 3; q++) {
        I[o + r * 6 + q] = mm * ((r === q ? cc : 0) - c[r] * c[q]) + (r === q ? mm * S.ownI[i] : 0);
        I[o + r * 6 + q + 3] = sk[r * 3 + q];
        I[o + (r + 3) * 6 + q] = -sk[r * 3 + q];
      }
    }
    if (par[i] >= 0) D.set(sub(head[i], head[par[i]]), i * 3);
  }
  for (let i = nb - 1; i >= 0; i--) {
    const o = i * 36,
      kk = (h * beta[i] + h * h) * K[i],
      g = i * 9,
      ax = S.axis[i],
      kt = kk * (1 - 1 / S.tw[i]);
    for (let r = 0; r < 6; r++) for (let q = 0; q < 3; q++) U[r * 3 + q] = I[o + r * 6 + q];
    const a = I[o] + kk - kt * ax[0] * ax[0],
      b = I[o + 1] - kt * ax[0] * ax[1],
      c = I[o + 2] - kt * ax[0] * ax[2],
      d = I[o + 7] + kk - kt * ax[1] * ax[1],
      e = I[o + 8] - kt * ax[1] * ax[2],
      f = I[o + 14] + kk - kt * ax[2] * ax[2];
    const A = d * f - e * e,
      B = c * e - b * f,
      C = b * e - c * d,
      inv = 1 / (a * A + b * B + c * C);
    Dinv.set(
      [
        A * inv,
        B * inv,
        C * inv,
        B * inv,
        (a * f - c * c) * inv,
        (b * c - a * e) * inv,
        C * inv,
        (b * c - a * e) * inv,
        (a * d - b * b) * inv,
      ],
      g,
    );
    for (let r = 0; r < 6; r++)
      for (let q = 0; q < 3; q++)
        Gm[i * 18 + r * 3 + q] =
          U[r * 3] * Dinv[g + q] + U[r * 3 + 1] * Dinv[g + 3 + q] + U[r * 3 + 2] * Dinv[g + 6 + q];
    const p = par[i];
    if (p < 0) continue;
    for (let r = 0; r < 6; r++)
      for (let q = 0; q < 6; q++)
        T[r * 6 + q] =
          I[o + r * 6 + q] -
          (Gm[i * 18 + r * 3] * U[q * 3] +
            Gm[i * 18 + r * 3 + 1] * U[q * 3 + 1] +
            Gm[i * 18 + r * 3 + 2] * U[q * 3 + 2]);
    const sk = skew([D[i * 3], D[i * 3 + 1], D[i * 3 + 2]]);
    for (let r = 0; r < 6; r++)
      for (let q = 0; q < 6; q++) {
        let s = T[r * 6 + q];
        if (q < 3) for (let k = 0; k < 3; k++) s -= T[r * 6 + 3 + k] * sk[k * 3 + q];
        T2[r * 6 + q] = s;
      }
    for (let r = 0; r < 6; r++)
      for (let q = 0; q < 6; q++) {
        let s = T2[r * 6 + q];
        if (r < 3) for (let k = 0; k < 3; k++) s -= sk[k * 3 + r] * T2[(3 + k) * 6 + q];
        I[p * 36 + r * 6 + q] += s;
      }
  }
  return { Dinv, Gm, D };
}

export function simulate(S, frames, fps, drive, { substeps = 2 } = {}) {
  const { nb, par, K, head } = S,
    N = nb * 3,
    out = new Float32Array(frames * N),
    h = 1 / fps / substeps;
  const th = new Float64Array(N),
    om = new Float64Array(N),
    P = new Float64Array(nb * 6),
    P0 = new Float64Array(nb * 6),
    A = new Float64Array(nb * 6),
    u = new Float64Array(N);
  const beta = Float64Array.from(S.beta, (b) => Math.max(b - h, b * 0.15));
  const { Dinv, Gm, D } = factor(S, h, beta);
  const api = {
    force(i, p, f) {
      if (!(i >= 0 && i < nb)) return;
      const o = i * 6,
        H = head[i],
        x = p[0] - H[0],
        y = p[1] - H[1],
        z = p[2] - H[2];
      P0[o] -= y * f[2] - z * f[1];
      P0[o + 1] -= z * f[0] - x * f[1];
      P0[o + 2] -= x * f[1] - y * f[0];
      P0[o + 3] -= f[0];
      P0[o + 4] -= f[1];
      P0[o + 5] -= f[2];
    },
    disp: (i, p) => (i >= 0 && i < nb ? dispAt(S, th, 0, i, p) : [0, 0, 0]),
  };
  for (let fr = 1; fr < frames; fr++) {
    P0.fill(0);
    drive(fr, api);
    for (let s = 0; s < substeps && nb; s++) {
      P.set(P0);
      for (let i = nb - 1; i >= 0; i--) {
        const o = i * 6,
          b = i * 3,
          g = i * 9,
          e = i * 18,
          c = beta[i] + h,
          k = K[i];
        const x0 = th[b] + c * om[b],
          x1 = th[b + 1] + c * om[b + 1],
          x2 = th[b + 2] + c * om[b + 2],
          ax = S.axis[i];
        const s0 = k * (1 - 1 / S.tw[i]) * (x0 * ax[0] + x1 * ax[1] + x2 * ax[2]);
        const r0 = -k * x0 + s0 * ax[0] - P[o],
          r1 = -k * x1 + s0 * ax[1] - P[o + 1],
          r2 = -k * x2 + s0 * ax[2] - P[o + 2];
        u[b] = Dinv[g] * r0 + Dinv[g + 1] * r1 + Dinv[g + 2] * r2;
        u[b + 1] = Dinv[g + 3] * r0 + Dinv[g + 4] * r1 + Dinv[g + 5] * r2;
        u[b + 2] = Dinv[g + 6] * r0 + Dinv[g + 7] * r1 + Dinv[g + 8] * r2;
        const p = par[i];
        if (p < 0) continue;
        const f0 = P[o + 3] + Gm[e + 9] * r0 + Gm[e + 10] * r1 + Gm[e + 11] * r2,
          f1 = P[o + 4] + Gm[e + 12] * r0 + Gm[e + 13] * r1 + Gm[e + 14] * r2,
          f2 = P[o + 5] + Gm[e + 15] * r0 + Gm[e + 16] * r1 + Gm[e + 17] * r2;
        const dx = D[b],
          dy = D[b + 1],
          dz = D[b + 2],
          q = p * 6;
        P[q] += P[o] + Gm[e] * r0 + Gm[e + 1] * r1 + Gm[e + 2] * r2 + dy * f2 - dz * f1;
        P[q + 1] += P[o + 1] + Gm[e + 3] * r0 + Gm[e + 4] * r1 + Gm[e + 5] * r2 + dz * f0 - dx * f2;
        P[q + 2] += P[o + 2] + Gm[e + 6] * r0 + Gm[e + 7] * r1 + Gm[e + 8] * r2 + dx * f1 - dy * f0;
        P[q + 3] += f0;
        P[q + 4] += f1;
        P[q + 5] += f2;
      }
      for (let i = 0; i < nb; i++) {
        const o = i * 6,
          b = i * 3,
          e = i * 18,
          p = par[i];
        let a0 = u[b],
          a1 = u[b + 1],
          a2 = u[b + 2];
        if (p >= 0) {
          const q = p * 6,
            w0 = A[q],
            w1 = A[q + 1],
            w2 = A[q + 2],
            dx = D[b],
            dy = D[b + 1],
            dz = D[b + 2];
          const v0 = A[q + 3] + w1 * dz - w2 * dy,
            v1 = A[q + 4] + w2 * dx - w0 * dz,
            v2 = A[q + 5] + w0 * dy - w1 * dx;
          a0 -= Gm[e] * w0 + Gm[e + 3] * w1 + Gm[e + 6] * w2 + Gm[e + 9] * v0 + Gm[e + 12] * v1 + Gm[e + 15] * v2;
          a1 -= Gm[e + 1] * w0 + Gm[e + 4] * w1 + Gm[e + 7] * w2 + Gm[e + 10] * v0 + Gm[e + 13] * v1 + Gm[e + 16] * v2;
          a2 -= Gm[e + 2] * w0 + Gm[e + 5] * w1 + Gm[e + 8] * w2 + Gm[e + 11] * v0 + Gm[e + 14] * v1 + Gm[e + 17] * v2;
          A[o] = w0 + a0;
          A[o + 1] = w1 + a1;
          A[o + 2] = w2 + a2;
          A[o + 3] = v0;
          A[o + 4] = v1;
          A[o + 5] = v2;
        } else {
          A[o] = a0;
          A[o + 1] = a1;
          A[o + 2] = a2;
        }
        om[b] += h * a0;
        om[b + 1] += h * a1;
        om[b + 2] += h * a2;
        th[b] += h * om[b];
        th[b + 1] += h * om[b + 1];
        th[b + 2] += h * om[b + 2];
      }
    }
    out.set(th, fr * N);
  }
  for (let i = 0; i < out.length; i++)
    if (!Number.isFinite(out[i])) {
      out.fill(0);
      break;
    }
  return out;
}

export function makeWash(S, R) {
  const list = [];
  for (let i = 0; i < S.nb; i++) if (S.area[i] > 0 && S.kind[i] !== 'stem') list.push(i);
  const hits = [],
    at = [];
  for (const i of list) {
    const off = S.kind[i] === 'leaf' ? 0.15 * Math.sqrt(S.area[i]) * (i % 2 ? 1 : -1) : 0;
    at[i] = mad(
      mad(S.com[i], S.axis[i], S.kind[i] === 'leaf' ? 0.2 * S.L[i] : 0),
      norm(cross(S.axis[i], [0, 1, 0]), [1, 0, 0]),
      off,
    );
  }
  return (src, dir, F, api) => {
    if (F < 1e-6) return;
    hits.length = 0;
    let tot = 0;
    for (const i of list) {
      const c = S.com[i],
        dx = c[0] - src[0],
        dy = c[1] - src[1],
        dz = c[2] - src[2],
        al = dx * dir[0] + dy * dir[1] + dz * dir[2];
      const leaf = S.kind[i] === 'leaf' || S.kind[i] === 'petiole',
        range = R * (leaf ? 4.5 : 3);
      if (al < -R * 0.3 || al > range) continue;
      const rad = Math.hypot(dx - dir[0] * al, dy - dir[1] * al, dz - dir[2] * al),
        cone = R * 0.9 + Math.max(al, 0) * 0.3;
      if (rad > cone) continue;
      const w =
        (((leaf ? 1 : 0.4) * S.area[i]) / (Math.PI * cone * cone)) *
        (1 - smooth(cone * 0.5, cone, rad)) *
        (1 - smooth(range * 0.4, range, al)) *
        smooth(-R * 0.3, R * 0.2, al);
      if (w > 1e-4) {
        hits.push(i, w);
        tot += w;
      }
    }
    const k = F / Math.max(tot, 1);
    for (let j = 0; j < hits.length; j += 2) api.force(hits[j], at[hits[j]], mul(dir, hits[j + 1] * k));
  };
}
