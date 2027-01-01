import { BONES, BI } from './rig.js';
import { NX, DIR, pre } from './skel.js';
import { add, sub, mul, mad, dot, cross, len, norm, lerp, clamp, ss, qrot, qmul, qAxis, qBetween } from './m.js';

export const BODY_TUNE = {
  tail: 1.7,
  tailGround: 2.4,
  tailRest: 0.25,
  tailWave: 0.22,
  fingers: 0.085,
  billow: 1.4,
  billowLow: -0.5,
  billowClimb: 1.1,
  flutter: 0.26,
  flesh: 0.6,
  fleshFlight: 0.28,
  cover: 0.75,
};

const HZ = 60,
  NT = 14,
  TAIL = Array.from({ length: NT }, (_, i) => BI['tail' + (i + 1)]);
const FING = ['L', 'R'].map((s) => [1, 2, 3, 4].map((f) => ['a', 'b', 'c'].map((c) => BI[`f${f}${c}${s}`])));
const cache = new WeakMap();
export function bodyFollow(A, duration = 30) {
  let B = cache.get(A);
  if (!B) {
    const t = performance.now();
    B = bake(A, duration);
    B.ms = performance.now() - t;
    cache.set(A, B);
  }
  return B;
}

const getQ = (X, b) => [X[b * 8], X[b * 8 + 1], X[b * 8 + 2], X[b * 8 + 3]];
const at = (X, b, p) => {
  const r = qrot(getQ(X, b), pre(X, b, p)),
    j = b * 8;
  return [r[0] + X[j + 4], r[1] + X[j + 5], r[2] + X[j + 6]];
};
const put = (X, b, q, H) => {
  const r = qrot(q, pre(X, b, BONES[b].head)),
    j = b * 8;
  X[j] = q[0];
  X[j + 1] = q[1];
  X[j + 2] = q[2];
  X[j + 3] = q[3];
  X[j + 4] = H[0] - r[0];
  X[j + 5] = H[1] - r[1];
  X[j + 6] = H[2] - r[2];
};
const soft = (x, m) => m * Math.tanh(x / m);

function blur(a, r) {
  const n = a.length,
    o = new Float32Array(n),
    c = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) c[i + 1] = c[i] + a[i];
  for (let i = 0; i < n; i++) {
    const l = Math.max(0, i - r),
      h = Math.min(n, i + r + 1);
    o[i] = (c[h] - c[l]) / (h - l);
  }
  return o;
}

function peak(v, mask, q = 0.97) {
  const s = [];
  for (let i = 0; i < v.length; i++) if (mask(i)) s.push(Math.abs(v[i]));
  if (s.length < 10) return 0;
  s.sort((a, b) => a - b);
  return s[Math.floor(q * (s.length - 1))];
}

