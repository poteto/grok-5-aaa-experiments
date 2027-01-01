import { TAU, clamp, mix, ss, cross, flat, rng, perp } from '../../focus/foliage/j7/atelier-flowers/lib.js';

export const SHAPE_K = {
  slim: 0.8,
  flute: 0.05,
  split: 0.64,
  lipW: 0.3,
  hoodW: 0.28,
  lip: 0.04,
  lipCurl: 0.9,
  sideCurl: 0.75,
  over: 0.2,
  notch: 0.5,
  gap: 0.1,
  flare: 0.65,
  curl: 1.2,
  comp: 0.12,
  cup: 0.25,
  keel: 0.18,
  flat: 0.3,
  short: 0.3,
  reach: -0.01,
  paint: 0.5,
  gain: 1.16,
  contact: 0.85,
  crowd: 0.3,
  throat: 0.15,
  ao: 1.1,
  lfold: 0.3,
  lrib: 0.1,
  lroll: 0.08,
  lpaint: 0.7,
  lcav: 0.1,
  lgain: 1.04,
  leaves: 1,
};

const hashSeed = (C, i) => (C.seed * 7919 + i * 31 + 17) | 0;

function emit(C, nv, nu, at, sw, fl) {
  const O = (C.O ||= new Float64Array(16)),
    B = C.D,
    v0 = B.n,
    i0 = B.ni,
    w = nu + 1;
  B.room((nv + 1) * w, nv * nu * 6);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      at(j, i, O);
      B.v(O[0], O[1], O[2], O[3], O[4], O[5], O[6], O[7], O[8], O[9], O[10], O[11], sw, fl * O[7]);
      C.ref.push(O[12], O[13], O[14], O[15]);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * w + i,
        b = a + 1,
        c = a + w,
        d = c + 1;
      if (i < nu / 2) {
        B.t(a, b, d);
        B.t(a, d, c);
      } else {
        B.t(a, b, c);
        B.t(b, d, c);
      }
    }
  B.smooth(v0, i0);
  return v0;
}

const body = (t) => (0.3 + 0.7 * Math.sin(Math.min(1, t / 0.55) * 1.5708) ** 0.75) * (1 - 0.08 * ss(0.5, 0.75, t));