function bake(A, duration) {
  const K = BODY_TUNE,
    t0 = -2,
    dt = 1 / HZ,
    N = Math.ceil((duration + 3) * HZ),
    X = new Float32Array(NX),
    ch = new Float32Array(64);
  const T = (i) => t0 + i * dt,
    C = (i) => clamp(i, 0, N - 1);
  const J = new Float32Array(N * (NT + 1) * 3),
    UP = new Float32Array(N * 3),
    RT = new Float32Array(N * 3);
  const wingH = [new Float32Array(N), new Float32Array(N)],
    load = [new Float32Array(N), new Float32Array(N)];
  const open = new Float32Array(N),
    gnd = new Float32Array(N),
    flap = new Float32Array(N),
    retr = new Float32Array(N);
  const REG = [
    [BI.spine, [0, -1.3, -0.4]],
    [BI.neck3, [0, -0.4, -5.2]],
    [BI.thighR, [1.5, -1.1, 1.9]],
    [BI.thighL, [-1.5, -1.1, 1.9]],
  ];
  const P = REG.map(() => new Float32Array(N * 3));
  const NB8 = BONES.length * 8;
  const atInto = (b, p, dst, off) => {
    const s = NB8 + b * 12,
      j = b * 8;
    const px = X[s] * p[0] + X[s + 1] * p[1] + X[s + 2] * p[2] + X[s + 3];
    const py = X[s + 4] * p[0] + X[s + 5] * p[1] + X[s + 6] * p[2] + X[s + 7];
    const pz = X[s + 8] * p[0] + X[s + 9] * p[1] + X[s + 10] * p[2] + X[s + 11];
    const qx = X[j],
      qy = X[j + 1],
      qz = X[j + 2],
      qw = X[j + 3];
    const tx = 2 * (qy * pz - qz * py),
      ty = 2 * (qz * px - qx * pz),
      tz = 2 * (qx * py - qy * px);
    dst[off] = px + qw * tx + qy * tz - qz * ty + X[j + 4];
    dst[off + 1] = py + qw * ty + qz * tx - qx * tz + X[j + 5];
    dst[off + 2] = pz + qw * tz + qx * ty - qy * tx + X[j + 6];
  };
  const wA = new Float64Array(3),
    wB = new Float64Array(3);
  const wBones = [
    [BI.f1bL, BONES[BI.f1bL].head, BI.humerusL, BONES[BI.humerusL].head],
    [BI.f1bR, BONES[BI.f1bR].head, BI.humerusR, BONES[BI.humerusR].head],
  ];
  const spB = BI.spine,
    hasFlapAt = typeof A.flapAt === 'function';
  for (let i = 0; i < N; i++) {
    const ti = T(i);
    A.sample(ti, X, ch);
    atInto(TAIL[0], BONES[TAIL[0]].head, J, i * 45);
    for (let n = 0; n < NT; n++) atInto(TAIL[n], BONES[TAIL[n]].tail, J, i * 45 + 3 + n * 3);
    let ux = ch[12],
      uy = ch[13],
      uz = ch[14],
      ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
    if (ul > 1e-9) {
      ux /= ul;
      uy /= ul;
      uz /= ul;
    } else {
      ux = 0;
      uy = 1;
      uz = 0;
    }
    UP[i * 3] = ux;
    UP[i * 3 + 1] = uy;
    UP[i * 3 + 2] = uz;
    const sj = spB * 8,
      sqx = X[sj],
      sqy = X[sj + 1],
      sqz = X[sj + 2],
      sqw = X[sj + 3];
    RT[i * 3] = 1 - 2 * (sqy * sqy + sqz * sqz);
    RT[i * 3 + 1] = 2 * (sqx * sqy + sqz * sqw);
    RT[i * 3 + 2] = 2 * (sqx * sqz - sqy * sqw);
    for (let k = 0; k < 2; k++) {
      const wb = wBones[k];
      atInto(wb[0], wb[1], wA, 0);
      atInto(wb[2], wb[3], wB, 0);
      wingH[k][i] = (wA[0] - wB[0]) * ux + (wA[1] - wB[1]) * uy + (wA[2] - wB[2]) * uz;
      load[k][i] = ch[k];
    }
    open[i] = 1 - ss(0.05, 0.4, ch[3]);
    gnd[i] = clamp(ch[9]);
    retr[i] = ch[8];
    if (hasFlapAt) {
      const f = A.flapAt(ti);
      flap[i] = Number.isFinite(f) ? clamp(f) : 1;
    } else {
      const st = A.state ? A.state(ti) : null;
      flap[i] = st && Number.isFinite(st.flap) ? clamp(st.flap) : 1;
    }
    for (let k = 0; k < 4; k++) atInto(REG[k][0], REG[k][1], P[k], i * 3);
  }
  const g3 = (B, i, o = 0, s = 3) => {
    const j = C(i) * s + o;
    return [B[j], B[j + 1], B[j + 2]];
  };
  const acc = (B, i, o = 0, s = 3, h = 4) => {
    const a = g3(B, i + h, o, s),
      b = g3(B, i - h, o, s),
      c = g3(B, i, o, s),
      k = (HZ * HZ) / (h * h);
    return [0, 1, 2].map((d) => clamp((a[d] + b[d] - 2 * c[d]) * k, -80, 80));
  };
  const near = new Float32Array(N),
    air = new Float32Array(N),
    climb = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = T(i);
    if (A.lands) {
      near[i] = Math.max(
        ss(A.TD - 0.6, A.TD - 0.1, t) * (1 - ss(A.TD + 2.2, A.TD + 3.4, t)),
        ss(A.TO - 1.2, A.TO - 0.5, t) * (1 - ss(A.TO + 1.8, A.TO + 3, t)),
      );
      air[i] = Math.max(1 - ss(A.TD - 1.5, A.TD - 0.3, t), ss(A.TO + 0.3, A.TO + 1.5, t));
      climb[i] = ss(A.TO - 0.5, A.TO, t) * (1 - ss(A.TO + 3, A.TO + 6, t));
    } else air[i] = 1;
  }
  const inAir = (i) => air[i] > 0.9 && near[i] < 0.1 && T(i) > 0 && T(i) < duration,
    inNear = (i) => near[i] > 0.9;
  const tv = new Float32Array(N),
    ts = new Float32Array(N);
  {
    const w = 2 * Math.PI * 1.6,
      z = 0.85;
    let x = 0,
      v = 0,
      y = 0,
      u = 0;
    const W3 = [0, 1, 2].map((c) => {
      const r = new Float32Array(N);
      for (let i = 0; i < N; i++) r[i] = J[i * 45 + c];
      const m = blur(blur(r, 36), 24);
      return r.map((q, i) => clamp(q - m[i], -4, 4));
    });
    const A3 = [0, 1, 2].map((c) => {
      const r = new Float32Array(N);
      for (let i = 0; i < N; i++) r[i] = J[i * 45 + 42 + c] - J[i * 45 + c];
      const m = blur(blur(r, 36), 24);
      return r.map((q, i) => clamp(q - m[i], -5, 5));
    });
    for (let i = 0; i < N; i++) {
      const d = [W3[0][i], W3[1][i], W3[2][i]],
        q_ = C(i + 14),
        sw = [A3[0][q_], A3[1][q_], A3[2][q_]],
        ka = air[i] * (1 - near[i]);
      const gv = lerp(-d[1], dot(sw, g3(UP, i)) * 0.5, ka),
        gs = lerp(-0.6 * dot(d, g3(RT, i)), dot(sw, g3(RT, i)) * 0.5, ka);
      for (let s = 0; s < 2; s++) {
        const h = dt / 2;
        v += (w * w * (gv - x) - 2 * z * w * v) * h;
        x += v * h;
        u += (w * w * (gs - y) - 2 * z * w * u) * h;
        y += u * h;
      }
      tv[i] = x;
      ts[i] = y;
    }
  }
  const hp = (a, r) => {
    const m = blur(a, r);
    return a.map((x, i) => x - m[i]);
  };
  const V = blur(hp(tv, 90), 5),
    S = blur(hp(ts, 90), 5),
    mag = V.map((x, i) => Math.hypot(x, S[i]));
  const pkA = peak(mag, inAir) || peak(mag, () => true) || 1,
    pkN = peak(mag, inNear, 0.98) || pkA;
  const pkL = peak(mag, (i) => inNear(i) && T(i) > A.TD + 1, 0.98) || pkN;
  const gA = K.tail / Math.max(pkA, 0.03),
    gN = K.tailGround / Math.max(pkN, 0.03),
    gL = K.tailGround / Math.max(pkL, 0.03);
  const gain = blur(
    mag.map((_, i) => lerp(lerp(gN * K.tailRest, gA, air[i]), T(i) > A.TO - 2 ? gL : gN, near[i])),
    15,
  );
  const tail = new Float32Array(N * (NT + 1) * 3);
  for (let i = 0; i < N; i++) {
    const up = g3(UP, i),
      rt = g3(RT, i),
      cap = lerp(K.tail, K.tailGround, near[i]) * 1.25;
    for (let n = 1; n <= NT; n++) {
      const u = n / NT,
        j = C(i - Math.round(u * K.tailWave * HZ)),
        sh = Math.pow(u, 1.5);
      const kv = lerp(0.8, 1, air[i]),
        ks = lerp(1.2, 1.0, air[i]);
      let a = V[j] * gain[j] * kv,
        b = S[j] * gain[j] * ks;
      const l = Math.hypot(a, b);
      if (l > 1e-6 && cap > 0) {
        const k = (soft(l, cap) / l) * 1.2;
        a *= k;
        b *= k;
      } else a = b = 0;
      tail.set(mul(mad(mul(up, a), rt, b), sh), i * 45 + n * 3);
    }
  }
  const drive = [0, 1].map((k) => {
    const h = blur(wingH[k], 3),
      d = new Float32Array(N);
    for (let i = 0; i < N; i++) d[i] = (-(h[C(i + 3)] - h[C(i - 3)]) * HZ) / 6;
    const pk = peak(d, (i) => inAir(i) && open[i] > 0.9, 0.9) || peak(d, (i) => open[i] > 0.9, 0.9) || 10;
    return blur(
      d.map((x) => clamp(x / Math.max(pk, 4), -1.3, 1.3)),
      3,
    );
  });
  const flex = new Float32Array(N * 6);
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < 3; j++) {
      const w = 2 * Math.PI * (3.2 - 0.6 * j);
      let x = 0,
        v = 0;
      for (let i = 0; i < N; i++) {
        const g = Math.tanh(1.4 * drive[k][C(i - j * 4)]) * open[i] * (1 - 0.7 * gnd[i]);
        for (let s = 0; s < 2; s++) {
          const h = dt / 2;
          v += (w * w * (g - x) - 2 * 0.6 * w * v) * h;
          x += v * h;
        }
        flex[i * 6 + k * 3 + j] = x * open[i];
      }
    }
  const flesh = new Float32Array(N * 16);
  const FQ = [
    [1.6, 0.65, 1],
    [2.1, 0.65, 0.6],
    [2.2, 0.65, 0.35],
    [2.2, 0.65, 0.35],
  ];
  const kAcc3 = (HZ * HZ) / 9,
    h2 = dt * 0.5;
  REG.forEach((_, k) => {
    const [f, z, sc] = FQ[k],
      w = 2 * Math.PI * f,
      ww = w * w,
      zw2 = 2 * z * w;
    const x = [0, 0, 0],
      v = [0, 0, 0],
      R = [new Float32Array(N), new Float32Array(N), new Float32Array(N)],
      Pk = P[k];
    const lag = k === 0 ? 4 : 0;
    for (let i = 0; i < N; i++) {
      const il = i - lag,
        ia = C(il + 3) * 3,
        ib = C(il - 3) * 3,
        ic = C(il) * 3;
      for (let c = 0; c < 3; c++) {
        const a = clamp((Pk[ia + c] + Pk[ib + c] - 2 * Pk[ic + c]) * kAcc3, -80, 80);
        v[c] += (-a - ww * x[c] - zw2 * v[c]) * h2;
        x[c] += v[c] * h2;
        v[c] += (-a - ww * x[c] - zw2 * v[c]) * h2;
        x[c] += v[c] * h2;
        R[c][i] = x[c];
      }
    }
    const Q0 = hp(R[0], 60),
      Q1 = hp(R[1], 60),
      Q2 = hp(R[2], 60),
      m = new Float32Array(N);
    for (let i = 0; i < N; i++) m[i] = Math.sqrt(Q0[i] * Q0[i] + Q1[i] * Q1[i] + Q2[i] * Q2[i]);
    const land = (i) => A.lands && T(i) > A.TD - 0.1 && T(i) < A.TD + 1.5;
    const pa = peak(m, inAir) || peak(m, () => true) || 0.1,
      pn = peak(m, land, 1) || pa * 3;
    const ga = (K.fleshFlight * sc) / Math.max(pa, 0.01),
      gn = (K.flesh * sc * 1.25) / Math.max(pn, 0.02);
    const ggRaw = new Float32Array(N);
    for (let i = 0; i < N; i++) ggRaw[i] = lerp(lerp(gn * 0.3, ga, air[i]), gn, near[i]);
    const gg = blur(ggRaw, 10);
    const invKS = 1 / Math.max(K.flesh * sc, 0.05);
    for (let i = 0; i < N; i++) {
      const cap = lerp(K.fleshFlight, K.flesh, Math.max(near[i], 1 - air[i])) * sc * 1.2;
      if (cap <= 0) continue;
      let ox = Q0[i] * gg[i] * 0.4,
        oy = Q1[i] * gg[i] * (Q1[i] > 0 ? lerp(1, 0.35, near[i]) : 1),
        oz = Q2[i] * gg[i] * 0.4;
      const l = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (l > 1e-6) {
        const s = soft(l, cap) / l;
        ox *= s;
        oy *= s;
        oz *= s;
      }
      const fo = i * 16 + k * 4;
      flesh[fo] = ox;
      flesh[fo + 1] = oy;
      flesh[fo + 2] = oz;
      flesh[fo + 3] = clamp(-oy * invKS * 0.8, -0.5, 0.9);
    }
  });
  const fA = new Float32Array(N * 2),
    fP = new Float32Array(N * 2);
  for (let k = 0; k < 2; k++) {
    let ph = k * 0.8,
      a = 0;
    for (let i = 0; i < N; i++) {
      const sp = (len(sub(g3(J, i + 3, 0, 45), g3(J, i - 3, 0, 45))) * HZ) / 6,
        beat = Math.abs(drive[k][i]);
      const ex = clamp(Math.max(sp / 30, beat * 0.9), 0, 1.2) * open[i] * (1 - 0.6 * gnd[i]);
      a += (ex * (0.7 + 0.4 * retr[i]) - a) * 0.1;
      ph += 2 * Math.PI * clamp(1.4 + sp / 25 + beat * 0.8, 1.4, 3.2) * dt;
      fA[i * 2 + k] = a * K.flutter * open[i];
      fP[i * 2 + k] = ph;
    }
  }
  const fr = (t) => clamp((t - t0) * HZ, 0, N - 1.001);
  const rd = (B, s, t, c) => {
    const x = fr(t),
      i = x | 0,
      o = i * s + c;
    return B[o] + (B[o + s] - B[o]) * (x - i);
  };
  function apply(t, X) {
    const H0 = [],
      E0 = [],
      Q0 = [];
    for (let n = 0; n < NT; n++) {
      const b = TAIL[n];
      H0.push(at(X, b, BONES[b].head));
      E0.push(at(X, b, BONES[b].tail));
      Q0.push(getQ(X, b));
    }
    const chk = A.lands && t > A.TD - 6 && t < A.TO + 8 && A.ground;
    let h = H0[0];
    for (let n = 0; n < NT; n++) {
      const b = TAIL[n],
        seg = sub(E0[n], H0[n]),
        L = len(seg),
        cur = norm(seg, qrot(Q0[n], DIR[b]));
      const o = [rd(tail, 45, t, n * 3 + 3), rd(tail, 45, t, n * 3 + 4), rd(tail, 45, t, n * 3 + 5)];
      let d = norm(sub(add(E0[n], o), h), cur);
      if (chk) {
        const e = mad(h, d, L),
          g = A.ground(e[0], e[2]),
          g0 = A.ground(E0[n][0], E0[n][2]);
        const floor = Math.min(g + (A.tailR?.[n] ?? 0.3) + 0.05, g + (E0[n][1] - g0));
        if (e[1] < floor && L > 1e-4) {
          const dy = clamp((floor - h[1]) / L, -0.95, 0.95),
            hz = norm([d[0], 0, d[2]], norm([cur[0], 0, cur[2]], [0, 0, 1]));
          d = add(mul(hz, Math.sqrt(1 - dy * dy)), [0, dy, 0]);
        }
      }
      put(X, b, qmul(qBetween(cur, d), Q0[n]), h);
      h = mad(h, d, L);
    }
    for (let k = 0; k < 2; k++) {
      const f = [0, 1, 2].map(
        (j) => rd(flex, 6, t, k * 3 + j) * K.fingers * [0.6, 1.0, 1.3][j] * lerp(1, 0.6, rd(climb, 1, t, 0)),
      );
      if (Math.abs(f[0]) + Math.abs(f[1]) + Math.abs(f[2]) < 1e-4) continue;
      FING[k].forEach((F, fi) => {
        const H = F.map((b) => at(X, b, BONES[b].head)),
          E = F.map((b) => at(X, b, BONES[b].tail)),
          Q = F.map((b) => getQ(X, b));
        let acc_ = [0, 0, 0, 1],
          h = H[0];
        const share = [1, 1, 0.95, 0.85][fi];
        for (let j = 0; j < 3; j++) {
          const seg = qrot(acc_, sub(E[j], H[j])),
            up = qrot(qmul(acc_, Q[j]), [0, 1, 0]);
          const ax = cross(norm(seg), up);
          if (len(ax) > 1e-3) acc_ = qmul(qAxis(norm(ax), f[j] * share), acc_);
          put(X, F[j], qmul(acc_, Q[j]), h);
          h = add(h, qrot(acc_, sub(E[j], H[j])));
        }
      });
    }
  }
  function writeFlesh(t, o) {
    for (let c = 0; c < 12; c++) o[c] = rd(flesh, 16, t, c);
    for (let c = 0; c < 4; c++) o[24 + c] = rd(flesh, 16, t, 12 + c);
  }
  function shapeAero(AE, NA = 6) {
    if (!AE || !AE.data || AE.shaped) return AE;
    AE.shaped = true;
    const D = AE.data,
      NP = 10,
      src = D.slice(),
      h = 1 / AE.HZ;
    for (let k = 0; k < 2; k++) {
      const st = [0, 1, 2, 3].map(() => [0, 0]);
      for (let n = 0; n < AE.N; n++) {
        const i = C(Math.round((AE.t0 + n * h - t0) * HZ)),
          o0 = (n * NP + k * 5) * NA;
        const mean = (src[o0] + src[o0 + NA] + src[o0 + 2 * NA] + src[o0 + 3 * NA]) / 4;
        const top = lerp(K.billow, K.billowClimb, climb[i]);
        const s = drive[k][C(i + 3)],
          sw =
            s > 0
              ? (top * (1 - Math.exp(-2.4 * s))) / (1 - Math.exp(-2.4))
              : (K.billowLow * (1 - Math.exp(2.4 * s))) / (1 - Math.exp(-2.4));
        const act = flap[i] * (1 - gnd[i]);
        for (let p = 0; p < 4; p++) {
          const o = o0 + p * NA,
            own = lerp(src[o], mean, 0.6);
          const goal = lerp(own, sw * [1, 1, 0.95, 0.72][p], 0.7 * act) * open[i];
          const w = 2 * Math.PI * (4.2 + 0.3 * p),
            S_ = st[p];
          for (let q = 0; q < 2; q++) {
            S_[1] += ((w * w * (goal - S_[0]) - 2 * 0.8 * w * S_[1]) * h) / 2;
            S_[0] += (S_[1] * h) / 2;
          }
          D[o] = lerp(src[o], S_[0], open[i]);
          D[o + 1] = src[o + 1] * 0.5;
          D[o + 2] = src[o + 2] * 0.6;
          D[o + 5] = src[o + 5] * 0.6;
        }
      }
    }
    return AE;
  }
  function wrapMembrane(mem) {
    if (!mem?.panels || mem.wrapped) return mem;
    mem.wrapped = true;
    const solve = mem.solve,
      P8 = mem.panels.filter((p) => p.kind < 2 && p.tab);
    let hb = mem.panels.reduce((m, p) => Math.max(m, p.base + p.n), 0);
    for (const p of P8) {
      p.hem = hb;
      hb += (p.nu + 1) * 3;
      p.wv = new Float32Array(p.n * 2);
      for (let j = 0; j <= p.nv; j++)
        for (let i = 0; i <= p.nu; i++) {
          const u = i / p.nu,
            v = j / p.nv,
            q = j * (p.nu + 1) + i,
            su = Math.max(0, Math.sin(Math.PI * u));
          p.wv[q * 2] = Math.pow(su, 1.3) * ss(0.6, 1, v) * (p.kind === 1 ? 1.2 : 1);
          p.wv[q * 2 + 1] = -v * 4 + u * (p.kind === 1 ? 5.5 : 3.5) + p.pid * 1.3;
        }
    }
    const hasHem = hb === mem.count;
    mem.solve = function (X, ch, out, ground, floorY, hid = 0) {
      solve(X, ch, out, ground, floorY, hid);
      const t = ch[15];
      for (const p of P8) {
        if (hid && p.kind === 0) continue;
        const bare = hid > 1;
        const A_ = rd(fA, 2, t, p.si);
        if (A_ < 0.005) continue;
        const ph = rd(fP, 2, t, p.si),
          W1 = p.nu + 1,
          j0 = Math.floor(p.nv * 0.6),
          r = W1 * 8;
        const mid = (p.base + Math.floor(p.nv * 0.6) * W1 + (p.nu >> 1)) * 8,
          nx = out[mid + 4],
          ny = out[mid + 5],
          nz = out[mid + 6];
        const gc = floorY !== null && floorY !== undefined && ground;
        for (let j = j0; j <= p.nv; j++)
          for (let i = 1; i < p.nu; i++) {
            const q = j * W1 + i,
              w = p.wv[q * 2];
            if (w <= 0) continue;
            const o = (p.base + q) * 8,
              d = w * A_ * Math.sin(ph + p.wv[q * 2 + 1]);
            let y = out[o + 1] + ny * d;
            if (gc) {
              const g = ground(out[o], out[o + 2]) + 0.1;
              if (y < g && g - y < 6) y = Math.max(y, Math.min(g, out[o + 1]));
            }
            const dx = nx * d,
              dy = y - out[o + 1],
              dz = nz * d;
            out[o] += dx;
            out[o + 1] = y;
            out[o + 2] += dz;
            if (hasHem && j === p.nv)
              for (let e = 0; e < 3; e++) {
                const m = (p.hem + i * 3 + e) * 8;
                out[m] += dx;
                out[m + 1] += dy;
                out[m + 2] += dz;
              }
          }
        if (!bare)
          for (let j = j0 + 1; j <= p.nv; j++)
            for (let i = 1; i < p.nu; i++) {
              const o = (p.base + j * W1 + i) * 8,
                a = o - 8,
                b = o + 8,
                c = o - r,
                d = j < p.nv ? o + r : o;
              const ux = out[b] - out[a],
                uy = out[b + 1] - out[a + 1],
                uz = out[b + 2] - out[a + 2],
                vx = out[d] - out[c],
                vy = out[d + 1] - out[c + 1],
                vz = out[d + 2] - out[c + 2];
              let mx = uy * vz - uz * vy,
                my = uz * vx - ux * vz,
                mz = ux * vy - uy * vx;
              const l = Math.hypot(mx, my, mz);
              if (l < 1e-7) continue;
              const sg = (mx * out[o + 4] + my * out[o + 5] + mz * out[o + 6] < 0 ? -1 : 1) / l;
              out[o + 4] = mx * sg;
              out[o + 5] = my * sg;
              out[o + 6] = mz * sg;
            }
      }
    };
    return mem;
  }
  return { apply, writeFlesh, shapeAero, wrapMembrane };
}