export function denseBell(C, Q) {
  const { o, A, V, Wd, F, P, open, old, L, R, tint, nv, nu, r0, SUNL } = Q,
    K = C.K,
    O = (C.O ||= new Float64Array(16)),
    q = rng(hashSeed(C, r0));
  const close = (t) => mix(1, mix(1, 0.25, ss(0.55, 1, t)), 1 - open) * (1 - 0.2 * old);
  const rows7 = [];
  for (let j = 0; j <= nv; j++) rows7.push(1 - (1 - j / nv) ** 1.3);
  const refAt = (t, th) => {
    let j = 0;
    while (j < nv - 1 && rows7[j + 1] < t) j++;
    const i = clamp(Math.round(((((th % TAU) + TAU) % TAU) / TAU) * nu), 0, nu);
    O[12] = r0 + j * (nu + 1) + i;
    O[13] = O[12] + nu + 1;
    O[14] = clamp((t - rows7[j]) / (rows7[j + 1] - rows7[j]));
  };
  const colour = (t, th) => {
    const c = Math.cos(th),
      s = Math.sin(th),
      lip = (0.5 - 0.5 * c) ** 2,
      m = ss(0.6, 1, t),
      e = ss(0.8, 1, t) * lip;
    const nl = (V[0] * c + Wd[0] * s) * SUNL[0] + (V[1] * c + Wd[1] * s) * SUNL[1] + (V[2] * c + Wd[2] * s) * SUNL[2];
    const sh = tint * mix(0.68, 1.04, ss(0, 0.7, t)) * (0.93 + 0.08 * c) * 2 ** ((F.form || 0) * K.paint * nl) * K.gain,
      g = ss(0, 0.35, t);
    for (let n = 0; n < 3; n++)
      O[8 + n] = mix(mix(mix(P.tube[n], P.c[n], g), P.tip[n], m * 0.7), P.eye[n], e * 0.5) * sh;
    O[6] = Math.abs(((((th % TAU) + TAU) % TAU) / TAU) * 2 - 1);
    O[7] = clamp(t);
    O[11] = mix(0.7, 1, ss(0, 0.6, t));
  };
  const place = (ax, th, rad, t) => {
    const c = Math.cos(th),
      s = Math.sin(th),
      rv = c * rad * 0.92 - ((F.bow ?? 0.12) * ax * ax) / L,
      rw = s * rad * 1.06;
    for (let n = 0; n < 3; n++) {
      O[n] = o[n] + A[n] * ax + V[n] * rv + Wd[n] * rw;
      O[3 + n] = V[n] * c + Wd[n] * s;
    }
  };
  const hero = C.seed === 11,
    nT = 6,
    nL = hero ? 12 : 10,
    nU = hero ? 10 : 8,
    i00 = C.D.ni,
    b0 = C.D.n,
    bk = q.r(0.9, 1.1),
    op = ss(0.1, 0.8, open);
  const slim = (t) => mix(1, K.slim, ss(0.1, 0.4, t) * mix(0.4, 1, op));
  const tubeR = (t) => R * body(t) * close(t) * slim(t);
  const ts = mix(0.85, K.split, op);
  const flute = (t, u) => 1 + K.flute * ss(0.12, 0.6, t) * (0.33 - u * u);
  const lw = K.lipW,
    hw0 = K.hoodW,
    sw = (1 - lw - hw0) / 2;
  const SEC = [
    [hw0, 0, 1, 0.5, 0.6],
    [sw, 0.3, K.sideCurl, 1, 0.9],
    [lw, 1, K.lipCurl, 0, 1],
    [sw, 0.3, K.sideCurl, 1, 0.9],
  ];
  let edge = -hw0 * Math.PI;
  const env7 = (t, th) => {
    const lobe = 0.5 + 0.5 * Math.cos(th * 5 + Math.PI);
    return R * body(t) * (1 + (F.flare ?? 0.35) * open * ss(0.74, 1, t) ** 1.6 * (0.7 + 0.6 * lobe)) * close(t);
  };
  const rS = tubeR(ts),
    aS = ts * L,
    span0 = (1 - ts) * L;
  let wsum = 0;
  for (let j = 1; j <= nL; j++) wsum += ss(0.05, 0.7, (j - 0.5) / nL);
  for (let l = 0; l < 4; l++) {
    const [wd, lipK, ck, rank, nk] = SEC[l],
      sig = wd * Math.PI,
      th0 = edge + sig;
    edge += 2 * sig;
    const lip7 = (0.5 - 0.5 * Math.cos(th0)) ** 2;
    const len = 1 + ((F.lip ?? 0.22) * lip7 + K.lip * lipK + 0.07 + K.reach + q.g(0.012)) * open;
    const cu = K.curl * ck * bk * q.r(0.88, 1.12),
      fl = K.flare * bk,
      cup = K.cup * q.r(0.85, 1.15);
    const span = (len - ts) * L * (1 + K.comp * cu * op);
    const spA = [aS],
      spR = [rS],
      spT = [0];
    let aa = aS,
      rr = rS;
    const ang = (f) => (fl * f ** 1.3 + cu * ss(0.25, 1, f) ** 1.3) * op * (1 - 0.3 * old);
    for (let j = 1; j <= nL; j++) {
      const f = (j - 0.5) / nL,
        an = ang(f),
        st = span0 / nL + ((span - span0) * ss(0.05, 0.7, f)) / wsum;
      aa += Math.cos(an) * st;
      rr += Math.sin(an) * st;
      spA.push(aa);
      spR.push(rr);
      spT.push(ang(j / nL));
    }
    const nt = K.notch * nk;
    emit(
      C,
      nT + nL,
      nU,
      (j, i, O) => {
        const u = (i / nU) * 2 - 1,
          au = Math.abs(u);
        if (j <= nT) {
          const t = ts * (j / nT) ** 0.85,
            th = th0 + u * sig;
          place(t * L, th, tubeR(t) * flute(t, u), t);
          colour(t, th);
          refAt(t, th);
          O[15] = 1;
          return;
        }
        const f0 = (j - nT) / nL,
          f = f0 * (1 - op * K.short * nk * (1 - Math.sqrt(Math.max(0, 1 - au * au * 0.95))) * ss(0.2, 1, f0)),
          t = ts + (1 - ts) * f;
        const e = Math.max(0, (f0 - (1 - nt)) / nt),
          cap = Math.max(0.35, Math.sqrt(Math.max(0, 1 - e * e)));
        const wdt = mix(1, (1 + K.over * ss(0.1, 0.5, f)) * cap, op);
        const th = th0 + u * sig * wdt;
        const kf = f * nL,
          k = Math.min(nL - 1, kf | 0),
          g = kf - k,
          an = mix(spT[k], spT[k + 1], g);
        const rad = mix(env7(t, th) * slim(t), mix(spR[k], spR[k + 1], g), op),
          ax = mix(spA[k], spA[k + 1], g);
        const hw = Math.min(sig, 0.9) * rS,
          on = ss(0.05, 0.65, f) * op,
          xn = u * wdt;
        const h =
          hw * (K.flat * 0.4 * xn * xn - cup * xn * xn - K.keel * Math.abs(xn) + 0.3 * (cup + K.keel)) * on +
          rank * K.gap * R * ss(0.0, 0.4, f) * op;
        const base = rad * mix(flute(ts, u), 1, ss(0, 0.6, f));
        place(ax - h * Math.sin(an), th, base + h * Math.cos(an), t);
        colour(t, th);
        refAt(t, th);
        O[15] = rank < 1 ? mix(1, K.contact, ss(0.55, 1, au) * ss(0.15, 0.4, f) * (1 - ss(0.65, 0.95, f)) * op) : 1;
      },
      C.sw,
      0.3,
    );
  }
  const w = nU + 1,
    per = (nT + nL + 1) * w,
    B = C.D,
    to = new Int32Array(4 * per).fill(-1);
  for (let l = 0; l < 4; l++) for (let j = 0; j <= nT; j++) to[l * per + j * w + nU] = b0 + ((l + 1) % 4) * per + j * w;
  for (let i = i00; i < B.ni; i++) {
    const m = to[B.I[i] - b0];
    if (m >= 0) B.I[i] = m;
  }
  B.smooth(b0, i00);
}

export function denseBud(C, { o, d, L, R, k, cf, r0 }) {
  const N = perp(d),
    Bn = cross(d, N),
    nv = 8,
    nu = 15,
    ph = rng(hashSeed(C, r0))() * TAU;
  emit(
    C,
    nv,
    nu,
    (j, i, O) => {
      const t = j / nv,
        th = (i / nu) * TAU,
        c = Math.cos(th),
        s = Math.sin(th);
      const prof = Math.max(0.03, Math.sin(Math.PI * (0.06 + 0.94 * t) ** k) ** 0.85);
      const a = (((th + ph + t * 1.2) / TAU) * 5) % 1,
        rad = R * prof * (1 + 0.14 * ss(0.2, 0.7, t) * (0.43 - Math.abs(a * 2 - 1) ** 2 * 1.3)) * 0.93;
      const col = cf(t);
      for (let n = 0; n < 3; n++) {
        const e = N[n] * c + Bn[n] * s;
        O[n] = o[n] + d[n] * L * t + e * rad;
        O[3 + n] = e;
        O[8 + n] = col[n];
      }
      O[6] = 0.5 + 0.2 * c;
      O[7] = t;
      O[11] = mix(0.8, 1, t);
      const jj = Math.min(4, (t * 5) | 0),
        ii = Math.round((i / nu) * 5) % 5;
      O[12] = r0 + jj * 5 + ii;
      O[13] = O[12] + 5;
      O[14] = t * 5 - jj;
      O[15] = 1;
    },
    C.sw,
    0,
  );
}