export function widenFlesh(skin) {
  const trunk = new Set([BI.spine, BI.chest, BI.pelvis, BI.belly]),
    neck = new Set([BI.neck1, BI.neck2, BI.neck3, BI.neck4]);
  for (const M of skin?.meshes || []) {
    if (!M.soft) continue;
    for (let i = 0; i < M.count; i++) {
      let tw = 0,
        nw = 0,
        tot = 0;
      for (let k = 0; k < 4; k++) {
        const b = M.bones[i * 4 + k],
          w = M.weights[i * 4 + k];
        tot += w;
        if (trunk.has(b)) tw += w;
        else if (neck.has(b)) nw += w;
      }
      if (tot <= 0 || tw + nw <= 0) continue;
      const x = Math.abs(M.pos[i * 3]),
        y = M.pos[i * 3 + 1],
        z = M.pos[i * 3 + 2];
      const w =
        BODY_TUNE.cover *
        ((tw / tot) * ss(0.1, -1.1, y) * ss(-3.6, -1.6, z) * ss(3.4, 1.8, z) * ss(2.4, 1.6, x) +
          0.8 * (nw / tot) * ss(0.4, -0.4, y) * ss(-6, -5, z));
      if (w > M.soft[i * 2 + 1]) M.soft[i * 2 + 1] = w;
    }
  }
  return skin;
}