export function denseCalyx(C, { e, dir, T, sz, r0, F, open }) {
  const V = flat(T, dir),
    Wd = cross(dir, V),
    L = F.L * sz * mix(0.7, 1, open),
    R = F.R * sz,
    col = C.leaf.stem,
    q = rng(hashSeed(C, r0));
  for (let l = 0; l < 5; l++) {
    const th0 = (l * TAU) / 5,
      len = q.r(0.26, 0.34);
    emit(
      C,
      4,
      2,
      (j, i, O) => {
        const f = j / 4,
          u = i - 1,
          t = -0.04 + len * f,
          tt = Math.max(0, t);
        const half = 0.75 * (1 - f ** 1.6) + 0.04,
          th = th0 + u * half,
          c = Math.cos(th),
          s = Math.sin(th);
        const rad =
          R *
            body(tt) *
            mix(1, C.K.slim, ss(0.1, 0.4, tt) * mix(0.4, 1, ss(0.1, 0.8, open))) *
            (1.12 - 0.1 * Math.abs(u)) +
          R * 0.06 +
          R * 0.15 * f * f;
        const rv = c * rad * 0.92,
          rw = s * rad * 1.06;
        for (let n = 0; n < 3; n++) {
          O[n] = e[n] + dir[n] * t * L + V[n] * rv + Wd[n] * rw;
          O[3 + n] = V[n] * c + Wd[n] * s;
          O[8 + n] = col[n];
        }
        O[6] = 0.5 + 0.2 * u;
        O[7] = f;
        O[11] = 0.8;
        O[12] = O[13] = r0 + 5 + l;
        O[14] = 0;
        O[15] = 1;
      },
      C.sw,
      0,
    );
  }
}

const COLS = [0, 0.06, 0.14, 0.32, 0.55, 0.8, 1],
  COLS2 = [0, 0.1, 0.4, 0.72, 1];
export function denseLeaf(C, Q) {
  const { o, X, Y, Z, L, W, asym, tw, side, N, sp, c, prof, cup, fold, wave, ph, wn, nv, nu, ao, sw, S, r0 } = Q,
    K = C.K,
    q = rng(hashSeed(C, r0));
  const back = Y[2] < -0.35,
    cols = back ? COLS2 : COLS,
    h2 = cols.length - 1,
    NU = 2 * h2,
    NV = back ? 9 : clamp(Math.round(L / (C.seed === 11 || C.seed === 12 ? 0.012 : 0.015)), 10, 16);
  const rows7 = [];
  for (let j = 0; j <= nv; j++) {
    const t = j / nv;
    rows7.push(mix(t, 0.5 - 0.5 * Math.cos(Math.PI * t), 0.4));
  }
  const add_ = K.lfold * q.r(0.75, 1.25),
    roll = K.lroll * q.r(0.6, 1.4),
    ribH = K.lrib;
  emit(
    C,
    NV,
    NU,
    (j, i, O) => {
      const t0 = j / NV,
        t = mix(t0, 0.5 - 0.5 * Math.cos(Math.PI * t0), 0.4),
        au = cols[Math.abs(i - h2)],
        u = i < h2 ? -au : au;
      const f = t * N,
        k = Math.min(N - 1, f | 0),
        g = f - k,
        a = mix(sp[k * 3 + 2], sp[k * 3 + 5], g),
        ca = Math.cos(a),
        sa = Math.sin(a);
      const hw = Math.max(0.004, prof(t)) * W * (1 + (u < 0 ? asym : -asym));
      let x = u * hw,
        h = hw * (fold * au + cup * u * u) * (1.2 - 0.6 * t);
      if (wave) h += wave * W * Math.sin(t * wn * TAU + ph + (u < 0 ? 1.7 : 0)) * u * u * ss(0.05, 0.4, t);
      const on = ss(0, 0.2, t) * (1 - 0.4 * ss(0.6, 1, t));
      h += hw * on * (add_ * (au - 0.5) + 0.08 * (Math.sin(Math.PI * au) - 0.6) - roll * (ss(0.6, 1, au) ** 2 - 0.12));
      x *= 1 - 0.3 * add_ * add_ * on;
      h += Math.min(W, 0.05) * ribH * (1 - 0.65 * t) * (i === h2 ? 1 : Math.abs(i - h2) === 1 && !back ? 0.45 : 0);
      if (tw) {
        const qq = tw * t,
          cq = Math.cos(qq),
          sq = Math.sin(qq),
          x2 = x * cq - h * sq;
        h = x * sq + h * cq;
        x = x2;
      }
      x += side * t * t * L;
      const ly = mix(sp[k * 3], sp[k * 3 + 3], g) * L - h * sa,
        lz = mix(sp[k * 3 + 1], sp[k * 3 + 4], g) * L + h * ca;
      for (let n = 0; n < 3; n++) {
        O[n] = o[n] + X[n] * x + Y[n] * ly + Z[n] * lz;
        O[3 + n] = Z[n] * ca - Y[n] * sa;
      }
      if (O[1] < 0.015) O[1] = 0.015;
      const rib = (S.rib ?? 0.25) * (1 - t) * Math.max(0, 1 - au * 2) * K.lpaint,
        sh = (0.82 + 0.28 * t) * K.lgain;
      O[8] = c[0] * sh * (1 + rib * 1.6);
      O[9] = c[1] * sh * (1 + rib);
      O[10] = c[2] * sh * (1 + rib * 0.6);
      O[6] = 0.5 + 0.5 * u;
      O[7] = t;
      O[11] = ao * mix(0.82, 1, ss(0, 0.6, t));
      let jj = 0;
      while (jj < nv - 1 && rows7[jj + 1] < t) jj++;
      O[12] = r0 + jj * (nu + 1) + Math.round(((u + 1) / 2) * nu);
      O[13] = O[12] + nu + 1;
      O[14] = clamp((t - rows7[jj]) / (rows7[jj + 1] - rows7[jj]));
      O[15] = 1 - K.lcav * (1 - ss(0.05, 0.5, au)) * on + K.lcav * 0.25;
    },
    sw,
    1,
  );
}

export function crowd(C) {
  const K = C.K,
    d = C.D.d,
    ref = C.ref,
    B = C.organs.filter((q) => q.kind === 'bell' || q.kind === 'bud');
  const caps = B.map((q) => {
    const m = q.kind === 'bud' ? 0.8 : K.slim;
    return [q.o[0], q.o[1], q.o[2], q.A[0] * q.L, q.A[1] * q.L, q.A[2] * q.L, q.R * m];
  });
  let sum = 0,
    cnt = 0;
  B.forEach((q, i) => {
    const c = caps[i],
      near = caps.filter((e, j) => j !== i && Math.hypot(e[0] - c[0], e[1] - c[1], e[2] - c[2]) < 0.09);
    for (let v = q.b; v < q.b + q.m; v++) {
      const o = v * 20,
        x = d[o],
        y = d[o + 1],
        z = d[o + 2];
      let occ = 0;
      for (const e of near) {
        const px = x - e[0],
          py = y - e[1],
          pz = z - e[2],
          ll = e[3] * e[3] + e[4] * e[4] + e[5] * e[5];
        const t = clamp((px * e[3] + py * e[4] + pz * e[5]) / ll, 0.15, 0.95),
          dx = e[3] * t - px,
          dy = e[4] * t - py,
          dz = e[5] * t - pz,
          dist = Math.hypot(dx, dy, dz) || 1e-6;
        const gapd = dist - e[6],
          face = 0.35 + 0.65 * clamp((dx * d[o + 3] + dy * d[o + 4] + dz * d[o + 5]) / dist + 0.3);
        occ += (1 - ss(0, 0.014, gapd)) * face;
      }
      const t = d[o + 7],
        f =
          (1 - K.crowd * Math.min(1, occ)) *
          (q.kind === 'bell' ? 1 - K.throat * (1 - ss(0.1, 0.6, t)) : 1) *
          ref[v * 4 + 3];
      ref[v * 4 + 3] = f;
      sum += f;
      cnt++;
    }
  });
  if (!cnt) return;
  const k = (K.ao * cnt) / sum;
  for (const q of B) for (let v = q.b; v < q.b + q.m; v++) ref[v * 4 + 3] *= k;
}
